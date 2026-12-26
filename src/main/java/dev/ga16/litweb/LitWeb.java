package dev.ga16.litweb;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.reflect.TypeToken;
import dev.ga16.litweb.Net.Reply;
import dev.ga16.litweb.Net.Req;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.Reader;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.zip.DeflaterOutputStream;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.networking.v1.PayloadTypeRegistry;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
//? if >=1.21.11
import net.minecraft.server.permissions.Permissions;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.storage.LevelResource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Server half: reads world regions for the web viewer, stores schematics that players
 * choose to share, and diffs them against the live world to report build progress.
 */
public final class LitWeb implements ModInitializer {
	public static final Logger LOG = LoggerFactory.getLogger("litweb");
	/** This jar's mod version, such as "0.3.2+26.3". */
	public static final String VERSION = FabricLoader.getInstance().getModContainer("litweb").map(m -> m.getMetadata().getVersion().getFriendlyString()).orElse("");
	/** Region reads run on the server thread, so they get a smaller cap than local views. */
	static final int SERVER_READ_MAX = 4_194_304;
	static final int MAX_UPLOAD_BYTES = 32 << 20;
	/** Players one schematic can be shared with by name; keeps index.json and the list push small. */
	static final int MAX_PLAYERS = 100;
	/** Characters of designer notes per schematic; the whole list is pushed to every player on each change. */
	static final int MAX_NOTES = 4000;
	/** Other parts one schematic can be connected to, such as the Nether half of a farm. */
	static final int MAX_LINKS = 8;
	/** Blocks around a share's box in which players who turned it on still show; farther out they are left out, not clamped. */
	static final int NEAR = 8;
	/** Notes pinned to blocks per schematic, and characters per note; they go out with the list like the notes. */
	static final int MAX_PINS = 50, MAX_PIN = 200;
	/** Characters of a share's name; it goes out with the list too. */
	static final int MAX_NAME = 100;
	/** Blocks of decoded shares kept in memory; the least recently used beyond it are read from disk again when needed. */
	static final long LOADED_MAX = 4L * Volume.MAX_VOLUME;
	/** Each player's allowance for heavy requests, in blocks read or decoded and bytes sent: a burst, refilled at REFILL per second. */
	static final long BURST = 2L * Volume.MAX_VOLUME, REFILL = 2_000_000;
	/** Refusal while the allowance is in debt; clients match this text, so it stays as it is. */
	public static final String BUSY = "You've asked the server for a lot at once. Try again in a few seconds.";
	private static final java.lang.reflect.@org.jspecify.annotations.Nullable Method VANISHED = vanishCheck();
	private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
	// Skip the private roster entirely when constructing a player's list, even for older clients.
	private static final Gson LIST = new GsonBuilder().registerTypeAdapter(ConstructionZones.class,
		(com.google.gson.JsonSerializer<ConstructionZones>) (zones, type, context) -> com.google.gson.JsonNull.INSTANCE).create();

	/** Metadata for one shared schematic; the blocks live in <id>.bin. */
	public static final class Shared {
		public String id, name, owner, ownerName, dim, author;
		public int[] origin, size;
		public long updated;
		/** Who can see it besides the owner and operators: everyone | players | private. Null (older index.json) = everyone. */
		public @org.jspecify.annotations.Nullable String access;
		/** Player UUID -> name; the players who can see it when access is "players". */
		public Map<String, String> players = new LinkedHashMap<>();
		/** Player UUID -> blocks they placed that match the schematic, counted since it was shared. */
		public Map<String, Contributor> contributors = new LinkedHashMap<>();
		/** Player UUID -> whether they accepted it into their list. No entry = their share request is still pending. */
		public Map<String, Boolean> answers = new LinkedHashMap<>();
		/** Blocks of terrain captured around it (0 = none); the snapshot lives in <id>.terrain.bin. */
		public int margin;
		/** When the surroundings were captured, and how many of their chunks the server had loaded then. */
		public long captured;
		public int chunks, chunksCaptured;
		/** Whether <id>.litematic holds the Litematica placement with its schematic, chest and hopper contents included. */
		public boolean placement;
		/** What the designer wants builders to know: rates, build order, how to turn it on. Null = none. */
		public @org.jspecify.annotations.Nullable String notes;
		/** Ids of the other parts of the same farm, often in another dimension. Both sides list each other. */
		public List<String> links = new ArrayList<>();
		/** Schematic block id -> block ids the owner accepts in its place. Only the owner or an operator changes it. */
		public Map<String, List<String>> substitutes = new LinkedHashMap<>();
		/** UUIDs of the players who chose to show where they stand in it to everyone who can see it. */
		public List<String> positions = new ArrayList<>();
		/** Notes the owner pinned to blocks, numbered in this order. */
		public List<Pin> pins = new ArrayList<>();
		private ConstructionZones construction = new ConstructionZones(List.of());
		private transient MaterialClaims claims = new MaterialClaims();
		private Map<String, Suggestion> suggestions = new LinkedHashMap<>(); // one pending suggestion per builder
		private Map<String, String> acceptedSwaps = new LinkedHashMap<>(); // last accepted suggestion id per sender
		/** Volume.hash of its blocks; null until set. */
		public @org.jspecify.annotations.Nullable String hash;
	}

	private record Suggestion(String id, String name, JsonArray swaps) {}

	/** A note on one block, which is given from the schematic's corner, so it moves with the build. */
	public static final class Pin {
		public int[] at;
		public String text;
	}

	public static final class Contributor {
		public String name;
		public int placed;
		public long last;
	}

	private static @org.jspecify.annotations.Nullable LitWeb instance;
	private static boolean placedFailed;
	private @org.jspecify.annotations.Nullable MinecraftServer server;
	private boolean contributorsDirty, flushFailed;
	/** Positions already credited, so breaking and re-placing a block doesn't count twice. Saved as <id>.credited. */
	private final Map<String, java.util.BitSet> credited = new HashMap<>();
	private final Set<String> creditedDirty = new HashSet<>();

	private final Map<String, Shared> shared = new LinkedHashMap<>();
	private record ClaimScan(MaterialClaims board, List<Runnable> waiting) {}
	private @org.jspecify.annotations.Nullable ClaimScan claimScan;
	private final LivePublisher live = new LivePublisher(shared);
	/** Decoded shares, least recently used first; cache() keeps them within LOADED_MAX blocks. */
	private final LinkedHashMap<String, Volume> loaded = new LinkedHashMap<>(16, 0.75f, true);
	/** What each share's containers should hold, from <id>.contents.json; absent for shares uploaded before contents were checked. */
	private final Map<String, java.util.Optional<List<Contents.Want>>> wants = new HashMap<>();
	private final Map<UUID, ByteArrayOutputStream> uploads = new HashMap<>();
	private final Map<UUID, Boolean> zoneClients = new HashMap<>();
	private final Map<UUID, Long> lastStatus = new HashMap<>();
	private final Map<UUID, long[]> allowance = new HashMap<>(); // {blocks left, when last refilled}
	private final Map<UUID, Long> lastPortals = new HashMap<>();
	private final Map<String, Long> lastPlayers = new HashMap<>(); // per player and share, so two windows on two builds both get answers
	private final Properties config = new Properties();
	private Path dir;
	/** This world's index.json once it has been read (or moved aside), so a list that failed to load is never saved over it. */
	private @org.jspecify.annotations.Nullable Path index;

	@Override
	public void onInitialize() {
		//? if >=26.1 {
		PayloadTypeRegistry.serverboundPlay().register(Req.TYPE, Req.CODEC);
		PayloadTypeRegistry.clientboundPlay().register(Reply.TYPE, Reply.CODEC);
		//?} else {
		/*PayloadTypeRegistry.playC2S().register(Req.TYPE, Req.CODEC);
		PayloadTypeRegistry.playS2C().register(Reply.TYPE, Reply.CODEC);
		*///?}
		instance = this;
		new LiveCommands(live, shared);
		ServerLifecycleEvents.SERVER_STOPPING.register(s -> live.stop());
		ServerLifecycleEvents.SERVER_STARTED.register(this::load);
		//? if >=26.3 {
		Farm.init();
		ServerLifecycleEvents.SERVER_STOPPING.register(s -> {
			flushContributors();
			Farm.stop();
		});
		//?} else {
		/*ServerLifecycleEvents.SERVER_STOPPING.register(s -> flushContributors());
		*///?}
		// Contribution counts change on every placed block; save and push them at most every 5 seconds.
		net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents.END_SERVER_TICK.register(s -> {
			live.tick();
			if (s.getTickCount() % 20 == 0) for (ServerPlayer player : s.getPlayerList().getPlayers()) {
				Boolean manager = zoneClients.get(player.getUUID());
				if (manager != null && manager != isOp(player)) {
					zoneClients.put(player.getUUID(), !manager);
					send(player, Net.PUSH_LIST, "", listJson(player));
				}
			}
			if (s.getTickCount() % 100 == 0) flushContributors();
		});
		ServerPlayConnectionEvents.DISCONNECT.register((h, s) -> {
			uploads.remove(h.player.getUUID());
			lastStatus.remove(h.player.getUUID());
			zoneClients.remove(h.player.getUUID());
			if (allowance(h.player)[0] >= BURST) allowance.remove(h.player.getUUID()); // a partly spent allowance stays across a rejoin
			lastPortals.remove(h.player.getUUID());
			lastPlayers.keySet().removeIf(k -> k.startsWith(h.player.getStringUUID()));
		});
		ServerPlayNetworking.registerGlobalReceiver(Req.TYPE, (req, ctx) -> {
			ServerPlayer player = ctx.player();
			try {
				handle(ctx.server(), player, req);
			} catch (IOException e) { // expected refusals: permission, limits, missing schematic
				send(player, req.req(), e.getMessage(), new byte[0]);
			} catch (Exception e) {
				LOG.warn("Request {} from {} failed", req.op(), player.getName().getString(), e);
				send(player, req.req(), e.getMessage() == null ? e.toString() : e.getMessage(), new byte[0]);
			}
		});
	}

