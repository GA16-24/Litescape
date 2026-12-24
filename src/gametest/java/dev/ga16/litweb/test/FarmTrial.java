package dev.ga16.litweb.test;

//? if >=26.3 {
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.ga16.litweb.Farm;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.Container;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.block.LeverBlock;

/** One fresh dedicated server per side. Only the simulator receives the desktop job. */
final class FarmTrial {
	private final boolean simulate = Boolean.getBoolean("litweb.farmServer");
	private final JsonObject result = new JsonObject();
	private JsonObject plan;
	private int elapsed, ticks;
	private long start, idle, active;

	void register() {
		try {
			plan = JsonParser.parseString(Files.readString(Path.of("trial.json"))).getAsJsonObject();
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		ticks = plan.get("ticks").getAsInt();
		ServerTickEvents.START_SERVER_TICK.register(server -> start = System.nanoTime());
		ServerTickEvents.END_SERVER_TICK.register(this::sample);
	}

	private static void command(MinecraftServer server, String line) {
		server.getCommands().performPrefixedCommand(server.createCommandSourceStack(), line);
	}

	private void sample(MinecraftServer server) {
		long cost = System.nanoTime() - start;
		ServerLevel level = server.overworld();
		if (++elapsed == 1) {
			command(server, "time set day");
			if (simulate) command(server, "litweb-farm run");
			else level.setChunkForced(0, 0, true);
			return;
		}
		if (simulate) {
			JsonObject status = JsonParser.parseString(Farm.status()).getAsJsonObject();
			switch (status.get("state").getAsString()) {
				case "done" -> finish(server, status);
				case "error", "stopped" -> throw new AssertionError(status);
				default -> {}
			}
			return;
		}
		if (server.tickRateManager().isSprinting() || server.tickRateManager().tickrate() != 20)
			throw new AssertionError("Reference must run at 20 TPS");
		if (elapsed <= 201) {
			idle += cost;
			if (elapsed == 201) {
				if (!level.areEntitiesActuallyLoadedAndTicking(new ChunkPos(0, 0))) throw new AssertionError("Unloaded farm");
				for (var line : plan.getAsJsonArray("commands")) command(server, line.getAsString());
				BlockPos lever = new BlockPos(0, 66, 1);
				var state = level.getBlockState(lever);
				((LeverBlock) state.getBlock()).pull(state, level, lever, null);
			}
			return;
		}
		active += cost;
		if (elapsed != ticks + 201) return;
		JsonObject items = new JsonObject();
		Container chest = (Container) level.getBlockEntity(new BlockPos(2, 64, 1));
		for (int i = 0; i < chest.getContainerSize(); i++) {
			var stack = chest.getItem(i);
			if (stack.isEmpty()) continue;
			String id = BuiltInRegistries.ITEM.getKey(stack.getItem()).toString();
			items.addProperty(id, stack.getCount() + (items.has(id) ? items.get(id).getAsInt() : 0));
		}
		result.add("items", items);
		result.addProperty("ticks", elapsed - 201);
		result.addProperty("msBase", idle / 200e6);
		result.addProperty("msTick", active / 1e6 / ticks);
		finish(server, result);
	}

	private void finish(MinecraftServer server, JsonObject data) {
		try {
			Files.writeString(Path.of("result.json"), data.toString());
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		server.halt(false);
	}
}
//?}
