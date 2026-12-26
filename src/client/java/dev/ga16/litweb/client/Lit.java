package dev.ga16.litweb.client;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.mojang.serialization.DynamicOps;
import dev.ga16.litweb.Contents;
import dev.ga16.litweb.Volume;
import fi.dy.masa.litematica.data.DataManager;
import fi.dy.masa.litematica.data.SchematicHolder;
import fi.dy.masa.litematica.schematic.LitematicaSchematic;
import fi.dy.masa.litematica.schematic.container.LitematicaBlockStateContainer;
import fi.dy.masa.litematica.schematic.placement.SchematicPlacement;
import fi.dy.masa.litematica.schematic.placement.SubRegionPlacement;
import fi.dy.masa.litematica.selection.AreaSelection;
import fi.dy.masa.litematica.selection.Box;
import fi.dy.masa.litematica.util.FileType;
import fi.dy.masa.litematica.util.PositionUtils;
//? if >=1.21.11
import fi.dy.masa.malilib.util.FileNameUtils;
import fi.dy.masa.malilib.util.data.tag.CompoundData;
import fi.dy.masa.malilib.util.data.tag.converter.DataConverterNbt;
import fi.dy.masa.malilib.util.data.tag.util.DataFileUtils;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.HolderLookup;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.core.Vec3i;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import net.minecraft.nbt.NbtOps;
import net.minecraft.nbt.StringTag;
import net.minecraft.nbt.Tag;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.world.item.DyeColor;
import net.minecraft.world.item.ItemDisplayContext;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.CampfireBlock;
import net.minecraft.world.level.block.Mirror;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.SignText;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.Vec3;
import org.jspecify.annotations.Nullable;

/** Everything that touches Litematica. Call on the client thread. */
final class Lit {
	static Schematics.@Nullable Selection selection() {
		AreaSelection sel = DataManager.getSelectionManager().getCurrentSelection();
		if (sel == null) return null;
		List<int[]> boxes = boxes(sel.getAllSubRegionBoxes());
		// Litematica's untouched simple-mode selection is one block at 0,0,0; treat it as "nothing selected".
		if (boxes.size() == 1 && Arrays.equals(boxes.get(0), new int[6])) return null;
		return new Schematics.Selection(sel.getName(), boxes);
	}

	static List<Schematics.Placement> placements() {
		List<Schematics.Placement> out = new ArrayList<>();
		for (SchematicPlacement p : DataManager.getSchematicPlacementManager().getAllSchematicsPlacements()) out.add(toPlacement(p));
		return out;
	}

	static Schematics.@Nullable Placement selectedPlacement() {
		SchematicPlacement p = DataManager.getSchematicPlacementManager().getSelectedSchematicPlacement();
		return p == null ? null : toPlacement(p);
	}

	private static Schematics.Placement toPlacement(SchematicPlacement p) {
		List<int[]> boxes = boxes(p);
		// Litematica's Break All Except updates the total without changing the modification time.
		var metadata = p.getSchematic().getMetadata();
		String version = boxes.stream().map(Arrays::toString).toList() + "" + p.getRotation() + p.getMirror() + p.getSchematic().hashCode()
			+ ":" + metadata.getTimeModified() + ":" + metadata.getTotalBlocks();
		BlockPos o = p.getOrigin();
		return new Schematics.Placement(p.getHashId().toString(), p.getName(), p.isEnabled(), author(p), boxes, version, () -> volume(p),
			new int[] {o.getX(), o.getY(), o.getZ()}, sharedIdOf(p));
	}

	private static @Nullable SchematicPlacement find(String id) {
		for (SchematicPlacement p : DataManager.getSchematicPlacementManager().getAllSchematicsPlacements()) {
			if (p.getHashId().toString().equals(id)) return p;
		}
		return null;
	}

	/** What the viewer shows besides blocks (see extras below), or null when it isn't a Litematica placement. */
	static @Nullable JsonObject extras(String id, HolderLookup.Provider registries) {
		SchematicPlacement p = find(id);
		return p == null ? null : extras(p, registries);
	}

	/** Moves the placement's origin; returns why it couldn't, or null once it's there. */
	static @Nullable String move(String id, BlockPos to) {
		SchematicPlacement p = find(id);
		if (p == null) return "Only Litematica placements can be moved here";
		if (to.equals(p.getOrigin())) return null;
		if (p.isLocked()) return "The placement is locked in Litematica. Unlock it to move it."; // setOrigin would refuse silently
		p.setOrigin(to, msg -> {});
		return null;
	}

	/** The placement with its schematic, block entities included, as compressed NBT; null when it isn't a Litematica placement. */
	static byte @Nullable [] placementBlob(String id, List<Block[]> swaps) throws IOException {
		SchematicPlacement p = find(id);
		return p == null ? null : placementBlob(p, swaps);
	}

	private static List<int[]> boxes(SchematicPlacement p) {
		return boxes(p.getSubRegionBoxes(SubRegionPlacement.RequiredEnabled.PLACEMENT_ENABLED).values());
	}

