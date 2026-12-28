package dev.ga16.litweb.client;

import com.google.gson.JsonObject;

/** A missing language must keep the old API's English labels while marking their origin for Desktop. */
public final class NameChecks {
	public static void verify(JsonObject english, JsonObject chinese) {
		JsonObject inherited = new JsonObject();
		JsonObject missing = Names.in("missing_test_locale", inherited);
		if (!missing.equals(english) || !inherited.has("minecraft:oak_planks") || !inherited.has("minecraft:repeater"))
			throw new AssertionError("Missing translation was not identified as English");
		JsonObject local = new JsonObject();
		if (!Names.in("zh_cn", local).equals(chinese) || local.has("minecraft:oak_planks") || local.has("minecraft:repeater"))
			throw new AssertionError("Local translation or public labels changed");
	}

	private NameChecks() {}
}
