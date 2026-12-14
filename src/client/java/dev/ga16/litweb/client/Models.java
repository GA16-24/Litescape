package dev.ga16.litweb.client;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
//? if >=1.21.4
import net.minecraft.client.renderer.item.ItemStackRenderState;
import net.minecraft.client.renderer.texture.TextureAtlasSprite;
import net.minecraft.client.model.geom.builders.UVPair;
//? if >=26.1 {
import net.minecraft.client.color.block.BlockTintSource;
import net.minecraft.client.renderer.block.FluidModel;
import net.minecraft.client.renderer.block.dispatch.BlockStateModel;
import net.minecraft.client.renderer.block.dispatch.BlockStateModelPart;
import net.minecraft.client.resources.model.geometry.BakedQuad;
//?} else {
/*import net.fabricmc.fabric.api.client.render.fluid.v1.FluidRenderHandler;
import net.fabricmc.fabric.api.client.render.fluid.v1.FluidRenderHandlerRegistry;
import net.minecraft.client.renderer.ItemBlockRenderTypes;
import net.minecraft.client.renderer.block.model.BakedQuad;
*///?}
//? if >=1.21.5 <26.1 {
/*import net.minecraft.client.renderer.block.model.BlockModelPart;
import net.minecraft.client.renderer.block.model.BlockStateModel;
*///?} elif <1.21.5 {
/*import net.minecraft.client.resources.model.BakedModel;
*///?}
//? if >=1.21.5 {
import net.minecraft.client.resources.model.BlockStateDefinitions;
//?} elif >=1.21.2 {
/*import net.minecraft.client.resources.model.BlockStateModelLoader;
*///?} else {
/*import net.minecraft.client.resources.model.ModelResourceLocation;
*///?}
//? if >=1.21.6 <26.1 {
/*import net.minecraft.client.renderer.chunk.ChunkSectionLayer;
*///?} elif <1.21.6 {
/*import net.minecraft.client.renderer.RenderType;
*///?}
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.util.RandomSource;
import net.minecraft.world.entity.EntityType;
//? if >=26.2 {
import net.minecraft.world.entity.EntityTypes;
//?}
import net.minecraft.world.item.ItemDisplayContext;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.EmptyBlockGetter;
import net.minecraft.world.level.GrassColor;
import net.minecraft.world.level.NaturalSpawner;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.EntityBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.dimension.DimensionType;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;
import net.minecraft.world.level.material.FluidState;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.shapes.VoxelShape;
import org.jspecify.annotations.Nullable;
import org.joml.Vector3fc;

/**
 * Turns palette block states into the geometry the web app meshes: the baked model quads with UVs relative to each
 * sprite, so the browser can rebuild its own texture atlas. Must run on the client thread.
 */
final class Models {
	private static final int PLAINS_WATER = 0x3F76E4;
	private final Minecraft mc = Minecraft.getInstance();
	/** Null when viewing a remembered server from the menus; tints then use their default colors. */
	private final @Nullable ClientLevel level;
	private final BlockPos tintPos;
	private final SpawnRule spawn;
	private final Map<String, Integer> textures = new HashMap<>();
	private final JsonArray tex = new JsonArray();

	Models(@Nullable ClientLevel level, BlockPos tintPos, SpawnRule spawn) {
		this.level = level;
		this.tintPos = tintPos;
		this.spawn = spawn;
	}

	/**
	 * The mob a view is spawnproofed against, the main farm mob of its dimension, and the most block light it spawns
	 * in. Zombified piglins have no light check at all; the others use the dimension's monster light rules.
	 */
	record SpawnRule(EntityType<?> type, int light) {
		//? if >=26.2 {
		static final EntityType<?> PIGLIN = EntityTypes.ZOMBIFIED_PIGLIN, ENDERMAN = EntityTypes.ENDERMAN, ZOMBIE = EntityTypes.ZOMBIE;
		//?} else
		//static final EntityType<?> PIGLIN = EntityType.ZOMBIFIED_PIGLIN, ENDERMAN = EntityType.ENDERMAN, ZOMBIE = EntityType.ZOMBIE;

