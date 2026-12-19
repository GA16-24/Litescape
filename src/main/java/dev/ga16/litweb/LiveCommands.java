package dev.ga16.litweb;

import com.mojang.brigadier.arguments.StringArgumentType;
import com.mojang.brigadier.context.CommandContext;
import dev.ga16.litweb.LivePlan.Grant;
import dev.ga16.litweb.mixin.CommandSourceAccessor;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.minecraft.ChatFormatting;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.commands.SharedSuggestionProvider;
import net.minecraft.network.chat.ClickEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
//? if >=1.21.11
import net.minecraft.server.permissions.Permissions;
import net.minecraft.server.players.ServerOpListEntry;
import org.jspecify.annotations.Nullable;

final class LiveCommands {
	private final LivePublisher publisher;
	private final Map<String, LitWeb.Shared> shares;
	private final Map<ServerPlayer, Inspection> inspected = new HashMap<>();
	private long sequence = System.currentTimeMillis();

	// Re-op creates a new entry even if the player stayed connected.
	record Inspection(@Nullable ServerOpListEntry operator, ServerPlayer owner, long start, String token, Map<String, Grant> choices) {
		boolean expired(long now) {
			return now - start >= TimeUnit.MINUTES.toNanos(2);
		}
	}

	LiveCommands(LivePublisher publisher, Map<String, LitWeb.Shared> shares) {
		this.publisher = publisher;
		this.shares = shares;
		ServerTickEvents.END_SERVER_TICK.register(server -> {
			if (!inspected.isEmpty() && server.getTickCount() % 20 == 0)
				inspected.values().removeIf(i -> i.expired(System.nanoTime()));
		});
		CommandRegistrationCallback.EVENT.register((dispatcher, registries, environment) -> {
			if (!environment.includeDedicated) return;
			var live = Commands.literal("live").executes(ctx -> run(ctx, "status", "", ""));
			live.then(Commands.literal("stop").executes(ctx -> run(ctx, "stop", "", "")));
			live.then(Commands.literal("revoke").requires(this::admin).executes(ctx -> run(ctx, "revoke", "", "")));
			for (String op : new String[] {"publish", "publish-persistent"})
				live.then(Commands.literal(op).then(Commands.argument("approval and public title", StringArgumentType.greedyString())
					.executes(ctx -> run(ctx, op, StringArgumentType.getString(ctx, "approval and public title"), ""))));
			live.then(Commands.literal("inspect").requires(this::admin).then(Commands.argument("player", StringArgumentType.word())
				.suggests((ctx, builder) -> SharedSuggestionProvider.suggest(ctx.getSource().getOnlinePlayerNames(), builder))
				.executes(ctx -> run(ctx, "inspect", StringArgumentType.getString(ctx, "player"), ""))));
			for (String op : new String[] {"grant", "grant-persistent"})
				live.then(Commands.literal(op).requires(this::admin).then(Commands.argument("share-id", StringArgumentType.word())
					.executes(ctx -> run(ctx, op, StringArgumentType.getString(ctx, "share-id"), ""))
					.then(Commands.argument("inspection", StringArgumentType.word())
						.executes(ctx -> run(ctx, op, StringArgumentType.getString(ctx, "share-id"), StringArgumentType.getString(ctx, "inspection"))))));
			var root = Commands.literal("litescape").executes(ctx -> run(ctx, "help", "", ""));
			for (String alias : new String[] {"help", "--help"}) {
				root.then(Commands.literal(alias).executes(ctx -> run(ctx, "help", "", "")));
				live.then(Commands.literal(alias).executes(ctx -> run(ctx, "help", "", "")));
			}
			dispatcher.register(root.then(live));
		});
	}

	static boolean console(CommandSourceStack source) {
		return source.getServer() != null && !source.isSilent() && source.getEntity() == null
			&& ((CommandSourceAccessor) source).litweb$source() == source.getServer();
	}