	private void load(MinecraftServer server) {
		this.server = server;
		claimScan = null;
		zoneClients.clear();
		index = null;
		shared.clear();
		loaded.clear();
		wants.clear();
		credited.clear();
		creditedDirty.clear();
		allowance.clear();
		contributorsDirty = flushFailed = false;
		Path cfg = FabricLoader.getInstance().getConfigDir().resolve("litweb-server.properties");
		config.clear();
		config.setProperty("live-publishing", "false");
		config.setProperty("region-read", "ops");
		config.setProperty("shared-progress", "everyone");
		config.setProperty("max-shared-per-player", "20");
		config.setProperty("terrain-capture", "ops");
		config.setProperty("terrain-max-margin", "32");
		config.setProperty("player-positions", "everyone");
		boolean hashed = false;
		try {
			if (Files.exists(cfg)) {
				try (Reader r = Files.newBufferedReader(cfg)) {
					config.load(r);
				}
			} else {
				try (Writer w = Files.newBufferedWriter(cfg)) {
					config.store(w, "Litescape. region-read / shared-progress / terrain-capture / player-positions: ops | everyone | none");
				}
			}
			dir = server.getWorldPath(LevelResource.ROOT).resolve("litweb");
			Files.createDirectories(dir);
			Path file = dir.resolve("index.json");
			List<Shared> list = SaveFile.read(file, json -> GSON.fromJson(json, new TypeToken<List<Shared>>() {}.getType()));
			if (list != null) for (Shared s : list) {
				if (s == null) continue; // a trailing comma left by a hand edit
				if (s.contributors == null) s.contributors = new LinkedHashMap<>(); // index.json from before contributors existed
				if (s.players == null) s.players = new LinkedHashMap<>(); // index.json from before access existed
				if (s.answers == null) s.answers = new LinkedHashMap<>(); // index.json from before share requests existed
				if (s.links == null) s.links = new ArrayList<>(); // index.json from before connected parts existed
				if (s.substitutes == null) s.substitutes = new LinkedHashMap<>(); // index.json from before substitutions existed
				if (s.positions == null) s.positions = new ArrayList<>(); // index.json from before player positions existed
				if (s.acceptedSwaps == null) s.acceptedSwaps = new LinkedHashMap<>();
				if (s.suggestions == null) s.suggestions = new LinkedHashMap<>();
				if (s.construction == null) s.construction = new ConstructionZones(List.of());
				if (s.pins == null) s.pins = new ArrayList<>(); // index.json from before pinned notes existed
				if (s.name != null) s.name = text(s.name, MAX_NAME); // index.json from before names were limited
				if (s.author != null) s.author = text(s.author, 64);
				if (s.hash == null) { // index.json from before hashes existed; a share whose blocks won't read just doesn't group
					try {
						s.hash = Volume.decode(Files.readAllBytes(dir.resolve(s.id + ".bin"))).hash();
						hashed = true;
					} catch (IOException | IllegalArgumentException e) {
						LOG.warn("Could not read the blocks of shared schematic {}", s.id, e);
					}
				}
				shared.put(s.id, s);
			}
			index = file;
			live.load(server, dir, config);
		} catch (IOException e) {
			if (server.isDedicatedServer()) {
				config.setProperty("live-publishing", "false");
				live.load(server, server.getWorldPath(LevelResource.ROOT).resolve("litweb"), config);
			}
			LOG.error("Could not load the shared schematics, so changes to them won't be saved until the server restarts", e);
			return;
		}
		try {
			if (hashed) saveIndexAndBroadcast(server);
		} catch (IOException e) {
			LOG.warn("Loaded the shared schematics but could not save their block hashes to {}", index, e);
		}
	}

	private boolean allowed(ServerPlayer player, String key) {
		return switch (config.getProperty(key, "ops")) {
			case "everyone" -> true;
			case "ops" -> isOp(player);
			default -> false;
		};
	}

	private static ServerLevel serverLevel(ServerPlayer player) {
		//? if >=1.21.6 {
		return player.level();
		//?} else
		//return player.serverLevel();
	}

	private static boolean isOp(ServerPlayer player) {
		//? if >=1.21.11 {
		return player.permissions().hasPermission(Permissions.COMMANDS_GAMEMASTER);
		//?} else
		//return player.hasPermissions(2);
	}

	static boolean canManage(ServerPlayer player, Shared s) {
		return s.owner.equals(player.getStringUUID()) || isOp(player);
	}

	static boolean listed(Shared s, String uuid) {
		return s.access == null || s.access.equals("everyone") || s.owner.equals(uuid)
			|| s.access.equals("players") && s.players.containsKey(uuid);
	}

	static boolean canSee(ServerPlayer player, Shared s) {
		return listed(s, player.getStringUUID()) || isOp(player);
	}

