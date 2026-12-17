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
	record Pending(String origin, String id) {}
	record Resume(Pending link, String world, String marker, String credentialHash, LivePlan.Grant grant, String title, boolean published) {}
	private static final Gson JSON = new Gson();
	private final Path pending, resume;

	LiveJournal(Path config) {
		pending = config.resolve("litweb-live-link.json");
		resume = config.resolve("litweb-live-resume.json");
	}

	@Nullable Pending pending() throws IOException {
		if (Files.notExists(pending)) return null;
		Pending link = JSON.fromJson(Files.readString(pending), Pending.class);
		if (link == null || !link.id.matches("[a-z2-7]{16}")) throw new IOException("Unreadable pending link.");
		return link;
	}

	@Nullable Resume resume() throws IOException {
		return Files.notExists(resume) ? null : JSON.fromJson(Files.readString(resume), Resume.class);
	}

	void begin(Pending link, Path dir, String credentialHash, LivePlan.Grant grant, String title, boolean persist) throws IOException {
		if (Files.exists(pending)) throw new IOException("Previous publication still needs removal.");
		revoke();
		write(pending, link);
		if (persist) {
			Path marker = dir.resolve("live-world");
			if (Files.notExists(marker)) Files.writeString(marker, UUID.randomUUID().toString(), StandardOpenOption.CREATE_NEW);
			write(resume, new Resume(link, dir.toRealPath().toString(), UUID.fromString(Files.readString(marker)).toString(),
				credentialHash, grant, title, false));
		}
	}

	void confirm(Pending link) throws IOException {
		Resume saved = resume();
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
