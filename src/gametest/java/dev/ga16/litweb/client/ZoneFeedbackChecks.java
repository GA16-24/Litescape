package dev.ga16.litweb.client;

import com.mojang.blaze3d.platform.InputConstants;
import java.util.Arrays;
import java.util.List;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.resources.language.ClientLanguage;
import net.minecraft.core.BlockPos;
import net.minecraft.world.phys.AABB;

public final class ZoneFeedbackChecks {
	public static void verify(Minecraft mc) {
		KeyMapping replay = key(mc, "key.litweb.zone_replay");
		KeyMapping outline = key(mc, "key.litweb.zone_outline");
		checkLabels(mc, replay.getName(), outline.getName());
		check(replay.isDefault() && !replay.isUnbound() && outline.isUnbound(), "default bindings");
		check(replay.getDefaultKey().equals(InputConstants.getKey(Schematics.BUILDPRINT ? "key.keyboard.y" : "key.keyboard.k")), "replay default");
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

			KeyMapping.click(replay.getDefaultKey());
			ZoneFeedback.tick(mc, replay, outline);
			check(ZoneFeedback.frame().emphasis() == 1, "default key replays the boundary");

			check(ZoneFeedback.set(east, true), "loaded locate starts a cue");
			long now = System.nanoTime();
			var cue = ZoneFeedback.frame(now);
			var fading = ZoneFeedback.frame(now + 1_800_000_000L);
			var resting = ZoneFeedback.frame(now + 2_000_000_000L);
			check(cue.edges().equals(fading.edges()) && cue.edges().equals(resting.edges()), "edges never move");
			check(cue.opacity() > fading.opacity() && fading.opacity() > resting.opacity(), "fade in place");
			check(resting.emphasis() == 0 && resting.opacity() == quiet.opacity(), "returns to quiet outline");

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
				check(!ZoneFeedback.set(east, true), "no locate acknowledgement while HUD hidden");
			} finally {
				toggleHud(mc);
			}
			check(ZoneFeedback.frame() == null, "showing the HUD never replays a cue");

			ZoneFeedback.set(east, true);
			ZoneFeedback.set(new ZoneFocus("gate", "west", "West Pier", dim, min, min), false);
			check(ZoneFeedback.frame() == null, "changing focus cancels old cue");
			ZoneFeedback.reset();
			ZoneFeedback.set(east, true);
			ZoneFeedback.set(new ZoneFocus("gate", "east", "East Gate", dim, min, min), false);
			check(ZoneFeedback.frame().phase() == 1 && ZoneFeedback.frame().bounds().equals(new AABB(min)), "changed bounds");
			ZoneFocus elsewhere = new ZoneFocus("gate", "east", "East Gate", "other:dimension", min, max);
			check(!ZoneFeedback.set(elsewhere, true) && ZoneFeedback.frame() == null, "wrong dimension");
			ZoneFocus high = new ZoneFocus("gate", "east", "East Gate", dim, min.above(2048), max.above(2048));
			check(!ZoneFeedback.set(high, true) && ZoneFeedback.frame() == null, "distant despite loaded columns");
			ZoneFocus partial = new ZoneFocus("gate", "east", "East Gate", dim, min, max.offset(500_000, 0, 0));
			check(!ZoneFeedback.set(partial, true), "unloaded far corner rejects locate");
			KeyMapping.click(replayKey);
			ZoneFeedback.tick(mc, replay, outline);
			check(ZoneFeedback.frame() == null, "partial loads also suppress replay");
			ZoneFeedback.set(east, false);
			check(ZoneFeedback.frame().phase() == 1, "no delayed cue when available again");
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

	private static void checkLabels(Minecraft mc, String replay, String outline) {
		var resources = mc.getResourceManager();
		var fallback = ClientLanguage.loadFrom(resources, List.of("en_us", "missing_test_locale"), false);
		check(fallback.getOrDefault(replay, "").equals("Locate focused construction zone"), "English locate fallback");
		check(fallback.getOrDefault(outline, "").equals("Toggle focused zone outline"), "English outline fallback");
		for (String locale : List.of("de_de", "es_es", "fr_fr", "ja_jp", "ko_kr", "pt_br", "ru_ru", "zh_cn", "zh_tw")) {
			var language = ClientLanguage.loadFrom(resources, List.of("en_us", locale), false);
			for (String key : List.of(replay, outline)) {
				String label = language.getOrDefault(key, "");
				check(!label.isBlank() && !label.equals(key) && !label.equals(fallback.getOrDefault(key, "")), locale + " missing " + key);
			}
			check(!language.getOrDefault(replay, "").equals(language.getOrDefault(outline, "")), locale + " identical zone controls");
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