	private static List<int[]> boxes(Collection<Box> in) {
		List<int[]> out = new ArrayList<>();
		for (Box b : in) {
			BlockPos a = b.getPos1(), c = b.getPos2();
			if (a != null && c != null) out.add(new int[] {a.getX(), a.getY(), a.getZ(), c.getX(), c.getY(), c.getZ()});
		}
		return out;
	}

	/** One enabled sub-region and how its schematic-relative positions map to the world; mirrors SchematicPlacingUtils.placeBlocksWithinChunk. */
	private record Region(String name, SubRegionPlacement placement, LitematicaBlockStateContainer container, BlockPos offset, BlockPos minRel,
		Rotation rotation, Mirror mirrorMain, Mirror mirrorSub) {
		BlockPos world(SchematicPlacement sp, BlockPos.MutableBlockPos rel, int x, int y, int z) {
			return PositionUtils.getTransformedPlacementPosition(rel.set(minRel.getX() + x, minRel.getY() + y, minRel.getZ() + z), sp, placement).offset(offset);
		}

		BlockState state(BlockState state) {
			if (mirrorMain != Mirror.NONE) state = state.mirror(mirrorMain);
			if (mirrorSub != Mirror.NONE) state = state.mirror(mirrorSub);
			return rotation == Rotation.NONE ? state : state.rotate(rotation);
		}
	}

	private static List<Region> regions(SchematicPlacement sp) {
		List<Region> out = new ArrayList<>();
		LitematicaSchematic schematic = sp.getSchematic();
		for (SubRegionPlacement placement : sp.getAllSubRegionsPlacements()) {
			String name = placement.getName();
			LitematicaBlockStateContainer container = schematic.getSubRegionContainer(name);
			Vec3i regionSize = schematic.getAreaSizeAsVec3i(name);
			if (!placement.isEnabled() || container == null || regionSize == null) continue;

			BlockPos regionPos = placement.getPos();
			BlockPos posEndRel = PositionUtils.getRelativeEndPositionFromAreaSize(regionSize).offset(regionPos);
			BlockPos posMinRel = PositionUtils.getMinCorner(regionPos, posEndRel);
			BlockPos regionOffset = PositionUtils.getTransformedBlockPos(regionPos, sp.getMirror(), sp.getRotation()).offset(sp.getOrigin());
			Mirror mirrorSub = placement.getMirror();
			if (mirrorSub != Mirror.NONE && (sp.getRotation() == Rotation.CLOCKWISE_90 || sp.getRotation() == Rotation.COUNTERCLOCKWISE_90)) {
				mirrorSub = mirrorSub == Mirror.FRONT_BACK ? Mirror.LEFT_RIGHT : Mirror.FRONT_BACK;
			}
			out.add(new Region(name, placement, container, regionOffset, posMinRel.subtract(regionPos),
				sp.getRotation().getRotated(placement.getRotation()), sp.getMirror(), mirrorSub));
		}
		return out;
	}

	/** The placement's blocks in world coordinates. */
	private static Volume volume(SchematicPlacement sp) {
		Volume v = Volume.ofBoxes(boxes(sp));
		BlockPos.MutableBlockPos rel = new BlockPos.MutableBlockPos();
		for (Region r : regions(sp)) {
			Vec3i size = r.container.getSize();
			for (int y = 0; y < size.getY(); y++)
				for (int z = 0; z < size.getZ(); z++)
					for (int x = 0; x < size.getX(); x++) {
						BlockState state = r.container.get(x, y, z);
						if (state.isAir() || state.is(Blocks.STRUCTURE_VOID)) continue;
						BlockPos pos = r.world(sp, rel, x, y, z);
						int lx = pos.getX() - v.x0, ly = pos.getY() - v.y0, lz = pos.getZ() - v.z0;
						if (lx >= 0 && ly >= 0 && lz >= 0 && lx < v.sx && ly < v.sy && lz < v.sz) v.blocks[v.at(lx, ly, lz)] = v.idOf(r.state(state));
					}
		}
		return v;
	}

	/**
	 * "contents", "entities", "icons": the sprite of each item id the entities name; "signs", "layers", "placed" and "looks"
	 * (the meshes the game draws for entities and what frames, campfires and shelves hold, Recorder.json's quads by key) if any.
	 */
	private static JsonObject extras(SchematicPlacement sp, HolderLookup.Provider registries) {
		JsonObject out = new JsonObject();
		JsonObject icons = new JsonObject(), signs = new JsonObject(), layers = new JsonObject(), placed = new JsonObject();
		Recorder.Looks looks = new Recorder.Looks();
		out.add("contents", contents(sp, registries, signs, layers, placed, looks));
		out.add("entities", entities(sp, registries, icons, looks));
		out.add("icons", icons);
		if (!looks.json().isEmpty()) out.add("looks", looks.json());
		if (!signs.isEmpty()) out.add("signs", signs);
		if (!layers.isEmpty()) out.add("layers", layers);
		if (!placed.isEmpty()) out.add("placed", placed);
		return out;
	}

