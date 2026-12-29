package dev.ga16.litweb.client;

// The desktop app runs its test server and reads its block table on the newest Minecraft line only.
//? if >=26.3 {

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import dev.ga16.litweb.LitWeb;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.GZIPOutputStream;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.SharedConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.IntArrayTag;
import net.minecraft.data.registries.VanillaRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Util;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemDisplayContext;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;

/**
 * How every block looks, for the desktop app while Minecraft is closed: ~/.litescape/blocks/&lt;version&gt;/states.json.gz has
 * "states", "defaults", item "items" icons and "looks", "paintings", "frames" and "names"; tex/ the textures; entities.json.gz entity looks.
 */
final class BlockTable {
	private static final Path DIR = Path.of(System.getProperty("user.home"), ".litescape", "blocks", SharedConstants.getCurrentVersion().name());
	private static final int PER_TICK = 250;
	/** Goes up when the entries change, so tables saved by an older build are written again. */
	private static final int FORMAT = 14;

	private static String saved = "", entitiesSaved = "";
	private static volatile boolean writing;
	private static List<BlockState> states = List.of();
	private static int next = -1;
	private static Models models;
	private static JsonObject out;

	static void init() {
		try {
			saved = Files.readString(DIR.resolve("key.txt"));
			entitiesSaved = Files.readString(DIR.resolve("entities-key.txt"));
		} catch (IOException e) {
			// not exported yet
		}
		ClientTickEvents.END_CLIENT_TICK.register(BlockTable::tick);
	}

	private static String key(Minecraft mc) {
		String mod = FabricLoader.getInstance().getModContainer("litweb").map(m -> m.getMetadata().getVersion().getFriendlyString()).orElse("");
		return FORMAT + " " + mod + " " + String.join(",", mc.getResourcePackRepository().getSelectedIds());
	}

	private static void tick(Minecraft mc) {
		// Even constructing a vault needs item components, which 26.3 binds when joining a world.
		if (mc.level == null || mc.gui.overlay() != null) {
			next = -1;
			return;
		}
		if (next < 0) {
			if (writing) return;
			if (saved.equals(key(mc))) {
				if (!entitiesSaved.equals(saved)) entities(mc);
				return;
			}
			states = new ArrayList<>();
			for (BlockState s : Block.BLOCK_STATE_REGISTRY) states.add(s);
			models = new Models(null, BlockPos.ZERO, Models.SpawnRule.of(null, null));
			out = new JsonObject();
			next = 0;
		}
		JsonObject list = out.has("states") ? out.getAsJsonObject("states") : new JsonObject();
		out.add("states", list);
		JsonObject defaults = out.has("defaults") ? out.getAsJsonObject("defaults") : new JsonObject();
		out.add("defaults", defaults);
		for (int end = Math.min(states.size(), next + PER_TICK); next < end; next++) {
			BlockState s = states.get(next);
			JsonObject e = models.block(s);
			String n = e.get("n").getAsString(), p = e.get("p").getAsString();
			list.add(n + (p.isEmpty() ? "" : "[" + p + "]"), e);
			if (s == s.getBlock().defaultBlockState()) defaults.addProperty(n, p);
		}
		if (next < states.size()) return;
		out.add("tex", models.tex());
		JsonObject items = new JsonObject(), looks = new JsonObject();
		for (Item item : BuiltInRegistries.ITEM) {
			String id = BuiltInRegistries.ITEM.getKey(item).toString();
			items.addProperty(id, Models.icon(new ItemStack(item)));
			JsonArray look = Recorder.json(Recorder.item(new ItemStack(item), ItemDisplayContext.FIXED, null));
			if (!look.isEmpty()) looks.add(id, look);
		}
		out.add("items", items);
		out.add("looks", looks);
		JsonObject paintings = new JsonObject();
		VanillaRegistries.createWorldLookup().lookupOrThrow(Registries.PAINTING_VARIANT).listElements().forEach(h -> {
			JsonArray art = new JsonArray();
			art.add(h.value().assetId().withPrefix("painting/").toString());
			art.add(h.value().width());
			art.add(h.value().height());
			paintings.add(h.key().identifier().toString(), art);
		});
		out.add("paintings", paintings);
		out.add("frames", Models.frames());
		String key = key(mc);
		saved = key;
		entitiesSaved = "";
		JsonObject done = out;
		next = -1;
		writing = true;
		Util.ioPool().execute(() -> {
			try {
				write(mc, key, done);
			} finally {
				writing = false;
			}
		});
	}

