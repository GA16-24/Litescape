package dev.ga16.litweb.client;

import com.mojang.blaze3d.platform.InputConstants;
import com.mojang.brigadier.builder.LiteralArgumentBuilder;
import dev.ga16.litweb.LitWeb;
import dev.ga16.litweb.Net.Reply;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
//? if >=26.1 {
import net.fabricmc.fabric.api.client.command.v2.ClientCommands;
//?} else
//import net.fabricmc.fabric.api.client.command.v2.ClientCommandManager;
import net.fabricmc.fabric.api.client.command.v2.FabricClientCommandSource;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
//? if >=26.1 {
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
//?} else
//import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayNetworking;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.ChatFormatting;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.ClickEvent;
import net.minecraft.network.chat.Component;
//? if >=1.21.9 {
import net.minecraft.resources.Identifier;
//?}
//? if >=26.3 {
import com.mojang.blaze3d.Blaze3D;
//?} else {
/*import net.minecraft.util.Util;
*///?}
import org.jspecify.annotations.Nullable;

public final class LitWebClient implements ClientModInitializer {
	private boolean announced;
	/** Exists once the desktop app has connected on this machine, so the game opens the app instead of a browser tab. */
	static final Path APP_MARKER = FabricLoader.getInstance().getConfigDir().resolve("litweb-desktop-app");
	static final long APP_TIMEOUT_MS = 10_000L;
	private static final AtomicLong appPings = new AtomicLong();
	private static final AtomicLong openSeq = new AtomicLong();
	static volatile Consumer<URI> uriOpener = LitWebClient::openPlatformUri;
	static volatile long fallbackDelayMs = APP_TIMEOUT_MS;
	static @Nullable KeyMapping openKey;

	/** The web app URL, or null when the viewer is disabled. */
	public static @Nullable String url() {
		return WebServer.port == 0 ? null : WebServer.url();
	}

	@Override
	public void onInitializeClient() {
		//? if >=26.3 {
		BlockTable.init(); // for the desktop app, which needs it with or without Litematica
		//?}
		if (!Schematics.LITEMATICA && !Schematics.BUILDPRINT) {
			LitWeb.LOG.warn("Neither Litematica nor BuildPrint is installed; the web viewer is disabled on this client");
			return;
		}
		MaterialHud.init();
		WebServer.start();
		registerKeys();
		ClientTickEvents.END_CLIENT_TICK.register(mc -> {
			boolean triggered = false;
			while (openKey != null && openKey.consumeClick()) triggered = true;
			if (!triggered || mc.player == null) return;
			Component message = openViewer(false);
			sendMessage(mc, message != null ? message : Component.translatable("litweb.command.not_running").withStyle(ChatFormatting.RED));
		});
		ClientCommandRegistrationCallback.EVENT.register((dispatcher, registries) -> dispatcher.register(
			literal("litweb")
				.executes(ctx -> runCommand(ctx.getSource(), false))
				.then(literal("browser").executes(ctx -> runCommand(ctx.getSource(), true)))));
		ClientPlayConnectionEvents.JOIN.register((handler, sender, mc) -> {
			if (WebServer.port != 0 && Bridge.serverMod()) Bridge.refreshList();
			if (!announced && mc.player != null) {
				announced = true;
				Component message = WebServer.port == 0
					? Component.translatable("litweb.command.not_running").withStyle(ChatFormatting.RED)
					: Component.literal("Litescape: ")
						.append(Component.literal(WebServer.url()).withStyle(s -> s.withClickEvent(runLitweb()).withColor(ChatFormatting.AQUA).withUnderlined(true)))
						.append(Component.translatable("litweb.chat.or_command").withStyle(ChatFormatting.GRAY));
				sendMessage(mc, message);
			}
		});
		if (WebServer.port == 0) return;
		Phone.startup();
		ClientLifecycleEvents.CLIENT_STOPPING.register(mc -> WebServer.stop());
		ClientPlayNetworking.registerGlobalReceiver(Reply.TYPE, (reply, ctx) -> Bridge.onReply(reply));
		ClientPlayConnectionEvents.DISCONNECT.register((handler, mc) -> {
			Bridge.reset();
			WebServer.regionRead = null;
		});
	}

