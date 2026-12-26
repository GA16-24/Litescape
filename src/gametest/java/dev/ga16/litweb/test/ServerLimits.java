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
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.zip.DeflaterOutputStream;
import net.minecraft.core.BlockPos;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.storage.LevelResource;

/** What the server bounds for each player: share names, decoded shares kept in memory, heavy requests, and contribution saves that fail. */
public final class ServerLimits {
	private static volatile long allowanceMillis;

	public static long allowanceTime() {
		long now = allowanceMillis;
		return now == 0 ? System.currentTimeMillis() : now;
	}

	static void verify(EndToEndTest.Views v, EndToEndTest test) throws IOException {
		var ctx = v.ctx();
		LinkedHashMap<String, Volume> cache = new LinkedHashMap<>(16, 0.75f, true);
		LitWeb.cache(cache, "a", new Volume(0, 0, 0, 10, 1, 1), 25);
		LitWeb.cache(cache, "b", new Volume(0, 0, 0, 10, 1, 1), 25);
		cache.get("a");
		LitWeb.cache(cache, "c", new Volume(0, 0, 0, 10, 1, 1), 25);
		check(cache.keySet().equals(java.util.Set.of("a", "c")), "decoded shares over the limit drop the least recently used: " + cache.keySet());

		String small = ok(upload(v, "limits-small", "\u0007Long\nname " + "x".repeat(300), encoded(-1000, -60, -1000, 1, 1, 1, "minecraft:stone")));
		String name = shared(v, small).get("name").getAsString();
		check(name.equals(("Long name " + "x".repeat(300)).substring(0, 100)), "a share's name is one line of at most 100 characters: " + name);

		// A failed save of contribution counts is tried again, not dropped.
		Path dir = v.server().computeOnServer(s -> s.getWorldPath(LevelResource.ROOT).resolve("litweb"));
		check(dir.toFile().setWritable(false), "the shares folder can be made read-only");
		boolean readOnly = !Files.isWritable(dir); // as root it stays writable, and only the save itself is checked
		try {
			v.server().runOnServer(s -> LitWeb.onPlaced(s.getPlayerList().getPlayers().getFirst(), new BlockPos(-1000, -60, -1000), Blocks.STONE.defaultBlockState()));
			int from = v.server().computeOnServer(MinecraftServer::getTickCount);
			// Fetch the client textures while the server ticks toward its next save. They don't use the shares folder.
			test.saveTextures(ctx);
			if (readOnly) {
				for (int i = 0; i < 600 && v.server().computeOnServer(MinecraftServer::getTickCount) < from + 101; i++) ctx.waitTicks(5); // past one flush, which fails
				check(v.server().computeOnServer(MinecraftServer::getTickCount) >= from + 101, "the server ran past a contribution flush");
				check(shared(v, small).getAsJsonObject("contributors").isEmpty(), "no contributors are pushed while the save fails");
			}
		} finally {
			check(dir.toFile().setWritable(true), "the shares folder is writable again");
		}
		JsonObject contributors = null;
		for (int i = 0; i < 60 && (contributors == null || contributors.isEmpty()); i++) {
			if (i != 0) ctx.waitTicks(10);
			contributors = shared(v, small).getAsJsonObject("contributors");
		}
		check(contributors != null && !contributors.isEmpty(), "the contribution is saved once the folder is writable again");

		byte[] unknown = encoded(-1000, -60, -1000, 1, 1, 1, "absentmod:roof");
		check(ok(upload(v, "limits-small", "Unknown", unknown)).equals(small), "existing copy with a missing mod");
		String edit = "{\"id\":\"" + small + "\",\"updated\":" + shared(v, small).get("updated") + ",\"swaps\":[[\"minecraft:stone\",\"minecraft:dirt\"]]}";
		check(request(v, "swaps", edit, new byte[0]).contains("can't read every block")
			&& java.util.Arrays.equals(unknown, Files.readAllBytes(dir.resolve(small + ".bin"))), "a swap can't save air over missing blocks");

		op(v, true); // region reads are for operators by default, and the test player isn't one
		try {
			byte[] twice = LitWeb.writeBoxes(List.of(new int[] {0, -64, 0, 255, -1, 255}, new int[] {0, -64, 0, 255, -1, 255}));
			String read = request(v, "region", "", twice);
			check(read.contains("too large"), "a region read counts each box, not just their union: " + read);
			byte[] apart = LitWeb.writeBoxes(List.of(new int[] {0, 0, 0, 0, 0, 0}, new int[] {2_098_175, 2_098_175, 2_098_175, 2_098_175, 2_098_175, 2_098_175}));
			read = request(v, "region", "", apart);
			check(read.contains("too large"), "a region read sizes the union without overflowing: " + read);

			byte[] big = encoded(1000, -64, 1000, 256, 256, 256, "minecraft:air");
			String busy = "error:" + LitWeb.BUSY;
			byte[] one = LitWeb.writeBoxes(List.of(new int[] {0, -60, 0, 0, -60, 0}));
			// Start fully refilled, then hold the allowance clock still even across slow uploads.
			long start = System.currentTimeMillis() + 60_000;
			allowanceMillis = start;
			ok(upload(v, "limits-big", "Big", big));
			ok(upload(v, "limits-big", "Big", big));
			check(upload(v, "limits-big", "Big", big).equals(busy), "a third maximum share exceeds the burst");
			// The two decoded volumes use the entire burst. Their compressed bytes put us in debt.
			refill(v, one, busy, start, 2L * big.length);
			allowanceMillis++; // cover the one-block probe even if the balance reached exactly zero
			check(upload(v, "limits-big", "Big", big).startsWith("ok:"), "once refilled, a share of the largest size goes through");
			check(request(v, "region", "", one).equals(busy), "a region read waits for the allowance");
			check(request(v, "get", small, new byte[0]).equals(busy), "downloading a share waits for the allowance");
			String view = "/api/view?type=shared&id=" + small;
			check(EndToEndTest.send(ctx, "GET", view, null).statusCode() == 429, "a busy share download can be retried");
			check(request(v, "capture", "{\"id\":\"" + small + "\",\"margin\":0}", new byte[0]).equals(busy), "a capture waits for the allowance");
			check(request(v, "recipes", "", new byte[0]).equals(busy), "a recipe table waits for the allowance");
			refill(v, one, busy, start, 3L * big.length + Volume.MAX_VOLUME + 1);
			allowanceMillis += 2000; // leave four million units for the following swap checks
			check(EndToEndTest.send(ctx, "GET", view, null).statusCode() == 200, "the share downloads once the allowance recovers");
		} finally {
			allowanceMillis = 0;
			op(v, false);
		}

		for (JsonElement e : json(call(ctx, "GET", "/api/state")).getAsJsonArray("shared")) {
			String id = e.getAsJsonObject().get("id").getAsString();
			if (id.equals(small) || e.getAsJsonObject().get("name").getAsString().equals("Big")) call(ctx, "POST", "/api/unshare?id=" + id);
		}
	}