	static boolean direct(CommandSourceStack source, ServerPlayer player) {
		// Rewards can run a function with the player's own source and suppressed output.
		return !source.isSilent() && source.getPlayer() == player && ((CommandSourceAccessor) source).litweb$source()
			== ((CommandSourceAccessor) player.createCommandSourceStack()).litweb$source();
	}

	private static @Nullable ServerOpListEntry operator(CommandSourceStack source) {
		var player = source.getPlayer();
		// Minecraft probes command visibility with a synthetic source while sending the command tree.
		if (source.getServer() == null || player == null || !direct(source, player)) return null;
		var ops = source.getServer().getPlayerList().getOps();
		//? if >=1.21.9 {
		var entry = ops.get(player.nameAndId());
		//?} else
		//var entry = ops.get(player.getGameProfile());
		//? if >=1.21.11 {
		return entry != null && entry.permissions().hasPermission(Permissions.COMMANDS_OWNER)
			&& source.permissions().hasPermission(Permissions.COMMANDS_OWNER) ? entry : null;
		//?} else
		//return entry != null && entry.getLevel() >= 4 && source.hasPermission(4) ? entry : null;
	}

	private boolean admin(CommandSourceStack source) {
		// Only the loopback fixture can have an enabled publisher without authentication.
		return console(source) || operator(source) != null && (source.getServer().usesAuthentication() || publisher.enabled());
	}

	private int run(CommandContext<CommandSourceStack> ctx, String operation, String input, String token) {
		var source = ctx.getSource();
		var player = source.getPlayer();
		try {
			// Redirects such as execute run can preserve both the player and the original source.
			if (ctx.getRange().getStart() != 0 || !console(source) && (player == null || !direct(source, player)
					|| source.getServer().getPlayerList().getPlayer(player.getUUID()) != player)) {
				source.sendSystemMessage(Component.literal("No live permission. Run /litescape live directly."));
				return 0;
			}
			if (operation.equals("help")) {
				source.sendSystemMessage(Component.literal(help(source)));
				return 1;
			}
			boolean creatorCommand = operation.equals("status") || operation.equals("stop") || operation.startsWith("publish");
			if (creatorCommand && player != null && publisher.owner(player)) {
				String result = switch (operation) {
					case "stop" -> revoke();
					case "publish", "publish-persistent" -> publisher.publish(input, operation.equals("publish-persistent"));
					default -> publisher.status();
				};
				source.sendSystemMessage(publisher.reply(result));
			} else if (admin(source)) {
				source.sendSystemMessage(Component.literal(manage(source, operation, input, token)));
			} else {
				source.sendSystemMessage(Component.literal("No live permission. Ask a full operator to run /litescape live inspect "
					+ player.getName().getString() + "."));
				return 0;
			}
			return 1;
		} catch (IOException | RuntimeException e) {
			source.sendFailure(Component.literal("Couldn't complete the live command. Check the server settings and shared copy."));
			return 0;
		}
	}

	private static String prefix(CommandSourceStack source) {
		return console(source) ? "litescape live" : "/litescape live";
	}

	private String help(CommandSourceStack source) {
		String cmd = prefix(source);
		String text = "Litescape live links\n" + cmd + " — check status";
		boolean manager = admin(source);
		if (!console(source)) {
			if (publisher.owner(source.getPlayer()))
				text += "\n" + cmd + " publish <approval> <title> — this session"
					+ "\n" + cmd + " publish-persistent <approval> <title> — across restarts"
					+ "\n" + cmd + " stop — withdraw consent";
			else if (!manager) text += "\nShare a placement with the server. Ask a full operator to approve it, then check status to confirm."
				+ "\nSession links end on restart. Persistent links resume after restart.";
		}
		if (manager) {
			text += "\n" + cmd + " inspect <online-player> — choose one build"
				+ "\n" + cmd + " grant <share-id> — until restart"
				+ "\n" + cmd + " grant-persistent <share-id> — across restarts"
				+ "\n" + cmd + " revoke — end permission" + (console(source) ? " (or litescape live stop)" : "");
			if (!publisher.enabled()) text += "\nServer setup required. See docs/live-publishing.md. Keep the key out of chat.";
		}
		return text + "\nOnly the creator can confirm publication.";
	}

