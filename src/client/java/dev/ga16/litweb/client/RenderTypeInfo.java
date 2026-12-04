package dev.ga16.litweb.client;

import net.minecraft.resources.Identifier;
import org.jspecify.annotations.Nullable;

/** What the client mixins read out of a render type for Recorder: its name, texture and how it draws. */
public interface RenderTypeInfo {
	String litweb$name();

	/** The texture it samples, or null for one without (lines, outlines, the end portal). */
	@Nullable Identifier litweb$texture();

	boolean litweb$cull();

	boolean litweb$blend();

	/** False for types drawn at full brightness, such as eyes. */
	boolean litweb$lightmap();
}
