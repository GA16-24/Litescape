package dev.ga16.litweb;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.mojang.serialization.DynamicOps;
import com.mojang.serialization.JsonOps;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import net.minecraft.core.BlockPos;
import net.minecraft.core.HolderLookup;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.IntArrayTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.Container;
import net.minecraft.world.RandomizableContainer;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.AbstractFurnaceBlock;
import net.minecraft.world.level.block.BarrelBlock;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.BrewingStandBlock;
import net.minecraft.world.level.block.ChestBlock;
import net.minecraft.world.level.block.ChiseledBookShelfBlock;
import net.minecraft.world.level.block.CrafterBlock;
import net.minecraft.world.level.block.DecoratedPotBlock;
import net.minecraft.world.level.block.DispenserBlock;
import net.minecraft.world.level.block.HopperBlock;
import net.minecraft.world.level.block.JukeboxBlock;
import net.minecraft.world.level.block.LecternBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.CrafterBlockEntity;
import net.minecraft.world.level.block.entity.LecternBlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.ChestType;
import net.minecraft.world.level.chunk.LevelChunk;
import org.jspecify.annotations.Nullable;

/** What a schematic's containers should hold against what the world's do (#264). Items are slot -> stack on both sides. */
public final class Contents {
	/** A container the schematic fills: where it stands in the world, what it holds and which crafter slots it locks. */
	public record Want(BlockPos pos, Map<Integer, ItemStack> items, Set<Integer> locked) {}

	/** One difference: the slot (-1 where only totals count), the item (empty for a crafter's lock), how many are missing (negative: extra). */
	public record Diff(int slot, ItemStack item, int missing) {}

	private Contents() {}

	/** Containers whose slots are the machine's logic, so every slot must match. Others compare per-item totals. */
	public static boolean exact(Block b) {
		return b instanceof HopperBlock || b instanceof DispenserBlock || b instanceof CrafterBlock || b instanceof BrewingStandBlock
			|| b instanceof AbstractFurnaceBlock || b instanceof JukeboxBlock || b instanceof LecternBlock || b instanceof ChiseledBookShelfBlock
			|| b instanceof DecoratedPotBlock;
	}

	/** What a block entity holds, slot -> stack, or null when it holds no items or loot not rolled yet. A lectern's book is slot 0. */
	public static @Nullable Map<Integer, ItemStack> held(@Nullable BlockEntity be) {
		Map<Integer, ItemStack> out = new TreeMap<>();
		if (be instanceof LecternBlockEntity l) {
			if (!l.getBook().isEmpty()) out.put(0, l.getBook());
			return out;
		}
		if (!(be instanceof Container c)) return null;
		if (be instanceof RandomizableContainer r && r.getLootTable() != null) return null; // reading it would roll the loot
		for (int i = 0; i < c.getContainerSize(); i++) if (!c.getItem(i).isEmpty()) out.put(i, c.getItem(i));
		return out;
	}

	public static Set<Integer> locked(@Nullable BlockEntity be) {
		Set<Integer> out = new TreeSet<>();
		if (be instanceof CrafterBlockEntity c) for (int i = 0; i < 9; i++) if (c.isSlotDisabled(i)) out.add(i);
		return out;
	}

	/** Includes stacks the client cannot decode and containers with a single item outside the Items list. */
	public static boolean occupied(CompoundTag entity) {
		return entity.contains("Book") || entity.contains("RecordItem") || entity.contains("item") || entity.contains("LootTable")
			|| entity.get("Items") instanceof ListTag list && !list.isEmpty()
			|| entity.get("disabled_slots") instanceof IntArrayTag slots && slots.size() > 0;
	}

	/** A covering merge may keep inventories from an older share that aren't in the newer placement. */
	static void checkSwaps(List<Want> wants, Volume before, Volume after) throws IOException {
		for (Want w : wants) {
			if (!checked(w)) continue;
			int x = w.pos().getX() - before.x0, y = w.pos().getY() - before.y0, z = w.pos().getZ() - before.z0;
			if (x < 0 || y < 0 || z < 0 || x >= before.sx || y >= before.sy || z >= before.sz) continue;
			int i = before.at(x, y, z);
			BlockState was = before.state(i), now = after.state(i);
			if (was != null && now != null && now != was) checkCompatible(was, now);
		}
	}

