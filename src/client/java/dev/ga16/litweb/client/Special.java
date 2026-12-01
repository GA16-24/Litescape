package dev.ga16.litweb.client;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.mojang.math.Axis;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.geom.ModelLayerLocation;
import net.minecraft.client.model.geom.ModelLayers;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.DyeColor;
import net.minecraft.world.level.block.AbstractBannerBlock;
import net.minecraft.world.level.block.AbstractChestBlock;
import net.minecraft.world.level.block.AbstractSkullBlock;
import net.minecraft.world.level.block.BannerBlock;
import net.minecraft.world.level.block.BedBlock;
import net.minecraft.world.level.block.BellBlock;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.CeilingHangingSignBlock;
import net.minecraft.world.level.block.ChestBlock;
import net.minecraft.world.level.block.ConduitBlock;
import net.minecraft.world.level.block.DecoratedPotBlock;
import net.minecraft.world.level.block.ShulkerBoxBlock;
import net.minecraft.world.level.block.SignBlock;
import net.minecraft.world.level.block.SkullBlock;
import net.minecraft.world.level.block.StandingSignBlock;
import net.minecraft.world.level.block.WallBannerBlock;
import net.minecraft.world.level.block.WallHangingSignBlock;
import net.minecraft.world.level.block.WallSkullBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.BedPart;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.level.block.state.properties.ChestType;
import org.joml.Matrix4f;
import org.joml.Vector3f;
import org.jspecify.annotations.Nullable;

/**
 * Blocks the game draws with a block-entity renderer instead of a block model: the model layer that renderer draws,
 * placed in the block, as quads with UVs across the whole entity texture. Must run on the client thread.
 */
final class Special {
	/**
	 * Four vertices of x, y, z, u, v, the face index (Direction order) its shading follows, its tint or -1, and the part
	 * it belongs to or -1, which block-entity layers (Lit's "layers") draw over: a banner's cloth, a pot's sides.
	 */
	record Quad(Identifier texture, float[] v, int face, int tint, int part) {}

	private Special() {}

	/** Empty for blocks Special doesn't know, including modded ones, which may share a vanilla class but not its renderer. */
	static List<Quad> quads(BlockState state, boolean bare) {
		List<Quad> out = new ArrayList<>();
		if (!BuiltInRegistries.BLOCK.getKey(state.getBlock()).getNamespace().equals("minecraft")) return out;
		Block b = state.getBlock();
		try {
			// A bell's block model is its frame; the bell itself always comes from its model layer.
			if (b instanceof BellBlock) model(ModelLayers.BELL, "entity/bell/bell_body", new PoseStack(), out);
			else if (!bare) return out;
			else if (b instanceof AbstractChestBlock<?>) chest(state, out);
			else if (b instanceof BedBlock bed) bed(state, bed, out);
			else if (b instanceof SignBlock sign) sign(state, sign, out);
			else if (b instanceof AbstractBannerBlock banner) banner(state, banner, out);
			else if (b instanceof ShulkerBoxBlock box) shulker(state, box, out);
			else if (b instanceof AbstractSkullBlock) head(state, out);
			else if (b instanceof ConduitBlock) {
				PoseStack pose = new PoseStack(); // the closed shell an inactive conduit shows
				pose.translate(0.5F, 0.5F, 0.5F);
				model(ModelLayers.CONDUIT_SHELL, "entity/conduit/base", pose, out);
			} else if (b instanceof DecoratedPotBlock) pot(state, out);
		} catch (RuntimeException e) {
			out.clear(); // a missing model layer keeps the box rather than failing the whole table
		}
		return out;
	}

	private static void chest(BlockState state, List<Quad> out) {
		ChestType type = state.hasProperty(ChestBlock.TYPE) ? state.getValue(ChestBlock.TYPE) : ChestType.SINGLE;
		ModelLayerLocation layer = type == ChestType.LEFT ? ModelLayers.DOUBLE_CHEST_LEFT : type == ChestType.RIGHT ? ModelLayers.DOUBLE_CHEST_RIGHT : ModelLayers.CHEST;
		String half = type == ChestType.LEFT ? "_left" : type == ChestType.RIGHT ? "_right" : "";
		PoseStack pose = new PoseStack();
		turn(pose, state.getValue(BlockStateProperties.HORIZONTAL_FACING).toYRot());
		draw(Minecraft.getInstance().getEntityModels().bakeLayer(layer), Identifier.withDefaultNamespace("entity/chest/" + chestTexture(state) + half), pose, out);
	}

