package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.call;
import static dev.ga16.litweb.test.EndToEndTest.check;
import static dev.ga16.litweb.test.EndToEndTest.json;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import dev.ga16.litweb.LitWeb;
import dev.ga16.litweb.Volume;
import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.zip.DeflaterOutputStream;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.block.Blocks;

/** A share whose palette has more than 32767 entries: its blocks read the same everywhere the mod looks them up. */
final class WidePalette {
	private static final int SIZE = 40_000, X = 200, Y = -60, Z = 200;

	static void verify(EndToEndTest.Views v) throws IOException {
		var ctx = v.ctx();
		byte[] data = encoded();
		Volume wide = Volume.decode(data);
		check(wide.state(0).is(Blocks.STONE) && wide.state(1).isAir(), "a high palette index reads its own entry");
		check(Volume.merge(List.of(wide)).state(0).is(Blocks.STONE), "merge keeps a block with a high palette index");
		Volume around = Volume.around(wide, new Volume(X - 1, Y - 1, Z - 1, 4, 3, 3));
		check(around != null && around.state(around.at(1, 1, 1)).is(Blocks.STONE), "the surroundings keep a block with a high palette index");

		String id = upload(v, data, 0);
		v.server().runOnServer(server -> LitWeb.onPlaced(server.getPlayerList().getPlayers().getFirst(), new BlockPos(X, Y, Z), Blocks.STONE.defaultBlockState()));
		JsonObject contributors = null;
		for (int i = 0; i < 60 && contributors == null; i++) {
			if (i != 0) ctx.waitTicks(10);
			for (JsonElement e : json(call(ctx, "GET", "/api/state")).getAsJsonArray("shared")) {
				JsonObject cs = e.getAsJsonObject().getAsJsonObject("contributors");
				if (e.getAsJsonObject().get("id").getAsString().equals(id) && cs != null && !cs.isEmpty()) contributors = cs;
			}
		}
		check(contributors != null, "a block placed on a high palette index counts");
		ClaimedMaterials.verifyPalette(v, id);
		check(upload(v, data, 1).equals(id), "surroundings capture around a high palette index");
		check(json(call(ctx, "GET", "/api/view?type=shared&id=" + id)).has("terrainFrom"), "the view of it shows its surroundings");
		call(ctx, "POST", "/api/unshare?id=" + id);
	}

	/** Volume.encode's format by hand: a 2×1×1 box whose first voxel is stone at palette index SIZE - 1. */
	private static byte[] encoded() throws IOException {
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();
		try (DataOutputStream out = new DataOutputStream(new DeflaterOutputStream(bytes))) {
			for (int n : new int[] {X, Y, Z, 2, 1, 1, SIZE}) out.writeInt(n);
			out.writeUTF("minecraft:air");
			for (int i = 1; i < SIZE - 1; i++) out.writeUTF("minecraft:dirt");
			out.writeUTF("minecraft:stone");
			out.writeShort(SIZE - 1);
			out.writeShort(0);
		}
		return bytes.toByteArray();
	}

	/** Shares `data` as the client does (Bridge.upload is package-private), returning the share's id. */
	private static String upload(EndToEndTest.Views v, byte[] data, int margin) {
		CompletableFuture<?> f = v.ctx().computeOnClient(unused -> {
			try {
				var m = Class.forName("dev.ga16.litweb.client.Bridge").getDeclaredMethod("upload", String.class, String.class, String.class, int.class, int.class,
					int.class, byte[].class, JsonObject.class);
				m.setAccessible(true);
				return (CompletableFuture<?>) m.invoke(null, "wide-palette", "Wide palette", "", margin, 0, -1, data, new JsonObject());
			} catch (ReflectiveOperationException e) {
				throw new IllegalStateException(e);
			}
		});
		v.ctx().waitFor(unused -> f.isDone(), 1200);
		try {
			return new String((byte[]) f.join(), java.nio.charset.StandardCharsets.UTF_8);
		} catch (java.util.concurrent.CompletionException e) {
			throw new AssertionError("Failed: sharing a high palette index (margin " + margin + "): " + e.getCause().getMessage());
		}
	}
}
