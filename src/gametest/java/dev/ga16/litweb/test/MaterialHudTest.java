package dev.ga16.litweb.test;

import static dev.ga16.litweb.test.EndToEndTest.check;

import com.buildprint.api.BuildprintPlacements;
import com.buildprint.client.materials.Gathering;
import com.buildprint.schematic.SchematicManager;
import dev.ga16.litweb.client.MaterialHud;
import fi.dy.masa.litematica.data.DataManager;
import fi.dy.masa.litematica.schematic.placement.SchematicPlacement;
import java.util.List;
//? if >=1.21.4 {
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
//?} else {
/*import dev.ga16.litweb.test.legacy.ClientGameTests.ClientGameTestContext;
*///?}
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Blocks;

/** In-game material gathering HUD for the selected Litematica or BuildPrint schematic. */
final class MaterialHudTest {
	static void verify(EndToEndTest.Views v) {
		var ctx = v.ctx();
		check(!ctx.computeOnClient(mc -> MaterialHud.enabled()), "material HUD starts hidden");
		SchematicPlacement original = ctx.computeOnClient(mc -> DataManager.getSchematicPlacementManager().getSelectedSchematicPlacement());
		Screen previous = dismissScreen(ctx);
		ctx.runOnClient(mc -> {
			KeyMapping.resetMapping();
			var manager = DataManager.getSchematicPlacementManager();
			manager.setSelectedSchematicPlacement(manager.getAllSchematicsPlacements().getFirst());
		});
		try {
			ctx.waitTicks(2);
			ctx.takeScreenshot("litweb-material-off");
			toggle(ctx, true);
			check("Cottage copy".equals(ctx.computeOnClient(mc -> MaterialHud.schematicName())),
				"selected Litematica placement name: " + ctx.computeOnClient(mc -> MaterialHud.schematicName()));
			List<MaterialHud.Row> rows = ctx.computeOnClient(mc -> MaterialHud.rows());
			check(!rows.isEmpty(), "material HUD lists schematic materials");

			MaterialHud.Row planks = row(rows, Items.OAK_PLANKS);
			MaterialHud.Row glass = row(rows, Items.GLASS);
			MaterialHud.Row torch = row(rows, Items.TORCH);
			MaterialHud.Row redstoneTorch = row(rows, Items.REDSTONE_TORCH);
			MaterialHud.Row door = row(rows, Items.OAK_DOOR);
			MaterialHud.Row bed = row(rows, BuiltInRegistries.ITEM.getOptional(Identifier.parse("minecraft:red_bed")).orElseThrow());
			MaterialHud.Row lantern = row(rows, Items.LANTERN);

			check(planks != null && planks.onHand() == 7 && planks.missing() == Math.max(0, planks.required() - 7),
				"oak planks count inventory + bundle: " + planks);
			check(glass != null && glass.onHand() == 69 && glass.missing() == Math.max(0, glass.required() - 69),
				"glass counts bundle + shulker + nested bundle: " + glass);
			check(torch != null && torch.onHand() == 7 && torch.missing() == Math.max(0, torch.required() - 7),
				"torches count offhand + nested bundle and merge wall_torch: " + torch);
			check(redstoneTorch != null && redstoneTorch.required() >= 4,
				"redstone torch merges floor and wall torches: " + redstoneTorch);
			check(door != null && door.required() == 1 && door.onHand() == 0 && door.missing() == 1,
				"two-block door counts as one item: " + door);
			check(bed != null && bed.required() == 2 && bed.onHand() == 0 && bed.missing() == 2,
				"two-block beds count as one item each: " + bed);
			check(lantern != null && lantern.required() == 2 && lantern.onHand() == 4 && lantern.missing() == 0,
				"gathered lantern has zero missing: " + lantern);
			checkSorted(rows);
			verifyEdit(ctx, planks.required());

			// Live update via client tick when the player gathers an item.
			v.server().runCommand("give @a oak_door 1");
			ctx.waitFor(mc -> {
				MaterialHud.Row r = row(MaterialHud.rows(), Items.OAK_DOOR);
				return r != null && r.onHand() == 1 && r.missing() == 0;
			}, 60);
			ctx.waitTicks(2);
			ctx.takeScreenshot("litweb-material-hud");
			ctx.runOnClient(mc -> {
				mc.options.keyShift.setDown(true);
				click(mc);
			});
			ctx.waitTicks(2);
			ctx.runOnClient(mc -> mc.options.keyShift.setDown(false));
			check(ctx.computeOnClient(mc -> MaterialHud.enabled() && MaterialHud.page() == 1), "sneak + toggle advances to page two");
			ctx.takeScreenshot("litweb-material-page");
			v.server().runCommand("clear @a oak_door 1");
			ctx.waitFor(mc -> {
				MaterialHud.Row r = row(MaterialHud.rows(), Items.OAK_DOOR);
				return r != null && r.onHand() == 0 && r.missing() == 1;
			}, 60);
			verifyEffects(v);
			toggle(ctx, false);
		} finally {
			ctx.runOnClient(mc -> {
				mc.options.keyShift.setDown(false);
				DataManager.getSchematicPlacementManager().setSelectedSchematicPlacement(original);
			});
			restoreScreen(ctx, previous);
		}
		check(!ctx.computeOnClient(mc -> MaterialHud.enabled()) && ctx.computeOnClient(mc -> MaterialHud.rows().isEmpty()),
			"material HUD clears state when toggled off");
	}

