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
		if (frame.outline()) Gizmos.cuboid(frame.bounds().inflate(0.005), GizmoStyle.stroke(0x685BDBCA, 1.5f));
		if (frame.phase() < 1) {
			int alpha = Math.min(255, (int) ((1 - frame.phase()) * 1020));
			for (int i = 0; i < 8; i++) Gizmos.point(frame.particle(i), alpha << 24 | 0x91FFEA, 6);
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
		if (frame.outline()) litweb$box(poses, buffers, frame.bounds().inflate(0.005).move(-x, -y, -z), 0.40f);
		if (frame.phase() < 1) {
			float alpha = Math.min(1, (1 - frame.phase()) * 4);
			for (int i = 0; i < 8; i++) litweb$box(poses, buffers, AABB.ofSize(frame.particle(i), 0.065, 0.065, 0.065).move(-x, -y, -z), alpha);
		}
	}

	private static void litweb$box(PoseStack poses, MultiBufferSource buffers, AABB box, float alpha) {
		var lines = buffers.getBuffer(RenderType.lines());
		//? if >=1.21.9 {
		net.minecraft.client.renderer.ShapeRenderer.renderLineBox(poses.last(), lines, box, 0.36f, 0.86f, 0.79f, alpha);
		//?} elif >=1.21.2 {
		/^net.minecraft.client.renderer.ShapeRenderer.renderLineBox(poses, lines, box, 0.36f, 0.86f, 0.79f, alpha);
		^///?} else
		//net.minecraft.client.renderer.LevelRenderer.renderLineBox(poses, lines, box, 0.36f, 0.86f, 0.79f, alpha);
	}
	*///?}
}