	/**
	 * Entities but mobs and dropped items, as {id, pos, face or yaw, art, items: [[item id, count]], held: a frame item's look,
	 * look: its own}. Looks are geometry only: entity NBT can hold names players typed and UUIDs, which views must never get.
	 */
	private static JsonArray entities(SchematicPlacement sp, HolderLookup.Provider registries, JsonObject icons, Recorder.Looks looks) {
		JsonArray out = new JsonArray();
		var ops = registries.createSerializationContext(NbtOps.INSTANCE);
		for (Region r : regions(sp)) {
			var list = sp.getSchematic().getEntityListForRegion(r.name);
			if (list == null) continue;
			for (var info : list) {
				//? if >=1.21.11 {
				CompoundTag tag = DataConverterNbt.toVanillaCompound(info.nbt());
				//?} else
				//CompoundTag tag = info.nbt;
				Identifier key = Identifier.tryParse(entityId(tag));
				String id = key == null ? "" : key.toString();
				if (id.isEmpty() || id.equals("minecraft:item") || id.equals("minecraft:experience_orb")) continue;
				if (tag.contains("Health") && !id.equals("minecraft:armor_stand")) continue; // a mob
				JsonObject e = new JsonObject();
				e.addProperty("id", id);
				// As SchematicPlacingUtils.placeEntitiesToWorldWithinChunk places them.
				//? if >=1.21.11 {
				Vec3 p = PositionUtils.getTransformedPosition(info.posVec(), sp.getMirror(), sp.getRotation());
				//?} else
				//Vec3 p = PositionUtils.getTransformedPosition(info.posVec, sp.getMirror(), sp.getRotation());
				p = PositionUtils.getTransformedPosition(p, r.placement.getMirror(), r.placement.getRotation());
				JsonArray pos = new JsonArray();
				pos.add(Math.round((p.x + r.offset.getX()) * 1000) / 1000.0);
				pos.add(Math.round((p.y + r.offset.getY()) * 1000) / 1000.0);
				pos.add(Math.round((p.z + r.offset.getZ()) * 1000) / 1000.0);
				e.add("pos", pos);
				// An item frame saves its facing in 3D order, a painting in 2D; the rest turn by yaw.
				Direction face = id.endsWith("item_frame") ? Direction.from3DDataValue(byteOf(tag, "Facing"))
					: id.equals("minecraft:painting") ? Direction.from2DDataValue(byteOf(tag, "facing")) : null;
				if (face != null) e.addProperty("face", r.rotation.rotate(r.mirrorSub.mirror(r.mirrorMain.mirror(face))).get3DDataValue());
				else e.addProperty("yaw", Math.round(yaw(floatAt(tag, "Rotation"), r)));
				int rot = byteOf(tag, "ItemRotation") & 7;
				if (id.endsWith("item_frame") && rot != 0) e.addProperty("rot", rot);
				if (face != null && id.equals("minecraft:painting")) art(e, stringOf(tag, "variant"), registries);
				BuiltInRegistries.ITEM.getOptional(key).ifPresent(item -> iconOf(icons, new ItemStack(item)));
				JsonArray items = new JsonArray();
				for (Tag t : held(tag)) {
					ItemStack stack = t instanceof CompoundTag c ? ItemStack.CODEC.parse(ops, c).result().orElse(ItemStack.EMPTY) : ItemStack.EMPTY;
					if (stack.isEmpty()) continue;
					JsonArray item = new JsonArray();
					item.add(iconOf(icons, stack));
					item.add(stack.getCount());
					if (items.isEmpty() && id.endsWith("item_frame") && !stack.is(Items.FILLED_MAP)) {
						String look = looks.item(stack, ItemDisplayContext.FIXED);
						if (look != null) e.addProperty("held", look);
					}
					items.add(item);
				}
				if (!items.isEmpty()) e.add("items", items);
				if (id.equals("minecraft:armor_stand") || id.equals("minecraft:painting") || id.equals("minecraft:end_crystal") || id.matches(".*(minecart|boat|raft)")) {
					String look = looks.entity(tag);
					if (look != null) e.addProperty("look", look);
				}
				out.add(e);
			}
		}
		return out;
	}

	/** Entity.mirror and Entity.rotate: the yaw after the placement's mirrors and rotation. */
	private static float yaw(float yaw, Region r) {
		for (Mirror m : new Mirror[] {r.mirrorMain, r.mirrorSub}) {
			if (m == Mirror.FRONT_BACK) yaw = -yaw;
			else if (m == Mirror.LEFT_RIGHT) yaw = 180 - yaw;
		}
		return (yaw + r.rotation.ordinal() * 90 + 360 * 4) % 360;
	}

	/** A painting's texture and size in blocks, as [sprite, width, height]. */
	private static void art(JsonObject e, String variant, HolderLookup.Provider registries) {
		Identifier id = Identifier.tryParse(variant);
		if (id == null) return;
		registries.lookupOrThrow(Registries.PAINTING_VARIANT).get(ResourceKey.create(Registries.PAINTING_VARIANT, id)).ifPresent(h -> {
			JsonArray art = new JsonArray();
			art.add(h.value().assetId().withPrefix("painting/").toString());
			art.add(h.value().width());
			art.add(h.value().height());
			e.add("art", art);
		});
	}