	/** Same rule as the picker. Chests and barrels share 27 slots even though their entity types differ. */
	static void checkCompatible(BlockState was, BlockState now) throws IOException {
		if ((was.getBlock() instanceof ChestBlock || was.getBlock() instanceof BarrelBlock)
			&& (now.getBlock() instanceof ChestBlock || now.getBlock() instanceof BarrelBlock)) return;
		String type = Volume.blockEntityType(was);
		if (type == null || !type.equals(Volume.blockEntityType(now)))
			throw new IOException("These swaps would lose items, text or patterns in the shared copy.");
	}

	/** A container the schematic leaves empty isn't checked: people keep things in it, and machines move items through it. */
	public static boolean checked(Want w) {
		return !w.items().isEmpty() || !w.locked().isEmpty();
	}

	/** How `have` (in the world's block `b`) differs from `w`; empty when it holds what it should. */
	public static List<Diff> compare(Block b, Want w, Map<Integer, ItemStack> have, Set<Integer> haveLocked) {
		List<Diff> out = new ArrayList<>();
		if (exact(b)) {
			Set<Integer> slots = new TreeSet<>(w.items().keySet());
			slots.addAll(have.keySet());
			for (int s : slots) {
				if (b instanceof AbstractFurnaceBlock && s == 2) continue; // the output fills as it runs
				ItemStack a = w.items().getOrDefault(s, ItemStack.EMPTY), h = have.getOrDefault(s, ItemStack.EMPTY);
				if (ItemStack.isSameItemSameComponents(a, h)) {
					if (a.getCount() != h.getCount()) out.add(new Diff(s, a, a.getCount() - h.getCount()));
					continue;
				}
				if (!a.isEmpty()) out.add(new Diff(s, a, a.getCount()));
				if (!h.isEmpty()) out.add(new Diff(s, h, -h.getCount()));
			}
		} else {
			List<ItemStack> kinds = new ArrayList<>();
			List<int[]> counts = new ArrayList<>();
			for (int side = 0; side < 2; side++)
				for (ItemStack s : (side == 0 ? w.items() : have).values()) {
					int k = 0;
					while (k < kinds.size() && !ItemStack.isSameItemSameComponents(kinds.get(k), s)) k++;
					if (k == kinds.size()) {
						kinds.add(s);
						counts.add(new int[1]);
					}
					counts.get(k)[0] += side == 0 ? s.getCount() : -s.getCount();
				}
			for (int k = 0; k < kinds.size(); k++) if (counts.get(k)[0] != 0) out.add(new Diff(-1, kinds.get(k), counts.get(k)[0]));
		}
		for (int s = 0; s < 9; s++) {
			if (w.locked().contains(s) != haveLocked.contains(s)) out.add(new Diff(s, ItemStack.EMPTY, w.locked().contains(s) ? 1 : -1));
		}
		return out;
	}

	/**
	 * Marks each checked container at a placed or substituted voxel of `v`, in a loaded chunk, WRONG_CONTENTS in `st` when it holds
	 * something else, and returns those voxels' differences. Server thread.
	 */
	public static Map<Integer, List<Diff>> check(Volume v, byte[] st, int[] counts, List<Want> wants, ServerLevel level) {
		Map<Integer, List<Diff>> out = new HashMap<>();
		Map<BlockPos, Want> byPos = new HashMap<>();
		for (Want w : wants) byPos.put(w.pos(), w);
		for (Want w : wants) {
			BlockEntity be = placed(v, st, level, w.pos());
			Map<Integer, ItemStack> have = held(be);
			if (have == null || !checked(w)) continue;
			Want want = w;
			BlockState s = be.getBlockState();
			// A double chest is one inventory to its players, so each half compares the pair's totals.
			if (s.getBlock() instanceof ChestBlock && s.getValue(ChestBlock.TYPE) != ChestType.SINGLE) {
				BlockPos o = w.pos().relative(ChestBlock.getConnectedDirection(s));
				Map<Integer, ItemStack> more = held(placed(v, st, level, o));
				if (more != null) {
					Want ow = byPos.get(o);
					want = new Want(w.pos(), joined(w.items(), ow == null ? Map.of() : ow.items()), w.locked());
					have = joined(have, more);
				}
			}
			List<Diff> d = compare(s.getBlock(), want, have, locked(be));
			if (d.isEmpty()) continue;
			int i = v.at(w.pos().getX() - v.x0, w.pos().getY() - v.y0, w.pos().getZ() - v.z0);
			counts[st[i]]--;
			counts[Volume.WRONG_CONTENTS]++;
			st[i] = Volume.WRONG_CONTENTS;
			out.put(i, d);
		}
		return out;
	}

