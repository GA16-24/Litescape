package dev.ga16.litweb.client;

import com.google.gson.JsonParser;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;

public final class HandoffChecks {
	/** Simulate a listing from a different registry or a server without grouping hashes. Client thread. */
	public static String listingHash(String id, String hash) {
		var list = JsonParser.parseString(Bridge.sharedJson).getAsJsonArray();
		for (var entry : list) {
			var share = entry.getAsJsonObject();
			if (!share.get("id").getAsString().equals(id)) continue;
			var old = share.remove("hash");
			if (!hash.isEmpty()) share.addProperty("hash", hash);
			Bridge.sharedJson = list.toString();
			if (hash.isEmpty()) {
				var plan = Servers.plan("", id);
				byte[] first = {1}, second = {2}, third = {3};
				if (plan == null || plan.revision(first, plan.dim(), second).equals(plan.revision(first, plan.dim(), third)))
					throw new AssertionError("a hashless revision must include the displayed copy");
			}
			return old == null ? "" : old.getAsString();
		}
		throw new AssertionError("share missing");
	}

	public static void verify(Minecraft mc) {
		if (LitWebClient.openKey == null || !Arrays.asList(mc.options.keyMappings).contains(LitWebClient.openKey))
			throw new AssertionError("Open Litescape keybind not registered");
		if (!LitWebClient.openKey.isUnbound())
			throw new AssertionError("Open Litescape keybind should be unbound by default");
		checkText("key.litweb.open", "Open Litescape");
		checkText("key.category.litweb.litescape", "Litescape");
		String notRunning = Component.translatable("litweb.command.not_running").getString();
		if (notRunning.equals("litweb.command.not_running")) throw new AssertionError("Missing not_running translation");
		String fallback = Component.translatable("litweb.command.app_fallback", "http://127.0.0.1:8723/").getString();
		if (!fallback.contains("http://127.0.0.1:8723/")) throw new AssertionError("Bad app_fallback translation: " + fallback);

		int savedPort = WebServer.port;
		var savedOpener = LitWebClient.uriOpener;
		long savedDelay = LitWebClient.fallbackDelayMs;
		boolean hadMarker = Files.exists(LitWebClient.APP_MARKER);
		List<URI> opened = new CopyOnWriteArrayList<>();
		try {
			LitWebClient.uriOpener = opened::add;
			LitWebClient.fallbackDelayMs = 40L;
			URI web = URI.create("http://127.0.0.1:" + savedPort + "/");
			URI app = URI.create("litescape://open?port=" + savedPort);

			Files.deleteIfExists(LitWebClient.APP_MARKER);
			Component first = LitWebClient.openViewer(false);
			if (first == null || !opened.equals(List.of(web))) throw new AssertionError("Without marker should open browser: " + opened);

			// With a marker, /litweb opens the exact client port and an app ping cancels the fallback.
			opened.clear();
			LitWebClient.appSeen();
			if (Files.notExists(LitWebClient.APP_MARKER)) throw new AssertionError("appSeen did not create marker");
			Component second = LitWebClient.openViewer(false);
			if (second == null || !opened.equals(List.of(app))) throw new AssertionError("With marker should open exact port URI: " + opened);
			LitWebClient.appSeen();
			sleep(100);
			if (!opened.equals(List.of(app)) || Files.notExists(LitWebClient.APP_MARKER))
				throw new AssertionError("App ping did not cancel stale-marker fallback: " + opened);

			// /litweb browser forces the browser without removing the marker and cancels any pending fallback.
			opened.clear();
			LitWebClient.openViewer(false);
			Component forced = LitWebClient.openViewer(true);
			sleep(100);
			if (forced == null || !opened.equals(List.of(app, web)) || Files.notExists(LitWebClient.APP_MARKER))
				throw new AssertionError("/litweb browser failed or triggered duplicate fallback: " + opened);

			// Without a new ping, stale-marker fallback deletes the marker and opens the browser.
			opened.clear();
			LitWebClient.openViewer(false);
			long deadline = System.nanoTime() + 1_000_000_000L;
			while ((opened.size() < 2 || Files.exists(LitWebClient.APP_MARKER)) && System.nanoTime() < deadline) sleep(10);
			if (!opened.equals(List.of(app, web)) || Files.exists(LitWebClient.APP_MARKER))
				throw new AssertionError("Stale-marker fallback did not recover: " + opened);

			// When the local server is not running (port == 0), handoff refuses cleanly without opening a URI.
			opened.clear();
			WebServer.port = 0;
			if (LitWebClient.url() != null || LitWebClient.openViewer(false) != null || LitWebClient.openViewer(true) != null || !opened.isEmpty())
				throw new AssertionError("port == 0 should report stopped and open nothing: " + opened);
		} catch (IOException e) {
			throw new RuntimeException(e);
		} finally {
			WebServer.port = savedPort;
			LitWebClient.uriOpener = savedOpener;
			LitWebClient.fallbackDelayMs = savedDelay;
			try {
				if (hadMarker && Files.notExists(LitWebClient.APP_MARKER)) Files.createFile(LitWebClient.APP_MARKER);
				else if (!hadMarker) Files.deleteIfExists(LitWebClient.APP_MARKER);
			} catch (IOException e) {
				throw new RuntimeException(e);
			}
		}
	}

	private static void checkText(String key, String expected) {
		String actual = Component.translatable(key).getString();
		if (!actual.equals(expected)) throw new AssertionError(key + " was " + actual + ", expected " + expected);
	}

	private static void sleep(long ms) {
		try {
			Thread.sleep(ms);
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		}
	}
}
