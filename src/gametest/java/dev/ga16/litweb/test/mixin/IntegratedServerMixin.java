package dev.ga16.litweb.test.mixin;

import net.minecraft.client.server.IntegratedServer;
import org.spongepowered.asm.mixin.Mixin;
//? if >=26.1 && <26.3 {
/*import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;
*///?}

@Mixin(IntegratedServer.class)
abstract class IntegratedServerMixin {
	//? if >=26.1 && <26.3 {
	/*// FabricMC/fabric-api#5656: the server can be waiting for the client to finish this tick.
	@Redirect(method = "halt", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/server/IntegratedServer;executeBlocking(Ljava/lang/Runnable;)V"))
	private void removeGuests(IntegratedServer server, Runnable remove) {
		if (server.isSameThread()) server.executeBlocking(remove);
		else if (!server.isStopped()) server.execute(remove);
	}
	*///?}
}
