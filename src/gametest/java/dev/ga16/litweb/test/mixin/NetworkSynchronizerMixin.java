package dev.ga16.litweb.test.mixin;

import com.google.common.collect.ConcurrentHashMultiset;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.locks.Condition;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

// Only Fabric's 1.21.4 through 26.1.x test modules have this synchronizer.
@Pseudo
@Mixin(targets = "net.fabricmc.fabric.impl.client.gametest.threading.NetworkSynchronizer", remap = false)
abstract class NetworkSynchronizerMixin {
	@Shadow @Final private AtomicInteger inFlightPackets;
	@Shadow @Final private ConcurrentHashMultiset<?> mainThreadPacketHandlers;

	// Fabric checks before locking. Recheck under its lock in case Netty already signalled (#320).
	@Redirect(method = "waitForPacketHandlers", at = @At(value = "INVOKE", target = "Ljava/util/concurrent/locks/Condition;await(JLjava/util/concurrent/TimeUnit;)Z"))
	private boolean awaitPacket(Condition condition, long timeout, TimeUnit unit) throws InterruptedException {
		return inFlightPackets.get() == 0 || !mainThreadPacketHandlers.isEmpty() || condition.await(timeout, unit);
	}
}