	private static String entityId(CompoundTag tag) {
		String id = stringOf(tag, "id");
		//? if <1.21.2 {
		/*// One boat entity with a Type until 1.21.2 (none is oak); named like later versions, after its item.
		if (id.equals("minecraft:boat") || id.equals("minecraft:chest_boat")) {
			String wood = stringOf(tag, "Type").isEmpty() ? "oak" : stringOf(tag, "Type");
			return "minecraft:" + wood + (id.endsWith("chest_boat") ? "_chest" : "") + (wood.equals("bamboo") ? "_raft" : "_boat");
		}
		*///?}
		return id;
	}

	/** What an item frame holds and an armor stand wears and holds; 1.21.5 moved the armor stand's into "equipment". Only the real slots. */
	private static List<Tag> held(CompoundTag tag) {
		List<Tag> out = new ArrayList<>();
		out.add(compound(tag, "Item"));
		CompoundTag equipment = compound(tag, "equipment");
		for (String k : List.of("head", "chest", "legs", "feet", "mainhand", "offhand", "body", "saddle")) out.add(compound(equipment, k));
		addFirst(out, compounds(tag, "ArmorItems"), 4);
		addFirst(out, compounds(tag, "HandItems"), 2);
		return out;
	}

	private static void addFirst(List<Tag> out, Iterable<Tag> list, int n) {
		for (Tag t : list) {
			if (n-- == 0) return;
			out.add(t);
		}
	}

	/** The stack's item id, after noting its icon. */
	private static String iconOf(JsonObject icons, ItemStack stack) {
		String id = BuiltInRegistries.ITEM.getKey(stack.getItem()).toString();
		if (!icons.has(id)) icons.addProperty(id, Models.icon(stack));
		return id;
	}

	/**
	 * Container contents by world position "x,y,z": [[slot, count, item name, icon sprite], ...] in slot order. What a
	 * campfire or shelf shows goes in "placed": [[slot, look, 1 if the shelf's items sit at its bottom], ...].
	 */
	private static JsonObject contents(SchematicPlacement sp, HolderLookup.Provider registries, JsonObject signs, JsonObject layers, JsonObject placed, Recorder.Looks looks) {
		JsonObject out = new JsonObject();
		var ops = registries.createSerializationContext(NbtOps.INSTANCE);
		BlockPos.MutableBlockPos rel = new BlockPos.MutableBlockPos();
		for (Region r : regions(sp)) {
			var entities = sp.getSchematic().getBlockEntityMapForRegion(r.name);
			if (entities == null) continue;
			for (var e : entities.entrySet()) {
				JsonArray items = new JsonArray();
				//? if >=1.21.11 {
				CompoundTag entity = DataConverterNbt.toVanillaCompound(e.getValue());
				//?} else
				//CompoundTag entity = e.getValue();
				BlockPos k = e.getKey();
				Vec3i size = r.container.getSize();
				// A shared schematic can name a block entity outside its region, and the container doesn't check.
				boolean inside = k.getX() >= 0 && k.getY() >= 0 && k.getZ() >= 0 && k.getX() < size.getX() && k.getY() < size.getY() && k.getZ() < size.getZ();
				ItemDisplayContext shown = inside ? shown(r.container.get(k.getX(), k.getY(), k.getZ())) : null;
				JsonArray show = new JsonArray();
				for (Tag t : compounds(entity, "Items")) {
					if (!(t instanceof CompoundTag tag)) continue;
					ItemStack stack = ItemStack.CODEC.parse(ops, tag).result().orElse(ItemStack.EMPTY);
					if (stack.isEmpty()) continue;
					JsonArray item = new JsonArray();
					item.add(byteOf(tag, "Slot"));
					item.add(stack.getCount());
					item.add(Names.own(stack));
					item.add(Models.icon(stack));
					// The name can be one a player typed; an exported web page names the item by its id instead.
					item.add(BuiltInRegistries.ITEM.getKey(stack.getItem()).toString());
					items.add(item);
					String look = shown == null ? null : looks.item(stack, shown);
					if (look == null) continue;
					JsonArray slot = new JsonArray();
					slot.add(byteOf(tag, "Slot"));
					slot.add(look);
					if (byteOf(entity, "align_items_to_bottom") != 0) slot.add(1);
					show.add(slot);
				}
				JsonArray sign = sign(entity, ops), layer = layers(entity);
				// An empty row still protects data the item list cannot show, including a lectern's Book and unknown stacks.
				boolean occupied = Contents.occupied(entity);
				if (!occupied && sign == null && layer == null) continue;
				BlockPos pos = r.world(sp, rel, e.getKey().getX(), e.getKey().getY(), e.getKey().getZ());
				String at = pos.getX() + "," + pos.getY() + "," + pos.getZ();
				if (occupied) out.add(at, items);
				if (sign != null) signs.add(at, sign);
				if (layer != null) layers.add(at, layer);
				if (!show.isEmpty()) placed.add(at, show);
			}
		}
		return out;
	}

