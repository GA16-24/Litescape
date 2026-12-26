package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.call;
import static dev.ga16.litweb.test.EndToEndTest.check;
import static dev.ga16.litweb.test.EndToEndTest.json;
import static dev.ga16.litweb.test.EndToEndTest.send;

import com.google.gson.JsonObject;
import dev.ga16.litweb.Volume;
import dev.ga16.litweb.client.Changes;
import dev.ga16.litweb.client.HandoffChecks;
import dev.ga16.litweb.client.Phone;
import java.io.IOException;
import java.net.InetAddress;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.Mirror;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.block.state.BlockState;

/** What changed since the copy of a share opened before: the copy kept on disk, and how the two versions line up. */
final class WhatChanged {
	static void verify(EndToEndTest.Views v) throws IOException {
		BlockState stone = Blocks.STONE.defaultBlockState(), dirt = Blocks.DIRT.defaultBlockState();
		JsonObject swap = Changes.between(row(-1, stone, dirt), row(-1, dirt, stone), true);
		check(swap.get("at").toString().equals("[-1,0,0,0,0,0]") && swap.get("changed").getAsInt() == 2
			&& swap.getAsJsonObject("materials").isEmpty(), "two replacements with identical totals: " + swap);
		BlockState repeater = Volume.parse("minecraft:repeater[delay=1,facing=north]");
		JsonObject delay = Changes.between(row(0, repeater), row(0, Volume.parse("minecraft:repeater[delay=4,facing=north]")), true);
		check(delay.get("changed").getAsInt() == 1 && delay.getAsJsonObject("materials").isEmpty()
			&& delay.get("states").toString().contains("delay=1") && delay.get("states").toString().contains("delay=4"), "one state edit: " + delay);
		handoff(v, stone, dirt, repeater);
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

	private static void handoff(EndToEndTest.Views v, BlockState stone, BlockState dirt, BlockState repeater) throws IOException {
		var ctx = v.ctx();
		String reply = ServerLimits.upload(v, "plan-test", "Plan", row(-1, stone, dirt).encode());
		check(reply.startsWith("ok:"), "plan upload: " + reply);
		String id = reply.substring(3);
		String view = "/api/view?type=shared&id=" + id, changes = "/api/changes?id=" + id;
		try {
			check(!json(call(ctx, "GET", view)).has("revision") && send(ctx, "GET", changes, null).statusCode() == 404, "no comparison on first open");
			String edit = "{\"id\":\"" + id + "\",\"updated\":" + ServerLimits.shared(v, id).get("updated") + ",\"swaps\":[[\"minecraft:stone\",\"minecraft:dirt\"]]}";
			check(SwapSuggestions.as(v, "Alice", "swaps", edit).contains("no longer shared"), "private plan");
			String access = "{\"id\":\"" + id + "\",\"access\":\"everyone\",\"players\":{}}";
			call(ctx, "POST", "/api/access", access);
			check(SwapSuggestions.as(v, "Alice", "swaps", edit).contains("operator"), "teammate cannot overwrite the plan");
			check(ServerLimits.upload(v, "plan-test", "Plan", row(-1, dirt, stone).encode()).equals(reply), "same share updated");
			check(SwapSuggestions.as(v, "Alice", "suggest", edit).contains("shared copy changed"), "stale suggestion refused");
			// The server hashed air before the missing block was restored. A stable, authorized view still opens.
			String hash = ctx.computeOnClient(mc -> HandoffChecks.listingHash(id, row(-1, Blocks.AIR.defaultBlockState(), stone).hash()));
			try {
				JsonObject restored = json(call(ctx, "GET", view));
				check(restored.has("blocks") && !restored.has("changed") && send(ctx, "GET", changes, null).statusCode() == 404, "unverified view did not rotate the first copy");
			} finally {
				ctx.runOnClient(mc -> HandoffChecks.listingHash(id, hash));
			}
			String swap = changes + "&revision=" + json(call(ctx, "GET", view)).get("revision").getAsString();
			JsonObject pair = json(call(ctx, "GET", swap));
			check(pair.keySet().equals(java.util.Set.of("materials", "before", "after")) && pair.getAsJsonObject("materials").isEmpty(), "only plan data: " + pair);
			check(pair.getAsJsonObject("before").get("palette").toString().equals("[\"minecraft:air\",\"minecraft:stone\",\"minecraft:dirt\"]")
				&& pair.getAsJsonObject("after").get("palette").toString().equals("[\"minecraft:air\",\"minecraft:dirt\",\"minecraft:stone\"]"), "swap palettes: " + pair);
			check(!json(call(ctx, "GET", changes)).has("before"), "legacy routes get no raw plan");
			check(send(ctx, "GET", swap + "&server=elsewhere", null).statusCode() == 404, "same id on a different server has no history");
			BlockState placed = repeater.mirror(Mirror.LEFT_RIGHT).rotate(Rotation.CLOCKWISE_90);
			ctx.runOnClient(mc -> HandoffChecks.listingHash(id, ""));
			try {
				JsonObject hashless = json(call(ctx, "GET", view));
				check(!hashless.has("revision") && hashless.has("summary"), "hashless view offers a summary only");
				String token = hashless.get("summary").getAsString();
				check(!json(call(ctx, "GET", changes + "&summary=" + token)).has("before")
					&& send(ctx, "GET", changes + "&revision=" + token, null).statusCode() == 409, "a hashless token cannot request raw plans");
			} finally {
				ctx.runOnClient(mc -> HandoffChecks.listingHash(id, hash));
			}
			boolean phone = Phone.lanAddress() != null;
			try {
				var get = phone ? paired(v) : null;
				String summary = "";
				if (get != null) {
					JsonObject opened = json(get.apply(view).body());
					check(opened.has("summary") && !opened.has("revision"), "paired view only gets the summary token");
					summary = changes + "&summary=" + opened.get("summary").getAsString();
					JsonObject result = json(get.apply(summary).body());
					check(!result.has("before") && !result.has("after") && result.get("changed").getAsInt() == 2, "paired summary, no copies");
					check(get.apply(swap).code() == 403, "paired request with a real raw token is forbidden");
				}
				check(ServerLimits.upload(v, "plan-test", "Plan", row(-1, placed).encode()).equals(reply), "placed repeater");
				check(send(ctx, "GET", swap, null).statusCode() == 409, "earlier window is stale before the next download");
				call(ctx, "GET", view);
				if (get != null) check(get.apply(summary).code() == 409, "paired window delayed across another window's download");
			} finally {
				if (phone) call(ctx, "POST", "/api/phone?on=false");
			}
			check(ServerLimits.upload(v, "plan-test", "Plan", row(-1, placed.setValue(net.minecraft.world.level.block.state.properties.BlockStateProperties.DELAY, 4)).encode()).equals(reply), "delay update");
			String delay = changes + "&revision=" + json(call(ctx, "GET", view)).get("revision").getAsString();
			JsonObject result = json(call(ctx, "GET", delay));
			check(result.getAsJsonObject("before").get("palette").toString().contains("delay=1,facing=west")
				&& result.getAsJsonObject("after").get("palette").toString().contains("delay=4,facing=west")
				&& result.getAsJsonObject("after").get("origin").toString().equals("[-1,0,0]"), "mirror and rotation applied once: " + result);
			check(send(ctx, "GET", swap, null).statusCode() == 409, "another window opened a new pair");
			call(ctx, "POST", "/api/access", access.replace("everyone", "private"));
			check(SwapSuggestions.as(v, "Alice", "suggest", edit).contains("no longer shared"), "revoked teammate");
			for (BlockState marker : new BlockState[] {Blocks.STRUCTURE_VOID.defaultBlockState(), Blocks.AIR.defaultBlockState()}) {
				check(ServerLimits.upload(v, "plan-test", "Plan", row(-1, stone, marker).encode()).equals(reply), "structure void fixture");
				String token = json(call(ctx, "GET", view)).get("revision").getAsString();
				if (marker.isAir()) {
					JsonObject legacy = json(call(ctx, "GET", changes)), raw = json(call(ctx, "GET", changes + "&revision=" + token));
					check(legacy.getAsJsonArray("at").isEmpty() && legacy.getAsJsonObject("materials").isEmpty()
						&& raw.has("before") && raw.getAsJsonObject("materials").isEmpty(), "structure void is empty in both paths");
				}
			}
			for (String unknown : new String[] {"?", "absentmod:roof"}) {
				check(ServerLimits.upload(v, "plan-test", "Plan", ServerLimits.encoded(-1, 0, 0, 1, 1, 1, unknown)).equals(reply), "unknown block");
				String token = json(call(ctx, "GET", view)).get("revision").getAsString();
				check(send(ctx, "GET", changes + "&revision=" + token, null).statusCode() == 422
					&& send(ctx, "GET", changes, null).statusCode() == 422, "unknown blocks are not removals");
			}
		} finally {
			call(ctx, "POST", "/api/unshare?id=" + id);
		}
		check(send(ctx, "GET", changes, null).statusCode() == 404, "removed share is unavailable");
	}

	private static java.util.function.Function<String, EndToEndTest.Raw> paired(EndToEndTest.Views v) throws IOException {
		var ctx = v.ctx();
		JsonObject on = json(call(ctx, "POST", "/api/phone?on=true"));
		String host = on.get("address").getAsString(), link = on.get("url").getAsString();
		InetAddress addr = InetAddress.getByName(host.substring(0, host.lastIndexOf(':')));
		int port = URI.create("http://" + host).getPort();
		String cookie = "litescape=" + link.substring(link.indexOf("?pair=") + 6);
		return path -> EndToEndTest.raw(ctx, addr, port, "GET", path, host, "http://" + host, cookie);
	}

	/** One row of blocks along x from (x0, 0, 0). */
	private static Volume row(int x0, BlockState... states) {
		Volume v = new Volume(x0, 0, 0, states.length, 1, 1);
		for (int i = 0; i < states.length; i++) v.set(new BlockPos(x0 + i, 0, 0), states[i]);
		return v;
	}
}
