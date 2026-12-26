package dev.ga16.litweb;

//? if >=26.3 {
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.concurrent.TimeUnit;
import net.minecraft.SharedConstants;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.level.ChunkPos;

/** Verifies Farm loading timeouts and non-destructive conflict handling on a real server. */
public final class FarmChecks {
	public static void verify(MinecraftServer server) {
		verifyConflicts(server);
		verifyLoadingTimeout(server);
	}

	private static void verifyConflicts(MinecraftServer server) {
		Farm.stop();
		JsonObject first = simpleJob("active-farm", new int[] {80, -60, 0}, 200, false, null);
		JsonObject started = Farm.start(server, first.toString());
		check("clearing".equals(started.get("state").getAsString()), "first farm started: " + started);
		check("active-farm".equals(Farm.activeId()), "first farm is active");

		JsonObject second = simpleJob("second-farm", new int[] {90, -60, 0}, 100, false, null);
		JsonObject busy = Farm.start(server, second.toString());
		check("busy".equals(busy.get("state").getAsString()) && busy.get("conflict").getAsBoolean(), "conflict reported: " + busy);
		check("second-farm".equals(busy.get("id").getAsString()), "conflict names requested id: " + busy);
		check(busy.get("error").getAsString().contains("litweb-farm stop"), "conflict explains how to stop: " + busy);
		JsonObject active = busy.getAsJsonObject("active");
		check("active-farm".equals(active.get("id").getAsString()) && active.get("target").getAsLong() == 200
			&& "minecraft:overworld".equals(active.get("dimension").getAsString())
			&& active.getAsJsonArray("origin").toString().equals("[80,-60,0]")
			&& active.getAsJsonArray("size").toString().equals("[1,1,1]"), "active metadata preserved: " + active);
		check("active-farm".equals(Farm.activeId()), "conflict did not cancel active farm");
		JsonObject liveStatus = JsonParser.parseString(Farm.status()).getAsJsonObject();
		check("active-farm".equals(liveStatus.get("id").getAsString()) && !"error".equals(liveStatus.get("state").getAsString()),
			"active farm status stays intact: " + liveStatus);

		// Invalid replacement with force must fail before stopping the active test.
		boolean threw = false;
		try {
			Farm.start(server, "{\"id\":\"broken\",\"dimension\":\"minecraft:missing\"}", true);
		} catch (RuntimeException expected) {
			threw = true;
		}
		check(threw && "active-farm".equals(Farm.activeId()), "invalid force job keeps active farm running");
		JsonObject badBiome = second.deepCopy();
		badBiome.addProperty("biome", "minecraft:missing");
		writeJob(badBiome);
		String prior = Farm.status();
		JsonObject rejected = Farm.runJob(server, true);
		check(rejected.get("rejected").getAsBoolean() && "second-farm".equals(rejected.get("id").getAsString())
			&& rejected.has("error"), "invalid forced command reports its own failure: " + rejected);
		check("active-farm".equals(Farm.activeId()) && prior.equals(Farm.status()), "missing biome keeps active farm running");

		// Console command refuses without force and preserves the active test.
		writeJob(second);
		var console = server.createCommandSourceStack();
		server.getCommands().performPrefixedCommand(console, "litweb-farm run");
		check("active-farm".equals(Farm.activeId()), "litweb-farm run refuses while busy");

		// Explicit force replaces the active test via job flag and via command.
		JsonObject forced = simpleJob("forced-farm", new int[] {90, -60, 0}, 100, true, null);
		JsonObject replaced = Farm.start(server, forced.toString());
		check("forced-farm".equals(replaced.get("id").getAsString()) && "forced-farm".equals(Farm.activeId()),
			"job force flag replaces active test: " + replaced);

		writeJob(second);
		server.getCommands().performPrefixedCommand(console, "litweb-farm run force");
		check("second-farm".equals(Farm.activeId()), "litweb-farm run force replaces active test");

		String previous = JsonParser.parseString(Farm.status()).getAsJsonObject().get("execution").getAsString();
		server.getCommands().performPrefixedCommand(console, "litweb-farm run force");
		String replacement = JsonParser.parseString(Farm.status()).getAsJsonObject().get("execution").getAsString();
		check(!previous.equals(replacement), "replaying a job gets a new execution");
		server.getCommands().performPrefixedCommand(console, "litweb-farm stop " + previous);
		check("second-farm".equals(Farm.activeId()), "delayed stop cannot cancel a replay of the same job");
		server.getCommands().performPrefixedCommand(console, "litweb-farm stop " + replacement);
		check(Farm.activeId() == null, "matching stop clears the active test");
		server.getCommands().performPrefixedCommand(console, "litweb-farm run");
		check("second-farm".equals(Farm.activeId()), "job can start again");
		server.getCommands().performPrefixedCommand(console, "litweb-farm stop");
		check(Farm.activeId() == null, "manual console stop still works");
	}

