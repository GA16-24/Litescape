package dev.ga16.litweb.test.mixin;

import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
//? if >=26.3 {
import dev.ga16.litweb.test.EndToEndTest.FarmPacing;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
//?}

@Mixin(Minecraft.class)
abstract class FarmPacingMixin {
	//? if >=26.3 {
	// Fabric synchronizes the integrated server with the client and allows at most one tick per frame.
	// During the farm's sprints let each frame advance a tick instead of waiting 50 ms.
	@Inject(method = "getTickTargetMillis", at = @At("RETURN"), cancellable = true)
	private void paceFarm(float normal, CallbackInfoReturnable<Float> result) {
		if (FarmPacing.active()) result.setReturnValue(1F);
	}
	//?}
}
