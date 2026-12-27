package dev.ga16.litweb.client;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.google.gson.reflect.TypeToken;
import dev.ga16.litweb.LitWeb;
import dev.ga16.litweb.SaveFile;
import dev.ga16.litweb.Volume;
import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.level.storage.LevelResource;
import org.jspecify.annotations.Nullable;

/**
 * Servers this client has joined with the server mod. Their shared-schematic lists and the schematics
 * already downloaded are kept on disk, so the page can still show them after you leave.
 */
final class Servers {
	record Id(String key, String name, String address) {}

	private static final class Entry {
		String name = "", address = "";
		long seen;
		/** The shared list as the server last sent it to this player, so it only holds what they may see. */
		String shared = "[]";
	}

	private static final Gson GSON = new Gson();
	/** One folder per Minecraft account, shared by every instance it plays in; the saved lists are what that player may see. */
	private static final Path DIR =
		Path.of(System.getProperty("user.home"), ".litescape", Minecraft.getInstance().getUser().getProfileId().toString());
	static final String VIEW_ACCOUNT = UUID.nameUUIDFromBytes(("litweb.views:" + DIR.getFileName()).getBytes(StandardCharsets.UTF_8)).toString();
	private static final Path FILE = DIR.resolve("servers.json");
	private static final Map<String, Entry> known;

	static {
		migrate();
		Map<String, Entry> m;
		try {
			m = load();
		} catch (IOException e) { // SaveFile logged why, and remember() won't save over it
			m = new LinkedHashMap<>();
		}
		known = m;
	}

	/** The server or world the client is in, or null in the menus. Client thread. */
	static @Nullable Id current() {
		Minecraft mc = Minecraft.getInstance();
		if (mc.getConnection() == null) return null;
		ServerData sd = mc.getCurrentServer();
		if (sd != null) return new Id("server:" + sd.ip.toLowerCase(Locale.ROOT), sd.name, sd.ip);
		MinecraftServer sp = mc.getSingleplayerServer();
		if (sp == null) return null;
		Path world = sp.getWorldPath(LevelResource.ROOT).toAbsolutePath().normalize();
		return new Id("world:" + world, sp.getWorldData().getLevelName(), "Singleplayer");
	}

	/** Called with every shared list the current server sends. Client thread. */
	static synchronized void remember(String sharedJson) {
		Id id = current();
		if (id == null) return;
		Entry e = new Entry();
		e.name = id.name();
		e.address = id.address();
		e.seen = System.currentTimeMillis();
		known.put(id.key(), e);
		Set<String> ids = new HashSet<>();
		JsonArray shares = JsonParser.parseString(sharedJson).getAsJsonArray();
		for (var s : shares) {
			s.getAsJsonObject().remove("suggestions"); // only the live manager should see the queue
			s.getAsJsonObject().remove("zones");
			s.getAsJsonObject().remove("zoneRevision");
			s.getAsJsonObject().remove("suggested");
			s.getAsJsonObject().remove("acceptedSwap");
			ids.add(s.getAsJsonObject().get("id").getAsString());
		}
		e.shared = shares.toString();
		try {
			Files.createDirectories(DIR);
			// Another game on the same account may save at the same time; the lock keeps either from dropping the other's servers.
			try (FileChannel ch = FileChannel.open(DIR.resolve("servers.lock"), StandardOpenOption.CREATE, StandardOpenOption.WRITE)) {
				ch.lock(); // released when the channel closes
				Map<String, Entry> saved;
				try {
					saved = load();
				} catch (IOException unreadable) {
					return; // SaveFile logged why; don't save over it
				}
				known.putAll(saved);
				known.put(id.key(), e);
				Path tmp = Files.createTempFile(DIR, "servers", ".tmp");
				Files.writeString(tmp, GSON.toJson(known));
				Files.move(tmp, FILE, java.nio.file.StandardCopyOption.REPLACE_EXISTING, java.nio.file.StandardCopyOption.ATOMIC_MOVE);
			}
			// Drop saved copies of schematics that were unshared or are no longer visible to this player.
			synchronized (COPIES) {
				Path blobs = blobDir(id.key());
				if (Files.isDirectory(blobs)) try (Stream<Path> files = Files.list(blobs)) {
					for (Path f : (Iterable<Path>) files::iterator) {
						String name = f.getFileName().toString();
						if (!ids.contains(name.substring(0, name.indexOf('.') < 0 ? name.length() : name.indexOf('.')))) Files.delete(f);
					}
				}
			}
		} catch (IOException ex) {
			LitWeb.LOG.warn("Could not save the remembered server list", ex);
		}
	}