	private String revoke() {
		inspected.clear();
		return publisher.revoke();
	}

	private String manage(CommandSourceStack source, String operation, String input, String token) {
		if (operation.equals("revoke") || console(source) && operation.equals("stop")) return revoke();
		if (!publisher.enabled()) return "Live publishing is disabled. Check online mode, live-publishing, live-origin and the server key.";
		String cmd = prefix(source);
		return switch (operation) {
			case "inspect" -> inspect(source, input);
			case "grant", "grant-persistent" -> grant(source, input, token, operation.equals("grant-persistent"));
			case "status" -> publisher.adminStatus() + " Use " + cmd + " inspect <player> or " + cmd + " revoke.";
			default -> "Only the creator can publish or stop their build. Use " + cmd + " revoke to withdraw permission.";
		};
	}

	private String inspect(CommandSourceStack source, String name) {
		inspected.remove(source.getPlayer());
		var owner = source.getServer().getPlayerList().getPlayerByName(name);
		if (owner == null) return "Ask the creator to join, then inspect their player name.";
		var choices = new HashMap<String, Grant>();
		String token = Long.toString(++sequence);
		for (LitWeb.Shared share : shares.values()) {
			if (!share.owner.equals(owner.getStringUUID())) continue;
			Grant grant = Grant.of(share);
			choices.put(share.id, grant);
			var row = Component.literal(name + " — “" + LivePublisher.buildName(share) + "” — " + grant.bounds()
				+ " — " + grant.owner() + " — revision " + grant.revision() + " — " + share.id);
			if (console(source)) row.append(" — litescape live grant " + share.id);
			else row.append(suggest("Grant session", "grant", share.id, token, ChatFormatting.GREEN))
				.append(suggest("Allow restarts", "grant-persistent", share.id, token, ChatFormatting.AQUA));
			source.sendSystemMessage(row);
		}
		if (choices.isEmpty()) return "This player has no shared placements. Ask them to share a placement with the server first.";
		inspected.put(source.getPlayer(), new Inspection(operator(source), owner, System.nanoTime(), token, choices));
		return "Anyone with the link can copy the plan and see progress. Choose one build within 2 minutes. "
			+ (console(source) ? "Use grant-persistent to allow restarts." : "Click to fill the command, then press Enter. Session ends on restart.")
			+ " The creator must still confirm.";
	}

	private static Component suggest(String label, String op, String id, String token, ChatFormatting color) {
		String command = "/litescape live " + op + " " + id + " " + token;
		//? if >=1.21.5 {
		ClickEvent event = new ClickEvent.SuggestCommand(command);
		//?} else
		//ClickEvent event = new ClickEvent(ClickEvent.Action.SUGGEST_COMMAND, command);
		return Component.literal(" [" + label + "]").withStyle(style -> style.withClickEvent(event).withColor(color).withUnderlined(true));
	}

	private String grant(CommandSourceStack source, String id, String token, boolean persistent) {
		var selection = inspected.remove(source.getPlayer());
		if (selection == null || selection.expired(System.nanoTime()) || selection.operator() != operator(source)
			|| !token.isEmpty() && !selection.token().equals(token) || !selection.choices().containsKey(id)
			|| source.getServer().getPlayerList().getPlayer(selection.owner().getUUID()) != selection.owner())
			return "No current selection. Run " + prefix(source) + " inspect <player> again.";
		try {
			return publisher.grant(selection.choices().get(id), persistent);
		} catch (java.nio.file.FileSystemException e) {
			return "Cannot read this placement. Ask the creator to update the shared copy.";
		} catch (IOException e) {
			return "Cannot grant this placement. " + e.getMessage();
		}
	}
}