	private static void bed(BlockState state, BedBlock bed, List<Quad> out) {
		float yRot = state.getValue(BedBlock.FACING).toYRot();
		PoseStack pose = new PoseStack();
		pose.mulPose(new Matrix4f().translation(0F, 0.5625F, 0F).rotate(Axis.XP.rotationDegrees(90F))
			.rotateAround(Axis.ZP.rotationDegrees(180F + yRot), 0.5F, 0.5F, 0.5F));
		String part = state.getValue(BedBlock.PART) == BedPart.HEAD ? "bed_head" : "bed_foot"; // not in ModelLayers from 26.2
		draw(Minecraft.getInstance().getEntityModels().bakeLayer(new ModelLayerLocation(Identifier.withDefaultNamespace(part), "main")), Identifier.withDefaultNamespace("entity/bed/" + bed.getColor().getSerializedName()), pose, out);
	}

	/** Standing, wall and hanging signs, posed as SignRenderer and HangingSignRenderer pose them. */
	private static void sign(BlockState state, SignBlock sign, List<Quad> out) {
		Block b = state.getBlock();
		Identifier wood = Identifier.parse(SignBlock.getWoodType(b).name());
		boolean hanging = hanging(b);
		PoseStack pose = signPose(state, sign);
		float scale = hanging ? 1F : 0.6666667F;
		pose.scale(scale, -scale, -scale);
		ModelPart model = Minecraft.getInstance().getEntityModels().bakeLayer(signLayer(state, wood, hanging));
		//? if <1.21.4 {
		/*if (hanging) {
			boolean ceiling = b instanceof CeilingHangingSignBlock, attached = ceiling && state.getValue(BlockStateProperties.ATTACHED);
			model.getChild("plank").visible = !ceiling;
			model.getChild("normalChains").visible = !attached;
			model.getChild("vChains").visible = attached;
		}
		*///?}
		//? if <1.21.2
		//if (!hanging) model.getChild("stick").visible = b instanceof StandingSignBlock;
		String texture = "entity/signs/" + (hanging ? "hanging/" : "") + wood.getPath();
		draw(model, Identifier.fromNamespaceAndPath(wood.getNamespace(), texture), pose, out);
	}

	/**
	 * A banner in its base color, posed as BannerRenderer poses it with the flag at rest. Patterns are block-entity data,
	 * which block states don't carry.
	 */
	private static void banner(BlockState state, AbstractBannerBlock banner, List<Quad> out) {
		boolean wall = banner instanceof WallBannerBlock;
		float yRot = wall ? state.getValue(WallBannerBlock.FACING).toYRot() : state.getValue(BannerBlock.ROTATION) * 22.5F;
		PoseStack pose = new PoseStack();
		var models = Minecraft.getInstance().getEntityModels();
		//? if >=1.21.4 {
		pose.translate(0.5F, 0F, 0.5F);
		pose.mulPose(new Matrix4f().rotation(Axis.YP.rotationDegrees(-yRot)));
		pose.scale(0.6666667F, -0.6666667F, -0.6666667F);
		String name = wall ? "wall_banner" : "standing_banner";
		ModelPart body = models.bakeLayer(new ModelLayerLocation(Identifier.withDefaultNamespace(name), "main"));
		ModelPart flag = models.bakeLayer(new ModelLayerLocation(Identifier.withDefaultNamespace(name), "flag"));
		//?} else {
		/*pose.translate(0.5F, wall ? -0.16666667F : 0.5F, 0.5F);
		pose.mulPose(new Matrix4f().rotation(Axis.YP.rotationDegrees(-yRot)));
		if (wall) pose.translate(0F, -0.3125F, -0.4375F);
		pose.scale(0.6666667F, -0.6666667F, -0.6666667F);
		ModelPart body = models.bakeLayer(ModelLayers.BANNER), flag = models.bakeLayer(ModelLayers.BANNER);
		body.getChild("pole").visible = !wall;
		body.getChild("flag").visible = false;
		flag.getChild("pole").visible = flag.getChild("bar").visible = false;
		flag.getChild("flag").y = -32F;
		*///?}
		flag.getChild("flag").xRot = -0.0025F * (float) Math.PI; // BannerRenderer's sway at its middle
		//? if >=26.1 {
		draw(body, Identifier.withDefaultNamespace("entity/banner/banner_base"), pose, out);
		//?} else
		//draw(body, Identifier.withDefaultNamespace("entity/banner_base"), pose, out);
		List<Quad> cloth = new ArrayList<>();
		draw(flag, Identifier.withDefaultNamespace("entity/banner/base"), pose, cloth);
		int tint = banner.getColor().getTextureDiffuseColor() & 0xFFFFFF;
		for (Quad q : cloth) out.add(new Quad(q.texture(), q.v(), q.face(), tint, 0));
	}