	private void handle(MinecraftServer server, ServerPlayer player, Req req) throws IOException {
		switch (req.op()) {
			case "list" -> {
				if ("zones-v1".equals(req.arg())) zoneClients.put(player.getUUID(), isOp(player));
				else zoneClients.remove(player.getUUID());
				send(player, req.req(), "", listJson(player));
			}
			case "config" -> {
				JsonObject o = new JsonObject();
				o.addProperty("capture", allowed(player, "terrain-capture"));
				o.addProperty("maxMargin", maxMargin());
				o.addProperty("version", VERSION); // older servers leave it out, which tells the client they are older
				o.addProperty("materialClaims", true);
				o.addProperty("zones", 1);
				o.addProperty("positions", allowed(player, "player-positions"));
				send(player, req.req(), "", GSON.toJson(o).getBytes(StandardCharsets.UTF_8));
			}
			case "terrain" -> {
				Shared s = require(player, req.arg());
				Path file = dir.resolve(s.id + ".terrain.bin");
				if (s.margin == 0 || !Files.exists(file)) throw new IOException("No surroundings were captured for this schematic");
				sendFile(player, req.req(), file);
			}
			case "capture" -> { // Recapture, or change how much surrounding terrain to keep
				JsonObject a = GSON.fromJson(req.arg(), JsonObject.class);
				Shared s = require(player, a.get("id").getAsString());
				if (!canManage(player, s)) throw new IOException("Only " + s.ownerName + " or an operator can recapture its surroundings");
				ServerLevel level = server.getLevel(ResourceKey.create(Registries.DIMENSION, Identifier.parse(s.dim)));
				if (level == null) throw new IOException("Dimension " + s.dim + " does not exist");
				afford(player);
				capture(player, s, volume(s, player, true), level, a.get("margin").getAsInt());
				saveIndexAndBroadcast(server);
				send(player, req.req(), "", new byte[0]);
			}
			case "region" -> {
				if (!allowed(player, "region-read")) throw new IOException("no-permission");
				List<int[]> boxes = readBoxes(req.data());
				int[] u = Volume.union(boxes);
				long volume = Volume.blocks((long) u[3] - u[0] + 1, (long) u[4] - u[1] + 1, (long) u[5] - u[2] + 1);
				long read = 0; // each box is read on its own, so overlapping boxes cost more than their union
				for (int[] b : boxes) read += Math.min(SERVER_READ_MAX + 1L, Volume.blocks(Math.abs((long) b[3] - b[0]) + 1, Math.abs((long) b[4] - b[1]) + 1, Math.abs((long) b[5] - b[2]) + 1));
				if (volume > SERVER_READ_MAX || read > SERVER_READ_MAX) throw new IOException("Area is too large for a server read (" + Math.max(volume, read) + " > " + SERVER_READ_MAX + " blocks)");
				afford(player);
				spend(player, Math.max(volume, read));
				ServerLevel level = serverLevel(player);
				Volume v = Volume.ofBoxes(boxes);
				v.fill(boxes, loadedOnly(level));
				send(player, req.req(), "", v.encode());
			}
			case "get" -> {
				Shared s = require(player, req.arg());
				sendFile(player, req.req(), dir.resolve(s.id + ".bin"));
			}
			case "placement" -> {
				Shared s = require(player, req.arg());
				Path file = dir.resolve(s.id + ".litematic");
				if (!s.placement || !Files.exists(file)) throw new IOException("This schematic was shared without its Litematica placement. Ask its owner to update the copy.");
				sendFile(player, req.req(), file);
			}
			case "status" -> {
				if (!allowed(player, "shared-progress")) throw new IOException("no-permission");
				long now = System.currentTimeMillis();
				if (now - lastStatus.getOrDefault(player.getUUID(), 0L) < 750) throw new IOException("rate-limited");
				lastStatus.put(player.getUUID(), now);
				Shared s = require(player, req.arg());
				ServerLevel level = server.getLevel(ResourceKey.create(Registries.DIMENSION, Identifier.parse(s.dim)));
				if (level == null) throw new IOException("Dimension " + s.dim + " does not exist");
				// data: empty from old clients, else version (1 substitutes, 2 contents, 3 material shortfalls), then optional swaps as JSON.
				byte[] d = req.data();
				List<Block[]> swaps;
				try {
					swaps = d.length > 1 ? Volume.swaps(new String(d, 1, d.length - 1, java.nio.charset.StandardCharsets.UTF_8)) : null;
				} catch (RuntimeException e) {
					throw new IOException(e.getMessage() == null ? "Bad swaps" : e.getMessage());
				}
				// What is in real containers goes only to those who may read any region; alone in their own world, the host may.
				boolean detail = allowed(player, "region-read") || !server.isDedicatedServer() && server.getPlayerCount() == 1;
				send(player, req.req(), "", status(volume(s, player, true), level, s.substitutes, d.length > 0 ? d[0] : 0, swaps, wants(s).orElse(null), detail));
			}
			case "upload" -> upload(server, player, req);
			case "swaps", "suggest", "answerSwaps" -> {
				String id = swapRequest(server, player, req.op(), GSON.fromJson(req.arg(), JsonObject.class));
				send(player, req.req(), "", id.getBytes(StandardCharsets.UTF_8));
			}
			case "zones-v1" -> {
				if (req.arg().length() > 4096) throw new IOException("Invalid construction zone");
				JsonObject edited;
				try {
					edited = zones(server, player, GSON.fromJson(req.arg(), JsonObject.class));
				} catch (IllegalArgumentException | IllegalStateException | NullPointerException | ClassCastException | com.google.gson.JsonParseException e) {
					throw new IOException("Invalid construction zone");
				}
				send(player, req.req(), "", edited.toString().getBytes(StandardCharsets.UTF_8));
			}
			case "claims" -> {
				if (req.arg().length() > 1024) throw new IOException("Invalid material");
				JsonObject a = GSON.fromJson(req.arg(), JsonObject.class);
				Shared s = currentShare(player, a);
				afford(player);
				spend(player, a.has("row") ? 65536 : 4096);
				if (s.placement && s.claims.needsPlacement(a)) {
					int id = req.req();
					indexPlacement(server, player, s, () -> {
						if (server.getPlayerList().getPlayer(player.getUUID()) != player) return;
						try {
							replyClaim(server, player, id, a, currentShare(player, a));
						} catch (IOException | RuntimeException e) {
							send(player, id, e.getMessage() == null ? "Invalid material" : e.getMessage(), new byte[0]);
						}
					});
				} else replyClaim(server, player, req.req(), a, s);
			}
			case "access" -> {
				JsonObject a = GSON.fromJson(req.arg(), JsonObject.class);
				Shared s = require(player, a.get("id").getAsString());
				if (!canManage(player, s)) throw new IOException("Only " + s.ownerName + " or an operator can change who sees this schematic");
				String access = a.get("access").getAsString();
				if (!List.of("everyone", "players", "private").contains(access)) throw new IOException("Unknown access " + access);
				Map<String, String> players = new LinkedHashMap<>();
				for (var e : a.getAsJsonObject("players").entrySet()) {
					String name = e.getValue().getAsString();
					if (players.size() >= MAX_PLAYERS || !name.matches("[\\w.]{1,32}")) throw new IOException("Bad player list");
					players.put(UUID.fromString(e.getKey()).toString(), name); // throws on a bad UUID
				}
				changeAccess(server, s, access, players);
				send(player, req.req(), "", new byte[0]);
			}
			case "notes" -> {
				JsonObject a = GSON.fromJson(req.arg(), JsonObject.class);
				Shared s = require(player, a.get("id").getAsString());
				if (!canManage(player, s)) throw new IOException("Only " + s.ownerName + " or an operator can edit the notes");
				String notes = a.get("notes").getAsString().strip();
				if (notes.length() > MAX_NOTES) throw new IOException("Notes can be at most " + MAX_NOTES + " characters");
				s.notes = notes.isEmpty() ? null : notes;
				saveIndexAndBroadcast(server);
				send(player, req.req(), "", new byte[0]);
			}
			case "pins" -> {
				JsonObject a = GSON.fromJson(req.arg(), JsonObject.class);
				pins(server, player, a.get("id").getAsString(), a.getAsJsonArray("pins"));
				send(player, req.req(), "", new byte[0]);
			}
			case "substitutes" -> {
				JsonObject a = GSON.fromJson(req.arg(), JsonObject.class);
				Shared s = require(player, a.get("id").getAsString());
				if (!canManage(player, s)) throw new IOException("Only " + s.ownerName + " or an operator can change which blocks this build accepts");
				try {
					s.substitutes = Volume.substitutes(a.getAsJsonObject("substitutes"));
				} catch (IllegalArgumentException | IllegalStateException e) {
					throw new IOException(e.getMessage());
				}
				saveIndexAndBroadcast(server);
				send(player, req.req(), "", new byte[0]);
			}
			case "link" -> { // connect two parts of one farm, or take one out
				JsonObject a = GSON.fromJson(req.arg(), JsonObject.class);
				Shared s = require(player, a.get("id").getAsString()), o = require(player, a.get("other").getAsString());
				if (s == o) throw new IOException("A schematic can't be connected to itself");
				if (!canManage(player, s) || !canManage(player, o)) throw new IOException("Only the owner of both schematics or an operator can connect them");
				if (a.get("linked").getAsBoolean()) {
					if (!s.links.contains(o.id) && (s.links.size() >= MAX_LINKS || o.links.size() >= MAX_LINKS)) {
						throw new IOException("A schematic can have at most " + MAX_LINKS + " connected parts");
					}
					if (!s.links.contains(o.id)) s.links.add(o.id);
					if (!o.links.contains(s.id)) o.links.add(s.id);
				} else {
					s.links.remove(o.id);
					o.links.remove(s.id);
				}
				saveIndexAndBroadcast(server);
				send(player, req.req(), "", new byte[0]);
			}
			case "recipes" -> {
				afford(player);
				spend(player, 1 << 20); // the item list it reads inflates to at most 1 MiB
				byte[] table = Recipes.table(server, serverLevel(player), req.data());
				spend(player, table.length);
				send(player, req.req(), "", table);
			}
			case "portals" -> { // where its portals and its parts' portals lead
				if (!allowed(player, "shared-progress")) throw new IOException("no-permission");
				long now = System.currentTimeMillis();
				if (now - lastPortals.getOrDefault(player.getUUID(), 0L) < 2000) throw new IOException("rate-limited");
				lastPortals.put(player.getUUID(), now);
				Shared s = require(player, req.arg());
				List<Shared> parts = new ArrayList<>(List.of(s));
				for (String id : s.links) {
					Shared o = shared.get(id);
					if (o != null && canSee(player, o)) parts.add(o);
				}
				Map<String, Volume> volumes = new HashMap<>();
				for (Shared p : parts) volumes.put(p.id, volume(p, player, true));
				// The whole portal index is region-read; alone in their own world, the host sees it all anyway.
				boolean everywhere = allowed(player, "region-read") || !server.isDedicatedServer() && server.getPlayerCount() == 1;
				send(player, req.req(), "", GSON.toJson(Portals.check(server, parts, volumes, everywhere)).getBytes(StandardCharsets.UTF_8));
			}
			case "where" -> { // show or stop showing where this player stands in one share
				JsonObject a = GSON.fromJson(req.arg(), JsonObject.class);
				Shared s = require(player, a.get("id").getAsString());
				boolean on = a.get("on").getAsBoolean();
				if (on && !allowed(player, "player-positions")) throw new IOException("This server doesn't let you show where you are.");
				s.positions.remove(player.getStringUUID());
				if (on) s.positions.add(player.getStringUUID());
				saveIndexAndBroadcast(server);
				send(player, req.req(), "", new byte[0]);
			}
			case "players" -> {
				long now = System.currentTimeMillis();
				String key = player.getStringUUID() + req.arg();
				if (now - lastPlayers.getOrDefault(key, 0L) < 500) throw new IOException("rate-limited");
				byte[] out = GSON.toJson(players(server, player, req.arg())).getBytes(StandardCharsets.UTF_8);
				lastPlayers.put(key, now); // only for shares the player can see, so made-up ids don't fill the map
				send(player, req.req(), "", out);
			}
			case "answer" -> { // accept or deny someone else's share request
				JsonObject a = GSON.fromJson(req.arg(), JsonObject.class);
				Shared s = require(player, a.get("id").getAsString());
				if (s.owner.equals(player.getStringUUID())) throw new IOException("You can't answer your own share");
				s.answers.put(player.getStringUUID(), a.get("accept").getAsBoolean());
				saveIndexAndBroadcast(server);
				send(player, req.req(), "", new byte[0]);
			}
			case "delete" -> {
				Shared s = require(player, req.arg());
				if (!canManage(player, s)) throw new IOException("Only " + s.ownerName + " or an operator can stop sharing this schematic");
				forget(s.id);
				for (Shared o : shared.values()) o.links.remove(s.id);
				saveIndexAndBroadcast(server);
				send(player, req.req(), "", new byte[0]);
			}
			default -> throw new IOException("Unknown op " + req.op());
		}
	}