	/** Called for each request from the desktop app, which polls every 2 seconds while it runs. */
	static void appSeen() {
		appPings.incrementAndGet();
		if (Files.notExists(APP_MARKER)) try {
			Files.createFile(APP_MARKER);
		} catch (IOException e) {
			LitWeb.LOG.warn("Could not remember the desktop app", e);
		}
	}

	static URI appUri(int port) {
		return URI.create("litescape://open?port=" + port);
	}

	/** Opens the desktop app unless forceBrowser is set or no marker exists. Returns feedback, or null when stopped. */
	static @Nullable Component openViewer(boolean forceBrowser) {
		int port = WebServer.port;
		if (port == 0) return null;
		long attempt = openSeq.incrementAndGet();
		URI web = URI.create("http://127.0.0.1:" + port + "/");
		if (forceBrowser || Files.notExists(APP_MARKER)) {
			uriOpener.accept(web);
			return Component.translatable("litweb.command.opened", web.toString());
		}
		long pings = appPings.get();
		uriOpener.accept(appUri(port));
		// If the app never connects (uninstalled, or the link isn't registered), forget it and use the browser.
		CompletableFuture.delayedExecutor(fallbackDelayMs, TimeUnit.MILLISECONDS).execute(() -> {
			if (openSeq.get() != attempt || appPings.get() != pings || WebServer.port != port) return;
			try {
				Files.deleteIfExists(APP_MARKER);
			} catch (IOException e) {
				LitWeb.LOG.warn("Could not forget the desktop app", e);
			}
			uriOpener.accept(web);
			Minecraft mc = Minecraft.getInstance();
			if (mc != null) mc.execute(() -> sendMessage(mc, Component.translatable("litweb.command.app_fallback", web.toString())));
		});
		return Component.translatable("litweb.command.opening_app");
	}

	private static int runCommand(FabricClientCommandSource source, boolean forceBrowser) {
		Component message = openViewer(forceBrowser);
		if (message == null) {
			source.sendError(Component.translatable("litweb.command.not_running"));
			return 0;
		}
		source.sendFeedback(message);
		return 1;
	}

	private static LiteralArgumentBuilder<FabricClientCommandSource> literal(String name) {
		//? if >=26.1 {
		return ClientCommands.literal(name);
		//?} else
		//return ClientCommandManager.literal(name);
	}

	private static void registerKeys() {
		//? if >=1.21.9 {
		var category = KeyMapping.Category.register(Identifier.fromNamespaceAndPath("litweb", "litescape"));
		//?} else
		//var category = "key.category.litweb.litescape";
		openKey = register(new KeyMapping("key.litweb.open", InputConstants.UNKNOWN.getValue(), category));
		// BuildPrint binds K to focus the held block.
		int replayKey = Schematics.BUILDPRINT ? InputConstants.KEY_Y : InputConstants.KEY_K;
		var replay = register(new KeyMapping("key.litweb.zone_replay", replayKey, category));
		var outline = register(new KeyMapping("key.litweb.zone_outline", InputConstants.UNKNOWN.getValue(), category));
		ClientTickEvents.END_CLIENT_TICK.register(mc -> ZoneFeedback.tick(mc, replay, outline));
		ClientPlayConnectionEvents.DISCONNECT.register((handler, mc) -> ZoneFeedback.reset());
	}

	private static KeyMapping register(KeyMapping mapping) {
		//? if >=26.1 {
		return KeyMappingHelper.registerKeyMapping(mapping);
		//?} else
		//return KeyBindingHelper.registerKeyBinding(mapping);
	}

	private static void sendMessage(Minecraft mc, Component message) {
		if (mc.player == null) return;
		//? if >=26.1 {
		mc.player.sendSystemMessage(message);
		//?} else
		//mc.player.displayClientMessage(message, false);
	}

	private static ClickEvent runLitweb() {
		//? if >=1.21.5 {
		return new ClickEvent.RunCommand("litweb");
		//?} else
		//return new ClickEvent(ClickEvent.Action.RUN_COMMAND, "/litweb");
	}

	private static void openPlatformUri(URI uri) {
		//? if >=26.3 {
		Blaze3D.openUri(uri);
		//?} else {
		/*Util.getPlatform().openUri(uri);
		*///?}
	}
}