	static List<Contents.Want> wants(String id, HolderLookup.Provider registries) {
		return wants(id, registries, List.of());
	}

	/** What the placement's containers should hold, where they stand in the world, with `swaps` applied. Client thread. */
	static List<Contents.Want> wants(String id, HolderLookup.Provider registries, List<Block[]> swaps) {
		SchematicPlacement sp = find(id);
		List<Contents.Want> out = new ArrayList<>();
		if (sp == null) return out;
		BlockPos.MutableBlockPos rel = new BlockPos.MutableBlockPos();
		for (Region r : regions(sp)) {
			var entities = sp.getSchematic().getBlockEntityMapForRegion(r.name);
			if (entities == null) continue;
			Vec3i size = r.container.getSize();
			for (var e : entities.entrySet()) {
				BlockPos k = e.getKey();
				if (k.getX() < 0 || k.getY() < 0 || k.getZ() < 0 || k.getX() >= size.getX() || k.getY() >= size.getY() || k.getZ() >= size.getZ()) continue;
				//? if >=1.21.11 {
				CompoundTag tag = DataConverterNbt.toVanillaCompound(e.getValue());
				//?} else
				//CompoundTag tag = e.getValue().copy();
				BlockState was = r.container.get(k.getX(), k.getY(), k.getZ()), now = Volume.swap(was, swaps);
				if (now != was) {
					String type = Volume.blockEntityType(now); // as the swapped schematic has it
					if (type == null) continue;
					tag.putString("id", type);
				}
				BlockPos pos = r.world(sp, rel, k.getX(), k.getY(), k.getZ()).immutable();
				BlockEntity be = BlockEntity.loadStatic(pos, r.state(now), tag, registries);
				var items = Contents.held(be);
				if (items != null) out.add(new Contents.Want(pos, items, Contents.locked(be)));
			}
		}
		return out;
	}

	/** The display context CampfireRenderer or ShelfRenderer draws the block's items in, or null for other blocks. */
	private static @Nullable ItemDisplayContext shown(BlockState state) {
		if (state.getBlock() instanceof CampfireBlock) return ItemDisplayContext.FIXED;
		//? if >=1.21.9 {
		if (state.getBlock() instanceof net.minecraft.world.level.block.ShelfBlock) return ItemDisplayContext.ON_SHELF;
		//?}
		return null;
	}

	/**
	 * What a block entity draws over parts of its block's model (Special's parts): a banner's patterns over its cloth,
	 * a pot's sherds on its sides, as [[part, texture id, tint or -1], ...] in the game's order; null for others.
	 */
	private static @Nullable JsonArray layers(CompoundTag entity) {
		JsonArray out = new JsonArray();
		for (Tag t : compounds(entity, "patterns")) {
			if (!(t instanceof CompoundTag c) || out.size() == 16) continue; // 16 patterns at most, like the game
			Identifier id = Identifier.tryParse(stringOf(c, "pattern"));
			if (id == null) continue;
			int tint = DyeColor.byName(stringOf(c, "color"), DyeColor.WHITE).getTextureDiffuseColor() & 0xFFFFFF;
			out.add(layer(0, id.withPrefix("entity/banner/"), tint)); // vanilla patterns' textures are named after them
		}
		// A list of item ids before 26.3, then a map of side to item; either way back, left, right, front.
		String[] order = {"back", "left", "right", "front"};
		for (int side = 0; side < 4; side++) {
			Tag t = entity.get("sherds") instanceof ListTag list ? (side < list.size() ? list.get(side) : null)
				: entity.get("sherds") instanceof CompoundTag map ? map.get(order[side]) : null;
			String item = t instanceof CompoundTag c ? stringOf(c, "id") : t == null ? "" : text(t);
			Identifier id = Identifier.tryParse(item.replace("_pottery_sherd", "_pottery_pattern"));
			if (id != null && id.getPath().endsWith("_pottery_pattern")) out.add(layer(side, id.withPrefix("entity/decorated_pot/"), -1));
		}
		return out.isEmpty() ? null : out;
	}

	private static String text(Tag t) {
		//? if >=1.21.5 {
		return t.asString().orElse("");
		//?} else
		//return t.getAsString();
	}

	private static JsonArray layer(int part, Identifier texture, int tint) {
		JsonArray a = new JsonArray();
		a.add(part);
		a.add(texture.toString());
		a.add(tint);
		return a;
	}

	/** A sign's text as [front, back] (see side()), or null when both sides are blank. */
	private static @Nullable JsonArray sign(CompoundTag entity, DynamicOps<Tag> ops) {
		JsonArray out = new JsonArray();
		out.add(side(entity, "front_text", ops));
		out.add(side(entity, "back_text", ops));
		return out.get(0).isJsonNull() && out.get(1).isJsonNull() ? null : out;
	}

