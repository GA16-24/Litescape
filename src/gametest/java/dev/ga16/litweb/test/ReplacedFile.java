package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.call;
import static dev.ga16.litweb.test.EndToEndTest.check;
import static dev.ga16.litweb.test.EndToEndTest.json;

import dev.ga16.litweb.Volume;
import fi.dy.masa.litematica.data.DataManager;
import fi.dy.masa.litematica.schematic.LitematicaSchematic;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import net.minecraft.core.BlockPos;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.storage.LevelResource;

/**
 * The cottage with blocks replaced loads in Litematica: the desktop app's copy (desktop/replace.test.mjs writes it),
 * the same swaps saved from the placement in game into Litematica's schematics folder, and the owner's shared copy.
 */
final class ReplacedFile {
	static final String SWAPS = "[[\"minecraft:oak_planks\",\"minecraft:spruce_planks\"],[\"minecraft:chest\",\"minecraft:barrel\"],"
		+ "[\"minecraft:trapped_chest\",\"minecraft:chest\"],[\"minecraft:birch_sign\",\"minecraft:spruce_sign\"],[\"minecraft:ender_chest\",\"minecraft:stone\"]]";

	static void verify(EndToEndTest.Views v) throws IOException {
		Path dir = Files.createTempDirectory("litescape-replaced");
		try (var in = ReplacedFile.class.getResourceAsStream("/litescape/cottage-replaced.litematic")) {
			Files.copy(in, dir.resolve("cottage-replaced.litematic"));
		}
		replaced(v, dir, "cottage-replaced.litematic");

		//? if >=1.21.5 {
		Path schematics = v.ctx().computeOnClient(unused -> DataManager.getSchematicsBaseDirectory());
		//?} else
		//Path schematics = v.ctx().computeOnClient(unused -> DataManager.getSchematicsBaseDirectory().toPath());
		String name = "Cottage (replaced)";
		for (String f : new String[] {name, name + " 2"}) Files.deleteIfExists(schematics.resolve(f + ".litematic"));
		String save = "/api/placement/save?id=" + v.placementId() + "&name=" + URLEncoder.encode(name, StandardCharsets.UTF_8)
			+ "&swaps=" + URLEncoder.encode(SWAPS, StandardCharsets.UTF_8);
		String first = json(call(v.ctx(), "POST", save)).get("name").getAsString();
		String second = json(call(v.ctx(), "POST", save)).get("name").getAsString();
		check(first.equals(name + ".litematic") && second.equals(name + " 2.litematic"), "saved twice without overwriting: " + first + ", " + second);
		replaced(v, schematics, first);
		String live = v.ctx().computeOnClient(unused -> {
			for (var p : DataManager.getSchematicPlacementManager().getAllSchematicsPlacements()) {
				if (!p.getHashId().toString().equals(v.placementId())) continue;
				var s = p.getSchematic();
				return s.getSubRegionContainer("Unnamed").get(6, 3, 6) + " " + s.getBlockEntityMapForRegion("Unnamed").get(new BlockPos(6, 3, 6));
			}
			return "";
		});
		check(live.contains("minecraft:chest") && !live.contains("barrel"), "saving leaves the placement as it was: " + live);
		Files.delete(schematics.resolve(first));
		Files.delete(schematics.resolve(second));
		String refused = "";
		try {
			call(v.ctx(), "POST", "/api/placement/save?id=nope&name=x&swaps=%5B%5D");
		} catch (AssertionError e) {
			refused = e.getMessage();
		}
		check(refused.contains("Only Litematica placements can be saved here"), "only placements are saved: " + refused);
		sharedUpdate(v);
	}

