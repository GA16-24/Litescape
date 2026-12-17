package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.call;
import static dev.ga16.litweb.test.EndToEndTest.check;
import static dev.ga16.litweb.test.EndToEndTest.json;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import net.minecraft.server.level.ServerPlayer;

/**
 * Where the builders are (LitWeb.players): the host shows themselves in the share, and Alice, a second player on the
 * server whose client a FakePlayer stands in for, asks where they are. Leaves the share private and the host where they stood.
 */
final class Builders {
	static void verify(EndToEndTest.Views v) {
		var ctx = v.ctx();
		var s = v.server();
		String shared = v.sharedId(), placement = v.placementId();
		String alice = "b6d1f0f2-0000-4000-8000-00000000a1ce";
		java.util.function.Supplier<String> seen = () -> s.computeOnServer(server -> {
			var viewer = net.fabricmc.fabric.api.entity.FakePlayer.get(server.overworld(), new com.mojang.authlib.GameProfile(java.util.UUID.fromString(alice), "Alice_Mines"));
			try {
				return dev.ga16.litweb.LitWeb.players(server, viewer, shared).toString();
			} catch (IOException e) {
				return "refused: " + e.getMessage();
			}
		});
		String[] back = s.computeOnServer(server -> {
			ServerPlayer p = server.getPlayerList().getPlayers().getFirst();
			return new String[] {p.getX() + " " + p.getY() + " " + p.getZ() + " " + p.getYRot() + " " + p.getXRot(), p.isCreative() ? "creative" : "survival"};
		});
		check(seen.get().contains("no longer shared"), "someone who can't see the share learns nothing about who is in it: " + seen.get());
		call(ctx, "POST", "/api/access", "{\"id\":\"" + shared + "\",\"access\":\"players\",\"players\":{\"" + alice + "\":\"Alice_Mines\"}}");
		s.runCommand("tp @a 40 -45 10 90 0"); // over the copy's roof, facing west
		check(seen.get().equals("[]"), "off by default: " + seen.get());
		call(ctx, "POST", "/api/where?id=" + shared + "&on=true");
		JsonObject st = json(call(ctx, "GET", "/api/state"));
		String mine = String.valueOf(st.getAsJsonArray("shared").get(0));
		check(mine.contains("\"showMe\":true") && !mine.contains("\"positions\""), "the list says only whether you show yourself: " + mine);
		check(st.getAsJsonObject("terrain").get("positions").getAsBoolean(), "the server lets players show where they are: " + st.get("terrain"));
		JsonArray here = JsonParser.parseString(seen.get()).getAsJsonArray();
		JsonObject host = here.isEmpty() ? new JsonObject() : here.get(0).getAsJsonObject();
		check(here.size() == 1 && host.get("name").getAsString().equals(st.get("player").getAsString()) && host.get("yaw").getAsInt() == 90
			&& Math.abs(host.getAsJsonArray("at").get(0).getAsDouble() - 40.5) < 0.6, "on: Alice sees the host in the share: " + here);
		check(json(call(ctx, "GET", "/api/players?id=" + shared)).getAsJsonArray("players").isEmpty(), "your own head comes from your game, not the server");
		check(st.getAsJsonObject("me").getAsJsonArray("at").get(0).getAsDouble() > 40, "the state says where you are, for your own head: " + st.get("me"));
		s.runCommand("tp @a 40 -45 28"); // 9 blocks past the copy's south edge (z 1 to 19)
		check(seen.get().equals("[]"), "outside the share's box and its 8 blocks around: " + seen.get());
		s.runCommand("tp @a 40 -45 10");
		s.runCommand("gamemode spectator @a");
		check(seen.get().equals("[]"), "spectators don't show: " + seen.get());
		s.runCommand("gamemode " + back[1] + " @a");
		s.runCommand("effect give @a invisibility 30");
		waitForInvisibility(v, true);
		check(seen.get().equals("[]"), "invisible players don't show: " + seen.get());
		s.runCommand("effect clear @a");
		waitForInvisibility(v, false);
		check(seen.get().contains("\"name\""), "visible again: " + seen.get());
		String margin = "&margin=" + st.getAsJsonArray("shared").get(0).getAsJsonObject().get("margin").getAsInt();
		call(ctx, "POST", "/api/share?id=" + placement + margin);
		check(seen.get().contains("\"name\""), "Update copy in place keeps it on: " + seen.get());
		call(ctx, "POST", "/api/share?id=" + placement + margin + "&at=32,-63,1"); // the host still stands inside the moved box
		check(seen.get().equals("[]"), "a share that moves starts with nobody shown: " + seen.get());
		call(ctx, "POST", "/api/share?id=" + placement + margin + "&at=31,-63,1");
		call(ctx, "POST", "/api/where?id=" + shared + "&on=true");
		check(seen.get().contains("\"name\""), "on again: " + seen.get());
		call(ctx, "POST", "/api/where?id=" + shared + "&on=false");
		check(seen.get().equals("[]"), "off again: " + seen.get());
		call(ctx, "POST", "/api/access", "{\"id\":\"" + shared + "\",\"access\":\"private\",\"players\":{}}");
		s.runCommand("tp @a " + back[0]);
	}

	// The flag changes on a player tick, and the legacy runner counts client ticks independently.
	private static void waitForInvisibility(EndToEndTest.Views v, boolean invisible) {
		for (int i = 0; i < 100; i++, v.ctx().waitTicks(1)) {
			if (v.server().computeOnServer(server -> server.getPlayerList().getPlayers().getFirst().isInvisible()) == invisible) return;
		}
		throw new AssertionError("Server player did not become " + (invisible ? "invisible" : "visible"));
	}
}
