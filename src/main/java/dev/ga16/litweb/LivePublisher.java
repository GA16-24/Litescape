package dev.ga16.litweb;

import dev.ga16.litweb.LiveJournal.Pending;
import dev.ga16.litweb.LiveJournal.Resume;
import dev.ga16.litweb.LivePlan.Grant;
import java.io.IOException;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.util.Map;
import java.util.Properties;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.network.chat.ClickEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import org.jspecify.annotations.Nullable;

final class LivePublisher {
	private final Map<String, LitWeb.Shared> shares;
	private final LiveJournal journal;
	private final Path config = FabricLoader.getInstance().getConfigDir();
	private MinecraftServer server;
	private Path dir;
	private boolean enabled, persistent, create, announced, removing;
	private @Nullable LiveTransport transport;
	private @Nullable Pending link;
	private @Nullable Grant grant;
	private @Nullable LivePlan plan;
	private @Nullable LiveObservation scan;
	private @Nullable CompletableFuture<Integer> request;
	private String scope = "", title = "", message = "No live grant.", approval = "";
	private long next;
	private int failures;

	LivePublisher(Map<String, LitWeb.Shared> shares) {
		this.shares = shares;
		journal = new LiveJournal(config);
	}

	void load(MinecraftServer server, Path dir, Properties settings) {
		if (!server.isDedicatedServer()) return;
		this.server = server;
		this.dir = dir;
		try {
			var recovery = journal.recover();
			link = recovery.link();
			enabled = "true".equals(settings.getProperty("live-publishing"));
			if (!enabled && link == null) return;
			transport = new LiveTransport(server, settings.getProperty("live-origin", ""), config);
			if (link == null) return;
			Resume saved = recovery.consent();
			if (enabled && saved != null && link.equals(saved.link()) && link.origin().equals(transport.origin)
				&& transport.credentialHash.equals(saved.credentialHash()) && LiveJournal.sameWorld(dir, saved)
				&& matches(saved.grant()) && validTitle(saved.title())) {
				authorize(saved.grant(), true);
				title = saved.title();
				create = !saved.published();
				message = "Restoring the public link.";
				return;
			}
			revoke();
		} catch (IOException | RuntimeException e) {
			enabled = false;
			LitWeb.LOG.error("Live publishing disabled. Check online mode, live-origin, publisher key, world and pending removal. Preserve both live records if they conflict.");
			if (link != null) revoke();
		}
	}

	private boolean matches(Grant expected) {
		LitWeb.Shared current = shares.get(expected.id());
		return current != null && expected.equals(Grant.of(current));
	}

	private ServerLevel level(Grant approved) throws IOException {
		for (ServerLevel level : server.getAllLevels())
			if (level.dimension().identifier().toString().equals(approved.dimension())) return level;
		throw new IOException("This placement's dimension is unavailable.");
	}

	private void authorize(Grant approved, boolean persist) throws IOException {
		plan = approved.read(dir, level(approved));
		scope = "“" + buildName(shares.get(approved.id())) + "” in " + approved.bounds() + ", revision " + approved.revision() + ". ";
		grant = approved;
		persistent = persist;
	}

	String grant(Grant approved, boolean persist) throws IOException {
		if (grant != null || link != null) return "Revoke the previous grant and wait for removal first.";
		if (!matches(approved)) return "The shared copy changed. Inspect it again.";
		authorize(approved, persist);
		approval = UUID.randomUUID().toString().replace("-", "").substring(0, 16);
		message = "Waiting for the creator to publish.";
		notifyOwner(status());
		return adminStatus();
	}

	static String buildName(LitWeb.Shared share) {
		return share.name == null ? "Unnamed" : share.name.replaceAll("[§\\p{Cf}]", "");
	}

	String adminStatus() {
		if (grant == null) return message;
		return "Approved for " + grant.owner() + ". " + scope
			+ (persistent ? "Allowed across restarts. " : "Allowed until server restart. ") + message;
	}

