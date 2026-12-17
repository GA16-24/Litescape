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
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.storage.LevelResource;

final class SharedSwaps {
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
		call(ctx, "POST", "/api/swaps", body);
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
		Files.delete(temp.resolve("shared.litematic"));
		Files.delete(temp);
		check(Files.readString(contents).contains("minecraft:bread"), "barrel keeps its bread");
		call(ctx, "POST", "/api/swaps", "{\"id\":\"" + id + "\",\"updated\":" + shared(v).get("updated")
			+ ",\"swaps\":[[\"minecraft:hopper\",\"minecraft:stone\"]]}");
		check(!Files.readString(contents).replaceAll("\\s", "").contains("\"p\":[38,-60,13]"), "no hopper contents expected in stone");
		call(ctx, "POST", "/api/share?id=" + v.placementId() + "&margin=" + before.get("margin"));
		check(shared(v).get("hash").equals(before.get("hash")), "owner restores the original placement");
	}

	private static JsonObject shared(EndToEndTest.Views v) {
		for (var e : json(call(v.ctx(), "GET", "/api/state")).getAsJsonArray("shared"))
			if (e.getAsJsonObject().get("id").getAsString().equals(v.sharedId())) return e.getAsJsonObject();
		throw new AssertionError("Missing share " + v.sharedId());
	}
}