	/** The block entity at `pos` when it is inside `v`, placed or substituted there, and in a loaded chunk; else null. */
	private static @Nullable BlockEntity placed(Volume v, byte[] st, ServerLevel level, BlockPos pos) {
		int x = pos.getX() - v.x0, y = pos.getY() - v.y0, z = pos.getZ() - v.z0;
		// A share's list comes from its owner's game: a position outside the build must not read a chest elsewhere.
		if (x < 0 || y < 0 || z < 0 || x >= v.sx || y >= v.sy || z >= v.sz) return null;
		int i = v.at(x, y, z);
		if (st[i] != Volume.OK && st[i] != Volume.SUBSTITUTED && st[i] != Volume.WRONG_CONTENTS) return null;
		LevelChunk c = level.getChunkSource().getChunkNow(pos.getX() >> 4, pos.getZ() >> 4);
		return c == null ? null : c.getBlockEntity(pos);
	}

	private static Map<Integer, ItemStack> joined(Map<Integer, ItemStack> a, Map<Integer, ItemStack> b) {
		Map<Integer, ItemStack> out = new TreeMap<>(a);
		b.forEach((slot, item) -> out.put(1000 + slot, item)); // totals ignore slots, so the second half only needs keys of its own
		return out;
	}

	/** [{"p": [x, y, z], "s": {"slot": item}, "l": [locked slots]}, ...], items as the game's item codec writes them. */
	public static JsonArray toJson(List<Want> wants, HolderLookup.Provider registries) {
		DynamicOps<JsonElement> ops = registries.createSerializationContext(JsonOps.INSTANCE);
		JsonArray out = new JsonArray();
		for (Want w : wants) {
			if (!checked(w)) continue;
			JsonObject o = new JsonObject(), slots = new JsonObject();
			JsonArray p = new JsonArray(), l = new JsonArray();
			p.add(w.pos().getX());
			p.add(w.pos().getY());
			p.add(w.pos().getZ());
			w.items().forEach((s, item) -> slots.add(Integer.toString(s), item(item, ops)));
			w.locked().forEach(l::add);
			o.add("p", p);
			o.add("s", slots);
			o.add("l", l);
			out.add(o);
		}
		return out;
	}

	/** The list toJson wrote, from another player's game: items this game doesn't know drop out, and the list is capped. */
	public static List<Want> fromJson(JsonArray a, HolderLookup.Provider registries, int max) {
		DynamicOps<JsonElement> ops = registries.createSerializationContext(JsonOps.INSTANCE);
		List<Want> out = new ArrayList<>();
		for (JsonElement e : a) {
			if (out.size() >= max) break;
			JsonObject o = e.getAsJsonObject();
			JsonArray p = o.getAsJsonArray("p");
			Map<Integer, ItemStack> items = new TreeMap<>();
			for (var s : o.getAsJsonObject("s").entrySet()) {
				ItemStack item = ItemStack.CODEC.parse(ops, s.getValue()).result().orElse(ItemStack.EMPTY);
				int slot;
				try {
					slot = Integer.parseInt(s.getKey());
				} catch (NumberFormatException bad) {
					continue;
				}
				if (!item.isEmpty() && slot >= 0 && slot < 256) items.put(slot, item);
			}
			Set<Integer> locked = new TreeSet<>();
			for (JsonElement l : o.getAsJsonArray("l")) if (l.getAsInt() >= 0 && l.getAsInt() < 9) locked.add(l.getAsInt());
			out.add(new Want(new BlockPos(p.get(0).getAsInt(), p.get(1).getAsInt(), p.get(2).getAsInt()), items, locked));
		}
		return out;
	}

	public static JsonElement item(ItemStack item, DynamicOps<JsonElement> ops) {
		return item.isEmpty() ? JsonNull.INSTANCE : ItemStack.CODEC.encodeStart(ops, item).result().orElse(JsonNull.INSTANCE);
	}

	/** index -> [[slot, missing, item], ...] for the page, or index -> 0 where the player may only know that it differs. */
	public static JsonObject json(Map<Integer, List<Diff>> diffs, boolean detail, HolderLookup.Provider registries) {
		DynamicOps<JsonElement> ops = registries.createSerializationContext(JsonOps.INSTANCE);
		JsonObject out = new JsonObject();
		diffs.forEach((i, list) -> {
			if (!detail) {
				out.addProperty(Integer.toString(i), 0);
				return;
			}
			JsonArray rows = new JsonArray();
			for (Diff d : list) {
				JsonArray r = new JsonArray();
				r.add(d.slot());
				r.add(d.missing());
				r.add(item(d.item(), ops));
				rows.add(r);
			}
			out.add(Integer.toString(i), rows);
		});
		return out;
	}
}