		static SpawnRule of(@Nullable ClientLevel level, @Nullable String dim) {
			if ("minecraft:the_nether".equals(dim)) return new SpawnRule(PIGLIN, 15);
			EntityType<?> type = "minecraft:the_end".equals(dim) ? ENDERMAN : ZOMBIE;
			DimensionType dt = dim == null || level == null ? null : dimensionType(level, dim);
			// Spawning needs block light at most the limit, and the brightness test passes at least sometimes.
			return new SpawnRule(type, dt == null ? 0 : Math.min(dt.monsterSpawnBlockLightLimit(), maxOf(dt)));
		}

		/** Whole blocks of headroom the mob needs. */
		int cells() {
			return (int) Math.ceil(type.getHeight());
		}

		private static @Nullable DimensionType dimensionType(ClientLevel level, String dim) {
			// A dimension shares its type's id unless a datapack says otherwise; then the Overworld rule stands.
			var key = ResourceKey.create(Registries.DIMENSION_TYPE, Identifier.parse(dim));
			//? if >=1.21.2 {
			return level.registryAccess().lookupOrThrow(Registries.DIMENSION_TYPE).get(key).map(h -> h.value()).orElse(null);
			//?} else
			//return level.registryAccess().registryOrThrow(Registries.DIMENSION_TYPE).get(key);
		}

		private static int maxOf(DimensionType dt) {
			//? if >=26.1 {
			return dt.monsterSpawnLightTest().maxInclusive();
			//?} else
			//return dt.monsterSpawnLightTest().getMaxValue();
		}
	}

	/** Adds "palette", "tex" and "spawnRule" to the response. */
	void export(List<@Nullable BlockState> palette, JsonObject out) {
		JsonArray list = new JsonArray();
		for (BlockState s : palette) list.add(s == null ? JsonNull.INSTANCE : block(s));
		out.add("palette", list);
		out.add("tex", tex);
		JsonObject rule = new JsonObject();
		rule.addProperty("id", BuiltInRegistries.ENTITY_TYPE.getKey(spawn.type()).toString());
		rule.addProperty("cells", spawn.cells());
		rule.addProperty("light", spawn.light());
		out.add("spawnRule", rule);
	}

	/** The textures used so far, as indexed by the quads. */
	JsonArray tex() {
		return tex;
	}

	/** The id of the block entity a block in `state` has, or null; a modded one that needs a level counts as none. */
	static @Nullable String blockEntityType(BlockState state) {
		if (!(state.getBlock() instanceof EntityBlock eb)) return null;
		try {
			BlockEntity be = eb.newBlockEntity(BlockPos.ZERO, state);
			return be == null ? null : BuiltInRegistries.BLOCK_ENTITY_TYPE.getKey(be.getType()).toString();
		} catch (RuntimeException e) {
			return null;
		}
	}