	/** The owner's Update copy with the swaps: the share's blocks and its Litematica placement have them; without, they're back. */
	private static void sharedUpdate(EndToEndTest.Views v) throws IOException {
		String update = "/api/share?id=" + v.placementId() + "&margin=8";
		String before = hash(v);
		call(v.ctx(), "POST", update + "&swaps=" + URLEncoder.encode(SWAPS, StandardCharsets.UTF_8));
		String after = hash(v);
		for (int i = 0; i < 40 && after.equals(before); i++, v.ctx().waitTicks(5)) after = hash(v);
		check(!after.equals(before), "the shared copy's blocks changed: " + after);
		String view = call(v.ctx(), "GET", "/api/view?type=shared&id=" + v.sharedId());
		check(view.contains("\"minecraft:spruce_planks\"") && view.contains("\"minecraft:barrel\""), "the shared copy shows the replaced blocks");
		Path stored = v.server().computeOnServer(s -> s.getWorldPath(LevelResource.ROOT).resolve("litweb").resolve(v.sharedId() + ".litematic"));
		var palette = Volume.decode(Files.readAllBytes(stored.resolveSibling(v.sharedId() + ".bin"))).palette;
		check(palette.stream().noneMatch(b -> b != null && b.is(Blocks.OAK_PLANKS)), "no oak planks left in the shared blocks: " + palette);
		Path dir = Files.createTempDirectory("litescape-shared");
		NbtIo.writeCompressed((CompoundTag) NbtIo.readCompressed(stored, NbtAccounter.unlimitedHeap()).get("Schematics"), dir.resolve("shared.litematic"));
		replaced(v, dir, "shared.litematic");
		// A container swapped for a plain block takes its contents along: the server mustn't want items in stone.
		Path contents = stored.resolveSibling(v.sharedId() + ".contents.json");
		String hopper = "\"p\":[38,-60,13]", wanted = Files.readString(contents).replaceAll("\\s", "");
		check(wanted.contains(hopper) && wanted.contains("\"p\":[37,-60,7],\"s\":{\"0\":{\"id\":\"minecraft:bread\""), "the server checks the hopper, and the barrel's bread: " + wanted);
		call(v.ctx(), "POST", update + "&swaps=" + URLEncoder.encode("[[\"minecraft:hopper\",\"minecraft:stone\"]]", StandardCharsets.UTF_8));
		check(!Files.readString(contents).replaceAll("\\s", "").contains(hopper), "a hopper made stone holds nothing: " + Files.readString(contents));
		call(v.ctx(), "POST", update);
		String back = hash(v);
		for (int i = 0; i < 40 && !back.equals(before); i++, v.ctx().waitTicks(5)) back = hash(v);
		check(back.equals(before), "Update copy without swaps restores the blocks: " + back);
	}

	private static String hash(EndToEndTest.Views v) {
		for (var e : json(call(v.ctx(), "GET", "/api/state")).getAsJsonArray("shared"))
			if (e.getAsJsonObject().get("id").getAsString().equals(v.sharedId())) return String.valueOf(e.getAsJsonObject().get("hash"));
		return "";
	}

	/** Loads the saved cottage in Litematica for the placement and shared-copy checks. */
	static LitematicaSchematic load(EndToEndTest.Views v, Path dir, String file) {
		// On the client thread: Litematica tells the player when a file comes from a newer Minecraft.
		//? if >=1.21.5 {
		LitematicaSchematic s = v.ctx().computeOnClient(unused -> LitematicaSchematic.createFromFile(dir, file));
		//?} else
		//LitematicaSchematic s = v.ctx().computeOnClient(unused -> LitematicaSchematic.createFromFile(dir.toFile(), file));
		check(s != null, file + " loads");
		return s;
	}

	static void replaced(EndToEndTest.Views v, Path dir, String file) {
		LitematicaSchematic s = load(v, dir, file);
		var blocks = s.getSubRegionContainer("Unnamed");
		var entities = s.getBlockEntityMapForRegion("Unnamed");
		boolean oak = false, spruce = false;
		var size = blocks.getSize();
		for (int y = 0; y < size.getY(); y++)
			for (int z = 0; z < size.getZ(); z++)
				for (int x = 0; x < size.getX(); x++) {
					oak |= blocks.get(x, y, z).is(Blocks.OAK_PLANKS);
					spruce |= blocks.get(x, y, z).is(Blocks.SPRUCE_PLANKS);
				}
		check(!oak && spruce, file + ": oak planks became spruce planks");
		String barrel = String.valueOf(entities.get(new BlockPos(6, 3, 6)));
		check(blocks.get(6, 3, 6).is(Blocks.BARREL) && barrel.contains("minecraft:barrel") && barrel.contains("minecraft:bread"), file + ": the chest became a barrel with its bread: " + barrel);
		check(blocks.get(3, 3, 1).is(Blocks.CHEST) && String.valueOf(entities.get(new BlockPos(3, 3, 1))).contains("minecraft:chest"), file + ": the trapped chest became a chest");
		check(blocks.get(17, 3, 1).is(Blocks.SPRUCE_SIGN) && String.valueOf(entities.get(new BlockPos(17, 3, 1))).contains("front_text"), file + ": the sign kept its text");
		check(blocks.get(4, 3, 1).is(Blocks.STONE) && !entities.containsKey(new BlockPos(4, 3, 1)), file + ": the ender chest became stone without a block entity");
	}
}
