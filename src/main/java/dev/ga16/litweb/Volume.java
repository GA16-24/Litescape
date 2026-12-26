package dev.ga16.litweb;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.zip.DeflaterOutputStream;
import java.util.zip.InflaterInputStream;
import net.minecraft.commands.arguments.blocks.BlockStateParser;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.level.block.AbstractFurnaceBlock;
import net.minecraft.world.level.block.BarrelBlock;
import net.minecraft.world.level.block.BaseRailBlock;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.ComposterBlock;
import net.minecraft.world.level.block.CrafterBlock;
import net.minecraft.world.level.block.DispenserBlock;
import net.minecraft.world.level.block.EntityBlock;
import net.minecraft.world.level.block.HopperBlock;
import net.minecraft.world.level.block.LeavesBlock;
import net.minecraft.world.level.block.LeverBlock;
import net.minecraft.world.level.block.LiquidBlock;
import net.minecraft.world.level.block.RedStoneOreBlock;
import net.minecraft.world.level.block.RedstoneLampBlock;
import net.minecraft.world.level.block.RedstoneTorchBlock;
import net.minecraft.world.level.block.ScaffoldingBlock;
import net.minecraft.world.level.block.TripWireBlock;
import net.minecraft.world.level.block.TripWireHookBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.piston.PistonBaseBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.level.block.state.properties.Property;
import net.minecraft.world.level.block.state.properties.SlabType;
import org.jspecify.annotations.Nullable;

/**
 * A box of blocks: palette + one short per voxel, index = (y * sz + z) * sx + x.
 * Palette entry 0 is always air; a null entry means "unknown" (chunk not loaded).
 */
public final class Volume {
	public static final int MAX_VOLUME = 16_777_216;
	/** Per-voxel build status codes, shared with the web app. */
	public static final byte NONE = 0, OK = 1, MISSING = 2, WRONG_BLOCK = 3, WRONG_STATE = 4, UNKNOWN = 5, WRONG_REDSTONE = 6, SUBSTITUTED = 7, WRONG_CONTENTS = 8;
	public static final int STATUSES = 9;
	/** Substitution pairs one build can hold; the whole list travels with every share list push. */
	public static final int MAX_SUBSTITUTES = 64;
	/** On a redstone component, these decide what it does. Power, lit and extended don't: the circuit sets those. */
	private static final Set<Property<?>> REDSTONE = Set.of(BlockStateProperties.FACING, BlockStateProperties.HORIZONTAL_FACING,
		BlockStateProperties.FACING_HOPPER, BlockStateProperties.DELAY, BlockStateProperties.MODE_COMPARATOR, BlockStateProperties.ATTACH_FACE,
		BlockStateProperties.INVERTED, BlockStateProperties.ORIENTATION, BlockStateProperties.RAIL_SHAPE_STRAIGHT,
		BlockStateProperties.NORTH_REDSTONE, BlockStateProperties.EAST_REDSTONE, BlockStateProperties.SOUTH_REDSTONE, BlockStateProperties.WEST_REDSTONE);
	/** Properties growth, time, the weather or the running machine set on any block, by name so every Minecraft version agrees (#261). */
	private static final Set<String> LOOSE = Set.of("age", "stage", "leaves", "berries", "honey_level", "moisture", "snowy", "thickness", "hatch",
		"hydration", "tilt", "drag", "power", "triggered", "crafting", "enabled", "extended", "locked", "occupied", "in_wall",
		"signal_fire", "sculk_sensor_phase", "bloom", "shrieking", "can_summon", "trial_spawner_state", "vault_state", "ominous",
		"creaking_heart_state", "natural", "dusted");

	public final int x0, y0, z0, sx, sy, sz;
	public final List<@Nullable BlockState> palette = new ArrayList<>();
	public final short[] blocks;
	private final Map<@Nullable BlockState, Short> index = new HashMap<>();
	boolean missingBlocks; // unknown states display as air, but must never be saved over the original palette

	public boolean complete() {
		return !missingBlocks && !palette.contains(null) && palette.getFirst().isAir();
	}