	private static void verifyEffects(EndToEndTest.Views v) {
		var ctx = v.ctx();
		v.server().runCommand("effect give @a speed 60");
		v.server().runCommand("effect give @a weakness 60");
		try {
			ctx.waitFor(mc -> mc.player.getActiveEffects().stream().filter(e -> e.showIcon())
				.map(e -> e.getEffect().value().isBeneficial()).distinct().count() == 2, 60);
			ctx.waitTicks(3);
			ctx.takeScreenshot("litweb-material-effects");
		} finally {
			v.server().runCommand("effect clear @a speed");
			v.server().runCommand("effect clear @a weakness");
		}
	}

	private static Screen dismissScreen(ClientGameTestContext ctx) {
		return ctx.computeOnClient(mc -> {
			//? if >=26.2 {
			Screen screen = mc.gui.screen();
			if (screen != null) mc.gui.setScreen(null);
			//?} else {
			/*Screen screen = mc.screen;
			if (screen != null) mc.setScreen(null);
			*///?}
			return screen;
		});
	}

	private static void restoreScreen(ClientGameTestContext ctx, Screen previous) {
		if (previous == null) return;
		ctx.runOnClient(mc -> {
			//? if >=26.2 {
			mc.gui.setScreen(previous);
			//?} else
			//mc.setScreen(previous);
		});
	}

	private static void verifyEdit(ClientGameTestContext ctx, int required) {
		var schematic = ctx.computeOnClient(mc -> DataManager.getSchematicPlacementManager().getSelectedSchematicPlacement().getSchematic());
		var blocks = ctx.computeOnClient(mc -> schematic.getSubRegionContainer("Unnamed"));
		var original = ctx.computeOnClient(mc -> blocks.get(0, 0, 0));
		long modified = ctx.computeOnClient(mc -> schematic.getMetadata().getTimeModified());
		int total = ctx.computeOnClient(mc -> schematic.getMetadata().getTotalBlocks());
		try {
			ctx.runOnClient(mc -> {
				blocks.set(0, 0, 0, Blocks.OAK_PLANKS.defaultBlockState());
				schematic.getMetadata().setTimeModified(modified + 1);
			});
			ctx.waitFor(mc -> row(MaterialHud.rows(), Items.OAK_PLANKS).required() == required + 1, 40);
			ctx.runOnClient(mc -> {
				blocks.set(0, 0, 0, Blocks.AIR.defaultBlockState());
				schematic.getMetadata().setTotalBlocks(total - 1);
			});
			ctx.waitFor(mc -> row(MaterialHud.rows(), Items.OAK_PLANKS).required() == required, 40);
		} finally {
			ctx.runOnClient(mc -> {
				blocks.set(0, 0, 0, original);
				schematic.getMetadata().setTotalBlocks(total);
				schematic.getMetadata().setTimeModified(modified);
			});
		}
		ctx.waitFor(mc -> row(MaterialHud.rows(), Items.OAK_PLANKS).required() == required, 40);
	}

