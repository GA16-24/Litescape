package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.call;
import static dev.ga16.litweb.test.EndToEndTest.check;
import static dev.ga16.litweb.test.EndToEndTest.json;
import static dev.ga16.litweb.test.EndToEndTest.send;
import static dev.ga16.litweb.test.SharedSwaps.shared;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.ga16.litweb.LitWeb;
import dev.ga16.litweb.client.ZoneFeedback;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import net.minecraft.world.level.storage.LevelResource;

final class ConstructionZonesTest {
	static void verify(EndToEndTest.Views v) throws IOException {
		var ctx = v.ctx();
		String path = "/api/zones", alice = "b6d1f0f2-0000-4000-8000-00000000a1ce";
		check(send(ctx, "GET", path, null).statusCode() == 405, "zones require POST");
		JsonObject state = json(call(ctx, "GET", "/api/state")), share = shared(v);
		check(share.getAsJsonArray("zones").isEmpty() && !share.has("construction"), "no assignments on a new build");
		JsonObject request = new JsonObject();
		request.add("session", state.get("zoneSession"));
		request.add("id", share.get("id"));
		request.add("updated", share.get("updated"));
		request.add("revision", share.get("zoneRevision"));
		request.addProperty("action", "save");
		JsonObject zone = json("{\"name\":\" East Gate 东门 \",\"min\":[3,0,5],\"max\":[0,2,1],\"crew\":[\"" + alice + "\"]}");
		request.add("zone", zone);
		check(send(ctx, "POST", path, request.toString()).statusCode() != 200, "crew cannot grant access");
		call(ctx, "POST", "/api/access", "{\"id\":\"" + v.sharedId() + "\",\"access\":\"players\",\"players\":{\"" + alice + "\":\"Alice_Mines\"}}");
		check(send(ctx, "POST", path, request.toString()).statusCode() != 200, "access edits invalidate old requests");
		request.add("revision", shared(v).get("zoneRevision"));
		String refused = v.server().computeOnServer(server -> {
			var player = net.fabricmc.fabric.api.entity.FakePlayer.get(server.overworld(), new com.mojang.authlib.GameProfile(UUID.fromString(alice), "Alice_Mines"));
			try {
				LitWeb.zones(server, player, request);
				return "allowed";
			} catch (IOException e) {
				return e.getMessage();
			}
		});
		check(refused.contains("Only the owner"), "a builder cannot edit zones");
		for (String corner : new String[] {"[0,0]", "[-1,0,0]", "[0.1,0,0]", "[4294967296,0,0]", "[9999,0,0]"}) {
			JsonObject bad = request.deepCopy();
			bad.getAsJsonObject("zone").add("min", JsonParser.parseString(corner));
			check(send(ctx, "POST", path, bad.toString()).statusCode() != 200, "invalid local coordinate " + corner);
		}
		JsonObject saved = json(call(ctx, "POST", path, request.toString()));
		check(send(ctx, "POST", path, request.toString()).statusCode() != 200, "stale save cannot duplicate a zone");
		JsonObject first = saved.getAsJsonArray("zones").get(0).getAsJsonObject();
		check(first.get("name").getAsString().equals("East Gate 东门") && first.get("min").toString().equals("[0,0,1]")
			&& first.get("max").toString().equals("[3,2,5]"), "inclusive corners normalized per axis");
		check(shared(v).get("zones").equals(saved.get("zones")), "edits pushed to the manager");
		String legacy = ServerLimits.request(v, "list", "", new byte[0]);
		check(legacy.startsWith("ok:") && !legacy.contains("zoneRevision") && !legacy.contains("East Gate")
			&& !legacy.contains("construction"), "older clients receive no zone data");
		check(ServerLimits.request(v, "list", "zones-v1", new byte[0]).contains("East Gate"), "joining again restores assignments");
		var index = v.server().computeOnServer(server -> server.getWorldPath(LevelResource.ROOT).resolve("litweb/index.json"));
		check(Files.readString(index).contains(first.get("id").getAsString()), "assignment persisted");
		failedAccess(v, index, state);
		request.remove("zone");
		request.add("zoneId", first.get("id"));
		request.add("revision", saved.get("zoneRevision"));
		request.addProperty("focusId", "window-a");
		request.addProperty("action", "focus");
		call(ctx, "POST", path, request.toString());
		focusChanges(v, request, first);
		JsonObject stale = request.deepCopy();
		stale.addProperty("session", "previous-connection");
		check(send(ctx, "POST", path, stale.toString()).statusCode() != 200, "focus belongs to one connection");
		call(ctx, "POST", "/api/share?id=" + v.placementId() + "&margin=" + share.get("margin"));
		check(shared(v).get("zones").equals(saved.get("zones")), "unchanged update keeps assignments");
		check(send(ctx, "POST", path, request.toString()).statusCode() != 200, "cannot replay stale bounds");
		call(ctx, "POST", "/api/access", "{\"id\":\"" + v.sharedId() + "\",\"access\":\"private\",\"players\":{}}");
		JsonObject current = shared(v);
		check(current.getAsJsonArray("zones").get(0).getAsJsonObject().getAsJsonArray("crew").isEmpty(), "revoked player removed from crew");
		request.add("revision", current.get("zoneRevision"));
		request.add("updated", current.get("updated"));
		request.addProperty("action", "delete");
		call(ctx, "POST", path, request.toString());
		check(shared(v).getAsJsonArray("zones").isEmpty(), "delete restores whole build");
	}