	boolean enabled() {
		return enabled && transport != null;
	}

	boolean owner(ServerPlayer player) {
		return grant != null && player.getStringUUID().equals(grant.owner());
	}

	private void notifyOwner(String text) {
		if (grant == null) return;
		ServerPlayer player = server.getPlayerList().getPlayer(UUID.fromString(grant.owner()));
		if (player != null) player.sendSystemMessage(reply(text));
	}

	private String suggestion() {
		return "/litescape live " + (persistent ? "publish-persistent " : "publish ") + approval + " ";
	}

	Component reply(String text) {
		var response = Component.literal(text);
		if (grant != null && link == null && text.equals(status())) {
			//? if >=1.21.5 {
			ClickEvent suggest = new ClickEvent.SuggestCommand(suggestion());
			//?} else
			//ClickEvent suggest = new ClickEvent(ClickEvent.Action.SUGGEST_COMMAND, suggestion());
			return response.append(Component.literal(" [Add public title]").withStyle(style ->
				style.withClickEvent(suggest).withColor(net.minecraft.ChatFormatting.AQUA).withUnderlined(true)));
		}
		if (!announced || link == null || !text.equals(status())) return response;
		String url = link.origin() + "/live/" + link.id();
		//? if >=1.21.5 {
		ClickEvent copy = new ClickEvent.CopyToClipboard(url);
		//?} else
		//ClickEvent copy = new ClickEvent(ClickEvent.Action.COPY_TO_CLIPBOARD, url);
		return response.append(Component.literal(" [Copy public link]").withStyle(style ->
			style.withClickEvent(copy).withColor(net.minecraft.ChatFormatting.AQUA).withUnderlined(true)));
	}

	String status() {
		if (grant != null && link == null)
			return "Approved " + scope + "Anyone with the link can copy the plan and see progress even after you leave. "
				+ (persistent ? "This continues after server restarts. " : "This ends on server restart. ")
				+ "To agree, run " + suggestion() + "<public title>.";
		return message + (announced && link != null ? " " + link.origin() + "/live/" + link.id() + " — /litescape live stop" : "");
	}

	private static boolean validTitle(String name) {
		return !name.isBlank() && name.equals(name.strip()) && name.codePointCount(0, name.length()) <= 80
			&& name.codePoints().noneMatch(c -> Character.isISOControl(c) || Character.getType(c) == Character.FORMAT
				|| Character.getType(c) == Character.LINE_SEPARATOR || Character.getType(c) == Character.PARAGRAPH_SEPARATOR);
	}

	String publish(String input, boolean persist) throws IOException {
		if (link != null || grant == null || persist != persistent) return status();
		if (!matches(grant)) return revoke();
		if (!input.startsWith(approval + " ")) return "Use the current approval for this revision. Run /litescape live.";
		String name = input.substring(approval.length() + 1);
		if (!validTitle(name)) return "Use a public title of 1–80 characters on one line.";
		SecureRandom random = new SecureRandom();
		StringBuilder id = new StringBuilder();
		for (int i = 0; i < 16; i++) id.append("abcdefghijklmnopqrstuvwxyz234567".charAt(random.nextInt(32)));
		Pending fresh = new Pending(transport.origin, id.toString(), false);
		try {
			journal.begin(fresh, dir, transport.credentialHash, grant, name, persist);
			link = fresh;
		} catch (IOException e) {
			enabled = false;
			message = "Couldn't save live permission. Check the server files.";
			grant = null;
			plan = null;
			throw new IOException(message);
		}
		title = name;
		create = true;
		failures = 0;
		next = 0;
		message = "Publishing “" + name + "”.";
		return message + " Check /litescape live or use /litescape live stop.";
	}