	static void verifyBuildPrint(ClientGameTestContext ctx) {
		Screen previous = dismissScreen(ctx);
		var original = ctx.computeOnClient(mc -> DataManager.getSchematicPlacementManager().getSelectedSchematicPlacement());
		ctx.runOnClient(mc -> DataManager.getSchematicPlacementManager().setSelectedSchematicPlacement(null));
		toggle(ctx, true);
		try {
			check("Test tower".equals(ctx.computeOnClient(mc -> MaterialHud.schematicName())),
				"BuildPrint placement picked when no Litematica placement is selected: " + ctx.computeOnClient(mc -> MaterialHud.schematicName()));
			List<MaterialHud.Row> rows = ctx.computeOnClient(mc -> MaterialHud.rows());
			MaterialHud.Row stone = row(rows, Items.STONE);
			MaterialHud.Row stairs = row(rows, Items.OAK_STAIRS);
			MaterialHud.Row planks = row(rows, Items.OAK_PLANKS);
			check(rows.size() == 3 && stone != null && stone.required() == 1 && stone.missing() == 1
				&& stairs != null && stairs.required() == 1 && stairs.missing() == 1
				&& planks != null && planks.required() == 1 && planks.onHand() == 7 && planks.missing() == 0,
				"BuildPrint material rows: " + rows);
			ctx.runOnClient(mc -> Gathering.start(SchematicManager.get(BuildprintPlacements.ids()[0])));
			try {
				ctx.waitFor(mc -> BuildprintPlacements.gathering() != null && "Test tower".equals(MaterialHud.schematicName()), 40);
				ctx.waitTicks(5);
				ctx.takeScreenshot("litweb-material-gathering");
			} finally {
				ctx.runOnClient(mc -> Gathering.stop());
			}
		} finally {
			toggle(ctx, false);
			ctx.runOnClient(mc -> DataManager.getSchematicPlacementManager().setSelectedSchematicPlacement(original));
			restoreScreen(ctx, previous);
		}
	}

	private static void toggle(ClientGameTestContext ctx, boolean on) {
		ctx.runOnClient(MaterialHudTest::click);
		ctx.waitFor(mc -> MaterialHud.enabled() == on, 40);
	}

	private static void click(Minecraft mc) {
		for (KeyMapping key : mc.options.keyMappings) {
			if (key.getName().equals("key.litweb.material_hud")) {
				check(!key.isUnbound() && key.isDefault(), "HUD has a default Controls mapping");
				for (KeyMapping other : mc.options.keyMappings) {
					check(other == key || !other.same(key), "HUD shortcut conflicts with " + other.getName());
				}
				KeyMapping.click(key.getDefaultKey());
				return;
			}
		}
		throw new AssertionError("HUD key missing from Controls");
	}

	private static MaterialHud.Row row(List<MaterialHud.Row> rows, Item item) {
		for (MaterialHud.Row r : rows) if (r.item() == item) return r;
		return null;
	}

	private static void checkSorted(List<MaterialHud.Row> rows) {
		boolean seenDone = false;
		int prevMissing = Integer.MAX_VALUE;
		for (MaterialHud.Row r : rows) {
			if (r.missing() == 0) {
				seenDone = true;
			} else {
				check(!seenDone, "missing row after gathered row: " + rows);
				check(r.missing() <= prevMissing, "missing rows sorted descending: " + rows);
				prevMissing = r.missing();
			}
		}
	}

	private MaterialHudTest() {}
}