	/** Every remembered server, most recently visited first; `shared` is what the page shows while you're elsewhere. */
	static synchronized JsonArray json() {
		JsonArray out = new JsonArray();
		known.entrySet().stream().sorted((a, b) -> Long.compare(b.getValue().seen, a.getValue().seen)).forEach(en -> {
			JsonObject o = new JsonObject();
			o.addProperty("key", en.getKey());
			o.addProperty("name", en.getValue().name);
			o.addProperty("address", en.getValue().address);
			o.addProperty("seen", en.getValue().seen);
			o.add("shared", JsonParser.parseString(en.getValue().shared));
			out.add(o);
		});
		return out;
	}

	record Plan(String key, String id, String session, long updated, String dim, String hash, JsonArray origin, JsonArray size) {
		boolean sameBox(Volume volume) {
			return origin.equals(coordinates(volume.x0, volume.y0, volume.z0)) && size.equals(coordinates(volume.sx, volume.sy, volume.sz));
		}

		boolean matches(Volume volume) {
			return sameBox(volume) && (hash.isEmpty() || hash.equals(volume.hash()));
		}

		private static JsonArray coordinates(int... values) {
			JsonArray a = new JsonArray();
			for (int n : values) a.add(n);
			return a;
		}

		String revision(byte[] previous, String dimension, byte[] current) {
			String pair = this + "|" + dimension + "|" + UUID.nameUUIDFromBytes(previous) + "|" + UUID.nameUUIDFromBytes(current);
			return UUID.nameUUIDFromBytes(pair.getBytes(StandardCharsets.UTF_8)).toString();
		}
	}

	/** Client thread. The list for the current connection takes precedence over any remembered list. */
	static synchronized @Nullable Plan plan(String serverKey, String id) {
		Id current = current();
		String key = serverKey.isEmpty() && current != null ? current.key() : serverKey;
		boolean live = current != null && current.key().equals(key);
		Entry entry = known.get(key);
		if (!live && entry == null) return null;
		return find(key, id, live ? Bridge.session : "", live ? Bridge.sharedJson : entry.shared);
	}

	private static @Nullable Plan find(String key, String id, String session, String list) {
		for (var e : JsonParser.parseString(list).getAsJsonArray()) {
			JsonObject s = e.getAsJsonObject();
			if (s.get("id").getAsString().equals(id))
				return new Plan(key, id, session, s.get("updated").getAsLong(), s.get("dim").getAsString(),
					s.has("hash") ? s.get("hash").getAsString() : "", s.getAsJsonArray("origin"), s.getAsJsonArray("size"));
		}
		return null;
	}

	/** Saves the copy just downloaded. One with other blocks, another box or dimension keeps the copy before it as the previous one. */
	static @Nullable String saveBlob(Plan plan, byte[] blob, Volume v) {
		// A restored registry may resolve a block the server hashed as air. Show it without rotating history.
		if (v.complete() && !plan.matches(v)) return null;
		String key = plan.key(), id = plan.id(), dim = plan.dim();
		try {
			Path dir = blobDir(key);
			String u = UUID.fromString(id).toString();
			Path bin = dir.resolve(u + ".bin"), dimFile = dir.resolve(u + ".dim");
			Files.createDirectories(dir);
			synchronized (COPIES) { // two windows loading the same update must not rotate twice and lose the earlier copy
				if (!plan.equals(find(key, id, Bridge.session, Bridge.sharedJson))) return null;
				if (Files.exists(bin)) {
					String oldDim = readOr(dimFile, "");
					if (!oldDim.equals(dim) || !same(Files.readAllBytes(bin), blob, v)) {
						Files.move(bin, dir.resolve(u + ".prev.bin"), StandardCopyOption.REPLACE_EXISTING);
						Files.writeString(dir.resolve(u + ".prev.dim"), oldDim);
					}
				}
				Files.write(bin, blob);
				Files.writeString(dimFile, dim);
				return revision(plan, blob);
			}
		} catch (IOException | IllegalArgumentException e) {
			LitWeb.LOG.warn("Could not save a copy of shared schematic {}", id, e);
			return null;
		}
	}

