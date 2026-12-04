package dev.ga16.litweb.client;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import dev.ga16.litweb.client.mixin.SpriteContentsAccessor;
import dev.ga16.litweb.client.mixin.TextureAtlasAccessor;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.AbstractTexture;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.client.renderer.texture.TextureAtlas;
import net.minecraft.client.renderer.texture.TextureAtlasSprite;
import net.minecraft.core.Direction;
import net.minecraft.core.component.DataComponents;
import net.minecraft.client.renderer.entity.EntityRenderer;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.boss.enderdragon.EndCrystal;
import net.minecraft.nbt.IntArrayTag;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.ItemDisplayContext;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import org.jspecify.annotations.Nullable;
//? if >=1.21.2 {
import net.minecraft.client.renderer.entity.state.EntityRenderState;
import net.minecraft.world.entity.EntitySpawnReason;
//?}
//? if >=1.21.11
import net.minecraft.world.entity.EntityProcessor;
//? if >=26.2
import net.minecraft.world.entity.EntitySpawnRequest;
//? if >=1.21.9 {
import net.minecraft.client.gui.Font;
import net.minecraft.client.model.Model;
import net.minecraft.client.renderer.OrderedSubmitNodeCollector;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.block.MovingBlockRenderState;
import net.minecraft.client.renderer.feature.ModelFeatureRenderer;
import net.minecraft.client.renderer.item.ItemStackRenderState;
import net.minecraft.network.chat.Component;
import net.minecraft.util.FormattedCharSequence;
import net.minecraft.world.phys.Vec3;
import org.joml.Quaternionf;
//?}
//? if >=1.21.11 {
import net.minecraft.client.renderer.rendertype.RenderType;
//?} else
//import net.minecraft.client.renderer.RenderType;
//? if <26.2 {
/*import net.minecraft.client.renderer.MultiBufferSource;
*///?}
//? if >=1.21.9 <26.1 {
/*import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.renderer.block.ModelBlockRenderer;
import net.minecraft.client.renderer.block.model.BakedQuad;
import net.minecraft.client.renderer.block.model.BlockStateModel;
import net.minecraft.client.renderer.entity.ItemRenderer;
import net.minecraft.client.renderer.state.CameraRenderState;
import net.minecraft.world.level.block.state.BlockState;
*///?} elif >=26.1 {
import com.mojang.blaze3d.vertex.QuadInstance;
import net.minecraft.client.renderer.block.dispatch.BlockStateModelPart;
import net.minecraft.client.renderer.state.level.CameraRenderState;
import net.minecraft.client.resources.model.geometry.BakedQuad;
//?}
//? if =26.1 {
/*import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.renderer.block.dispatch.BlockStateModel;
*///?}
//? if >=26.2 {
import net.minecraft.client.renderer.gizmos.DrawableGizmoPrimitives;
import net.minecraft.client.renderer.state.level.QuadParticleRenderState;
import net.minecraft.world.phys.shapes.VoxelShape;
//?}
//? if >=26.3 {
import com.mojang.blaze3d.platform.NativeImage;
import java.util.function.BiFunction;
import java.util.function.IntUnaryOperator;
import net.minecraft.client.resources.palette.PalettedTextureManager;
import net.minecraft.client.renderer.texture.UvMapping;
import net.minecraft.client.resources.model.geometry.ItemQuads;
//?}

/**
 * Hands the game's own renderers a sink that keeps what they draw, as quads naming the texture file each samples and
 * how it is drawn. Must run on the client thread.
 */
final class Recorder {
	/** Four vertices of x, y, z, u, v with UVs within the texture, its normal, vertex colour and its render type's look. */
	record Quad(Identifier texture, float[] v, float[] normal, int color, Look look) {}

	/** The light passed in. A quad with block light was made bright by its renderer or model, as an emissive face is. */
	private static final int LIGHT = 0;
	/** Saved data an entity's look doesn't show, or that names a player or what they typed, which looks never carry. */
	private static final List<String> UNDRAWN = List.of("UUID", "CustomName", "CustomNameVisible", "Passengers", "leash", "Leash", "Fire", "HasVisualFire",
		"Glowing", "Motion", "Rotation", "beam_target", "BeamTarget", "Pos", "Items");
	/** Where entities are built: far above any world, so a minecart finds no rail under it and a painting no lamp. */
	private static final double AWAY = 30000;

