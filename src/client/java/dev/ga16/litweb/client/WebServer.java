package dev.ga16.litweb.client;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import dev.ga16.litweb.LitWeb;
import dev.ga16.litweb.Net;
import dev.ga16.litweb.Volume;
import dev.ga16.litweb.client.shaders.ShaderApi;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.BindException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import java.util.zip.DeflaterOutputStream;
import java.util.zip.GZIPOutputStream;
import java.util.zip.InflaterInputStream;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.BlockPos;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.biome.Biome;
import net.minecraft.world.level.block.state.BlockState;
import org.jspecify.annotations.Nullable;

/** Local HTTP server for the web app. Binds to loopback; Phone adds a read-only listener on the local network when turned on. */
final class WebServer {
	static final int CLIENT_READ_MAX = 4_194_304;
	static final int PORT_MIN = 8723, PORT_MAX = 8732;
	private static final Minecraft mc = Minecraft.getInstance();
	static volatile int port;
	static @Nullable HttpServer server;
	/** null until the server has answered a region read; reset on disconnect. */
	static volatile @Nullable Boolean regionRead;

	/**
	 * terrainFrom: first palette index of the surroundings (-1 = none); inner: the schematic's box inside volume;
	 * extras: its chests' and hoppers' contents, its entities and its signs' text (Lit.extras), when the share came with its placement.
	 */
	private record Cached(String key, Volume volume, int terrainFrom, int @Nullable [] inner, @Nullable JsonObject extras) {
		Cached(String key, Volume volume) {
			this(key, volume, -1, null, null);
		}
	}
	/** Iris shader packs for the web renderer; uses the same shaderpacks folder as Iris. */
	private static final ShaderApi shaders = new ShaderApi(
		net.fabricmc.loader.api.FabricLoader.getInstance().getGameDir().resolve("shaderpacks"),
		net.fabricmc.loader.api.FabricLoader.getInstance().getConfigDir().resolve("litweb-shaders.json"),
		net.fabricmc.loader.api.FabricLoader.getInstance().getModContainer("minecraft").map(m -> m.getMetadata().getVersion().getFriendlyString()).orElse(""),
		//? if >=26.3 {
		dir -> mc.execute(() -> com.mojang.blaze3d.Blaze3D.openPath(dir)));
		//?} else {
		/*dir -> mc.execute(() -> net.minecraft.util.Util.getPlatform().openPath(dir)));
		*///?}
	private static volatile @Nullable Cached placementCache;
	private record SharedView(Cached view, @Nullable String revision) {}
	private static volatile @Nullable SharedView sharedCache;
	// A large edit can exhaust the player's allowance between downloads. Keep just the last unfinished revision.
	private record Partial(String key, byte[] blocks, byte @Nullable [] terrain) {}
	private static volatile @Nullable Partial partial;
	private static @Nullable String wantsKey;
	private static JsonArray wantsCache = new JsonArray();
	private static @Nullable JsonArray decodedJson; // what wantsDecoded came from; server thread only
	private static net.minecraft.core.@Nullable RegistryAccess decodedWith;
	private static List<dev.ga16.litweb.Contents.Want> wantsDecoded = List.of();
	/** This mod's version, as in the jar name: 0.3.2+26.3. */
	private static final String VERSION = net.fabricmc.loader.api.FabricLoader.getInstance().getModContainer("litweb").map(m -> m.getMetadata().getVersion().getFriendlyString()).orElse("");

