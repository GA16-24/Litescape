package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.call;
import static dev.ga16.litweb.test.EndToEndTest.check;
import static dev.ga16.litweb.test.EndToEndTest.json;

import com.google.gson.JsonObject;
import dev.ga16.litweb.Volume;
import dev.ga16.litweb.client.Changes;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;

/** What changed since the copy of a share opened before: the copy kept on disk, and how the two versions line up. */
final class WhatChanged {
	static void verify(EndToEndTest.Views v) {
		var ctx = v.ctx();
		String shared = v.sharedId(), placement = v.placementId();
		String view = "/api/view?type=shared&id=" + shared;
		JsonObject sh = json(call(ctx, "GET", "/api/state")).getAsJsonArray("shared").get(0).getAsJsonObject();
		String origin = sh.get("origin").toString(), back = origin.substring(1, origin.length() - 1);
		int margin = sh.get("margin").getAsInt();
		call(ctx, "GET", view);
		call(ctx, "POST", "/api/share?id=" + placement + "&margin=" + margin + "&at=32,-63,1");
		for (int i = 0; i < 40 && !sh.get("origin").toString().equals("[32,-63,1]"); i++) {
			if (i != 0) ctx.waitTicks(5);
			sh = json(call(ctx, "GET", "/api/state")).getAsJsonArray("shared").get(0).getAsJsonObject();
		}
		check(json(call(ctx, "GET", view)).has("changed"), "the share moved since it was opened, so the view offers a comparison");
		JsonObject c = json(call(ctx, "GET", "/api/changes?id=" + shared));
		check(c.has("moved") && c.get("added").getAsInt() + c.get("removed").getAsInt() + c.get("changed").getAsInt() == 0 && c.getAsJsonObject("materials").isEmpty(),
			"a moved share with the same blocks compares by its corner and finds nothing changed: " + c);
		Path account = Path.of(System.getProperty("user.home"), ".litescape", ctx.computeOnClient(mc -> mc.getUser().getProfileId()).toString());
		try (var files = Files.walk(account)) {
			check(files.filter(f -> f.getFileName().toString().startsWith(shared + ".prev.")).count() == 2, "the earlier copy and its dimension are kept beside the copy");
		} catch (IOException e) {
			throw new java.io.UncheckedIOException(e);
		}
		call(ctx, "POST", "/api/share?id=" + placement + "&margin=" + margin + "&at=" + back);
		for (int i = 0; i < 40 && !sh.get("origin").toString().equals(origin); i++) {
			if (i != 0) ctx.waitTicks(5);
			sh = json(call(ctx, "GET", "/api/state")).getAsJsonArray("shared").get(0).getAsJsonObject();
		}
		call(ctx, "GET", view);

		Volume was = row(0, Blocks.STONE.defaultBlockState(), Blocks.STONE.defaultBlockState(), Blocks.AIR.defaultBlockState());
		Volume now = row(0, Blocks.STONE.defaultBlockState(), Blocks.DIRT.defaultBlockState(), Blocks.OAK_PLANKS.defaultBlockState());
		JsonObject d = Changes.between(was, now, true);
		check(!d.has("moved") && d.get("added").getAsInt() == 1 && d.get("removed").getAsInt() == 0 && d.get("changed").getAsInt() == 1,
			"in place: one block added, one changed: " + d);
		check(d.get("at").toString().equals("[1,0,0,2,0,0]") && d.get("was").toString().equals("[1,0]"), "listed by position with what was there: " + d);
		check(d.getAsJsonObject("materials").toString().equals("{\"minecraft:dirt\":1,\"minecraft:oak_planks\":1,\"minecraft:stone\":-1}"), "materials summed: " + d);
		check(Changes.between(was, was, false).has("moved"), "the same box in another dimension compares by its corner");
		Volume wider = row(0, Blocks.STONE.defaultBlockState(), Blocks.STONE.defaultBlockState(), Blocks.AIR.defaultBlockState(), Blocks.GLASS.defaultBlockState());
		JsonObject grown = Changes.between(was, wider, true);
		check(!grown.has("moved") && !grown.has("apart") && grown.get("at").toString().equals("[3,0,0]"), "grown in place compares by world position: " + grown);
		check(Changes.between(was, row(100, Blocks.STONE.defaultBlockState(), Blocks.STONE.defaultBlockState(), Blocks.AIR.defaultBlockState(), Blocks.GLASS.defaultBlockState()), true)
			.has("apart"), "resized and moved away: only the materials compare");
		check(Changes.between(was, wider, false).has("apart"), "resized in another dimension: only the materials compare");
		check(Changes.between(new Volume(0, 0, 0, 4097, 1, 1), new Volume(0, 0, 0, 1, 4097, 1), true).has("apart"), "a joint box too big to walk compares only the materials");
	}

	/** One row of blocks along x from (x0, 0, 0). */
	private static Volume row(int x0, BlockState... states) {
		Volume v = new Volume(x0, 0, 0, states.length, 1, 1);
		for (int i = 0; i < states.length; i++) v.set(new BlockPos(x0 + i, 0, 0), states[i]);
		return v;
	}
}
