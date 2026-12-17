package dev.ga16.litweb;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.concurrent.CompletableFuture;
import net.minecraft.server.MinecraftServer;
import org.jspecify.annotations.Nullable;

final class LiveTransport {
	final String origin, credentialHash;
	private final String key;
	private final HttpClient client;

	LiveTransport(MinecraftServer server, String origin, Path config) throws IOException {
		this.origin = origin;
		URI uri = URI.create(origin);
		boolean local = "127.0.0.1".equals(server.getLocalIp()) && "127.0.0.1".equals(uri.getHost());
		if (uri.getHost() == null || uri.getUserInfo() != null || !origin.equals(uri.getScheme() + "://" + uri.getRawAuthority())
			|| !("https".equals(uri.getScheme()) || local && "http".equals(uri.getScheme())))
			throw new IOException("Set live-origin to an HTTPS origin without a path.");
		if (!server.usesAuthentication() && !local) throw new IOException("Live publishing requires online mode.");
		key = Files.readString(config.resolve("litweb-live.key")).strip();
		if (!key.matches("[a-zA-Z0-9_-]{32,128}")) throw new IOException("Invalid publisher key.");
		try {
			credentialHash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8)));
		} catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
		client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
	}

	CompletableFuture<Integer> send(String id, String method, @Nullable String body) {
		HttpRequest request = HttpRequest.newBuilder(URI.create(origin + "/api/live/" + id))
			.header("Authorization", "Bearer " + key).header("Content-Type", "application/json")
			.timeout(Duration.ofSeconds(12)).method(method, body == null ? HttpRequest.BodyPublishers.noBody()
				: HttpRequest.BodyPublishers.ofString(body)).build();
		return client.sendAsync(request, HttpResponse.BodyHandlers.discarding()).thenApply(HttpResponse::statusCode)
			.completeOnTimeout(0, 15, java.util.concurrent.TimeUnit.SECONDS).exceptionally(error -> 0);
	}

	void shutdown() {
		client.shutdownNow();
	}
}