	private Recorder() {}

	/**
	 * An item stack as the game draws it in `context`, around the origin as its display transform leaves it. A player
	 * head's owner is dropped, so it wears the default skin and nothing is fetched.
	 */
	static List<Quad> item(ItemStack stack, ItemDisplayContext context, @Nullable Level level) {
		ItemStack s = stack.copyWithCount(1);
		s.remove(DataComponents.PROFILE);
		Sink sink = new Sink();
		PoseStack pose = new PoseStack();
		Minecraft mc = Minecraft.getInstance();
		try {
			//? if >=1.21.9 {
			ItemStackRenderState state = new ItemStackRenderState();
			mc.getItemModelResolver().updateForTopItem(state, s, context, level, null, 0);
			state.submit(pose, new Collector(sink), LIGHT, OverlayTexture.NO_OVERLAY, 0);
			//?} else
			//mc.getItemRenderer().renderStatic(s, context, LIGHT, OverlayTexture.NO_OVERLAY, pose, sink, level, 0);
		} catch (RuntimeException e) {
			return List.of(); // a modded renderer that fails here leaves the flat icon rather than failing the view
		}
		return sink.quads();
	}

	/**
	 * The entity its saved data builds, as its renderer draws it at rest at the origin, facing south, without name, riders,
	 * leash or player-head owners, so copies placed or turned apart share a look. Empty if the game can't build it.
	 */
	static List<Quad> entity(CompoundTag saved, Level level) {
		try {
			return recorded(saved, level);
		} catch (RuntimeException e) {
			return List.of(); // a modded entity that fails here keeps its hand-drawn shape rather than failing the view
		}
	}

	private static List<Quad> recorded(CompoundTag saved, Level level) {
		CompoundTag t = saved.copy();
		for (String k : UNDRAWN) t.remove(k);
		if (t.contains("facing")) t.putByte("facing", (byte) Direction.SOUTH.get2DDataValue());
		if (t.contains("block_pos")) t.put("block_pos", new IntArrayTag(new int[3])); // a painting's block, next to Pos
		for (String k : List.of("TileX", "TileY", "TileZ")) if (t.contains(k)) t.putInt(k, 0);
		//? if >=26.2 {
		Entity e = EntityType.loadEntityRecursive(t, level, new EntitySpawnRequest(EntitySpawnReason.LOAD, false), EntityProcessor.NOP);
		//?} elif >=1.21.11 {
		/*Entity e = EntityType.loadEntityRecursive(t, level, EntitySpawnReason.LOAD, EntityProcessor.NOP);
		*///?} elif >=1.21.2 {
		/*Entity e = EntityType.loadEntityRecursive(t, level, EntitySpawnReason.LOAD, x -> x);
		*///?} else {
		/*Entity e = EntityType.loadEntityRecursive(t, level, x -> x);
		*///?}
		if (e == null) return List.of();
		if (e instanceof EndCrystal crystal) crystal.time = 0; // otherwise a random bob and spin
		e.setId(-1); // never added to the level; renderers seed item looks with it, and 0 means unassigned
		e.setPos(0, AWAY, 0);
		if (e instanceof LivingEntity living)
			for (EquipmentSlot slot : EquipmentSlot.values()) {
				ItemStack worn = living.getItemBySlot(slot);
				if (!worn.has(DataComponents.PROFILE)) continue;
				worn = worn.copy();
				worn.remove(DataComponents.PROFILE);
				living.setItemSlot(slot, worn);
			}
		Sink sink = new Sink();
		draw(Minecraft.getInstance().getEntityRenderDispatcher().getRenderer(e), e, new PoseStack(), sink);
		return sink.quads();
	}