	JsonObject block(BlockState state) {
		JsonObject o = new JsonObject();
		String n = BuiltInRegistries.BLOCK.getKey(state.getBlock()).toString();
		o.addProperty("n", n);
		var placed = state.getBlock().asItem();
		String item = BuiltInRegistries.ITEM.getKey(placed).toString();
		if (level != null) {
			int stack = placed.getDefaultMaxStackSize();
			if (stack != 64) o.addProperty("stack", stack);
		}
		if (!item.equals(n)) o.addProperty("i", item); // wall_torch is placed from a torch, redstone_wire from redstone
		StringBuilder props = new StringBuilder();
		for (Property<?> p : state.getProperties()) {
			if (!props.isEmpty()) props.append(',');
			props.append(p.getName()).append('=').append(name(state, p));
		}
		o.addProperty("p", props.toString());
		o.addProperty("air", state.isAir());
		if (state.isAir()) return o;
		// The block entity type, so the viewer knows which swaps keep a block's data (sign text, items).
		String be = blockEntityType(state);
		if (be != null) o.addProperty("be", be);
		//? if >=1.21.2 {
		o.addProperty("opaque", state.isSolidRender());
		//?} else
		//o.addProperty("opaque", state.isSolidRender(EmptyBlockGetter.INSTANCE, BlockPos.ZERO));
		o.addProperty("selfCull", state.skipRendering(state, Direction.UP));
		o.addProperty("light", state.getLightEmission());
		// Mob spawning, judged for the view's mob like the game does: can one stand on this block, and fit inside this cell?
		// Zombified piglins can't spawn on nether wart blocks; magma blocks do hold them, since fire doesn't hurt them.
		boolean wart = spawn.type() == SpawnRule.PIGLIN && state.is(Blocks.NETHER_WART_BLOCK);
		o.addProperty("spawnOn", !wart && state.isValidSpawn(EmptyBlockGetter.INSTANCE, BlockPos.ZERO, spawn.type()));
		o.addProperty("spawnIn", NaturalSpawner.isValidEmptySpawnBlock(EmptyBlockGetter.INSTANCE, BlockPos.ZERO, state, state.getFluidState(), spawn.type())
			&& state.getCollisionShape(EmptyBlockGetter.INSTANCE, BlockPos.ZERO).isEmpty());
		// Above the two cells it stands in, a tall mob (an enderman) only needs no collision and no liquid (Mob.checkSpawnObstruction).
		o.addProperty("open", state.getCollisionShape(EmptyBlockGetter.INSTANCE, BlockPos.ZERO).isEmpty() && state.getFluidState().isEmpty());
		// Whether a player can't stand inside it, for the farm test's AFK spot.
		o.addProperty("collides", !state.getCollisionShape(EmptyBlockGetter.INSTANCE, BlockPos.ZERO).isEmpty());

		JsonArray quads = new JsonArray();
		//? if >=26.1 {
		BlockStateModel model = mc.getModelManager().getBlockStateModelSet().get(state);
		TextureAtlasSprite particle = model.particleMaterial().sprite();
		//?} elif >=1.21.5 {
		/*BlockStateModel model = mc.getBlockRenderer().getBlockModel(state);
		TextureAtlasSprite particle = model.particleIcon();
		*///?} else {
		/*BakedModel model = mc.getBlockRenderer().getBlockModel(state);
		TextureAtlasSprite particle = model.getParticleIcon();
		*///?}
		modelQuads(state, model, quads);
		// Where each part's quads sit, [[first, count], ...] by part number (each part's quads together), for layers drawn over them.
		List<int[]> sections = new ArrayList<>();
		for (Special.Quad q : Special.quads(state, quads.isEmpty())) {
			if (q.part() >= 0) {
				while (sections.size() <= q.part()) sections.add(new int[] {0, 0});
				int[] at = sections.get(q.part());
				if (at[1]++ == 0) at[0] = quads.size();
			}
			quads.add(entityQuad(q));
		}
		JsonArray partsOut = new JsonArray();
		for (int[] section : sections) partsOut.add(ints(section));
		if (!partsOut.isEmpty()) o.add("parts", partsOut);
		FluidState fluid = state.getFluidState();
		if (quads.isEmpty() && fluid.isEmpty()) {
			boxFallback(state, particle, quads);
			o.addProperty("fallback", true);
		}
		o.add("q", quads);
		float[] text = Special.signText(state);
		if (text != null) {
			JsonArray a = new JsonArray();
			for (float f : text) a.add(round(f));
			o.add("sign", a);
		}

		if (!fluid.isEmpty()) {
			JsonObject f = new JsonObject();
			f.addProperty("k", BuiltInRegistries.FLUID.getKey(fluid.getType()).getPath().replace("flowing_", ""));
			//? if >=26.1 {
			FluidModel fm = mc.getModelManager().getFluidStateModelSet().get(fluid);
			f.addProperty("t", texture(fm.stillMaterial().sprite()));
			f.addProperty("c", fm.tintSource() == null ? -1 : tint(fm.tintSource(), state));
			f.addProperty("l", fm.layer().ordinal());
			//?} else {
			/*FluidRenderHandler handler = FluidRenderHandlerRegistry.INSTANCE.get(fluid.getType());
			BlockPos at = level == null ? null : tintPos;
			f.addProperty("t", texture(handler.getFluidSprites(level, at, fluid)[0]));
			int color = handler.getFluidColor(level, at, fluid);
			f.addProperty("c", color == -1 ? -1 : color & 0xFFFFFF);
			f.addProperty("l", layer(ItemBlockRenderTypes.getRenderLayer(fluid)));
			*///?}
			if (level == null && "water".equals(f.get("k").getAsString())) f.addProperty("c", PLAINS_WATER); // white without a biome
			f.addProperty("h", fluid.getOwnHeight());
			o.add("f", f);
		}
		return o;
	}