	public Volume(int x0, int y0, int z0, int sx, int sy, int sz) {
		if (sx <= 0 || sy <= 0 || sz <= 0 || blocks(sx, sy, sz) > MAX_VOLUME) {
			throw new IllegalArgumentException("Area is " + sx + "×" + sy + "×" + sz + "; the limit is " + MAX_VOLUME + " blocks");
		}
		this.x0 = x0; this.y0 = y0; this.z0 = z0; this.sx = sx; this.sy = sy; this.sz = sz;
		this.blocks = new short[sx * sy * sz];
		idOf(Blocks.AIR.defaultBlockState());
	}

	public static Volume ofBoxes(List<int[]> boxes) {
		int[] b = union(boxes);
		return new Volume(b[0], b[1], b[2], b[3] - b[0] + 1, b[4] - b[1] + 1, b[5] - b[2] + 1);
	}

	/** |x·y·z| for a size read from untrusted data, or Long.MAX_VALUE when that wouldn't fit in a long. */
	public static long blocks(long x, long y, long z) {
		try {
			return Math.multiplyExact(Math.multiplyExact(Math.absExact(x), Math.absExact(y)), Math.absExact(z));
		} catch (ArithmeticException e) {
			return Long.MAX_VALUE;
		}
	}

	/** Boxes are {x0,y0,z0,x1,y1,z1} with any corner order; returns the normalized union. */
	public static int[] union(List<int[]> boxes) {
		int[] u = {Integer.MAX_VALUE, Integer.MAX_VALUE, Integer.MAX_VALUE, Integer.MIN_VALUE, Integer.MIN_VALUE, Integer.MIN_VALUE};
		for (int[] b : boxes) {
			for (int i = 0; i < 3; i++) {
				u[i] = Math.min(u[i], Math.min(b[i], b[i + 3]));
				u[i + 3] = Math.max(u[i + 3], Math.max(b[i], b[i + 3]));
			}
		}
		if (boxes.isEmpty()) throw new IllegalArgumentException("Selection has no complete boxes");
		return u;
	}

	/** A decoded palette can contain unused entries. Only count IDs present in the plan. */
	Set<String> materialBlocks() {
		Set<String> used = new HashSet<>();
		boolean[] seen = new boolean[palette.size()];
		for (short block : blocks) {
			int index = block & 0xffff;
			if (seen[index]) continue;
			seen[index] = true;
			BlockState state = palette.get(index);
			if (state != null && !state.isAir()) used.add(BuiltInRegistries.BLOCK.getKey(state.getBlock()).toString());
		}
		return used;
	}

	public short idOf(@Nullable BlockState state) {
		return index.computeIfAbsent(state, s -> {
			palette.add(s);
			return (short) (palette.size() - 1);
		});
	}

	public int at(int x, int y, int z) {
		return (y * sz + z) * sx + x;
	}

	/** The state at voxel i. Palette indices are unsigned shorts, so read them only through here. */
	public @Nullable BlockState state(int i) {
		return palette.get(blocks[i] & 0xFFFF);
	}

	public void set(BlockPos pos, @Nullable BlockState state) {
		blocks[at(pos.getX() - x0, pos.getY() - y0, pos.getZ() - z0)] = idOf(state);
	}

	/** Fills every voxel inside the boxes from the reader (null = unknown). */
	public void fill(List<int[]> boxes, Function<BlockPos, @Nullable BlockState> reader) {
		BlockPos.MutableBlockPos pos = new BlockPos.MutableBlockPos();
		for (int[] b : boxes) {
			for (int y = Math.min(b[1], b[4]); y <= Math.max(b[1], b[4]); y++)
				for (int z = Math.min(b[2], b[5]); z <= Math.max(b[2], b[5]); z++)
					for (int x = Math.min(b[0], b[3]); x <= Math.max(b[0], b[3]); x++)
						set(pos.set(x, y, z), reader.apply(pos));
		}
	}

	/**
	 * Compares this (a schematic) against the world. Returns one status byte per voxel;
	 * counts[code] receives the number of voxels with each status.
	 */
	public byte[] diff(Function<BlockPos, @Nullable BlockState> world, int[] counts, Map<Block, Set<Block>> subs) {
		return diff(world, counts, subs, List.of());
	}

	/** The same against the plan with `swaps` applied, as {@link #swap} turns each palette state. */
	public byte[] diff(Function<BlockPos, @Nullable BlockState> world, int[] counts, Map<Block, Set<Block>> subs, List<Block[]> swaps) {
		return diff(world, counts, subs, swaps, null);
	}

