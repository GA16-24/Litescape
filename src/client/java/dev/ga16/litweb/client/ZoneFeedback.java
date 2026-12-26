package dev.ga16.litweb.client;

import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;
import org.jspecify.annotations.Nullable;

/** A client-thread target from the authenticated share, independent of local schematic selection. */
public final class ZoneFeedback {
	private static final long DURATION = 2_000_000_000L;
	private static @Nullable ClientLevel level;
	private static @Nullable ZoneFocus focus;
	private static @Nullable AABB box;
	private static boolean outline = true;
	private static boolean locating;
	private static long start;

	static boolean set(@Nullable ZoneFocus next, boolean locate) {
		Minecraft mc = Minecraft.getInstance();
		if (next == null || mc.level == null || mc.player == null || !mc.level.dimension().identifier().toString().equals(next.dim())) {
			level = null;
			focus = null;
			box = null;
			locating = false;
			return false;
		}
		if (mc.level != level || !next.equals(focus)) {
			level = mc.level;
			focus = next;
			var min = next.min();
			var max = next.max();
			box = new AABB(min.getX(), min.getY(), min.getZ(), max.getX() + 1.0, max.getY() + 1.0, max.getZ() + 1.0);
			locating = false;
		}
		if (locate && visible(mc)) replay();
		return locate && locating;
	}

	static void reset() {
		set(null, false);
		outline = true;
	}

	private static void replay() {
		start = System.nanoTime();
		locating = true;
	}

	static void tick(Minecraft mc, KeyMapping replayKey, KeyMapping outlineKey) {
		boolean replay = false, toggle = false;
		while (replayKey.consumeClick()) replay = true;
		while (outlineKey.consumeClick()) toggle = true;
		if (focus == null || !visible(mc)) return;
		if (toggle) outline = !outline;
		if (replay) replay();
	}

	private static boolean visible(Minecraft mc) {
		if (level == null || mc.level != level || mc.player == null || focus == null || box == null) {
			set(null, false);
			return false;
		}
		//? if >=26.2 {
		boolean hidden = mc.gui.hud.isHidden();
		//?} else
		//boolean hidden = mc.options.hideGui;
		if (hidden || !loaded(level, focus) || !inRange(mc, box)) {
			locating = false;
			return false;
		}
		return true;
	}

	// The client caches chunks beyond the fog distance, including every height in a loaded column.
	private static boolean inRange(Minecraft mc, AABB bounds) {
		Vec3 eye = mc.player.getEyePosition();
		double dx = Math.min(Math.abs(bounds.minX - eye.x), Math.abs(bounds.maxX - eye.x));
		double dy = Math.min(Math.abs(bounds.minY - eye.y), Math.abs(bounds.maxY - eye.y));
		double dz = Math.min(Math.abs(bounds.minZ - eye.z), Math.abs(bounds.maxZ - eye.z));
		double range = mc.options.getEffectiveRenderDistance() * 16.0;
		return dx * dx + dy * dy + dz * dz <= range * range;
	}

	// ClientLevel.hasChunk always returns true. Inspect at most four columns, never the volume.
	private static boolean loaded(ClientLevel world, ZoneFocus target) {
		int x = target.min().getX() >> 4, z = target.min().getZ() >> 4;
		int x1 = target.max().getX() >> 4, z1 = target.max().getZ() >> 4;
		var chunks = world.getChunkSource();
		return chunks.getChunkNow(x, z) != null
			&& (x == x1 || chunks.getChunkNow(x1, z) != null)
			&& (z == z1 || chunks.getChunkNow(x, z1) != null)
			&& (x == x1 || z == z1 || chunks.getChunkNow(x1, z1) != null);
	}

	public static @Nullable Frame frame() {
		return frame(System.nanoTime());
	}

	static @Nullable Frame frame(long now) {
		if (box == null || !visible(Minecraft.getInstance())) return null;
		long age = now - start;
		if (age >= DURATION) locating = false;
		if (!locating && !outline) return null;
		return new Frame(box, locating ? (float) ((double) age / DURATION) : 1, outline);
	}

	// Frame-local motes can disappear immediately on F1 or access loss, unlike queued world particles.
	public record Frame(AABB bounds, float phase, boolean outline) {
		public Vec3 particle(int corner) {
			double lift = 0.16 * Math.sin(phase * Math.PI * 2);
			return new Vec3((corner & 1) == 0 ? bounds.minX - 0.035 : bounds.maxX + 0.035,
				((corner & 2) == 0 ? bounds.minY : bounds.maxY) + lift,
				(corner & 4) == 0 ? bounds.minZ - 0.035 : bounds.maxZ + 0.035);
		}
	}

	private ZoneFeedback() {}
}