	private void upload(MinecraftServer server, ServerPlayer player, Req req) throws IOException {
		index(); // refuse before writing its files or listing it
		JsonObject meta = GSON.fromJson(req.arg(), JsonObject.class);
		int part = meta.get("part").getAsInt(), parts = meta.get("parts").getAsInt();
		if (part == 0) {
			uploads.remove(player.getUUID());
			afford(player);
		}
		ByteArrayOutputStream buf = part == 0 ? new ByteArrayOutputStream() : uploads.get(player.getUUID());
		if (buf == null) throw new IOException("Upload out of order");
		if (buf.size() + req.data().length > MAX_UPLOAD_BYTES) {
			uploads.remove(player.getUUID());
			throw new IOException("Schematic is too large to share");
		}
		buf.write(req.data());
		uploads.put(player.getUUID(), buf);
		if (part < parts - 1) return; // the client waits for the reply to the last part only
		uploads.remove(player.getUUID());
		afford(player);

		byte[] all = buf.toByteArray();
		spend(player, all.length);
		// The last `placement` bytes are the Litematica placement, which old clients omit.
		int placementLen = meta.has("placement") ? meta.get("placement").getAsInt() : 0;
		// Before it, the `contents` bytes say what its containers should hold, in world coordinates; old clients send none.
		int contentsLen = meta.has("contents") ? meta.get("contents").getAsInt() : -1;
		if (placementLen < 0 || placementLen >= all.length || contentsLen > all.length - placementLen) throw new IOException("Bad upload");
		byte[] data = Arrays.copyOf(all, all.length - placementLen - Math.max(0, contentsLen));
		Volume v;
		try {
			v = Volume.decode(data); // validates before anything touches disk
		} catch (IOException | RuntimeException e) {
			spend(player, Volume.MAX_VOLUME); // what decoding may have cost before it failed
			throw e;
		}
		spend(player, v.blocks.length);
		List<Contents.Want> filled = null;
		if (contentsLen >= 0) {
			try {
				String json = new String(all, data.length, contentsLen, StandardCharsets.UTF_8);
				filled = new ArrayList<>(Contents.fromJson(GSON.fromJson(json, com.google.gson.JsonArray.class), server.registryAccess(), v.blocks.length));
			} catch (RuntimeException e) {
				throw new IOException("Bad upload");
			}
		}
		int[] upBox = {v.x0, v.y0, v.z0, v.x0 + v.sx - 1, v.y0 + v.sy - 1, v.z0 + v.sz - 1};
		String owner = player.getStringUUID();
		String id = UUID.nameUUIDFromBytes((owner + ":" + meta.get("key").getAsString()).getBytes(StandardCharsets.UTF_8)).toString();
		Shared s = new Shared();
		s.id = id;
		s.name = text(meta.get("name").getAsString(), MAX_NAME);
		s.owner = owner;
		s.ownerName = player.getName().getString();
		s.dim = player.level().dimension().identifier().toString();
		s.updated = System.currentTimeMillis();
		if (meta.has("author")) s.author = text(meta.get("author").getAsString(), 64);
		s.access = "private"; // new shares stay with the owner until they choose who else sees them
		Shared old = shared.get(id);
		// The owner's other shares that this one overlaps, and those the joint box then reaches, fold into it.
		List<Shared> over = new ArrayList<>();
		int[] box = {v.x0, v.y0, v.z0, v.x0 + v.sx - 1, v.y0 + v.sy - 1, v.z0 + v.sz - 1};
		for (boolean grew = true; grew; ) {
			grew = false;
			for (Shared o : shared.values()) {
				if (o.id.equals(id) || over.contains(o) || !o.owner.equals(owner) || !o.dim.equals(s.dim) || !overlaps(box, o)) continue;
				over.add(o);
				box = Volume.union(List.of(box, boxOf(o)));
				grew = true;
			}
		}
		long mine = shared.values().stream().filter(o -> o.owner.equals(owner) && !o.id.equals(id)).count() - over.size(); // folded shares free their slots
		if (mine >= Integer.parseInt(config.getProperty("max-shared-per-player", "20"))) {
			throw new IOException("You are already sharing " + mine + " schematics. Stop sharing one first.");
		}
		// Who can see it and what it says come from the share players already know; contributors and links from all of them.
		Shared keep = old != null ? old : over.isEmpty() ? null : over.getFirst();
		if (keep != null) { // "Update copy" keeps who helped so far and who can see it
			s.contributors = new LinkedHashMap<>(keep.contributors); // copies, so a refused upload leaves the old share as it was
			s.access = keep.access;
			s.players = keep.players;
			s.answers = keep.answers;
			s.notes = keep.notes;
			s.links = new ArrayList<>(keep.links);
			s.substitutes = new LinkedHashMap<>(keep.substitutes);
			s.positions = new ArrayList<>(keep.positions);
		}
		if (old != null) s.suggestions = old.suggestions;
		if (old == null && meta.has("substitutes")) { // a new share takes the placement's list; Update copy keeps the share's
			JsonObject subs = GSON.toJsonTree(s.substitutes).getAsJsonObject();
			for (var e : meta.getAsJsonObject("substitutes").entrySet()) {
				if (!subs.has(e.getKey())) subs.add(e.getKey(), new com.google.gson.JsonArray());
				subs.getAsJsonArray(e.getKey()).addAll(e.getValue().getAsJsonArray());
			}
			try {
				s.substitutes = Volume.substitutes(subs);
			} catch (IllegalArgumentException | IllegalStateException e) {
				throw new IOException(e.getMessage());
			}
		}
		boolean whole = true; // whether the uploaded Litematica placement still covers the whole share
		byte[] bin = data;
		Set<String> gone = new HashSet<>();
		java.util.BitSet done = new java.util.BitSet();
		int[] up = {v.x0, v.y0, v.z0}, upSize = {v.sx, v.sy, v.sz}; // the placement's own box, before any fold
		if (!over.isEmpty()) {
			List<Volume> pieces = new ArrayList<>();
			for (Shared o : over) pieces.add(volume(o, player, false));
			if (filled != null) for (Shared o : over) { // the new upload wins where it has a block, as Volume.merge does
				for (Contents.Want w : wants(o).orElse(List.of())) if (!inside(upBox, w.pos()) || air(v, w.pos())) filled.add(w);
			}
			pieces.add(v); // the new upload wins where they disagree
			Volume merged;
			try {
				merged = Volume.merge(pieces);
				spend(player, merged.blocks.length);
			} catch (IllegalArgumentException e) {
				throw new IOException("This overlaps " + over.getFirst().name + ", and together they're too large to share. " + e.getMessage());
			}
			if (old != null) moveCredited(old, merged, done);
			for (Shared o : over) {
				java.util.BitSet theirs = new java.util.BitSet();
				moveCredited(o, merged, theirs);
				java.util.BitSet both = (java.util.BitSet) theirs.clone();
				both.and(done);
				done.or(theirs);
				gone.add(o.id);
				if (o == keep) continue;
				// A block placed where both shares lie was credited in each; take those back from players in both, in turn.
				int twice = both.cardinality();
				for (var e : o.contributors.entrySet()) {
					Contributor a = s.contributors.get(e.getKey()), b = e.getValue();
					Contributor c = new Contributor();
					c.name = a != null && a.last >= b.last ? a.name : b.name;
					c.last = a != null ? Math.max(a.last, b.last) : b.last;
					int cut = a != null ? Math.min(twice, Math.min(a.placed, b.placed)) : 0;
					twice -= cut;
					c.placed = (a != null ? a.placed : 0) + b.placed - cut;
					s.contributors.put(e.getKey(), c);
				}
				for (String l : o.links) if (!s.links.contains(l)) s.links.add(l);
			}
			s.links.removeIf(l -> l.equals(id) || gone.contains(l));
			whole = merged.sx == v.sx && merged.sy == v.sy && merged.sz == v.sz;
			v = merged;
			bin = v.encode();
		}
		s.origin = new int[] {v.x0, v.y0, v.z0};
		s.size = new int[] {v.sx, v.sy, v.sz};
		s.hash = v.hash();
		// A translation preserves the volume's axes. A fold or replacement may have an entirely different layout.
		if (old != null && over.isEmpty() && old.dim.equals(s.dim) && Arrays.equals(old.size, s.size) && s.hash.equals(old.hash))
			s.construction = new ConstructionZones(old.construction.entries());
		int[] was = keep == null ? null : boxOf(keep), now = boxOf(s);
		// Pins stay on their blocks: an update of the same size follows the placement (it may have moved), the rest stay put.
		List<Shared> pinned = new ArrayList<>(over);
		if (old != null) pinned.addFirst(old);
		for (Shared o : pinned) {
			int[] c = o == old && Arrays.equals(o.size, upSize) ? up : o.origin;
			for (Pin p : o.pins) {
				Pin q = new Pin();
				q.at = new int[] {p.at[0] + c[0] - s.origin[0], p.at[1] + c[1] - s.origin[1], p.at[2] + c[2] - s.origin[2]};
				q.text = p.text;
				if (inside(q.at, s.size) && s.pins.size() < MAX_PINS) s.pins.add(q);
			}
		}
		// Players turned it on for the box they saw; one that moves, grows or changes dimension starts with nobody shown.
		if (was != null && (!keep.dim.equals(s.dim) || now[0] < was[0] || now[1] < was[1] || now[2] < was[2] || now[3] > was[3] || now[4] > was[4] || now[5] > was[5])) s.positions = new ArrayList<>();
		// Old clients send no margin; they get no surroundings rather than stale ones from before a move.
		int margin = meta.has("margin") ? meta.get("margin").getAsInt() : 0;
		if (old != null && old.margin > 0 && margin == old.margin && !allowed(player, "terrain-capture")) {
			// Someone who may no longer capture keeps the snapshot while the schematic stays put; a move would leave it in the wrong place.
			if (!Arrays.equals(old.origin, s.origin) || !Arrays.equals(old.size, s.size)) {
				throw new IOException("This server no longer lets you capture surroundings, so they can't follow the move. Remove them in the Surroundings panel first.");
			}
			s.margin = old.margin;
			s.captured = old.captured;
			s.chunks = old.chunks;
			s.chunksCaptured = old.chunksCaptured;
		} else capture(player, s, v, serverLevel(player), margin);
		Files.write(dir.resolve(id + ".bin"), bin);
		Path placement = dir.resolve(id + ".litematic");
		// A placement that covers only part of a merged share would load only that part in Litematica.
		s.placement = placementLen > 0 && whole;
		if (s.placement) Files.write(placement, Arrays.copyOfRange(all, all.length - placementLen, all.length));
		else Files.deleteIfExists(placement);
		Path contents = dir.resolve(id + ".contents.json");
		if (filled != null) Files.writeString(contents, GSON.toJson(Contents.toJson(filled, server.registryAccess())));
		else Files.deleteIfExists(contents);
		shared.put(id, s);
		cache(loaded, id, v, LOADED_MAX);
		wants.put(id, java.util.Optional.ofNullable(filled));
		if (!gone.isEmpty()) {
			for (String g : gone) forget(g);
			for (Shared o : shared.values()) { // parts connected to a folded share now point at the merged one
				if (o.links.removeIf(gone::contains) && !o.id.equals(id) && !o.links.contains(id)) o.links.add(id);
			}
			credited.put(id, done);
			creditedDirty.remove(id);
			Files.write(dir.resolve(id + ".credited"), done.toByteArray());
		}
		saveIndexAndBroadcast(server);
		send(player, req.req(), "", id.getBytes(StandardCharsets.UTF_8));
	}

