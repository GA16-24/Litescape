package dev.ga16.litweb;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import dev.ga16.litweb.mixin.ConcretePowderBlockAccessor;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.InflaterInputStream;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.tags.BlockTags;
import net.minecraft.tags.ItemTags;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.crafting.Ingredient;
import net.minecraft.world.item.crafting.Recipe;
import net.minecraft.world.item.crafting.RecipeHolder;
import net.minecraft.world.item.crafting.RecipeType;
//? if >=1.21.2
import net.minecraft.world.item.crafting.display.SlotDisplayContext;
//? if <26.1
//import net.minecraft.world.item.DyeItem;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.ConcretePowderBlock;
import net.minecraft.world.level.block.WeatheringCopper;
import org.jspecify.annotations.Nullable;

/** The crafting and stonecutter recipes behind a build's items, for the viewer's raw materials (raw.js). */
final class Recipes {
	private record Made(int count, List<List<Item>> from) {}

	/** Built once per recipe manager; /reload makes a new one. Only the server thread touches these. */
	private static @Nullable Object builtFor;
	private static Map<Item, List<Made>> recipes = Map.of();
	private static Map<Item, Integer> uses = Map.of();

	private Recipes() {}

	/** itemIds: deflated, one per line. Answers { items: { id: { r: [[count, [alternatives], ...]], u: uses } } }. */
	static byte[] table(MinecraftServer server, ServerLevel level, byte[] itemIds) throws IOException {
		if (builtFor != server.getRecipeManager()) build(server, level);
		String ids;
		try (InputStream in = new InflaterInputStream(new ByteArrayInputStream(itemIds))) {
			ids = new String(in.readNBytes(1 << 20), StandardCharsets.UTF_8);
		}
		JsonObject items = new JsonObject();
		ArrayDeque<Item> todo = new ArrayDeque<>();
		for (String id : ids.split("\n")) {
			Identifier key = Identifier.tryParse(id);
			if (key != null) BuiltInRegistries.ITEM.getOptional(key).filter(i -> i != Items.AIR).ifPresent(todo::add);
		}
		Set<Item> seen = new HashSet<>();
		while (!todo.isEmpty()) {
			Item item = todo.poll();
			if (!seen.add(item)) continue;
			JsonObject e = new JsonObject();
			JsonArray rs = new JsonArray();
			for (Made m : raw(item) ? List.<Made>of() : recipes.getOrDefault(item, List.of())) {
				JsonArray a = new JsonArray();
				a.add(m.count());
				for (List<Item> alts : m.from()) {
					JsonArray o = new JsonArray();
					for (Item i : alts) o.add(id(i));
					a.add(o);
					todo.addAll(alts);
				}
				rs.add(a);
			}
			if (!rs.isEmpty()) e.add("r", rs);
			e.addProperty("u", uses.getOrDefault(item, 0));
			if (item.getDefaultMaxStackSize() != 64) e.addProperty("stack", item.getDefaultMaxStackSize());
			items.add(id(item), e);
		}
		JsonObject out = new JsonObject();
		out.add("items", items);
		return out.toString().getBytes(StandardCharsets.UTF_8);
	}

	private static void build(MinecraftServer server, ServerLevel level) {
		Map<Item, List<Made>> made = new HashMap<>();
		Map<Item, Integer> used = new HashMap<>();
		List<RecipeHolder<?>> all = new ArrayList<>(server.getRecipeManager().getRecipes());
		all.sort(Comparator.comparing(h -> h.id().toString()));
		//? if >=1.21.2
		var context = SlotDisplayContext.fromLevel(level);
		for (RecipeHolder<?> h : all) {
			Recipe<?> r = h.value();
			if (r.getType() != RecipeType.CRAFTING && r.getType() != RecipeType.STONECUTTING) continue;
			ItemStack result;
			List<List<Item>> from = new ArrayList<>();
			//? if >=1.21.2 {
			if (r.placementInfo().isImpossibleToPlace() || r.display().isEmpty()) continue;
			result = r.display().getFirst().result().resolveForFirstStack(context);
			for (Ingredient i : r.placementInfo().ingredients()) from.add(i.display().resolveForStacks(context).stream().map(ItemStack::getItem).distinct().toList());
			//?} else {
			/*if (r.isSpecial()) continue;
			result = r.getResultItem(server.registryAccess());
			for (Ingredient i : r.getIngredients())
				if (!i.isEmpty()) from.add(java.util.Arrays.stream(i.getItems()).map(ItemStack::getItem).distinct().toList());
			*///?}
			if (result.isEmpty() || from.isEmpty() || from.stream().anyMatch(List::isEmpty)) continue;
			made.computeIfAbsent(result.getItem(), k -> new ArrayList<>()).add(new Made(result.getCount(), from));
			for (Item i : from.stream().flatMap(List::stream).collect(java.util.stream.Collectors.toSet())) used.merge(i, 1, Integer::sum);
		}
		// Blocks the world changes: powder turns into concrete in water, and copper oxidises.
		for (Block b : BuiltInRegistries.BLOCK) {
			Block from = b, to = b;
			if (b instanceof ConcretePowderBlock p) to = ((ConcretePowderBlockAccessor) p).litweb$concrete();
			else from = WeatheringCopper.getFirst(b);
			if (from != to && from.asItem() != Items.AIR && to.asItem() != Items.AIR)
				made.computeIfAbsent(to.asItem(), k -> new ArrayList<>()).add(new Made(1, List.of(List.of(from.asItem()))));
		}
		recipes = made;
		uses = used;
		builtFor = server.getRecipeManager();
	}

	/** Raw whatever its recipes: dyes, wool and leather (flowers and animals), cobblestone, and stone world generation lays down. */
	private static boolean raw(Item item) {
		ItemStack s = new ItemStack(item);
		if (s.is(ItemTags.STONE_CRAFTING_MATERIALS)) return true; // since 26.1 a stonecutter turns stone into cobblestone
		if (item == Items.LEATHER) return true; // a cow drop; its only recipe takes rabbit hide
		if (item instanceof BlockItem b && (b.getBlock().defaultBlockState().is(BlockTags.BASE_STONE_OVERWORLD) || b.getBlock().defaultBlockState().is(BlockTags.BASE_STONE_NETHER))) return true;
		//? if >=26.1 {
		return s.is(ItemTags.WOOL) || s.is(ItemTags.DYES);
		//?} else
		//return s.is(ItemTags.WOOL) || item instanceof DyeItem;
	}

	private static String id(Item item) {
		return BuiltInRegistries.ITEM.getKey(item).toString();
	}
}