	/**
	 * One side as [text color, outline color or -1, 4 lines], colored as SignRenderer draws it. A line is [[text, color or
	 * -1, style bits: bold 1, italic 2, underlined 4, struck 8, obfuscated 16], ...]; obfuscated letters go as "?"s.
	 */
	private static JsonElement side(CompoundTag entity, String key, DynamicOps<Tag> ops) {
		if (!(entity.get(key) instanceof CompoundTag tag)) return JsonNull.INSTANCE;
		// shortcut: Litematica's NBT converter keeps only the lines of the first line's NBT type (plain or styled), moved up;
		// padding back to 4 keeps the side readable. Drop it once malilib keeps mixed lists.
		for (String list : List.of("messages", "filtered_messages"))
			if (tag.get(list) instanceof ListTag lines && lines.size() < 4) {
				ListTag padded = lines.copy();
				// addTag, not add: before 1.21.5 a list of one tag type refuses a string, and the codec then skips the side.
				for (int k = lines.size(); k < 4; k++) if (!padded.addTag(k, StringTag.valueOf(""))) break;
				tag = tag.copy();
				tag.put(list, padded);
			}
		//? if >=26.3 {
		SignText text = SignText.CODEC.parse(ops, tag).result().orElse(null);
		//?} else
		//SignText text = SignText.DIRECT_CODEC.parse(ops, tag).result().orElse(null);
		if (text == null) return JsonNull.INSTANCE;
		int color = text.getColor().getTextColor();
		boolean glow = text.hasGlowingText();
		int dark = glow && text.getColor() == DyeColor.BLACK ? 0xF0EBCC
			: (int) (((color >> 16) & 255) * 0.4) << 16 | (int) (((color >> 8) & 255) * 0.4) << 8 | (int) ((color & 255) * 0.4);
		JsonArray out = new JsonArray();
		out.add(glow ? color & 0xFFFFFF : dark);
		out.add(glow ? dark : -1);
		boolean blank = true, filtered = Minecraft.getInstance().isTextFilteringEnabled(); // the text the game shows this player
		for (int i = 0; i < 4; i++) {
			//? if >=26.3 {
			Component message = text.getMessages(filtered).get(i);
			//?} else
			//Component message = text.getMessages(filtered)[i];
			JsonArray line = new JsonArray();
			StringBuilder run = new StringBuilder();
			Style[] at = {null};
			// Letter by letter as the game draws them, which also applies old "§" codes inside the text.
			message.getVisualOrderText().accept((index, style, cp) -> {
				if (at[0] != null && !style.equals(at[0])) segment(line, run, at[0]);
				at[0] = style;
				run.appendCodePoint(style.isObfuscated() && cp != ' ' ? '?' : cp);
				return true;
			});
			if (at[0] != null) segment(line, run, at[0]);
			blank &= message.getString().isBlank();
			out.add(line);
		}
		return blank ? JsonNull.INSTANCE : out;
	}

	/** Adds the run of letters as [text, color or -1, style bits] and empties it. */
	private static void segment(JsonArray line, StringBuilder run, Style style) {
		JsonArray seg = new JsonArray();
		seg.add(run.toString());
		seg.add(style.getColor() == null ? -1 : style.getColor().getValue());
		seg.add((style.isBold() ? 1 : 0) | (style.isItalic() ? 2 : 0) | (style.isUnderlined() ? 4 : 0) | (style.isStrikethrough() ? 8 : 0) | (style.isObfuscated() ? 16 : 0));
		line.add(seg);
		run.setLength(0);
	}

	/** Shared schematics loaded into Litematica live here as <shared id>.litematic, so they survive a restart like any other. */
	private static Path sharedDir() {
		//? if >=1.21.5 {
		return DataManager.getSchematicsBaseDirectory().resolve("litescape");
		//?} else
		//return DataManager.getSchematicsBaseDirectory().toPath().resolve("litescape");
	}

	private static byte[] placementBlob(SchematicPlacement sp, List<Block[]> swaps) throws IOException {
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		//? if >=1.21.11 {
		CompoundData data = sp.toData(true);
		if (!swaps.isEmpty()) data.put("Schematics", swapped(sp, Path.of("swapped" + LitematicaSchematic.FILE_EXTENSION), swaps).writeToData());
		NbtIo.writeCompressed(DataConverterNbt.toVanillaCompound(data), out);
		//?} else {
		/*CompoundTag data = sp.toNbt(true);
		if (!swaps.isEmpty()) data.put("Schematics", swapped(sp, Path.of("swapped" + LitematicaSchematic.FILE_EXTENSION), swaps).writeToNBT());
		NbtIo.writeCompressed(data, out);
		*///?}
		return out.toByteArray();
	}

	/**
	 * Another player's upload, so nothing in it is trusted: the NBT is size-bounded, and region sizes are checked
	 * before Litematica allocates a block array for each.
	 */
	//? if >=1.21.11 {
	private static CompoundData readBlob(byte[] blob) throws IOException {
	//?} else
	//private static CompoundTag readBlob(byte[] blob) throws IOException {
		CompoundTag tag = NbtIo.readCompressed(new ByteArrayInputStream(blob), NbtAccounter.create(256L << 20));
		CompoundTag regions = compound(compound(tag, "Schematics"), "Regions");
		long total = 0;
		for (String name : keys(regions)) {
			CompoundTag size = compound(compound(regions, name), "Size");
			long blocks = Volume.blocks(intOf(size, "x"), intOf(size, "y"), intOf(size, "z"));
			if (blocks > Volume.MAX_VOLUME - total) throw new IOException("Couldn't read the shared placement");
			total += blocks;
		}
		//? if >=1.21.11 {
		return DataConverterNbt.fromVanillaCompound(tag);
		//?} else
		//return tag;
	}

