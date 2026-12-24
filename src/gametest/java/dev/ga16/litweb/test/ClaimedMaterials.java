package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.call;
import static dev.ga16.litweb.test.EndToEndTest.check;
import static dev.ga16.litweb.test.EndToEndTest.json;
import static dev.ga16.litweb.test.EndToEndTest.send;
import static dev.ga16.litweb.test.SharedSwaps.shared;

import com.google.gson.JsonObject;

final class ClaimedMaterials {
	static void verifyPalette(EndToEndTest.Views v, String id) {
		var ctx = v.ctx();
		String path = "/api/claims";
		JsonObject state = json(call(ctx, "GET", "/api/state")), query = new JsonObject();
		query.add("session", state.get("claimSession"));
		query.addProperty("id", id);
		for (var e : state.getAsJsonArray("shared")) {
			var s = e.getAsJsonObject();
			if (s.get("id").getAsString().equals(id)) query.add("updated", s.get("updated"));
		}
		JsonObject first = json(call(ctx, "POST", path, query.toString()));
		query.add("generation", first.get("generation"));
		query.addProperty("expected", "");
		query.addProperty("row", "block|minecraft:dirt");
		check(send(ctx, "POST", path, query.toString()).body().contains("Invalid material"), "unused palette entry refused");
		query.addProperty("row", "block|minecraft:stone");
		check(json(call(ctx, "POST", path, query.toString())).getAsJsonObject("rows").has("block|minecraft:stone"), "high index claim");
		query.addProperty("id", v.sharedId());
		query.add("updated", shared(v).get("updated"));
		check(json(call(ctx, "POST", path, query.toString())).get("conflict").getAsBoolean(), "claim generation belongs to one share");
	}

	static void verify(EndToEndTest.Views v) {
		var ctx = v.ctx();
		String path = "/api/claims";
		check(send(ctx, "GET", path, null).statusCode() == 405, "only POST for claims");
		JsonObject state = json(call(ctx, "GET", "/api/state")), share = shared(v);
		JsonObject query = new JsonObject();
		query.add("session", state.get("claimSession"));
		query.addProperty("id", v.sharedId());
		query.add("updated", share.get("updated"));
		JsonObject initial = json(call(ctx, "POST", path, query.toString()));
		check(initial.getAsJsonObject("rows").isEmpty(), "a fresh share has no collectors");
		JsonObject take = query.deepCopy();
		take.add("generation", initial.get("generation"));
		take.addProperty("expected", "");
		take.addProperty("name", "Pretender");
		for (String row : new String[] {"block|minecraft:dragon_egg", "pin:1,2,3", "container|bad id", "entity|minecraft:dragon_egg"}) {
			take.addProperty("row", row);
			check(send(ctx, "POST", path, take.toString()).statusCode() != 200, "invalid row refused: " + row);
		}
		String boat = "entity|minecraft:spruce_chest_boat";
		//? if <1.21.2
		//boat = "entity|minecraft:oak_boat";
		for (String row : new String[] {"block|minecraft:oak_planks", "container|minecraft:bread", "container|minecraft:beef",
				"container|minecraft:cod", "entity|minecraft:item_frame", "entity|minecraft:diamond", boat}) {
			take.addProperty("row", row);
			JsonObject first = json(call(ctx, "POST", path, take.toString()));
			JsonObject mine = first.getAsJsonObject("rows").getAsJsonObject(row);
			check(mine.get("name").equals(state.get("player")) && mine.size() == 2, "only authenticated name and release token");
			check(json(call(ctx, "POST", path, take.toString())).get("conflict").getAsBoolean(), "a repeated claim cannot toggle");
			JsonObject release = take.deepCopy();
			release.add("expected", mine.get("token"));
			check(json(call(ctx, "POST", path, release.toString())).equals(initial), "released the row");
			var second = json(call(ctx, "POST", path, take.toString()));
			check(json(call(ctx, "POST", path, release.toString())).get("conflict").getAsBoolean(), "a stale release cannot undo a new claim");
			release.add("expected", second.getAsJsonObject("rows").getAsJsonObject(row).get("token"));
			call(ctx, "POST", path, release.toString());
		}
		check(shared(v).equals(share), "claims never touch the shared plan or list");
	}
}
