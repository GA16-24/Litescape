package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.call;
import static dev.ga16.litweb.test.EndToEndTest.check;
import static dev.ga16.litweb.test.EndToEndTest.json;
import static dev.ga16.litweb.test.EndToEndTest.send;
import static dev.ga16.litweb.test.SharedSwaps.shared;

import com.google.gson.JsonObject;
import com.mojang.authlib.GameProfile;
import dev.ga16.litweb.LitWeb;
import java.io.IOException;
import java.util.UUID;
import net.fabricmc.fabric.api.entity.FakePlayer;

final class SwapSuggestions {
	static void verify(EndToEndTest.Views v) {
		var ctx = v.ctx();
		JsonObject before = shared(v);
		String id = v.sharedId();
		String request = "{\"id\":\"" + id + "\",\"updated\":" + before.get("updated") + ",\"swaps\":" + ReplacedFile.SWAPS + "}";
		for (String op : new String[] {"suggest", "answerSwaps"})
			check(send(ctx, "GET", "/api/" + op, null).statusCode() == 405, "only POST for " + op);
		check(send(ctx, "POST", "/api/suggest", request).body().contains("You own"), "owners update directly");
		check(as(v, "Alice", "suggest", request).contains("no longer shared"), "private copies refuse suggestions");
		call(ctx, "POST", "/api/access", "{\"id\":\"" + id + "\",\"access\":\"everyone\",\"players\":{}}");
		check(as(v, "Alice", "suggest", request.replace("minecraft:barrel", "minecraft:air")).contains("Invalid"), "air refused");
		String receipt = as(v, "Alice", "suggest", request);
		check(as(v, "Alice", "suggest", request).contains("pending"), "only one pending request per player");
		String unsafe = request.replace(ReplacedFile.SWAPS, "[[\"minecraft:chest\",\"minecraft:stone\"]]");
		String otherReceipt = as(v, "Bob", "suggest", unsafe);
		// Fake players return on the server thread before the owner's client has necessarily received both pushes.
		JsonObject pending = shared(v);
		for (int i = 0; i < 40 && pending.getAsJsonArray("suggestions").size() < 2; i++) {
			ctx.waitTicks(5);
			pending = shared(v);
		}
		var list = pending.getAsJsonArray("suggestions");
		check(list.size() == 2, "owner received both suggestions: " + list);
		check(pending.get("hash").equals(before.get("hash")), "submitting leaves the plan alone");
		var alice = list.get(0).getAsJsonObject();
		check(receipt.equals(alice.get("id").getAsString()) && otherReceipt.equals(list.get(1).getAsJsonObject().get("id").getAsString()), "each sender gets their own id");
		check(alice.get("name").getAsString().equals("Alice") && alice.get("swaps").toString().equals(ReplacedFile.SWAPS), "sender and ordered pairs");
		String accept = unsafe.replace("}", ",\"suggestion\":" + alice.get("id") + ",\"accept\":true}");
		String other = accept.replace(alice.get("id").toString(), list.get(1).getAsJsonObject().get("id").toString());
		check(as(v, "Bob", "answerSwaps", accept).contains("operator"), "builders cannot decide");
		check(send(ctx, "POST", "/api/answerSwaps", other).body().contains("would lose items") && shared(v).equals(pending), "failed edits stay pending");
		call(ctx, "POST", "/api/answerSwaps", other.replace("true", "false"));
		check(shared(v).getAsJsonArray("suggestions").size() == 1, "decline only Bob");
		check(send(ctx, "POST", "/api/answerSwaps", other).body().contains("no longer pending"), "no double decision");
		String restore = "/api/share?id=" + v.placementId() + "&margin=" + before.get("margin");
		call(ctx, "POST", restore);
		check(send(ctx, "POST", "/api/answerSwaps", accept).body().contains("shared copy changed"), "check the new revision first");
		call(ctx, "POST", "/api/answerSwaps", accept.replace(before.get("updated").toString(), shared(v).get("updated").toString()));
		JsonObject after = shared(v);
		check(!after.has("acceptedSwaps") && !after.has("acceptedSwap"), "owner cannot see sender receipts");
		check(after.getAsJsonArray("suggestions").isEmpty() && !after.get("hash").equals(before.get("hash")), "accept uses stored pairs only");
		call(ctx, "POST", restore);
		call(ctx, "POST", "/api/access", "{\"id\":\"" + id + "\",\"access\":\"private\",\"players\":{}}");
		check(shared(v).get("hash").equals(before.get("hash")), "original plan restored");
	}

	private static String as(EndToEndTest.Views v, String name, String op, String request) {
		return v.server().computeOnServer(server -> {
			var p = FakePlayer.get(server.overworld(), new GameProfile(UUID.nameUUIDFromBytes(name.getBytes(java.nio.charset.StandardCharsets.UTF_8)), name));
			try {
				return LitWeb.swapRequest(server, p, op, json(request));
			} catch (IOException e) {
				return e.getMessage();
			}
		});
	}
}