	/** A placement that isn't added to Litematica, for reading what's in it. */
	private static SchematicPlacement readPlacement(byte[] blob) throws IOException {
		//? if >=1.21.11 {
		SchematicPlacement p = SchematicPlacement.createFromData(readBlob(blob));
		//?} else
		//SchematicPlacement p = SchematicPlacement.createFromNbt(readBlob(blob));
		if (p == null) throw new IOException("Couldn't read the shared placement");
		return p;
	}

	/** Saves the shared schematic to the schematics folder and adds its placement, replacing an earlier load of it. */
	static void loadShared(String sharedId, byte[] blob) throws IOException {
		if (!isId(sharedId)) throw new IOException("That schematic is no longer shared");
		var data = readBlob(blob);
		Path dir = sharedDir();
		Files.createDirectories(dir);
		Path file = dir.resolve(sharedId + LitematicaSchematic.FILE_EXTENSION);
		unloadShared(sharedId);
		//? if >=1.21.11 {
		if (!DataFileUtils.writeCompoundDataToCompressedNbtFile(file, data.getCompound("Schematics"))) throw new IOException("Couldn't save the schematic");
		LitematicaSchematic schematic = LitematicaSchematic.createFromFile(dir, file.getFileName().toString());
		SchematicPlacement p = schematic == null ? null : SchematicPlacement.createFromData(schematic, data);
		//?} elif >=1.21.5 {
		/*NbtIo.writeCompressed(compound(data, "Schematics"), file);
		LitematicaSchematic schematic = LitematicaSchematic.createFromFile(dir, file.getFileName().toString());
		SchematicPlacement p = schematic == null ? null : SchematicPlacement.createFromNbt(schematic, data);
		*///?} else {
		/*NbtIo.writeCompressed(compound(data, "Schematics"), file);
		LitematicaSchematic schematic = LitematicaSchematic.createFromFile(dir.toFile(), file.getFileName().toString());
		SchematicPlacement p = schematic == null ? null : SchematicPlacement.createFromNbt(schematic, data);
		*///?}
		if (p == null) throw new IOException("Couldn't read the shared placement");
		SchematicHolder.getInstance().addSchematic(schematic, false);
		DataManager.getSchematicPlacementManager().addSchematicPlacement(p, false);
	}

	/**
	 * Writes the placement's schematic with `swaps` applied (as {@link Volume#swap}) to a new file in Litematica's
	 * schematics folder, named `name` or "name 2" and so on; returns the file's name. Block entities follow their blocks.
	 */
	static String saveSwapped(String id, String name, List<Block[]> swaps) throws IOException {
		SchematicPlacement p = find(id);
		if (p == null) throw new IOException("Only Litematica placements can be saved here");
		//? if >=1.21.5 {
		Path dir = DataManager.getSchematicsBaseDirectory();
		//?} else
		//Path dir = DataManager.getSchematicsBaseDirectory().toPath();
		String base = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").strip();
		//? if >=1.21.11
		base = FileNameUtils.generateSafeFileName(FileNameUtils.generateSimpleUnicodeSafeFileName(base)); // as writeToFile renames it
		if (base.isEmpty() || base.startsWith(".")) base = "_" + base;
		String file = base;
		for (int i = 2; Files.exists(dir.resolve(file + LitematicaSchematic.FILE_EXTENSION)); i++) file = base + " " + i;
		Path to = dir.resolve(file + LitematicaSchematic.FILE_EXTENSION);
		LitematicaSchematic s = swapped(p, to, swaps);
		s.getMetadata().setName(file);
		//? if >=1.21.5 {
		boolean ok = s.writeToFile(dir, file, false);
		//?} else
		//boolean ok = s.writeToFile(dir.toFile(), file, false);
		if (!ok || !Files.isRegularFile(to)) throw new IOException("Couldn't save the schematic"); // writeToFile can say true after failing
		return to.getFileName().toString();
	}