	/** A closed shulker box, posed as ShulkerBoxRenderer poses it for its facing. */
	private static void shulker(BlockState state, ShulkerBoxBlock box, List<Quad> out) {
		PoseStack pose = new PoseStack();
		pose.translate(0.5F, 0.5F, 0.5F);
		pose.scale(0.9995F, 0.9995F, 0.9995F);
		pose.mulPose(new Matrix4f().rotation(state.getValue(ShulkerBoxBlock.FACING).getRotation()));
		pose.scale(1F, -1F, -1F);
		pose.translate(0F, -1F, 0F);
		//? if >=1.21.2 {
		ModelPart model = Minecraft.getInstance().getEntityModels().bakeLayer(ModelLayers.SHULKER_BOX);
		//?} else {
		/*ModelPart model = Minecraft.getInstance().getEntityModels().bakeLayer(ModelLayers.SHULKER);
		model.getChild("head").visible = false; // the shulker inside, which a box doesn't draw
		*///?}
		DyeColor color = box.getColor();
		String texture = "entity/shulker/shulker" + (color == null ? "" : "_" + color.getSerializedName());
		draw(model, Identifier.withDefaultNamespace(texture), pose, out);
	}

	/**
	 * A mob head or skull, posed as SkullBlockRenderer poses it. Player heads wear the default skin: a player's own would
	 * name them, and fetching it needs the network.
	 */
	private static void head(BlockState state, List<Quad> out) {
		String id = BuiltInRegistries.BLOCK.getKey(state.getBlock()).getPath().replace("_wall_", "_");
		String[] look = switch (id) {
			case "skeleton_skull" -> new String[] {"skeleton_skull", "skeleton/skeleton"};
			case "wither_skeleton_skull" -> new String[] {"wither_skeleton_skull", "skeleton/wither_skeleton"};
			case "zombie_head" -> new String[] {"zombie_head", "zombie/zombie"};
			case "creeper_head" -> new String[] {"creeper_head", "creeper/creeper"};
			case "dragon_head" -> new String[] {"dragon_skull", "enderdragon/dragon"};
			case "piglin_head" -> new String[] {"piglin_head", "piglin/piglin"};
			case "player_head" -> new String[] {"player_head", "player/wide/steve"};
			default -> null;
		};
		if (look == null) return;
		boolean wall = state.getBlock() instanceof WallSkullBlock;
		Direction facing = wall ? state.getValue(WallSkullBlock.FACING) : null;
		PoseStack pose = new PoseStack();
		if (facing == null) pose.translate(0.5F, 0F, 0.5F);
		else pose.translate(0.5F - facing.getStepX() * 0.25F, 0.25F, 0.5F - facing.getStepZ() * 0.25F);
		pose.scale(-1F, -1F, 1F);
		float yRot = facing == null ? state.getValue(SkullBlock.ROTATION) * 22.5F : facing.getOpposite().toYRot();
		pose.mulPose(new Matrix4f().rotation(Axis.YP.rotationDegrees(yRot))); // the head part's yRot; its pivot is on the y axis
		ModelPart model = Minecraft.getInstance().getEntityModels().bakeLayer(new ModelLayerLocation(Identifier.withDefaultNamespace(look[0]), "main"));
		draw(model, Identifier.withDefaultNamespace("entity/" + look[1]), pose, out);
	}

