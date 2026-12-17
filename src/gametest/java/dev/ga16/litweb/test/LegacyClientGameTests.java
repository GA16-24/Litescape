package dev.ga16.litweb.test;

import net.fabricmc.api.ClientModInitializer;
//? if >=1.21.4 && <26.2 {
/*import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.impl.client.gametest.threading.NetworkSynchronizer;
*///?}

/** Before 1.21.4 we run EndToEndTest ourselves. Later versions use Fabric's client game tests. */
public class LegacyClientGameTests implements ClientModInitializer {
	@Override
	public void onInitializeClient() {
		//? if <1.21.4
		//if (System.getProperty("fabric.client.gametest") != null) dev.ga16.litweb.test.legacy.ClientGameTests.start(new EndToEndTest());
		//? if >=1.21.4 && <26.2 {
		/*if (System.getProperty("fabric.client.gametest") == null) return;
		// Fabric resets on disconnect, but the last server tick can still send chunks to the closed client.
		ServerLifecycleEvents.SERVER_STOPPED.register(server -> {
			if (server.isSingleplayer()) NetworkSynchronizer.CLIENTBOUND.reset();
		});
		*///?}
	}
}
