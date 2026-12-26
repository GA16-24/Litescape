package dev.ga16.litweb.client.mixin;

import dev.ga16.litweb.client.ZoneFeedback;
import net.minecraft.client.renderer.debug.DebugRenderer;
//? if >=1.21.11 {
import net.minecraft.gizmos.GizmoStyle;
import net.minecraft.gizmos.Gizmos;
//?} else {
/*import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.RenderType;
import net.minecraft.world.phys.AABB;
*///?}
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(DebugRenderer.class)
abstract class ZoneFeedbackMixin {
	//? if >=1.21.11 {
	@Inject(method = "emitGizmos", at = @At("HEAD"))
	private void litweb$zone(CallbackInfo ci) {
		var frame = ZoneFeedback.frame();
		if (frame == null) return;
		if (frame.outline()) Gizmos.cuboid(frame.bounds().inflate(0.005), GizmoStyle.stroke(0x68FFCA55, 1.5f));
		if (frame.phase() < 1) {
			int alpha = Math.min(255, (int) ((1 - frame.phase()) * 1020)) << 24;
			for (int i = 0; i < 8; i++) {
				var corner = frame.particle(i);
				Gizmos.point(corner, alpha | 0x30200E, 14);
				Gizmos.point(corner, alpha | 0xFFCA35, 10);
			}
		}
	}
	//?} else {
	/*@Inject(method = "render", at = @At("HEAD"))
	private void litweb$zone(PoseStack poses,
		//? if >=1.21.2
		net.minecraft.client.renderer.culling.Frustum frustum,
		MultiBufferSource.BufferSource buffers, double x, double y, double z,
		//? if >=1.21.9
		boolean late,
		CallbackInfo ci) {
		//? if >=1.21.9
		if (late) return;
		var frame = ZoneFeedback.frame();
		if (frame == null) return;
		if (frame.phase() < 1) {
			float alpha = Math.min(1, (1 - frame.phase()) * 4);
			AABB[] corners = new AABB[8];
			for (int i = 0; i < corners.length; i++) {
				corners[i] = AABB.ofSize(frame.particle(i), 0.14, 0.14, 0.14).move(-x, -y, -z);
				DebugRenderer.renderFilledBox(poses, buffers, corners[i], 1, 0.79f, 0.21f, alpha);
			}
			for (AABB corner : corners) litweb$box(poses, buffers, corner, 0.19f, 0.13f, 0.05f, alpha);
		}
		if (frame.outline()) litweb$box(poses, buffers, frame.bounds().inflate(0.005).move(-x, -y, -z), 1, 0.79f, 0.33f, 0.40f);
	}

	private static void litweb$box(PoseStack poses, MultiBufferSource buffers, AABB box, float r, float g, float b, float alpha) {
		var lines = buffers.getBuffer(RenderType.lines());
		//? if >=1.21.9 {
		net.minecraft.client.renderer.ShapeRenderer.renderLineBox(poses.last(), lines, box, r, g, b, alpha);
		//?} elif >=1.21.2 {
		/^net.minecraft.client.renderer.ShapeRenderer.renderLineBox(poses, lines, box, r, g, b, alpha);
		^///?} else
		//net.minecraft.client.renderer.LevelRenderer.renderLineBox(poses, lines, box, r, g, b, alpha);
	}
	*///?}
}