	/** Each kind's saved data with nothing set beyond what tells kinds apart, by the key the desktop app makes from a file's entity. */
	private static Map<String, CompoundTag> entityKinds(Minecraft mc) {
		Map<String, CompoundTag> kinds = new java.util.LinkedHashMap<>();
		for (var type : BuiltInRegistries.ENTITY_TYPE) {
			String id = BuiltInRegistries.ENTITY_TYPE.getKey(type).toString();
			if (id.matches(".*(minecart|boat|raft)")) kinds.put(id, kind(id));
		}
		for (int i = 0; i < 8; i++) {
			CompoundTag t = kind("minecraft:armor_stand");
			t.putBoolean("Small", (i & 1) != 0);
			t.putBoolean("ShowArms", (i & 2) != 0);
			t.putBoolean("NoBasePlate", (i & 4) != 0);
			kinds.put("minecraft:armor_stand" + ((i & 1) != 0 ? " small" : "") + ((i & 2) != 0 ? " arms" : "") + ((i & 4) != 0 ? " noplate" : ""), t);
		}
		for (boolean base : new boolean[] {true, false}) {
			CompoundTag t = kind("minecraft:end_crystal");
			t.putBoolean("ShowBottom", base);
			kinds.put("minecraft:end_crystal" + (base ? "" : " nobase"), t);
		}
		mc.level.registryAccess().lookupOrThrow(Registries.PAINTING_VARIANT).listElements().forEach(h -> {
			CompoundTag t = kind("minecraft:painting");
			t.putString("variant", h.key().identifier().toString());
			t.put("block_pos", new IntArrayTag(new int[3]));
			kinds.put("minecraft:painting " + h.key().identifier(), t);
		});
		return kinds;
	}

	private static CompoundTag kind(String id) {
		CompoundTag t = new CompoundTag();
		t.putString("id", id);
		return t;
	}

	/** Records every kind's look in the open world and adds them, with their textures, to the saved table. */
	private static void entities(Minecraft mc) {
		String key = saved;
		entitiesSaved = key;
		JsonObject looks = new JsonObject();
		for (var e : entityKinds(mc).entrySet()) {
			JsonArray look = Recorder.json(Recorder.entity(e.getValue(), mc.level));
			if (!look.isEmpty()) looks.add(e.getKey(), look);
		}
		// Generated sprites (painting art here) have no file, so they're encoded now, on the thread that owns the atlas.
		Map<String, byte[]> pngs = new HashMap<>();
		for (var e : looks.entrySet())
			for (JsonElement q : e.getValue().getAsJsonArray()) {
				Identifier id = Identifier.parse(q.getAsJsonArray().get(0).getAsString());
				if (pngs.containsKey(id.toString()) || mc.getResourceManager().getResource(id.withPath(p -> "textures/" + p + ".png")).isPresent()) continue;
				byte[] png = Recorder.png(id);
				if (png != null) pngs.put(id.toString(), png);
			}
		JsonObject table = new JsonObject();
		table.add("entities", looks);
		writing = true;
		Util.ioPool().execute(() -> {
			try {
				writeEntities(mc, key, table, pngs);
			} finally {
				writing = false;
			}
		});
	}

