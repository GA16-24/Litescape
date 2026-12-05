package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.check;

import fi.dy.masa.litematica.schematic.LitematicaSchematic;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.block.Blocks;

/** The desktop app's copy of the cottage with blocks replaced (desktop/replace.test.mjs writes it) loads in Litematica. */
final class ReplacedFile {
	static void verify(EndToEndTest.Views v) throws IOException {
		Path dir = Files.createTempDirectory("litescape-replaced");
		try (var in = ReplacedFile.class.getResourceAsStream("/litescape/cottage-replaced.litematic")) {
			Files.copy(in, dir.resolve("cottage-replaced.litematic"));
		}
		// On the client thread: Litematica tells the player when a file comes from a newer Minecraft.
		//? if >=1.21.5 {
		LitematicaSchematic s = v.ctx().computeOnClient(unused -> LitematicaSchematic.createFromFile(dir, "cottage-replaced.litematic"));
		//?} else
		//LitematicaSchematic s = v.ctx().computeOnClient(unused -> LitematicaSchematic.createFromFile(dir.toFile(), "cottage-replaced.litematic"));
		check(s != null, "the replaced cottage loads");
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
		check(!oak && spruce, "oak planks became spruce planks");
		String barrel = String.valueOf(entities.get(new BlockPos(6, 3, 6)));
		check(blocks.get(6, 3, 6).is(Blocks.BARREL) && barrel.contains("minecraft:barrel") && barrel.contains("minecraft:bread"), "the chest became a barrel with its bread: " + barrel);
		check(blocks.get(3, 3, 1).is(Blocks.CHEST) && String.valueOf(entities.get(new BlockPos(3, 3, 1))).contains("minecraft:chest"), "the trapped chest became a chest");
		check(blocks.get(17, 3, 1).is(Blocks.SPRUCE_SIGN) && String.valueOf(entities.get(new BlockPos(17, 3, 1))).contains("front_text"), "the sign kept its text");
		check(blocks.get(4, 3, 1).is(Blocks.STONE) && !entities.containsKey(new BlockPos(4, 3, 1)), "the ender chest became stone without a block entity");
	}
}