	String revoke() {
		if (removing || (link == null && grant == null)) return message;
		notifyOwner(link == null ? "Approval withdrawn. Nothing was published."
			: "Live publishing stopped. Public link removal may take a moment.");
		grant = null;
		plan = null;
		scan = null;
		announced = false;
		next = 0;
		failures = 0;
		message = link == null ? "No live grant." : "Stopped observing. Public link removal pending.";
		if (link != null) {
			try {
				journal.revoke(link);
			} catch (IOException e) {
				message = "Stopped observing. Cannot save revocation. Keep the server running until removal is confirmed and fix the config directory.";
				LitWeb.LOG.error(message);
			}
			removing = true;
			if (transport == null || !transport.origin.equals(link.origin())) {
				message = "Removal pending. Restore the original live origin and publisher key, then restart.";
				LitWeb.LOG.error(message);
			} else if (request == null) removeLink();
			else {
				request.whenCompleteAsync((result, error) -> removeLink(), server);
				request = null;
			}
		}
		return message;
	}

	// Paused servers process tasks and console commands, but skip the simulation tick hook.
	private void removeLink() {
		if (transport == null || link == null) return;
		transport.send(link.id(), "DELETE", null).thenAcceptAsync(result -> {
			if (transport == null) return;
			if (result == 200) {
				try {
					journal.removed();
					link = null;
					removing = false;
					message = "Public link removed. No live grant.";
					LitWeb.LOG.info(message);
					return;
				} catch (IOException e) {
					LitWeb.LOG.error("Cannot clear the pending removal record.");
				}
			}
			if (failures == 0) LitWeb.LOG.warn("Live removal pending. Retrying until confirmed.");
			failures = Math.min(5, failures + 1);
			CompletableFuture.delayedExecutor(5L << failures, java.util.concurrent.TimeUnit.SECONDS, server).execute(this::removeLink);
		}, server);
	}

	void tick() {
		if (transport == null || grant == null) return;
		try {
			if (!matches(grant)) {
				revoke();
				return;
			}
			if (link == null) return;
			long now = System.currentTimeMillis();
			if (request != null) {
				if (!request.isDone()) return;
				int status = request.join();
				request = null;
				finish(now, status);
				return;
			}
			if (now < next) return;
			if (scan == null) scan = new LiveObservation(plan.volume(), Volume.blocks(grant.substitutes()));
			if (!scan.step(level(grant))) return;
			if (now - scan.started < 55000) {
				request = transport.send(link.id(), create ? "PUT" : "PATCH", plan.payload(title, scan, create));
			}
			next = scan.started + 30000;
			scan = null;
		} catch (IOException | RuntimeException e) {
			LitWeb.LOG.error("Live observation failed. Check the placement, publisher configuration and pending removal.");
			revoke();
			next = System.currentTimeMillis() + 30000;
		}
	}

	private void finish(long now, int result) throws IOException {
		if (result == (create ? 201 : 200)) {
			if (persistent && !announced) journal.confirm(link);
			create = false;
			message = "Publishing “" + title + "”" + (persistent ? " across restarts." : " until server restart.");
			if (!announced || failures > 0) {
				announced = true;
				notifyOwner(status());
			}
			failures = 0;
			return;
		}
		// A lost creation response is recoverable only under this same random id.
		if (create && result == 409) create = false;
		if (result == 400 || result == 413) {
			notifyOwner("Cloud rejected this plan. Check its size and block states.");
			revoke();
			return;
		}
		String reason = switch (result) {
			case 0 -> "Cloud unreachable";
			case 403 -> "Check the publisher key";
			case 422 -> "Check the server clock";
			default -> "Cloud replied " + result;
		};
		message = reason + ". Updates delayed. Retrying.";
		if (failures == 0) {
			notifyOwner(message);
			LitWeb.LOG.warn(message);
		}
		failures = Math.min(5, failures + 1);
		next = now + (5000L << failures);
	}

	void stop() {
		scan = null;
		if (transport != null) transport.shutdown();
		transport = null;
	}
}
