package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.check;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.List;
//? if >=1.21.4 {
import net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext;
//?} else {
/*import dev.ga16.litweb.test.legacy.ClientGameTests.TestServerContext;
*///?}

/** A campfire and a shelf at the end of the special-blocks row, with the items the game draws on them. */
final class PlacedItems {
	static void build(TestServerContext s) {
		s.runCommand("setblock 20 -60 2 campfire[facing=north,lit=false]{Items:[{Slot:0b,id:\"minecraft:beef\",count:1},{Slot:2b,id:\"minecraft:cod\",count:1}]}");
		//? if >=1.21.9
		s.runCommand("setblock 20 -59 2 oak_shelf[facing=north]{align_items_to_bottom:1b,Items:[{Slot:0b,id:\"minecraft:diamond\",count:1},{Slot:2b,id:\"minecraft:oak_sapling\",count:1}]}");
	}

	static void verify(EndToEndTest.Views v) {
		// Each item comes as a slot and the look of the item as it lies there, 30 blocks east in the cottage copy.
		check(placedSlots(v.placement(), "50,-60,2").equals("[0, 2]"), "campfire items in the placement view: " + v.placement().get("placed"));
		//? if >=1.21.9
		check(placedSlots(v.placement(), "50,-59,2").equals("[0b, 2b]"), "shelf items in the placement view: " + v.placement().get("placed"));
	}

	/** A campfire's or shelf's slots that have a look in the view, a "b" after each one aligned to the shelf's bottom. */
	private static String placedSlots(JsonObject view, String at) {
		List<String> out = new ArrayList<>();
		JsonObject placed = view.getAsJsonObject("placed");
		for (JsonElement e : placed == null || !placed.has(at) ? new JsonArray() : placed.getAsJsonArray(at)) {
			JsonArray a = e.getAsJsonArray();
			if (view.getAsJsonObject("looks").has(a.get(1).getAsString())) out.add(a.get(0).getAsInt() + (a.size() > 2 ? "b" : ""));
		}
		return out.toString();
	}
}
