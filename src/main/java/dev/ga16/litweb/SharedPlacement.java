package dev.ga16.litweb;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.function.UnaryOperator;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.LongArrayTag;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import net.minecraft.nbt.NbtUtils;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Mirror;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.block.state.BlockState;

/** Edits the stored placement without needing Litematica on the server. */
final class SharedPlacement {
	static byte[] swap(Path file, List<Block[]> swaps, NbtAccounter budget) throws IOException {
		CompoundTag root;
		try {
			root = NbtIo.readCompressed(file, budget);
		} catch (IOException | RuntimeException e) {
			throw new IOException("Couldn't read the shared placement", e);
		}
		if (!(root.get("Schematics") instanceof CompoundTag schematic) || !(schematic.get("Regions") instanceof CompoundTag regions)
			|| regions.isEmpty() || !(root.get("SubRegions") instanceof CompoundTag placements)) throw invalid();
		Transform main = Transform.read(root);
		long left = Volume.MAX_VOLUME;
		//? if >=1.21.5 {
		for (String name : regions.keySet()) {
		//?} else
		//for (String name : regions.getAllKeys()) {
			if (!(placements.get(name) instanceof CompoundTag sub)) throw invalid();
			if (!enabled(sub)) continue;
			if (!(regions.get(name) instanceof CompoundTag region) || !(region.get("Size") instanceof CompoundTag size)) throw invalid();
			int x = number(size, "x"), y = number(size, "y"), z = number(size, "z");
			long count = Volume.blocks(x, y, z);
			if (count == 0 || count > left) throw invalid();
			left -= count;
			Transform local = Transform.read(sub);
			replace(region, Math.abs(x), Math.abs(y), Math.abs(z), state -> main.swap(state, local, swaps));
		}
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		NbtIo.writeCompressed(root, out);
		if (out.size() > LitWeb.MAX_UPLOAD_BYTES) throw new IOException("The updated placement is too large to share");
		return out.toByteArray();
	}

	private static void replace(CompoundTag region, int sx, int sy, int sz, UnaryOperator<BlockState> swap) throws IOException {
		if (!(region.get("BlockStatePalette") instanceof ListTag palette) || palette.isEmpty() || palette.size() > 65536
			|| !(region.get("BlockStates") instanceof LongArrayTag packed)) throw invalid();
		int bits = Math.max(2, 32 - Integer.numberOfLeadingZeros(palette.size() - 1));
		long[] words = packed.getAsLongArray();
		if ((long) words.length * 64 < (long) sx * sy * sz * bits) throw invalid();
		BlockState[] original = new BlockState[palette.size()], changed = new BlockState[palette.size()];
		for (int i = 0; i < palette.size(); i++) {
			if (!(palette.get(i) instanceof CompoundTag tag)) throw invalid();
			// Minecraft 26.3 renamed these tags. Litematica still writes Name and Properties.
			//? if >=26.3 {
			boolean legacy = tag.contains("Name");
			if (legacy) rename(tag, "Name", "id", "Properties", "properties");
			//?}
			//? if >=1.21.2 {
			BlockState was = NbtUtils.readBlockState(BuiltInRegistries.BLOCK, tag);
			//?} else
			//BlockState was = NbtUtils.readBlockState(BuiltInRegistries.BLOCK.asLookup(), tag);
			BlockState now = swap.apply(was);
			if (now != was) {
				original[i] = was;
				changed[i] = now;
				tag = NbtUtils.writeBlockState(now);
				palette.set(i, tag);
			}
			//? if >=26.3
			if (legacy) rename(tag, "id", "Name", "properties", "Properties");
		}
		if (!(region.get("TileEntities") instanceof ListTag entities)) return;
		for (var it = entities.iterator(); it.hasNext();) {
			if (!(it.next() instanceof CompoundTag entity)) throw invalid();
			int x = number(entity, "x"), y = number(entity, "y"), z = number(entity, "z");
			if (x < 0 || x >= sx || y < 0 || y >= sy || z < 0 || z >= sz) throw invalid();
			// Litematica packs palette indices back to back, including across long boundaries.
			int start = ((y * sz + z) * sx + x) * bits, word = start >>> 6, offset = start & 63;
			long value = words[word] >>> offset;
			if (offset + bits > 64) value |= words[word + 1] << (64 - offset);
			int index = (int) value & ((1 << bits) - 1);
			if (index >= changed.length) throw invalid();
			if (changed[index] == null) continue;
			// The preview only sees the topmost block. Check each region's own entity before editing it.
			if (Contents.occupied(entity) || entity.contains("front_text") || entity.contains("back_text")
				|| entity.contains("patterns") || entity.contains("sherds")) Contents.checkCompatible(original[index], changed[index]);
			String type = Volume.blockEntityType(changed[index]);
			if (type == null) it.remove();
			else entity.putString("id", type);
		}
	}

	private record Transform(Mirror mirror, Rotation rotation) {
		static Transform read(CompoundTag tag) throws IOException {
			int m = number(tag, "Mirror"), r = number(tag, "Rotation");
			if (m < 0 || m >= Mirror.values().length || r < 0 || r >= Rotation.values().length) throw invalid();
			return new Transform(Mirror.values()[m], Rotation.values()[r]);
		}

		/** The viewer swaps world states. A facing added by a swap must still point the same way when Litematica places it. */
		BlockState swap(BlockState state, Transform sub, List<Block[]> swaps) {
			BlockState world = sub.place(place(state));
			BlockState changed = Volume.swap(world, swaps);
			return changed == world ? state : undo(sub.undo(changed));
		}

		private BlockState place(BlockState state) {
			if (mirror != Mirror.NONE) state = state.mirror(mirror);
			return rotation == Rotation.NONE ? state : state.rotate(rotation);
		}

		private BlockState undo(BlockState state) {
			if (rotation != Rotation.NONE) state = state.rotate(switch (rotation) {
				case CLOCKWISE_90 -> Rotation.COUNTERCLOCKWISE_90;
				case COUNTERCLOCKWISE_90 -> Rotation.CLOCKWISE_90;
				default -> rotation;
			});
			return mirror == Mirror.NONE ? state : state.mirror(mirror);
		}
	}

	private static boolean enabled(CompoundTag sub) {
		//? if >=1.21.5 {
		return sub.getBooleanOr("Enabled", false);
		//?} else
		//return sub.getBoolean("Enabled");
	}

	private static void rename(CompoundTag tag, String from, String to, String properties, String target) {
		tag.put(to, tag.get(from));
		tag.remove(from);
		if (tag.contains(properties)) {
			tag.put(target, tag.get(properties));
			tag.remove(properties);
		}
	}

	private static int number(CompoundTag tag, String key) {
		//? if >=1.21.5 {
		return tag.getIntOr(key, Integer.MIN_VALUE);
		//?} else
		//return tag.contains(key) ? tag.getInt(key) : Integer.MIN_VALUE;
	}

	private static IOException invalid() {
		return new IOException("Couldn't read the shared placement");
	}
}
