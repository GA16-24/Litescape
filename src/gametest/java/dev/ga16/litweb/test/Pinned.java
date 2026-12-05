package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.call;
import static dev.ga16.litweb.test.EndToEndTest.check;
import static dev.ga16.litweb.test.EndToEndTest.json;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;

/** Notes pinned to the share's blocks: only the owner edits them, the server checks them, Update copy keeps them. */
final class Pinned {
	static void verify(EndToEndTest.Views v) {
		var ctx = v.ctx();
		var s = v.server();
		String shared = v.sharedId(), placement = v.placementId();
		String alice = "b6d1f0f2-0000-4000-8000-00000000a1ce";
		java.util.function.Function<String, String> asAlice = (list) -> s.computeOnServer(server -> {
			var p = net.fabricmc.fabric.api.entity.FakePlayer.get(server.overworld(), new com.mojang.authlib.GameProfile(java.util.UUID.fromString(alice), "Alice_Mines"));
			try {
				dev.ga16.litweb.LitWeb.pins(server, p, shared, JsonParser.parseString(list).getAsJsonArray());
				return "saved";
			} catch (IOException e) {
				return "refused: " + e.getMessage();
			}
		});
		java.util.function.Function<String, String> pin = (list) -> {
			try {
				return call(ctx, "POST", "/api/pins", "{\"id\":\"" + shared + "\",\"pins\":" + list + "}");
			} catch (AssertionError e) {
				return e.getMessage(); // what the server refused
			}
		};
		pin.apply("[{\"at\":[3,2,5],\"text\":\" Clock\\nhere \"},{\"at\":[0,0,0],\"text\":\"<b>Start</b>\"}]");
		JsonObject sh = json(call(ctx, "GET", "/api/state")).getAsJsonArray("shared").get(0).getAsJsonObject();
		check(String.valueOf(sh.get("pins")).equals("[{\"at\":[3,2,5],\"text\":\"Clock here\"},{\"at\":[0,0,0],\"text\":\"<b>Start</b>\"}]"),
			"pinned notes go out with the share, on one line: " + sh.get("pins"));
		check(pin.apply("[{\"at\":[20,0,0],\"text\":\"x\"}]").contains("on a block of the build"), "a note outside the build is refused");
		check(pin.apply("[{\"at\":[0,0,0],\"text\":\"" + "x".repeat(201) + "\"}]").contains("1 to 200"), "a note over 200 characters is refused");
		check(pin.apply("[" + String.join(",", java.util.Collections.nCopies(51, "{\"at\":[0,0,0],\"text\":\"x\"}")) + "]").contains("at most 50"), "more than 50 notes are refused");
		check(asAlice.apply("[]").contains("no longer shared"), "someone who can't see the share can't touch its notes");
		call(ctx, "POST", "/api/access", "{\"id\":\"" + shared + "\",\"access\":\"players\",\"players\":{\"" + alice + "\":\"Alice_Mines\"}}");
		check(asAlice.apply("[]").contains("Only the owner or an operator"), "a viewer can't change the notes");
		int margin = sh.get("margin").getAsInt();
		call(ctx, "POST", "/api/share?id=" + placement + "&margin=" + margin);
		sh = json(call(ctx, "GET", "/api/state")).getAsJsonArray("shared").get(0).getAsJsonObject();
		check(sh.getAsJsonArray("pins").size() == 2, "Update copy keeps the notes: " + sh.get("pins"));
		pin.apply("[]");
		call(ctx, "POST", "/api/access", "{\"id\":\"" + shared + "\",\"access\":\"private\",\"players\":{}}");
	}
}