	/** A copy of the placement's schematic, as if at `file`, with `swaps` applied; block entities follow their blocks. */
	private static LitematicaSchematic swapped(SchematicPlacement p, Path file, List<Block[]> swaps) {
		// A copy: the placement's data shares its block array and block entities with the live schematic.
		//? if >=1.21.11 {
		LitematicaSchematic s = new LitematicaSchematic(file, p.toData(true).getCompound("Schematics").copy(), FileType.LITEMATICA_SCHEMATIC);
		//?} else
		//LitematicaSchematic s = new LitematicaSchematic(file, compound(p.toNbt(true), "Schematics").copy(), FileType.LITEMATICA_SCHEMATIC);
		Map<BlockState, BlockState> swapped = new IdentityHashMap<>();
		for (String region : s.getAreaSizes().keySet()) {
			LitematicaBlockStateContainer blocks = s.getSubRegionContainer(region);
			var entities = s.getBlockEntityMapForRegion(region);
			if (blocks == null) continue;
			Vec3i size = blocks.getSize();
			// Block entities first, while the blocks they belong to are still there to look at.
			if (entities != null) for (var it = entities.entrySet().iterator(); it.hasNext();) {
				var e = it.next();
				BlockPos at = e.getKey();
				if (at.getX() < 0 || at.getY() < 0 || at.getZ() < 0 || at.getX() >= size.getX() || at.getY() >= size.getY() || at.getZ() >= size.getZ()) continue;
				BlockState was = blocks.get(at.getX(), at.getY(), at.getZ());
				BlockState now = swapped.computeIfAbsent(was, b -> Volume.swap(b, swaps));
				if (now == was) continue;
				String type = Volume.blockEntityType(now);
				if (type == null) it.remove();
				else e.getValue().putString("id", type);
			}
			for (int y = 0; y < size.getY(); y++)
				for (int z = 0; z < size.getZ(); z++)
					for (int x = 0; x < size.getX(); x++) {
						BlockState was = blocks.get(x, y, z);
						BlockState now = swapped.computeIfAbsent(was, b -> Volume.swap(b, swaps));
						if (now != was) blocks.set(x, y, z, now);
					}
		}
		return s;
	}

	/** Shared ids are UUIDs; anything else would be a path outside the shared folder. */
	private static boolean isId(String id) {
		try {
			return UUID.fromString(id).toString().equals(id);
		} catch (IllegalArgumentException e) {
			return false;
		}
	}

	/** The extras of a shared placement downloaded from the server. */
	static JsonObject sharedExtras(byte[] blob, HolderLookup.Provider registries) throws IOException {
		return extras(readPlacement(blob), registries);
	}

	static void unloadShared(String sharedId) {
		// A copy, since removing changes the list, and Litematica before 0.26 hands out its live one.
		for (SchematicPlacement p : List.copyOf(DataManager.getSchematicPlacementManager().getAllSchematicsPlacements())) {
			if (!sharedId.equals(sharedIdOf(p))) continue;
			DataManager.getSchematicPlacementManager().removeSchematicPlacement(p);
			SchematicHolder.getInstance().removeSchematic(p.getSchematic());
		}
	}

	/** The shared schematic this placement was loaded from, or null for the player's own placements. */
	private static @Nullable String sharedIdOf(SchematicPlacement p) {
		//? if >=1.21.5 {
		Path f = p.getSchematicFile();
		//?} else
		//Path f = p.getSchematicFile() == null ? null : p.getSchematicFile().toPath();
		if (f == null || !sharedDir().toAbsolutePath().normalize().equals(f.toAbsolutePath().normalize().getParent())) return null;
		String name = f.getFileName().toString();
		return name.endsWith(LitematicaSchematic.FILE_EXTENSION) ? name.substring(0, name.length() - LitematicaSchematic.FILE_EXTENSION.length()) : null;
	}

	// NBT reads, named the same on every version: 1.21.5 renamed these and added defaults.
	private static CompoundTag compound(CompoundTag tag, String key) {
		//? if >=1.21.5 {
		return tag.getCompoundOrEmpty(key);
		//?} else
		//return tag.getCompound(key);
	}

	private static Iterable<Tag> compounds(CompoundTag tag, String key) {
		//? if >=1.21.5 {
		return tag.getListOrEmpty(key);
		//?} else
		//return tag.getList(key, Tag.TAG_COMPOUND);
	}

	private static Iterable<String> keys(CompoundTag tag) {
		//? if >=1.21.5 {
		return tag.keySet();
		//?} else
		//return tag.getAllKeys();
	}

	private static int intOf(CompoundTag tag, String key) {
		//? if >=1.21.5 {
		return tag.getIntOr(key, 0);
		//?} else
		//return tag.getInt(key);
	}

	private static String stringOf(CompoundTag tag, String key) {
		//? if >=1.21.5 {
		return tag.getStringOr(key, "");
		//?} else
		//return tag.getString(key);
	}

	/** The first float of a list, such as an entity's yaw in Rotation. */
	private static float floatAt(CompoundTag tag, String key) {
		//? if >=1.21.5 {
		return tag.getListOrEmpty(key).getFloatOr(0, 0f);
		//?} else
		//return tag.getList(key, Tag.TAG_FLOAT).getFloat(0);
	}

	private static byte byteOf(CompoundTag tag, String key) {
		//? if >=1.21.5 {
		return tag.getByteOr(key, (byte) 0);
		//?} else
		//return tag.getByte(key);
	}

	private Lit() {}

	/** The author saved in the schematic file, or "" when it has none. */
	private static String author(SchematicPlacement p) {
		String a = p.getSchematic().getMetadata().getAuthor();
		return a == null || a.isBlank() || a.equals("?") ? "" : a.strip();
	}
}