	/** Server thread. The game test sends the same requests on behalf of other players. */
	public static String swapRequest(MinecraftServer server, ServerPlayer player, String op, JsonObject a) throws IOException {
		LitWeb w = instance;
		if (w == null) throw new IOException("That schematic is no longer shared");
		Shared s = w.require(player, a.get("id").getAsString());
		if (!op.equals("suggest") && !canManage(player, s)) throw new IOException("Only " + s.ownerName + " or an operator can change these blocks");
		if (s.updated != a.get("updated").getAsLong()) throw new IOException("The shared copy changed. Check the new blocks first.");
		switch (op) {
			case "suggest" -> {
				w.suggest(server, player, s, a);
				return s.suggestions.get(player.getStringUUID()).id;
			}
			case "answerSwaps" -> w.answerSwaps(server, player, s, a);
			case "swaps" -> w.swap(server, player, s, swaps(a.get("swaps")));
			default -> throw new IOException("Unknown swap request");
		}
		return "";
	}

	private static List<Block[]> swaps(com.google.gson.JsonElement pairs) throws IOException {
		try {
			List<Block[]> swaps = Volume.swaps(pairs.toString());
			if (swaps.isEmpty()) throw new IOException("Choose blocks to replace first");
			return swaps;
		} catch (RuntimeException e) {
			throw new IOException("Invalid material swaps");
		}
	}

	private void suggest(MinecraftServer server, ServerPlayer player, Shared s, JsonObject a) throws IOException {
		String sender = player.getStringUUID();
		if (s.owner.equals(sender)) throw new IOException("You own this shared copy");
		if (s.suggestions.containsKey(sender)) throw new IOException("You already have a pending suggestion");
		if (s.suggestions.size() >= 16) throw new IOException("This shared copy has too many pending suggestions");
		afford(player);
		swaps(a.get("swaps"));
		JsonArray pairs = a.getAsJsonArray("swaps").deepCopy();
		spend(player, 1 << 21); // saving and broadcasting the index costs more than the incoming pairs
		s.suggestions.put(sender, new Suggestion(UUID.randomUUID().toString(), player.getName().getString(), pairs));
		try {
			saveIndexAndBroadcast(server);
		} catch (IOException | RuntimeException e) {
			s.suggestions.remove(sender);
			throw e;
		}
	}

	private void answerSwaps(MinecraftServer server, ServerPlayer player, Shared s, JsonObject a) throws IOException {
		if (!a.has("suggestion") || !a.get("suggestion").isJsonPrimitive()) throw new IOException("Choose a suggestion first");
		String id = a.get("suggestion").getAsString();
		if (!a.has("accept") || !a.get("accept").isJsonPrimitive() || !a.getAsJsonPrimitive("accept").isBoolean())
			throw new IOException("Choose whether to accept this suggestion");
		var entry = s.suggestions.entrySet().stream().filter(e -> e.getValue().id.equals(id)).findFirst()
			.orElseThrow(() -> new IOException("This suggestion is no longer pending"));
		// Remove it in the same index write as the edit. A rejected edit leaves it available for review.
		var pending = s.suggestions;
		var accepted = s.acceptedSwaps;
		s.suggestions = new LinkedHashMap<>(pending);
		s.suggestions.remove(entry.getKey());
		try {
			if (a.get("accept").getAsBoolean()) {
				// The sender may miss a broadcast or reconnect. Save the receipt with the new blocks.
				s.acceptedSwaps = new LinkedHashMap<>(accepted);
				s.acceptedSwaps.remove(entry.getKey());
				s.acceptedSwaps.put(entry.getKey(), id);
				if (s.acceptedSwaps.size() > MAX_PLAYERS) s.acceptedSwaps.remove(s.acceptedSwaps.keySet().iterator().next());
				swap(server, player, s, swaps(entry.getValue().swaps));
			} else saveIndexAndBroadcast(server);
		} catch (IOException | RuntimeException e) {
			s.suggestions = pending;
			s.acceptedSwaps = accepted;
			throw e;
		}
	}

	private void swap(MinecraftServer server, ServerPlayer player, Shared s, List<Block[]> swaps) throws IOException {
		afford(player);
		Volume before = volume(s, player, false);
		if (before.missingBlocks) throw new IOException("This server can't read every block in the shared copy. Restore the missing blocks before replacing materials.");
		spend(player, before.blocks.length + (1 << 18)); // even small edits rewrite the index and push a list to every player
		byte[] bin = before.encode(swaps);
		Volume after = Volume.decode(bin);
		String hash = after.hash();
		if (hash.equals(s.hash)) throw new IOException("These swaps don't change any blocks in the shared copy");
		Map<Path, byte[]> files = new LinkedHashMap<>();
		files.put(dir.resolve(s.id + ".bin"), bin);
		if (s.placement) {
			Path placement = dir.resolve(s.id + ".litematic");
			NbtAccounter budget = NbtAccounter.create(256L << 20);
			try {
				files.put(placement, SharedPlacement.swap(placement, swaps, budget));
			} finally {
				spend(player, budget.getUsage()); // the upload may expand far beyond its compressed size
			}
		}
		Path contents = dir.resolve(s.id + ".contents.json");
		var filled = wants(s);
		if (filled.isPresent()) {
			// A missing item mod can make a saved stack drop out of the progress check. Don't save that loss.
			var saved = GSON.fromJson(Files.readString(contents), com.google.gson.JsonArray.class);
			if (!Contents.toJson(filled.get(), server.registryAccess()).equals(saved))
				throw new IOException("This server can't read every item in the shared copy. Restore the missing items before replacing materials.");
			// Compatible swaps keep the very same slots, so the saved requirements stay byte-for-byte intact.
			Contents.checkSwaps(filled.get(), before, after);
		}
		long updated = s.updated;
		String original = s.hash;
		try {
			s.updated = Math.max(System.currentTimeMillis(), updated + 1);
			s.hash = hash;
			files.put(index(), GSON.toJson(shared.values()).getBytes(StandardCharsets.UTF_8));
			replaceFiles(files);
		} catch (IOException | RuntimeException e) {
			s.updated = updated;
			s.hash = original;
			throw e;
		}
		s.claims = new MaterialClaims();
		cache(loaded, s.id, after, LOADED_MAX);
		broadcast(server);
	}