	private static void verifyLoadingTimeout(MinecraftServer server) {
		Farm.stop();
		int playersBefore = server.overworld().players().size();
		JsonObject stuck = simpleJob("stuck-load", new int[] {100, -60, 0}, 40, false, new int[] {100, -60, 0});
		int[] attempts = {0};
		Farm.start(server, stuck, false, chunk -> ++attempts[0] > 5, 5, TimeUnit.MINUTES.toNanos(5));
		for (int i = 0; i < 500 && Farm.activeId() != null; i++) Farm.tickForTest(server);
		check(attempts[0] == 5, "timed out on the fifth failed chunk check");
		JsonObject failed = JsonParser.parseString(Farm.status()).getAsJsonObject();
		check("stuck-load".equals(failed.get("id").getAsString()) && "error".equals(failed.get("state").getAsString()),
			"loading timeout enters error state: " + failed);
		check(failed.has("error") && failed.get("error").getAsString().contains("Timed out")
			&& failed.get("error").getAsString().contains("1 of 1 chunks"),
			"loading timeout names unloaded chunks: " + failed);
		check(Farm.activeId() == null, "loading timeout clears active farm");
		check(server.overworld().players().size() == playersBefore, "loading timeout removes stand-in player");
		check(!server.overworld().getForceLoadedChunks().contains(ChunkPos.pack(100 >> 4, 0)),
			"loading timeout unforces build chunks");

		check(!server.tickRateManager().isSprinting(), "loading timeout leaves no sprint");

		JsonObject slow = simpleJob("slow-load", new int[] {100, -60, 0}, 40, false, null);
		boolean added = server.overworld().setChunkForced(100 >> 4, 0, true);
		try {
			attempts[0] = 0;
			Farm.start(server, slow, false, chunk -> ++attempts[0] > Farm.MIN_LOAD_TICKS, 1000, 1L);
			for (int i = 0; i < 500 && Farm.activeId() != null; i++) Farm.tickForTest(server);
			check(attempts[0] == Farm.MIN_LOAD_TICKS, "wall-clock timeout respects the loading grace period");
			check(server.overworld().getForceLoadedChunks().contains(ChunkPos.pack(100 >> 4, 0)),
				"clearing and timeout preserve pre-existing forced chunks");
		} finally {
			if (added) server.overworld().setChunkForced(100 >> 4, 0, false);
		}
		JsonObject timedOut = JsonParser.parseString(Farm.status()).getAsJsonObject();
		check("slow-load".equals(timedOut.get("id").getAsString()) && "error".equals(timedOut.get("state").getAsString())
			&& Farm.activeId() == null, "wall-clock loading timeout enters error state: " + timedOut);
	}

	private static JsonObject simpleJob(String id, int[] origin, int ticks, boolean force, int[] afk) {
		JsonObject air = new JsonObject();
		air.addProperty("Name", "minecraft:air");
		JsonArray palette = new JsonArray();
		palette.add(air);
		ByteBuffer raw = ByteBuffer.allocate(2).order(ByteOrder.LITTLE_ENDIAN);
		raw.putShort((short) 0);
		JsonObject job = new JsonObject();
		job.addProperty("id", id);
		JsonArray o = new JsonArray();
		for (int n : origin) o.add(n);
		job.add("origin", o);
		JsonArray s = new JsonArray();
		s.add(1);
		s.add(1);
		s.add(1);
		job.add("size", s);
		job.add("palette", palette);
		job.addProperty("dataVersion", SharedConstants.getCurrentVersion().dataVersion().version());
		job.addProperty("blocks", Base64.getEncoder().encodeToString(raw.array()));
		if (afk == null) job.add("afk", null);
		else {
			JsonArray a = new JsonArray();
			for (int n : afk) a.add(n);
			job.add("afk", a);
		}
		job.add("flips", new JsonArray());
		job.addProperty("ticks", ticks);
		job.addProperty("biome", "minecraft:plains");
		job.addProperty("dimension", "minecraft:overworld");
		if (force) job.addProperty("force", true);
		return job;
	}

	private static void writeJob(JsonObject job) {
		Path file = Path.of("litweb-farm", "job.json");
		try {
			Files.createDirectories(file.getParent());
			Files.writeString(file, job.toString());
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private static void check(boolean ok, String message) {
		if (!ok) throw new AssertionError(message);
	}

	private FarmChecks() {}
}
//?}