	//? if >=26.1 {
	private void modelQuads(BlockState state, BlockStateModel model, JsonArray quads) {
		List<BlockStateModelPart> parts = new ArrayList<>();
	//?} elif >=1.21.5 {
	/*private void modelQuads(BlockState state, BlockStateModel model, JsonArray quads) {
		List<BlockModelPart> parts = new ArrayList<>();
	*///?}
	//? if >=1.21.5 {
		model.collectParts(RandomSource.create(42L), parts);
		for (var part : parts) {
			for (Direction d : Direction.values()) for (BakedQuad q : part.getQuads(d)) quads.add(quad(state, q, d));
			for (BakedQuad q : part.getQuads(null)) quads.add(quad(state, q, null));
		}
	}
	//?} else {
	/*private void modelQuads(BlockState state, BakedModel model, JsonArray quads) {
		// The same seed for every face, so a model with random variants shows one of them on all sides.
		for (Direction d : Direction.values()) for (BakedQuad q : model.getQuads(state, d, RandomSource.create(42L))) quads.add(quad(state, q, d));
		for (BakedQuad q : model.getQuads(state, null, RandomSource.create(42L))) quads.add(quad(state, q, null));
	}
	*///?}

	/**
	 * The game's item frame models by entity id, with "_map" for one holding a map, in the palette's quad format but
	 * naming each quad's sprite instead of indexing "tex": the viewer draws them with the entities, not the blocks.
	 */
	static JsonObject frames() {
		Models m = new Models(null, BlockPos.ZERO, SpawnRule.of(null, null));
		JsonObject out = new JsonObject();
		for (boolean glow : new boolean[] {false, true})
			for (boolean map : new boolean[] {false, true}) {
				JsonArray quads = new JsonArray();
				//? if >=26.1 {
				BlockState fake = BlockStateDefinitions.getItemFrameFakeState(glow, map);
				m.modelQuads(fake, m.mc.getModelManager().getBlockStateModelSet().get(fake), quads);
				//?} elif >=1.21.5 {
				/*BlockState fake = BlockStateDefinitions.getItemFrameFakeState(glow, map);
				m.modelQuads(fake, m.mc.getBlockRenderer().getBlockModel(fake), quads);
				*///?} elif >=1.21.2 {
				/*var at = glow ? map ? BlockStateModelLoader.GLOW_MAP_FRAME_LOCATION : BlockStateModelLoader.GLOW_FRAME_LOCATION
					: map ? BlockStateModelLoader.MAP_FRAME_LOCATION : BlockStateModelLoader.FRAME_LOCATION;
				m.modelQuads(Blocks.AIR.defaultBlockState(), m.mc.getModelManager().getModel(at), quads);
				*///?} else {
				/*var at = ModelResourceLocation.vanilla(glow ? "glow_item_frame" : "item_frame", "map=" + map);
				m.modelQuads(Blocks.AIR.defaultBlockState(), m.mc.getModelManager().getModel(at), quads);
				*///?}
				for (JsonElement q : quads) q.getAsJsonArray().set(0, m.tex.get(q.getAsJsonArray().get(0).getAsInt()).getAsJsonObject().get("id"));
				out.add("minecraft:" + (glow ? "glow_item_frame" : "item_frame") + (map ? "_map" : ""), quads);
			}
		return out;
	}

	@SuppressWarnings({"unchecked", "rawtypes"})
	private static String name(BlockState state, Property p) {
		return p.getName(state.getValue(p));
	}

	private JsonArray entityQuad(Special.Quad q) {
		JsonArray a = header(texture(q.texture()), -1, q.tint(), 1, Direction.from3DDataValue(q.face()));
		for (float f : q.v()) a.add(round(f));
		return a;
	}