	private static void op(EndToEndTest.Views v, boolean on) {
		v.server().runOnServer(s -> {
			var list = s.getPlayerList();
			var p = list.getPlayers().getFirst();
			//? if >=1.21.9 {
			if (on) list.op(p.nameAndId());
			else list.deop(p.nameAndId());
			//?} else {
			/*if (on) list.op(p.getGameProfile());
			else list.deop(p.getGameProfile());
			*///?}
		});
	}

	private static void refill(EndToEndTest.Views v, byte[] one, String busy, long start, long spentOverBurst) {
		long recovered = start + Math.ceilDiv(spentOverBurst, 2000L);
		allowanceMillis = recovered - 1;
		check(request(v, "region", "", one).equals(busy), "still in debt one millisecond before refill");
		allowanceMillis = recovered;
		String again = request(v, "region", "", one);
		check(again.startsWith("ok:"), "the allowance refills: " + again);
	}

	private static String ok(String reply) {
		check(reply.startsWith("ok:"), "shared: " + reply);
		return reply.substring(3);
	}

	/** The share as the list pushed to this player has it. */
	private static JsonObject shared(EndToEndTest.Views v, String id) {
		for (JsonElement e : json(call(v.ctx(), "GET", "/api/state")).getAsJsonArray("shared"))
			if (e.getAsJsonObject().get("id").getAsString().equals(id)) return e.getAsJsonObject();
		throw new AssertionError("Failed: share " + id + " is listed");
	}

	/** Volume.encode's format by hand: a box of one block state. */
	private static byte[] encoded(int x, int y, int z, int sx, int sy, int sz, String state) throws IOException {
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();
		try (DataOutputStream out = new DataOutputStream(new DeflaterOutputStream(bytes))) {
			for (int n : new int[] {x, y, z, sx, sy, sz, 2}) out.writeInt(n);
			out.writeUTF("minecraft:air");
			out.writeUTF(state);
			byte[] row = new byte[sx * 2];
			for (int i = 0; i < sx; i++) row[i * 2 + 1] = (byte) (state.equals("minecraft:air") ? 0 : 1);
			for (int i = 0; i < sy * sz; i++) out.write(row);
		}
		return bytes.toByteArray();
	}

	/** "ok:" and the reply, or "error:" and the server's message; Bridge is package-private, so it's reached reflectively. */
	private static String request(EndToEndTest.Views v, String op, String arg, byte[] data) {
		return await(v, "request", new Class<?>[] {String.class, String.class, byte[].class}, op, arg, data);
	}

	private static String upload(EndToEndTest.Views v, String key, String name, byte[] data) {
		return await(v, "upload", new Class<?>[] {String.class, String.class, String.class, int.class, int.class, int.class, byte[].class, JsonObject.class},
			key, name, "", 0, 0, -1, data, new JsonObject());
	}

	private static String await(EndToEndTest.Views v, String method, Class<?>[] types, Object... args) {
		CompletableFuture<?> f = v.ctx().computeOnClient(unused -> {
			try {
				var m = Class.forName("dev.ga16.litweb.client.Bridge").getDeclaredMethod(method, types);
				m.setAccessible(true);
				return (CompletableFuture<?>) m.invoke(null, args);
			} catch (ReflectiveOperationException e) {
				throw new IllegalStateException(e);
			}
		});
		v.ctx().waitFor(unused -> f.isDone(), 2400);
		try {
			return "ok:" + new String((byte[]) f.join(), StandardCharsets.UTF_8);
		} catch (java.util.concurrent.CompletionException e) {
			return "error:" + e.getCause().getMessage();
		}
	}
}
