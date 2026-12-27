package dev.ga16.litweb.client;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import dev.ga16.litweb.Volume;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import net.minecraft.commands.arguments.blocks.BlockStateParser;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;
import org.jspecify.annotations.Nullable;

/** What changed between two versions of a shared schematic, for the viewer's What changed panel. */
public final class Changes {
	/** More changed blocks than this get counted but not listed: outlines and a walk through them wouldn't help. */
	static final int MAX_LISTED = 100_000;

	private Changes() {}

	/**
	 * Lines `now` up with `was`: by corner when the size is the same, by world position when it was resized in place.
	 * Otherwise only the per-material counts can be compared, and the reply says `apart`.
	 */
	public static JsonObject between(Volume was, Volume now, boolean sameDim) {
		return between(was, now, sameDim, false);
	}

	static JsonObject between(Volume was, Volume now, boolean sameDim, boolean plans) {
		if (!was.complete() || !now.complete()) throw new IllegalArgumentException("Some blocks are unknown. The plans cannot be compared.");
		JsonObject out = new JsonObject();
		Map<String, Integer> mats = new TreeMap<>();
		tally(was, -1, mats);
		tally(now, 1, mats);
		JsonObject m = new JsonObject();
		mats.forEach((id, n) -> {
			if (n != 0) m.addProperty(id, n);
		});
		out.add("materials", m);
		boolean sameSize = was.sx == now.sx && was.sy == now.sy && was.sz == now.sz;
		int dx = 0, dy = 0, dz = 0; // `was` moved by this lines up with `now`
		if (sameSize) {
			dx = now.x0 - was.x0;
			dy = now.y0 - was.y0;
			dz = now.z0 - was.z0;
			if (!sameDim || dx != 0 || dy != 0 || dz != 0) out.addProperty("moved", true);
		} else if (!sameDim || was.x0 >= now.x0 + now.sx || now.x0 >= was.x0 + was.sx || was.y0 >= now.y0 + now.sy || now.y0 >= was.y0 + was.sy
			|| was.z0 >= now.z0 + now.sz || now.z0 >= was.z0 + was.sz) {
			out.addProperty("apart", true);
			return out;
		}
		int x0 = Math.min(was.x0 + dx, now.x0), y0 = Math.min(was.y0 + dy, now.y0), z0 = Math.min(was.z0 + dz, now.z0);
		int x1 = Math.max(was.x0 + dx + was.sx, now.x0 + now.sx), y1 = Math.max(was.y0 + dy + was.sy, now.y0 + now.sy);
		int z1 = Math.max(was.z0 + dz + was.sz, now.z0 + now.sz);
		if ((long) (x1 - x0) * (y1 - y0) * (z1 - z0) > Volume.MAX_VOLUME) { // say a flat floor became a tall tower: too much air to walk
			out.addProperty("apart", true);
			return out;
		}
		if (plans && fits(was) && fits(now)) {
			out.add("before", plan(was, was.x0 + dx, was.y0 + dy, was.z0 + dz));
			out.add("after", plan(now, now.x0, now.y0, now.z0));
			return out;
		}
		JsonArray states = new JsonArray(), at = new JsonArray(), from = new JsonArray(), to = new JsonArray();
		Map<BlockState, Integer> index = new HashMap<>();
		states.add("minecraft:air");
		int[] kinds = new int[3]; // added, removed, changed
		for (int y = y0; y < y1; y++)
			for (int z = z0; z < z1; z++)
				for (int x = x0; x < x1; x++) {
					BlockState a = state(was, x - dx, y - dy, z - dz), b = state(now, x, y, z);
					if (Objects.equals(a, b)) continue;
					kinds[a == null ? 0 : b == null ? 1 : 2]++;
					if (at.size() >= 3 * MAX_LISTED) continue;
					at.add(x);
					at.add(y);
					at.add(z);
					from.add(a == null ? 0 : index.computeIfAbsent(a, s -> add(states, s)));
					to.add(b == null ? 0 : index.computeIfAbsent(b, s -> add(states, s)));
				}
		out.addProperty("added", kinds[0]);
		out.addProperty("removed", kinds[1]);
		out.addProperty("changed", kinds[2]);
		if (kinds[0] + kinds[1] + kinds[2] > MAX_LISTED) return out; // the counts only
		out.add("states", states);
		out.add("at", at);
		out.add("was", from);
		out.add("now", to);
		return out;
	}

	// Bound sparse expansion even for a one-block-wide plan. Larger plans keep the existing summary and walk.
	private static boolean fits(Volume v) {
		if (((v.sx + 15L) / 16) * ((v.sy + 15L) / 16) * ((v.sz + 15L) / 16) > 1024 || v.palette.size() > 8192) return false;
		for (BlockState state : v.palette) if (BlockStateParser.serialize(state).length() > 1024) return false;
		return true;
	}

	private static JsonObject plan(Volume v, int x, int y, int z) {
		JsonObject out = new JsonObject();
		JsonArray origin = new JsonArray(), size = new JsonArray(), palette = new JsonArray();
		origin.add(x);
		origin.add(y);
		origin.add(z);
		size.add(v.sx);
		size.add(v.sy);
		size.add(v.sz);
		boolean[] used = new boolean[v.palette.size()];
		for (short block : v.blocks) used[block & 0xffff] = true;
		for (int i = 0; i < used.length; i++) palette.add(used[i] ? BlockStateParser.serialize(v.palette.get(i)) : "minecraft:air");
		ByteBuffer bytes = ByteBuffer.allocate(v.blocks.length * 2).order(ByteOrder.LITTLE_ENDIAN);
		bytes.asShortBuffer().put(v.blocks);
		out.add("origin", origin);
		out.add("size", size);
		out.add("palette", palette);
		out.addProperty("blocks", Base64.getEncoder().encodeToString(bytes.array()));
		return out;
	}

	private static int add(JsonArray states, BlockState s) {
		states.add(BlockStateParser.serialize(s));
		return states.size() - 1;
	}

	/** The block at world x, y, z, or null for air, an unknown block or outside the box. */
	private static @Nullable BlockState state(Volume v, int x, int y, int z) {
		x -= v.x0;
		y -= v.y0;
		z -= v.z0;
		if (x < 0 || y < 0 || z < 0 || x >= v.sx || y >= v.sy || z >= v.sz) return null;
		BlockState s = v.state(v.at(x, y, z));
		return s == null || empty(s) ? null : s;
	}

	private static boolean empty(BlockState s) {
		return s.isAir() || s.is(Blocks.STRUCTURE_VOID);
	}

	private static void tally(Volume v, int sign, Map<String, Integer> mats) {
		int[] n = new int[v.palette.size()];
		for (short b : v.blocks) n[b & 0xFFFF]++;
		for (int i = 0; i < n.length; i++) {
			BlockState s = v.palette.get(i);
			if (n[i] > 0 && s != null && !empty(s)) mats.merge(BuiltInRegistries.BLOCK.getKey(s.getBlock()).toString(), sign * n[i], Integer::sum);
		}
	}
}
