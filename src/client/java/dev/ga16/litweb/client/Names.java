package dev.ga16.litweb.client;

import com.google.gson.JsonObject;
import dev.ga16.litweb.LitWeb;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.stream.Collectors;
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
		return in(lang, null);
	}

	/** Only the local block table records which ids inherited English. A pack can deliberately repeat the English text. */
	static JsonObject in(String lang, @Nullable JsonObject inherited) {
		Map<String, String> text = new HashMap<>();
		read(LANGS.getFirst(), text, null);
		// Music discs all have one name. By the English ones, since German calls both nether brick and nether bricks Netherziegel.
		var byName = BuiltInRegistries.ITEM.stream().collect(Collectors.groupingBy(i -> text.getOrDefault(i.getDescriptionId(), i.getDescriptionId())));
		Set<String> localized = inherited == null || lang.equals(LANGS.getFirst()) ? null : new HashSet<>();
		if (!lang.equals(LANGS.getFirst())) read(lang, text, localized);
		JsonObject out = new JsonObject();
		text.forEach((key, name) -> {
			int dot = key.indexOf('.', key.indexOf('.') + 1); // biome.<namespace>.<path>, painting.<namespace>.<path>.title
			if (dot < 0) return;
			String path = key.substring(dot + 1);
			if (key.startsWith("biome.")) out.addProperty(key.substring("biome.".length(), dot) + ":" + path, name);
			else if (key.startsWith("painting.") && path.endsWith(".title"))
				out.addProperty(key.substring("painting.".length(), dot) + ":painting/" + path.substring(0, path.length() - ".title".length()), name);
		});
		BiConsumer<Identifier, String> add = (id, key) -> {
			String name = text.get(key);
			if (name == null) return;
			out.addProperty(id.toString(), name);
			if (localized != null && inherited != null) {
				if (localized.contains(key)) inherited.remove(id.toString());
				else inherited.addProperty(id.toString(), true);
			}
		};
		for (var e : BuiltInRegistries.ENTITY_TYPE) add.accept(BuiltInRegistries.ENTITY_TYPE.getKey(e), e.getDescriptionId());
		for (var b : BuiltInRegistries.BLOCK) {
			Identifier id = BuiltInRegistries.BLOCK.getKey(b);
			// The game calls a wall torch a Torch, but the materials list has a row for each; the files still name it.
			String key = id.toLanguageKey("block");
			add.accept(id, text.containsKey(key) ? key : b.getDescriptionId());
		}
		// Last, since the ids are mostly for gathering: minecraft:wheat is Wheat, not Wheat Crops.
		// Those that share a name get none, so the page tells them apart by their ids.
		for (var same : byName.values()) if (same.size() == 1) add.accept(BuiltInRegistries.ITEM.getKey(same.getFirst()), same.getFirst().getDescriptionId());
		return out;
	}

	private static void read(String lang, Map<String, String> text, @Nullable Set<String> localized) {
		var resources = Minecraft.getInstance().getResourceManager();
		for (String ns : resources.getNamespaces())
			for (var file : resources.getResourceStack(Identifier.fromNamespaceAndPath(ns, "lang/" + lang + ".json")))
				try (InputStream in = file.open()) {
					Language.loadFromJson(in, (key, value) -> {
						text.put(key, value);
						if (localized != null) localized.add(key);
					});
				} catch (IOException | RuntimeException e) {
					LitWeb.LOG.debug("Skipped a broken {} language file in {}", lang, ns, e);
				}
		//? if >=1.21.2 {
		// The game renames these once the files are in, or every smithing template is a Smithing Template. Its applyToMap drops names a language doesn't have.
		net.minecraft.locale.DeprecatedTranslationsInfo.loadFromDefaultResource().renamed().forEach((from, to) -> {
			if (!text.containsKey(from)) return;
			text.put(to, text.get(from));
			if (localized != null) {
				if (localized.contains(from)) localized.add(to);
				else localized.remove(to);
			}
		});
		//?}
	}

	/** The item's name if it has one of its own (renamed, a potion), else "", for the page to name it by its id in its own language. */
	static String own(ItemStack item) {
		String name = item.getHoverName().getString();
		return name.equals(Component.translatable(item.getItem().getDescriptionId()).getString()) ? "" : name;
	}

	private Names() {}
}
