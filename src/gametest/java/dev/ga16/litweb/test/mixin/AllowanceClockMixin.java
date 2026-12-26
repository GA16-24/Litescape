package dev.ga16.litweb.test.mixin;

import dev.ga16.litweb.LitWeb;
import dev.ga16.litweb.test.ServerLimits;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

@Mixin(value = LitWeb.class, remap = false)
abstract class AllowanceClockMixin {
	@Redirect(method = "allowance", at = @At(value = "INVOKE", target = "Ljava/lang/System;currentTimeMillis()J"))
	private long allowanceTime() {
		return ServerLimits.allowanceTime();
	}
}
