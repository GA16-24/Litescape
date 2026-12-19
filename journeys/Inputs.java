package dev.ga16.litweb.test;

import fi.dy.masa.litematica.data.DataManager;
import fi.dy.masa.litematica.schematic.LitematicaSchematic;
import fi.dy.masa.litematica.schematic.placement.SchematicPlacement;
import fi.dy.masa.litematica.util.PositionUtils;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.message.v1.ClientReceiveMessageEvents;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

public class Inputs implements ClientModInitializer {
	private boolean created;
	private boolean placed;

	@Override
	public void onInitializeClient() {
		ClientReceiveMessageEvents.GAME.register((message, overlay) -> {
			if (overlay) return;
			for (var part : message.toFlatList())
				if (part.getStyle().getClickEvent() instanceof net.minecraft.network.chat.ClickEvent.SuggestCommand click
					&& click.command().startsWith("/litescape live grant"))
					System.out.println("Suggested " + click.command());
		});
		ClientTickEvents.END_CLIENT_TICK.register(mc -> {
			if (Files.exists(Path.of("stop"))) {
				mc.stop();
				return;
			}
			var player = mc.player;
			if (player == null || mc.level == null || mc.gameMode == null) return;
			Path command = Path.of("command");
			if (Files.exists(command)) {
				try {
					String input = Files.readString(command);
					if (input.endsWith("?")) {
						var dispatcher = player.connection.getCommands();
						var parsed = dispatcher.parse(input.substring(0, input.length() - 1), player.connection.getSuggestionsProvider());
						dispatcher.getCompletionSuggestions(parsed).thenAccept(options -> {
							for (var option : options.getList()) System.out.println("Complete " + option.getText());
							System.out.println("Completions done");
						});
					} else player.connection.sendCommand(input);
					Files.delete(command);
				} catch (IOException e) {
					throw new UncheckedIOException(e);
				}
			}
			var start = new BlockPos(0, -60, 6);
			var end = start.offset(3, 0, 0);
			if (!created && Files.exists(Path.of("create")) && mc.level.getBlockState(start).is(Blocks.STONE)
					&& mc.level.getBlockState(end).is(Blocks.OAK_PLANKS)) {
				var area = DataManager.getSelectionManager().getCurrentSelection();
				var box = area.getAllSubRegionBoxes().getFirst();
				area.setSubRegionCornerPos(box, PositionUtils.Corner.CORNER_1, start);
				area.setSubRegionCornerPos(box, PositionUtils.Corner.CORNER_2, end);
				var schematic = LitematicaSchematic.createFromWorld(mc.level, area,
					new LitematicaSchematic.SchematicSaveInfo(false, false), player.getName().getString(), System.out::println);
				var placement = SchematicPlacement.createFor(schematic, new BlockPos(0, -60, 0), "River Span", true, true);
				DataManager.getSchematicPlacementManager().addSchematicPlacement(placement, false);
				created = true;
			}
			var support = new BlockPos(0, -61, 0);
			if (!placed && Files.exists(Path.of("place")) && player.getMainHandItem().is(Items.STONE) && player.distanceToSqr(0.5, -60, -2.5) < 1) {
				var hit = new BlockHitResult(Vec3.atCenterOf(support).add(0, 0.5, 0), Direction.UP, support, false);
				mc.gameMode.useItemOn(player, InteractionHand.MAIN_HAND, hit);
				placed = true;
			}
		});
	}
}
