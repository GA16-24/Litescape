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
		var edges = frame.edges();
		int shadow = Math.round(150 * frame.emphasis());
		if (shadow > 0) Gizmos.cuboid(edges, GizmoStyle.stroke(shadow << 24 | 0x211B13, 3.5f));
		Gizmos.cuboid(edges, GizmoStyle.stroke(Math.round(255 * frame.opacity()) << 24 | 0xFFDA79, 1.75f));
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
		AABB box = frame.edges().move(-x, -y, -z);
		float alpha = frame.opacity();
		var lines = buffers.getBuffer(RenderType.lines());
		//? if >=1.21.9 {
		net.minecraft.client.renderer.ShapeRenderer.renderLineBox(poses.last(), lines, box, 1, 0.855f, 0.475f, alpha);
		//?} elif >=1.21.2 {
		/^net.minecraft.client.renderer.ShapeRenderer.renderLineBox(poses, lines, box, 1, 0.855f, 0.475f, alpha);
		^///?} else
		//net.minecraft.client.renderer.LevelRenderer.renderLineBox(poses, lines, box, 1, 0.855f, 0.475f, alpha);
	}
	*///?}
}
