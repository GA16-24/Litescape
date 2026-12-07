package dev.ga16.litweb.client;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import dev.ga16.litweb.LitWeb;
import java.io.IOException;
import java.net.BindException;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import net.fabricmc.loader.api.FabricLoader;
import org.jspecify.annotations.Nullable;

/**
 * Phone and tablet access: a second listener on this computer's private network address, off until the player turns
 * it on from the computer. Every request on it needs the pairing secret, and it can only read.
 */
public final class Phone {
	/** Wrong pairing secrets before access turns itself off. */
	static final int MAX_WRONG = 10;
	/** The only API routes a paired device may call, all with GET. The page's own files are allowed too. */
	private static final Set<String> READ = Set.of("/api/state", "/api/view", "/api/changes", "/api/status", "/api/portals", "/api/players", "/api/skin", "/api/blocks", "/api/block", "/api/names");
	private static final String COOKIE = "litescape";
	/** Exists while the player wants access to stay on when Minecraft restarts. */
	private static final Path KEEP = FabricLoader.getInstance().getConfigDir().resolve("litweb-phone-keep-on");
	private static final SecureRandom RANDOM = new SecureRandom();

	/** id tells an old pairing from a wrong guess, so a phone paired before the last turn-off isn't counted as one. */
	private record Session(HttpServer server, ExecutorService pool, String host, String id, byte[] secret,
		Map<String, Long> devices, AtomicInteger wrong) {}

	private static volatile @Nullable Session session;
	/** Why access turned itself off, for Settings; null after the player turns it on or off. */
	private static volatile @Nullable String stopped;

	/** Turns access on (a no-op if it is) with a new secret. Returns false when this computer has no private address. */
	static synchronized boolean on(boolean keep) throws IOException {
		if (session == null) {
			InetAddress addr = lanAddress();
			if (addr == null) return false;
			HttpServer server;
			try {
				server = HttpServer.create(new InetSocketAddress(addr, WebServer.port), 0);
			} catch (BindException e) {
				server = HttpServer.create(new InetSocketAddress(addr, 0), 0);
			}
			ExecutorService pool = Executors.newFixedThreadPool(4, r -> {
				Thread t = new Thread(r, "litweb-phone");
				t.setDaemon(true);
				return t;
			});
			server.setExecutor(pool);
			server.createContext("/", WebServer::handle);
			byte[] secret = new byte[32];
			RANDOM.nextBytes(secret);
			byte[] id = new byte[4];
			RANDOM.nextBytes(id);
			String host = addr.getHostAddress() + ":" + server.getAddress().getPort();
			session = new Session(server, pool, host, HexFormat.of().formatHex(id),
				Base64.getUrlEncoder().withoutPadding().encode(secret), new ConcurrentHashMap<>(), new AtomicInteger());
			server.start();
			LitWeb.LOG.info("Phone access on at http://{}/", host); // never the secret
		}
		stopped = null;
		keep(keep);
		return true;
	}

	/** Turns access off at once. why: null when the player did it, else the reason Settings shows. */
	static synchronized void off(@Nullable String why) {
		stopped = why;
		keep(false);
		stop();
	}

	/** Closes the listener and forgets the secret, but keeps "keep on" for the next start. */
	static synchronized void stop() {
		Session s = session;
		if (s == null) return;
		session = null;
		s.server.stop(0);
		LitWeb.LOG.info("Phone access off");
		s.pool.shutdownNow(); // last: after a lockout this interrupts the thread running it
	}

	/** On at startup if the player chose to keep it on; it pairs with a new secret, so phones scan again. */
	static void startup() {
		if (Files.exists(KEEP)) try {
			if (!on(true)) LitWeb.LOG.warn("Phone access is set to stay on, but this computer has no local network address");
		} catch (IOException e) {
			LitWeb.LOG.warn("Could not turn phone access on", e);
		}
	}

	private static void keep(boolean keep) {
		try {
			if (!keep) Files.deleteIfExists(KEEP);
			else if (Files.notExists(KEEP)) Files.createFile(KEEP);
		} catch (IOException e) {
			LitWeb.LOG.warn("Could not save the phone access setting", e);
		}
	}

	/** For Settings on the computer only: whether it's on, the pairing link and the devices that used it. */
	static synchronized JsonObject json() {
		Session s = session;
		JsonObject o = new JsonObject();
		o.addProperty("on", s != null);
		o.addProperty("keep", Files.exists(KEEP));
		if (stopped != null) o.addProperty("stopped", stopped);
		if (s == null) return o;
		o.addProperty("address", s.host);
		o.addProperty("url", "http://" + s.host + "/?pair=" + s.id + "." + new String(s.secret, StandardCharsets.US_ASCII));
		JsonArray devices = new JsonArray();
		s.devices.forEach((addr, seen) -> {
			JsonObject d = new JsonObject();
			d.addProperty("address", addr);
			d.addProperty("seen", seen);
			devices.add(d);
		});
		o.add("devices", devices);
		return o;
	}

	/** Whether this request came in on a phone listener rather than the computer's own. */
	static boolean isPhone(HttpExchange ex) {
		return ex.getHttpContext().getServer() != WebServer.server;
	}

