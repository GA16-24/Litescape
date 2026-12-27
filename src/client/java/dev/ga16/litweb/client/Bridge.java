package dev.ga16.litweb.client;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.ga16.litweb.LitWeb;
import dev.ga16.litweb.Net;
import dev.ga16.litweb.Net.Reply;
import dev.ga16.litweb.Net.Req;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayNetworking;
import net.fabricmc.loader.api.SemanticVersion;
import net.fabricmc.loader.api.Version;
import net.fabricmc.loader.api.VersionParsingException;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import org.jspecify.annotations.Nullable;

/** Request/reply over the two litweb packets. Replies arrive on the client thread. */
final class Bridge {
	private record Pending(CompletableFuture<byte[]> future, ByteArrayOutputStream buf) {}

	private static final Map<Integer, Pending> pending = new ConcurrentHashMap<>();
	private static final AtomicInteger nextReq = new AtomicInteger(1);
	/** Shared-schematic list JSON as last pushed by the server; "[]" when there is no server mod. */
	static volatile String sharedJson = "[]";
	/** Whether the server's list has arrived since joining; until then sharedJson is only the empty placeholder. */
	static volatile boolean listed;
	static volatile String session = java.util.UUID.randomUUID().toString();
	/** {capture, maxMargin}: whether this player may capture surroundings when sharing; null if the server doesn't say. */
	static volatile @org.jspecify.annotations.Nullable String terrainJson;
	/** The server's Litescape version from its config reply: null until it answers, "" when it is too old to say (0.3.2 or older). */
	static volatile @org.jspecify.annotations.Nullable String serverVersion;
	private record ActiveZone(ZoneFocus target, boolean manage, long updated, String focusId) {}
	private static @Nullable ActiveZone focused;
	private static final ByteArrayOutputStream pushed = new ByteArrayOutputStream();
	/** Serializes uploads: the server keeps one upload buffer per player. */
	private static CompletableFuture<?> uploadChain = CompletableFuture.completedFuture(null);

	/** Must be called on the client thread. */
	static boolean serverMod() {
		return Minecraft.getInstance().getConnection() != null && ClientPlayNetworking.canSend(Req.TYPE);
	}

	static CompletableFuture<byte[]> request(String op, String arg, byte[] data) {
		int req = nextReq.getAndIncrement();
		Pending p = new Pending(new CompletableFuture<>(), new ByteArrayOutputStream());
		pending.put(req, p);
		Minecraft.getInstance().execute(() -> {
			if (!serverMod()) p.future.completeExceptionally(new IllegalStateException("The server does not run Litescape"));
			else ClientPlayNetworking.send(new Req(req, op, arg, data));
		});
		return p.future.orTimeout(60, TimeUnit.SECONDS).whenComplete((r, e) -> pending.remove(req));
	}

	/** blob is the encoded Volume followed by placementLen bytes of Litematica placement. */
	static synchronized CompletableFuture<byte[]> upload(String key, String name, String author, int margin, int placementLen, int contentsLen, byte[] blob, JsonObject substitutes) {
		CompletableFuture<byte[]> result = uploadChain.handle((r, e) -> null).thenCompose(ignored -> {
			int req = nextReq.getAndIncrement();
			Pending p = new Pending(new CompletableFuture<>(), new ByteArrayOutputStream());
			pending.put(req, p);
			int parts = Math.max(1, (blob.length + Net.UP_PART - 1) / Net.UP_PART);
			Minecraft.getInstance().execute(() -> {
				if (!serverMod()) {
					p.future.completeExceptionally(new IllegalStateException("The server does not run Litescape"));
					return;
				}
				for (int i = 0; i < parts; i++) {
					JsonObject meta = new JsonObject();
					meta.addProperty("key", key);
					meta.addProperty("name", name);
					meta.addProperty("author", author);
					meta.addProperty("margin", margin);
					meta.addProperty("placement", placementLen);
					if (contentsLen >= 0) meta.addProperty("contents", contentsLen);
					if (!substitutes.isEmpty()) meta.add("substitutes", substitutes);
					meta.addProperty("part", i);
					meta.addProperty("parts", parts);
					byte[] chunk = Arrays.copyOfRange(blob, i * Net.UP_PART, Math.min(blob.length, (i + 1) * Net.UP_PART));
					ClientPlayNetworking.send(new Req(req, "upload", meta.toString(), chunk));
				}
			});
			return p.future.orTimeout(120, TimeUnit.SECONDS).whenComplete((r, e) -> pending.remove(req));
		});
		uploadChain = result;
		return result;
	}

