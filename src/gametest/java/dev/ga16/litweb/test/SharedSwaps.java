package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.call;
import static dev.ga16.litweb.test.EndToEndTest.check;
import static dev.ga16.litweb.test.EndToEndTest.json;
import static dev.ga16.litweb.test.EndToEndTest.send;

import com.google.gson.JsonObject;
import dev.ga16.litweb.Volume;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
//? if >=1.21.4 {
import net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext;
//?} else {
/*import dev.ga16.litweb.test.legacy.ClientGameTests.TestServerContext;
*///?}
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.storage.LevelResource;

final class SharedSwaps {
	static void build(TestServerContext s) {
		s.runCommand("setblock 19 -59 3 lectern[has_book=true]{Book:{id:\"minecraft:writable_book\",count:1}}");
	}

	static void verify(EndToEndTest.Views v) throws IOException {
		var ctx = v.ctx();
		Path dir = v.server().computeOnServer(s -> s.getWorldPath(LevelResource.ROOT).resolve("litweb"));
		String id = v.sharedId();
		Path file = dir.resolve(id + ".litematic"), bin = dir.resolve(id + ".bin"), contents = dir.resolve(id + ".contents.json");
		JsonObject before = shared(v);
		check(before.get("swapBlocks").getAsBoolean(), "the server offers in-place swaps");
		String body = "{\"id\":\"" + id + "\",\"updated\":" + before.get("updated") + ",\"swaps\":" + ReplacedFile.SWAPS + "}";
		check(send(ctx, "GET", "/api/swaps", null).statusCode() == 405, "only POST changes a copy");
		check(send(ctx, "POST", "/api/swaps", body.replace("minecraft:barrel", "minecraft:air")).statusCode() != 200, "no air swaps");
		byte[] placement = Files.readAllBytes(file), blocks = Files.readAllBytes(bin), wanted = Files.readAllBytes(contents);
		try {
			Files.write(file, new byte[0]);
			check(send(ctx, "POST", "/api/swaps", body).body().contains("read the shared placement"), "an unreadable placement stops the edit");
			check(Arrays.equals(blocks, Files.readAllBytes(bin)) && Arrays.equals(wanted, Files.readAllBytes(contents))
				&& shared(v).equals(before), "the rest of the share is untouched");
		} finally {
			Files.write(file, placement);
		}
		try {
			String missing = Files.readString(contents).replace("minecraft:bread", "absentmod:bread");
			Files.writeString(contents, missing);
			check(send(ctx, "POST", "/api/swaps", body).body().contains("can't read every item"), "missing items stop the edit");
			check(missing.equals(Files.readString(contents)) && Arrays.equals(placement, Files.readAllBytes(file))
				&& Arrays.equals(blocks, Files.readAllBytes(bin)) && shared(v).equals(before), "missing stacks survive a failed swap");
		} finally {
			Files.write(contents, wanted);
		}
		CompoundTag root = NbtIo.readCompressed(file, NbtAccounter.unlimitedHeap());
		CompoundTag regions = regions(root), placements = (CompoundTag) root.get("SubRegions");
		CompoundTag disabled = ((CompoundTag) placements.get("Unnamed")).copy();
		disabled.putBoolean("Enabled", false);
		placements.put("Hidden", disabled);
		regions.put("Hidden", regions.get("Unnamed").copy());
		NbtIo.writeCompressed(root, file);
		call(ctx, "POST", "/api/swaps", body);
		check(regions.get("Hidden").equals(regions(NbtIo.readCompressed(file, NbtAccounter.unlimitedHeap())).get("Hidden")),
			"a disabled region keeps its original blocks and inventories");
		JsonObject after = shared(v);
		check(after.get("updated").getAsLong() > before.get("updated").getAsLong() && !before.get("hash").equals(after.get("hash")), "new revision pushed");
		check(send(ctx, "POST", "/api/swaps", body).body().contains("shared copy changed"), "a stale preview can't overwrite it");
		Volume plan = Volume.decode(Files.readAllBytes(bin));
		check(after.get("hash").getAsString().equals(plan.hash()) && plan.palette.stream().noneMatch(b -> b != null && b.is(Blocks.OAK_PLANKS)), "updated plan on disk");
		for (String field : new String[] {"updated", "hash"}) after.add(field, before.get(field));
		check(after.equals(before), "only blocks and revision change: " + after);
		Path temp = Files.createTempDirectory("litescape-swapped");
		NbtIo.writeCompressed((CompoundTag) NbtIo.readCompressed(file, NbtAccounter.unlimitedHeap()).get("Schematics"), temp.resolve("shared.litematic"));
		ReplacedFile.replaced(v, temp, "shared.litematic");
		check(Files.readString(contents).contains("minecraft:bread"), "barrel keeps its bread");
		check(Files.readString(contents).contains("minecraft:writable_book"), "lectern holds a book");
		call(ctx, "POST", "/api/swaps", "{\"id\":\"" + id + "\",\"updated\":" + shared(v).get("updated")
			+ ",\"swaps\":[[\"minecraft:hopper\",\"minecraft:stone\"],[\"minecraft:lectern\",\"minecraft:barrel\"]]}");
		check(!Files.readString(contents).replaceAll("\\s", "").contains("\"p\":[38,-60,13]"), "no hopper contents expected in stone");
		check(!Files.readString(contents).contains("minecraft:writable_book"), "a barrel does not load the lectern's Book tag");
		call(ctx, "POST", "/api/swaps", "{\"id\":\"" + id + "\",\"updated\":" + shared(v).get("updated")
			+ ",\"swaps\":[[\"minecraft:barrel\",\"minecraft:lectern\"]]}");
		String restored = Files.readString(contents);
		check(restored.contains("minecraft:writable_book") && !restored.contains("minecraft:bread"), "lecterns load Book, not Items");
		// A rotated copy adds a stair facing in world coordinates. The saved schematic stores the inverse rotation.
		CompoundTag rotated = NbtIo.readCompressed(file, NbtAccounter.unlimitedHeap());
		rotated.putInt("Rotation", Rotation.CLOCKWISE_90.ordinal());
		NbtIo.writeCompressed(rotated, file);
		call(ctx, "POST", "/api/swaps", "{\"id\":\"" + id + "\",\"updated\":" + shared(v).get("updated")
			+ ",\"swaps\":[[\"minecraft:spruce_planks\",\"minecraft:oak_stairs\"]]}");
		NbtIo.writeCompressed((CompoundTag) NbtIo.readCompressed(file, NbtAccounter.unlimitedHeap()).get("Schematics"), temp.resolve("shared.litematic"));
		var stairs = ReplacedFile.load(v, temp, "shared.litematic").getSubRegionContainer("Unnamed").get(8, 4, 1);
		check(stairs.rotate(Rotation.CLOCKWISE_90) == Blocks.OAK_STAIRS.defaultBlockState()
			&& Volume.decode(Files.readAllBytes(bin)).palette.contains(Blocks.OAK_STAIRS.defaultBlockState()), "placed stairs face as previewed: " + stairs);
		Files.delete(temp.resolve("shared.litematic"));
		Files.delete(temp);
		call(ctx, "POST", "/api/share?id=" + v.placementId() + "&margin=" + before.get("margin"));
		check(shared(v).get("hash").equals(before.get("hash")), "owner restores the original placement");
	}

	private static CompoundTag regions(CompoundTag root) {
		return (CompoundTag) ((CompoundTag) root.get("Schematics")).get("Regions");
	}

	private static JsonObject shared(EndToEndTest.Views v) {
		for (var e : json(call(v.ctx(), "GET", "/api/state")).getAsJsonArray("shared"))
			if (e.getAsJsonObject().get("id").getAsString().equals(v.sharedId())) return e.getAsJsonObject();
		throw new AssertionError("Missing share " + v.sharedId());
	}
}