	private static String readOr(Path f, String fallback) throws IOException {
		return Files.exists(f) ? Files.readString(f) : fallback;
	}

	private static boolean same(byte[] old, byte[] blob, Volume v) {
		if (Arrays.equals(old, blob)) return true;
		try {
			Volume o = Volume.decode(old);
			return o.complete() && v.complete() && o.x0 == v.x0 && o.y0 == v.y0 && o.z0 == v.z0 && o.sx == v.sx && o.sy == v.sy && o.sz == v.sz && o.hash().equals(v.hash());
		} catch (IOException | IllegalArgumentException e) {
			return false; // never skip past an unreadable version to a still older one
		}
	}

	private static final Object COPIES = new Object();

	record Versions(Volume was, String wasDim, Volume now, String nowDim, String revision) {}

	static @Nullable Versions versions(Plan plan) throws IOException {
		Path dir = blobDir(plan.key());
		String u = UUID.fromString(plan.id()).toString();
		synchronized (COPIES) {
			Path was = dir.resolve(u + ".prev.bin"), now = dir.resolve(u + ".bin");
			if (!Files.exists(was) || !Files.exists(now)) return null;
			String dim = Files.readString(dir.resolve(u + ".prev.dim"));
			byte[] previous = Files.readAllBytes(was), current = Files.readAllBytes(now);
			return new Versions(Volume.decode(previous), dim, Volume.decode(current), Files.readString(dir.resolve(u + ".dim")),
				plan.revision(previous, dim, current));
		}
	}

	static @Nullable String revision(Plan plan, byte @Nullable [] current) {
		try {
			Path dir = blobDir(plan.key());
			String u = UUID.fromString(plan.id()).toString();
			synchronized (COPIES) {
				Path was = dir.resolve(u + ".prev.bin");
				if (!Files.exists(was)) return null;
				if (current == null) current = Files.readAllBytes(dir.resolve(u + ".bin"));
				return plan.revision(Files.readAllBytes(was), Files.readString(dir.resolve(u + ".prev.dim")), current);
			}
		} catch (IOException | IllegalArgumentException e) {
			return null;
		}
	}

	/** The schematic as last downloaded from that server, or null if it never was. */
	static byte @Nullable [] blob(String key, String id) throws IOException {
		Path f = blobDir(key).resolve(UUID.fromString(id) + ".bin");
		return Files.exists(f) ? Files.readAllBytes(f) : null;
	}

	private static Path blobDir(String key) {
		return DIR.resolve(UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)).toString());
	}

	/** Moves the folder older versions kept in this instance's config to this account, unless the account already has one. */
	private static void migrate() {
		Path old = FabricLoader.getInstance().getConfigDir().resolve("litweb-servers");
		if (!Files.isDirectory(old) || Files.exists(DIR)) return;
		try {
			Files.createDirectories(DIR.getParent());
			Files.move(old, DIR);
		} catch (IOException e) {
			// shortcut: a move across drives fails and leaves the old folder in place; copy instead if anyone reports it.
			LitWeb.LOG.warn("Could not move {} to {}", old, DIR, e);
		}
	}

	/** Throws only if the file can't be read or moved aside, so a save that loads first never replaces it. */
	private static Map<String, Entry> load() throws IOException {
		Map<String, Entry> m = SaveFile.read(FILE, json -> GSON.fromJson(json, new TypeToken<LinkedHashMap<String, Entry>>() {}.getType()));
		return m == null ? new LinkedHashMap<>() : m;
	}

	private Servers() {}
}
