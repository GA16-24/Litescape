package dev.ga16.litweb.client;

import com.google.gson.JsonObject;
import dev.ga16.litweb.LitWeb;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.locale.Language;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.ItemStack;
import org.jspecify.annotations.Nullable;

/** What the game calls things, from the language files of the player's own Minecraft, mods and resource packs. */
final class Names {
	/** Minecraft's codes for the viewer's languages, the same as MC_LOCALE in translate.js. */
	static final List<String> LANGS = List.of("en_us", "de_de", "es_es", "fr_fr", "ja_jp", "ko_kr", "pt_br", "ru_ru", "zh_cn", "zh_tw");

	/** Item, block, entity, biome and painting texture ids with their names in one of LANGS, or in English where it has none. Any thread. */
	static JsonObject in(String lang) {
		Map<String, String> text = new HashMap<>();
		var resources = Minecraft.getInstance().getResourceManager();
		for (String code : List.of(LANGS.getFirst(), lang))
			for (String ns : resources.getNamespaces())
				for (var file : resources.getResourceStack(Identifier.fromNamespaceAndPath(ns, "lang/" + code + ".json")))
					try (InputStream in = file.open()) {
						Language.loadFromJson(in, text::put);
					} catch (IOException | RuntimeException e) {
						LitWeb.LOG.debug("Skipped a broken {} language file in {}", code, ns, e);
					}
		JsonObject out = new JsonObject();
		text.forEach((key, name) -> {
			int dot = key.indexOf('.', key.indexOf('.') + 1); // biome.<namespace>.<path>, painting.<namespace>.<path>.title
			if (dot < 0) return;
			String path = key.substring(dot + 1);
			if (key.startsWith("biome.")) out.addProperty(key.substring("biome.".length(), dot) + ":" + path, name);
			else if (key.startsWith("painting.") && path.endsWith(".title"))
				out.addProperty(key.substring("painting.".length(), dot) + ":painting/" + path.substring(0, path.length() - ".title".length()), name);
		});
		for (var e : BuiltInRegistries.ENTITY_TYPE) add(out, BuiltInRegistries.ENTITY_TYPE.getKey(e), text.get(e.getDescriptionId()));
		for (var b : BuiltInRegistries.BLOCK) {
			Identifier id = BuiltInRegistries.BLOCK.getKey(b);
			// The game calls a wall torch a Torch, but the materials list has a row for each; the files still name it.
			add(out, id, text.getOrDefault(id.toLanguageKey("block"), text.get(b.getDescriptionId())));
		}
		// Last, since the ids are mostly for gathering: minecraft:wheat is Wheat, not Wheat Crops.
		for (var i : BuiltInRegistries.ITEM) add(out, BuiltInRegistries.ITEM.getKey(i), text.get(i.getDescriptionId()));
		return out;
	}

	private static void add(JsonObject out, Identifier id, @Nullable String name) {
		if (name != null) out.addProperty(id.toString(), name);
	}

	/** The item's name if it has one of its own (renamed, a potion), else "", for the page to name it by its id in its own language. */
	static String own(ItemStack item) {
		String name = item.getHoverName().getString();
		return name.equals(Component.translatable(item.getItem().getDescriptionId()).getString()) ? "" : name;
	}

	private Names() {}
}