	/** One shortfall byte per WRONG_STATE in index order: items still needed, or 255 for an incompatible substitute. */
	public byte[] diff(Function<BlockPos, @Nullable BlockState> world, int[] counts, Map<Block, Set<Block>> subs, List<Block[]> swaps,
		@Nullable ByteArrayOutputStream shortfalls) {
		BlockState[] plan = new BlockState[palette.size()];
		for (int k = 0; k < plan.length; k++) plan[k] = palette.get(k) == null ? null : swap(palette.get(k), swaps);
		byte[] out = new byte[blocks.length];
		BlockPos.MutableBlockPos pos = new BlockPos.MutableBlockPos();
		for (int y = 0, i = 0; y < sy; y++)
			for (int z = 0; z < sz; z++)
				for (int x = 0; x < sx; x++, i++) {
					BlockState want = plan[blocks[i] & 0xFFFF];
					if (want == null || want.isAir()) continue;
					BlockState have = world.apply(pos.set(x0 + x, y0 + y, z0 + z));
					boolean sub = substitutes(want, have, subs);
					byte s = compare(want, have, sub);
					out[i] = s;
					counts[s]++;
					if (s == WRONG_STATE && shortfalls != null)
						shortfalls.write(sub ? 255 : Math.max(0, items(want) - items(have)));
				}
		return out;
	}

	static boolean substitutes(BlockState want, @Nullable BlockState have, Map<Block, Set<Block>> subs) {
		return have != null && subs.getOrDefault(want.getBlock(), Set.of()).contains(have.getBlock());
	}

	static byte compare(BlockState want, @Nullable BlockState have, boolean sub) {
		return have == null ? UNKNOWN
			: same(want, have) ? OK
			: sub ? agrees(want, have) ? SUBSTITUTED : WRONG_STATE
			: have.isAir() || have.canBeReplaced() && !have.is(want.getBlock()) ? MISSING
			: have.is(want.getBlock()) ? redstone(want, have) ? WRONG_REDSTONE : WRONG_STATE : WRONG_BLOCK;
	}

	private static final Set<String> FACES = Set.of("up", "down", "north", "south", "east", "west");

	private static int items(BlockState state) {
		var id = BuiltInRegistries.BLOCK.getKey(state.getBlock());
		if (!id.getNamespace().equals("minecraft")) return 1;
		if (state.hasProperty(BlockStateProperties.SLAB_TYPE)) return state.getValue(BlockStateProperties.SLAB_TYPE) == SlabType.DOUBLE ? 2 : 1;
		if (state.hasProperty(BlockStateProperties.CANDLES)) return state.getValue(BlockStateProperties.CANDLES);
		return switch (id.getPath()) {
			case "sea_pickle" -> state.getValue(BlockStateProperties.PICKLES);
			case "turtle_egg" -> state.getValue(BlockStateProperties.EGGS);
			case "snow" -> state.getValue(BlockStateProperties.LAYERS);
			case "pink_petals", "wildflowers", "leaf_litter" -> {
				Property<?> amount = state.getBlock().getStateDefinition().getProperty(id.getPath().equals("leaf_litter") ? "segment_amount" : "flower_amount");
				yield amount != null && state.getValue(amount) instanceof Integer n ? n : 1;
			}
			case "glow_lichen", "resin_clump", "sculk_vein", "vine" -> {
				int faces = 0;
				for (Property<?> p : state.getProperties()) if (FACES.contains(p.getName()) && Boolean.TRUE.equals(state.getValue(p))) faces++;
				yield Math.max(1, faces);
			}
			default -> 1;
		};
	}

	/** Whether two states of the same block differ in a way that breaks a redstone machine, like an observer facing the wrong way. */
	private static boolean redstone(BlockState want, BlockState have) {
		if (!component(want)) return false;
		for (Property<?> p : REDSTONE) if (want.hasProperty(p) && !want.getValue(p).equals(have.getValue(p))) return true;
		return false;
	}

	/** The blocks whose state diff can be WRONG_REDSTONE. No substitution may involve one, so purple can't be accepted away. */
	public static boolean component(BlockState s) {
		Block b = s.getBlock();
		return s.isSignalSource() || b instanceof HopperBlock || b instanceof PistonBaseBlock || b instanceof DispenserBlock
			|| b instanceof CrafterBlock || b instanceof BaseRailBlock;
	}