	@SuppressWarnings("unchecked")
	//? if >=1.21.2 {
	private static <E extends Entity, S extends EntityRenderState> void draw(EntityRenderer<? super E, ?> r, E e, PoseStack pose, Sink sink) {
		EntityRenderer<E, S> renderer = (EntityRenderer<E, S>) r;
		S state = renderer.createRenderState(e, 0F);
		//? if >=1.21.9 {
		state.lightCoords = LIGHT;
		state.outlineColor = 0;
		state.shadowPieces.clear();
		renderer.submit(state, pose, new Collector(sink), new CameraRenderState());
		//?} else
		//renderer.render(state, pose, sink, LIGHT);
	}
	//?} else {
	/*private static <E extends Entity> void draw(EntityRenderer<? super E> r, E e, PoseStack pose, Sink sink) {
		((EntityRenderer<E>) r).render(e, 0F, 0F, pose, sink, LIGHT);
	}
	*///?}

	/**
	 * A sprite a look used that no resource pack has a file for, such as an armor trim's, which the game colors in
	 * memory: its image as a PNG, or null. On the client thread.
	 */
	static byte @Nullable [] png(Identifier sprite) {
		//? if >=26.3 {
		if (Paletted.IDS.containsKey(sprite)) return Paletted.png(sprite);
		//?}
		Identifier at = Atlases.OF.get(sprite);
		if (at == null || !(Minecraft.getInstance().getTextureManager().getTexture(at) instanceof TextureAtlas atlas)) return null;
		TextureAtlasSprite s = ((TextureAtlasAccessor) atlas).litweb$sprites().get(sprite);
		if (s == null) return null;
		try {
			Path tmp = Files.createTempFile("litweb", ".png");
			try {
				((SpriteContentsAccessor) s.contents()).litweb$image().writeToFile(tmp);
				return Files.readAllBytes(tmp);
			} finally {
				Files.delete(tmp);
			}
		} catch (IOException e) {
			return null;
		}
	}

	/**
	 * Quads as the viewer's looks take them: [texture id, flags, tint or -1, layer, shade face, then 4 × (x, y, z, u, v)].
	 * Flags: 1 drawn at full brightness, 2 drawn from both sides. Layers are Models': 0 solid, 1 cutout, 2 translucent.
	 */
	static JsonArray json(List<Quad> quads) {
		JsonArray out = new JsonArray();
		for (Quad q : quads) {
			JsonArray a = new JsonArray();
			a.add(q.texture().toString());
			a.add((q.look().emissive() ? 1 : 0) | (q.look().cull() ? 0 : 2));
			a.add((q.color() & 0xFFFFFF) == 0xFFFFFF ? -1 : q.color() & 0xFFFFFF);
			a.add(q.look().layer());
			a.add(face(q));
			for (float f : q.v()) a.add(Math.round(f * 10000f) / 10000f);
			out.add(a);
		}
		return out;
	}

	/**
	 * A view's looks: each distinct mesh once under a key made from its quads, so identical meshes share one entry. Items
	 * are recorded once per item, components and display context.
	 */
	static final class Looks {
		private record Seen(ItemStack stack, ItemDisplayContext context, @Nullable String key) {}

		private final JsonObject out = new JsonObject();
		private final Map<Integer, List<Seen>> items = new HashMap<>();

		/** The key of the item's look in `context`, or null if it draws nothing the viewer can load. */
		@Nullable String item(ItemStack stack, ItemDisplayContext context) {
			List<Seen> bucket = items.computeIfAbsent(ItemStack.hashItemAndComponents(stack) * 31 + context.ordinal(), k -> new ArrayList<>());
			for (Seen seen : bucket) if (seen.context() == context && ItemStack.isSameItemSameComponents(seen.stack(), stack)) return seen.key();
			String key = add(Recorder.json(Recorder.item(stack, context, Minecraft.getInstance().level)));
			bucket.add(new Seen(stack.copy(), context, key));
			return key;
		}

		private final Map<String, Optional<String>> entities = new HashMap<>();