	/** Stage all changed files before publishing any, and keep the originals until the index is in place. */
	private void replaceFiles(Map<Path, byte[]> files) throws IOException {
		Map<Path, Path> staged = new LinkedHashMap<>(), backups = new LinkedHashMap<>();
		try {
			for (var e : files.entrySet()) {
				Path file = e.getKey();
				Path tmp = Files.createTempFile(dir, "swap", ".tmp");
				staged.put(file, tmp);
				Files.write(tmp, e.getValue());
				Path backup = Files.createTempFile(dir, "swap", ".bak");
				backups.put(file, backup);
				Files.copy(file, backup, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
			}
			List<Path> changed = new ArrayList<>();
			try {
				for (var e : staged.entrySet()) {
					Files.move(e.getValue(), e.getKey(), java.nio.file.StandardCopyOption.ATOMIC_MOVE);
					changed.add(e.getKey());
				}
			} catch (IOException | RuntimeException failure) {
				for (Path file : changed) {
					try {
						Files.move(backups.remove(file), file, java.nio.file.StandardCopyOption.ATOMIC_MOVE);
					} catch (IOException rollback) {
						failure.addSuppressed(rollback);
					}
				}
				throw failure;
			}
		} finally {
			for (var batch : List.of(staged, backups)) for (Path tmp : batch.values()) {
				try {
					Files.deleteIfExists(tmp);
				} catch (IOException e) {
					LOG.warn("Couldn't remove {}", tmp, e);
				}
			}
		}
	}

	/** Drops a share and its files. Callers fix up the links that pointed at it. */
	private void forget(String id) throws IOException {
		shared.remove(id);
		loaded.remove(id);
		wants.remove(id);
		credited.remove(id);
		creditedDirty.remove(id);
		Files.deleteIfExists(dir.resolve(id + ".bin"));
		Files.deleteIfExists(dir.resolve(id + ".credited"));
		Files.deleteIfExists(dir.resolve(id + ".terrain.bin"));
		Files.deleteIfExists(dir.resolve(id + ".litematic"));
		Files.deleteIfExists(dir.resolve(id + ".contents.json"));
	}

	private static int[] boxOf(Shared s) {
		return new int[] {s.origin[0], s.origin[1], s.origin[2], s.origin[0] + s.size[0] - 1, s.origin[1] + s.size[1] - 1, s.origin[2] + s.size[2] - 1};
	}

	private static boolean overlaps(int[] box, Shared s) {
		int[] b = boxOf(s);
		for (int i = 0; i < 3; i++) if (b[i] > box[i + 3] || b[i + 3] < box[i]) return false;
		return true;
	}

	/** Copies a share's credited blocks into the merged box, so blocks placed before the merge aren't credited twice. */
	private void moveCredited(Shared from, Volume to, java.util.BitSet into) {
		java.util.BitSet bits = credited.computeIfAbsent(from.id, this::readCredited);
		int sx = from.size[0], sz = from.size[2];
		for (int i = bits.nextSetBit(0); i >= 0; i = bits.nextSetBit(i + 1)) {
			int x = from.origin[0] + i % sx - to.x0, z = from.origin[2] + i / sx % sz - to.z0, y = from.origin[1] + i / (sx * sz) - to.y0;
			if (x >= 0 && y >= 0 && z >= 0 && x < to.sx && y < to.sy && z < to.sz) into.set(to.at(x, y, z));
		}
	}

	private int maxMargin() {
		try {
			return Math.max(0, Math.min(64, Integer.parseInt(config.getProperty("terrain-max-margin", "32").trim())));
		} catch (NumberFormatException e) {
			return 32;
		}
	}

	/**
	 * Snapshots the terrain up to margin blocks around a shared schematic, from loaded chunks only, minus the
	 * schematic's own blocks: progress there comes from the live world. margin 0 drops any earlier snapshot.
	 */
	private void capture(ServerPlayer player, Shared s, Volume schem, ServerLevel level, int margin) throws IOException {
		Path file = dir.resolve(s.id + ".terrain.bin");
		if (margin == 0) {
			Files.deleteIfExists(file);
			s.margin = 0;
			s.captured = 0;
			s.chunks = s.chunksCaptured = 0;
			return;
		}
		if (margin < 0 || margin > maxMargin()) throw new IOException("Surroundings can reach at most " + maxMargin() + " blocks on this server");
		if (!allowed(player, "terrain-capture")) throw new IOException("This server doesn't let you capture surroundings");
		//? if >=1.21.2 {
		int minY = level.getMinY(), maxY = level.getMaxY();
		//?} else
		//int minY = level.getMinBuildHeight(), maxY = level.getMaxBuildHeight() - 1; // the old maximum was exclusive
		int[] box = {schem.x0 - margin, Math.max(minY, schem.y0 - margin), schem.z0 - margin,
			schem.x0 + schem.sx - 1 + margin, Math.min(maxY, schem.y0 + schem.sy - 1 + margin), schem.z0 + schem.sz - 1 + margin};
		long volume = (long) (box[3] - box[0] + 1) * Math.max(0, box[4] - box[1] + 1) * (box[5] - box[2] + 1);
		if (box[4] < box[1] || volume > SERVER_READ_MAX) {
			throw new IOException("Surroundings of " + margin + " blocks are too large to capture (" + volume + " > " + SERVER_READ_MAX + " blocks)");
		}
		spend(player, volume);
		var world = loadedOnly(level);
		BlockState air = net.minecraft.world.level.block.Blocks.AIR.defaultBlockState();
		Volume t = Volume.ofBoxes(List.of(box));
		t.fill(List.of(box), pos -> {
			int x = pos.getX() - schem.x0, y = pos.getY() - schem.y0, z = pos.getZ() - schem.z0;
			if (x >= 0 && y >= 0 && z >= 0 && x < schem.sx && y < schem.sy && z < schem.sz) {
				BlockState want = schem.state(schem.at(x, y, z));
				if (want != null && !want.isAir()) return air;
			}
			return world.apply(pos);
		});
		int chunks = 0, loaded = 0;
		for (int cx = box[0] >> 4; cx <= box[3] >> 4; cx++)
			for (int cz = box[2] >> 4; cz <= box[5] >> 4; cz++, chunks++)
				if (level.getChunkSource().getChunkNow(cx, cz) != null) loaded++;
		Files.write(file, t.encode());
		s.margin = margin;
		s.captured = System.currentTimeMillis();
		s.chunks = chunks;
		s.chunksCaptured = loaded;
	}

	/** Called by the BlockItem mixin on the server thread after a player places a block. */
	public static void onPlaced(ServerPlayer player, BlockPos pos, BlockState placed) {
		if (instance == null) return;
		try {
			instance.placed(player, pos, placed);
		} catch (RuntimeException e) { // thrown into the game's placement code, it would skip using up the item
			if (!placedFailed) LOG.error("Could not count a placed block toward shared schematics; further failures aren't logged", e);
			placedFailed = true;
		}
	}

	private void placed(ServerPlayer player, BlockPos pos, BlockState placed) {
		String dim = player.level().dimension().identifier().toString();
		for (Shared s : shared.values()) {
			int x = pos.getX() - s.origin[0], y = pos.getY() - s.origin[1], z = pos.getZ() - s.origin[2];
			if (!s.dim.equals(dim) || x < 0 || y < 0 || z < 0 || x >= s.size[0] || y >= s.size[1] || z >= s.size[2]) continue;
			BlockState want;
			try {
				Volume v = volume(s, player, true); // refused while the placer is in debt: that block goes uncounted
				want = v.state(v.at(x, y, z));
			} catch (IOException e) {
				continue;
			}
			// The right block, or one the build accepts in its place, counts even if its orientation still needs fixing.
			if (want == null || want.isAir() || want.getBlock() != placed.getBlock()
				&& !s.substitutes.getOrDefault(BuiltInRegistries.BLOCK.getKey(want.getBlock()).toString(), List.of())
					.contains(BuiltInRegistries.BLOCK.getKey(placed.getBlock()).toString())) continue;
			java.util.BitSet done = credited.computeIfAbsent(s.id, this::readCredited);
			int index = (y * s.size[2] + z) * s.size[0] + x;
			if (done.get(index)) continue;
			done.set(index);
			creditedDirty.add(s.id);
			Contributor c = s.contributors.computeIfAbsent(player.getStringUUID(), k -> new Contributor());
			c.name = player.getName().getString();
			c.placed++;
			c.last = System.currentTimeMillis();
			contributorsDirty = true;
		}
	}

	private void flushContributors() {
		if (!contributorsDirty || server == null || dir == null) return;
		try {
			for (String id : creditedDirty) {
				if (shared.containsKey(id)) Files.write(dir.resolve(id + ".credited"), credited.get(id).toByteArray());
			}
			creditedDirty.clear();
			saveIndexAndBroadcast(server);
			contributorsDirty = flushFailed = false;
		} catch (IOException e) { // stays dirty, so the next flush tries again
			if (!flushFailed) LOG.warn("Could not save contribution counts; trying again every 5 seconds", e);
			flushFailed = true;
		}
	}

	private java.util.BitSet readCredited(String id) {
		Path file = dir.resolve(id + ".credited");
		try {
			return Files.exists(file) ? java.util.BitSet.valueOf(Files.readAllBytes(file)) : new java.util.BitSet();
		} catch (IOException e) {
			LOG.warn("Could not read credited blocks for {}", id, e);
			return new java.util.BitSet();
		}
	}

	/** Server thread. The players inside a share, without the viewer, as the viewer may see them; for the game test too. */
	public static com.google.gson.JsonArray players(MinecraftServer server, ServerPlayer viewer, String id) throws IOException {
		LitWeb w = instance;
		if (w == null) throw new IOException("That schematic is no longer shared");
		Shared s = w.require(viewer, id);
		com.google.gson.JsonArray out = new com.google.gson.JsonArray();
		ServerLevel level = server.getLevel(ResourceKey.create(Registries.DIMENSION, Identifier.parse(s.dim)));
		if (level == null) return out;
		for (ServerPlayer p : level.players()) {
			// Each player opts in per share, and only while the server allows it and they can still see that share.
			if (p.getUUID().equals(viewer.getUUID()) || !s.positions.contains(p.getStringUUID()) || !w.allowed(p, "player-positions")
				|| !canSee(p, s) || p.isSpectator() || p.isInvisible() || vanished(p)) continue;
			double x = p.getX(), y = p.getY(), z = p.getZ();
			if (x < s.origin[0] - NEAR || y < s.origin[1] - NEAR || z < s.origin[2] - NEAR
				|| x > s.origin[0] + s.size[0] + NEAR || y > s.origin[1] + s.size[1] + NEAR || z > s.origin[2] + s.size[2] + NEAR) continue;
			JsonObject o = new JsonObject();
			o.addProperty("uuid", p.getStringUUID());
			o.addProperty("name", p.getName().getString());
			com.google.gson.JsonArray at = new com.google.gson.JsonArray();
			for (double v : new double[] {x, p.getEyeY(), z}) at.add(Math.round(v * 10) / 10.0);
			o.add("at", at);
			o.addProperty("yaw", Math.round(p.getYRot()));
			o.addProperty("pitch", Math.round(p.getXRot()));
			out.add(o);
		}
		return out;
	}

	private static java.lang.reflect.@org.jspecify.annotations.Nullable Method vanishCheck() {
		if (!FabricLoader.getInstance().isModLoaded("melius-vanish")) return null;
		try {
			return Class.forName("me.drex.vanish.api.VanishAPI").getMethod("isVanished", net.minecraft.world.entity.Entity.class);
		} catch (ReflectiveOperationException e) {
			LOG.warn("Vanish is installed but its API changed, so nobody's position is sent", e);
			return null;
		}
	}

	/** Players hidden with the Vanish mod. If it's installed but can't be asked, everyone counts as hidden. */
	private static boolean vanished(ServerPlayer p) {
		if (VANISHED == null) return FabricLoader.getInstance().isModLoaded("melius-vanish");
		try {
			return (boolean) VANISHED.invoke(null, p);
		} catch (ReflectiveOperationException | RuntimeException e) {
			return true;
		}
	}

	/** Server thread. Replaces a share's pinned notes, for its owner or an operator; for the game test too. */
	public static void pins(MinecraftServer server, ServerPlayer player, String id, com.google.gson.JsonArray list) throws IOException {
		LitWeb w = instance;
		if (w == null) throw new IOException("That schematic is no longer shared");
		Shared s = w.require(player, id);
		if (!canManage(player, s)) throw new IOException("Only the owner or an operator can pin notes");
		if (list.size() > MAX_PINS) throw new IOException("A build can have at most 50 notes");
		List<Pin> pins = new ArrayList<>();
		for (var e : list) {
			Pin p = new Pin();
			p.at = GSON.fromJson(e.getAsJsonObject().get("at"), int[].class);
			p.text = text(e.getAsJsonObject().get("text").getAsString(), Integer.MAX_VALUE);
			if (p.at == null || p.at.length != 3 || !inside(p.at, s.size)) throw new IOException("A note must be on a block of the build");
			if (p.text.isEmpty() || p.text.length() > MAX_PIN) throw new IOException("A note needs 1 to 200 characters");
			pins.add(p);
		}
		s.pins = pins;
		w.saveIndexAndBroadcast(server);
	}

	private static boolean inside(int[] at, int[] size) {
		return at[0] >= 0 && at[1] >= 0 && at[2] >= 0 && at[0] < size[0] && at[1] < size[1] && at[2] < size[2];
	}

	private void changeAccess(MinecraftServer server, Shared s, String access, Map<String, String> players) throws IOException {
		String oldAccess = s.access;
		var oldPlayers = s.players;
		var oldPositions = s.positions;
		var oldZones = s.construction;
		var updateClaims = s.claims.accessChange(server, s);
		try {
			s.access = access;
			s.players = players;
			s.construction = oldZones.restrict(s);
			// Players who regain access choose again whether to show their positions.
			s.positions = new ArrayList<>(oldPositions);
			s.positions.removeIf(id -> !listed(s, id));
			saveIndexAndBroadcast(server);
		} catch (IOException e) {
			s.access = oldAccess;
			s.players = oldPlayers;
			s.positions = oldPositions;
			s.construction = oldZones;
			throw e;
		}
		updateClaims.run();
	}

	public static JsonObject zones(MinecraftServer server, ServerPlayer player, JsonObject request) throws IOException {
		LitWeb w = instance;
		if (w == null) throw new IOException("That schematic is no longer shared");
		Shared s = w.currentShare(player, request);
		if (!canManage(player, s)) throw new IOException("Only the owner or an operator can edit construction zones");
		w.afford(player);
		ConstructionZones before = s.construction;
		s.construction = before.edit(request, s, id -> server.getPlayerList().getPlayer(id) != null);
		try {
			w.spend(player, 1 << 18);
			w.saveIndexAndBroadcast(server);
		} catch (IOException e) {
			s.construction = before;
			throw e;
		}
		JsonObject result = new JsonObject();
		addZones(result, s, player, true);
		return result;
	}

	private static void addZones(JsonObject result, Shared s, ServerPlayer player, boolean manage) {
		result.addProperty("zoneRevision", s.construction.revision());
		result.add("zones", GSON.toJsonTree(s.construction.visible(player.getStringUUID(), manage)));
	}

	private Shared currentShare(ServerPlayer player, JsonObject a) throws IOException {
		Shared s = require(player, a.get("id").getAsString());
		if (s.updated != a.get("updated").getAsLong()) throw new IOException("The shared copy changed. Check the new blocks first.");
		return s;
	}

	private void replyClaim(MinecraftServer server, ServerPlayer player, int id, JsonObject a, Shared s) throws IOException {
		s.claims.reconcile(server, s, false);
		byte[] out = s.claims.request(player, a, row -> material(s, player, row)).toString().getBytes(StandardCharsets.UTF_8);
		spend(player, out.length);
		send(player, id, "", out);
	}

	/** Inflate at most one placement at a time off-thread. The server rechecks access and revision for every waiter. */
	private void indexPlacement(MinecraftServer server, ServerPlayer payer, Shared s, Runnable reply) throws IOException {
		if (claimScan != null) {
			if (claimScan.board != s.claims || claimScan.waiting.size() >= MAX_PLAYERS) throw new IOException(BUSY);
			claimScan.waiting.add(reply);
			return;
		}
		ClaimScan scan = new ClaimScan(s.claims, new ArrayList<>());
		claimScan = scan;
		scan.waiting.add(reply);
		Path file = dir.resolve(s.id + ".litematic");
		NbtAccounter budget = NbtAccounter.create(256L << 20);
		CompletableFuture.supplyAsync(() -> {
			try {
				return SharedPlacement.materialRows(file, budget);
			} catch (IOException e) {
				throw new java.io.UncheckedIOException(e);
			}
		}).whenCompleteAsync((rows, error) -> {
			if (claimScan != scan) return;
			claimScan = null;
			spend(payer, budget.getUsage());
			if (error == null) scan.board.placementRows = rows;
			scan.waiting.forEach(Runnable::run);
		}, server);
	}

	private boolean material(Shared s, ServerPlayer player, String row) throws IOException {
		int separator = row.indexOf('|');
		if (separator < 0) return false;
		String id = row.substring(separator + 1);
		Identifier key = Identifier.tryParse(id);
		if (key == null || !key.toString().equals(id) || id.equals("minecraft:air")) return false;
		return switch (row.substring(0, separator)) {
			case "block" -> {
				if (s.claims.blockRows == null) {
					Volume v = volume(s, player, true);
					spend(player, v.blocks.length);
					s.claims.blockRows = v.materialBlocks();
				}
				yield s.claims.blockRows.contains(id);
			}
			case "container", "entity" -> s.claims.placementRows != null && s.claims.placementRows.contains(row)
				&& BuiltInRegistries.ITEM.getOptional(key).isPresent();
			default -> false;
		};
	}

	/** A schematic the player can't see reads as gone, so its existence doesn't leak. */
	private Shared require(ServerPlayer player, String id) throws IOException {
		Shared s = shared.get(id);
		if (s == null || !canSee(player, s)) throw new IOException("That schematic is no longer shared");
		return s;
	}

	/** The share's blocks. Reading them from disk again is charged to payer, and with refuse it waits while payer is in debt. */
	private Volume volume(Shared s, ServerPlayer payer, boolean refuse) throws IOException {
		Volume v = loaded.get(s.id);
		if (v == null) {
			if (refuse) afford(payer);
			spend(payer, Volume.MAX_VOLUME); // until it has decoded, then the actual size
			v = Volume.decode(Files.readAllBytes(dir.resolve(s.id + ".bin")));
			spend(payer, v.blocks.length - Volume.MAX_VOLUME);
			cache(loaded, s.id, v, LOADED_MAX);
		}
		return v;
	}

	/**
	 * version 1: the client knows SUBSTITUTED (older ones get OK there); 2: also WRONG_CONTENTS, with JSON after the statuses ({"c":
	 * index -> Contents.json differences} or {"off": "share"}). With swaps (null: none sent) the counts start with -1 for older servers.
	 */
	public static byte[] status(Volume v, ServerLevel level, Map<String, List<String>> subs, int version, @org.jspecify.annotations.Nullable List<Block[]> swaps,
		@org.jspecify.annotations.Nullable List<Contents.Want> wants, boolean detail) {
		int[] counts = new int[Volume.STATUSES];
		ByteArrayOutputStream shortfalls = version >= 3 ? new ByteArrayOutputStream() : null;
		byte[] st = v.diff(loadedOnly(level), counts, Volume.blocks(subs), swaps == null ? List.of() : swaps, shortfalls);
		JsonObject more = new JsonObject();
		if (shortfalls != null && counts[Volume.WRONG_STATE] > 0) more.addProperty("shortfalls", java.util.Base64.getEncoder().encodeToString(shortfalls.toByteArray()));
		if (version < 2) wants = List.of();
		if (wants != null) more.add("c", Contents.json(Contents.check(v, st, counts, wants, level), detail, level.registryAccess()));
		else more.addProperty("off", "share");
		if (version < 1) for (int i = 0; i < st.length; i++) if (st[i] == Volume.SUBSTITUTED) st[i] = Volume.OK;
		// The reply keeps the seven counts older clients read; a new client counts SUBSTITUTED and WRONG_CONTENTS itself from st.
		counts[Volume.OK] += counts[Volume.SUBSTITUTED] + counts[Volume.WRONG_CONTENTS];
		int[] sent = Arrays.copyOf(counts, Volume.SUBSTITUTED);
		if (swaps != null) {
			sent = new int[Volume.SUBSTITUTED + 1];
			sent[0] = -1;
			System.arraycopy(counts, 0, sent, 1, Volume.SUBSTITUTED);
		}
		return encodeStatus(sent, st, version >= 2 ? more : null);
	}

	/** What the share's containers should hold, or empty when it was uploaded before contents were checked. */
	private java.util.Optional<List<Contents.Want>> wants(Shared s) throws IOException {
		var w = wants.get(s.id);
		if (w == null) {
			Path file = dir.resolve(s.id + ".contents.json");
			w = !Files.exists(file) || server == null ? java.util.Optional.empty()
				: java.util.Optional.of(Contents.fromJson(GSON.fromJson(Files.readString(file), com.google.gson.JsonArray.class), server.registryAccess(), Integer.MAX_VALUE));
			wants.put(s.id, w);
		}
		return w;
	}

	private static boolean air(Volume v, BlockPos p) {
		BlockState b = v.state(v.at(p.getX() - v.x0, p.getY() - v.y0, p.getZ() - v.z0));
		return b == null || b.isAir();
	}

	private static boolean inside(int[] box, BlockPos p) {
		return p.getX() >= box[0] && p.getY() >= box[1] && p.getZ() >= box[2] && p.getX() <= box[3] && p.getY() <= box[4] && p.getZ() <= box[5];
	}

	/**
	 * Reads only chunks that are already loaded (null = unknown). Loading on demand would
	 * block the server thread and could generate terrain for a far-away selection.
	 */
	static java.util.function.Function<BlockPos, BlockState> loadedOnly(ServerLevel level) {
		LevelChunk[] last = {null};
		return pos -> {
			int cx = pos.getX() >> 4, cz = pos.getZ() >> 4;
			LevelChunk c = last[0];
			//? if >=26.1 {
			if (c == null || c.getPos().x() != cx || c.getPos().z() != cz) {
			//?} else
			//if (c == null || c.getPos().x != cx || c.getPos().z != cz) {
				c = level.getChunkSource().getChunkNow(cx, cz);
				if (c == null) return null;
				last[0] = c;
			}
			return c.getBlockState(pos);
		};
	}

	private static byte[] encodeStatus(int[] counts, byte[] st, @org.jspecify.annotations.Nullable JsonObject more) {
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();
		try (DataOutputStream out = new DataOutputStream(new DeflaterOutputStream(bytes))) {
			for (int c : counts) out.writeInt(c);
			out.write(st);
			if (more != null) out.write(more.toString().getBytes(StandardCharsets.UTF_8));
		} catch (IOException e) {
			throw new IllegalStateException(e);
		}
		return bytes.toByteArray();
	}

	public static List<int[]> readBoxes(byte[] data) throws IOException {
		DataInputStream in = new DataInputStream(new ByteArrayInputStream(data));
		int n = in.readInt();
		if (n < 1 || n > 256) throw new IOException("Bad box count");
		List<int[]> boxes = new ArrayList<>();
		for (int i = 0; i < n; i++) {
			int[] b = new int[6];
			for (int j = 0; j < 6; j++) b[j] = in.readInt();
			boxes.add(b);
		}
		return boxes;
	}

	public static byte[] writeBoxes(List<int[]> boxes) {
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();
		try (DataOutputStream out = new DataOutputStream(bytes)) {
			out.writeInt(boxes.size());
			for (int[] b : boxes) for (int v : b) out.writeInt(v);
		} catch (IOException e) {
			throw new IllegalStateException(e);
		}
		return bytes.toByteArray();
	}

	/** The schematics this player can see, each with whether they may manage it. */
	private byte[] listJson(ServerPlayer player) {
		com.google.gson.JsonArray list = new com.google.gson.JsonArray();
		for (Shared s : shared.values()) {
			if (!canSee(player, s)) continue;
			JsonObject o = LIST.toJsonTree(s).getAsJsonObject();
			boolean manage = canManage(player, s);
			if (zoneClients.containsKey(player.getUUID())) addZones(o, s, player, manage);
			o.addProperty("manage", manage);
			if (manage) {
				o.addProperty("swapBlocks", true);
				o.add("suggestions", GSON.toJsonTree(s.suggestions.values()));
			} else o.remove("suggestions");
			if (!s.owner.equals(player.getStringUUID())) o.addProperty("suggested", s.suggestions.containsKey(player.getStringUUID()));
			o.remove("acceptedSwaps");
			String accepted = s.acceptedSwaps.get(player.getStringUUID());
			if (accepted != null) o.addProperty("acceptedSwap", accepted);
			o.remove("answers"); // who turned it down is their own business
			o.remove("positions"); // each player learns only whether they show themselves
			o.addProperty("showMe", s.positions.contains(player.getStringUUID()));
			com.google.gson.JsonArray links = new com.google.gson.JsonArray();
			for (String id : s.links) { // parts this player can't see read as not there
				Shared other = shared.get(id);
				if (other != null && canSee(player, other)) links.add(id);
			}
			o.add("links", links);
			Boolean answer = s.answers.get(player.getStringUUID());
			o.addProperty("answer", answer == null ? "pending" : answer ? "accepted" : "denied");
			list.add(o);
		}
		return GSON.toJson(list).getBytes(StandardCharsets.UTF_8);
	}

	/** Where the list of shared schematics is saved; throws while it failed to load, so nothing replaces it. */
	private Path index() throws IOException {
		if (index == null) throw new IOException("This server couldn't load its shared schematics when it started, so it isn't saving changes. The server log says why.");
		return index;
	}

	private void saveIndexAndBroadcast(MinecraftServer server) throws IOException {
		Path file = index();
		Path tmp = dir.resolve("index.json.tmp");
		Files.writeString(tmp, GSON.toJson(shared.values()));
		Files.move(tmp, file, java.nio.file.StandardCopyOption.REPLACE_EXISTING, java.nio.file.StandardCopyOption.ATOMIC_MOVE);
		broadcast(server);
	}

	private void broadcast(MinecraftServer server) {
		for (ServerPlayer p : server.getPlayerList().getPlayers()) {
			if (ServerPlayNetworking.canSend(p, Reply.TYPE)) send(p, Net.PUSH_LIST, "", listJson(p));
		}
	}

	/** Adds v and drops the least recently used other entries until all fit in max blocks; public for the game test. */
	public static <K> void cache(LinkedHashMap<K, Volume> cache, K id, Volume v, long max) {
		cache.put(id, v);
		long total = 0;
		for (Volume o : cache.values()) total += o.blocks.length;
		for (var it = cache.values().iterator(); total > max && it.hasNext(); ) {
			Volume o = it.next();
			if (o == v) continue;
			total -= o.blocks.length;
			it.remove();
		}
	}

	/** Plain text on one line, cut to max characters; it goes out to every player with the list. */
	static String text(String s, int max) {
		s = s.replaceAll("[\\p{Cc}\\u2028\\u2029]+", " ").strip();
		int end = Math.min(max, s.length());
		return s.substring(0, end > 0 && Character.isHighSurrogate(s.charAt(end - 1)) ? end - 1 : end);
	}

	private long[] allowance(ServerPlayer player) {
		long now = System.currentTimeMillis();
		long[] a = allowance.computeIfAbsent(player.getUUID(), k -> new long[] {BURST, now});
		a[0] = Math.min(BURST, a[0] + Math.max(0, now - a[1]) * REFILL / 1000); // the clock can step back
		a[1] = now;
		return a;
	}

	/** Refuses while an earlier heavy request left the player's allowance in debt; a single request may run it into debt. */
	private void afford(ServerPlayer player) throws IOException {
		if (allowance(player)[0] < 0) throw new IOException(BUSY);
	}

	private void spend(ServerPlayer player, long blocks) {
		allowance(player)[0] -= blocks;
	}

	private void sendFile(ServerPlayer player, int req, Path file) throws IOException {
		afford(player);
		spend(player, Files.size(file));
		send(player, req, "", Files.readAllBytes(file));
	}

	static void send(ServerPlayer player, int req, String error, byte[] data) {
		int parts = Math.max(1, (data.length + Net.DOWN_PART - 1) / Net.DOWN_PART);
		for (int i = 0; i < parts; i++) {
			byte[] chunk = Arrays.copyOfRange(data, i * Net.DOWN_PART, Math.min(data.length, (i + 1) * Net.DOWN_PART));
			ServerPlayNetworking.send(player, new Reply(req, i, parts, error, chunk));
		}
	}
}