	private static void writeEntities(Minecraft mc, String key, JsonObject table, Map<String, byte[]> pngs) {
		try {
			Set<String> sprites = new HashSet<>();
			for (var e : table.getAsJsonObject("entities").entrySet()) for (JsonElement q : e.getValue().getAsJsonArray()) sprites.add(q.getAsJsonArray().get(0).getAsString());
			for (String sprite : sprites) {
				Identifier id = Identifier.parse(sprite);
				Path file = DIR.resolve("tex").resolve(id.getNamespace()).resolve(id.getPath() + ".png");
				Files.createDirectories(file.getParent());
				if (pngs.containsKey(sprite)) {
					Files.write(file, pngs.get(sprite));
					continue;
				}
				if (Files.exists(file)) continue; // saved with the block table
				var res = mc.getResourceManager().getResource(id.withPath(p -> "textures/" + p + ".png"));
				if (res.isEmpty()) continue;
				try (InputStream in = res.get().open(); OutputStream o = Files.newOutputStream(file)) {
					in.transferTo(o);
				}
			}
			Path tmp = DIR.resolve("entities.json.gz.tmp");
			try (Writer w = new java.io.OutputStreamWriter(new GZIPOutputStream(Files.newOutputStream(tmp)), StandardCharsets.UTF_8)) {
				w.write(table.toString());
			}
			Files.move(tmp, DIR.resolve("entities.json.gz"), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
			Files.writeString(DIR.resolve("entities-key.txt"), key);
		} catch (IOException | RuntimeException e) {
			LitWeb.LOG.warn("Could not save the entity looks for the desktop app", e);
		}
	}

	/** Writes to a temporary folder first, so the app never reads half a table. */
	private static void write(Minecraft mc, String key, JsonObject table) {
		Path tmp = DIR.resolveSibling(DIR.getFileName() + ".tmp");
		try {
			delete(tmp);
			Files.createDirectories(tmp);
			JsonObject names = new JsonObject();
			JsonObject inherited = new JsonObject();
			for (String lang : Names.LANGS) {
				JsonObject ids = new JsonObject();
				names.add(lang, Names.in(lang, ids));
				if (ids.size() > 0) inherited.add(lang, ids);
			}
			table.add("inheritedEnglish", inherited);
			table.add("names", names);
			try (Writer w = new java.io.OutputStreamWriter(new GZIPOutputStream(Files.newOutputStream(tmp.resolve("states.json.gz"))), StandardCharsets.UTF_8)) {
				w.write(table.toString());
			}
			Set<String> sprites = new HashSet<>();
			for (JsonElement t : table.getAsJsonArray("tex")) sprites.add(t.getAsJsonObject().get("id").getAsString());
			for (var e : table.getAsJsonObject("items").entrySet()) if (!e.getValue().getAsString().isEmpty()) sprites.add(e.getValue().getAsString());
			for (String k : List.of("frames", "looks"))
				for (var e : table.getAsJsonObject(k).entrySet()) for (JsonElement q : e.getValue().getAsJsonArray()) sprites.add(q.getAsJsonArray().get(0).getAsString());
			// Textures only block entities draw, which no block state names: sign letters, banner patterns, pot sherds.
			sprites.add("minecraft:font/ascii");
			for (String dir : List.of("textures/entity/banner", "textures/entity/decorated_pot"))
				for (Identifier f : mc.getResourceManager().listResources(dir, f -> f.getPath().endsWith(".png")).keySet())
					sprites.add(f.withPath(p -> p.substring("textures/".length(), p.length() - ".png".length())).toString());
			for (String sprite : sprites) {
				Identifier id = Identifier.parse(sprite);
				var res = mc.getResourceManager().getResource(id.withPath(p -> "textures/" + p + ".png"));
				if (res.isEmpty()) continue;
				Path file = tmp.resolve("tex").resolve(id.getNamespace()).resolve(id.getPath() + ".png");
				Files.createDirectories(file.getParent());
				try (InputStream in = res.get().open(); OutputStream o = Files.newOutputStream(file)) {
					in.transferTo(o);
				}
			}
			Files.writeString(tmp.resolve("key.txt"), key);
			delete(DIR);
			Files.move(tmp, DIR, StandardCopyOption.ATOMIC_MOVE);
		} catch (IOException | RuntimeException e) {
			LitWeb.LOG.warn("Could not save the block table for the desktop app", e);
		}
	}

	private static void delete(Path dir) throws IOException {
		if (Files.notExists(dir)) return;
		try (var files = Files.walk(dir)) {
			for (Path p : files.sorted(java.util.Comparator.reverseOrder()).toList()) Files.delete(p);
		}
	}
}
//?}