	/** Blocks drawn by special renderers that Special doesn't know yet get their outline box in the particle texture. */
	private void boxFallback(BlockState state, TextureAtlasSprite particle, JsonArray quads) {
		VoxelShape shape = state.getShape(EmptyBlockGetter.INSTANCE, BlockPos.ZERO);
		if (shape.isEmpty()) return;
		AABB b = shape.bounds();
		int t = texture(particle);
		float x0 = (float) b.minX, y0 = (float) b.minY, z0 = (float) b.minZ, x1 = (float) b.maxX, y1 = (float) b.maxY, z1 = (float) b.maxZ;
		float[][] faces = {
			{x0, y0, z1, x0, y0, z0, x1, y0, z0, x1, y0, z1}, // down
			{x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0}, // up
			{x1, y1, z0, x1, y0, z0, x0, y0, z0, x0, y1, z0}, // north
			{x0, y1, z1, x0, y0, z1, x1, y0, z1, x1, y1, z1}, // south
			{x0, y1, z0, x0, y0, z0, x0, y0, z1, x0, y1, z1}, // west
			{x1, y1, z1, x1, y0, z1, x1, y0, z0, x1, y1, z0}, // east
		};
		float[] uv = {0, 0, 0, 1, 1, 1, 1, 0};
		for (Direction d : Direction.values()) {
			JsonArray a = header(t, -1, -1, 0, d);
			float[] f = faces[d.get3DDataValue()];
			for (int v = 0; v < 4; v++) {
				for (int k = 0; k < 3; k++) a.add(round(f[v * 3 + k]));
				a.add(uv[v * 2]);
				a.add(uv[v * 2 + 1]);
			}
			quads.add(a);
		}
	}

	/** [texture, cullFace, tint, layer, shadeDir, then 4 × (x, y, z, u, v)]. */
	private JsonArray quad(BlockState state, BakedQuad q, @Nullable Direction cull) {
		//? if >=26.1 {
		BakedQuad.MaterialInfo m = q.materialInfo();
		TextureAtlasSprite s = m.sprite();
		int tint = -1;
		if (m.isTinted()) {
			BlockTintSource src = mc.getBlockColors().getTintSource(state, m.tintIndex());
			if (src != null) tint = tint(src, state);
		}
		int layer = m.layer().ordinal();
		//?} else {
		/*TextureAtlasSprite s = q.sprite();
		int tint = -1;
		if (q.isTinted()) {
			int color = mc.getBlockColors().getColor(state, level, level == null ? null : tintPos, q.tintIndex());
			if (level == null) color = menuTint(state, color);
			if (color != -1) tint = color & 0xFFFFFF;
		}
		int layer = layer(ItemBlockRenderTypes.getChunkRenderType(state));
		*///?}
		//? if >=26.3 {
		Direction shade = m.shadeDirectionOverride() != null ? m.shadeDirectionOverride() : q.direction();
		//?} elif >=26.1 {
		/*// 26.3's models replaced every "shade": false with "shade_direction_override": "up".
		Direction shade = m.shade() ? q.direction() : Direction.UP;
		*///?} else {
		/*Direction shade = q.shade() ? q.direction() : Direction.UP;
		*///?}
		JsonArray a = header(texture(s), cull == null ? -1 : cull.get3DDataValue(), tint, layer, shade);
		float du = s.getU1() - s.getU0(), dv = s.getV1() - s.getV0();
		for (int v = 0; v < 4; v++) {
			//? if >=1.21.11 {
			Vector3fc p = q.position(v);
			float x = p.x(), y = p.y(), z = p.z(), u = UVPair.unpackU(q.packedUV(v)), w = UVPair.unpackV(q.packedUV(v));
			//?} else {
			/*// Eight ints per vertex, as DefaultVertexFormat.BLOCK lays them out: x, y, z, color, u, v, light, normal.
			int[] d = q.vertices();
			float x = Float.intBitsToFloat(d[v * 8]), y = Float.intBitsToFloat(d[v * 8 + 1]), z = Float.intBitsToFloat(d[v * 8 + 2]);
			float u = Float.intBitsToFloat(d[v * 8 + 4]), w = Float.intBitsToFloat(d[v * 8 + 5]);
			*///?}
			a.add(round(x));
			a.add(round(y));
			a.add(round(z));
			a.add(round((u - s.getU0()) / du));
			a.add(round((w - s.getV0()) / dv));
		}
		return a;
	}

	private static JsonArray ints(int[] v) {
		JsonArray a = new JsonArray();
		for (int x : v) a.add(x);
		return a;
	}

	/** The game's tint outside a world, or the plains' for blocks it leaves white there because theirs comes from the biome. */
	private static int menuTint(BlockState state, int color) {
		if ((color & 0xFFFFFF) != 0xFFFFFF) return color;
		return state.is(Blocks.WATER_CAULDRON) ? PLAINS_WATER : state.is(Blocks.SUGAR_CANE) ? GrassColor.getDefaultColor() : color;
	}

