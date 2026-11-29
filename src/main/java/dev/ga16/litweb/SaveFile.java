package dev.ga16.litweb;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.function.Function;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Reads the files the mod saves its data in, without ever letting a bad read turn into an empty file. No Minecraft classes, so the shader dev server can use it. */
public final class SaveFile {
	private static final Logger LOG = LoggerFactory.getLogger("litweb");

	/**
	 * The parsed file, or null if there is none. A file that exists but can't be read or parsed is moved aside to
	 * {@code <name>.unreadable-<time>} and also gives null, so the next save starts a new file instead of replacing it.
	 * Throws if it can't be moved either, after logging why; the caller must then not save over it.
	 */
	public static <T> @Nullable T read(Path path, Function<String, T> parse) throws IOException {
		Path file = path.toAbsolutePath().normalize(); // the server's world path reads "./world/./litweb"
		try {
			return parse.apply(Files.readString(file));
		} catch (NoSuchFileException e) {
			return null;
		} catch (IOException | RuntimeException e) {
			Path aside = file.resolveSibling(file.getFileName() + ".unreadable-" + LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss")));
			try {
				Files.move(file, aside);
			} catch (NoSuchFileException gone) {
				return null; // another thread moved it aside first
			} catch (IOException m) {
				String why = "Could not read " + file + " (" + e + ") or move it aside (" + m + "). Litescape won't save over it; check the file's permissions and the disk, then restart.";
				LOG.error(why);
				throw new IOException(why, e);
			}
			LOG.error("Could not read {} ({}). Moved it to {} and started without it, so it isn't saved over. To get it back, stop Minecraft, fix that file and rename it to {}; that replaces anything saved since.",
				file, e, aside.getFileName(), file.getFileName());
			return null;
		}
	}

	private SaveFile() {}
}
