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
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.world.level.block.AbstractChestBlock;
import net.minecraft.world.level.block.ChestBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.level.block.state.properties.ChestType;
import org.joml.Matrix4f;

/**
 * Blocks the game draws with a block-entity renderer instead of a block model: the model layer that renderer draws,
 * placed in the block, as quads with UVs across the whole entity texture. Must run on the client thread.
 */
final class Special {
	/** Four vertices of x, y, z, u, v, and the face index (Direction order) its shading follows. */
	record Quad(Identifier texture, float[] v, int face) {}

	private Special() {}

	/** Empty for blocks Special doesn't know, including modded ones, which may share a vanilla class but not its renderer. */
	static List<Quad> quads(BlockState state) {
		List<Quad> out = new ArrayList<>();
		if (!BuiltInRegistries.BLOCK.getKey(state.getBlock()).getNamespace().equals("minecraft")) return out;
		try {
			if (state.getBlock() instanceof AbstractChestBlock<?>) chest(state, out);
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
		draw(layer, Identifier.withDefaultNamespace("entity/chest/" + chestTexture(state) + half), pose, out);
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

	private static void draw(ModelLayerLocation layer, Identifier texture, PoseStack pose, List<Quad> out) {
		Capture c = new Capture();
		Minecraft.getInstance().getEntityModels().bakeLayer(layer).render(pose, c, 0, 0);
		for (int q = 0; q + 20 <= c.n; q += 20) {
			float[] v = Arrays.copyOfRange(c.v, q, q + 20);
			out.add(new Quad(texture, v, face(v)));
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
