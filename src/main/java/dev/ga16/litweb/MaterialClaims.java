package dev.ga16.litweb;

import com.google.gson.JsonObject;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import net.minecraft.server.level.ServerPlayer;

/** Server thread, one board per live revision of a share. Disconnecting doesn't abandon a collection run. */
final class MaterialClaims {
	@FunctionalInterface
	interface Material {
		boolean contains(String row) throws IOException;
	}

	private record Collector(String uuid, String name, String token) {}

	@org.jspecify.annotations.Nullable Set<String> entityItems;
	private final Map<String, Collector> rows = new HashMap<>();
	private String generation = UUID.randomUUID().toString();

	void accessChanged(Predicate<String> allowed) {
		rows.values().removeIf(c -> !allowed.test(c.uuid));
		generation = UUID.randomUUID().toString();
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
				if (current != null) conflict = true;
				else {
					if (rows.size() >= 256 || row.length() > 200 || !material.contains(row)) throw new IOException("Invalid material");
					rows.put(row, new Collector(uuid, LitWeb.text(player.getName().getString(), 32), UUID.randomUUID().toString()));
				}
			} else if (current == null || !current.uuid.equals(uuid) || !current.token.equals(expected)) conflict = true;
			else rows.remove(row);
		}
		JsonObject result = new JsonObject(), collectors = new JsonObject();
		result.addProperty("generation", generation);
		result.addProperty("conflict", conflict);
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