	static void onReply(Reply r) {
		if (r.req() == Net.PUSH_LIST) {
			// A list over one reply part arrives in several pushes.
			if (r.part() == 0) pushed.reset();
			pushed.writeBytes(r.data());
			if (r.part() == r.parts() - 1) setShared(pushed.toString(StandardCharsets.UTF_8));
			return;
		}
		Pending p = pending.get(r.req());
		if (p == null) return;
		if (!r.error().isEmpty()) {
			p.future.completeExceptionally(new IllegalStateException(r.error()));
			return;
		}
		p.buf.writeBytes(r.data());
		if (r.part() == r.parts() - 1) p.future.complete(p.buf.toByteArray());
	}

	/** Client thread (replies complete there). */
	private static void setShared(String json) {
		sharedJson = json;
		listed = true;
		// A different crew's edit rotates the share revision. Recheck the actual target and
		// permissions without replaying it or accepting new requests from a stale viewer.
		if (focused != null) {
			ZoneFocus zone = focused.target();
			if (!focused.equals(target(zone.shareId(), focused.updated(), zone.zoneId(), focused.focusId(), null))) clearZone();
		}
		Servers.remember(json);
	}

	static void reset() {
		clearZone();
		session = java.util.UUID.randomUUID().toString();
		sharedJson = "[]";
		listed = false;
		terrainJson = null;
		pending.values().forEach(p -> p.future.completeExceptionally(new IllegalStateException("Disconnected")));
		pending.clear();
		serverVersion = null;
	}

	private static void clearZone() {
		focused = null;
		ZoneFeedback.set(null, false);
	}

	private static BlockPos world(JsonArray origin, JsonArray corner) {
		return new BlockPos(Math.addExact(origin.get(0).getAsInt(), corner.get(0).getAsInt()),
			Math.addExact(origin.get(1).getAsInt(), corner.get(1).getAsInt()),
			Math.addExact(origin.get(2).getAsInt(), corner.get(2).getAsInt()));
	}

	private static @Nullable ActiveZone target(String id, long updated, String zoneId, String focusId, @Nullable String revision) {
		for (var entry : JsonParser.parseString(sharedJson).getAsJsonArray()) {
			JsonObject share = entry.getAsJsonObject();
			if (!id.equals(share.get("id").getAsString()) || updated != share.get("updated").getAsLong()
				|| !share.has("zoneRevision") || revision != null && !revision.equals(share.get("zoneRevision").getAsString())) continue;
			JsonArray origin = share.getAsJsonArray("origin");
			for (var item : share.getAsJsonArray("zones")) {
				JsonObject zone = item.getAsJsonObject();
				if (!zoneId.equals(zone.get("id").getAsString())) continue;
				ZoneFocus target = new ZoneFocus(id, zoneId, zone.get("name").getAsString(), share.get("dim").getAsString(),
					world(origin, zone.getAsJsonArray("min")), world(origin, zone.getAsJsonArray("max")));
				return new ActiveZone(target, share.get("manage").getAsBoolean(), updated, focusId);
			}
		}
		return null;
	}