	/** Whether the properties both blocks have agree, as when a stone brick stair stands in for a cobblestone one. */
	static boolean agrees(BlockState want, BlockState have) {
		for (Property<?> p : have.getProperties()) {
			Property<?> q = want.getBlock().getStateDefinition().getProperty(p.getName());
			if (q != null && !value(want, q).equals(value(have, p)) && !loose(want, have, q)) return false;
		}
		return true;
	}

	/** Whether `have` is the block `want` is, in every property its builder sets. */
	public static boolean same(BlockState want, BlockState have) {
		if (want == have) return true;
		if (want.getBlock() != have.getBlock()) return false;
		for (Property<?> p : want.getProperties()) if (!want.getValue(p).equals(have.getValue(p)) && !loose(want, have, p)) return false;
		return true;
	}

	/** Whether p, which differs between the two, is set by the game rather than the builder (the table in #261). */
	private static boolean loose(BlockState want, BlockState have, Property<?> p) {
		Block b = want.getBlock();
		return switch (p.getName()) {
			case "powered" -> !(b instanceof LeverBlock);
			case "lit" -> b instanceof RedstoneLampBlock || b instanceof RedstoneTorchBlock || b instanceof AbstractFurnaceBlock || b instanceof RedStoneOreBlock;
			case "level" -> b instanceof ComposterBlock
				|| b instanceof LiquidBlock && have.getBlock() instanceof LiquidBlock && !value(want, p).equals("0") && !value(have, p).equals("0");
			case "distance" -> b instanceof LeavesBlock || b instanceof ScaffoldingBlock;
			case "persistent" -> b instanceof LeavesBlock;
			case "bottom" -> b instanceof ScaffoldingBlock;
			case "attached" -> b instanceof TripWireBlock || b instanceof TripWireHookBlock;
			case "open" -> b instanceof BarrelBlock;
			default -> LOOSE.contains(p.getName());
		};
	}

	private static <T extends Comparable<T>> String value(BlockState s, Property<T> p) {
		return p.getName(s.getValue(p));
	}

	/**
	 * `s` with each swap [from, to] applied in order: a state of `from` becomes `to` with every property both blocks have
	 * and `to` accepts the value of; the rest take `to`'s defaults. The web viewer's swap.js must pick the same state.
	 */
	public static BlockState swap(BlockState s, List<Block[]> swaps) {
		for (Block[] p : swaps) {
			if (!s.is(p[0])) continue;
			BlockState to = p[1].defaultBlockState();
			for (Property<?> q : s.getProperties()) {
				Property<?> r = p[1].getStateDefinition().getProperty(q.getName());
				if (r != null) to = with(to, r, value(s, q));
			}
			s = to;
		}
		return s;
	}

	private static <T extends Comparable<T>> BlockState with(BlockState s, Property<T> p, String value) {
		return p.getValue(value).map(v -> s.setValue(p, v)).orElse(s);
	}

	/** The id of the block entity a block in `state` has, or null; a modded one that needs a level counts as none. */
	public static @Nullable String blockEntityType(BlockState state) {
		if (!(state.getBlock() instanceof EntityBlock eb)) return null;
		try {
			BlockEntity be = eb.newBlockEntity(BlockPos.ZERO, state);
			return be == null ? null : BuiltInRegistries.BLOCK_ENTITY_TYPE.getKey(be.getType()).toString();
		} catch (RuntimeException e) {
			return null;
		}
	}

	/** [["minecraft:oak_planks", "minecraft:spruce_planks"], ...] from a viewer, as blocks; throws with the reason on a bad pair. */
	public static List<Block[]> swaps(String json) {
		List<Block[]> out = new ArrayList<>();
		for (var e : com.google.gson.JsonParser.parseString(json).getAsJsonArray()) {
			var pair = e.getAsJsonArray();
			if (pair.size() != 2 || !pair.get(0).isJsonPrimitive() || !pair.get(1).isJsonPrimitive())
				throw new IllegalArgumentException("A swap needs two block ids");
			Block a = block(pair.get(0).getAsString()), b = block(pair.get(1).getAsString());
			if (a == null || b == null) throw new IllegalArgumentException("Unknown block in a swap");
			out.add(new Block[] {a, b});
			if (out.size() > MAX_SUBSTITUTES) throw new IllegalArgumentException("A view can have at most 64 swaps");
		}
		return out;
	}

