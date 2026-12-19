package dev.ga16.litweb;

import net.minecraft.SharedConstants;
import net.minecraft.core.Direction;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.NbtOps;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;

public final class LiveChecks {
	public static void verify(net.minecraft.server.MinecraftServer server) {
		var player = server.getPlayerList().getPlayers().getFirst();
		var direct = player.createCommandSourceStack();
		if (!LiveCommands.direct(direct, player) || LiveCommands.direct(direct.withSuppressedOutput(), player)
			|| LiveCommands.direct(server.createCommandSourceStack().withEntity(player), player))
			throw new AssertionError("Only a direct owner command may publish");
		if (LiveCommands.console(server.createCommandSourceStack().withSuppressedOutput()) || LiveCommands.console(direct))
			throw new AssertionError("A silent function or player cannot act as the operator console");
		var selection = new LiveCommands.Inspection(null, player, 0, "1", java.util.Map.of());
		long limit = java.util.concurrent.TimeUnit.MINUTES.toNanos(2);
		if (selection.expired(limit - 1) || !selection.expired(limit)) throw new AssertionError("Wrong live inspection lifetime");
		CompoundTag chunk = new CompoundTag();
		chunk.putString("Status", "minecraft:full");
		chunk.putInt("xPos", -3);
		chunk.putInt("zPos", 9);
		//? if >=1.21.6 {
		chunk.putInt("DataVersion", SharedConstants.getCurrentVersion().dataVersion().version());
		//?} else
		//chunk.putInt("DataVersion", SharedConstants.getCurrentVersion().getDataVersion().getVersion());
		ListTag sections = new ListTag();
		CompoundTag section = new CompoundTag(), states = new CompoundTag();
		ListTag palette = new ListTag();
		palette.add(BlockState.CODEC.encodeStart(NbtOps.INSTANCE, Blocks.STONE.defaultBlockState()).getOrThrow());
		states.put("palette", palette);
		section.putByte("Y", (byte) -4);
		section.put("block_states", states);
		sections.add(section);
		chunk.put("sections", sections);
		var decoded = LiveObservation.section(chunk, -3, -4, 9);
		if (decoded == null || !decoded.get(15, 0, 7).is(Blocks.STONE)) throw new AssertionError("Saved full section missing");
		if (LiveObservation.section(chunk, 3, -4, 9) != null || LiveObservation.section(chunk, -3, 0, 9) != null)
			throw new AssertionError("Read outside the approved section");
		chunk.putString("Status", "minecraft:features");
		if (LiveObservation.section(chunk, -3, -4, 9) != null) throw new AssertionError("Incomplete chunk counted as known");
		chunk.putString("Status", "minecraft:full");
		sections.add(section.copy());
		if (LiveObservation.section(chunk, -3, -4, 9) != null) throw new AssertionError("Ambiguous duplicate section");
		sections.remove(1);
		var stone = palette.get(0);
		var log = Blocks.OAK_LOG.defaultBlockState().setValue(BlockStateProperties.AXIS, Direction.Axis.X);
		palette.set(0, BlockState.CODEC.encodeStart(NbtOps.INSTANCE, log).getOrThrow());
		if (LiveObservation.section(chunk, -3, -4, 9) == null) throw new AssertionError("Valid properties rejected");
		// Default states may encode as a string. Supply the malformed compound explicitly.
		CompoundTag invalid = new CompoundTag(), properties = new CompoundTag();
		invalid.putString("Name", "minecraft:oak_log");
		properties.putString("axis", "invalid");
		invalid.put("Properties", properties);
		palette.set(0, invalid);
		if (LiveObservation.section(chunk, -3, -4, 9) != null) throw new AssertionError("Invalid property counted as known");
		palette.set(0, stone);
		palette.add(BlockState.CODEC.encodeStart(NbtOps.INSTANCE, Blocks.DIRT.defaultBlockState()).getOrThrow());
		long[] packed = new long[256];
		packed[0] = 15;
		states.putLongArray("data", packed);
		if (LiveObservation.savedBlock(LiveObservation.section(chunk, -3, -4, 9), 0, 0, 0) != null)
			throw new AssertionError("Invalid packed palette index counted as known");
		chunk.putInt("DataVersion", 1);
		if (LiveObservation.section(chunk, -3, -4, 9) != null) throw new AssertionError("Unconverted chunk counted as known");
	}

	private LiveChecks() {}
}
