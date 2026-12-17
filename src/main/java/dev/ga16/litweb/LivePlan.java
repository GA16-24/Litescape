package dev.ga16.litweb;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import net.minecraft.commands.arguments.blocks.BlockStateParser;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;

/** Only the explicit public title, plan and status leave the server. */
record LivePlan(Volume volume, JsonObject plan) {
	private static final Gson JSON = new Gson();

	record Grant(String owner, String id, String dimension, long revision, String hash,
			int x, int y, int z, int sx, int sy, int sz, Map<String, List<String>> substitutes) {
		static Grant of(LitWeb.Shared s) {
			return new Grant(s.owner, s.id, s.dim, s.updated, s.hash, s.origin[0], s.origin[1], s.origin[2],
				s.size[0], s.size[1], s.size[2], Map.copyOf(s.substitutes));
		}

		String bounds() {
			return dimension + " at " + x + ", " + y + ", " + z + " (" + sx + " × " + sy + " × " + sz + ")";
		}

		LivePlan read(Path dir, ServerLevel level) throws IOException {
			int chunks = ((x & 15) + sx + 15) / 16 * (((z & 15) + sz + 15) / 16);
			if (sx < 1 || sy < 1 || sz < 1 || sx > 256 || sy > 256 || sz > 256 || Volume.blocks(sx, sy, sz) > 262144 || chunks > 64)
				throw new IOException("Choose a smaller placement (256 per side, 262144 cells and 64 chunks at most).");
			if (x < -30000000 || z < -30000000 || x > 30000000 - sx || z > 30000000 - sz
				|| level.isOutsideBuildHeight(y) || level.isOutsideBuildHeight(y + sy - 1))
				throw new IOException("This placement is outside the world.");
			if (!id.equals(java.util.UUID.fromString(id).toString())) throw new IOException("Invalid share id.");
			Path file = dir.resolve(id + ".bin");
			if (Files.size(file) > LitWeb.MAX_UPLOAD_BYTES) throw new IOException("Shared plan is too large.");
			Volume v = Volume.decode(Files.readAllBytes(file));
			if (v.x0 != x || v.y0 != y || v.z0 != z || v.sx != sx || v.sy != sy || v.sz != sz || v.missingBlocks || !v.hash().equals(hash))
				throw new IOException("The shared plan changed or contains missing blocks. Update the copy first.");
			return encode(v);
		}
	}

	private static LivePlan encode(Volume v) throws IOException {
		List<String> palette = new ArrayList<>(List.of("minecraft:air"));
		Map<BlockState, Integer> ids = new java.util.HashMap<>();
		ByteBuffer blocks = ByteBuffer.allocate(v.blocks.length * 2).order(ByteOrder.LITTLE_ENDIAN);
		for (int i = 0; i < v.blocks.length; i++) {
			BlockState state = v.state(i);
			if (state == null || state.is(Blocks.STRUCTURE_VOID)) throw new IOException("The plan has unknown blocks.");
			if (state.isAir()) {
				blocks.putShort((short) 0);
				continue;
			}
			Integer id = ids.get(state);
			if (id == null) {
				String key = BlockStateParser.serialize(state);
				if (key.length() > 256 || !key.startsWith("minecraft:") || palette.size() == 4096)
					throw new IOException("Live plans support up to 4096 vanilla states.");
				id = palette.size();
				palette.add(key);
				ids.put(state, id);
			}
			blocks.putShort(id.shortValue());
		}
		if (palette.size() == 1) throw new IOException("The placement is empty.");
		JsonObject plan = new JsonObject();
		plan.add("size", JSON.toJsonTree(List.of(v.sx, v.sy, v.sz)));
		plan.add("palette", JSON.toJsonTree(palette));
		plan.addProperty("blocks", Base64.getEncoder().encodeToString(blocks.array()));
		if (plan.toString().length() > 1349000) throw new IOException("Choose a smaller plan or fewer block states.");
		return new LivePlan(v, plan);
	}

	String payload(String title, LiveObservation observation, boolean create) {
		JsonObject data = create ? plan.deepCopy() : new JsonObject();
		if (create) data.addProperty("name", title);
		data.addProperty("version", 1);
		data.addProperty("observedAt", observation.started);
		data.addProperty("status", Base64.getEncoder().encodeToString(observation.status));
		return data.toString();
	}
}