	/** Whether a build may accept `use` where its schematic has `want`, both block ids. Throws with the reason when it may not. */
	public static void checkSubstitute(String want, String use) {
		Block a = block(want), b = block(use);
		if (a == null || b == null) throw new IllegalArgumentException("Unknown block " + (a == null ? want : use));
		if (a == b) throw new IllegalArgumentException("A block can't substitute for itself");
		if (component(a.defaultBlockState()) || component(b.defaultBlockState()))
			throw new IllegalArgumentException("Redstone parts can't be substituted");
	}

	/** The pairs in `subs` (schematic block id -> ids the build may use instead) as blocks; ids this game doesn't know drop out. */
	public static Map<Block, Set<Block>> blocks(@Nullable Map<String, List<String>> subs) {
		Map<Block, Set<Block>> out = new HashMap<>();
		if (subs == null) return out;
		subs.forEach((want, uses) -> {
			Block a = block(want);
			for (String use : uses) {
				Block b = block(use);
				if (a != null && b != null) out.computeIfAbsent(a, k -> new java.util.HashSet<>()).add(b);
			}
		});
		return out;
	}

	/** {"minecraft:stone": ["minecraft:cobblestone"]} from a player, checked pair by pair; throws with the reason on a bad one. */
	public static Map<String, List<String>> substitutes(com.google.gson.JsonObject o) {
		Map<String, List<String>> out = new java.util.LinkedHashMap<>();
		int n = 0;
		for (var e : o.entrySet()) {
			List<String> uses = new ArrayList<>();
			for (var u : e.getValue().getAsJsonArray()) {
				checkSubstitute(e.getKey(), u.getAsString());
				if (uses.contains(u.getAsString())) continue;
				uses.add(u.getAsString());
				if (++n > MAX_SUBSTITUTES) throw new IllegalArgumentException("A build can have at most " + MAX_SUBSTITUTES + " substitutions");
			}
			if (!uses.isEmpty()) out.put(e.getKey(), uses);
		}
		return out;
	}

	private static @Nullable Block block(String id) {
		BlockState s = id.matches("[a-z0-9_.-]+:[a-z0-9_./-]+") ? parse(id) : null;
		return s == null || s.isAir() ? null : s.getBlock();
	}

	/**
	 * This schematic set into the terrain captured around it; null if the terrain doesn't hold it or the palettes don't fit.
	 * The palette holds its states, then the terrain's from index schematic.palette.size() on, duplicates and all, so the viewer can tell them apart.
	 */
	public static @Nullable Volume around(Volume s, Volume t) {
		int dx = s.x0 - t.x0, dy = s.y0 - t.y0, dz = s.z0 - t.z0, off = s.palette.size();
		if (dx < 0 || dy < 0 || dz < 0 || dx + s.sx > t.sx || dy + s.sy > t.sy || dz + s.sz > t.sz || off + t.palette.size() > 65535) return null;
		Volume v = new Volume(t.x0, t.y0, t.z0, t.sx, t.sy, t.sz);
		v.palette.clear(); // idOf() would dedupe across the two halves; nothing calls it on this volume
		v.index.clear();
		v.palette.addAll(s.palette);
		v.palette.addAll(t.palette);
		for (int i = 0; i < t.blocks.length; i++) v.blocks[i] = (short) ((t.blocks[i] & 0xFFFF) + off);
		for (int y = 0, i = 0; y < s.sy; y++)
			for (int z = 0; z < s.sz; z++)
				for (int x = 0; x < s.sx; x++, i++) {
					BlockState want = s.state(i);
					if (want != null && !want.isAir()) v.blocks[v.at(x + dx, y + dy, z + dz)] = s.blocks[i];
				}
		return v;
	}