	private static boolean hanging(Block b) {
		return b instanceof CeilingHangingSignBlock || b instanceof WallHangingSignBlock;
	}

	/** Where SignRenderer and HangingSignRenderer place a sign, before they scale its model or its text. */
	private static PoseStack signPose(BlockState state, SignBlock sign) {
		Block b = state.getBlock();
		boolean hanging = hanging(b);
		PoseStack pose = new PoseStack();
		pose.translate(0.5F, hanging ? 0.9375F : 0.5F, 0.5F);
		pose.mulPose(new Matrix4f().rotation(Axis.YP.rotationDegrees(-sign.getYRotationDegrees(state))));
		if (hanging) pose.translate(0F, -0.3125F, 0F);
		else if (!(b instanceof StandingSignBlock)) pose.translate(0F, -0.3125F, -0.4375F);
		return pose;
	}

	/**
	 * Where a sign's four lines of text go: corners x, y, z of the front's rectangle from its top left, counterclockwise,
	 * then the back's, then the width and line height in font pixels. Null for blocks that aren't signs.
	 */
	static float @Nullable [] signText(BlockState state) {
		if (!(state.getBlock() instanceof SignBlock sign)) return null;
		boolean hanging = hanging(sign);
		// SignBlockEntity's and HangingSignBlockEntity's line height and width, and the renderers' text offset and scale.
		float line = hanging ? 9F : 10F, half = hanging ? 30F : 45F, scale = 0.015625F * (hanging ? 0.9F : 0.6666667F);
		float[] out = new float[26];
		out[24] = 2 * half;
		out[25] = line;
		float[][] corners = {{-half, -2 * line}, {-half, 2 * line}, {half, 2 * line}, {half, -2 * line}};
		for (int side = 0; side < 2; side++) {
			PoseStack pose = signPose(state, sign);
			if (side == 1) pose.mulPose(new Matrix4f().rotation(Axis.YP.rotationDegrees(180F))); // the back faces the other way
			pose.translate(0F, hanging ? -0.32F : 0.33333334F, hanging ? 0.073F : 0.046666667F);
			pose.scale(scale, -scale, scale);
			Matrix4f m = pose.last().pose();
			for (int k = 0; k < 4; k++) {
				Vector3f v = m.transformPosition(corners[k][0], corners[k][1], 0F, new Vector3f());
				out[side * 12 + k * 3] = v.x;
				out[side * 12 + k * 3 + 1] = v.y;
				out[side * 12 + k * 3 + 2] = v.z;
			}
		}
		return out;
	}

	/** A decorated pot with plain sides, turned to its facing as DecoratedPotRenderer turns it. */
	private static void pot(BlockState state, List<Quad> out) {
		PoseStack pose = new PoseStack();
		pose.mulPose(new Matrix4f().rotationAround(Axis.YP.rotationDegrees(180F - state.getValue(BlockStateProperties.HORIZONTAL_FACING).toYRot()), 0.5F, 0F, 0.5F));
		model(ModelLayers.DECORATED_POT_BASE, "entity/decorated_pot/decorated_pot_base", pose, out);
		ModelPart sides = Minecraft.getInstance().getEntityModels().bakeLayer(ModelLayers.DECORATED_POT_SIDES);
		String[] order = {"back", "left", "right", "front"}; // parts 0 to 3, in the order a pot's "sherds" lists them
		for (int k = 0; k < 4; k++) {
			List<Quad> side = new ArrayList<>();
			draw(sides.getChild(order[k]), Identifier.withDefaultNamespace("entity/decorated_pot/decorated_pot_side"), pose, side);
			for (Quad q : side) out.add(new Quad(q.texture(), q.v(), q.face(), -1, k));
		}
	}

