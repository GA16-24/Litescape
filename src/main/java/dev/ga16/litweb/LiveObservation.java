package dev.ga16.litweb;

import com.mojang.serialization.Codec;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import net.minecraft.SharedConstants;
import net.minecraft.core.BlockPos;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.NbtOps;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.chunk.PalettedContainer;
import org.jspecify.annotations.Nullable;

/** Server tick only. At most one storage read outstanding and one 16³ section compared per tick. */
final class LiveObservation {
	//? if >=1.21.9 {
	private static final Codec<PalettedContainer<BlockState>> STATES = PalettedContainer.codecRW(BlockState.CODEC,
		net.minecraft.world.level.chunk.Strategy.createForBlockStates(Block.BLOCK_STATE_REGISTRY), Blocks.AIR.defaultBlockState());
	//?} else {
	/*private static final Codec<PalettedContainer<BlockState>> STATES = PalettedContainer.codecRW(Block.BLOCK_STATE_REGISTRY,
		BlockState.CODEC, PalettedContainer.Strategy.SECTION_STATES, Blocks.AIR.defaultBlockState());
	*///?}
	final long started = System.currentTimeMillis();
	final byte[] status;
	private final Volume v;
	private final Map<Block, Set<Block>> substitutes;
	private int cx, cy, cz;
	private @Nullable CompletableFuture<Optional<CompoundTag>> saved;

	LiveObservation(Volume v, Map<Block, Set<Block>> substitutes) {
		this.v = v;
		this.substitutes = substitutes;
		cx = v.x0 >> 4;
		cy = v.y0 >> 4;
		cz = v.z0 >> 4;
		status = new byte[v.blocks.length];
	}

	boolean step(ServerLevel level) {
		var source = level.getChunkSource();
		var loaded = source.getChunkNow(cx, cz);
		if (loaded == null && saved == null) {
			// Reads the server's own save queue, including pending saves. Never request a chunk or add a ticket.
			saved = source.chunkMap.read(new ChunkPos(cx, cz)).exceptionally(error -> Optional.empty());
		}
		if (saved != null && !saved.isDone()) return false;
		var section = loaded == null ? section(saved.join().orElse(null), cx, cy, cz) : null;
		BlockPos.MutableBlockPos pos = new BlockPos.MutableBlockPos();
		for (int y = Math.max(v.y0, cy * 16); y < Math.min(v.y0 + v.sy, cy * 16 + 16); y++)
			for (int z = Math.max(v.z0, cz * 16); z < Math.min(v.z0 + v.sz, cz * 16 + 16); z++)
				for (int x = Math.max(v.x0, cx * 16); x < Math.min(v.x0 + v.sx, cx * 16 + 16); x++) {
					int i = v.at(x - v.x0, y - v.y0, z - v.z0);
					BlockState want = v.state(i);
					if (want == null || want.isAir()) continue;
					BlockState have = loaded != null ? loaded.getBlockState(pos.set(x, y, z))
						: savedBlock(section, x, y, z);
					status[i] = Volume.compare(want, have, Volume.substitutes(want, have, substitutes));
				}
		if (++cy * 16 < v.y0 + v.sy) return false;
		cy = v.y0 >> 4;
		saved = null;
		if (++cx * 16 < v.x0 + v.sx) return false;
		cx = v.x0 >> 4;
		return ++cz * 16 >= v.z0 + v.sz;
	}

	static @Nullable BlockState savedBlock(@Nullable PalettedContainer<BlockState> section, int x, int y, int z) {
		try {
			return section == null ? null : section.get(x & 15, y & 15, z & 15);
		} catch (RuntimeException invalidIndex) {
			// Some palettes only validate packed indices at lookup time.
			return null;
		}
	}

	static @Nullable PalettedContainer<BlockState> section(@Nullable CompoundTag chunk, int x, int y, int z) {
		if (chunk == null || !(chunk.get("sections") instanceof ListTag sections) || sections.size() > 256) return null;
		//? if >=1.21.6 {
		int version = SharedConstants.getCurrentVersion().dataVersion().version();
		//?} else
		//int version = SharedConstants.getCurrentVersion().getDataVersion().getVersion();
		//? if >=1.21.5 {
		if (!"minecraft:full".equals(chunk.getStringOr("Status", "")) || chunk.getIntOr("DataVersion", -1) != version
			|| chunk.getIntOr("xPos", Integer.MIN_VALUE) != x || chunk.getIntOr("zPos", Integer.MIN_VALUE) != z) return null;
		//?} else {
		/*if (!"minecraft:full".equals(chunk.getString("Status")) || chunk.getInt("DataVersion") != version
			|| !chunk.contains("xPos", 3) || !chunk.contains("zPos", 3) || chunk.getInt("xPos") != x || chunk.getInt("zPos") != z) return null;
		*///?}
		CompoundTag data = null;
		for (var tag : sections) {
			if (!(tag instanceof CompoundTag section)) continue;
			//? if >=1.21.5 {
			if (section.getIntOr("Y", Integer.MIN_VALUE) != y) continue;
			//?} else
			//if (!section.contains("Y", 1) || section.getInt("Y") != y) continue;
			if (data != null || !(section.get("block_states") instanceof CompoundTag states)) return null;
			data = states;
		}
		if (data == null || !(data.get("palette") instanceof ListTag palette) || palette.isEmpty() || palette.size() > 4096) return null;
		try {
			// Minecraft may silently replace malformed properties with defaults. Require a lossless palette.
			for (var entry : palette) {
				BlockState state = BlockState.CODEC.parse(NbtOps.INSTANCE, entry).result().orElse(null);
				if (state == null || !entry.equals(BlockState.CODEC.encodeStart(NbtOps.INSTANCE, state).result().orElse(null)))
					return null;
			}
			return STATES.parse(NbtOps.INSTANCE, data).result().orElse(null);
		} catch (RuntimeException malformed) {
			return null;
		}
	}
}
