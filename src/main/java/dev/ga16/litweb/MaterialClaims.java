package dev.ga16.litweb;

import com.google.gson.JsonObject;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;

/** Server thread, one board per live revision of a share. Disconnecting doesn't abandon a collection run. */
final class MaterialClaims {
	private static final int LIMIT = 256;

	@FunctionalInterface
	interface Material {
		boolean contains(String row) throws IOException;
	}

	private record Collector(String uuid, String name, String token) {}

	@org.jspecify.annotations.Nullable Set<String> placementRows;
	@org.jspecify.annotations.Nullable Set<String> blockRows;
	private final Map<String, Collector> rows = new HashMap<>();
	private String generation = UUID.randomUUID().toString();

	// A former operator may already have lost access just before a new invitation.
	// Check both lists, but leave the board and release tokens alone until the index is saved.
	Runnable accessChange(MinecraftServer server, LitWeb.Shared share) {
		var revoked = rows.values().stream().filter(c -> !allowed(server, share, c)).toList();
		return () -> {
			rows.values().removeAll(revoked);
			reconcile(server, share, true);
		};
	}

	// An operator can gain or lose access without an edit to the share's player list.
	void reconcile(MinecraftServer server, LitWeb.Shared share, boolean accessChanged) {
		if (rows.values().removeIf(c -> !allowed(server, share, c)) || accessChanged) generation = UUID.randomUUID().toString();
	}

	private static boolean allowed(MinecraftServer server, LitWeb.Shared share, Collector c) {
		if (LitWeb.listed(share, c.uuid)) return true;
		UUID id = UUID.fromString(c.uuid);
		var players = server.getPlayerList();
		ServerPlayer online = players.getPlayer(id);
		if (online != null) return LitWeb.canSee(online, share);
		//? if >=1.21.9 {
		var entry = players.getOps().get(new net.minecraft.server.players.NameAndId(id, c.name));
		//?} else
		//var entry = players.getOps().get(new com.mojang.authlib.GameProfile(id, c.name));
		//? if >=1.21.11 {
		return entry != null && entry.permissions().hasPermission(net.minecraft.server.permissions.Permissions.COMMANDS_GAMEMASTER);
		//?} else
		//return entry != null && entry.getLevel() >= 2;
	}

	boolean needsPlacement(JsonObject request) {
		if (placementRows != null || rows.size() >= LIMIT || !request.has("row") || !generation.equals(request.get("generation").getAsString())
			|| !request.get("expected").getAsString().isEmpty()) return false;
		String row = request.get("row").getAsString();
		return row.length() <= 200 && (row.startsWith("container|") || row.startsWith("entity|"));
	}

	JsonObject request(ServerPlayer player, JsonObject request, Material material) throws IOException {
		String uuid = player.getStringUUID();
		boolean conflict = false;
		if (request.has("row")) {
			String row = request.get("row").getAsString();
			Collector current = rows.get(row);
			String expected = request.get("expected").getAsString();
			if (!generation.equals(request.get("generation").getAsString())) conflict = true;
			else if (expected.isEmpty()) {
				if (current != null || rows.size() >= LIMIT) conflict = true;
				else {
					if (row.length() > 200 || !material.contains(row)) throw new IOException("Invalid material");
					rows.put(row, new Collector(uuid, LitWeb.text(player.getName().getString(), 32), UUID.randomUUID().toString()));
				}
			} else if (current == null || !current.uuid.equals(uuid) || !current.token.equals(expected)) conflict = true;
			else rows.remove(row);
		}
		JsonObject result = new JsonObject(), collectors = new JsonObject();
		result.addProperty("generation", generation);
		result.addProperty("conflict", conflict);
		result.addProperty("full", rows.size() >= LIMIT);
		for (var e : rows.entrySet()) {
			Collector c = e.getValue();
			JsonObject entry = new JsonObject();
			entry.addProperty("name", c.name);
			if (c.uuid.equals(uuid)) entry.addProperty("token", c.token);
			collectors.add(e.getKey(), entry);
		}
		result.add("rows", collectors);
		return result;
	}
}