	private static void model(ModelLayerLocation layer, String texture, PoseStack pose, List<Quad> out) {
		draw(Minecraft.getInstance().getEntityModels().bakeLayer(layer), Identifier.withDefaultNamespace(texture), pose, out);
	}

	/** ModelLayers' names for each sign, built here since their factories' signatures change between lines. */
	private static ModelLayerLocation signLayer(BlockState state, Identifier wood, boolean hanging) {
		Block b = state.getBlock();
		String name = wood.getPath();
		//? if >=1.21.4 {
		if (hanging) name += b instanceof WallHangingSignBlock ? "/wall" : state.getValue(BlockStateProperties.ATTACHED) ? "/ceiling_middle" : "/ceiling";
		//?}
		//? if >=1.21.2 {
		String kind = hanging ? "hanging_sign/" : b instanceof StandingSignBlock ? "sign/standing/" : "sign/wall/";
		//?} else
		//String kind = hanging ? "hanging_sign/" : "sign/";
		return new ModelLayerLocation(Identifier.fromNamespaceAndPath(wood.getNamespace(), kind + name), "main");
	}

	/** The texture ChestRenderer picks: normal, trapped, ender, or copper_exposed for (waxed_)exposed_copper_chest. */
	private static String chestTexture(BlockState state) {
		String id = BuiltInRegistries.BLOCK.getKey(state.getBlock()).getPath().replace("waxed_", "");
		if (id.endsWith("copper_chest")) return ("copper_" + id.replace("copper_chest", "")).replaceAll("_$", "");
		return switch (id) {
			case "trapped_chest" -> "trapped";
			case "ender_chest" -> "ender";
			default -> "normal";
		};
	}

	/** Turns the model about the block's vertical axis, as the renderers do with Direction.toYRot(). */
	private static void turn(PoseStack pose, float yRot) {
		pose.mulPose(new Matrix4f().rotationAround(Axis.YP.rotationDegrees(-yRot), 0.5F, 0.5F, 0.5F));
	}

	private static void draw(ModelPart model, Identifier texture, PoseStack pose, List<Quad> out) {
		Capture c = new Capture();
		model.render(pose, c, 0, 0);
		for (int q = 0; q + 20 <= c.n; q += 20) {
			float[] v = Arrays.copyOfRange(c.v, q, q + 20);
			out.add(new Quad(texture, v, face(v), -1, -1));
		}
	}

	/** The face index whose axis is closest to the quad's normal: down, up, north, south, west, east. */
	private static int face(float[] v) {
		float ax = v[5] - v[0], ay = v[6] - v[1], az = v[7] - v[2], bx = v[10] - v[0], by = v[11] - v[1], bz = v[12] - v[2];
		float nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
		float x = Math.abs(nx), y = Math.abs(ny), z = Math.abs(nz);
		if (y >= x && y >= z) return ny < 0 ? 0 : 1;
		if (z >= x) return nz < 0 ? 2 : 3;
		return nx < 0 ? 4 : 5;
	}

	/** Keeps the position and UV of each vertex ModelPart.render emits; the rest are no-ops. */
	private static final class Capture implements VertexConsumer {
		float[] v = new float[400];
		int n;

		@Override
		public VertexConsumer addVertex(float x, float y, float z) {
			if (n + 5 > v.length) v = Arrays.copyOf(v, v.length * 2);
			v[n++] = x;
			v[n++] = y;
			v[n++] = z;
			n += 2;
			return this;
		}

		@Override
		public VertexConsumer setUv(float u, float w) {
			v[n - 2] = u;
			v[n - 1] = w;
			return this;
		}

		@Override
		public VertexConsumer setColor(int r, int g, int b, int a) {
			return this;
		}

		@Override
		public VertexConsumer setColor(int argb) {
			return this;
		}

		@Override
		public VertexConsumer setUv1(int u, int w) {
			return this;
		}

		@Override
		public VertexConsumer setUv2(int u, int w) {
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
			return this;
		}

		//? if >=1.21.11 {
		@Override
		public VertexConsumer setLineWidth(float width) {
			return this;
		}
		//?}
	}
}
