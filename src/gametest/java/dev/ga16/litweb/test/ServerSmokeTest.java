package dev.ga16.litweb.test;

import java.io.IOException;
import java.nio.file.Files;
import net.fabricmc.api.DedicatedServerModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.loader.api.FabricLoader;

/** With -Dlitweb.serverSmokeTest=true, checks the dedicated server starts with the mod and stops, leaving a marker the
 * build checks. On the desktop app's line the build also passes -Dlitweb.appPid naming a non-ancestor, as after the app
 * died, so the mod must stop the server itself (Farm.java). */
public class ServerSmokeTest implements DedicatedServerModInitializer {
	private static boolean started;

	@Override
	public void onInitializeServer() {
		//? if >=26.3 {
		if (Boolean.getBoolean("litweb.farmTrial")) new FarmTrial().register();
		//?}
		if (!Boolean.getBoolean("litweb.serverSmokeTest")) return;
		ServerLifecycleEvents.SERVER_STARTED.register(server -> {
			if (!FabricLoader.getInstance().isModLoaded("litweb")) throw new IllegalStateException("litweb is not loaded");
			var dispatcher = server.getCommands().getDispatcher();
			var console = server.createCommandSourceStack();
			for (String prefix : new String[] {"litescape ", "litescape live "}) {
				var options = dispatcher.getCompletionSuggestions(dispatcher.parse(prefix, console)).join().getList()
					.stream().map(s -> s.getText()).toList();
				if (!options.contains("help") || !options.contains("--help"))
					throw new AssertionError("Missing console help under " + prefix + options);
			}
			server.getCommands().performPrefixedCommand(console, "litescape --help");
			started = true;
			if (System.getProperty("litweb.appPid") == null) server.halt(false);
		});
		// After the world is saved. With the app's flags nothing else stops this server, so if the mod doesn't, the build times out.
		ServerLifecycleEvents.SERVER_STOPPED.register(stopped -> {
			if (!started) return;
			try {
				Files.writeString(FabricLoader.getInstance().getGameDir().resolve("litweb-server-ok"), "");
			} catch (IOException e) {
				throw new RuntimeException(e);
			}
		});
	}
}
