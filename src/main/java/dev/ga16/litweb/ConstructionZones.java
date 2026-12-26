package dev.ga16.litweb;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Predicate;

/** Coordinates use the shared volume's axes and minimum, after all placement transforms. */
record ConstructionZones(String revision, List<Zone> entries) {
	record Zone(String id, String name, int[] min, int[] max, List<String> crew) {}

	ConstructionZones(List<Zone> entries) {
		this(UUID.randomUUID().toString(), List.copyOf(entries));
	}

	List<Zone> visible(String player, boolean manage) {
		if (manage) return entries;
		return entries.stream().filter(z -> z.crew.contains(player))
			.map(z -> new Zone(z.id, z.name, z.min, z.max, List.of(player))).toList();
	}

	ConstructionZones restrict(LitWeb.Shared share) {
		return new ConstructionZones(entries.stream().map(z -> new Zone(z.id, z.name, z.min, z.max,
			z.crew.stream().filter(id -> LitWeb.listed(share, id)).toList())).toList());
	}

	ConstructionZones edit(JsonObject request, LitWeb.Shared share, Predicate<UUID> online) throws IOException {
		if (!revision.equals(request.get("revision").getAsString())) throw new IOException("Construction zones changed. Refresh and try again.");
		List<Zone> next = new ArrayList<>(entries);
		String action = request.get("action").getAsString();
		if (action.equals("delete")) {
			next.remove(index(request.get("zoneId").getAsString()));
			return new ConstructionZones(next);
		}
		if (!action.equals("save")) throw new IOException("Invalid zone action");
		JsonObject zone = request.getAsJsonObject("zone");
		boolean create = !zone.has("id");
		if (create && entries.size() >= 32) throw new IOException("A shared build can have at most 32 zones");
		String id = create ? UUID.randomUUID().toString() : zone.get("id").getAsString();
		int at = create ? entries.size() : index(id);
		if (!zone.getAsJsonPrimitive("name").isString()) throw new IOException("Use a name for this zone");
		String name = zone.get("name").getAsString().strip();
		if (name.isEmpty() || name.length() > 48 || !name.equals(LitWeb.text(name, 48))) throw new IOException("Use 1 to 48 characters on one line");
		int[] min = corner(zone.getAsJsonArray("min"), share.size), max = corner(zone.getAsJsonArray("max"), share.size);
		for (int i = 0; i < 3; i++) if (min[i] > max[i]) {
			int swap = min[i];
			min[i] = max[i];
			max[i] = swap;
		}
		JsonArray players = zone.getAsJsonArray("crew");
		if (players.isEmpty() || players.size() > 16) throw new IOException("Choose 1 to 16 players");
		List<String> crew = new ArrayList<>();
		for (JsonElement e : players) {
			String player = e.getAsString();
			UUID uuid = UUID.fromString(player);
			if (!uuid.toString().equals(player) || crew.contains(player) || !LitWeb.listed(share, player)
				|| !(share.owner.equals(player) || share.players.containsKey(player) || online.test(uuid)
					|| !create && entries.get(at).crew.contains(player))) throw new IOException("Choose players with access to this build");
			crew.add(player);
		}
		Zone saved = new Zone(id, name, min, max, crew);
		if (create) next.add(saved);
		else next.set(at, saved);
		return new ConstructionZones(next);
	}

	private int index(String id) throws IOException {
		for (int i = 0; i < entries.size(); i++) if (entries.get(i).id.equals(id)) return i;
		throw new IOException("This zone no longer exists");
	}

	private static int[] corner(JsonArray values, int[] size) throws IOException {
		if (values.size() != 3) throw new IOException("Pick two corners in the build");
		int[] result = new int[3];
		for (int i = 0; i < 3; i++) {
			JsonElement value = values.get(i);
			if (!value.isJsonPrimitive() || !value.getAsJsonPrimitive().isNumber()
				|| !value.getAsString().matches("[0-9]{1,8}") || value.getAsInt() >= size[i]) throw new IOException("Pick two corners in the build");
			result[i] = value.getAsInt();
		}
		return result;
	}
}
