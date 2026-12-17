package dev.ga16.litweb;

import com.mojang.brigadier.arguments.StringArgumentType;
import dev.ga16.litweb.LivePlan.Grant;
import dev.ga16.litweb.mixin.CommandSourceAccessor;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;

final class LiveCommands {
	private final LivePublisher publisher;
	private final Map<String, LitWeb.Shared> shares;
	private final Map<String, Grant> inspected = new HashMap<>();

	LiveCommands(LivePublisher publisher, Map<String, LitWeb.Shared> shares) {
		this.publisher = publisher;
		this.shares = shares;
		CommandRegistrationCallback.EVENT.register((dispatcher, registries, environment) -> {
			if (!environment.includeDedicated) return;
			var live = Commands.literal("live").executes(ctx -> run(ctx.getSource(), "status", ""));
			for (String op : new String[] {"stop", "revoke"})
				live.then(Commands.literal(op).requires(source -> op.equals("stop") || console(source))
					.executes(ctx -> run(ctx.getSource(), op, "")));
			for (String op : new String[] {"publish", "publish-persistent"})
				live.then(Commands.literal(op).then(Commands.argument("approval and public title", StringArgumentType.greedyString())
					.executes(ctx -> run(ctx.getSource(), op, StringArgumentType.getString(ctx, "approval and public title")))));
			for (String op : new String[] {"inspect", "grant", "grant-persistent"})
				live.then(Commands.literal(op).requires(LiveCommands::console).then(Commands.argument("target", StringArgumentType.word())
					.executes(ctx -> run(ctx.getSource(), op, StringArgumentType.getString(ctx, "target")))));
			dispatcher.register(Commands.literal("litescape").then(live));
		});
	}

	static boolean console(CommandSourceStack source) {
		return !source.isSilent() && source.getEntity() == null
			&& ((CommandSourceAccessor) source).litweb$source() == source.getServer();
	}

	static boolean direct(CommandSourceStack source, ServerPlayer player) {
		// Rewards can run a function with the player's own source and suppressed output.
		return !source.isSilent() && ((CommandSourceAccessor) source).litweb$source()
			== ((CommandSourceAccessor) player.createCommandSourceStack()).litweb$source();
	}

	private int run(CommandSourceStack source, String operation, String input) {
		try {
			source.sendSystemMessage(publisher.reply(handle(source, operation, input)));
			return 1;
		} catch (IOException | RuntimeException e) {
			source.sendFailure(Component.literal("Couldn't complete the live command. Check the server settings and shared copy."));
			return 0;
		}
	}

	private String handle(CommandSourceStack source, String operation, String input) throws IOException {
		if (console(source)) {
			if (operation.equals("revoke") || operation.equals("stop")) {
				inspected.clear();
				return publisher.revoke();
			}
			if (!publisher.enabled()) return "Live publishing is disabled. Check live-publishing, live-origin and the publisher key.";
			if (operation.equals("inspect")) {
				inspected.clear();
				ServerPlayer owner = source.getServer().getPlayerList().getPlayerByName(input);
				if (owner == null) return "Ask the creator to join, then inspect their player name.";
				for (LitWeb.Shared share : shares.values()) {
					if (!share.owner.equals(owner.getStringUUID())) continue;
					Grant grant = Grant.of(share);
					inspected.put(share.id, grant);
					source.sendSystemMessage(Component.literal(share.name + " — " + grant.bounds() + " — " + owner.getStringUUID()
						+ " — revision " + grant.revision() + " — litescape live grant " + share.id));
				}
				return inspected.isEmpty() ? "This player has no shared placements."
					: "Grant only a region you approve. Use grant-persistent instead to permit restarts.";
			}
			if (operation.startsWith("grant")) {
				Grant grant = inspected.remove(input);
				if (grant == null) return "Run litescape live inspect <player> first.";
				try {
					return publisher.grant(grant, operation.equals("grant-persistent"));
				} catch (IOException e) {
					return "Cannot grant this placement. " + e.getMessage();
				}
			}
			return publisher.status() + " Use litescape live inspect <player> or litescape live revoke.";
		}
		ServerPlayer player = source.getPlayer();
		if (player == null || !direct(source, player) || !publisher.owner(player))
			return "No live permission. Ask the server operator to approve one of your shared placements.";
		return switch (operation) {
			case "stop" -> publisher.revoke();
			case "publish", "publish-persistent" -> publisher.publish(input, operation.equals("publish-persistent"));
			default -> publisher.status();
		};
	}
}