	static void start() {
		for (int p = PORT_MIN; p <= PORT_MAX; p++) {
			try {
				server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), p), 0);
				server.setExecutor(Executors.newFixedThreadPool(8, r -> {
					Thread t = new Thread(r, "litweb-http");
					t.setDaemon(true);
					return t;
				}));
				server.createContext("/", WebServer::handle);
				server.start();
				port = p;
				LitWeb.LOG.info("Litescape at http://127.0.0.1:{}/", p);
				return;
			} catch (BindException e) {
				// port taken, try the next one
			} catch (IOException e) {
				LitWeb.LOG.error("Could not start the web viewer", e);
				return;
			}
		}
		LitWeb.LOG.error("Could not start the web viewer: ports 8723-8732 are all in use");
	}

	/** The dispatcher thread is not a daemon, so the game can't exit until this runs. */
	static void stop() {
		Phone.stop();
		if (server != null) server.stop(0);
		server = null;
		port = 0;
	}

	static String url() {
		return "http://127.0.0.1:" + port + "/";
	}

	static void handle(HttpExchange ex) throws IOException {
		try (ex) {
			String path = ex.getRequestURI().getPath();
			boolean phone = Phone.isPhone(ex);
			if (phone) {
				if (!Phone.admit(ex, path)) return;
			} else {
				String host = ex.getRequestHeaders().getFirst("Host");
				String origin = ex.getRequestHeaders().getFirst("Origin");
				// Blocks DNS rebinding (Host) and cross-site POSTs (Origin) from other web pages.
				if (host == null || !(host.equals("127.0.0.1:" + port) || host.equals("localhost:" + port))
					|| origin != null && !(origin.equals("http://127.0.0.1:" + port) || origin.equals("http://localhost:" + port))) {
					send(ex, 403, "text/plain", "Forbidden".getBytes(StandardCharsets.UTF_8));
					return;
				}
				if (ex.getRequestHeaders().containsKey("X-Litescape-App")) LitWebClient.appSeen();
			}
			Map<String, String> q = query(ex.getRequestURI().getRawQuery());
			boolean post = ex.getRequestMethod().equals("POST");
			try {
				switch (path) {
					case "/api/state" -> {
						JsonObject o = onClient(WebServer::state);
						if (phone) {
							o.addProperty("phone", true);
							o.remove("claimSession");
							o.remove("zoneSession");
							if (o.has("shared")) for (var share : o.getAsJsonArray("shared")) {
								share.getAsJsonObject().remove("zones");
								share.getAsJsonObject().remove("zoneRevision");
								share.getAsJsonObject().remove("suggestions");
								share.getAsJsonObject().remove("acceptedSwap");
							}
						} else o.addProperty("viewAccount", Servers.VIEW_ACCOUNT);
						json(ex, 200, o);
					}
					case "/api/phone" -> {
						// Phone access is turned on and off only from this computer; Phone.admit never lets this route through.
						if (post) {
							if (!"true".equals(q.get("on"))) Phone.off(null);
							else if (!Phone.on("true".equals(q.get("keep")))) throw new HttpError(409, "This computer isn't on a local network");
						}
						json(ex, 200, Phone.json());
					}
					case "/api/view" -> {
						if (phone && q.containsKey("margin")) throw new HttpError(403, "Local preview only");
						json(ex, 200, view(q.getOrDefault("type", ""), q.getOrDefault("id", ""), q.getOrDefault("server", ""),
							q.containsKey("margin") ? margin(q) : null, phone));
					}
					case "/api/changes" -> {
						if (phone && q.containsKey("revision")) throw new HttpError(403, "Local preview only");
						json(ex, 200, changes(q.getOrDefault("id", ""), q.getOrDefault("server", ""),
							q.getOrDefault("revision", q.get("summary")), q.containsKey("revision")));
					}
					case "/api/status" -> json(ex, 200, status(q.getOrDefault("type", ""), q.getOrDefault("id", ""), q.containsKey("counts"), q.get("swaps")));
					case "/api/blocks" -> json(ex, 200, onClient(WebServer::blocks));
					case "/api/names" -> {
						String lang = q.getOrDefault("lang", "");
						if (!Names.LANGS.contains(lang)) throw new HttpError(404, "Unknown language");
						json(ex, 200, Names.in(lang));
					}
					case "/api/block" -> {
						var b = blockOf(q.getOrDefault("n", ""));
						var recipes = askRecipes(Set.of(BuiltInRegistries.ITEM.getKey(b.asItem()).toString()));
						JsonObject out = onClient(() -> block(b));
						JsonObject r = readRecipes(recipes);
						if (r != null) out.add("recipes", r);
						json(ex, 200, out);
					}
					case "/api/share" -> {
						if (!post) throw new HttpError(405, "Use POST");
						json(ex, 200, share(q.getOrDefault("id", ""), margin(q), q.get("at"), swaps(q)));
					}
					case "/api/load" -> {
						// Adds someone's shared schematic to this player's Litematica, at its shared position.
						if (!post) throw new HttpError(405, "Use POST");
						if (!Schematics.LITEMATICA) throw new HttpError(409, "Loading a shared schematic needs Litematica");
						String id = q.getOrDefault("id", "");
						byte[] blob = await(Bridge.request("placement", id, new byte[0]));
						onClient(() -> {
							try {
								Lit.loadShared(id, blob);
							} catch (IOException e) {
								throw new IllegalStateException(e.getMessage(), e);
							}
							return null;
						});
						json(ex, 200, new JsonObject());
					}
					case "/api/unload" -> {
						if (!post) throw new HttpError(405, "Use POST");
						String id = q.getOrDefault("id", "");
						if (Schematics.LITEMATICA) onClient(() -> {
							Lit.unloadShared(id);
							return null;
						});
						json(ex, 200, new JsonObject());
					}
					case "/api/placement/save" -> {
						// A new schematic in Litematica's folder with the view's swaps; the placement's own file is left as it is.
						if (!post) throw new HttpError(405, "Use POST");
						if (!Schematics.LITEMATICA) throw new HttpError(409, "Saving a schematic needs Litematica");
						List<net.minecraft.world.level.block.Block[]> swaps = swaps(q);
						String id = q.getOrDefault("id", ""), name = q.getOrDefault("name", "");
						JsonObject out = new JsonObject();
						out.addProperty("name", onClient(() -> {
							try {
								return Lit.saveSwapped(id, name, swaps);
							} catch (IOException e) {
								throw new IllegalStateException(e.getMessage(), e);
							}
						}));
						json(ex, 200, out);
					}
					case "/api/capture" -> {
						if (!post) throw new HttpError(405, "Use POST");
						JsonObject body = new JsonObject();
						body.addProperty("id", q.getOrDefault("id", ""));
						body.addProperty("margin", margin(q));
						await(Bridge.request("capture", body.toString(), new byte[0]));
						json(ex, 200, new JsonObject());
					}
					case "/api/zones" -> {
						if (phone || !post) throw new HttpError(405, "Use POST");
						byte[] body = ex.getRequestBody().readNBytes(4097);
						if (body.length > 4096) throw new HttpError(413, "Invalid construction zone");
						JsonObject request = JsonParser.parseString(new String(body, StandardCharsets.UTF_8)).getAsJsonObject();
						byte[] reply = await(onClient(() -> Bridge.zones(request)));
						json(ex, 200, JsonParser.parseString(new String(reply, StandardCharsets.UTF_8)).getAsJsonObject());
					}
					case "/api/claims" -> {
						if (phone || !post) throw new HttpError(405, "Use POST");
						byte[] body = ex.getRequestBody().readNBytes(1025);
						if (body.length > 1024) throw new HttpError(413, "Invalid material");
						JsonObject a = JsonParser.parseString(new String(body, StandardCharsets.UTF_8)).getAsJsonObject();
						String session = a.remove("session").getAsString();
						a.keySet().retainAll(List.of("id", "updated", "generation", "row", "expected"));
						byte[] reply = await(onClient(() -> {
							if (!session.equals(Bridge.session)) throw new IllegalStateException("Disconnected");
							return Bridge.request("claims", a.toString(), new byte[0]);
						}));
						json(ex, 200, JsonParser.parseString(new String(reply, StandardCharsets.UTF_8)).getAsJsonObject());
					}
					case "/api/access" -> {
						if (!post) throw new HttpError(405, "Use POST");
						// {id, access: everyone | players | private, players: {uuid: name}}; the server validates it.
						JsonObject body = JsonParser.parseString(new String(ex.getRequestBody().readNBytes(64 << 10), StandardCharsets.UTF_8)).getAsJsonObject();
						await(Bridge.request("access", body.toString(), new byte[0]));
						json(ex, 200, new JsonObject());
					}
					case "/api/swaps", "/api/suggest", "/api/answerSwaps" -> {
						if (!post) throw new HttpError(405, "Use POST");
						byte[] body = ex.getRequestBody().readNBytes(Net.UP_PART + 1);
						if (body.length > Net.UP_PART) throw new HttpError(413, "Too many swaps");
						byte[] reply = await(Bridge.request(path.substring("/api/".length()), new String(body, StandardCharsets.UTF_8), new byte[0]));
						JsonObject result = new JsonObject();
						if (reply.length > 0) result.addProperty("suggestion", new String(reply, StandardCharsets.UTF_8));
						json(ex, 200, result);
					}
					case "/api/notes", "/api/pins" -> {
						if (!post) throw new HttpError(405, "Use POST");
						// {id, notes} or {id, pins: [{at, text}]}; the server checks who may edit them and how long they are.
						JsonObject body = JsonParser.parseString(new String(ex.getRequestBody().readNBytes(64 << 10), StandardCharsets.UTF_8)).getAsJsonObject();
						await(Bridge.request(path.substring(5), body.toString(), new byte[0]));
						json(ex, 200, new JsonObject());
					}
					case "/api/link" -> {
						if (!post) throw new HttpError(405, "Use POST");
						JsonObject body = new JsonObject();
						body.addProperty("id", q.getOrDefault("id", ""));
						body.addProperty("other", q.getOrDefault("other", ""));
						body.addProperty("linked", !"false".equals(q.get("linked")));
						await(Bridge.request("link", body.toString(), new byte[0]));
						json(ex, 200, new JsonObject());
					}
					case "/api/portals" -> {
						JsonObject out = new JsonObject();
						out.add("portals", JsonParser.parseString(new String(await(Bridge.request("portals", q.getOrDefault("id", ""), new byte[0])), StandardCharsets.UTF_8)));
						json(ex, 200, out);
					}
					case "/api/players" -> {
						JsonObject out = new JsonObject();
						out.add("players", JsonParser.parseString(players(q.getOrDefault("id", ""))));
						json(ex, 200, out);
					}
					case "/api/where" -> {
						if (!post) throw new HttpError(405, "Use POST");
						JsonObject body = new JsonObject();
						body.addProperty("id", q.getOrDefault("id", ""));
						body.addProperty("on", "true".equals(q.get("on")));
						await(Bridge.request("where", body.toString(), new byte[0]));
						json(ex, 200, new JsonObject());
					}
					case "/api/answer" -> {
						if (!post) throw new HttpError(405, "Use POST");
						JsonObject body = new JsonObject();
						body.addProperty("id", q.getOrDefault("id", ""));
						body.addProperty("accept", "true".equals(q.get("accept")));
						await(Bridge.request("answer", body.toString(), new byte[0]));
						json(ex, 200, new JsonObject());
					}
					case "/api/substitutes" -> {
						if (!post) throw new HttpError(405, "Use POST");
						// {type: placement | shared, id, substitutes: {schematic block id: [block ids]}}; replaces the build's list.
						JsonObject body = JsonParser.parseString(new String(ex.getRequestBody().readNBytes(64 << 10), StandardCharsets.UTF_8)).getAsJsonObject();
						String id = body.get("id").getAsString();
						JsonObject subs = body.getAsJsonObject("substitutes");
						if (body.get("type").getAsString().equals("shared")) {
							JsonObject arg = new JsonObject();
							arg.addProperty("id", id);
							arg.add("substitutes", subs);
							await(Bridge.request("substitutes", arg.toString(), new byte[0]));
						} else {
							try {
								saveLocalSubstitutes(id, GSON.toJsonTree(Volume.substitutes(subs)).getAsJsonObject());
							} catch (IllegalArgumentException | IllegalStateException e) {
								throw new HttpError(400, e.getMessage());
							}
						}
						json(ex, 200, new JsonObject());
					}
					case "/api/unshare" -> {
						if (!post) throw new HttpError(405, "Use POST");
						await(Bridge.request("delete", q.getOrDefault("id", ""), new byte[0]));
						json(ex, 200, new JsonObject());
					}
					default -> {
						ShaderApi.Response r = path.startsWith("/api/shaders")
							? shaders.handle(ex.getRequestMethod(), path, q, ex.getRequestBody().readNBytes(1 << 20)) : null;
						if (r != null) {
							ex.getResponseHeaders().set("Cache-Control", r.type().equals("application/json") ? "no-store" : "no-cache");
							send(ex, r.code(), r.type(), r.body());
						} else if (path.equals("/api/skin")) skin(ex, q.getOrDefault("uuid", ""));
						else if (path.startsWith("/tex/")) texture(ex, path.substring(5));
						else file(ex, path.equals("/") ? "/index.html" : path);
					}
				}
			} catch (HttpError e) {
				error(ex, e.code, e.getMessage());
			} catch (Exception e) {
				Throwable cause = e instanceof ExecutionException && e.getCause() != null ? e.getCause() : e;
				LitWeb.LOG.debug("Web request {} failed", path, cause);
				error(ex, 500, cause.getMessage() == null ? cause.toString() : cause.getMessage());
			}
		}
	}

	/** Counts items in the player's inventory, including nested shulker boxes and bundles. */
	static Map<Item, Integer> countInventory(Inventory items) {
		Map<Item, Integer> out = new LinkedHashMap<>();
		for (int i = 0; i < items.getContainerSize(); i++) count(items.getItem(i), out);
		return out;
	}

	private static void count(ItemStack s, Map<Item, Integer> inv) {
		if (s.isEmpty()) return;
		inv.merge(s.getItem(), s.getCount(), Integer::sum);
		var box = s.get(DataComponents.CONTAINER);
		//? if >=26.1 {
		if (box != null) box.nonEmptyItemCopyStream().forEach(in -> count(in, inv));
		//?} else
		//if (box != null) box.nonEmptyStream().forEach(in -> count(in, inv));
		var bundle = s.get(DataComponents.BUNDLE_CONTENTS);
		//? if >=26.3 {
		if (bundle != null) bundle.itemCopies().forEach(item -> count(item, inv));
		//?} else
		//if (bundle != null) bundle.itemCopyStream().forEach(item -> count(item, inv));
	}

	private static JsonObject state() {
		JsonObject o = new JsonObject();
		ClientLevel level = mc.level;
		boolean inWorld = level != null && mc.player != null;
		o.addProperty("inWorld", inWorld);
		o.addProperty("version", VERSION); // for bug reports, shown in Settings
		o.add("servers", Servers.json());
		if (!inWorld) return o;
		Servers.Id cur = Servers.current();
		if (cur != null) {
			JsonObject server = new JsonObject();
			server.addProperty("key", cur.key());
			server.addProperty("name", cur.name());
			server.addProperty("address", cur.address());
			o.add("server", server);
		}
		// Who can be picked when sharing with specific players.
		JsonArray online = new JsonArray();
		for (var info : mc.getConnection().getOnlinePlayers()) {
			//? if >=1.21.9 {
			UUID id = info.getProfile().id();
			String name = info.getProfile().name();
			//?} else {
			/*UUID id = info.getProfile().getId();
			String name = info.getProfile().getName();
			*///?}
			if (id.equals(mc.player.getUUID())) continue;
			JsonObject p = new JsonObject();
			p.addProperty("uuid", id.toString());
			p.addProperty("name", name);
			online.add(p);
		}
		o.add("online", online);
		String uuid = mc.player.getStringUUID();
		o.addProperty("player", mc.player.getName().getString());
		// The player's own items; only this computer and its paired phone see them, never the server.
		JsonObject inv = new JsonObject();
		countInventory(mc.player.getInventory()).forEach((item, n) -> inv.addProperty(BuiltInRegistries.ITEM.getKey(item).toString(), n));
		o.add("inv", inv);
		o.addProperty("dim", level.dimension().identifier().toString());
		// Where the player stands, for the "you are here" head; it goes to this computer and its paired phone only.
		JsonObject me = new JsonObject();
		me.addProperty("uuid", uuid);
		JsonArray at = new JsonArray();
		for (double v : new double[] {mc.player.getX(), mc.player.getEyeY(), mc.player.getZ()}) at.add(v);
		me.add("at", at);
		me.addProperty("yaw", mc.player.getYRot());
		me.addProperty("pitch", mc.player.getXRot());
		o.add("me", me);
		o.addProperty("serverMod", Bridge.serverMod());
		o.addProperty("listed", Bridge.listed); // the page's notifications take the first real list as already known
		JsonObject older = Bridge.olderServer();
		if (older != null) o.add("olderServer", older);
		o.addProperty("litematica", Schematics.LITEMATICA); // shared schematics load into Litematica
		o.addProperty("regionRead", regionRead == null ? "unknown" : regionRead ? "yes" : "no");
		o.addProperty("singleplayer", mc.hasSingleplayerServer());
		String terrain = Bridge.terrainJson;
		if (terrain != null) {
			JsonObject t = JsonParser.parseString(terrain).getAsJsonObject();
			//? if >=1.21.2 {
			t.add("y", ints(level.getMinY(), level.getMaxY())); // surroundings stop at the world's floor and ceiling
			//?} else
			//t.add("y", ints(level.getMinBuildHeight(), level.getMaxBuildHeight() - 1)); // surroundings stop at the world's floor and ceiling
			if (t.has("materialClaims") && t.get("materialClaims").getAsBoolean()) o.addProperty("claimSession", Bridge.session);
			if (t.has("zones") && t.get("zones").getAsInt() == 1) o.addProperty("zoneSession", Bridge.session);
			o.add("terrain", t);
		}

		Schematics.Selection sel = Schematics.selection();
		if (sel != null) {
			JsonObject s = new JsonObject();
			s.addProperty("name", sel.name());
			s.add("boxes", boxes(sel.boxes()));
			o.add("selection", s);
		}

		JsonArray shared = JsonParser.parseString(Bridge.sharedJson).getAsJsonArray();
		java.util.Set<String> inGame = new java.util.HashSet<>();
		List<Schematics.Placement> placementList = Schematics.placements();
		for (Schematics.Placement p : placementList) if (p.shared() != null) inGame.add(p.shared());
		Map<String, JsonObject> sharedById = new HashMap<>();
		for (var e : shared) {
			JsonObject s = e.getAsJsonObject();
			s.addProperty("mine", s.get("owner").getAsString().equals(uuid));
			s.addProperty("inGame", inGame.contains(s.get("id").getAsString()));
			sharedById.put(s.get("id").getAsString(), s);
		}
		JsonArray placements = new JsonArray();
		for (Schematics.Placement p : placementList) {
			// Listed under the shared schematic it came from; once that's gone (unshared, access removed) it's just a placement.
			if (sharedById.containsKey(p.shared())) continue;
			JsonObject j = new JsonObject();
			String key = p.id();
			j.addProperty("id", key);
			j.addProperty("name", p.name());
			j.addProperty("enabled", p.enabled());
			j.addProperty("author", p.author());
			if (p.origin() != null) j.add("origin", ints(p.origin()));
			j.add("boxes", boxes(p.boxes()));
			j.add("substitutes", localSubstitutes(key));
			String sharedId = sharedId(uuid, key);
			if (sharedById.containsKey(sharedId)) j.addProperty("sharedId", sharedId);
			placements.add(j);
		}
		o.add("placements", placements);
		o.add("shared", shared);
		return o;
	}

	/** Ids of the biomes in a box, most of the box first, from the player's loaded chunks. Client thread. */
	private static JsonArray biomes(ClientLevel level, int x0, int y0, int z0, int sx, int sy, int sz) {
		Map<ResourceKey<Biome>, Integer> n = new HashMap<>();
		// Biomes are stored per 4×4×4 cell, so read one per cell.
		for (int qx = x0 >> 2; qx <= (x0 + sx - 1) >> 2; qx++)
			for (int qz = z0 >> 2; qz <= (z0 + sz - 1) >> 2; qz++) {
				if (!level.hasChunk(qx >> 2, qz >> 2)) continue;
				for (int qy = y0 >> 2; qy <= (y0 + sy - 1) >> 2; qy++) level.getNoiseBiome(qx, qy, qz).unwrapKey().ifPresent(k -> n.merge(k, 1, Integer::sum));
			}
		JsonArray out = new JsonArray();
		n.entrySet().stream().sorted(Map.Entry.<ResourceKey<Biome>, Integer>comparingByValue().reversed())
			.forEach(e -> out.add(e.getKey().identifier().toString()));
		return out;
	}

	private static String sharedId(String owner, String key) {
		return UUID.nameUUIDFromBytes((owner + ":" + key).getBytes(StandardCharsets.UTF_8)).toString();
	}

	private static JsonObject view(String type, String id, String serverKey, @Nullable Integer margin, boolean phone) throws Exception {
		JsonObject out = new JsonObject();
		Volume v;
		Cached withTerrain = null;
		JsonObject extras = null;
		String source, name;
		String dim = null; // the view's dimension when it may not be the player's; "" for another server's world
		String spawnDim = null; // the dimension mob spawning is judged for; null = the player's
		switch (type) {
			case "selection" -> {
				Schematics.Selection sel = onClient(Schematics::selection);
				if (sel == null) throw new HttpError(404, "No area selection");
				if (sel.boxes().isEmpty()) throw new HttpError(404, "The selection has no complete boxes yet");
				name = sel.name();
				v = null;
				source = "server";
				if (onClient(Bridge::serverMod) && !Boolean.FALSE.equals(regionRead)) {
					try {
						v = Volume.decode(await(Bridge.request("region", "", LitWeb.writeBoxes(sel.boxes()))));
						regionRead = true;
					} catch (Exception e) {
						if (LitWeb.BUSY.equals(e.getMessage())) LitWeb.LOG.debug("Server busy; reading the selection from loaded chunks this time");
						else if (!"no-permission".equals(e.getMessage())) throw e;
						else regionRead = false;
					}
				}
				if (v == null) {
					source = "client";
					v = onClient(() -> clientRead(sel.boxes()));
				}
			}
			case "placement" -> {
				source = "placement";
				Object[] r = onClient(() -> {
					Schematics.Placement p = Schematics.placement(id);
					if (p == null) return null;
					Volume build = placementVolume(p);
					return new Object[] {p.name(), margin == null || margin == 0 ? new Cached("", build) : preview(build, margin, out), Schematics.LITEMATICA ? Lit.extras(id, mc.level.registryAccess()) : null};
				});
				if (r == null) throw new HttpError(404, "That placement no longer exists");
				name = (String) r[0];
				withTerrain = (Cached) r[1];
				v = withTerrain.volume();
				extras = (JsonObject) r[2];
			}
			case "shared" -> {
				source = "shared";
				name = "";
				Servers.Plan plan = onClient(() -> Servers.plan(serverKey, id));
				if (plan == null) {
					Servers.Id current = onClient(Servers::current);
					if (!serverKey.isEmpty() && (current == null || !current.key().equals(serverKey))) throw new HttpError(404, "not-saved");
					throw new HttpError(404, "That schematic is no longer shared");
				}
				spawnDim = plan.dim();
				String revision;
				if (!plan.session().isEmpty()) {
					SharedView opened = sharedVolume(plan);
					withTerrain = opened.view();
					revision = opened.revision();
					v = withTerrain.volume();
					extras = withTerrain.extras();
					dim = plan.dim();
				} else {
					dim = "";
					byte[] blob = Servers.blob(serverKey, id);
					if (blob == null) throw new HttpError(404, "not-saved");
					v = Volume.decode(blob);
					revision = Servers.revision(plan, blob);
				}
				if (!plan.equals(onClient(() -> Servers.plan(serverKey, id)))) throw stale();
				if (revision != null) {
					out.addProperty("changed", true);
					out.addProperty(phone || plan.hash().isEmpty() ? "summary" : "revision", revision);
				}
			}
			default -> throw new HttpError(400, "Unknown view type");
		}
		out.addProperty("type", type);
		out.addProperty("id", id);
		out.addProperty("name", name);
		out.addProperty("source", source);
		out.add("origin", ints(v.x0, v.y0, v.z0));
		out.add("size", ints(v.sx, v.sy, v.sz));
		if (withTerrain != null && withTerrain.inner() != null) {
			out.addProperty("terrainFrom", withTerrain.terrainFrom());
			out.add("inner", ints(withTerrain.inner()));
		}
		if (extras != null) for (var e : extras.entrySet()) out.add(e.getKey(), e.getValue());
		ByteBuffer buf = ByteBuffer.allocate(v.blocks.length * 2).order(ByteOrder.LITTLE_ENDIAN);
		buf.asShortBuffer().put(v.blocks);
		out.addProperty("blocks", Base64.getEncoder().encodeToString(buf.array()));
		Volume fv = v;
		String fdim = dim, fspawnDim = spawnDim;
		int[] in = withTerrain != null && withTerrain.inner() != null ? withTerrain.inner() : new int[] {0, 0, 0, v.sx, v.sy, v.sz};
		var items = new TreeSet<String>();
		for (var s : v.palette.subList(0, out.has("terrainFrom") ? out.get("terrainFrom").getAsInt() : v.palette.size()))
			if (s != null) items.add(BuiltInRegistries.ITEM.getKey(s.getBlock().asItem()).toString());
		if (out.has("icons")) items.addAll(out.getAsJsonObject("icons").keySet()); // the item ids its entities name
		var recipes = type.equals("placement") && margin != null ? null : askRecipes(items);
		onClient(() -> {
			BlockPos center = new BlockPos(fv.x0 + fv.sx / 2, fv.y0 + fv.sy / 2, fv.z0 + fv.sz / 2);
			String sd = fspawnDim != null || mc.level == null ? fspawnDim : mc.level.dimension().identifier().toString();
			new Models(mc.level, center, Models.SpawnRule.of(mc.level, sd)).export(fv.palette, out);
			JsonObject icons = out.getAsJsonObject("icons");
			if (icons != null && (icons.has("minecraft:item_frame") || icons.has("minecraft:glow_item_frame"))) out.add("frames", Models.frames());
			// The player's chunks only hold this world's biomes, so a view from another dimension or server gets none.
			if (mc.level != null && (fdim == null || fdim.equals(mc.level.dimension().identifier().toString())))
				out.add("biomes", biomes(mc.level, fv.x0 + in[0], fv.y0 + in[1], fv.z0 + in[2], in[3], in[4], in[5]));
			return null;
		});
		if (recipes != null) {
			JsonObject r = readRecipes(recipes);
			if (r != null) out.add("recipes", r);
		}
		return out;
	}

	/** countsOnly: leave out the per-block status, for a page in the background that only watches for 100%. */
	private static JsonObject status(String type, String id, boolean countsOnly, @Nullable String swapJson) throws Exception {
		int[] counts = new int[Volume.STATUSES];
		byte[] st;
		JsonObject placed = null, contents = null;
		JsonObject out = new JsonObject();
		String contentsOff = null; // why containers aren't checked: "placement" (only the server could), "server" (too old), "share" (uploaded before)
		List<net.minecraft.world.level.block.Block[]> swaps;
		try {
			swaps = swapJson == null ? List.of() : Volume.swaps(swapJson);
		} catch (RuntimeException e) {
			throw new HttpError(400, e.getMessage() == null ? "Bad swaps" : e.getMessage());
		}
		boolean swapped = true;
		switch (type) {
			case "placement" -> {
				var subs = Volume.blocks(GSON.fromJson(localSubstitutes(id), SUBSTITUTES_TYPE));
				ByteArrayOutputStream shortfalls = countsOnly ? null : new ByteArrayOutputStream();
				Object[] r = onClient(() -> {
					Schematics.Placement p = Schematics.placement(id);
					if (p == null) return null;
					ClientLevel level = mc.level;
					Volume v = placementVolume(p);
					byte[] s = v.diff(pos -> level.hasChunk(pos.getX() >> 4, pos.getZ() >> 4) ? level.getBlockState(pos) : null, counts, subs, swaps, shortfalls);
					return new Object[] {s, v, wants(p, level), level.dimension()};
				});
				if (r == null) throw new HttpError(404, "That placement no longer exists");
				st = (byte[]) r[0];
				if (shortfalls != null && counts[Volume.WRONG_STATE] > 0) out.addProperty("shortfalls", Base64.getEncoder().encodeToString(shortfalls.toByteArray()));
				Volume v = (Volume) r[1];
				JsonArray wants = (JsonArray) r[2];
				var server = mc.getSingleplayerServer();
				// The client never sees inside a container it hasn't opened, so only the integrated server can check them.
				if (server == null) contentsOff = "placement";
				else {
					@SuppressWarnings("unchecked")
					var dim = (ResourceKey<net.minecraft.world.level.Level>) r[3];
					byte[] fst = st;
					JsonObject c = server.submit(() -> {
						var level = server.getLevel(dim);
						return level == null ? new JsonObject()
							: dev.ga16.litweb.Contents.json(dev.ga16.litweb.Contents.check(v, fst, counts, decoded(wants, level), level), true, level.registryAccess());
					}).get(5, TimeUnit.SECONDS);
					contents = onClient(() -> forPage(c));
				}
				byte[] fst = st;
				if (!countsOnly) placed = onClient(() -> placed(fst, v.x0, v.y0, v.z0, v.sx, v.sz, i -> {
					BlockState want = v.state(i);
					return want == null ? null : Volume.swap(want, swaps);
				}));
			}
			case "shared" -> {
				JsonObject s = null;
				for (var e : JsonParser.parseString(Bridge.sharedJson).getAsJsonArray())
					if (e.getAsJsonObject().get("id").getAsString().equals(id)) s = e.getAsJsonObject();
				// Older servers omit shortfalls (3). The seven counts include SUBSTITUTED (1) and WRONG_CONTENTS (2) in OK.
				// Swaps follow as JSON; a server that applied them starts its reply with -1 (LitWeb.status).
				JsonArray pairs = new JsonArray(); // re-encoded, so padding can't push the request over the packet limit
				for (var p : swaps) pairs.add(GSON.toJsonTree(List.of(BuiltInRegistries.BLOCK.getKey(p[0]).toString(), BuiltInRegistries.BLOCK.getKey(p[1]).toString())));
				byte version = countsOnly ? (byte) 2 : 3;
				byte[] ask = swapJson == null ? new byte[] {version} : ((char) version + pairs.toString()).getBytes(StandardCharsets.UTF_8);
				byte[] blob = await(Bridge.request("status", id, ask));
				byte[] rest;
				try (DataInputStream in = new DataInputStream(new InflaterInputStream(new java.io.ByteArrayInputStream(blob)))) {
					int first = in.readInt();
					swapped = first == -1;
					counts[0] = swapped ? in.readInt() : first;
					for (int i = 1; i < Volume.SUBSTITUTED; i++) counts[i] = in.readInt();
					rest = in.readAllBytes();
				}
				JsonArray sz = s == null ? null : s.getAsJsonArray("size");
				int n = sz == null ? rest.length : Math.min(rest.length, sz.get(0).getAsInt() * sz.get(1).getAsInt() * sz.get(2).getAsInt());
				st = java.util.Arrays.copyOf(rest, n);
				for (byte b : st) if (b == Volume.SUBSTITUTED || b == Volume.WRONG_CONTENTS) counts[b]++;
				counts[Volume.OK] -= counts[Volume.SUBSTITUTED] + counts[Volume.WRONG_CONTENTS];
				if (rest.length == n) contentsOff = "server";
				else {
					JsonObject more = JsonParser.parseString(new String(rest, n, rest.length - n, StandardCharsets.UTF_8)).getAsJsonObject();
					if (!countsOnly && more.has("shortfalls")) out.add("shortfalls", more.get("shortfalls"));
					if (more.has("off")) contentsOff = more.get("off").getAsString();
					else contents = onClient(() -> forPage(more.getAsJsonObject("c")));
				}
				if (!countsOnly) {
					if (s != null) {
						JsonArray o = s.getAsJsonArray("origin"), size = s.getAsJsonArray("size");
						String dim = s.get("dim").getAsString();
						byte[] fst = st;
						SharedView cached = sharedCache;
						java.util.function.IntFunction<@Nullable BlockState> want = schematicAt(cached == null ? null : cached.view(), id);
						placed = onClient(() -> mc.level == null || !mc.level.dimension().identifier().toString().equals(dim) ? null
							: placed(fst, o.get(0).getAsInt(), o.get(1).getAsInt(), o.get(2).getAsInt(), size.get(0).getAsInt(), size.get(2).getAsInt(), want));
					}
				}
			}
			default -> throw new HttpError(400, "Unknown status type");
		}
		out.add("counts", ints(counts));
		if (swapJson != null) out.addProperty("swapped", swapped);
		if (!countsOnly) out.addProperty("status", Base64.getEncoder().encodeToString(st));
		if (placed != null) out.add("placed", placed);
		if (contents != null && !countsOnly) out.add("contents", contents);
		if (contentsOff != null) out.addProperty("contentsOff", contentsOff);
		return out;
	}

	/** Contents.json's differences with each item as the page shows it: [slot, missing, own name, icon, id], or [slot, ±1] for a crafter's lock. */
	private static JsonObject forPage(JsonObject c) {
		if (mc.level == null) return new JsonObject();
		var ops = mc.level.registryAccess().createSerializationContext(com.mojang.serialization.JsonOps.INSTANCE);
		JsonObject out = new JsonObject();
		for (var e : c.entrySet()) {
			if (!e.getValue().isJsonArray()) { // 0: the player may only know that it differs
				out.add(e.getKey(), e.getValue());
				continue;
			}
			JsonArray rows = new JsonArray();
			for (var r : e.getValue().getAsJsonArray()) {
				JsonArray a = r.getAsJsonArray(), row = new JsonArray();
				row.add(a.get(0));
				row.add(a.get(1));
				if (!a.get(2).isJsonNull()) {
					ItemStack item = ItemStack.CODEC.parse(ops, a.get(2)).result().orElse(ItemStack.EMPTY);
					row.add(item.isEmpty() ? "?" : Names.own(item));
					row.add(item.isEmpty() ? "" : Models.icon(item));
					row.add(item.isEmpty() ? "" : BuiltInRegistries.ITEM.getKey(item.getItem()).toString());
				}
				rows.add(row);
			}
			out.add(e.getKey(), rows);
		}
		return out;
	}

	/** Asks the server for the recipes of `items` and what they're made from. */
	private static CompletableFuture<byte[]> askRecipes(Set<String> items) throws IOException {
		ByteArrayOutputStream ids = new ByteArrayOutputStream();
		try (var z = new DeflaterOutputStream(ids)) {
			z.write(String.join("\n", items).getBytes(StandardCharsets.UTF_8));
		}
		// A request over the packet limit would fail to encode, so a huge modded palette goes without raw materials.
		return ids.size() > Net.UP_PART ? CompletableFuture.failedFuture(new IOException("too many items")) : Bridge.request("recipes", "", ids.toByteArray());
	}

	/** The reply to askRecipes with item icons added; null when the server sent none. */
	private static @Nullable JsonObject readRecipes(CompletableFuture<byte[]> recipes) {
		try {
			JsonObject r = JsonParser.parseString(new String(recipes.get(5, TimeUnit.SECONDS), StandardCharsets.UTF_8)).getAsJsonObject();
			onClient(() -> {
				for (var e : r.getAsJsonObject("items").entrySet())
					BuiltInRegistries.ITEM.getOptional(Identifier.parse(e.getKey())).ifPresent(i -> e.getValue().getAsJsonObject().addProperty("i", Models.icon(new ItemStack(i))));
				return null;
			});
			return r;
		} catch (Exception e) {
			// Only servers running Litescape (and singleplayer) send recipes; without them the viewer says why raw materials are off.
			return null;
		}
	}

	private static @Nullable JsonObject blockList;

	/**
	 * Every block the viewer can draw, for picking what to swap a material to: [[id, icon sprite, property names, block
	 * entity type], ...]. Blocks drawn only as a fallback box are left out. Client thread; kept until the game closes.
	 */
	private static JsonObject blocks() {
		if (blockList != null) return blockList;
		Models models = new Models(null, BlockPos.ZERO, Models.SpawnRule.of(null, null));
		JsonArray list = new JsonArray();
		for (var b : BuiltInRegistries.BLOCK) {
			JsonObject e = models.block(b.defaultBlockState());
			if (e.get("air").getAsBoolean() || e.has("fallback")) continue;
			String icon = Models.icon(new ItemStack(b.asItem()));
			JsonArray q = e.getAsJsonArray("q");
			if (icon.isEmpty() && !q.isEmpty()) icon = models.tex().get(q.get(0).getAsJsonArray().get(0).getAsInt()).getAsJsonObject().get("id").getAsString();
			JsonArray row = new JsonArray();
			row.add(e.get("n"));
			row.add(icon);
			row.add(e.get("p").getAsString().replaceAll("=[^,]*", ""));
			row.add(e.has("be") ? e.get("be").getAsString() : "");
			list.add(row);
		}
		blockList = new JsonObject();
		blockList.add("blocks", list);
		return blockList;
	}

	private static net.minecraft.world.level.block.Block blockOf(String id) throws HttpError {
		try {
			var b = BuiltInRegistries.BLOCK.getOptional(Identifier.parse(id));
			if (b.isPresent()) return b.get();
		} catch (RuntimeException e) {
			// not an id
		}
		throw new HttpError(404, "Unknown block");
	}

	/** Every state of one block as view palette entries, with the textures they index and the default state's properties. */
	private static JsonObject block(net.minecraft.world.level.block.Block b) {
		String dim = mc.level == null ? null : mc.level.dimension().identifier().toString();
		Models models = new Models(mc.level, mc.player == null ? BlockPos.ZERO : mc.player.blockPosition(), Models.SpawnRule.of(mc.level, dim));
		JsonArray states = new JsonArray();
		for (var st : b.getStateDefinition().getPossibleStates()) states.add(models.block(st));
		JsonObject out = new JsonObject();
		out.add("states", states);
		out.addProperty("def", models.block(b.defaultBlockState()).get("p").getAsString());
		out.add("tex", models.tex());
		return out;
	}

	/**
	 * Schematic index -> what the player's world has there, in loaded chunks: the block id where it is wrong or a substitute, the
	 * whole state where it counts as placed but differs from `want` (#261). Client thread. shortcut: 2000 of each, raise it if builds need more.
	 */
	private static JsonObject placed(byte[] st, int x0, int y0, int z0, int sx, int sz, java.util.function.IntFunction<@Nullable BlockState> want) {
		JsonObject out = new JsonObject();
		ClientLevel level = mc.level;
		BlockPos.MutableBlockPos pos = new BlockPos.MutableBlockPos();
		for (int i = 0, n = 0, m = 0; i < st.length && (n < 2000 || m < 2000) && level != null; i++) {
			boolean wrong = st[i] == Volume.WRONG_BLOCK || st[i] == Volume.SUBSTITUTED;
			if (wrong ? n >= 2000 : st[i] != Volume.OK && st[i] != Volume.WRONG_CONTENTS || m >= 2000) continue;
			pos.set(x0 + i % sx, y0 + i / (sx * sz), z0 + i / sx % sz);
			if (!level.hasChunk(pos.getX() >> 4, pos.getZ() >> 4)) continue;
			BlockState have = level.getBlockState(pos);
			if (wrong) {
				out.addProperty(Integer.toString(i), BuiltInRegistries.BLOCK.getKey(have.getBlock()).toString());
				n++;
			} else if (want.apply(i) instanceof BlockState w && w != have) {
				out.addProperty(Integer.toString(i), net.minecraft.commands.arguments.blocks.BlockStateParser.serialize(have));
				m++;
			}
		}
		return out;
	}

	/** The schematic's state at each schematic index of the shared view `c` holds, or none when it holds another one. */
	private static java.util.function.IntFunction<@Nullable BlockState> schematicAt(@Nullable Cached c, String id) {
		if (c == null || !c.key().startsWith(id)) return i -> null;
		Volume v = c.volume();
		int[] in = c.inner() != null ? c.inner() : new int[] {0, 0, 0, v.sx, v.sy, v.sz};
		return i -> v.state(v.at(in[0] + i % in[3], in[1] + i / (in[3] * in[5]), in[2] + i / in[3] % in[5]));
	}

	private static final java.nio.file.Path SUBSTITUTES = net.fabricmc.loader.api.FabricLoader.getInstance().getConfigDir().resolve("litweb-substitutes.json");
	private static final java.lang.reflect.Type SUBSTITUTES_TYPE = new com.google.gson.reflect.TypeToken<Map<String, List<String>>>() {}.getType();
	private static final com.google.gson.Gson GSON = new com.google.gson.Gson();
	/** Placement id -> the blocks it accepts in place of others, for placements on this computer; shares keep theirs on the server. */
	private static @Nullable JsonObject localSubs;

	private static synchronized JsonObject localSubstitutes(String id) {
		if (localSubs == null) {
			try {
				JsonObject o = dev.ga16.litweb.SaveFile.read(SUBSTITUTES, json -> JsonParser.parseString(json).getAsJsonObject());
				localSubs = o == null ? new JsonObject() : o;
			} catch (IOException e) {
				return new JsonObject(); // SaveFile logged why; saving reads again and refuses
			}
		}
		return localSubs.has(id) ? localSubs.getAsJsonObject(id).deepCopy() : new JsonObject();
	}

	private static synchronized void saveLocalSubstitutes(String id, JsonObject subs) throws IOException {
		JsonObject all = dev.ga16.litweb.SaveFile.read(SUBSTITUTES, json -> JsonParser.parseString(json).getAsJsonObject());
		if (all == null) all = new JsonObject();
		if (subs.isEmpty()) all.remove(id);
		else all.add(id, subs);
		java.nio.file.Path tmp = SUBSTITUTES.resolveSibling("litweb-substitutes.json.tmp");
		java.nio.file.Files.writeString(tmp, all.toString());
		java.nio.file.Files.move(tmp, SUBSTITUTES, java.nio.file.StandardCopyOption.REPLACE_EXISTING, java.nio.file.StandardCopyOption.ATOMIC_MOVE);
		localSubs = all;
	}

	private static List<net.minecraft.world.level.block.Block[]> swaps(Map<String, String> q) throws HttpError {
		try {
			return Volume.swaps(q.getOrDefault("swaps", "[]"));
		} catch (RuntimeException e) {
			throw new HttpError(400, e.getMessage() == null ? "Bad swaps" : e.getMessage());
		}
	}

	/** at: "x,y,z" to move the placement's origin there first, or null to share it where it is. swaps: the view's, for the owner's update. */
	private static JsonObject share(String key, int margin, @Nullable String at, List<net.minecraft.world.level.block.Block[]> swaps) throws Exception {
		BlockPos origin = null;
		if (at != null) {
			String[] xyz = at.split(",");
			try {
				if (xyz.length != 3) throw new NumberFormatException();
				origin = new BlockPos(Integer.parseInt(xyz[0].strip()), Integer.parseInt(xyz[1].strip()), Integer.parseInt(xyz[2].strip()));
			} catch (NumberFormatException e) {
				throw new HttpError(400, "Bad coordinates");
			}
		}
		BlockPos to = origin;
		Object[] r = onClient(() -> {
			Schematics.Placement p = Schematics.placement(key);
			if (p == null) return null;
			if (to != null) {
				String why = Schematics.LITEMATICA ? Lit.move(key, to) : "Only Litematica placements can be moved here";
				if (why != null) return new Object[] {why};
				p = Schematics.placement(key); // its boxes and version changed with the move
				if (p == null) return null;
			}
			try {
				byte[] placement = Schematics.LITEMATICA ? Lit.placementBlob(key, swaps) : null;
				byte[] contents = Schematics.LITEMATICA
					? GSON.toJson(dev.ga16.litweb.Contents.toJson(Lit.wants(key, mc.level.registryAccess(), swaps), mc.level.registryAccess())).getBytes(StandardCharsets.UTF_8)
					: new byte[0];
				return new Object[] {p.name(), placementVolume(p), p.author(), placement == null ? new byte[0] : placement, contents};
			} catch (IOException e) {
				throw new IllegalStateException(e.getMessage(), e);
			}
		});
		if (r == null) throw new HttpError(404, "That placement no longer exists");
		if (r.length == 1) throw new HttpError(409, (String) r[0]);
		byte[] vol = ((Volume) r[1]).encode(swaps), placement = (byte[]) r[3], contents = (byte[]) r[4];
		byte[] blob = java.util.Arrays.copyOf(vol, vol.length + contents.length + placement.length);
		System.arraycopy(contents, 0, blob, vol.length, contents.length);
		System.arraycopy(placement, 0, blob, vol.length + contents.length, placement.length);
		int contentsLen = Schematics.LITEMATICA ? contents.length : -1;
		byte[] id = await(Bridge.upload(key, (String) r[0], (String) r[2], margin, placement.length, contentsLen, blob, localSubstitutes(key)));
		JsonObject out = new JsonObject();
		out.addProperty("id", new String(id, StandardCharsets.UTF_8));
		return out;
	}

	private static Cached around(Cached build, Volume t) {
		Volume v = build.volume();
		Volume all = Volume.around(v, t);
		return all == null ? build : new Cached(build.key(), all, v.palette.size(),
			new int[] {v.x0 - t.x0, v.y0 - t.y0, v.z0 - t.z0, v.sx, v.sy, v.sz}, build.extras());
	}

	private static Cached preview(Volume v, int margin, JsonObject out) {
		ClientLevel level = mc.level;
		if (!mc.hasSingleplayerServer() || level == null || margin < 1 || margin > 64)
			throw new IllegalArgumentException("Local surroundings require singleplayer and a radius of 1 to 64 blocks");
		//? if >=1.21.2 {
		int minY = level.getMinY(), maxY = level.getMaxY();
		//?} else
		//int minY = level.getMinBuildHeight(), maxY = level.getMaxBuildHeight() - 1;
		Cached bare = new Cached("", v);
		if (v.y0 < minY || v.y0 + v.sy - 1 > maxY) return bare;
		int[] box = {v.x0 - margin, Math.max(minY, v.y0 - margin), v.z0 - margin,
			v.x0 + v.sx - 1 + margin, Math.min(maxY, v.y0 + v.sy - 1 + margin), v.z0 + v.sz - 1 + margin};
		Cached result = around(bare, clientRead(List.of(box)));
		if (result.inner() == null) return bare;
		int chunks = 0, loaded = 0;
		for (int x = box[0] >> 4; x <= box[3] >> 4; x++)
			for (int z = box[2] >> 4; z <= box[5] >> 4; z++, chunks++)
				if (level.getChunkSource().getChunkNow(x, z) != null) loaded++;
		out.addProperty("previewRadius", margin);
		out.addProperty("chunks", chunks);
		out.addProperty("loaded", loaded);
		return result;
	}

	/** Client thread. Unloaded chunks become unknown (null) voxels. */
	private static Volume clientRead(List<int[]> boxes) {
		int[] u = Volume.union(boxes);
		long volume = (long) (u[3] - u[0] + 1) * (u[4] - u[1] + 1) * (u[5] - u[2] + 1);
		if (volume > CLIENT_READ_MAX) throw new IllegalArgumentException("Selection is too large to read here (" + volume + " > " + CLIENT_READ_MAX + " blocks)");
		ClientLevel level = mc.level;
		Volume v = Volume.ofBoxes(boxes);
		// ClientLevel.hasChunk always returns true on some versions, even for placeholder air.
		v.fill(boxes, pos -> {
			var chunk = level.getChunkSource().getChunkNow(pos.getX() >> 4, pos.getZ() >> 4);
			return chunk == null ? null : chunk.getBlockState(pos);
		});
		return v;
	}

	/**
	 * Client thread. What the placement's containers should hold, kept like placementCache since it reads every block entity. As JSON,
	 * since the client's registries aren't the integrated server's, and enchantments compare by registry entry.
	 */
	private static JsonArray wants(Schematics.Placement p, ClientLevel level) {
		String key = p.id() + p.version();
		if (!Schematics.LITEMATICA) return new JsonArray();
		if (!key.equals(wantsKey)) {
			wantsCache = dev.ga16.litweb.Contents.toJson(Lit.wants(p.id(), level.registryAccess()), level.registryAccess());
			wantsKey = key;
		}
		return wantsCache;
	}

	/** Server thread. `wants` read with the server's registries, kept until the placement or the world's registries change. */
	private static List<dev.ga16.litweb.Contents.Want> decoded(JsonArray wants, net.minecraft.server.level.ServerLevel level) {
		if (wants != decodedJson || level.registryAccess() != decodedWith) {
			wantsDecoded = dev.ga16.litweb.Contents.fromJson(wants, level.registryAccess(), Integer.MAX_VALUE);
			decodedJson = wants;
			decodedWith = level.registryAccess();
		}
		return wantsDecoded;
	}

	/** Client thread. Rebuilding a big placement is slow, so keep the last one until it moves or changes. */
	private static Volume placementVolume(Schematics.Placement p) {
		// The game holds a placement's view as one entry per position, so the cap shares have applies; the app reads files in sections.
		int[] u = Volume.union(p.boxes());
		if (Volume.blocks(u[3] - u[0] + 1L, u[4] - u[1] + 1L, u[5] - u[2] + 1L) > Volume.MAX_VOLUME)
			throw new IllegalArgumentException("Litescape in Minecraft shows and shares builds of up to 16,777,216 blocks with the air. Open bigger ones from their file in the Litescape app.");
		String key = p.id() + p.version();
		Cached c = placementCache;
		if (c == null || !c.key.equals(key)) placementCache = c = new Cached(key, p.volume().get());
		return c.volume;
	}

	/** What changed in a share since the copy of it this player opened before; `server` for a remembered server's copies. */
	private static JsonObject changes(String id, String serverKey, @Nullable String revision, boolean plans) throws Exception {
		Servers.Plan plan = onClient(() -> Servers.plan(serverKey, id));
		if (plan == null) throw new HttpError(404, "That schematic is no longer shared");
		Servers.Versions c;
		try {
			c = Servers.versions(plan);
		} catch (IOException | IllegalArgumentException e) {
			c = null;
		}
		if (c == null || c.wasDim().isEmpty()) throw new HttpError(404, "No earlier copy of this build");
		if (plans && plan.hash().isEmpty() || revision != null && !revision.equals(c.revision())) throw stale();
		if (!c.was().complete() || !c.now().complete()) throw new HttpError(422, "Some blocks are unknown. The plans cannot be compared.");
		if (!plan.dim().equals(c.nowDim()) || !plan.matches(c.now())) throw stale();
		JsonObject result = Changes.between(c.was(), c.now(), c.wasDim().equals(c.nowDim()), plans);
		if (!plan.equals(onClient(() -> Servers.plan(serverKey, id))) || !c.revision().equals(Servers.revision(plan, null))) throw stale();
		return result;
	}

	private static HttpError stale() {
		return new HttpError(409, "The plan changed. Reopen the shared build.");
	}

	/** The shared schematic, set into its captured surroundings when it has them. */
	private static SharedView sharedVolume(Servers.Plan plan) throws Exception {
		String id = plan.id();
		String version = "";
		int margin = 0;
		boolean hasPlacement = false;
		for (var e : JsonParser.parseString(Bridge.sharedJson).getAsJsonArray()) {
			JsonObject s = e.getAsJsonObject();
			if (!s.get("id").getAsString().equals(id)) continue;
			margin = s.has("margin") ? s.get("margin").getAsInt() : 0;
			hasPlacement = s.has("placement") && s.get("placement").getAsBoolean();
			version = s.has("captured") ? s.get("captured").getAsString() : "";
		}
		String key = id + plan + ":" + version;
		SharedView cached = sharedCache;
		if (cached == null || !cached.view().key.equals(key)) {
			Partial prior = partial;
			if (prior != null && !prior.key.equals(key)) prior = null;
			byte[] blob = prior == null ? null : prior.blocks, terrain = prior == null ? null : prior.terrain;
			JsonObject extras = null;
			try {
				if (blob == null) blob = await(Bridge.request("get", id, new byte[0]));
				if (margin > 0 && terrain == null) terrain = await(Bridge.request("terrain", id, new byte[0]));
				if (hasPlacement && Schematics.LITEMATICA) extras = sharedExtras(id);
			} catch (IllegalStateException e) {
				if (!LitWeb.BUSY.equals(e.getMessage())) throw e;
				if (blob != null) partial = new Partial(key, blob, terrain);
				throw new HttpError(429, LitWeb.BUSY);
			}
			partial = null;
			Volume v = Volume.decode(blob);
			Cached c = new Cached(key, v, -1, null, extras);
			if (terrain != null) {
				Volume t = Volume.decode(terrain);
				c = around(c, t);
			}
			// shortcut: saved copies for other servers keep only the schematic; cache the terrain too if people miss it offline.
			if (!plan.equals(onClient(() -> Servers.plan("", id))) || !plan.sameBox(v)) throw stale();
			cached = new SharedView(c, Servers.saveBlob(plan, blob, v));
			sharedCache = cached;
		}
		return cached;
	}

	private static @Nullable JsonObject sharedExtras(String id) throws Exception {
		try {
			byte[] placement = await(Bridge.request("placement", id, new byte[0]));
			return onClient(() -> {
				try {
					return Lit.sharedExtras(placement, mc.level.registryAccess());
				} catch (IOException e) {
					throw new IllegalStateException(e.getMessage(), e);
				}
			});
		} catch (Exception e) {
			if (LitWeb.BUSY.equals(e.getMessage())) throw e;
			LitWeb.LOG.debug("No container contents or entities for shared {}", id, e);
			return null;
		}
	}

	private static int margin(Map<String, String> q) throws HttpError {
		try {
			return Integer.parseInt(q.getOrDefault("margin", "0"));
		} catch (NumberFormatException e) {
			throw new HttpError(400, "Bad margin");
		}
	}

	private static final Map<UUID, byte[]> skins = new java.util.concurrent.ConcurrentHashMap<>();
	private static final java.net.http.HttpClient skinHttp = java.net.http.HttpClient.newBuilder().connectTimeout(java.time.Duration.ofSeconds(8)).build();

	private static void skin(HttpExchange ex, String id) throws Exception {
		UUID uuid;
		try {
			uuid = UUID.fromString(id);
		} catch (IllegalArgumentException e) {
			throw new HttpError(400, "Bad player id");
		}
		byte[] png = skins.get(uuid);
		if (png == null) skins.put(uuid, png = loadSkin(uuid));
		ex.getResponseHeaders().set("Cache-Control", "max-age=3600");
		send(ex, 200, "image/png", png);
	}

	/**
	 * The player's skin from Mojang, found the way the game finds skins for player heads (the online player list,
	 * else a profile lookup), or their default skin when there is none. The page crops the face.
	 */
	private static byte[] loadSkin(UUID uuid) throws Exception {
		com.mojang.authlib.GameProfile profile = onClient(() -> {
			var conn = mc.getConnection();
			var info = conn == null ? null : conn.getPlayerInfo(uuid);
			return info == null ? null : info.getProfile();
		});
		//? if >=1.21.9 {
		var session = mc.services().sessionService();
		//?} else
		//var session = mc.getMinecraftSessionService();
		try {
			if (profile == null || session.getTextures(profile).skin() == null) {
				var result = session.fetchProfile(uuid, false);
				if (result != null) profile = result.profile();
			}
			var tex = profile == null ? null : session.getTextures(profile).skin();
			if (tex != null) {
				URI url = URI.create(tex.getUrl().replaceFirst("^http:", "https:"));
				if ("textures.minecraft.net".equals(url.getHost())) {
					var r = skinHttp.send(java.net.http.HttpRequest.newBuilder(url).timeout(java.time.Duration.ofSeconds(10)).build(), java.net.http.HttpResponse.BodyHandlers.ofByteArray());
					if (r.statusCode() == 200) return r.body();
				}
			}
		} catch (Exception e) {
			LitWeb.LOG.debug("No skin for {}", uuid, e); // offline server or Mojang unreachable: use the default skin
		}
		//? if >=1.21.9 {
		Identifier path = net.minecraft.client.resources.DefaultPlayerSkin.get(uuid).body().texturePath();
		//?} else
		//Identifier path = net.minecraft.client.resources.DefaultPlayerSkin.get(uuid).texture();
		try (InputStream in = mc.getResourceManager().open(path)) {
			return in.readAllBytes();
		}
	}

	private static void texture(HttpExchange ex, String path) throws IOException {
		// /tex/<namespace>/<path> where the sprite id is <namespace>:<path>
		int slash = path.indexOf('/');
		if (slash < 0 || path.contains("..")) throw new HttpError(404, "Not found");
		Identifier id = Identifier.tryBuild(path.substring(0, slash), "textures/" + path.substring(slash + 1) + ".png");
		if (id == null) throw new HttpError(404, "Not found");
		var res = mc.getResourceManager().getResource(id);
		if (res.isEmpty()) {
			Identifier sprite = id.withPath(path.substring(slash + 1));
			byte[] png;
			try {
				png = onClient(() -> Recorder.png(sprite));
			} catch (Exception e) {
				throw new IOException(e);
			}
			if (png == null) throw new HttpError(404, "Not found");
			ex.getResponseHeaders().set("Cache-Control", "no-cache");
			send(ex, 200, "image/png", png);
			return;
		}
		try (InputStream in = res.get().open()) {
			ex.getResponseHeaders().set("Cache-Control", "no-cache");
			send(ex, 200, "image/png", in.readAllBytes());
		}
	}

	private static void file(HttpExchange ex, String path) throws IOException {
		if (path.contains("..")) throw new HttpError(404, "Not found");
		try (InputStream in = WebServer.class.getResourceAsStream("/web" + path)) {
			if (in == null) throw new HttpError(404, "Not found");
			String type = path.endsWith(".html") ? "text/html; charset=utf-8"
				: path.endsWith(".js") ? "text/javascript; charset=utf-8"
				: path.endsWith(".css") ? "text/css; charset=utf-8"
				: path.endsWith(".svg") ? "image/svg+xml" : "application/octet-stream";
			ex.getResponseHeaders().set("Cache-Control", "no-cache");
			send(ex, 200, type, in.readAllBytes());
		}
	}

	private static final class HttpError extends IOException {
		private static final long serialVersionUID = 1L;

		final int code;

		HttpError(int code, String message) {
			super(message);
			this.code = code;
		}
	}

	private static <T> T onClient(Supplier<T> task) throws Exception {
		return mc.submit(task).get(30, TimeUnit.SECONDS);
	}

	private static final Map<String, Map.Entry<Long, String>> playersCache = new HashMap<>();

	/** One answer per share for 600 ms, so every window and the phone share it instead of tripping the server's limit. */
	private static String players(String id) throws Exception {
		synchronized (playersCache) { // not WebServer.class: the client thread takes that in localSubstitutes while this waits on it
			var cached = playersCache.get(id);
			if (cached != null && System.currentTimeMillis() - cached.getKey() < 600) return cached.getValue();
			String json = new String(await(Bridge.request("players", id, new byte[0])), StandardCharsets.UTF_8);
			playersCache.put(id, Map.entry(System.currentTimeMillis(), json));
			return json;
		}
	}

	private static byte[] await(java.util.concurrent.CompletableFuture<byte[]> f) throws Exception {
		try {
			return f.get();
		} catch (ExecutionException e) {
			throw e.getCause() instanceof Exception c ? c : e;
		}
	}

	private static JsonArray boxes(List<int[]> boxes) {
		JsonArray a = new JsonArray();
		for (int[] b : boxes) a.add(ints(b));
		return a;
	}

	private static JsonArray ints(int... v) {
		JsonArray a = new JsonArray();
		for (int i : v) a.add(i);
		return a;
	}

	static Map<String, String> query(@Nullable String raw) {
		Map<String, String> m = new HashMap<>();
		if (raw == null) return m;
		for (String kv : raw.split("&")) {
			int i = kv.indexOf('=');
			if (i > 0) m.put(URLDecoder.decode(kv.substring(0, i), StandardCharsets.UTF_8), URLDecoder.decode(kv.substring(i + 1), StandardCharsets.UTF_8));
		}
		return m;
	}

	private static void json(HttpExchange ex, int code, JsonObject body) throws IOException {
		ex.getResponseHeaders().set("Cache-Control", "no-store");
		send(ex, code, "application/json", body.toString().getBytes(StandardCharsets.UTF_8));
	}

	private static void error(HttpExchange ex, int code, String message) throws IOException {
		JsonObject o = new JsonObject();
		o.addProperty("error", message);
		json(ex, code, o);
	}

	private static void send(HttpExchange ex, int code, String type, byte[] body) throws IOException {
		ex.getResponseHeaders().set("Content-Type", type);
		String accept = ex.getRequestHeaders().getFirst("Accept-Encoding");
		if (body.length > 1024 && accept != null && accept.contains("gzip") && !type.startsWith("image/")) {
			ByteArrayOutputStream z = new ByteArrayOutputStream();
			try (GZIPOutputStream gz = new GZIPOutputStream(z)) {
				gz.write(body);
			}
			body = z.toByteArray();
			ex.getResponseHeaders().set("Content-Encoding", "gzip");
		}
		ex.sendResponseHeaders(code, body.length);
		try (OutputStream out = ex.getResponseBody()) {
			out.write(body);
		}
	}

	private WebServer() {}
}