	/** One volume over the joint box of the parts. Where parts overlap, the later part's block wins unless it has none there. */
	public static Volume merge(List<Volume> parts) {
		List<int[]> boxes = new ArrayList<>();
		for (Volume p : parts) boxes.add(new int[] {p.x0, p.y0, p.z0, p.x0 + p.sx - 1, p.y0 + p.sy - 1, p.z0 + p.sz - 1});
		Volume m = ofBoxes(boxes);
		for (Volume p : parts)
			for (int y = 0, i = 0; y < p.sy; y++)
				for (int z = 0; z < p.sz; z++)
					for (int x = 0; x < p.sx; x++, i++) {
						BlockState b = p.state(i);
						if (b != null && !b.isAir()) m.blocks[m.at(x + p.x0 - m.x0, y + p.y0 - m.y0, z + p.z0 - m.z0)] = m.idOf(b);
					}
		return m;
	}

	/** The blocks alone, whatever order the palette is in; the viewer groups shares of the same build at one spot by it. */
	public String hash() {
		MessageDigest d;
		try {
			d = MessageDigest.getInstance("SHA-256");
		} catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
		Map<@Nullable BlockState, Integer> order = new HashMap<>();
		int[] canon = new int[palette.size()];
		Arrays.fill(canon, -1);
		for (short b : blocks) {
			int i = b & 0xFFFF;
			if (canon[i] < 0) canon[i] = order.computeIfAbsent(palette.get(i), s -> {
				d.update(((s == null ? "?" : BlockStateParser.serialize(s)) + "\n").getBytes(StandardCharsets.UTF_8));
				return order.size();
			});
		}
		ByteBuffer ids = ByteBuffer.allocate(8192);
		for (short b : blocks) {
			if (!ids.hasRemaining()) {
				d.update(ids.array());
				ids.clear();
			}
			ids.putShort((short) canon[b & 0xFFFF]);
		}
		d.update(ids.array(), 0, ids.position());
		return HexFormat.of().formatHex(d.digest(), 0, 16);
	}

	public byte[] encode() {
		return encode(List.of());
	}

	/** As encode, with `swaps` applied to the palette; the volume itself is left as it is. */
	public byte[] encode(List<Block[]> swaps) {
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();
		try (DataOutputStream out = new DataOutputStream(new DeflaterOutputStream(bytes))) {
			for (int v : new int[] {x0, y0, z0, sx, sy, sz}) out.writeInt(v);
			out.writeInt(palette.size());
			for (BlockState s : palette) out.writeUTF(s == null ? "?" : BlockStateParser.serialize(swap(s, swaps)));
			for (short b : blocks) out.writeShort(b);
		} catch (IOException e) {
			throw new IllegalStateException(e);
		}
		return bytes.toByteArray();
	}

	public static Volume decode(byte[] data) throws IOException {
		try (DataInputStream in = new DataInputStream(new InflaterInputStream(new ByteArrayInputStream(data)))) {
			Volume v = new Volume(in.readInt(), in.readInt(), in.readInt(), in.readInt(), in.readInt(), in.readInt());
			int n = in.readInt();
			if (n < 1 || n > 65535) throw new IOException("Bad palette size " + n);
			v.palette.clear();
			v.index.clear();
			for (int i = 0; i < n; i++) {
				String name = in.readUTF();
				BlockState state = parseKnown(name);
				if (state == null && !name.equals("?")) {
					v.missingBlocks = true;
					state = Blocks.AIR.defaultBlockState();
				}
				v.palette.add(state);
			}
			for (int i = 0; i < v.blocks.length; i++) {
				short b = in.readShort();
				if ((b & 0xFFFF) >= n) throw new IOException("Bad palette index");
				v.blocks[i] = b;
			}
			for (int i = 0; i < n; i++) v.index.putIfAbsent(v.palette.get(i), (short) i);
			return v;
		}
	}

	public static @Nullable BlockState parse(String s) {
		BlockState state = parseKnown(s);
		return state == null && !s.equals("?") ? Blocks.AIR.defaultBlockState() : state;
	}

	private static @Nullable BlockState parseKnown(String s) {
		if (s.equals("?")) return null;
		try {
			//? if >=1.21.2 {
			return BlockStateParser.parseForBlock(BuiltInRegistries.BLOCK, s, false).blockState();
			//?} else
			//return BlockStateParser.parseForBlock(BuiltInRegistries.BLOCK.asLookup(), s, false).blockState();
		} catch (Exception e) {
			return null;
		}
	}
}
