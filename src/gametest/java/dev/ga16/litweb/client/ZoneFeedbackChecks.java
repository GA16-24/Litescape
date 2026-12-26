package dev.ga16.litweb.client;

import com.mojang.blaze3d.platform.InputConstants;
import java.util.Arrays;
import java.util.HashSet;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

public final class ZoneFeedbackChecks {
	public static void verify(Minecraft mc) {
		KeyMapping replay = key(mc, "key.litweb.zone_replay");
		KeyMapping outline = key(mc, "key.litweb.zone_outline");
		check(replay.isDefault() && !replay.isUnbound() && outline.isUnbound(), "default bindings");
		for (KeyMapping other : mc.options.keyMappings)
			check(other == replay || !other.same(replay), "replay conflicts with " + other.getName());
		String dim = mc.level.dimension().identifier().toString();
		BlockPos min = mc.player.blockPosition();
		BlockPos max = min.offset(1, 2, 2);
		ZoneFocus east = new ZoneFocus("gate", "east", "East Gate", dim, min, max);
		try {
			check(ZoneFeedback.frame() == null, "no default zone");
			ZoneFeedback.set(east, false);
			var quiet = ZoneFeedback.frame();
			check(quiet != null && quiet.outline() && quiet.phase() == 1, "focus is quiet");
			check(quiet.bounds().equals(new AABB(min.getX(), min.getY(), min.getZ(),
				min.getX() + 2, min.getY() + 3, min.getZ() + 3)), "inclusive bounds");

			ZoneFeedback.set(east, true);
			long now = System.nanoTime();
			var cue = ZoneFeedback.frame(now + 1_800_000_000L);
			check(cue != null && cue.phase() < 1, "locate lasts about two seconds");
			HashSet<Vec3> corners = new HashSet<>();
			for (int i = 0; i < 8; i++) corners.add(cue.particle(i));
			check(corners.size() == 8, "distinct corners");
			check(ZoneFeedback.frame(now + 2_000_000_000L).phase() == 1, "ends with only the outline");

			var replayKey = InputConstants.getKey("key.keyboard.f13");
			var toggleKey = InputConstants.getKey("key.keyboard.f14");
			replay.setKey(replayKey);
			outline.setKey(toggleKey);
			KeyMapping.resetMapping();
			KeyMapping.click(toggleKey);
			ZoneFeedback.tick(mc, replay, outline);
			check(ZoneFeedback.frame() == null, "outline disabled");
			KeyMapping.click(replayKey);
			ZoneFeedback.tick(mc, replay, outline);
			check(ZoneFeedback.frame().phase() < 1 && !ZoneFeedback.frame().outline(), "rebound replay keeps outline off");
			toggleHud(mc);
			try {
				check(ZoneFeedback.frame() == null, "F1 hides all feedback");
				ZoneFeedback.set(east, true);
			} finally {
				toggleHud(mc);
			}
			check(ZoneFeedback.frame() == null, "showing the HUD never restarts particles");

			ZoneFeedback.set(east, true);
			ZoneFeedback.set(new ZoneFocus("gate", "west", "West Pier", dim, min, min), false);
			check(ZoneFeedback.frame() == null, "changing focus cancels old cue");
			ZoneFeedback.reset();
			ZoneFeedback.set(east, true);
			ZoneFeedback.set(new ZoneFocus("gate", "east", "East Gate", dim, min, min), false);
			check(ZoneFeedback.frame().phase() == 1 && ZoneFeedback.frame().bounds().equals(new AABB(min)), "changed bounds");
			ZoneFeedback.set(new ZoneFocus("gate", "east", "East Gate", "other:dimension", min, max), true);
			check(ZoneFeedback.frame() == null, "wrong dimension");
			ZoneFeedback.set(new ZoneFocus("gate", "east", "East Gate", dim, min, max.offset(500_000, 0, 500_000)), true);
			check(ZoneFeedback.frame() == null, "unloaded corners");
			ZoneFeedback.set(east, true);
			ZoneFeedback.set(null, false);
			KeyMapping.click(replayKey);
			ZoneFeedback.tick(mc, replay, outline);
			check(ZoneFeedback.frame() == null, "no replay after access loss");
		} finally {
			ZoneFeedback.reset();
			replay.setKey(replay.getDefaultKey());
			outline.setKey(outline.getDefaultKey());
			KeyMapping.resetMapping();
		}
	}

	private static KeyMapping key(Minecraft mc, String name) {
		return Arrays.stream(mc.options.keyMappings).filter(k -> k.getName().equals(name)).findFirst().orElseThrow();
	}

	private static void toggleHud(Minecraft mc) {
		//? if >=26.2 {
		mc.gui.hud.toggle();
		//?} else
		//mc.options.hideGui = !mc.options.hideGui;
	}

	private static void check(boolean condition, String message) {
		if (!condition) throw new AssertionError("Construction zones: " + message);
	}

	private ZoneFeedbackChecks() {}
}
