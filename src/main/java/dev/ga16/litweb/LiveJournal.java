package dev.ga16.litweb;

import com.google.gson.Gson;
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
		Pending link = read(pending, Pending.class);
		Resume saved = read(resume, Resume.class);
		Pending backup = saved == null ? null : saved.link;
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
		return new Recovery(link, link.removalOnly || backup == null || backup.removalOnly ? null : saved);
	}

	private static <T> @Nullable T read(Path file, Class<T> type) {
		try {
			return JSON.fromJson(Files.readString(file), type);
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
		Resume saved = read(resume, Resume.class);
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

	void revoke() throws IOException {
		Files.deleteIfExists(resume);
	}

	void removed() throws IOException {
		revoke();
		Files.deleteIfExists(pending);
	}
}
