package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.call;
import static dev.ga16.litweb.test.EndToEndTest.check;
import static dev.ga16.litweb.test.EndToEndTest.json;

import com.google.gson.JsonObject;
import java.io.IOException;
import java.nio.file.Files;
import net.fabricmc.loader.api.FabricLoader;

/** The game's names for things in languages other than the one the game is set to, English. */
final class Named {
	static void verify(EndToEndTest.Views v) throws IOException {
		JsonObject en = names(v, "en_us"), de = names(v, "de_de"), zh = names(v, "zh_cn");
		v.ctx().runOnClient(mc -> dev.ga16.litweb.client.NameChecks.verify(en, zh));
		check(is(en, "minecraft:hay_block", "Hay Bale") && is(de, "minecraft:cherry_stairs", "Kirschholztreppe") && is(zh, "minecraft:cherry_stairs", "樱花木楼梯"), "blocks: " + zh.get("minecraft:cherry_stairs"));
		check(is(de, "minecraft:wall_torch", "Wandfackel") && is(de, "minecraft:wheat", "Weizen") && is(zh, "minecraft:redstone", "红石粉"), "a wall block has its own name, an id that's an item and a block the item's: " + de.get("minecraft:wheat"));
		check(!de.has("minecraft:music_disc_cat") && is(de, "minecraft:nether_brick", "Netherziegel"), "every music disc would be a Schallplatte: " + de.get("minecraft:music_disc_cat"));
		//? if >=1.21.2 {
		check(is(en, "minecraft:bolt_armor_trim_smithing_template", "Bolt Armor Trim"), "a name the game renames: " + en.get("minecraft:bolt_armor_trim_smithing_template"));
		//?}
		check(is(zh, "minecraft:plains", "平原") && is(en, "minecraft:item_frame", "Item Frame") && is(en, "minecraft:painting/kebab", "Kebab med tre pepperoni"), "biomes, entities and paintings");
		check(v.placement().getAsJsonArray("biomes").get(0).getAsString().startsWith("minecraft:"), "a view's biomes are ids for the page to name: " + v.placement().get("biomes"));
		String refused = "";
		try {
			call(v.ctx(), "GET", "/api/names?lang=../../x");
		} catch (AssertionError e) {
			refused = e.getMessage();
		}
		check(refused.contains("404"), "a language the viewer doesn't have: " + refused);
	}

	private static JsonObject names(EndToEndTest.Views v, String lang) throws IOException {
		String body = call(v.ctx(), "GET", "/api/names?lang=" + lang);
		Files.writeString(FabricLoader.getInstance().getGameDir().resolve("litweb-fixtures").resolve("names-" + lang + ".json"), body);
		return json(body);
	}

	private static boolean is(JsonObject names, String id, String name) {
		return names.has(id) && names.get(id).getAsString().equals(name);
	}
}
