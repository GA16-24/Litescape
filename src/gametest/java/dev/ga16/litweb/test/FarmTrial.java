package dev.ga16.litweb.test;

//? if >=26.3 {
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.authlib.GameProfile;
import dev.ga16.litweb.Farm;
import io.netty.channel.ChannelFutureListener;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.Connection;
import net.minecraft.network.protocol.Packet;
import net.minecraft.network.protocol.PacketFlow;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ClientInformation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.server.network.CommonListenerCookie;
import net.minecraft.server.network.ServerGamePacketListenerImpl;
import net.minecraft.world.Container;
import net.minecraft.world.Difficulty;
import net.minecraft.world.entity.MobCategory;
import net.minecraft.world.entity.animal.golem.IronGolem;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.entity.npc.villager.Villager;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.LeverBlock;

/** One fresh dedicated server per side. Only the simulator receives the desktop job. */
final class FarmTrial {
	private final boolean simulate = Boolean.getBoolean("litweb.farmServer");
	private final JsonObject observations = new JsonObject();
	private JsonObject plan;
	private String id;
	private int warmup, elapsed, ticks, startTick, atCap, presenceTicks;
	private long start, idle, active, startTime;

	void register() {
		try {
			plan = JsonParser.parseString(Files.readString(Path.of("trial.json"))).getAsJsonObject();
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		id = plan.get("id").getAsString();
		ticks = plan.get("ticks").getAsInt();
		ServerTickEvents.START_SERVER_TICK.register(server -> {
			start = System.nanoTime();
			if (!plan.has("afk")) return;
			// Farm removes its player before our final end-tick callback.
			var players = server.overworld().players();
			if (players.isEmpty() && presenceTicks == 0) return;
			if (players.size() != 1 || !players.getFirst().blockPosition().equals(position(plan.get("afk"))))
				throw new AssertionError("AFK player missing or moved");
			if (presenceTicks == 0) observations.addProperty("readyAtJoin", chunksReady(server.overworld()));
			presenceTicks++;
		});
		ServerTickEvents.END_SERVER_TICK.register(this::sample);
	}

	private static void command(MinecraftServer server, String line) {
		server.getCommands().performPrefixedCommand(server.createCommandSourceStack(), line);
	}

	private void forceChunks(ServerLevel level) {
		var size = plan.getAsJsonArray("size");
		for (int x = 0; x * 16 < size.get(0).getAsInt(); x++) for (int z = 0; z * 16 < size.get(2).getAsInt(); z++)
			level.setChunkForced(x, z, true);
	}

	private boolean chunksReady(ServerLevel level) {
		var size = plan.getAsJsonArray("size");
		for (int x = 0; x * 16 < size.get(0).getAsInt(); x++) for (int z = 0; z * 16 < size.get(2).getAsInt(); z++)
			if (!level.areEntitiesActuallyLoadedAndTicking(new ChunkPos(x, z))) return false;
		return true;
	}

	private void sample(MinecraftServer server) {
		long cost = System.nanoTime() - start;
		ServerLevel level = server.overworld();
		// Farm adds the stand-in before its loading check. Start both AFK trials on ticking chunks, before either idle sample.
		if (elapsed == 0 && plan.has("afk")) {
			if (warmup++ == 0) forceChunks(level);
			if (!chunksReady(level)) {
				if (warmup >= 200) throw new AssertionError("AFK chunks did not start ticking");
				return;
			}
			observations.addProperty("warmupTicks", warmup - 1);
		}
		if (++elapsed == 1) {
			if (!level.isFlat() || level.getSeed() != plan.get("seed").getAsLong() || level.getDifficulty() != Difficulty.EASY
				|| server.getPlayerList().getSimulationDistance() != 10 || server.getPlayerList().getViewDistance() != 10)
				throw new AssertionError("Wrong trial world or server settings");
			command(server, id.equals("iron") ? "time set night" : "time set day");
			if (simulate) command(server, "litweb-farm run");
			else {
				if (!plan.has("afk")) forceChunks(level);
				if (id.equals("portal")) prepareReceiver(server);
			}
			return;
		}
		if (simulate) {
			observe(server);
			JsonObject status = JsonParser.parseString(Farm.status()).getAsJsonObject();
			switch (status.get("state").getAsString()) {
				case "done" -> finish(server, status);
				case "error", "stopped" -> throw new AssertionError(status);
				default -> {}
			}
			return;
		}
		if (server.tickRateManager().isSprinting() || server.tickRateManager().tickrate() != 20 || server.tickRateManager().isFrozen())
			throw new AssertionError("Reference must run at 20 TPS");
		if (elapsed <= 201) {
			idle += cost;
			if (elapsed == 201) {
				if (!chunksReady(level)) throw new AssertionError("Unloaded farm");
				for (var line : plan.getAsJsonArray("commands")) command(server, line.getAsString());
				if (plan.has("afk")) player(server, position(plan.get("afk")));
				if (id.equals("portal")) observations.addProperty("cold", !receiverTicking(server));
				if (plan.has("flip")) {
					var lever = position(plan.get("flip"));
					var state = level.getBlockState(lever);
					((LeverBlock) state.getBlock()).pull(state, level, lever, null);
				}
				startTick = server.getTickCount();
				startTime = level.getGameTime();
			}
			return;
		}
		// Farm adds its player after paste and snapshots the initial inventory on the next loading tick at earliest.
		if (plan.has("afk") && elapsed == 202) {
			observe(server);
			startTick = server.getTickCount();
			startTime = level.getGameTime();
			return;
		}
		active += cost;
		int gameTicks = server.getTickCount() - startTick;
		if (id.equals("iron") && gameTicks == 400) command(server, "summon zombie 7.5 65 9.5 {NoAI:1b,PersistenceRequired:1b}");
		observe(server);
		if (gameTicks != ticks) return;
		if (level.getGameTime() - startTime != ticks) throw new AssertionError("Reference world stopped ticking");
		JsonObject result = new JsonObject();
		result.add("items", collected(level));
		result.addProperty("ticks", gameTicks);
		result.addProperty("msBase", idle / 200e6);
		result.addProperty("msTick", active / 1e6 / ticks);
		finish(server, result);
	}

	private static BlockPos position(JsonElement xyz) {
		var p = xyz.getAsJsonArray();
		return new BlockPos(p.get(0).getAsInt(), p.get(1).getAsInt(), p.get(2).getAsInt());
	}

	private JsonObject collected(ServerLevel level) {
		JsonObject items = new JsonObject();
		for (var point : plan.getAsJsonArray("collectors")) {
			Container box = (Container) level.getBlockEntity(position(point));
			for (int i = 0; i < box.getContainerSize(); i++) {
				var stack = box.getItem(i);
				if (stack.isEmpty()) continue;
				String key = BuiltInRegistries.ITEM.getKey(stack.getItem()).toString();
				items.addProperty(key, stack.getCount() + (items.has(key) ? items.get(key).getAsInt() : 0));
			}
		}
		return items;
	}

	private static void player(MinecraftServer server, BlockPos feet) {
		var profile = new GameProfile(UUID.fromString("7ec802cd-dbfc-484e-a560-c4f849284a7c"), "Observer665");
		var player = new ServerPlayer(server, server.overworld(), profile, ClientInformation.createDefault());
		var connection = new Connection(PacketFlow.SERVERBOUND) {
			@Override
			public void send(Packet<?> packet, ChannelFutureListener listener, boolean flush) {}
		};
		new ServerGamePacketListenerImpl(server, connection, player, CommonListenerCookie.createInitial(profile, false));
		player.snapTo(feet.getX() + 0.5, feet.getY(), feet.getZ() + 0.5, 0, 0);
		server.overworld().addNewPlayer(player);
		player.setGameMode(GameType.CREATIVE);
	}

	private static void prepareReceiver(MinecraftServer server) {
		var nether = server.getLevel(Level.NETHER);
		nether.getChunk(0, 0);
		String prefix = "execute in minecraft:the_nether run fill ";
		command(server, prefix + "0 63 0 5 70 4 air strict");
		command(server, prefix + "1 64 2 4 68 2 obsidian strict");
		command(server, prefix + "2 65 2 3 67 2 nether_portal[axis=x] strict");
	}

	private static boolean receiverTicking(MinecraftServer server) {
		return server.getLevel(Level.NETHER).areEntitiesActuallyLoadedAndTicking(new ChunkPos(0, 0));
	}

	private void peak(String name, int n) {
		if (!observations.has(name) || n > observations.get(name).getAsInt()) observations.addProperty(name, n);
	}

	private void observe(MinecraftServer server) {
		ServerLevel level = server.overworld();
		if (plan.has("afk")) {
			if (presenceTicks == 0) return;
			var spawn = level.getChunkSource().getLastSpawnState();
			if (spawn == null) return;
			int monsters = spawn.getMobCategoryCounts().getInt(MobCategory.MONSTER);
			int cap = MobCategory.MONSTER.getMaxInstancesPerChunk() * spawn.getSpawnableChunkCount() / (17 * 17);
			peak("monsters", monsters);
			peak("cap", cap);
			if (cap > 0 && monsters >= cap) atCap++;
			observations.addProperty("atCap", atCap);
		} else if (id.equals("iron")) {
			int villagers = 0, sleeping = 0, golems = 0;
			for (var entity : level.getAllEntities()) {
				if (entity instanceof Villager v) {
					villagers++;
					if (v.isSleeping()) sleeping++;
				}
				if (entity instanceof IronGolem) golems++;
			}
			peak("villagers", villagers);
			peak("sleeping", sleeping);
			peak("golems", golems);
		} else if (id.equals("portal")) {
			peak("receiverTicking", receiverTicking(server) ? 1 : 0);
			for (var entity : server.getLevel(Level.NETHER).getAllEntities())
				if (entity instanceof ItemEntity item && item.getItem().is(Items.COBBLESTONE)) {
					peak("itemAge", item.getAge());
					var p = item.blockPosition();
					if (p.getX() >= 1 && p.getX() <= 4 && p.getY() >= 64 && p.getY() <= 68
						&& p.getZ() >= 1 && p.getZ() <= 3 && receiverTicking(server)) peak("receiverAge", item.getAge());
				}
		}
	}

	private void finish(MinecraftServer server, JsonObject data) {
		if (plan.has("afk")) observations.addProperty("presenceTicks", presenceTicks);
		data.add("observations", observations);
		try {
			Files.writeString(Path.of("result.json"), data.toString());
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		server.halt(false);
	}
}
//?}