		/** The key of the entity's look, or null without a world to build it in or if it draws nothing. */
		@Nullable String entity(CompoundTag saved) {
			Level level = Minecraft.getInstance().level;
			if (level == null) return null;
			CompoundTag same = saved.copy();
			for (String k : UNDRAWN) same.remove(k);
			for (String k : List.of("TileX", "TileY", "TileZ", "block_pos", "facing")) same.remove(k);
			return entities.computeIfAbsent(same.toString(), k -> Optional.ofNullable(add(Recorder.json(Recorder.entity(saved, level))))).orElse(null);
		}

		private @Nullable String add(JsonArray quads) {
			if (quads.isEmpty()) return null;
			String key;
			try {
				key = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(quads.toString().getBytes(StandardCharsets.UTF_8)), 0, 8);
			} catch (NoSuchAlgorithmException e) {
				throw new IllegalStateException(e);
			}
			out.add(key, quads);
			return key;
		}

		JsonObject json() {
			return out;
		}
	}

	/** The face index (Direction order) closest to the quad's normal, which the viewer shades it by. */
	private static int face(Quad q) {
		float[] n = q.normal();
		float nx = n[0], ny = n[1], nz = n[2];
		if (nx * nx + ny * ny + nz * nz < 1e-6F) {
			float[] v = q.v();
			float ax = v[5] - v[0], ay = v[6] - v[1], az = v[7] - v[2], bx = v[10] - v[0], by = v[11] - v[1], bz = v[12] - v[2];
			nx = ay * bz - az * by;
			ny = az * bx - ax * bz;
			nz = ax * by - ay * bx;
		}
		float x = Math.abs(nx), y = Math.abs(ny), z = Math.abs(nz);
		if (y >= x && y >= z) return ny < 0 ? 0 : 1;
		if (z >= x) return nz < 0 ? 2 : 3;
		return nx < 0 ? 4 : 5;
	}

	/** Keeps each vertex the renderers emit with the render type it was asked for; draws nothing. */
	private static final class Sink /*? if <26.2 {*//*implements MultiBufferSource*//*?}*/ {
		private final List<Capture> captures = new ArrayList<>();

		//? if <26.2
		//@Override
		public VertexConsumer getBuffer(RenderType type) {
			return getBuffer(type, null);
		}

		/** A buffer whose UVs are within `texture` rather than within the render type's. */
		VertexConsumer getBuffer(RenderType type, @Nullable Identifier texture) {
			if (!captures.isEmpty() && captures.getLast().type == type && Objects.equals(captures.getLast().texture, texture)) return captures.getLast();
			Capture c = new Capture(type, texture);
			captures.add(c);
			return c;
		}

		List<Quad> quads() {
			List<Quad> out = new ArrayList<>();
			for (Capture c : captures) c.quads(out);
			return out;
		}
	}

	/** x, y, z, u, v, nx, ny, nz per vertex in v, and its colour and light in c. */
	private static final class Capture implements VertexConsumer {
		private static final int N = 8;
		private final RenderType type;
		private final @Nullable Identifier texture;
		private float[] v = new float[N * 64];
		private int[] c = new int[2 * 64];
		private int n;

		Capture(RenderType type, @Nullable Identifier texture) {
			this.type = type;
			this.texture = texture;
		}

		void quads(List<Quad> out) {
			Look look = Look.of(type);
			if (look == null) return;
			AbstractTexture t = Minecraft.getInstance().getTextureManager().getTexture(look.texture());
			for (int q = 0; q + 4 * N <= n; q += 4 * N) {
				float[] xyzuv = new float[20];
				for (int k = 0; k < 4; k++) System.arraycopy(v, q + k * N, xyzuv, k * 5, 5);
				Identifier texture;
				if (this.texture != null) texture = this.texture;
				else if (t instanceof TextureAtlas atlas) {
					TextureAtlasSprite s = Atlases.sprite(atlas, (xyzuv[3] + xyzuv[8] + xyzuv[13] + xyzuv[18]) / 4, (xyzuv[4] + xyzuv[9] + xyzuv[14] + xyzuv[19]) / 4);
					if (s == null) continue;
					// Within the whole image the texture file holds, so an animated strip shows its first frame.
					var image = ((SpriteContentsAccessor) s.contents()).litweb$image();
					float du = (s.getU1() - s.getU0()) * image.getWidth() / s.contents().width(), dv = (s.getV1() - s.getV0()) * image.getHeight() / s.contents().height();
					for (int k = 0; k < 4; k++) {
						xyzuv[k * 5 + 3] = (xyzuv[k * 5 + 3] - s.getU0()) / du;
						xyzuv[k * 5 + 4] = (xyzuv[k * 5 + 4] - s.getV0()) / dv;
					}
					texture = s.contents().name();
					Atlases.OF.put(texture, atlas.location());
				} else {
					String path = look.texture().getPath();
					if (!path.startsWith("textures/") || !path.endsWith(".png")) continue; // a dynamic texture, such as a map's
					texture = look.texture().withPath(path.substring("textures/".length(), path.length() - ".png".length()));
				}
				int at = q / N * 2;
				boolean bright = (c[at + 1] & 0xFFFF) != 0;
				int color = c[at];
				out.add(new Quad(texture, xyzuv, new float[] {v[q + 5], v[q + 6], v[q + 7]}, color,
					bright && !look.emissive() ? new Look(look.texture(), look.layer(), true, look.cull()) : look));
			}
		}

		@Override
		public VertexConsumer addVertex(float x, float y, float z) {
			if (n + N > v.length) {
				v = Arrays.copyOf(v, v.length * 2);
				c = Arrays.copyOf(c, c.length * 2);
			}
			v[n] = x;
			v[n + 1] = y;
			v[n + 2] = z;
			c[n / N * 2] = -1;
			n += N;
			return this;
		}

		@Override
		public VertexConsumer setUv(float u, float w) {
			v[n - N + 3] = u;
			v[n - N + 4] = w;
			return this;
		}

		@Override
		public VertexConsumer setColor(int r, int g, int b, int a) {
			c[(n / N - 1) * 2] = a << 24 | r << 16 | g << 8 | b;
			return this;
		}

		@Override
		public VertexConsumer setColor(int argb) {
			c[(n / N - 1) * 2] = argb;
			return this;
		}

		@Override
		public VertexConsumer setUv1(int u, int w) {
			return this;
		}

		@Override
		public VertexConsumer setUv2(int u, int w) {
			c[(n / N - 1) * 2 + 1] = u | w << 16;
			return this;
		}

		//? if >=26.3 {
		@Override
		public VertexConsumer setUv3(float u, float w) {
			return this;
		}
		//?}

		@Override
		public VertexConsumer setNormal(float x, float y, float z) {
			v[n - N + 5] = x;
			v[n - N + 6] = y;
			v[n - N + 7] = z;
			return this;
		}

		//? if >=1.21.11 {
		@Override
		public VertexConsumer setLineWidth(float width) {
			return this;
		}
		//?}
	}

	/** What a render type draws with: its texture, layer, and whether it glows or culls back faces. Null for overlays. */
	record Look(Identifier texture, int layer, boolean emissive, boolean cull) {
		private static final Map<RenderType, @Nullable Look> CACHE = new HashMap<>();

		static @Nullable Look of(RenderType type) {
			if (!CACHE.containsKey(type)) CACHE.put(type, read(type));
			return CACHE.get(type);
		}

		private static @Nullable Look read(RenderType type) {
			if (!((Object) type instanceof RenderTypeInfo info)) return null; // a modded type the mixins don't reach
			String name = info.litweb$name();
			Identifier texture = info.litweb$texture();
			if (texture == null || name.contains("glint") || name.contains("outline") || name.contains("shadow") || name.contains("crumbling")) return null;
			boolean emissive = !info.litweb$lightmap() || name.contains("emissive");
			return new Look(texture, info.litweb$blend() ? 2 : name.contains("solid") ? 0 : 1, emissive, info.litweb$cull());
		}
	}

	/** Finds the sprite of an atlas a UV falls in, as renderers that draw from an atlas give no other way back to it. */
	private static final class Atlases {
		private static final int GRID = 64;

		/** Each atlas's sprites by cell, with the sprite map they came from, which a resource reload replaces. */
		private record Index(Map<Identifier, TextureAtlasSprite> from, Map<Integer, List<TextureAtlasSprite>> cells) {}

		private static final Map<Identifier, Index> INDEX = new HashMap<>();
		/** The atlas of each sprite a look used, so png() can find the ones made in memory. */
		static final Map<Identifier, Identifier> OF = new HashMap<>();

		static @Nullable TextureAtlasSprite sprite(TextureAtlas atlas, float u, float v) {
			Map<Identifier, TextureAtlasSprite> sprites = ((TextureAtlasAccessor) atlas).litweb$sprites();
			Index index = INDEX.get(atlas.location());
			if (index == null || index.from() != sprites) {
				Map<Integer, List<TextureAtlasSprite>> cells = new HashMap<>();
				for (TextureAtlasSprite s : sprites.values())
					for (int x = cell(s.getU0()); x <= cell(s.getU1()); x++)
						for (int y = cell(s.getV0()); y <= cell(s.getV1()); y++) cells.computeIfAbsent(y * GRID + x, k -> new ArrayList<>()).add(s);
				INDEX.put(atlas.location(), index = new Index(sprites, cells));
			}
			for (TextureAtlasSprite s : index.cells().getOrDefault(cell(v) * GRID + cell(u), List.of()))
				if (u >= s.getU0() && u <= s.getU1() && v >= s.getV0() && v <= s.getV1()) return s;
			return null;
		}

		private static int cell(float f) {
			return Math.clamp((int) (f * GRID), 0, GRID - 1);
		}
	}

	//? if >=26.3 {
	/**
	 * 26.3 colors armor trims from a base texture and a palette into textures it builds on the GPU. A look names such
	 * a texture "litescape:paletted/<n>", and png() colors it again the same way. The game's names, read reflectively.
	 */
	private static final class Paletted {
		static final Map<Identifier, Identifier[]> IDS = new HashMap<>();

		static @Nullable Identifier of(PalettedTextureManager.Handle handle) {
			try {
				for (var e : ((Map<?, ?>) field("handles").get(manager())).entrySet()) {
					if (e.getValue() != handle) continue;
					Identifier base = (Identifier) call(e.getKey(), "baseTexture"), palette = (Identifier) call(e.getKey(), "paletteId");
					Identifier id = Identifier.fromNamespaceAndPath("litescape", "paletted/" + Integer.toHexString(Objects.hash(base, palette)));
					IDS.put(id, new Identifier[] {base, palette});
					return id;
				}
			} catch (ReflectiveOperationException | ClassCastException e) {
				// another layout than 26.3's: the trim is left out
			}
			return null;
		}

		@SuppressWarnings("unchecked")
		static byte @Nullable [] png(Identifier id) {
			Identifier[] at = IDS.get(id);
			try {
				var bases = (com.google.common.cache.LoadingCache<Identifier, Optional<?>>) field("baseTextureCache").get(manager());
				Object base = bases.getUnchecked(at[0]).orElse(null);
				if (base == null) return null;
				Object meta = call(base, "paletteMetadata");
				IntUnaryOperator mapping = meta == null ? x -> x
					: (IntUnaryOperator) ((BiFunction<Identifier, Identifier, ?>) field("paletteMappings").get(manager())).apply((Identifier) call(meta, "basePalette"), at[1]);
				try (NativeImage image = ((NativeImage) call(base, "image")).mappedCopy(mapping)) {
					Path tmp = Files.createTempFile("litweb", ".png");
					try {
						image.writeToFile(tmp);
						return Files.readAllBytes(tmp);
					} finally {
						Files.delete(tmp);
					}
				}
			} catch (ReflectiveOperationException | ClassCastException | IOException e) {
				return null;
			}
		}

		private static PalettedTextureManager manager() {
			return Minecraft.getInstance().getPalettedTextureManager();
		}

		private static java.lang.reflect.Field field(String name) throws NoSuchFieldException {
			java.lang.reflect.Field f = PalettedTextureManager.class.getDeclaredField(name);
			f.setAccessible(true);
			return f;
		}

		private static @Nullable Object call(Object o, String method) throws ReflectiveOperationException {
			java.lang.reflect.Method m = o.getClass().getDeclaredMethod(method);
			m.setAccessible(true);
			return m.invoke(o);
		}
	}
	//?}

	//? if >=1.21.9 {
	/**
	 * Draws what renderers submit into the sink as the game's feature renderers would. Text, shadows, outlines and
	 * particles are dropped. The interface changes on every line, so the lines differ here and only here.
	 */
	private record Collector(Sink sink) implements SubmitNodeCollector {
		@Override
		public OrderedSubmitNodeCollector order(int order) {
			return this;
		}

		//? if >=26.3 {
		@Override
		public <S> void submitModel(Model<? super S> model, S state, PoseStack pose, RenderType type, int light, int overlay, int tint, @Nullable UvMapping uv, int outline) {
			Identifier paletted = uv instanceof PalettedTextureManager.Handle h ? Paletted.of(h) : null;
			VertexConsumer buffer = paletted != null ? sink.getBuffer(type, paletted) : sink.getBuffer(type);
			model.setupAnim(state);
			model.renderToBuffer(pose, uv == null || paletted != null ? buffer : uv.wrap(buffer), light, overlay, tint);
		}

		@Override
		public <S> void submitCrumblingOverlay(Model<? super S> model, S state, PoseStack pose, RenderType type, int light, int overlay, int tint, ModelFeatureRenderer.CrumblingOverlay crumbling) {}

		@Override
		public void submitTextBackground(PoseStack pose, float x0, float y0, float x1, float y1, int color, Font.DisplayMode mode, int light) {}
		//?} else {
		/*@Override
		public <S> void submitModel(Model<? super S> model, S state, PoseStack pose, RenderType type, int light, int overlay, int tint, @Nullable TextureAtlasSprite sprite, int outline, ModelFeatureRenderer.@Nullable CrumblingOverlay crumbling) {
			VertexConsumer buffer = sink.getBuffer(type);
			model.setupAnim(state);
			model.renderToBuffer(pose, sprite == null ? buffer : sprite.wrap(buffer), light, overlay, tint);
		}
		*///?}

		//? if <26.2 {
		/*@Override
		public void submitModelPart(ModelPart part, PoseStack pose, RenderType type, int light, int overlay, @Nullable TextureAtlasSprite sprite, boolean sheeted, boolean foil, int tint, ModelFeatureRenderer.@Nullable CrumblingOverlay crumbling, int outline) {
			VertexConsumer buffer = sink.getBuffer(type);
			part.render(pose, sprite == null ? buffer : sprite.wrap(buffer), light, overlay, tint);
		}
		*///?}

		//? if <26.1 {
		/*@Override
		public void submitItem(PoseStack pose, ItemDisplayContext context, int light, int overlay, int outline, int[] tints, List<BakedQuad> quads, RenderType type, ItemStackRenderState.FoilType foil) {
			ItemRenderer.renderItem(context, pose, sink, light, overlay, tints, quads, type, ItemStackRenderState.FoilType.NONE);
		}

		@Override
		public void submitBlock(PoseStack pose, BlockState state, int light, int overlay, int outline) {
			Minecraft.getInstance().getBlockRenderer().renderSingleBlock(state, pose, sink, light, overlay);
		}

		@Override
		public void submitBlockModel(PoseStack pose, RenderType type, BlockStateModel model, float r, float g, float b, int light, int overlay, int outline) {
			ModelBlockRenderer.renderModel(pose.last(), sink.getBuffer(type), model, r, g, b, light, overlay);
		}

		@Override
		public void submitMovingBlock(PoseStack pose, MovingBlockRenderState state) {}

		@Override
		public void submitParticleGroup(SubmitNodeCollector.ParticleGroupRenderer particles) {}

		@Override
		public void submitNameTag(PoseStack pose, @Nullable Vec3 at, int offset, Component name, boolean seeThrough, int light, double distance, CameraRenderState camera) {}
		*///?} else {
		@Override
		public void submitItem(PoseStack pose, ItemDisplayContext context, int light, int overlay, int outline, int[] tints, /*? if >=26.3 {*/ItemQuads/*?} else {*//*List<BakedQuad>*//*?}*/ quads, ItemStackRenderState.FoilType foil) {
			//? if >=26.3 {
			List<BakedQuad> list = quads.all();
			//?} else
			//List<BakedQuad> list = quads;
			for (BakedQuad q : list) put(sink.getBuffer(q.materialInfo().itemRenderType()), pose, q, tints, light, overlay);
		}

		@Override
		public void submitBlockModel(PoseStack pose, RenderType type, List<BlockStateModelPart> parts, int[] tints, int light, int overlay, int outline) {
			VertexConsumer buffer = sink.getBuffer(type);
			for (BlockStateModelPart part : parts) {
				for (Direction d : Direction.values()) for (BakedQuad q : part.getQuads(d)) put(buffer, pose, q, tints, light, overlay);
				for (BakedQuad q : part.getQuads(null)) put(buffer, pose, q, tints, light, overlay);
			}
		}

		private static void put(VertexConsumer buffer, PoseStack pose, BakedQuad q, int[] tints, int light, int overlay) {
			BakedQuad.MaterialInfo m = q.materialInfo();
			QuadInstance instance = new QuadInstance();
			instance.setLightCoords(light);
			instance.setOverlayCoords(overlay);
			instance.setColor(m.isTinted() && m.tintIndex() < tints.length ? tints[m.tintIndex()] : -1);
			buffer.putBakedQuad(pose.last(), q, instance);
		}
		//?}

		//? if =26.1 {
		/*@Override
		public void submitMovingBlock(PoseStack pose, MovingBlockRenderState state) {}

		@Override
		public void submitBreakingBlockModel(PoseStack pose, BlockStateModel model, long seed, int progress) {}

		@Override
		public void submitParticleGroup(SubmitNodeCollector.ParticleGroupRenderer particles) {}

		@Override
		public void submitNameTag(PoseStack pose, @Nullable Vec3 at, int offset, Component name, boolean seeThrough, int light, double distance, CameraRenderState camera) {}
		*///?} elif >=26.2 {
		@Override
		public void submitMovingBlock(PoseStack pose, MovingBlockRenderState state, int outline) {}

		//? if >=26.3 {
		@Override
		public void submitBreakingBlockModel(PoseStack pose, List<BlockStateModelPart> parts, int progress, boolean translucent) {}
		//?} else {
		/*@Override
		public void submitBreakingBlockModel(PoseStack pose, List<BlockStateModelPart> parts, int progress) {}
		*///?}

		@Override
		public void submitShapeOutline(PoseStack pose, VoxelShape shape, RenderType type, int color, float width, boolean afterTerrain) {}

		@Override
		public void submitQuadParticleGroup(QuadParticleRenderState particles) {}

		@Override
		public void submitGizmoPrimitives(DrawableGizmoPrimitives.Group group, CameraRenderState camera, boolean onTop) {}

		@Override
		public void submitNameTag(PoseStack pose, @Nullable Vec3 at, int offset, Component name, boolean seeThrough, int light, CameraRenderState camera) {}
		//?}

		//? if <1.21.11 {
		/*@Override
		public void submitHitbox(PoseStack pose, EntityRenderState state, net.minecraft.client.renderer.entity.state.HitboxesRenderState hitboxes) {}
		*///?}

		@Override
		public void submitCustomGeometry(PoseStack pose, RenderType type, SubmitNodeCollector.CustomGeometryRenderer renderer) {
			renderer.render(pose.last(), sink.getBuffer(type));
		}

		@Override
		public void submitShadow(PoseStack pose, float radius, List<EntityRenderState.ShadowPiece> pieces) {}

		@Override
		public void submitText(PoseStack pose, float x, float y, FormattedCharSequence text, boolean shadow, Font.DisplayMode mode, int light, int color, int background, int outline) {}

		@Override
		public void submitFlame(PoseStack pose, EntityRenderState state, Quaternionf rotation) {}

		@Override
		public void submitLeash(PoseStack pose, EntityRenderState.LeashState leash) {}
	}
	//?}
}