	/**
	 * Checks a request from a phone listener. Returns true when it may go on to the normal handler; otherwise the
	 * response has been sent. The secret comes from the QR link's ?pair= on the page itself, else from the cookie.
	 */
	static boolean admit(HttpExchange ex, String path) throws IOException {
		Session s = session;
		// A listener that was just turned off can still be finishing a request.
		if (s == null || ex.getHttpContext().getServer() != s.server) return deny(ex, 403, "Phone access is off");
		InetAddress from = ex.getRemoteAddress().getAddress();
		if (!localNetwork(from)) return deny(ex, 403, "Forbidden");
		String origin = ex.getRequestHeaders().getFirst("Origin");
		// Blocks DNS rebinding (Host) and cross-site requests (Origin), as on the computer's own listener.
		if (!s.host.equals(ex.getRequestHeaders().getFirst("Host")) || origin != null && !origin.equals("http://" + s.host))
			return deny(ex, 403, "Forbidden");
		if (!ex.getRequestMethod().equals("GET")) return deny(ex, 403, "A paired device can only look");
		String pair = null;
		if (path.equals("/")) try {
			pair = WebServer.query(ex.getRequestURI().getRawQuery()).get("pair");
		} catch (IllegalArgumentException e) {
			// a malformed query is no pairing
		}
		boolean fromLink = pair != null;
		String given = fromLink ? pair : cookie(ex.getRequestHeaders().getFirst("Cookie"));
		int dot = given == null ? -1 : given.indexOf('.');
		if (dot < 0 || !given.substring(0, dot).equals(s.id)) return deny(ex, 401, "Scan the QR code in Litescape's Settings on your computer");
		if (!MessageDigest.isEqual(given.substring(dot + 1).getBytes(StandardCharsets.US_ASCII), s.secret)) {
			int n = s.wrong.incrementAndGet();
			try {
				deny(ex, 403, "Wrong pairing code");
			} finally { // a guesser who drops the connection before the reply still counts
				if (n >= MAX_WRONG) synchronized (Phone.class) {
					if (session == s) {
						LitWeb.LOG.warn("Phone access turned off after {} wrong pairing codes, the last from {}", n, from.getHostAddress());
						off("guesses");
					}
				}
			}
			return false;
		}
		// Only the page's own files, textures and the read routes; anything added later stays off until listed here.
		boolean page = READ.contains(path) || path.equals("/") || path.startsWith("/tex/") || !path.contains("..") && WebServer.class.getResource("/web" + path) != null;
		if (!page) return deny(ex, 403, "A paired device can only look");
		s.devices.put(from.getHostAddress(), System.currentTimeMillis());
		if (fromLink) {
			// The secret moves from the link to a cookie that page scripts can't read, and leaves the address bar.
			ex.getResponseHeaders().set("Set-Cookie", COOKIE + "=" + given + "; Path=/; HttpOnly; SameSite=Strict");
			ex.getResponseHeaders().set("Location", "/");
			ex.getResponseHeaders().set("Referrer-Policy", "no-referrer");
			ex.getResponseHeaders().set("Cache-Control", "no-store");
			ex.sendResponseHeaders(303, -1);
			return false;
		}
		return true;
	}

	private static @Nullable String cookie(@Nullable String header) {
		if (header == null) return null;
		for (String part : header.split(";")) {
			String kv = part.strip();
			if (kv.startsWith(COOKIE + "=")) return kv.substring(COOKIE.length() + 1);
		}
		return null;
	}

	private static boolean deny(HttpExchange ex, int code, String message) throws IOException {
		byte[] body = message.getBytes(StandardCharsets.UTF_8);
		ex.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
		ex.getResponseHeaders().set("Cache-Control", "no-store");
		ex.sendResponseHeaders(code, body.length);
		try (java.io.OutputStream out = ex.getResponseBody()) {
			out.write(body); // sent before a lockout closes the listener
		}
		return false;
	}

	/** Private (10/8, 172.16/12, 192.168/16, fc00::/7) or link-local: the only clients a phone listener answers. */
	public static boolean localNetwork(InetAddress a) {
		if (a instanceof Inet6Address) return a.isLinkLocalAddress() || (a.getAddress()[0] & 0xfe) == 0xfc;
		return a.isSiteLocalAddress() || a.isLinkLocalAddress();
	}

	/** This computer's private IPv4 address: the one its default route uses, else the first on a real interface. */
	public static @Nullable InetAddress lanAddress() {
		// Connecting a UDP socket sends nothing; it only picks the route.
		try (DatagramSocket probe = new DatagramSocket()) {
			// The SocketAddress overload throws IOException; the other one throws UncheckedIOException with no route.
			probe.connect(new InetSocketAddress(InetAddress.getByAddress(new byte[] {8, 8, 8, 8}), 53));
			InetAddress a = probe.getLocalAddress();
			// A full-tunnel VPN owns the default route with a private address too; a phone on Wi-Fi can't reach that.
			if (a instanceof Inet4Address && a.isSiteLocalAddress() && lan(NetworkInterface.getByInetAddress(a))) return a;
		} catch (IOException e) {
			// no default route; look at the interfaces
		}
		try {
			var all = NetworkInterface.getNetworkInterfaces(); // null when the computer has none
			if (all != null) for (NetworkInterface n : java.util.Collections.list(all)) {
				if (!lan(n)) continue;
				for (InetAddress a : java.util.Collections.list(n.getInetAddresses()))
					if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a;
			}
		} catch (IOException e) {
			LitWeb.LOG.debug("Could not list network interfaces", e);
		}
		return null;
	}

	/** A real network card: not loopback, a VPN tunnel (point-to-point) or a virtual sub-interface. */
	private static boolean lan(@Nullable NetworkInterface n) throws IOException {
		return n != null && n.isUp() && !n.isLoopback() && !n.isVirtual() && !n.isPointToPoint();
	}

	private Phone() {}
}