	private static void failedAccess(EndToEndTest.Views v, Path index, JsonObject state) throws IOException {
		var ctx = v.ctx();
		JsonObject before = shared(v);
		JsonObject query = new JsonObject();
		query.add("session", state.get("claimSession"));
		query.add("id", before.get("id"));
		query.add("updated", before.get("updated"));
		JsonObject take = query.deepCopy();
		take.add("generation", json(call(ctx, "POST", "/api/claims", query.toString())).get("generation"));
		take.addProperty("row", "block|minecraft:oak_planks");
		take.addProperty("expected", "");
		JsonObject claimed = json(call(ctx, "POST", "/api/claims", take.toString()));
		Path blocked = Files.createDirectory(index.resolveSibling("index.json.tmp"));
		try {
			String change = "{\"id\":\"" + v.sharedId() + "\",\"access\":\"private\",\"players\":{}}";
			check(send(ctx, "POST", "/api/access", change).statusCode() != 200, "failed index write rejects access change");
		} finally {
			Files.delete(blocked);
		}
		check(json(call(ctx, "POST", "/api/claims", query.toString())).equals(claimed), "failed access keeps claims and generation");
		take.add("expected", claimed.getAsJsonObject("rows").getAsJsonObject("block|minecraft:oak_planks").get("token"));
		call(ctx, "POST", "/api/claims", take.toString());
		call(ctx, "POST", "/api/notes", "{\"id\":\"" + v.sharedId() + "\",\"notes\":\"\"}");
		check(shared(v).equals(before), "next broadcast still has the original access, crew and revision");
		var persisted = JsonParser.parseString(Files.readString(index)).getAsJsonArray();
		for (var item : persisted) {
			var s = item.getAsJsonObject();
			if (!before.get("id").equals(s.get("id"))) continue;
			var zones = s.getAsJsonObject("construction");
			check(before.get("access").equals(s.get("access")) && before.get("players").equals(s.get("players"))
				&& before.get("zoneRevision").equals(zones.get("revision")) && before.get("zones").equals(zones.get("entries")),
				"unrelated save cannot persist the rejected access change");
			return;
		}
		throw new AssertionError("Missing persisted share");
	}

	private static void focusChanges(EndToEndTest.Views v, JsonObject request, JsonObject first) {
		var ctx = v.ctx();
		String path = "/api/zones";
		JsonObject clear = request.deepCopy();
		clear.addProperty("action", "clear");
		request.addProperty("focusId", "window-b");
		call(ctx, "POST", path, request.toString());
		call(ctx, "POST", path, clear.toString());
		check(ctx.computeOnClient(mc -> ZoneFeedback.frame() != null), "older window cannot clear a newer focus on the same zone");

		JsonObject other = request.deepCopy();
		other.addProperty("action", "save");
		JsonObject west = first.deepCopy();
		west.remove("id");
		west.addProperty("name", "West Pier");
		other.add("zone", west);
		var saved = json(call(ctx, "POST", path, other.toString()));
		check(ctx.computeOnClient(mc -> ZoneFeedback.frame() != null), "adding another zone keeps replay");
		check(send(ctx, "POST", path, request.toString()).statusCode() != 200, "new focus requires the current revision");
		clear.add("focusId", request.get("focusId"));
		call(ctx, "POST", path, clear.toString());
		check(ctx.computeOnClient(mc -> ZoneFeedback.frame() == null), "owner can clear across a racing revision");
		other.addProperty("action", "delete");
		other.add("zoneId", saved.getAsJsonArray("zones").get(1).getAsJsonObject().get("id"));
		other.add("revision", saved.get("zoneRevision"));
		saved = json(call(ctx, "POST", path, other.toString()));
		request.add("revision", saved.get("zoneRevision"));
		call(ctx, "POST", path, request.toString());
		other.addProperty("action", "save");
		other.add("revision", saved.get("zoneRevision"));
		other.add("zone", first.deepCopy());
		other.getAsJsonObject("zone").add("max", JsonParser.parseString("[2,2,5]"));
		saved = json(call(ctx, "POST", path, other.toString()));
		check(ctx.computeOnClient(mc -> ZoneFeedback.frame() == null), "changed bounds drop replay");
		other.add("revision", saved.get("zoneRevision"));
		other.add("zone", first);
		saved = json(call(ctx, "POST", path, other.toString()));
		request.add("revision", saved.get("zoneRevision"));
		call(ctx, "POST", path, request.toString());
	}
}
