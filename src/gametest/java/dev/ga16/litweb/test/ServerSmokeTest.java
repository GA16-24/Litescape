package dev.ga16.litweb.test;

import java.io.IOException;
import java.nio.file.Files;
import net.fabricmc.api.DedicatedServerModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.loader.api.FabricLoader;

/**
 * With -Dlitweb.serverSmokeTest=true, checks that the dedicated server starts with the mod and that the mod stops it once
 * the desktop app that started it is gone, leaving a marker the build checks. The build passes the app's flags with
 * -Dlitweb.appPid set to a process that isn't the server's parent, which is what the server sees after the app died.
 */
public class ServerSmokeTest implements DedicatedServerModInitializer {
	private static boolean started;

	@Override
	public void onInitializeServer() {
		if (!Boolean.getBoolean("litweb.serverSmokeTest")) return;
		ServerLifecycleEvents.SERVER_STARTED.register(server -> {
			if (!FabricLoader.getInstance().isModLoaded("litweb")) throw new IllegalStateException("litweb is not loaded");
			started = true;
		});
		// After the world is saved. Nothing else stops this server, so if the mod doesn't, the build times out.
		ServerLifecycleEvents.SERVER_STOPPED.register(server -> {
			if (!started) return;
			try {
				Files.writeString(FabricLoader.getInstance().getGameDir().resolve("litweb-server-ok"), "");
			} catch (IOException e) {
				throw new RuntimeException(e);
			}
		});
	}
}