	/** Client thread. Only edits travel to the game server. Never take replay coordinates from the browser. */
	static CompletableFuture<byte[]> zones(JsonObject body) {
		if (!session.equals(body.remove("session").getAsString()) || terrainJson == null || !serverMod())
			throw new IllegalStateException("Disconnected");
		JsonObject config = JsonParser.parseString(terrainJson).getAsJsonObject();
		if (!config.has("zones") || config.get("zones").getAsInt() != 1) throw new IllegalStateException("Construction zones unavailable");
		String action = body.get("action").getAsString();
		switch (action) {
			case "save", "delete" -> {
				body.keySet().retainAll(java.util.List.of("action", "id", "updated", "revision", "zone", "zoneId"));
				if (body.has("zone")) body.getAsJsonObject("zone").keySet().retainAll(java.util.List.of("id", "name", "min", "max", "crew"));
				return request("zones-v1", body.toString(), new byte[0]);
			}
			case "focus", "locate" -> {
				ActiveZone target = target(body.get("id").getAsString(), body.get("updated").getAsLong(),
					body.get("zoneId").getAsString(), body.get("focusId").getAsString(), body.get("revision").getAsString());
				if (target == null) throw new IllegalStateException("The shared zone changed. Refresh and try again.");
				focused = target;
				boolean located = ZoneFeedback.set(target.target(), action.equals("locate"));
				if (action.equals("locate")) {
					JsonObject result = new JsonObject();
					result.addProperty("located", located);
					return CompletableFuture.completedFuture(result.toString().getBytes(StandardCharsets.UTF_8));
				}
			}
			case "clear" -> {
				// A delayed cleanup from another window must not cancel a newer locate, even on the same zone.
				if (focused != null && focused.focusId().equals(body.get("focusId").getAsString())
					&& focused.target().shareId().equals(body.get("id").getAsString())
					&& focused.target().zoneId().equals(body.get("zoneId").getAsString())
					&& focused.updated() == body.get("updated").getAsLong()) clearZone();
			}
			default -> throw new IllegalArgumentException("Invalid zone action");
		}
		return CompletableFuture.completedFuture("{}".getBytes(StandardCharsets.UTF_8));
	}

	static void refreshList() {
		request("list", "zones-v1", new byte[0]).thenAccept(b -> setShared(new String(b, StandardCharsets.UTF_8)));
		// A server from before surroundings answers "Unknown op"; terrainJson stays null and the page hides the option.
		request("config", "", new byte[0]).thenAccept(b -> {
			terrainJson = new String(b, StandardCharsets.UTF_8);
			JsonElement v = JsonParser.parseString(terrainJson).getAsJsonObject().get("version");
			serverVersion = v == null ? "" : v.getAsString();
		});
	}

	/** {version?, mine} when the server runs an older Litescape than this client; version is missing when the server doesn't say. */
	static @org.jspecify.annotations.Nullable JsonObject olderServer() {
		String theirs = serverVersion;
		if (theirs == null) return null;
		try {
			// SemanticVersion, not Version: Version.parse never throws, and compares what it can't parse as plain strings.
			Version mine = SemanticVersion.parse(LitWeb.VERSION);
			// 0.3.2 is the last release that doesn't send its version, so a server that says nothing is only older than a newer client.
			Version theirsAtMost = SemanticVersion.parse(theirs.isEmpty() ? "0.3.2" : theirs);
			if (theirsAtMost.compareTo(mine) >= 0) return null;
		} catch (VersionParsingException e) {
			return null; // not a version we can compare, so don't claim it's older
		}
		JsonObject o = new JsonObject();
		if (!theirs.isEmpty()) o.addProperty("version", plain(theirs));
		o.addProperty("mine", plain(LitWeb.VERSION));
		return o;
	}

	/** "0.3.2+26.3" -> "0.3.2": both sides run the same Minecraft, so the build suffix only adds noise. */
	private static String plain(String version) {
		int plus = version.indexOf('+');
		return plus < 0 ? version : version.substring(0, plus);
	}

	private Bridge() {}
}
