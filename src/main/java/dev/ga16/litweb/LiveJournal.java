package dev.ga16.litweb;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** Outside the save, so switching or restoring worlds can't restore a revoked permission. */
final class LiveJournal {
	record Pending(String origin, String id, boolean removalOnly) {
		Pending {
			if (origin == null || origin.isBlank() || id == null || !id.matches("[a-z2-7]{16}")) throw new IllegalArgumentException("Invalid link.");
		}
	}
	record Recovery(@Nullable Pending link, @Nullable Resume consent) {}
	record Resume(Pending link, String world, String marker, String credentialHash, LivePlan.Grant grant, String title, boolean published) {}
	private static final Gson JSON = new Gson();
	private final Path pending, resume;

	LiveJournal(Path config) {
		pending = config.resolve("litweb-live-link.json");
		resume = config.resolve("litweb-live-resume.json");
	}

	Recovery recover() throws IOException {
		Pending link = identity(read(pending));
		JsonObject record = read(resume);
		Pending backup = record == null ? null : identity(record.get("link"));
		if (link == null && backup == null) {
			if (Files.notExists(pending) && Files.notExists(resume)) return new Recovery(null, null);
			throw new IOException("No readable live link.");
		}
		if (link == null) {
			// A crash between repairing the deletion record and unlinking consent must never restore publication.
			link = new Pending(backup.origin, backup.id, true);
			write(pending, link);
		}
		if (backup != null && (!link.id.equals(backup.id) || !link.origin.equals(backup.origin)))
			throw new IOException("Conflicting live links.");
		return new Recovery(link, link.removalOnly || !link.equals(backup) ? null : consent(record));
	}

	// Salvage the deletion address independently of consent. Only an explicit JSON false allows resume.
	private static @Nullable Pending identity(@Nullable JsonElement data) {
		if (!(data instanceof JsonObject object)) return null;
		try {
			String origin = object.getAsJsonPrimitive("origin").getAsString();
			String id = object.getAsJsonPrimitive("id").getAsString();
			Pending active = new Pending(origin, id, false);
			return JSON.toJsonTree(active).equals(object) ? active : new Pending(origin, id, true);
		} catch (RuntimeException e) {
			return null;
		}
	}

	private static @Nullable Resume consent(@Nullable JsonObject record) {
		if (record == null) return null;
		try {
			// Gson otherwise coerces strings to booleans and fills missing primitive fields with defaults.
			Resume saved = JSON.fromJson(record, Resume.class);
			return JSON.toJsonTree(saved).equals(record) ? saved : null;
		} catch (RuntimeException e) {
			return null;
		}
	}

	private static @Nullable JsonObject read(Path file) {
		try {
			return JSON.fromJson(Files.readString(file), JsonObject.class);
		} catch (IOException | RuntimeException e) {
			return null;
		}
	}

	void begin(Pending link, Path dir, String credentialHash, LivePlan.Grant grant, String title, boolean persist) throws IOException {
		if (!Files.notExists(pending) || !Files.notExists(resume)) throw new IOException("Previous publication still needs removal.");
		write(pending, link);
		if (persist) {
			Path marker = dir.resolve("live-world");
			if (Files.notExists(marker)) Files.writeString(marker, UUID.randomUUID().toString(), StandardOpenOption.CREATE_NEW);
			write(resume, new Resume(link, dir.toRealPath().toString(), UUID.fromString(Files.readString(marker)).toString(),
				credentialHash, grant, title, false));
		}
	}

	void confirm(Pending link) throws IOException {
		Resume saved = consent(read(resume));
		if (saved == null || !link.equals(saved.link)) throw new IOException("Permission was removed.");
		if (!saved.published) write(resume, new Resume(link, saved.world, saved.marker, saved.credentialHash, saved.grant, saved.title, true));
	}

	static boolean sameWorld(Path dir, Resume record) throws IOException {
		return dir.toRealPath().toString().equals(record.world) && Files.readString(dir.resolve("live-world")).equals(record.marker);
	}

	private static void write(Path file, Object data) throws IOException {
		Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
		Files.writeString(tmp, JSON.toJson(data));
		try (FileChannel channel = FileChannel.open(tmp, StandardOpenOption.WRITE)) {
			channel.force(true);
		}
		Files.move(tmp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
	}

	void revoke(Pending link) throws IOException {
		// The pending file may have disappeared since startup. Keep the backup until removal is durable.
		write(pending, new Pending(link.origin, link.id, true));
		Files.deleteIfExists(resume);
	}

	void removed() throws IOException {
		Files.deleteIfExists(resume);
		Files.deleteIfExists(pending);
	}
}