	private static JsonArray header(int tex, int cull, int tint, int layer, Direction shade) {
		JsonArray a = new JsonArray();
		a.add(tex);
		a.add(cull);
		a.add(tint);
		a.add(layer);
		a.add(shade.get3DDataValue());
		return a;
	}

	//? if >=26.1 {
	private int tint(BlockTintSource src, BlockState state) {
		return (level == null ? menuTint(state, src.color(state)) : src.colorInWorld(state, level, tintPos)) & 0xFFFFFF;
	}
	//?} elif >=1.21.6 {
	/*/^* The web app's layers, 26.1's: 0 solid, 1 cutout, 2 translucent. By name, since older versions have more of them. ^/
	private static int layer(ChunkSectionLayer layer) {
		return switch (layer.name()) {
			case "SOLID" -> 0;
			case "TRANSLUCENT", "TRIPWIRE" -> 2;
			default -> 1;
		};
	}
	*///?} else {
	/*/^* The web app's layers, 26.1's: 0 solid, 1 cutout, 2 translucent. ^/
	private static int layer(RenderType layer) {
		return layer == RenderType.translucent() || layer == RenderType.tripwire() ? 2 : layer == RenderType.solid() ? 0 : 1;
	}
	*///?}

	private int texture(TextureAtlasSprite s) {
		return texture(s.contents().name().toString(), () -> new int[] {s.contents().width(), s.contents().height()});
	}

	/**
	 * An entity texture by id, sized from its PNG header since each line reaches its sprite differently. Animated strips
	 * stack square frames, so a strip taller than wide counts as its first frame.
	 */
	private int texture(Identifier id) {
		return texture(id.toString(), () -> {
			try (InputStream in = mc.getResourceManager().open(id.withPath(p -> "textures/" + p + ".png"))) {
				ByteBuffer b = ByteBuffer.wrap(in.readNBytes(24));
				int w = b.getInt(16), h = b.getInt(20);
				if (b.getInt(12) == 0x49484452 && w > 0 && w <= 4096 && h > 0) return new int[] {w, Math.min(w, h)}; // "IHDR"
			} catch (IOException | RuntimeException e) {
				// the size below; the viewer draws its missing-texture pattern if the file can't be read at all
			}
			return new int[] {64, 64};
		});
	}

	private int texture(String id, Supplier<int[]> size) {
		return textures.computeIfAbsent(id, k -> {
			int[] wh = size.get();
			JsonObject t = new JsonObject();
			t.addProperty("id", k);
			t.addProperty("w", wh[0]);
			t.addProperty("h", wh[1]);
			tex.add(t);
			return tex.size() - 1;
		});
	}

	private static float round(float f) {
		return Math.round(f * 10000f) / 10000f;
	}

	/**
	 * The sprite the item's GUI model draws, such as "minecraft:item/redstone", for /tex/; "" when it has none.
	 * shortcut: block items get their particle texture and tinted items (potions, dyed armor) lose the tint; render real GUI icons if that bothers anyone.
	 */
	static String icon(ItemStack stack) {
		Minecraft mc = Minecraft.getInstance();
		//? if >=1.21.4 {
		ItemStackRenderState state = new ItemStackRenderState();
		//?}
		//? if >=26.1 {
		mc.getItemModelResolver().updateForTopItem(state, stack, ItemDisplayContext.GUI, mc.level, null, 0);
		var material = state.pickParticleMaterial(RandomSource.create(0));
		TextureAtlasSprite sprite = material == null ? null : material.sprite();
		//?} elif >=1.21.5 {
		/*mc.getItemModelResolver().updateForTopItem(state, stack, ItemDisplayContext.GUI, mc.level, null, 0);
		TextureAtlasSprite sprite = state.pickParticleIcon(RandomSource.create(0));
		*///?} elif >=1.21.4 {
		/*mc.getItemModelResolver().updateForTopItem(state, stack, ItemDisplayContext.GUI, false, mc.level, null, 0);
		TextureAtlasSprite sprite = state.pickParticleIcon(RandomSource.create(0));
		*///?} else {
		/*TextureAtlasSprite sprite = mc.getItemRenderer().getModel(stack, mc.level, null, 0).getParticleIcon();
		*///?}
		return sprite == null ? "" : sprite.contents().name().toString();
	}
}
