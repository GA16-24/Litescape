package dev.ga16.litweb.test;

import com.buildprint.api.BuildprintBlueprints;
import com.buildprint.api.BuildprintSelection;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.ga16.litweb.SaveFile;
import dev.ga16.litweb.Volume;
import dev.ga16.litweb.client.LitWebClient;
import dev.ga16.litweb.client.Phone;
import fi.dy.masa.litematica.data.DataManager;
import fi.dy.masa.litematica.schematic.LitematicaSchematic;
import fi.dy.masa.litematica.schematic.placement.SchematicPlacement;
import fi.dy.masa.litematica.selection.AreaSelection;
import fi.dy.masa.litematica.util.PositionUtils;
import fi.dy.masa.litematica.selection.Box;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Stream;
//? if >=1.21.4 {
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
//?} else {
/*import dev.ga16.litweb.test.legacy.ClientGameTests.ClientGameTestContext;
import dev.ga16.litweb.test.legacy.ClientGameTests.FabricClientGameTest;
import dev.ga16.litweb.test.legacy.ClientGameTests.TestServerContext;
import dev.ga16.litweb.test.legacy.ClientGameTests.TestSingleplayerContext;
*///?}
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.context.UseOnContext;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

/**
 * Boots the real client, builds a cottage, drives Litematica, and calls the web API
 * end to end. Responses and textures land in <run dir>/litweb-fixtures for web-dev/serve.mjs.
 */
public class EndToEndTest implements FabricClientGameTest {
	private static final HttpClient HTTP = HttpClient.newHttpClient();
	private final Path out = FabricLoader.getInstance().getGameDir().resolve("litweb-fixtures");
	private final Set<String> textures = new HashSet<>();

	@Override
	public void runTest(ClientGameTestContext ctx) {
		Thread watchdog = watchdog();
		try {
			Files.createDirectories(out);
			// Region sizes in a shared placement come from another player; a product that wraps must still count as too large.
			check(Volume.blocks(1 << 30, 1 << 30, 16) == Long.MAX_VALUE && Volume.blocks(Integer.MIN_VALUE, -1, 1) == 1L << 31
				&& Volume.blocks(-19, 14, 20) == 5320, "region size overflow");
			// A save file the mod can't read is moved aside and kept, not read as empty and saved over. Root reads anything, so skip as root.
			Path saves = Files.createTempDirectory("litweb-saves");
			Path unreadable = Files.writeString(saves.resolve("index.json"), "[\"kept\"]");
			if (java.nio.file.FileSystems.getDefault().supportedFileAttributeViews().contains("posix")) {
				Files.setPosixFilePermissions(unreadable, Set.of());
				if (!Files.isReadable(unreadable)) {
					check(SaveFile.read(unreadable, text -> text) == null, "an unreadable save file reads as none");
					List<Path> aside;
					try (var files = Files.list(saves)) {
						aside = files.toList();
					}
					check(aside.size() == 1 && aside.getFirst().getFileName().toString().startsWith("index.json.unreadable-"), "unreadable save file moved aside: " + aside);
					Files.setPosixFilePermissions(aside.getFirst(), Set.of(java.nio.file.attribute.PosixFilePermission.OWNER_READ));
					check(Files.readString(aside.getFirst()).equals("[\"kept\"]"), "unreadable save file kept as it was");
					// One that can't be moved aside either is left alone, and the read throws so the caller doesn't save.
					Path stuck = Files.writeString(saves.resolve("servers.json"), "{");
					Files.setPosixFilePermissions(saves, java.nio.file.attribute.PosixFilePermissions.fromString("r-xr-xr-x"));
					boolean threw = false;
					try {
						SaveFile.read(stuck, text -> JsonParser.parseString(text).getAsJsonObject());
					} catch (IOException e) {
						threw = true;
					} finally {
						Files.setPosixFilePermissions(saves, java.nio.file.attribute.PosixFilePermissions.fromString("rwx------"));
					}
					check(threw && Files.readString(stuck).equals("{"), "a save file that can't be moved aside is left as it was");
				}
			}
			// The singleplayer host isn't an operator, and surroundings default to operators only; allow them like an admin would.
			Files.writeString(FabricLoader.getInstance().getConfigDir().resolve("litweb-server.properties"), "terrain-capture=everyone\n");
			// A folder from before servers were kept per account, which the first load should move to this account's folder.
			Path account = Path.of(System.getProperty("user.home"), ".litescape", ctx.computeOnClient(mc -> mc.getUser().getProfileId()).toString());
			if (Files.exists(account)) try (var files = Files.walk(account)) {
				for (Path f : files.sorted(java.util.Comparator.reverseOrder()).toList()) Files.delete(f);
			}
			Path old = FabricLoader.getInstance().getConfigDir().resolve("litweb-servers");
			Files.createDirectories(old.resolve("old"));
			Files.writeString(old.resolve("old").resolve("kept.bin"), "");
			// A remembered server list cut off mid-write, which must be kept aside rather than replaced on the next save.
			String badServers = "{\"server:play.example.org\":{\"name\":\"Play\",\"address\":\"play.example.org\",\"seen\":1764400000000,\"shared\":\"[";
			Files.writeString(old.resolve("servers.json"), badServers);
			// The farm test's server watches a live "app" here, this game's parent process, as the desktop app's test server
			// watches the app. It must keep running while that process is alive (Farm.java).
			ProcessHandle.current().parent().ifPresent(p -> System.setProperty("litweb.appPid", String.valueOf(p.pid())));
			String viewAccount = json(call(ctx, "GET", "/api/state")).get("viewAccount").getAsString();
			check(!viewAccount.isBlank() && !viewAccount.equals(account.getFileName().toString()), "saved views have an opaque account key in the menus");
			//? if >=26.3 {
			// Stay at the title long enough for a premature block export to reach the vault before item components bind.
			ctx.waitTicks(40);
			check(ctx.computeOnClient(mc -> mc.level == null), "still at the menu before the first world");
			//?}
			try (TestSingleplayerContext sp = ctx.worldBuilder().create()) {
				waitForChunks(sp);
				// A dead player gets no more block changes, and this one can spawn in the cottage's wall (before 26.1) or fall too far in Builders.
				sp.getServer().runCommand("gamemode creative @a");
				// Grass under the lamp and the observer would turn to dirt at a random moment and change the placement counts.
				//? if >=1.21.11 {
				sp.getServer().runCommand("gamerule random_tick_speed 0");
				//?} else
				//sp.getServer().runCommand("gamerule randomTickSpeed 0");
				buildCottage(sp.getServer());
				sp.getServer().runCommand("give @a oak_planks 40");
				sp.getServer().runCommand("give @a lantern 4");
				sp.getServer().runCommand("item replace entity @a weapon.offhand with torch 3");
				sp.getServer().runCommand("give @a bundle");
				sp.getServer().runCommand("give @a bundle[bundle_contents=[{id:\"minecraft:oak_planks\",count:6},{id:\"minecraft:glass\",count:2},"
					+ "{id:\"minecraft:bundle\",components:{\"minecraft:bundle_contents\":[{id:\"minecraft:torch\",count:4}]}}]]");
				sp.getServer().runCommand("give @a shulker_box[container=[{slot:0,item:{id:\"minecraft:glass\",count:64}},"
					+ "{slot:1,item:{id:\"minecraft:redstone\",count:5}},{slot:2,item:{id:\"minecraft:bundle\",components:{\"minecraft:bundle_contents\":["
					+ "{id:\"minecraft:sponge\",count:1},{id:\"minecraft:glass\",count:3}]}}}]]");
				ctx.waitTicks(20);

				ctx.runOnClient(mc -> {
					// Litematica defaults to "simple" mode: one selection with one box.
					AreaSelection sel = DataManager.getSelectionManager().getCurrentSelection();
					sel.setName("Cottage");
					Box box = sel.getAllSubRegionBoxes().get(0);
					sel.setSubRegionCornerPos(box, PositionUtils.Corner.CORNER_1, new BlockPos(1, -63, 1));
					sel.setSubRegionCornerPos(box, PositionUtils.Corner.CORNER_2, new BlockPos(20, -50, 19));
				});
				JsonObject state = json(save("state-1.json", call(ctx, "GET", "/api/state")));
				check(viewAccount.equals(state.get("viewAccount").getAsString()), "the saved view account stays the same in a world");
				check(state.getAsJsonObject("selection").get("name").getAsString().equals("Cottage"), "selection name");
				check(state.get("serverMod").getAsBoolean(), "integrated server runs the mod");
				check(state.get("version").getAsString().matches("\\d+\\.\\d+\\.\\d+\\+.+"), "mod version like the jar name: " + state.get("version"));
				JsonObject inv = state.getAsJsonObject("inv");
				check(inv.get("minecraft:oak_planks").getAsInt() == 46 && inv.get("minecraft:torch").getAsInt() == 7 && inv.get("minecraft:glass").getAsInt() == 69
					&& inv.get("minecraft:sponge").getAsInt() == 1 && inv.get("minecraft:shulker_box").getAsInt() == 1 && inv.get("minecraft:bundle").getAsInt() == 4,
					"the player's items, including bundles inside bundles and shulker boxes: " + inv);

				JsonObject sel = json(save("view-selection.json", call(ctx, "GET", "/api/view?type=selection")));
				check(sel.getAsJsonArray("size").toString().equals("[20,14,19]"), "selection size " + sel.get("size"));
				collectTextures(sel);
				// Mob spawning: a zombie stands on grass but not glass, and fits in short grass but not in planks.
				check(spawn(sel, "minecraft:grass_block", "spawnOn") && !spawn(sel, "minecraft:glass", "spawnOn")
					&& spawn(sel, "minecraft:short_grass", "spawnIn") && !spawn(sel, "minecraft:oak_planks", "spawnIn"), "spawn flags in the palette");
				// The viewer draws layer 2 see-through and the rest opaque; each Minecraft version names its layers differently.
				check(block(sel, "minecraft:light_blue_stained_glass").getAsJsonArray("q").get(0).getAsJsonArray().get(3).getAsInt() == 2
					&& block(sel, "minecraft:water").getAsJsonObject("f").get("l").getAsInt() == 2
					&& block(sel, "minecraft:poppy").getAsJsonArray("q").get(0).getAsJsonArray().get(3).getAsInt() == 1, "render layers in the palette");
				check(block(sel, "minecraft:wall_torch").get("i").getAsString().equals("minecraft:torch") && !block(sel, "minecraft:oak_planks").has("i"),
					"the palette names the item a block is placed from");
				// A chest is its model layer (body, lid and lock) in its entity texture, not a box in the particle texture.
				JsonArray chest = block(sel, "minecraft:ender_chest").getAsJsonArray("q");
				String chestTex = sel.getAsJsonArray("tex").get(chest.get(0).getAsJsonArray().get(0).getAsInt()).getAsJsonObject().get("id").getAsString();
				check(chest.size() == 18 && chestTex.equals("minecraft:entity/chest/ender"), "ender chest quads: " + chest.size() + " in " + chestTex);
				// Upright, in its block, and facing north as placed: only the lock reaches the block's north edge.
				float minZ = 1;
				for (JsonElement q : chest) for (int k = 0; k < 4; k++) {
					JsonArray a = q.getAsJsonArray();
					float x = a.get(5 + k * 5).getAsFloat(), y = a.get(6 + k * 5).getAsFloat(), z = a.get(7 + k * 5).getAsFloat();
					minZ = Math.min(minZ, z);
					check(x > 0.06F && x < 0.94F && z > -0.01F && z < 0.94F && y > -0.01F && y < 0.94F, "ender chest vertex inside its block: " + q);
				}
				check(minZ < 0.01F, "ender chest lock on its north side: " + minZ);
				// Shading and material icons go by each quad's face: the one whose lowest corner is highest, the lid's top, faces up.
				JsonArray top = null;
				float topY = -1;
				for (JsonElement q : chest) {
					float low = 1;
					for (int k = 0; k < 4; k++) low = Math.min(low, q.getAsJsonArray().get(6 + k * 5).getAsFloat());
					if (low > topY) {
						topY = low;
						top = q.getAsJsonArray();
					}
				}
				check(top != null && top.get(4).getAsInt() == 1, "ender chest lid faces up: " + top);
				String leftTex = "";
				for (JsonElement e : sel.getAsJsonArray("palette"))
					if (e.isJsonObject() && e.getAsJsonObject().get("n").getAsString().equals("minecraft:chest") && e.getAsJsonObject().get("p").getAsString().contains("type=left"))
						leftTex = sel.getAsJsonArray("tex").get(e.getAsJsonObject().getAsJsonArray("q").get(0).getAsJsonArray().get(0).getAsInt()).getAsJsonObject().get("id").getAsString();
				check(leftTex.equals("minecraft:entity/chest/normal_left"), "left half of a double chest: " + leftTex);
				// Beds and signs have block models from 26.2 and model layers before; either way they're more than one box.
				for (String b : List.of("minecraft:red_bed", "minecraft:oak_sign", "minecraft:oak_hanging_sign"))
					check(block(sel, b).getAsJsonArray("q").size() > 6, b + " is more than a box: " + block(sel, b).getAsJsonArray("q").size());
				// A banner's cloth is tinted with its dye: red is 0xB02E26.
				boolean red = false;
				for (JsonElement q : block(sel, "minecraft:red_wall_banner").getAsJsonArray("q")) red |= q.getAsJsonArray().get(2).getAsInt() == 0xB02E26;
				check(red && block(sel, "minecraft:white_banner").getAsJsonArray("q").size() > 6, "banners drawn with red cloth: " + block(sel, "minecraft:red_wall_banner"));
				JsonArray box = block(sel, "minecraft:light_blue_shulker_box").getAsJsonArray("q");
				String boxTex = sel.getAsJsonArray("tex").get(box.get(0).getAsJsonArray().get(0).getAsInt()).getAsJsonObject().get("id").getAsString();
				check(box.size() == 12 && boxTex.equals("minecraft:entity/shulker/shulker_light_blue"), "shulker box: " + box.size() + " quads in " + boxTex);
				for (String[] h : new String[][] {{"minecraft:skeleton_skull", "skeleton/skeleton"}, {"minecraft:creeper_wall_head", "creeper/creeper"}, {"minecraft:player_head", "player/wide/steve"}}) {
					JsonArray q = block(sel, h[0]).getAsJsonArray("q");
					String tex = sel.getAsJsonArray("tex").get(q.get(0).getAsJsonArray().get(0).getAsInt()).getAsJsonObject().get("id").getAsString();
					check(tex.equals("minecraft:entity/" + h[1]), h[0] + " in its mob's texture: " + tex);
				}
				// A bell's body, a conduit's shell and a decorated pot come from their model layers.
				for (String[] m : new String[][] {{"minecraft:bell", "bell/bell_body"}, {"minecraft:conduit", "conduit/base"}, {"minecraft:decorated_pot", "decorated_pot/decorated_pot_side"}}) {
					List<String> texs = new ArrayList<>();
					for (JsonElement q : block(sel, m[0]).getAsJsonArray("q")) texs.add(sel.getAsJsonArray("tex").get(q.getAsJsonArray().get(0).getAsInt()).getAsJsonObject().get("id").getAsString());
					check(texs.contains("minecraft:entity/" + m[1]), m[0] + " drawn from its model: " + texs);
				}
				phoneAccess(ctx);

				AreaSelection area = ctx.computeOnClient(unused -> DataManager.getSelectionManager().getCurrentSelection());
				// From the server world, as Litematica does in singleplayer: the client never gets chest and hopper contents.
				LitematicaSchematic schem = sp.getServer().computeOnServer(server -> LitematicaSchematic.createFromWorld(server.overworld(), area,
					new LitematicaSchematic.SchematicSaveInfo(false, false), "test", msg -> {}));
				SchematicPlacement cottage = ctx.computeOnClient(unused -> {
					SchematicPlacement p = SchematicPlacement.createFor(schem, new BlockPos(16384, -63, 1), "Cottage copy", true, true);
					DataManager.getSchematicPlacementManager().addSchematicPlacement(p, false);
					return p;
				});
				JsonObject far = json(call(ctx, "GET", "/api/view?type=placement&id=" + cottage.getHashId() + "&margin=8"));
				check(far.get("loaded").getAsInt() == 0 && far.get("chunks").getAsInt() > 0, "a distant preview reports no loaded chunks");
				byte[] farBlocks = java.util.Base64.getDecoder().decode(far.get("blocks").getAsString());
				int corner = (farBlocks[0] & 255) | ((farBlocks[1] & 255) << 8);
				check(far.getAsJsonArray("palette").get(corner).isJsonNull(), "an unloaded corner stays unknown instead of air");
				ctx.runOnClient(unused -> cottage.setOrigin(new BlockPos(31, -63, 1), msg -> {}));
				// Build the bottom of the copy, with one wrong block, one wrong state, a hopper pointing the wrong way and a repeater on the wrong delay.
				sp.getServer().runCommand("clone 1 -63 1 20 -58 19 31 -63 1");
				sp.getServer().runCommand("setblock 36 -60 6 stone");
				sp.getServer().runCommand("setblock 40 -59 14 air");
				sp.getServer().runCommand("setblock 40 -60 14 oak_door[facing=north,half=lower]");
				sp.getServer().runCommand("setblock 40 -59 14 oak_door[facing=north,half=upper]");
				sp.getServer().runCommand("setblock 38 -60 13 hopper[facing=east]{Items:[{Slot:0b,id:\"minecraft:redstone\",count:18},{Slot:1b,id:\"minecraft:stick\",count:1}]}");
				sp.getServer().runCommand("setblock 34 -60 17 repeater[facing=west,delay=3]"); // a repeater on the wrong delay
				sp.getServer().runCommand("fill 44 -60 7 44 -60 13 birch_planks"); // birch where the east wall has oak, accepted below
				sp.getServer().runCommand("fill 46 -60 8 47 -60 8 wheat[age=2]"); // a new farm, a lamp turned off, leaves by a log: all still correct
				sp.getServer().runCommand("fill 48 -60 8 49 -60 8 carrots[age=0]");
				sp.getServer().runCommand("setblock 46 -60 11 redstone_lamp[lit=false]");
				sp.getServer().runCommand("setblock 49 -60 11 oak_leaves[persistent=false,distance=1]");
				sp.getServer().runCommand("data modify block 48 -60 13 Items set value [{Slot:0b,id:\"minecraft:cobblestone\",count:64}]");
				sp.getServer().runCommand("data modify block 50 -60 13 Items[0].count set value 40");
				sp.getServer().runCommand("data modify block 48 -60 15 Items set value [{Slot:0b,id:\"minecraft:stick\",count:1}]");
				sp.getServer().runCommand("data modify block 46 -60 15 Items set value [{Slot:7b,id:\"minecraft:coal\",count:32}]");
				sp.getServer().runCommand("data modify block 47 -60 15 Items set value [{Slot:0b,id:\"minecraft:coal\",count:64}]");
				ctx.waitTicks(10);

				state = json(save("state-2.json", call(ctx, "GET", "/api/state")));
				String placement = state.getAsJsonArray("placements").get(0).getAsJsonObject().get("id").getAsString();
				JsonObject vp = json(save("view-placement.json", call(ctx, "GET", "/api/view?type=placement&id=" + placement)));
				check(!vp.has("inv") && !vp.toString().contains("minecraft:sponge"), "the view used for export excludes the player's inventory");
				collectTextures(vp);
				check(vp.has("biomes") && !vp.getAsJsonArray("biomes").isEmpty(), "biomes under the placement: " + vp.get("biomes"));
				// The copy is 30 blocks east of the cottage, so its hopper is at 38 -60 13.
				String hopper = String.valueOf(vp.getAsJsonObject("contents").get("38,-60,13"));
				// Sign text comes with the placement's block entities; the copy's standing sign is 30 blocks east too. Its back
				// has an old "§k" code: those letters leave the game as "?"s, as the game hides them.
				check(String.valueOf(vp.getAsJsonObject("signs").get("37,-60,2")).equals("[[0,-1,[[\"Litescape\",-1,0]],[[\"sign text\",-1,0]],[],[]],[0,-1,[[\"Back\",16733525,1]],[[\"??\",-1,16],[\" ok\",-1,0]],[],[]]]")
					&& block(vp, "minecraft:oak_sign").getAsJsonArray("sign").size() == 26
					// Glowing lime text is drawn in lime's text color (0xBFFF00) with an outline of 0.4 times that (0x4C6600).
					&& String.valueOf(vp.getAsJsonObject("signs").get("48,-60,2")).equals("[[12582656,5006848,[],[[\"Glowing\",-1,0]],[],[]],null]"), "sign text in the placement view: " + vp.get("signs"));
				// A banner's patterns come as layers over its cloth: the copy's white banner, 30 blocks east, has a red cross.
				check(String.valueOf(vp.getAsJsonObject("layers").get("40,-60,2")).equals("[[0,\"minecraft:entity/banner/cross\",11546150]]")
					&& block(vp, "minecraft:white_banner").getAsJsonArray("parts").size() == 1
					// The pot's sherds on its sides (back, left, right, front): angler on the left, heart on the front.
					&& String.valueOf(vp.getAsJsonObject("layers").get("47,-60,2")).equals("[[1,\"minecraft:entity/decorated_pot/angler_pottery_pattern\",-1],"
						+ "[3,\"minecraft:entity/decorated_pot/heart_pottery_pattern\",-1]]")
					&& block(vp, "minecraft:decorated_pot").getAsJsonArray("parts").size() == 4, "banner and pot layers: " + vp.get("layers"));
				check(hopper.equals("[[0,18,\"\",\"minecraft:item/redstone\",\"minecraft:redstone\"],[1,1,\"\",\"minecraft:item/stick\",\"minecraft:stick\"]]"), "hopper contents in the placement view: " + vp.get("contents"));
				checkEntities(vp, false);
				JsonArray before = json(call(ctx, "GET", "/api/status?type=placement&id=" + placement)).getAsJsonArray("counts");
				check(before.get(3).getAsInt() == 8 && before.get(7).getAsInt() == 0, "wrong blocks before accepting birch planks: " + before);
				substitutes(ctx, placement);
				// The server's recipes for raw materials (raw.js): the wall torch asks for torches, stairs come from planks, items have icons.
				JsonObject rec = vp.getAsJsonObject("recipes");
				check(block(vp, "minecraft:oak_sign").get("stack").getAsInt() == 16 && block(vp, "minecraft:red_bed").get("stack").getAsInt() == 1, "placement item stack sizes");
				check(rec.getAsJsonObject("items").getAsJsonObject("minecraft:oak_sign").get("stack").getAsInt() == 16, "recipe item stack sizes");
				check(rec != null && rec.getAsJsonObject("items").has("minecraft:torch") && !rec.getAsJsonObject("items").has("minecraft:wall_torch"), "recipes are asked for by item: " + vp.get("recipes"));
				String stairs = String.valueOf(rec.getAsJsonObject("items").get("minecraft:spruce_stairs"));
				check(!rec.getAsJsonObject("items").getAsJsonObject("minecraft:cobblestone").has("r"), "cobblestone stays raw: " + rec.getAsJsonObject("items").get("minecraft:cobblestone"));
				check(rec.getAsJsonObject("items").has("minecraft:item_frame"), "recipes cover the items entities name: " + rec.getAsJsonObject("items").keySet());
				check(stairs.contains("[4,[\"minecraft:spruce_planks\"]"), "spruce stairs recipe: " + stairs);
				check(String.valueOf(rec.getAsJsonObject("items").get("minecraft:iron_ingot")).contains("\"i\":\"minecraft:item/iron_ingot\""), "iron ingot icon: " + rec.getAsJsonObject("items").get("minecraft:iron_ingot"));
				JsonObject st = json(save("status-placement.json", call(ctx, "GET", "/api/status?type=placement&id=" + placement)));
				JsonArray c = st.getAsJsonArray("counts");
				check(c.get(1).getAsInt() > 0 && c.get(2).getAsInt() > 0 && c.get(3).getAsInt() == 1 && c.get(4).getAsInt() >= 1 && c.get(6).getAsInt() == 2
					&& c.get(7).getAsInt() == 7 && c.get(1).getAsInt() == before.get(1).getAsInt(), "placement status counts " + c);
				String placed = String.valueOf(st.get("placed"));
				// The copy is 30 blocks east of the cottage and 20×14×19: its farm row is at x 15-18, y 3, z 7, the lamp and leaves at z 10.
				byte[] codes = java.util.Base64.getDecoder().decode(st.get("status").getAsString());
				byte[] shortfalls = java.util.Base64.getDecoder().decode(st.get("shortfalls").getAsString());
				check(java.util.Arrays.equals(shortfalls, new byte[c.get(4).getAsInt()]), "wrongly oriented doors need no more items");
				int[] farm = {(3 * 19 + 7) * 20 + 15, (3 * 19 + 7) * 20 + 16, (3 * 19 + 7) * 20 + 17, (3 * 19 + 7) * 20 + 18, (3 * 19 + 10) * 20 + 15, (3 * 19 + 10) * 20 + 18};
				for (int i : farm) check(codes[i] == Volume.OK, "crops, lamp and leaves in states the game sets count as placed: " + i + " is " + codes[i]);
				// Its containers at z 12 and 14: the right chest, the chest short of iron, the hopper filter, the double chest and the dropper filter.
				int rightChest = (3 * 19 + 12) * 20 + 15, shortChest = rightChest + 2, filter = rightChest + 4, dropper = (3 * 19 + 14) * 20 + 17;
				int doubleChest = dropper - 2;
				check(codes[rightChest] == Volume.OK && codes[doubleChest] == Volume.OK && codes[doubleChest + 1] == Volume.OK && codes[shortChest] == Volume.WRONG_CONTENTS && codes[filter] == Volume.WRONG_CONTENTS
					&& codes[dropper] == Volume.WRONG_CONTENTS && c.get(8).getAsInt() == 3, "containers with other contents: " + c);
				JsonObject held = st.getAsJsonObject("contents");
				String shortRows = String.valueOf(held.get(String.valueOf(shortChest))), filterRows = String.valueOf(held.get(String.valueOf(filter)));
				String dropperRows = String.valueOf(held.get(String.valueOf(dropper)));
				check(held.size() == 3 && shortRows.startsWith("[[-1,10,\"\"") && shortRows.endsWith("\"minecraft:iron_ingot\"]]")
					&& filterRows.startsWith("[[0,1,\"\"") && filterRows.contains("minecraft:cobblestone") && filterRows.split("\\],\\[").length == 1
					&& dropperRows.startsWith("[[0,1,\"AAA\"") && dropperRows.contains("],[0,-1,\"\""), "what the containers lack: " + held);
				JsonObject there = st.getAsJsonObject("placed");
				check(String.valueOf(there.get(String.valueOf(farm[0]))).equals("\"minecraft:wheat[age=2]\"")
					&& String.valueOf(there.get(String.valueOf(farm[4]))).equals("\"minecraft:redstone_lamp[lit=false]\""), "the card can say what is really there: " + placed);
				int wrongAndSubst = 0;
				for (var e : there.entrySet()) if (!e.getValue().getAsString().contains("[")) wrongAndSubst++;
				check(placed.contains("\"minecraft:stone\"") && placed.contains("\"minecraft:birch_planks\"") && wrongAndSubst == 8, "blocks placed at wrong and substituted spots: " + placed);
				// A page in the background asks for the counts alone.
				JsonObject light = json(call(ctx, "GET", "/api/status?type=placement&id=" + placement + "&counts=1"));
				check(light.get("counts").equals(c) && !light.has("status") && !light.has("shortfalls"), "counts-only status: " + light);
				JsonArray swappedCounts = swaps(ctx, placement, c);

				check(state.getAsJsonObject("terrain").get("capture").getAsBoolean(), "the host may capture surroundings: " + state.get("terrain"));
				// The server says its version in the config reply, so the page can tell a player when the server's Litescape is older.
				check(!state.getAsJsonObject("terrain").get("version").getAsString().isEmpty() && !state.has("olderServer"), "same Litescape on both sides: " + state.get("terrain"));
				String localView = "/api/view?type=placement&id=" + placement;
				JsonObject preview = json(save("view-preview.json", call(ctx, "GET", localView + "&margin=16")));
				check(preview.get("previewRadius").getAsInt() == 16 && preview.get("inner").toString().equals("[16,1,16,20,14,19]"),
					"local surroundings respect the world floor: " + preview.get("inner"));
				check(preview.get("loaded").getAsInt() > 0 && preview.get("loaded").getAsInt() <= preview.get("chunks").getAsInt(),
					"preview reports client chunk coverage");
				check(preview.get("terrainFrom").getAsInt() == vp.getAsJsonArray("palette").size(), "preview keeps the placement palette first");
				JsonObject clearedPreview = json(call(ctx, "GET", localView + "&margin=0"));
				check(!clearedPreview.has("inner") && clearedPreview.get("blocks").equals(vp.get("blocks")), "clearing the preview restores the bare placement");
				check(!preview.has("recipes") && !clearedPreview.has("recipes"), "local radius changes leave recipe lookup to the original view");
				check(!call(ctx, "GET", "/api/state").contains("\"sharedId\""), "preview did not share the placement");
				checkGround(preview);
				collectTextures(preview);
				// Share with 8 blocks of surroundings: the view is the schematic set into the terrain around it.
				String shared = json(call(ctx, "POST", "/api/share?id=" + placement + "&margin=8")).get("id").getAsString();
				String st3 = "";
				for (int i = 0; i < 40 && !st3.contains("\"sharedId\":\"" + shared); i++) {
					if (i != 0) ctx.waitTicks(5);
					st3 = call(ctx, "GET", "/api/state");
				}
				check(st3.contains("\"sharedId\":\"" + shared), "shared list push reached the client");
				check(st3.contains("\"listed\":true"), "the state says the server's list has arrived");
				check(st3.contains("\"access\":\"private\""), "a new share starts private");
				String shareSubs = String.valueOf(json(st3).getAsJsonArray("shared").get(0).getAsJsonObject().get("substitutes"));
				check(shareSubs.equals("{\"minecraft:oak_planks\":[\"minecraft:birch_planks\"]}"), "the share took the placement's substitute: " + shareSubs);
				save("state-3.json", st3);
				JsonObject sv = json(save("view-shared.json", call(ctx, "GET", "/api/view?type=shared&id=" + shared)));
				checkGround(sv);
				collectTextures(sv);
				check(sv.get("biomes").equals(vp.get("biomes")), "a shared view in this world names the build's biomes: " + sv.get("biomes"));
				// The copy sits at 31 -63 1 and is 20×14×19; 8 blocks below it is under the world floor (-64).
				check(sv.getAsJsonArray("size").toString().equals("[36,23,35]"), "view with surroundings " + sv.get("size"));
				check(sv.getAsJsonArray("inner").toString().equals("[8,1,8,20,14,19]"), "schematic inside its surroundings " + sv.get("inner"));
				check(sv.get("terrainFrom").getAsInt() > 1, "surroundings palette follows the schematic's");
				check(!sv.toString().contains("minecraft:sponge") && !json(st3).getAsJsonArray("shared").toString().contains("minecraft:sponge"),
					"the inventory never reaches the server's shared copy");
				check(String.valueOf(sv.getAsJsonObject("contents").get("38,-60,13")).contains("minecraft:redstone"), "hopper contents travel with the share");
				check(sv.getAsJsonObject("contents").has("49,-59,3"), "the shared picker protects the lectern's book");
				checkEntities(sv, true);

				// Load in Litematica: the shared placement comes back as a placement of its own, from the schematics folder.
				call(ctx, "POST", "/api/load?id=" + shared);
				JsonObject inGame = json(call(ctx, "GET", "/api/state"));
				check(inGame.getAsJsonArray("shared").get(0).getAsJsonObject().get("inGame").getAsBoolean(), "shared schematic marked as loaded");
				check(inGame.getAsJsonArray("placements").size() == 1, "a loaded share isn't listed again under your placements");
				String loaded = ctx.computeOnClient(unused -> {
					for (SchematicPlacement p : DataManager.getSchematicPlacementManager().getAllSchematicsPlacements()) {
						// A Path, or a File before Litematica 0.22; either prints as the file's path.
						if (!String.valueOf(p.getSchematicFile()).endsWith(java.io.File.separator + shared + ".litematic")) continue;
						int entities = 0;
						for (String region : p.getSchematic().getAreas().keySet()) entities += p.getSchematic().getBlockEntityMapForRegion(region).size();
						return p.getOrigin().toShortString() + " " + entities;
					}
					return "missing";
				});
				//? if >=26.2 {
				String entities = "33";
				//?} else if >=1.21.9 {
				/*String entities = "37"; // before 26.2, each half of a bed has a block entity too
				*///?} else {
				/*String entities = "36"; // and before 1.21.9 there's no shelf
				*///?}
				check(loaded.equals("31, -63, 1 " + entities), "loaded at the shared origin with the block entities: " + loaded);
				call(ctx, "POST", "/api/unload?id=" + shared);
				check(ctx.computeOnClient(unused -> DataManager.getSchematicPlacementManager().getAllSchematicsPlacements().size()) == 1, "unload removes it from Litematica");
				check(st3.contains("\"margin\":8") && st3.contains("\"chunksCaptured\""), "shared list carries the capture");
				JsonObject sst = json(save("status-shared.json", call(ctx, "GET", "/api/status?type=shared&id=" + shared)));
				check(sst.getAsJsonArray("counts").toString().equals(c.toString()), "server status " + sst.get("counts") + " matches client " + c + ", substitutes included");
				check(st.get("shortfalls").equals(sst.get("shortfalls")), "shared and local shopping shortfalls agree");
				long statusAt = System.currentTimeMillis();
				ctx.waitFor(unused -> System.currentTimeMillis() - statusAt >= 750, 20);
				JsonObject swst = json(call(ctx, "GET", "/api/status?type=shared&id=" + shared + "&counts=1&swaps=" + SWAP));
				check(swst.get("swapped").getAsBoolean() && swst.getAsJsonArray("counts").equals(swappedCounts), "the server applies swaps like the client: " + swst + " vs " + swappedCounts);
				check(String.valueOf(sst.getAsJsonObject("placed").get(String.valueOf(farm[0]))).equals("\"minecraft:wheat[age=2]\""), "a share's card says what is really there: " + sst.get("placed"));
				// Alone in their own world, the host gets the difference from the server too.
				check(held.equals(sst.get("contents")) && !sst.has("contentsOff"), "the server checks the share's containers: " + sst.get("contents"));
				containersPrivacy(sp.getServer());

				// Access: limit it to one player, see the server store and push it back, keep it on Update copy, refuse junk.
				String alice = "b6d1f0f2-0000-4000-8000-00000000a1ce";
				call(ctx, "POST", "/api/access", "{\"id\":\"" + shared + "\",\"access\":\"players\",\"players\":{\"" + alice + "\":\"Alice_Mines\"}}");
				String limited = "";
				for (int i = 0; i < 40 && !limited.contains("\"access\":\"players\""); i++) {
					if (i != 0) ctx.waitTicks(5);
					limited = call(ctx, "GET", "/api/state");
				}
				check(limited.contains("\"access\":\"players\"") && limited.contains(alice), "access change reached the client");
				call(ctx, "POST", "/api/share?id=" + placement + "&margin=8");
				String updated = call(ctx, "GET", "/api/state");
				check(updated.contains("\"access\":\"players\""), "Update copy keeps access");
				check(updated.contains("\"margin\":8"), "Update copy keeps the surroundings");
				// The owner drops the share's substitute; Update copy mustn't bring it back from the placement's own list.
				call(ctx, "POST", "/api/substitutes", "{\"type\":\"shared\",\"id\":\"" + shared + "\",\"substitutes\":{}}");
				call(ctx, "POST", "/api/share?id=" + placement + "&margin=8");
				String kept = String.valueOf(json(call(ctx, "GET", "/api/state")).getAsJsonArray("shared").get(0).getAsJsonObject().get("substitutes"));
				check(kept.equals("{}"), "Update copy keeps the share's substitutes: " + kept);
				// Notes: the owner saves them, every viewer gets them with the list, Update copy keeps them, too long is refused.
				call(ctx, "POST", "/api/notes", "{\"id\":\"" + shared + "\",\"notes\":\"  Place the water before the trapdoors.\\n\"}");
				String noted = "";
				for (int i = 0; i < 40 && !noted.contains("\"notes\""); i++) {
					if (i != 0) ctx.waitTicks(5);
					noted = call(ctx, "GET", "/api/state");
				}
				check(noted.contains("\"notes\":\"Place the water before the trapdoors.\""), "trimmed notes reached the client: " + noted);
				call(ctx, "POST", "/api/share?id=" + placement + "&margin=8");
				check(call(ctx, "GET", "/api/state").contains("Place the water before the trapdoors."), "Update copy keeps the notes");
				String tooLong = "";
				try {
					call(ctx, "POST", "/api/notes", "{\"id\":\"" + shared + "\",\"notes\":\"" + "x".repeat(4001) + "\"}");
				} catch (AssertionError e) {
					tooLong = e.getMessage();
				}
				check(tooLong.contains("at most 4000"), "notes over the limit refused: " + tooLong);
				call(ctx, "POST", "/api/notes", "{\"id\":\"" + shared + "\",\"notes\":\" \"}");
				String cleared = "";
				for (int i = 0; i < 40 && (cleared.isEmpty() || cleared.contains("\"notes\"")); i++) {
					if (i != 0) ctx.waitTicks(5);
					cleared = call(ctx, "GET", "/api/state");
				}
				check(!cleared.contains("\"notes\""), "blank notes clear them, back to the fixtures' state");
				// Share at other coordinates: the placement moves there and the shared copy follows, then back for the fixtures.
				call(ctx, "POST", "/api/share?id=" + placement + "&margin=8&at=32,-63,1");
				JsonObject moved = json(call(ctx, "GET", "/api/state"));
				for (int i = 0; i < 40 && !moved.getAsJsonArray("shared").get(0).getAsJsonObject().get("origin").toString().equals("[32,-63,1]"); i++) {
					if (i != 0) ctx.waitTicks(5);
					moved = json(call(ctx, "GET", "/api/state"));
				}
				check(moved.getAsJsonArray("placements").get(0).getAsJsonObject().get("origin").toString().equals("[32,-63,1]"), "placement moved: " + moved.get("placements"));
				check(moved.getAsJsonArray("shared").get(0).getAsJsonObject().get("origin").toString().equals("[32,-63,1]"), "shared copy followed the move");
				String hash = String.valueOf(json(st3).getAsJsonArray("shared").get(0).getAsJsonObject().get("hash"));
				check(hash.length() == 34 && hash.equals(String.valueOf(moved.getAsJsonArray("shared").get(0).getAsJsonObject().get("hash"))), "the same blocks keep their hash wherever they're shared: " + hash);
				call(ctx, "POST", "/api/share?id=" + placement + "&margin=8&at=31,-63,1");
				call(ctx, "POST", "/api/capture?id=" + shared + "&margin=0");
				String bare = "";
				for (int i = 0; i < 40 && !bare.contains("\"margin\":0"); i++) {
					if (i != 0) ctx.waitTicks(5);
					bare = call(ctx, "GET", "/api/state");
				}
				check(bare.contains("\"margin\":0"), "surroundings removed");
				check(!json(call(ctx, "GET", "/api/view?type=shared&id=" + shared)).has("inner"), "view without surroundings is just the schematic");
				String tooFar = "";
				try {
					call(ctx, "POST", "/api/capture?id=" + shared + "&margin=65");
				} catch (AssertionError e) {
					tooFar = e.getMessage();
				}
				check(tooFar.contains("at most"), "margin over the server's limit refused: " + tooFar);
				call(ctx, "POST", "/api/capture?id=" + shared + "&margin=8"); // back to the shared state the fixtures show
				String refused = "";
				try {
					call(ctx, "POST", "/api/access", "{\"id\":\"" + shared + "\",\"access\":\"friends\",\"players\":{}}");
				} catch (AssertionError e) {
					refused = e.getMessage();
				}
				check(refused.contains("Unknown access"), "bad access refused: " + refused);
				call(ctx, "POST", "/api/access", "{\"id\":\"" + shared + "\",\"access\":\"private\",\"players\":{}}"); // back to the default for the fixtures
				// The world is remembered with its shared list and the copy downloaded above, for viewing after leaving.
				JsonObject here = json(call(ctx, "GET", "/api/state")).getAsJsonArray("servers").get(0).getAsJsonObject();
				check(here.getAsJsonArray("shared").toString().contains(shared), "remembered server lists the shared schematic");
				check(Files.exists(account.resolve("old").resolve("kept.bin")) && !Files.exists(old), "old per-instance folder moved to the account");
				List<Path> asideServers;
				try (var files = Files.list(account)) {
					asideServers = files.filter(f -> f.getFileName().toString().startsWith("servers.json.unreadable-")).toList();
				}
				check(asideServers.size() == 1 && Files.readString(asideServers.getFirst()).equals(badServers), "server list it couldn't parse kept aside: " + asideServers);
				try (var files = Files.walk(account)) {
					check(files.anyMatch(f -> f.getFileName().toString().equals(shared + ".bin")), "downloaded copy saved for later");
				}
				String notSaved = "";
				try {
					call(ctx, "GET", "/api/view?type=shared&id=" + shared + "&server=server:elsewhere.example");
				} catch (AssertionError e) {
					notSaved = e.getMessage();
				}
				check(notSaved.contains("404") && notSaved.contains("not-saved"), "another server without a saved copy: " + notSaved);

				// The player places one block the copy needs and one it doesn't: only the first counts.
				sp.getServer().runOnServer(server -> {
					ServerPlayer player = server.getPlayerList().getPlayers().getFirst();
					place(player, Items.OAK_PLANKS, new BlockPos(37, -58, 6), Direction.UP); // lands on 37 -57 6, a wall block
					place(player, Items.STONE, new BlockPos(37, -57, 6), Direction.SOUTH); // lands on 37 -57 7, which should stay air
					server.overworld().destroyBlock(new BlockPos(37, -57, 6), false);
					place(player, Items.OAK_PLANKS, new BlockPos(37, -58, 6), Direction.UP); // same spot again: no extra credit
				});
				JsonObject contrib = null;
				for (int i = 0; i < 60 && contrib == null; i++) {
					if (i != 0) ctx.waitTicks(10);
					for (JsonElement e : json(call(ctx, "GET", "/api/state")).getAsJsonArray("shared")) {
						JsonObject cs = e.getAsJsonObject().getAsJsonObject("contributors");
						if (e.getAsJsonObject().get("id").getAsString().equals(shared) && cs != null && !cs.isEmpty()) contrib = cs;
					}
				}
				//? if >=26.3 {
				var pacing = ctx.computeOnClient(mc -> new FarmPacing(mc.options.framerateLimit().get(), mc.options.enableVsync().get()));
				try {
					ctx.runOnClient(mc -> {
						mc.options.enableVsync().set(false);
						mc.options.framerateLimit().set(net.minecraft.client.Options.UNLIMITED_FRAMERATE_CUTOFF);
						FarmPacing.active = true;
					});
					farmTest(ctx, sp);
				} finally {
					ctx.runOnClient(mc -> {
						FarmPacing.active = false;
						mc.options.framerateLimit().set(pacing.fps());
						mc.options.enableVsync().set(pacing.vsync());
					});
				}
				//?}
				// Contributor faces: the test player plus the two example players web-dev/serve.mjs adds.
				List<String> faces = new ArrayList<>(contrib.keySet());
				faces.addAll(List.of("b6d1f0f2-0000-4000-8000-00000000a1ce", "5c2e7a10-0000-4000-8000-000000000b0b"));
				for (String uuid : faces) {
					CompletableFuture<HttpResponse<byte[]>> f = HTTP.sendAsync(req("GET", "/api/skin?uuid=" + uuid), HttpResponse.BodyHandlers.ofByteArray());
					ctx.waitFor(mc -> f.isDone(), 600);
					byte[] png = f.join().body();
					check(f.join().statusCode() == 200 && png.length > 8 && png[1] == 'P' && png[2] == 'N' && png[3] == 'G', "skin for " + uuid);
					Files.createDirectories(out.resolve("skins"));
					Files.write(out.resolve("skins/" + uuid + ".png"), png);
				}
				check(contrib != null && contrib.size() == 1, "one contributor " + contrib);
				check(contrib.entrySet().iterator().next().getValue().getAsJsonObject().get("placed").getAsInt() == 1, "only the matching block counts " + contrib);
				// And checks them here, in the same order. Each leaves the world and the share as it found them.
				Views views = new Views(ctx, sp.getServer(), sel, vp, sv, placement, shared);
				Builders.verify(views);
				ClaimedMaterials.verify(views);
				ConstructionZonesTest.verify(views);
				views.ctx().runOnClient(dev.ga16.litweb.client.HandoffChecks::verify);
				views.server().runOnServer(dev.ga16.litweb.LiveChecks::verify);
				MaterialHudTest.verify(views);
				Named.verify(views);
				Pinned.verify(views);
				PlacedItems.verify(views);
				ReplacedFile.verify(views);
				ServerLimits.verify(views, this);
				SharedSwaps.verify(views);
				SwapSuggestions.verify(views);
				WhatChanged.verify(views);
				WidePalette.verify(views);
				views.ctx().runOnClient(dev.ga16.litweb.client.ZoneFeedbackChecks::verify);

				// A loaded share that stops being shared stays in Litematica, so it shows as a placement again, not nowhere.
				call(ctx, "POST", "/api/load?id=" + shared);
				call(ctx, "POST", "/api/unshare?id=" + shared);
				JsonObject gone = json(call(ctx, "GET", "/api/state"));
				for (int i = 0; i < 40 && !gone.getAsJsonArray("shared").isEmpty(); i++) {
					if (i != 0) ctx.waitTicks(5);
					gone = json(call(ctx, "GET", "/api/state"));
				}
				check(gone.getAsJsonArray("shared").isEmpty() && gone.getAsJsonArray("placements").size() == 2, "unshared load listed as a placement: " + gone.get("placements"));
				call(ctx, "POST", "/api/unload?id=" + shared);

				itemSorter(ctx, sp.getServer());
				buildPrint(ctx, sp);
				shaderPack(ctx);
				ctx.takeScreenshot("litweb-scene");
				crossDimension(ctx, sp);
			}
			//? if >=26.3 {
			// The first world supplies the item components for the desktop app's block table.
			Path table = Path.of(System.getProperty("user.home"), ".litescape", "blocks", net.minecraft.SharedConstants.getCurrentVersion().name());
			// A table from an older build lacks "looks"; wait for this build's to replace it.
			JsonObject saved = null;
			for (int i = 0; i < 60 && (saved == null || !saved.has("looks")); i++, ctx.waitTicks(20)) {
				try (var in = new java.util.zip.GZIPInputStream(Files.newInputStream(table.resolve("states.json.gz")))) {
					saved = JsonParser.parseString(new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)).getAsJsonObject();
				} catch (IOException e) {
					saved = null; // not written yet, or being replaced
				}
			}
			JsonObject states = saved == null ? null : saved.getAsJsonObject("states");
			JsonObject lever = states == null ? null : states.getAsJsonObject("minecraft:lever[face=floor,facing=east,powered=false]");
			check(lever != null && !lever.getAsJsonArray("q").isEmpty() && !lever.get("collides").getAsBoolean()
				&& states.getAsJsonObject("minecraft:stone").get("collides").getAsBoolean() && Files.exists(table.resolve("tex/minecraft/block/lever.png")),
				"block table for the desktop app, with what a player can stand in");
			int water = states.getAsJsonObject("minecraft:water[level=0]").getAsJsonObject("f").get("c").getAsInt();
			int cauldron = 0;
			for (JsonElement q : states.getAsJsonObject("minecraft:water_cauldron[level=3]").getAsJsonArray("q")) cauldron = Math.max(cauldron, q.getAsJsonArray().get(2).getAsInt());
			check(water == 0x3F76E4 && cauldron == 0x3F76E4, "water is blue in the block table, which has no biome: " + water + ", in a cauldron: " + cauldron);
			// Old schematics' states missing a property are drawn in the block's default state.
			String leaf = saved.has("defaults") ? saved.getAsJsonObject("defaults").get("minecraft:oak_leaves").getAsString() : null;
			check("distance=7,persistent=false,waterlogged=false".equals(leaf), "block table lists each block's default state: " + leaf);
			String diamond = saved.has("items") ? saved.getAsJsonObject("items").get("minecraft:diamond").getAsString() : null;
			check("minecraft:item/diamond".equals(diamond) && Files.exists(table.resolve("tex/minecraft/item/diamond.png")), "block table has item icons for entity items: " + diamond);
			JsonObject names = saved.has("names") ? saved.getAsJsonObject("names") : new JsonObject();
			check(saved.has("inheritedEnglish") && !saved.getAsJsonObject("inheritedEnglish").has("en_us"), "block table distinguishes English fallbacks");
			check(names.size() == 10 && names.getAsJsonObject("zh_cn").get("minecraft:cherry_stairs").getAsString().equals("樱花木楼梯"), "block table has the viewer's languages: " + names.keySet());
			String kebab = saved.has("paintings") ? saved.getAsJsonObject("paintings").get("minecraft:kebab").toString() : null;
			check("[\"minecraft:painting/kebab\",1,1]".equals(kebab), "block table names painting art: " + kebab);
			checkFrames(saved.getAsJsonObject("frames"));
			check(Files.exists(table.resolve("tex/minecraft/block/glow_item_frame.png")), "block table has the frames' textures");
			JsonArray diamondLook = saved.getAsJsonObject("looks").getAsJsonArray("minecraft:diamond");
			check(diamondLook != null && diamondLook.size() > 2 && saved.getAsJsonObject("looks").has("minecraft:light_blue_stained_glass"), "block table has items as frames draw them: " + diamondLook);
			// Entity kinds need a world, so they're added once one is open.
			JsonObject kinds = null;
			for (int i = 0; i < 30 && kinds == null; i++, ctx.waitTicks(20)) {
				try (var in = new java.util.zip.GZIPInputStream(Files.newInputStream(table.resolve("entities.json.gz")))) {
					kinds = JsonParser.parseString(new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)).getAsJsonObject().getAsJsonObject("entities");
				} catch (IOException e) {
					kinds = null;
				}
			}
			check(kinds != null && kinds.keySet().containsAll(List.of("minecraft:armor_stand", "minecraft:armor_stand small arms noplate", "minecraft:painting minecraft:kebab",
				"minecraft:oak_boat", "minecraft:bamboo_chest_raft", "minecraft:chest_minecart", "minecraft:end_crystal", "minecraft:end_crystal nobase")),
				"block table has entity kinds as the game draws them: " + (kinds == null ? null : kinds.keySet()));
			check(kinds.getAsJsonArray("minecraft:end_crystal").size() > kinds.getAsJsonArray("minecraft:end_crystal nobase").size(), "the crystal's base is its own kind");
			for (var k : kinds.entrySet())
				for (JsonElement q : k.getValue().getAsJsonArray()) {
					var id = net.minecraft.resources.Identifier.parse(q.getAsJsonArray().get(0).getAsString());
					check(Files.exists(table.resolve("tex").resolve(id.getNamespace()).resolve(id.getPath() + ".png")), "block table has the texture of " + k.getKey() + ": " + id);
				}
			//?}
			// The production test checks for this, so a run that never reaches the end can't pass.
			Files.writeString(out.resolve("passed"), "");
		} catch (IOException e) {
			throw new RuntimeException(e);
		} finally {
			watchdog.interrupt();
		}
	}

	/** A test that hangs would sit silent until the build's timeout; this logs where every thread is and fails first. */
	private static Thread watchdog() {
		Thread t = new Thread(() -> {
			try {
				Thread.sleep(java.time.Duration.ofMinutes(10));
			} catch (InterruptedException e) {
				return;
			}
			StringBuilder dump = new StringBuilder("The end-to-end test is still running after 10 minutes. Threads:\n");
			Thread.getAllStackTraces().forEach((thread, stack) -> {
				dump.append(thread).append('\n');
				for (StackTraceElement frame : stack) dump.append("\tat ").append(frame).append('\n');
			});
			dev.ga16.litweb.LitWeb.LOG.error(dump.toString());
			Runtime.getRuntime().halt(1);
		}, "litweb test watchdog");
		t.setDaemon(true);
		t.start();
		return t;
	}

	private static void waitForChunks(TestSingleplayerContext sp) {
		//? if >=26.2 {
		sp.getConnection().waitForChunksRender();
		//?} elif >=26.1 {
		/*sp.getClientLevel().waitForChunksRender();
		*///?} else {
		/*sp.getClientWorld().waitForChunksRender();
		*///?}
	}

	/**
	 * A farm in two dimensions: a lit Nether portal in the Overworld and its partner in the Nether, each shared from its own
	 * dimension and connected. The server says where each portal leads, and each part is judged for its dimension's mob.
	 */
	private void crossDimension(ClientGameTestContext ctx, TestSingleplayerContext sp) throws IOException {
		TestServerContext s = sp.getServer();
		// Overworld: portal blocks at 61..62, -59..-57, 20. Their Nether exit is 7, y, 2.
		s.runCommand("fill 60 -60 20 63 -56 20 obsidian");
		s.runCommand("fill 61 -59 20 62 -57 20 air");
		s.runCommand("setblock 61 -59 20 fire");
		// Nether: a sealed room at 4..13, 68..77, -1..5 with portal blocks at 8..9, 71..73, 2. Their Overworld exit is 68 or 76, y, 20.
		s.runCommand("execute in minecraft:the_nether run forceload add 0 0");
		s.runCommand("execute in minecraft:the_nether run fill 4 68 -1 13 77 5 obsidian hollow");
		s.runCommand("execute in minecraft:the_nether run fill 7 70 2 10 74 2 obsidian");
		s.runCommand("execute in minecraft:the_nether run fill 8 71 2 9 73 2 air");
		s.runCommand("execute in minecraft:the_nether run setblock 8 71 2 fire");
		ctx.waitTicks(5);
		check(s.computeOnServer(server -> server.overworld().getBlockState(new BlockPos(62, -57, 20)).is(Blocks.NETHER_PORTAL)
			&& server.getLevel(Level.NETHER).getBlockState(new BlockPos(9, 73, 2)).is(Blocks.NETHER_PORTAL)), "both portals lit");

		tooBigPlacement(ctx, s);
		String overworld = sharePart(ctx, s, "Portal room", new BlockPos(60, -60, 20), new BlockPos(63, -56, 20), Level.OVERWORLD);
		s.runCommand("execute in minecraft:the_nether run tp @a 8.5 69 4.5");
		// Sharing reads Litematica and the server, not rendered chunks, so the client only needs to arrive.
		ctx.waitFor(mc -> mc.level != null && mc.player != null && mc.level.dimension() == Level.NETHER, 600);
		ctx.waitTicks(20);
		String nether = sharePart(ctx, s, "Nether hub", new BlockPos(7, 70, 2), new BlockPos(10, 74, 2), Level.NETHER);

		call(ctx, "POST", "/api/link?id=" + overworld + "&other=" + nether);
		JsonObject st = json(call(ctx, "GET", "/api/state"));
		for (int i = 0; i < 40 && links(st, overworld).isEmpty(); i++) {
			if (i != 0) ctx.waitTicks(5);
			st = json(call(ctx, "GET", "/api/state"));
		}
		check(links(st, overworld).equals(List.of(nether)) && links(st, nether).equals(List.of(overworld)), "both parts list each other: " + st.get("shared"));
		save("state-parts.json", st.toString());
		// Update copy keeps the connection.
		String placement = null;
		for (JsonElement e : st.getAsJsonArray("placements")) if (e.getAsJsonObject().get("name").getAsString().equals("Nether hub")) placement = e.getAsJsonObject().get("id").getAsString();
		call(ctx, "POST", "/api/share?id=" + placement + "&margin=0");
		check(links(json(call(ctx, "GET", "/api/state")), nether).equals(List.of(overworld)), "Update copy keeps the connected part");

		// Each portal leads to the other, by the game's rules: nearest portal block, then the lowest.
		JsonArray portals = json(save("portals.json", call(ctx, "GET", "/api/portals?id=" + overworld))).getAsJsonArray("portals");
		long portalsAt = System.currentTimeMillis();
		check(portals.size() == 2, "one portal in each part: " + portals);
		JsonObject there = portals.get(0).getAsJsonObject(), back = portals.get(1).getAsJsonObject();
		check(there.get("part").getAsString().equals(overworld) && there.get("lands").getAsString().equals("portal") && there.get("in").getAsString().equals(nether)
			&& there.get("at").toString().equals("[8,71,2]") && there.get("built").getAsBoolean() && there.get("others").getAsInt() == 0
			&& there.get("blocks").getAsInt() == 6 && there.get("to").getAsString().equals("minecraft:the_nether"), "Overworld portal leads to the Nether part: " + there);
		check(back.get("part").getAsString().equals(nether) && back.get("lands").getAsString().equals("portal") && back.get("in").getAsString().equals(overworld)
			&& back.get("at").toString().equals("[62,-57,20]") && back.get("others").getAsInt() == 0, "Nether portal leads back to the Overworld part: " + back);
		Files.writeString(out.resolve("parts.json"), "{\"overworld\":\"" + overworld + "\",\"nether\":\"" + nether + "\"}");

		// Spawning is judged for each part's own dimension: a zombie up here, a zombified piglin there, whatever the light.
		JsonObject nv = json(save("view-nether.json", call(ctx, "GET", "/api/view?type=shared&id=" + nether)));
		collectTextures(nv);
		saveTextures(ctx);
		JsonObject rule = nv.getAsJsonObject("spawnRule");
		check(rule.get("id").getAsString().equals("minecraft:zombified_piglin") && rule.get("light").getAsInt() == 15 && rule.get("cells").getAsInt() == 2, "Nether spawn rule " + rule);
		rule = json(call(ctx, "GET", "/api/view?type=shared&id=" + overworld)).getAsJsonObject("spawnRule");
		check(rule.get("id").getAsString().equals("minecraft:zombie") && rule.get("light").getAsInt() == 0, "Overworld spawn rule " + rule);

		// Sharing over your own share folds it in: one entry, its connection moved over, nothing listed twice.
		String wider = sharePart(ctx, s, "Nether hub, wider", new BlockPos(7, 70, 2), new BlockPos(10, 74, 3), Level.NETHER);
		st = json(save("state-merged.json", call(ctx, "GET", "/api/state")));
		check(shared(st, nether) == null && links(st, wider).equals(List.of(overworld)) && links(st, overworld).equals(List.of(wider)),
			"the covered share folded into the new one, connection kept: " + st.get("shared"));
		check(shared(st, wider).get("size").toString().equals("[4,5,2]") && shared(st, wider).get("placement").getAsBoolean(), "covering share keeps its placement: " + shared(st, wider));
		// One that only touches its edge merges too, over the joint box; its placement covers only part, so it isn't offered.
		String east = sharePart(ctx, s, "Nether hub, east", new BlockPos(10, 70, 2), new BlockPos(12, 74, 2), Level.NETHER);
		st = json(call(ctx, "GET", "/api/state"));
		JsonObject joint = shared(st, east);
		check(shared(st, wider) == null && joint.get("origin").toString().equals("[7,70,2]") && joint.get("size").toString().equals("[6,5,2]")
			&& !joint.get("placement").getAsBoolean() && links(st, overworld).equals(List.of(east)), "partly overlapping share merged: " + joint);
		nether = east;

		// Unsharing one part takes it out of the other's list. With the Nether portal gone too, the game would build a new one.
		call(ctx, "POST", "/api/unshare?id=" + nether);
		for (int i = 0; i < 40 && !links(st, overworld).isEmpty(); i++) {
			if (i != 0) ctx.waitTicks(5);
			st = json(call(ctx, "GET", "/api/state"));
		}
		check(links(st, overworld).isEmpty(), "an unshared part leaves the other's list");
		s.runCommand("execute in minecraft:the_nether run fill 8 71 2 9 73 2 air");
		ctx.waitTicks(5); // let the portal removal settle
		// The other requests since the first portal check count toward the server's two-second cooldown.
		ctx.waitFor(unused -> System.currentTimeMillis() - portalsAt >= 2000, 40);
		JsonObject alone = json(call(ctx, "GET", "/api/portals?id=" + overworld)).getAsJsonArray("portals").get(0).getAsJsonObject();
		check(alone.get("lands").getAsString().equals("new") && alone.get("at").toString().equals("[7,-59,2]"), "no portal in range: the game builds one " + alone);
		call(ctx, "POST", "/api/unshare?id=" + overworld);
		// The test ends in the Nether: the world closes next, and a trip back can outlast the wait on a slow runner.
	}

	/**
	 * A three-slice hopper sorter for the demo's other-player share, recorded, then partly taken down to show progress.
	 * The torch under each output hopper locks it until a 19th item lifts the comparator's 1 past the second dust.
	 */
	private void itemSorter(ClientGameTestContext ctx, TestServerContext s) throws IOException {
		s.runCommand("fill 1 -60 27 6 -60 28 stone");
		String[] items = {"iron_ingot", "gold_ingot", "redstone"};
		for (int i = 0; i < 3; i++) {
			int x = 2 + 2 * i;
			String item = "id:\"minecraft:" + items[i] + "\"";
			for (String c : new String[] {"setblock %d -60 24 stone", "setblock %d -60 26 stone", "setblock %d -60 25 repeater[facing=north]",
				"setblock %d -60 27 redstone_wall_torch[facing=south]", "setblock %d -59 28 chest[facing=south]{Items:[{Slot:0b," + item + ",count:64}]}",
				"setblock %d -59 27 hopper[facing=south]", "setblock %d -59 26 stone", "setblock %d -59 25 stone", "setblock %d -59 24 redstone_wire",
				"setblock %d -58 27 hopper[facing=north]{Items:[{Slot:0b," + item + ",count:18},{Slot:1b,id:\"minecraft:stick\",count:1},"
					+ "{Slot:2b,id:\"minecraft:stick\",count:1},{Slot:3b,id:\"minecraft:stick\",count:1},{Slot:4b,id:\"minecraft:stick\",count:1}]}",
				"setblock %d -58 26 comparator[facing=south]", "setblock %d -58 25 redstone_wire",
				"summon item_frame %d -59 29 {Facing:3b,Item:{" + item + ",count:1}}"})
				s.runCommand(c.formatted(x));
		}
		s.runCommand("fill 2 -57 27 6 -57 27 hopper[facing=west]");
		s.runCommand("setblock 1 -57 27 chest[facing=east]");
		s.runCommand("setblock 6 -56 27 chest[facing=south]");
		ctx.waitTicks(20);
		String id = sharePart(ctx, s, "Item Sorter", new BlockPos(1, -61, 24), new BlockPos(6, -56, 29), Level.OVERWORLD);
		JsonObject view = json(save("view-sorter.json", call(ctx, "GET", "/api/view?type=shared&id=" + id)));
		collectTextures(view);
		saveTextures(ctx);
		check(view.getAsJsonArray("size").toString().equals("[6,6,6]") && view.getAsJsonArray("entities").size() == 3, "sorter view: " + view.get("size") + " " + view.get("entities"));
		check(String.valueOf(view.getAsJsonObject("contents").get("2,-58,27")).contains("minecraft:iron_ingot"), "filter hopper kept its items: " + view.get("contents"));
		// Only blocks whose removal changes no neighbor's state, so the status has missing blocks and nothing wrong.
		for (String c : new String[] {"fill 1 -57 27 6 -56 27 air", "fill 1 -60 28 6 -60 28 air", "setblock 1 -60 27 air", "setblock 3 -60 27 air", "setblock 5 -60 27 air"})
			s.runCommand(c);
		String st = "";
		JsonArray c = null;
		for (int i = 0; i < 20 && (c == null || c.get(2).getAsInt() != 16); i++) { // the server answers status at most every 750 ms
			if (i != 0) ctx.waitTicks(20);
			c = json(st = call(ctx, "GET", "/api/status?type=shared&id=" + id)).getAsJsonArray("counts");
		}
		check(c.get(1).getAsInt() > 0 && c.toString().endsWith(",16,0,0,0,0,0,0]"), "sorter partly built: " + c);
		save("status-sorter.json", st);
		// It sorts: a 19th iron ingot leaves the filter hopper for the output hopper or chest below it.
		s.runOnServer(server -> {
			if (server.overworld().getBlockEntity(new BlockPos(2, -58, 27)) instanceof net.minecraft.world.Container h) {
				h.setItem(0, new ItemStack(Items.IRON_INGOT, 19));
				h.setChanged(); // the comparator reads it on this update, which /item replace doesn't send
			}
		});
		ctx.waitTicks(40);
		int[] iron = s.computeOnServer(server -> java.util.stream.IntStream.of(-58, -59).map(y -> server.overworld().getBlockEntity(new BlockPos(2, y, 27)) instanceof net.minecraft.world.Container h ? h.getItem(0).getCount() : -1).toArray());
		int below = s.computeOnServer(server -> server.overworld().getBlockEntity(new BlockPos(2, -59, 28)) instanceof net.minecraft.world.Container h ? h.countItem(Items.IRON_INGOT) : -1);
		check(iron[0] == 18 && (iron[1] == 1 || below == 65), "the sorter moved the extra ingot: filter " + iron[0] + ", output hopper " + iron[1] + ", chest " + below);
		// The wider placement has air over the old output chests. Only the merged volume and saved requirements still know them.
		s.runCommand("fill 1 -59 28 6 -59 28 air");
		s.runCommand("setblock 7 -59 28 chest");
		String wider = sharePart(ctx, s, "Wider sorter", new BlockPos(1, -61, 24), new BlockPos(7, -56, 29), Level.OVERWORLD);
		JsonObject state = json(call(ctx, "GET", "/api/state")), merged = shared(state, wider);
		check(shared(state, id) == null && merged.get("placement").getAsBoolean(), "the wider placement covers the old sorter");
		check(!json(call(ctx, "GET", "/api/view?type=shared&id=" + wider)).getAsJsonObject("contents").has("2,-59,28"), "the new placement omits the old chest");
		String edit = "{\"id\":\"" + wider + "\",\"updated\":" + merged.get("updated") + ",\"swaps\":[[\"minecraft:chest\",\"minecraft:stone\"]]}";
		check(send(ctx, "POST", "/api/swaps", edit).body().contains("would lose items")
			&& merged.equals(shared(json(call(ctx, "GET", "/api/state")), wider)), "a swap cannot discard the old sorter's filled chests");
		call(ctx, "POST", "/api/unshare?id=" + wider);
		s.runCommand("setblock 7 -59 28 air");
	}

	/** Shares the blocks between two corners as a placement, from the dimension the player is in now. */
	private static String sharePart(ClientGameTestContext ctx, TestServerContext s, String name, BlockPos a, BlockPos b, ResourceKey<Level> dim) {
		AreaSelection area = ctx.computeOnClient(unused -> {
			AreaSelection sel = DataManager.getSelectionManager().getCurrentSelection();
			check(sel != null, "a Litematica selection in " + dim);
			Box box = sel.getAllSubRegionBoxes().get(0);
			sel.setSubRegionCornerPos(box, PositionUtils.Corner.CORNER_1, a);
			sel.setSubRegionCornerPos(box, PositionUtils.Corner.CORNER_2, b);
			return sel;
		});
		LitematicaSchematic schem = s.computeOnServer(server -> LitematicaSchematic.createFromWorld(server.getLevel(dim), area,
			new LitematicaSchematic.SchematicSaveInfo(false, false), "test", msg -> {}));
		ctx.runOnClient(unused -> DataManager.getSchematicPlacementManager().addSchematicPlacement(SchematicPlacement.createFor(schem, a, name, true, true), false));
		String id = null;
		for (int i = 0; i < 40 && id == null; i++) {
			if (i != 0) ctx.waitTicks(5);
			for (JsonElement e : json(call(ctx, "GET", "/api/state")).getAsJsonArray("placements"))
				if (e.getAsJsonObject().get("name").getAsString().equals(name)) id = e.getAsJsonObject().get("id").getAsString();
		}
		check(id != null, name + " placement listed");
		String shared = json(call(ctx, "POST", "/api/share?id=" + id + "&margin=0")).get("id").getAsString();
		String st = "";
		for (int i = 0; i < 40 && !st.contains("\"sharedId\":\"" + shared); i++) {
			if (i != 0) ctx.waitTicks(5);
			st = call(ctx, "GET", "/api/state");
		}
		check(st.contains("\"sharedId\":\"" + shared), name + " shared");
		return shared;
	}

	/** A placement past the in-game cap (two blocks at the corners of 1,024×161×1,024) answers with what to do instead. */
	private static void tooBigPlacement(ClientGameTestContext ctx, TestServerContext s) {
		AreaSelection area = new AreaSelection();
		area.addSubRegionBox(new Box(new BlockPos(0, -60, 0), new BlockPos(0, -60, 0), "a"), false);
		area.addSubRegionBox(new Box(new BlockPos(1023, 100, 1023), new BlockPos(1023, 100, 1023), "b"), false);
		LitematicaSchematic schem = s.computeOnServer(server -> LitematicaSchematic.createFromWorld(server.overworld(), area,
			new LitematicaSchematic.SchematicSaveInfo(false, false), "test", msg -> {}));
		SchematicPlacement p = SchematicPlacement.createFor(schem, new BlockPos(0, -60, 0), "Too big", true, true);
		ctx.runOnClient(unused -> DataManager.getSchematicPlacementManager().addSchematicPlacement(p, false));
		String id = null;
		for (int i = 0; i < 40 && id == null; i++) {
			if (i != 0) ctx.waitTicks(5);
			for (JsonElement e : json(call(ctx, "GET", "/api/state")).getAsJsonArray("placements"))
				if (e.getAsJsonObject().get("name").getAsString().equals("Too big")) id = e.getAsJsonObject().get("id").getAsString();
		}
		check(id != null, "the too big placement is listed");
		HttpResponse<String> r = send(ctx, "GET", "/api/view?type=placement&id=" + id, null);
		check(r.statusCode() == 500 && r.body().contains("Open bigger ones from their file in the Litescape app."),
			"a placement over 16,777,216 blocks says where it opens: " + r.statusCode() + " " + r.body());
		ctx.runOnClient(unused -> DataManager.getSchematicPlacementManager().removeSchematicPlacement(p));
	}

	private static @org.jspecify.annotations.Nullable JsonObject shared(JsonObject state, String id) {
		for (JsonElement e : state.getAsJsonArray("shared")) if (e.getAsJsonObject().get("id").getAsString().equals(id)) return e.getAsJsonObject();
		return null;
	}

	private static List<String> links(JsonObject state, String id) {
		List<String> out = new ArrayList<>();
		for (JsonElement e : state.getAsJsonArray("shared"))
			if (e.getAsJsonObject().get("id").getAsString().equals(id) && e.getAsJsonObject().has("links"))
				for (JsonElement l : e.getAsJsonObject().getAsJsonArray("links")) out.add(l.getAsString());
		return out;
	}

	//? if >=26.3 {
	// Only the client thread reads and writes this, including the mixin that paces the client ticks.
	public record FarmPacing(int fps, boolean vsync) {
		private static boolean active;

		public static boolean active() {
			return active;
		}
	}

	/**
	 * The desktop app's farm test (Farm.java): a lever-and-piston pumpkin farm, a furnace fed from chests kept full, then a dark
	 * stone box where mobs spawn around a stand-in.
	 */
	private void farmTest(ClientGameTestContext ctx, TestSingleplayerContext sp) throws IOException {
		// x, y, z inside a 3×3×3 box at 60 -60 0; everything else is air
		String farm = farmJob("pumpkin", new int[] {60, -60, 0}, new int[] {3, 3, 3}, Map.of(
			"1,0,1", "minecraft:hopper[facing=east]", "2,0,1", "minecraft:chest", "1,1,1", "minecraft:pumpkin",
			"1,2,1", "minecraft:piston[facing=down]", "0,1,1", "minecraft:stone", "0,2,1", "minecraft:lever[face=floor,facing=north]",
			"1,1,0", "minecraft:glass", "1,1,2", "minecraft:glass", "2,1,1", "minecraft:glass"), null, "[[60,-58,1]]", 200);
		JsonObject f = runFarm(ctx, sp, farm);
		check(f.get("state").getAsString().equals("done") && f.getAsJsonArray("items").toString().equals("[[\"minecraft:pumpkin\",\"Pumpkin\",1]]"),
			"the pumpkin reached the chest: " + f);
		check(f.get("ticks").getAsLong() == 200 && f.has("msBase") && f.has("msTick"), "the test reports its ticks and their cost: " + f);

		// A furnace fed through hoppers from two chests the test keeps full; the raw iron and coal on their way aren't output.
		JsonObject smelter = JsonParser.parseString(farmJob("furnace", new int[] {70, -60, 0}, new int[] {3, 3, 3}, Map.of(
			"1,0,1", "minecraft:furnace[facing=north]", "1,1,1", "minecraft:hopper[facing=down]", "1,2,1", "minecraft:chest",
			"2,0,1", "minecraft:hopper[facing=west]", "2,1,1", "minecraft:chest"), null, "[]", 260)).getAsJsonObject();
		smelter.add("feed", JsonParser.parseString("[[71,-58,1,\"minecraft:raw_iron\"],[72,-59,1,\"minecraft:coal\"]]"));
		f = runFarm(ctx, sp, smelter.toString());
		check(f.get("state").getAsString().equals("done") && f.get("ticks").getAsLong() == 260
			&& f.getAsJsonArray("items").toString().equals("[[\"minecraft:iron_ingot\",\"Iron Ingot\",1]]")
			&& f.get("smelting").toString().equals("{\"furnaces\":1,\"smelted\":1,\"top\":360}"), "the furnace smelted one raw iron in 10 seconds: " + f);

		// A hollow 7×5×7 stone box is dark inside, so with a stand-in where the player stands, 36 blocks away, zombies spawn in it.
		BlockPos me = sp.getServer().computeOnServer(server -> server.getPlayerList().getPlayers().getFirst().blockPosition());
		Map<String, String> box = new java.util.HashMap<>();
		for (int x = 0; x < 7; x++) for (int y = 0; y < 5; y++) for (int z = 0; z < 7; z++)
			if (x == 0 || x == 6 || y == 0 || y == 4 || z == 0 || z == 6) box.put(x + "," + y + "," + z, "minecraft:stone");
		sp.getServer().runCommand("gamerule spawn_mobs true"); // test worlds turn it off
		String afk = "[" + me.getX() + "," + me.getY() + "," + me.getZ() + "]";
		f = runFarm(ctx, sp, farmJob("box", new int[] {me.getX() + 36, me.getY(), me.getZ() - 3}, new int[] {7, 5, 7}, box, afk, "[]", 600));
		sp.getServer().runCommand("gamerule spawn_mobs false");
		check(f.get("state").getAsString().equals("done") && f.get("ticks").getAsLong() == 600
			&& f.get("mobs").getAsInt() > 0, "mobs spawn around the stand-in: " + f);
		String gone = sp.getServer().computeOnServer(server -> String.valueOf(server.overworld().getBlockState(new BlockPos(61, -59, 1)).getBlock()));
		check(gone.equals("Block{minecraft:air}"), "the last test's build is cleared before the next one: " + gone);
		sp.getServer().runOnServer(dev.ga16.litweb.FarmChecks::verify);
	}

	/** A job like the desktop app writes: blocks keyed "x,y,z" inside the box, a palette of block states. */
	private static String farmJob(String id, int[] origin, int[] size, Map<String, String> blocks, String afk, String flips, int ticks) {
		List<String> palette = new ArrayList<>(List.of("minecraft:air"));
		java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(size[0] * size[1] * size[2] * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN);
		for (int y = 0; y < size[1]; y++) for (int z = 0; z < size[2]; z++) for (int x = 0; x < size[0]; x++) {
			String s = blocks.getOrDefault(x + "," + y + "," + z, "minecraft:air");
			if (!palette.contains(s)) palette.add(s);
			b.putShort((short) palette.indexOf(s));
		}
		JsonArray pal = new JsonArray();
		for (String s : palette) {
			JsonObject e = new JsonObject();
			int i = s.indexOf('[');
			e.addProperty("Name", i < 0 ? s : s.substring(0, i));
			if (i >= 0) {
				JsonObject props = new JsonObject();
				for (String kv : s.substring(i + 1, s.length() - 1).split(",")) props.addProperty(kv.split("=")[0], kv.split("=")[1]);
				e.add("Properties", props);
			}
			pal.add(e);
		}
		JsonObject job = new JsonObject();
		job.addProperty("id", id);
		job.add("origin", JsonParser.parseString(java.util.Arrays.toString(origin)));
		job.add("size", JsonParser.parseString(java.util.Arrays.toString(size)));
		job.add("palette", pal);
		job.addProperty("dataVersion", net.minecraft.SharedConstants.getCurrentVersion().dataVersion().version());
		job.addProperty("blocks", java.util.Base64.getEncoder().encodeToString(b.array()));
		job.add("afk", afk == null ? null : JsonParser.parseString(afk));
		job.add("flips", JsonParser.parseString(flips));
		job.addProperty("ticks", ticks);
		job.addProperty("biome", "minecraft:plains");
		job.addProperty("dimension", "minecraft:overworld");
		return job.toString();
	}

	/** Runs a farm job the way the app does, through the job file and the console command, and waits for it to finish. */
	private static JsonObject runFarm(ClientGameTestContext ctx, TestSingleplayerContext sp, String job) throws IOException {
		Path file = Path.of("litweb-farm", "job.json");
		Files.createDirectories(file.getParent());
		Files.writeString(file, job);
		String id = JsonParser.parseString(job).getAsJsonObject().get("id").getAsString();
		sp.getServer().runCommand("litweb-farm run");
		JsonObject f = new JsonObject();
		for (int i = 0; i < 1200; i++, ctx.waitTicks(1)) {
			f = JsonParser.parseString(sp.getServer().computeOnServer(server -> dev.ga16.litweb.Farm.status())).getAsJsonObject();
			if (f.has("id") && f.get("id").getAsString().equals(id) && !f.get("state").getAsString().matches("clearing|baseline|pasting|loading|running")) break;
			if (f.has("error")) break;
		}
		return f;
	}
	//?}

	/** A BuildPrint build and selection show up like Litematica's: listed, viewable and compared with the world. */
	private static void buildPrint(ClientGameTestContext ctx, TestSingleplayerContext sp) {
		ctx.waitFor(unused -> BuildprintBlueprints.isAvailable(), 200);
		ctx.runOnClient(unused -> {
			String why = BuildprintBlueprints.problem("litweb-test");
			check(why == null, "BuildPrint refuses the test blueprint: " + why);
			check(BuildprintBlueprints.set("litweb-test", "Test tower", new int[] {50, -60, 1, 50, -59, 1, 51, -60, 1},
				new String[] {"minecraft:stone", "minecraft:oak_planks", "minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]"}) != null, "blueprint written");
		});
		sp.getServer().runCommand("setblock 50 -60 1 stone");
		sp.getServer().runCommand("setblock 51 -60 1 oak_stairs[facing=west]");
		ctx.waitTicks(10);
		JsonObject p = null;
		for (int i = 0; i < 40 && p == null; i++) {
			if (i != 0) ctx.waitTicks(5);
			for (JsonElement e : json(call(ctx, "GET", "/api/state")).getAsJsonArray("placements"))
				if (e.getAsJsonObject().get("name").getAsString().equals("Test tower")) p = e.getAsJsonObject();
		}
		check(p != null && p.get("id").getAsString().startsWith("buildprint:"), "BuildPrint build listed: " + p);
		String id = java.net.URLEncoder.encode(p.get("id").getAsString(), java.nio.charset.StandardCharsets.UTF_8);
		JsonObject view = json(call(ctx, "GET", "/api/view?type=placement&id=" + id));
		check(view.getAsJsonArray("size").toString().equals("[2,2,1]"), "BuildPrint build size " + view.get("size"));
		// One correct, one missing, one with the wrong state, once the client has the two blocks set above.
		JsonArray c = null;
		for (int i = 0; i < 40 && (c == null || !(c.get(1).getAsInt() == 1 && c.get(2).getAsInt() == 1 && c.get(4).getAsInt() == 1)); i++) {
			if (i != 0) ctx.waitTicks(5);
			c = json(call(ctx, "GET", "/api/status?type=placement&id=" + id)).getAsJsonArray("counts");
		}
		check(c.get(1).getAsInt() == 1 && c.get(2).getAsInt() == 1 && c.get(4).getAsInt() == 1, "BuildPrint status counts " + c);
		MaterialHudTest.verifyBuildPrint(ctx);

		// The same build loaded a second time in the same spot gets its own row.
		ctx.runOnClient(unused -> check(BuildprintBlueprints.set("litweb-test-2", "Test tower", new int[] {50, -60, 1, 50, -59, 1, 51, -60, 1},
			new String[] {"minecraft:stone", "minecraft:oak_planks", "minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]"}) != null, "second blueprint written"));
		Set<String> towers = new HashSet<>();
		for (int i = 0; i < 40 && towers.size() < 2; i++) {
			if (i != 0) ctx.waitTicks(5);
			towers.clear();
			for (JsonElement e : json(call(ctx, "GET", "/api/state")).getAsJsonArray("placements"))
				if (e.getAsJsonObject().get("name").getAsString().equals("Test tower")) towers.add(e.getAsJsonObject().get("id").getAsString());
		}
		check(towers.size() == 2 && towers.stream().allMatch(t -> t.contains("#")), "two same-named builds in one spot have distinct ids " + towers);

		// With Litematica's selection back at its untouched default, BuildPrint's is the one shown.
		ctx.runOnClient(unused -> {
			AreaSelection area = DataManager.getSelectionManager().getCurrentSelection();
			Box box = area.getAllSubRegionBoxes().get(0);
			area.setSubRegionCornerPos(box, PositionUtils.Corner.CORNER_1, BlockPos.ZERO);
			area.setSubRegionCornerPos(box, PositionUtils.Corner.CORNER_2, BlockPos.ZERO);
			BuildprintSelection.add(new int[] {1, -63, 1, 4, -60, 3});
		});
		JsonObject sel = json(call(ctx, "GET", "/api/state")).getAsJsonObject("selection");
		check(sel != null && sel.getAsJsonArray("boxes").toString().equals("[[1,-63,1,4,-60,3]]"), "BuildPrint selection " + sel);
		check(json(call(ctx, "GET", "/api/view?type=selection")).getAsJsonArray("size").toString().equals("[4,4,3]"), "BuildPrint selection view");
	}

	/**
	 * A player the server doesn't let read regions learns that a container in a share holds something else, never what (#264).
	 * An old client asking without contents gets no verdict, and a position outside the build isn't read.
	 */
	private static void containersPrivacy(TestServerContext server) {
		String seen = server.computeOnServer(s -> {
			var level = s.overworld();
			BlockPos at = new BlockPos(48, -60, 13);
			Volume one = new Volume(48, -60, 13, 1, 1, 1);
			one.set(at, level.getBlockState(at));
			var want = new dev.ga16.litweb.Contents.Want(at, java.util.Map.of(0, new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.COBBLESTONE, 64),
				5, new net.minecraft.world.item.ItemStack(net.minecraft.world.item.Items.IRON_INGOT, 10)), Set.of());
			var elsewhere = new dev.ga16.litweb.Contents.Want(new BlockPos(46, -60, 13), java.util.Map.of(), Set.of(0));
			StringBuilder out = new StringBuilder();
			for (int version : new int[] {3, 2, 1}) {
				byte[] reply = dev.ga16.litweb.LitWeb.status(one, level, java.util.Map.of(), version, null, List.of(want, elsewhere), false);
				try (var in = new java.util.zip.InflaterInputStream(new java.io.ByteArrayInputStream(reply))) {
					byte[] all = in.readAllBytes();
					out.append(all[28]).append(new String(all, 29, all.length - 29, java.nio.charset.StandardCharsets.UTF_8)).append(' ');
				} catch (IOException e) {
					throw new java.io.UncheckedIOException(e);
				}
			}
			// A loot chest the check reaches keeps its loot unrolled.
			BlockPos lootAt = new BlockPos(30, -60, 40);
			level.setBlockAndUpdate(lootAt, net.minecraft.world.level.block.Blocks.CHEST.defaultBlockState());
			var chest = (net.minecraft.world.level.block.entity.ChestBlockEntity) level.getBlockEntity(lootAt);
			chest.setLootTable(net.minecraft.world.level.storage.loot.BuiltInLootTables.SIMPLE_DUNGEON, 1L);
			out.append(dev.ga16.litweb.Contents.held(chest) == null && chest.getLootTable() != null);
			level.setBlockAndUpdate(lootAt, net.minecraft.world.level.block.Blocks.AIR.defaultBlockState());
			return out.toString();
		});
		check(seen.equals("8{\"c\":{\"0\":0}} 8{\"c\":{\"0\":0}} 1 true"), "a player without region-read sees only that contents differ, and loot stays unrolled: " + seen);
	}

	/** The diff's rules for substitutes, then accepting birch planks for oak planks in the placement through the page's API. */
	private static void substitutes(ClientGameTestContext ctx, String placement) {
		String[] want = {"stone", "stone_stairs[facing=north]", "stone_stairs[facing=north]", "glass"};
		String[] have = {"cobblestone", "cobblestone_stairs[facing=north,waterlogged=false]", "cobblestone_stairs[facing=south]", "white_stained_glass"};
		Volume v = new Volume(0, 0, 0, want.length, 1, 1);
		for (int i = 0; i < want.length; i++) v.blocks[i] = v.idOf(Volume.parse("minecraft:" + want[i]));
		int[] counts = new int[Volume.STATUSES];
		var shortfalls = new java.io.ByteArrayOutputStream();
		byte[] st = v.diff(pos -> Volume.parse("minecraft:" + have[pos.getX()]), counts, Volume.blocks(java.util.Map.of(
			"minecraft:stone", java.util.List.of("minecraft:cobblestone"), "minecraft:stone_stairs", java.util.List.of("minecraft:cobblestone_stairs"))), List.of(), shortfalls);
		check(java.util.Arrays.equals(shortfalls.toByteArray(), new byte[] {-1}), "a disagreeing substitute supplies no requested item");
		check(java.util.Arrays.equals(st, new byte[] {Volume.SUBSTITUTED, Volume.SUBSTITUTED, Volume.WRONG_STATE, Volume.WRONG_BLOCK})
			&& counts[Volume.SUBSTITUTED] == 2, "diff with substitutes: " + java.util.Arrays.toString(st));
		// What a builder sets stays checked; what the game or the running machine sets doesn't (#261).
		String[][] rule = {
			{"wheat[age=7]", "wheat[age=0]", "1"}, {"cactus[age=0]", "cactus[age=9]", "1"}, {"oak_leaves[distance=7,persistent=false]", "oak_leaves[distance=1,persistent=true]", "1"},
			{"redstone_lamp[lit=true]", "redstone_lamp[lit=false]", "1"}, {"furnace[lit=true]", "furnace[lit=false]", "1"}, {"note_block[note=5,powered=true]", "note_block[note=5]", "1"},
			{"repeater[delay=2,powered=true]", "repeater[delay=2]", "1"}, {"repeater[delay=2]", "repeater[delay=3,powered=true]", "6"}, {"comparator[mode=subtract]", "comparator", "6"},
			{"water[level=3]", "water[level=5]", "1"}, {"water[level=3]", "water[level=0]", "4"}, {"composter[level=3]", "composter[level=8]", "1"},
			{"water_cauldron[level=3]", "water_cauldron[level=1]", "4"}, {"lever[powered=true]", "lever", "4"}, {"campfire[lit=true]", "campfire[lit=false]", "4"},
			{"oak_trapdoor[open=true]", "oak_trapdoor", "4"}, {"barrel[open=true]", "barrel", "1"}, {"candle[candles=2]", "candle", "4", "1"}, {"wheat[age=7]", "carrots[age=7]", "3"},
			{"note_block[instrument=bass]", "note_block[instrument=harp]", "4"},
			{"stone_slab[type=double]", "stone_slab[type=top]", "4", "1"}, {"stone_slab[type=top]", "stone_slab[type=bottom]", "4"},
			{"candle[candles=4]", "candle[candles=2]", "4", "2"}, {"snow[layers=8]", "snow[layers=3]", "4", "5"},
			{"glow_lichen[north=true,south=true]", "glow_lichen[up=true]", "4", "1"}, {"pink_petals[flower_amount=4]", "pink_petals", "4", "3"},
			{"vine[north=true,east=true,south=true,west=true,up=true]", "vine[west=true,up=true]", "4", "3"},
			{"vine[east=true,up=true]", "vine[north=true,south=true]", "4"},
			{"sea_pickle[pickles=3]", "sea_pickle", "4", "2"}, {"turtle_egg[eggs=2]", "turtle_egg[eggs=4]", "4"},
		};
		Volume r = new Volume(0, 0, 0, rule.length, 1, 1);
		for (int i = 0; i < rule.length; i++) r.blocks[i] = r.idOf(Volume.parse("minecraft:" + rule[i][0]));
		shortfalls.reset();
		byte[] judged = r.diff(pos -> Volume.parse("minecraft:" + rule[pos.getX()][1]), new int[Volume.STATUSES], Volume.blocks(null), List.of(), shortfalls);
		var missing = new java.io.ByteArrayInputStream(shortfalls.toByteArray());
		for (int i = 0; i < rule.length; i++) {
			check(Byte.toString(judged[i]).equals(rule[i][2]), rule[i][1] + " for " + rule[i][0] + " is " + judged[i]);
			if (judged[i] == Volume.WRONG_STATE) check(Integer.toString(missing.read()).equals(rule[i].length == 4 ? rule[i][3] : "0"),
				"wrong shopping shortfall for " + rule[i][1] + " in place of " + rule[i][0]);
		}
		check(missing.available() == 0, "only wrong states have shortfall bytes");
		for (String[] pair : new String[][] {{"repeater", "comparator"}, {"stone", "observer"}, {"dispenser", "dropper"}, {"stone", "stone"}, {"stone", "no_such_block"}}) {
			try {
				Volume.checkSubstitute("minecraft:" + pair[0], "minecraft:" + pair[1]);
				check(false, "refused " + pair[1] + " for " + pair[0]);
			} catch (IllegalArgumentException expected) {
				// a pair the build can't accept
			}
		}
		String refused = "";
		try {
			call(ctx, "POST", "/api/substitutes", "{\"type\":\"placement\",\"id\":\"" + placement + "\",\"substitutes\":{\"minecraft:repeater\":[\"minecraft:comparator\"]}}");
		} catch (AssertionError e) {
			refused = e.getMessage();
		}
		check(refused.contains("Redstone parts can't be substituted"), "the page can't accept redstone away: " + refused);
		call(ctx, "POST", "/api/substitutes", "{\"type\":\"placement\",\"id\":\"" + placement + "\",\"substitutes\":{\"minecraft:oak_planks\":[\"minecraft:birch_planks\"]}}");
		check(call(ctx, "GET", "/api/state").contains("\"substitutes\":{\"minecraft:oak_planks\":[\"minecraft:birch_planks\"]}"), "the placement lists its substitute");
	}

	/** [[oak planks, spruce planks]] as the viewer sends it in a status request's swaps. */
	private static final String SWAP = java.net.URLEncoder.encode("[[\"minecraft:oak_planks\",\"minecraft:spruce_planks\"]]", java.nio.charset.StandardCharsets.UTF_8);

	/**
	 * Swapping a material: the state each block becomes, the block lists the picker shows, and build progress against
	 * the swapped plan. Returns the placement's counts with oak planks swapped to spruce, for the share to match.
	 */
	private JsonArray swaps(ClientGameTestContext ctx, String placement, JsonArray plain) throws IOException {
		String stairs = swapped("cobblestone_stairs[facing=east,half=top,shape=inner_left,waterlogged=true]", "stone_brick_stairs");
		check(stairs.contains("stone_brick_stairs") && stairs.contains("facing=east") && stairs.contains("half=top") && stairs.contains("shape=inner_left") && stairs.contains("waterlogged=true"), "stairs keep their shape: " + stairs);
		String slab = swapped("cobblestone_stairs[facing=east,half=top,waterlogged=true]", "oak_slab");
		check(slab.contains("type=bottom") && slab.contains("waterlogged=true"), "a stair becoming a slab keeps waterlogged and takes the default type: " + slab);
		check(swapped("oak_log[axis=x]", "stripped_birch_log").contains("axis=x"), "logs keep their axis");
		check(swapped("oak_stairs[facing=east]", "stone").equals("Block{minecraft:stone}"), "a full block drops the stair's properties");

		JsonObject list = json(save("blocks.json", call(ctx, "GET", "/api/blocks")));
		Map<String, JsonArray> rows = new java.util.HashMap<>();
		for (JsonElement r : list.getAsJsonArray("blocks")) rows.put(r.getAsJsonArray().get(0).getAsString(), r.getAsJsonArray());
		check(String.valueOf(rows.get("minecraft:spruce_stairs")).endsWith("\"facing,half,shape,waterlogged\",\"\"]"), "a stair's row: " + rows.get("minecraft:spruce_stairs"));
		check(rows.get("minecraft:oak_sign").get(3).getAsString().equals("minecraft:sign") && rows.get("minecraft:barrel").get(3).getAsString().equals("minecraft:barrel"), "rows name the block entity type");
		check(!rows.containsKey("minecraft:air") && !rows.containsKey("minecraft:barrier") && !rows.containsKey("minecraft:light"), "blocks without a model can't be picked");
		for (String id : List.of("spruce_planks", "stone_brick_stairs", "spruce_sign", "barrel", "stone_bricks", "birch_stairs")) {
			JsonObject b = json(save("block-" + id + ".json", call(ctx, "GET", "/api/block?n=minecraft:" + id)));
			collectTextures(b);
			check(b.getAsJsonArray("states").size() == Volume.parse("minecraft:" + id).getBlock().getStateDefinition().getPossibleStates().size(), "every state of " + id);
		}
		check(json(call(ctx, "GET", "/api/block?n=minecraft:spruce_planks")).getAsJsonObject("recipes").getAsJsonObject("items").has("minecraft:spruce_log"), "a swapped-in block brings its recipes");
		check(json(call(ctx, "GET", "/api/block?n=minecraft:stone_brick_stairs")).get("def").getAsString().equals("facing=north,half=bottom,shape=straight,waterlogged=false"), "the default state");

		String base = "/api/status?type=placement&id=" + placement + "&counts=1&swaps=";
		JsonObject swapped = json(call(ctx, "GET", base + SWAP));
		JsonArray sc = swapped.getAsJsonArray("counts");
		check(swapped.get("swapped").getAsBoolean() && sc.get(1).getAsInt() < plain.get(1).getAsInt() && sc.get(3).getAsInt() > plain.get(3).getAsInt(), "built oak planks are wrong once spruce is the plan: " + sc + " vs " + plain);
		String back = java.net.URLEncoder.encode("[[\"minecraft:oak_planks\",\"minecraft:spruce_planks\"],[\"minecraft:spruce_planks\",\"minecraft:oak_planks\"]]", java.nio.charset.StandardCharsets.UTF_8);
		check(json(call(ctx, "GET", base + back)).getAsJsonArray("counts").equals(plain), "swapping there and back is the plan as it was");
		String refused = "";
		try {
			call(ctx, "GET", base + java.net.URLEncoder.encode("[[\"minecraft:oak_planks\",\"minecraft:no_such_block\"]]", java.nio.charset.StandardCharsets.UTF_8));
		} catch (AssertionError e) {
			refused = e.getMessage();
		}
		check(refused.contains("Unknown block in a swap"), "a swap to an unknown block is refused: " + refused);
		return sc;
	}

	/** The state block state `from` (an id without "minecraft:") becomes when its block is swapped for `to`. */
	private static String swapped(String from, String to) {
		net.minecraft.world.level.block.state.BlockState s = Volume.parse("minecraft:" + from);
		return Volume.swap(s, java.util.Collections.singletonList(new net.minecraft.world.level.block.Block[] {s.getBlock(), Volume.parse("minecraft:" + to).getBlock()})).toString();
	}

	private static void place(ServerPlayer player, Item item, BlockPos on, Direction face) {
		player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(item));
		BlockHitResult hit = new BlockHitResult(Vec3.atCenterOf(on).relative(face, 0.5), face, on, false);
		check(player.getMainHandItem().useOn(new UseOnContext(player, InteractionHand.MAIN_HAND, hit)).consumesAction(), "placed " + item);
	}

	private static void buildCottage(TestServerContext s) {
		String[] cmds = {
			"fill 6 -61 6 14 -61 14 oak_planks",
			"fill 6 -60 6 14 -57 14 oak_planks hollow",
			"fill 6 -60 6 6 -57 6 oak_log", "fill 14 -60 6 14 -57 6 oak_log",
			"fill 6 -60 14 6 -57 14 oak_log", "fill 14 -60 14 14 -57 14 oak_log",
			"fill 9 -59 6 11 -58 6 glass", "fill 9 -59 14 11 -58 14 light_blue_stained_glass",
			"fill 6 -59 9 6 -58 11 glass", "fill 14 -59 9 14 -58 11 glass",
			"setblock 10 -60 14 oak_door[facing=south,half=lower]", "setblock 10 -59 14 oak_door[facing=south,half=upper]",
			"setblock 7 -60 7 chest[facing=south]{Items:[{Slot:0b,id:\"minecraft:bread\",count:12}]}",
			"setblock 8 -60 13 hopper{Items:[{Slot:0b,id:\"minecraft:redstone\",count:18},{Slot:1b,id:\"minecraft:stick\",count:1}]}", "setblock 8 -60 7 crafting_table", "setblock 9 -60 7 furnace[facing=south,lit=true]",
			"setblock 10 -58 7 wall_torch[facing=south]", "setblock 12 -60 9 red_bed[part=head,facing=south]",
			"setblock 12 -60 8 red_bed[part=foot,facing=south]", "setblock 12 -60 12 lantern",
			"fill 2 -61 7 4 -61 11 water",
			"fill 17 -60 3 17 -56 3 oak_log", "fill 15 -56 1 19 -55 5 oak_leaves[persistent=true] replace air",
			"setblock 17 -54 3 oak_leaves[persistent=true]",
			"setblock 8 -60 16 poppy", "setblock 12 -60 16 dandelion", "setblock 9 -60 17 short_grass",
			"fill 10 -61 15 10 -61 18 dirt_path", "setblock 14 -60 17 oak_fence", "setblock 14 -59 17 lantern",
			// A little redstone in the front yard, so the viewer shows when the build is ready to switch on.
			"setblock 1 -60 17 lever[face=floor,facing=east]", "fill 2 -60 17 3 -60 17 redstone_wire",
			"setblock 4 -60 17 repeater[facing=west]", "setblock 5 -60 17 redstone_lamp",
			"setblock 1 -60 14 observer[facing=west]", "fill 2 -60 14 3 -60 14 redstone_wire",
			"setblock 4 -60 14 comparator[facing=west]", "setblock 5 -60 14 sticky_piston[facing=up]",
			// Lit and unlit redstone along the front edge: torches turned off by the redstone block they stand on or hang from,
			// a repeater lighting a lamp, a comparator feeding dust that fades block by block round a corner.
			"setblock 1 -60 19 redstone_torch", "setblock 2 -61 19 redstone_block", "setblock 2 -60 19 redstone_torch",
			"setblock 6 -60 19 stone", "setblock 6 -60 18 redstone_wall_torch[facing=north]",
			"setblock 8 -60 19 redstone_block", "setblock 8 -60 18 redstone_wall_torch[facing=north]",
			"setblock 10 -60 19 redstone_block", "setblock 11 -60 19 repeater[facing=west]", "setblock 12 -60 19 redstone_lamp",
			"setblock 13 -60 19 redstone_block", "setblock 14 -60 19 comparator[facing=west]",
			"fill 15 -60 19 17 -60 19 redstone_wire", "setblock 17 -60 18 redstone_wire",
			"setblock 18 -60 19 redstone_ore[lit=true]", "setblock 19 -60 19 target", "setblock 20 -60 19 lever[face=floor,facing=east,powered=true]",
			// A chest and a stone block for item frames to hang on.
			"setblock 15 -60 17 chest[facing=south]", "setblock 17 -59 17 stone",
			// A ripe farm strip, a lamp left lit and leaves far from a log: the copy has them in states the game sets (#261).
			"fill 16 -61 8 19 -61 8 farmland[moisture=7]", "fill 16 -60 8 17 -60 8 wheat[age=7]", "fill 18 -60 8 19 -60 8 carrots[age=7]",
			"setblock 16 -60 11 redstone_lamp[lit=true]", "setblock 19 -60 11 oak_leaves[persistent=true]",
			// Containers progress checks (#264): a chest the copy gets right, one it leaves short of iron, a hopper filter it gets one short.
			"setblock 16 -60 13 chest{Items:[{Slot:0b,id:\"minecraft:bread\",count:12},{Slot:1b,id:\"minecraft:coal\",count:5}]}",
			"setblock 18 -60 13 chest{Items:[{Slot:0b,id:\"minecraft:cobblestone\",count:64},{Slot:5b,id:\"minecraft:iron_ingot\",count:10}]}",
			"setblock 20 -60 13 hopper{Items:[{Slot:0b,id:\"minecraft:cobblestone\",count:41},{Slot:1b,id:\"minecraft:stick\",count:1},"
				+ "{Slot:2b,id:\"minecraft:stick\",count:1},{Slot:3b,id:\"minecraft:stick\",count:1},{Slot:4b,id:\"minecraft:stick\",count:1}]}",
			// A double chest of coal, which the copy fills the other way round: the pair's totals are what count.
			"setblock 16 -60 15 chest[facing=north,type=left]{Items:[{Slot:0b,id:\"minecraft:coal\",count:64}]}",
			"setblock 17 -60 15 chest[facing=north,type=right]{Items:[{Slot:0b,id:\"minecraft:coal\",count:32}]}",
		};
		for (String c : cmds) s.runCommand(c);
		// A dropper filter of a renamed stick; the copy's stick has no name.
		//? if >=1.21.5 {
		String named = "\"minecraft:custom_name\":\"AAA\"";
		//?} else
		//String named = "\"minecraft:custom_name\":'\"AAA\"'";
		s.runCommand("setblock 18 -60 15 dropper[facing=up]{Items:[{Slot:0b,id:\"minecraft:stick\",count:1,components:{" + named + "}}]}");
		// An enchanted book in the chest the copy gets right: enchantments compare by registry entry.
		//? if >=1.21.5 {
		String book = "\"minecraft:stored_enchantments\":{\"minecraft:sharpness\":1}";
		//?} else
		//String book = "\"minecraft:stored_enchantments\":{levels:{\"minecraft:sharpness\":1}}";
		s.runCommand("data modify block 16 -60 13 Items append value {Slot:2b,id:\"minecraft:enchanted_book\",count:1,components:{" + book + "}}");
		//? if >=1.21.5 {
		String text = "{front_text:{messages:[\"Litescape\",\"sign text\",\"\",\"\"]}}";
		String glow = "{front_text:{color:\"lime\",has_glowing_text:1b,messages:[\"\",\"Glowing\",\"\",\"\"]}}";
		// Every back line styled: Litematica keeps only lines of the first one's NBT type, and plain ones save as strings.
		String both = "{front_text:{messages:[\"Litescape\",\"sign text\",\"\",\"\"]},back_text:{messages:[{text:\"Back\",color:\"red\",bold:true},{text:\"\u00a7kAB\u00a7r ok\",italic:false},{text:\"\"},{text:\"\"}]}}";
		//?} else {
		/*String text = "{front_text:{messages:['\"Litescape\"','\"sign text\"','\"\"','\"\"']}}";
		String glow = "{front_text:{color:\"lime\",has_glowing_text:1b,messages:['\"\"','\"Glowing\"','\"\"','\"\"']}}";
		String both = "{front_text:{messages:['\"Litescape\"','\"sign text\"','\"\"','\"\"']},back_text:{messages:['{\"text\":\"Back\",\"color\":\"red\",\"bold\":true}','\"\u00a7kAB\u00a7r ok\"','\"\"','\"\"']}}";
		*///?}
		// A pot's sherds on its left and front: a list of back, left, right, front before 26.3, then a map of sides.
		//? if >=26.3 {
		String sherds = "{sherds:{left:\"minecraft:angler_pottery_sherd\",front:\"minecraft:heart_pottery_sherd\"}}";
		//?} else {
		/*String sherds = "{sherds:[\"minecraft:brick\",\"minecraft:angler_pottery_sherd\",\"minecraft:brick\",\"minecraft:heart_pottery_sherd\"]}";
		*///?}
		// Behind the cottage and facing away from it, a row of the blocks the game draws with block-entity renderers instead of block models.
		String[] special = {
			"setblock 1 -60 2 chest[facing=north]", "setblock 2 -60 2 chest[facing=north,type=left]", "setblock 3 -60 2 chest[facing=north,type=right]",
			"setblock 4 -60 2 trapped_chest[facing=north]", "setblock 5 -60 2 ender_chest[facing=north]",
			"setblock 6 -60 3 red_bed[part=foot,facing=north]", "setblock 6 -60 2 red_bed[part=head,facing=north]",
			"setblock 7 -60 2 oak_sign[rotation=8]" + both,
			"setblock 8 -60 3 stone", "setblock 8 -60 2 oak_wall_sign[facing=north]" + text,
			"setblock 9 -59 2 oak_planks", "setblock 9 -60 2 oak_hanging_sign[rotation=8]" + text,
			"setblock 10 -60 2 white_banner[rotation=8]{patterns:[{pattern:\"minecraft:cross\",color:\"red\"}]}",
			"setblock 11 -60 3 stone", "setblock 11 -60 2 red_wall_banner[facing=north]",
			"setblock 12 -60 2 light_blue_shulker_box[facing=up]", "setblock 13 -60 2 skeleton_skull[rotation=8]",
			"setblock 14 -60 2 player_head[rotation=8]", "setblock 15 -60 2 bell[attachment=floor,facing=north]",
			"setblock 16 -60 2 conduit[waterlogged=false]", "setblock 17 -60 2 decorated_pot[facing=north]" + sherds, "setblock 18 -60 2 birch_sign[rotation=6]" + glow,
			"setblock 19 -60 3 stone", "setblock 19 -60 2 creeper_wall_head[facing=north]",
		};
		for (String c : special) s.runCommand(c);
		// A feature area with its own file builds its blocks here, one line each in name order (CONTRIBUTING.md, Parallel PRs).
		PlacedItems.build(s);
		SharedSwaps.build(s);
		for (int i = 0; i < 5; i++) {
			int y = -56 + i;
			s.runCommand("fill 5 " + y + " " + (5 + i) + " 15 " + y + " " + (5 + i) + " spruce_stairs[facing=south]");
			s.runCommand("fill 5 " + y + " " + (15 - i) + " 15 " + y + " " + (15 - i) + " spruce_stairs[facing=north]");
			if (i < 4) {
				s.runCommand("fill 6 " + y + " " + (6 + i) + " 6 " + y + " " + (14 - i) + " oak_planks");
				s.runCommand("fill 14 " + y + " " + (6 + i) + " 14 " + y + " " + (14 - i) + " oak_planks");
			}
		}
		s.runCommand("fill 5 -51 10 15 -51 10 spruce_slab");
		// Entities the materials list counts; the armor stand's name and the head's owner must never reach the page.
		s.runCommand("summon item_frame 12 -59 7 {Facing:3b,Item:{id:\"minecraft:diamond\",count:1}}");
		s.runCommand("summon item_frame 13 -59 7 {Facing:3b,Item:{id:\"minecraft:player_head\",count:1,components:{\"minecraft:profile\":{name:\"Alice_Mines\"}}}}");
		// Item frames on a chest and on every side of a stone block: a glow frame, an empty one, a map, items turned.
		s.runCommand("summon item_frame 15 -60 18 {Facing:3b,Item:{id:\"minecraft:light_blue_stained_glass\",count:1}}");
		s.runCommand("summon item_frame 17 -59 16 {Facing:2b,Item:{id:\"minecraft:diamond\",count:1}}");
		s.runCommand("summon glow_item_frame 17 -59 18 {Facing:3b,ItemRotation:1b,Item:{id:\"minecraft:gold_ingot\",count:1}}");
		s.runCommand("summon item_frame 16 -59 17 {Facing:4b}");
		s.runCommand("summon item_frame 18 -59 17 {Facing:5b,Item:{id:\"minecraft:filled_map\",count:1,components:{\"minecraft:map_id\":0}}}");
		s.runCommand("summon item_frame 17 -58 17 {Facing:1b,ItemRotation:3b,Item:{id:\"minecraft:redstone\",count:1}}");
		//? if >=1.21.5 {
		String dyed = "\"minecraft:dyed_color\":16711680";
		//?} else
		//String dyed = "\"minecraft:dyed_color\":{rgb:16711680}";
		s.runCommand("summon item_frame 17 -60 17 {Facing:0b,ItemRotation:6b,Item:{id:\"minecraft:leather_chestplate\",count:1,components:{" + dyed
			+ ",\"minecraft:trim\":{material:\"minecraft:gold\",pattern:\"minecraft:sentry\"}}}}");
		s.runCommand("summon painting 13 -59 12 {facing:1b,variant:\"minecraft:kebab\"}");
		s.runCommand("summon chest_minecart 16 -60 10");
		// Entities the viewer draws from the game's renderers: armor stands posed, small, geared and bare, a painting of
		// each size on a wall behind the yard, two boats on the pond and an end crystal.
		String trim = "\"minecraft:trim\":{material:\"minecraft:gold\",pattern:\"minecraft:sentry\"}";
		String sword = "{id:\"minecraft:diamond_sword\",count:1}", shield = "{id:\"minecraft:shield\",count:1}", elytra = "{id:\"minecraft:elytra\",count:1}";
		String head = "{id:\"minecraft:player_head\",count:1,components:{\"minecraft:profile\":{name:\"Alice_Mines\"}}}";
		String chest = "{id:\"minecraft:diamond_chestplate\",count:1,components:{" + trim + "}}", legs = "{id:\"minecraft:leather_leggings\",count:1,components:{" + dyed + "}}";
		String pose = "ShowArms:1b,NoBasePlate:1b,Pose:{Head:[20f,0f,0f],RightArm:[-60f,20f,0f],LeftArm:[-30f,0f,-10f]}";
		//? if >=1.21.5 {
		s.runCommand("summon armor_stand 16.5 -60 6.5 {" + pose + ",equipment:{mainhand:" + sword + ",offhand:" + shield + ",chest:" + elytra + "}}");
		s.runCommand("summon armor_stand 18.5 -60 6.5 {Small:1b,equipment:{head:" + head + "}}");
		s.runCommand("summon armor_stand 16.5 -60 8.5 {Rotation:[90f,0f],equipment:{chest:" + chest + ",legs:" + legs + "}}");
		//?} else {
		/*s.runCommand("summon armor_stand 16.5 -60 6.5 {" + pose + ",HandItems:[" + sword + "," + shield + "],ArmorItems:[{},{}," + elytra + ",{}]}");
		s.runCommand("summon armor_stand 18.5 -60 6.5 {Small:1b,ArmorItems:[{},{},{}," + head + "]}");
		s.runCommand("summon armor_stand 16.5 -60 8.5 {Rotation:[90f,0f],ArmorItems:[{}," + legs + "," + chest + ",{}]}");
		*///?}
		s.runCommand("summon armor_stand 18.5 -60 8.5");
		s.runCommand("fill 1 -58 1 14 -55 1 stone");
		for (String art : new String[] {"2 -57 2 {facing:0b,variant:\"minecraft:pointer\"}", "6 -57 2 {facing:0b,variant:\"minecraft:skeleton\"}",
			"10 -58 2 {facing:0b,variant:\"minecraft:fighters\"}", "9 -56 2 {facing:0b,variant:\"minecraft:wanderer\"}",
			"13 -58 2 {facing:0b,variant:\"minecraft:bust\"}", "13 -56 2 {facing:0b,variant:\"minecraft:pool\"}"})
			s.runCommand("summon painting " + art);
		//? if >=1.21.2 {
		s.runCommand("summon oak_boat 3 -61 8");
		s.runCommand("summon spruce_chest_boat 3 -61 10");
		//?} else {
		/*s.runCommand("summon boat 3 -61 8 {Type:\"birch\"}");
		s.runCommand("summon chest_boat 3 -61 10 {Type:\"spruce\"}");
		*///?}
		s.runCommand("summon end_crystal 19 -60 12 {ShowBottom:1b}");
		//? if >=1.21.5 {
		s.runCommand("summon armor_stand 8.5 -60 10.5 {CustomName:\"Kestrel\",equipment:{head:{id:\"minecraft:iron_helmet\",count:1}}}");
		//?} else
		//s.runCommand("summon armor_stand 8.5 -60 10.5 {CustomName:'\"Kestrel\"',ArmorItems:[{},{},{},{id:\"minecraft:iron_helmet\",count:1}]}");
	}

	/** The cottage's entities as ids and item ids, with no mobs and nothing a player named. */
	private static void checkEntities(JsonObject view, boolean fromFile) {
		List<String> ids = new ArrayList<>();
		for (JsonElement e : view.getAsJsonArray("entities")) {
			JsonObject o = e.getAsJsonObject().deepCopy();
			for (String k : List.of("pos", "face", "yaw", "art", "rot", "held", "look")) o.remove(k);
			if (o.has("items")) { // an armor stand's slots come in another order before 1.21.5
				List<JsonElement> items = new ArrayList<>(o.getAsJsonArray("items").asList());
				items.sort(java.util.Comparator.comparing(JsonElement::toString));
				JsonArray sorted = new JsonArray();
				items.forEach(sorted::add);
				o.add("items", sorted);
			}
			ids.add(o.toString());
		}
		Collections.sort(ids);
		String boat = "oak_boat", chestBoat = "spruce_chest_boat"; // Lit names 1.21.1's boats like later versions
		//? if <1.21.2 {
		/*// Litematica for 1.21.1 reads every minecraft:chest_boat in a file as an oak boat (its fixEntityTypesFrom1_21_2 matches "_boat").
		boat = "birch_boat"; // The chest boat alone must supply oak_boat when the file is reloaded.
		if (fromFile) chestBoat = "oak_boat";
		*///?}
		List<String> want = new ArrayList<>(List.of("{\"id\":\"minecraft:armor_stand\",\"items\":[[\"minecraft:iron_helmet\",1]]}", "{\"id\":\"minecraft:chest_minecart\"}",
			"{\"id\":\"minecraft:item_frame\"}",
			"{\"id\":\"minecraft:glow_item_frame\",\"items\":[[\"minecraft:gold_ingot\",1]]}",
			"{\"id\":\"minecraft:armor_stand\",\"items\":[[\"minecraft:diamond_sword\",1],[\"minecraft:elytra\",1],[\"minecraft:shield\",1]]}",
			"{\"id\":\"minecraft:armor_stand\",\"items\":[[\"minecraft:player_head\",1]]}",
			"{\"id\":\"minecraft:armor_stand\",\"items\":[[\"minecraft:diamond_chestplate\",1],[\"minecraft:leather_leggings\",1]]}",
			"{\"id\":\"minecraft:armor_stand\"}", "{\"id\":\"minecraft:" + boat + "\"}", "{\"id\":\"minecraft:" + chestBoat + "\"}",
			"{\"id\":\"minecraft:end_crystal\"}"));
		for (int i = 0; i < 7; i++) want.add("{\"id\":\"minecraft:painting\"}");
		for (String item : List.of("diamond", "diamond", "light_blue_stained_glass", "filled_map", "redstone", "leather_chestplate", "player_head"))
			want.add("{\"id\":\"minecraft:item_frame\",\"items\":[[\"minecraft:" + item + "\",1]]}");
		Collections.sort(want);
		check(ids.equals(want), "entities in the view: " + ids);
		String all = view.get("entities").toString();
		check(all.contains("\"face\":1,\"rot\":3") && all.contains("\"face\":3,\"rot\":1") && all.contains("\"face\":0,\"rot\":6"), "item frames keep their items' rotation: " + all);
		checkFrames(view.getAsJsonObject("frames"));
		checkLooks(view);
		checkEntityLooks(view);
		check(view.getAsJsonObject("icons").get("minecraft:diamond").getAsString().equals("minecraft:item/diamond")
			&& view.getAsJsonObject("icons").has("minecraft:item_frame"), "entity item icons: " + view.get("icons"));
		check(!view.toString().contains("Kestrel") && !view.toString().contains("Alice_Mines"), "an entity's name and a head's owner stay out of the view");
		// The copy is 30 blocks east: the frame hangs on the north wall facing south, the painting on the east wall facing west.
		check(all.contains("\"pos\":[43.969,-58.5,12.5],\"face\":4,\"art\":[\"minecraft:painting/kebab\",1,1]"), "painting placed: " + all);
		check(all.contains("\"pos\":[38.5,-60.0,10.5],\"yaw\":0"), "armor stand placed: " + all);
		check(all.contains("\"pos\":[42.5,-58.5,7.031],\"face\":3"), "item frame placed: " + all);
	}

	/**
	 * What frames hold, as the game draws it: every item but the map has a look of quads inside the item's block, flat
	 * items extruded, stained glass translucent, the chestplate dyed and trimmed. Its textures are checked when they're saved.
	 */
	private static void checkLooks(JsonObject view) {
		JsonObject looks = view.getAsJsonObject("looks");
		Map<String, JsonArray> held = new java.util.HashMap<>();
		for (JsonElement e : view.getAsJsonArray("entities")) {
			JsonObject o = e.getAsJsonObject();
			if (!o.get("id").getAsString().endsWith("item_frame") || !o.has("items")) continue;
			String item = o.getAsJsonArray("items").get(0).getAsJsonArray().get(0).getAsString();
			JsonArray look = o.has("held") && looks != null ? looks.getAsJsonArray(o.get("held").getAsString()) : null;
			check(item.equals("minecraft:filled_map") ? look == null : look != null && !look.isEmpty(), "a frame's " + item + " look: " + o);
			if (look != null) held.put(item, look);
		}
		for (var look : held.entrySet())
			for (JsonElement q : look.getValue())
				for (int k = 5; k < 25; k++) {
					float v = q.getAsJsonArray().get(k).getAsFloat();
					boolean ok = (k - 5) % 5 < 3 ? Math.abs(v) <= 0.5001f : v >= -1e-4 && v <= 1.0001f;
					check(ok, look.getKey() + " quad outside the item's block or sprite: " + q);
				}
		check(held.get("minecraft:diamond").size() > 2, "a flat item is extruded: " + held.get("minecraft:diamond").size() + " quads");
		check(held.get("minecraft:light_blue_stained_glass").asList().stream().allMatch(q -> q.getAsJsonArray().get(3).getAsInt() == 2), "stained glass is translucent: " + held.get("minecraft:light_blue_stained_glass"));
		String chest = held.get("minecraft:leather_chestplate").toString();
		check(chest.contains(",16711680,") && chest.contains("trims/"), "the chestplate is dyed red and trimmed: " + chest);
		check(held.get("minecraft:player_head").toString().contains("entity/player/"), "a framed head shows the default skin: " + held.get("minecraft:player_head"));
	}

	/**
	 * Entities as their renderers draw them: each armor stand, painting, minecart, boat and crystal has a look around its
	 * position, wearing and holding what it has (a head in the default skin) and a painting showing its art.
	 */
	private static void checkEntityLooks(JsonObject view) {
		JsonObject looks = view.getAsJsonObject("looks");
		for (JsonElement e : view.getAsJsonArray("entities")) {
			JsonObject o = e.getAsJsonObject();
			String id = o.get("id").getAsString();
			if (id.endsWith("item_frame")) continue;
			JsonArray look = o.has("look") && looks != null ? looks.getAsJsonArray(o.get("look").getAsString()) : null;
			check(look != null && !look.isEmpty(), id + " has a look: " + o);
			for (JsonElement q : look)
				for (int k = 5; k < 25; k++) {
					float v = q.getAsJsonArray().get(k).getAsFloat();
					boolean ok = switch ((k - 5) % 5) {
						case 0, 2 -> Math.abs(v) <= 2.5f;
						case 1 -> v >= -2.5f && v <= 3;
						default -> v >= -1e-4 && v <= 1.0001f;
					};
					check(ok, id + " quad outside its entity or sprite: " + q);
				}
			String quads = look.toString(), items = String.valueOf(o.get("items"));
			if (o.has("art")) check(quads.contains(o.getAsJsonArray("art").get(0).getAsString().replace("painting/", "")), "a painting shows its art: " + o); // the painting atlas names sprites without the folder
			if (items.contains("iron_helmet")) check(quads.contains("iron"), "the armor stand wears its helmet");
			if (items.contains("diamond_sword")) check(quads.contains("item/diamond_sword") && quads.contains("shield") && quads.contains("elytra"), "the posed stand holds a sword and shield and wears elytra");
			if (items.contains("player_head")) check(quads.contains("entity/player/"), "a worn head shows the default skin: " + quads);
			if (items.contains("leather_leggings")) check((quads.contains("trims/") || quads.contains("litescape:paletted/")) && quads.contains(",16711680,"), "the geared stand's chestplate is trimmed and its leggings dyed: " + quads);
		}
	}

	/** The game's four item frame models: 1/16 deep against the wall (z = 1 in the model), the map's a whole block wide. */
	private static void checkFrames(JsonObject frames) {
		check(frames != null && frames.size() == 4, "item frame models: " + frames);
		for (var kind : frames.entrySet()) {
			float minX = 1, maxX = 0, minZ = 1, maxZ = 0;
			for (JsonElement q : kind.getValue().getAsJsonArray()) {
				String sprite = q.getAsJsonArray().get(0).getAsString();
				check(sprite.equals("minecraft:block/birch_planks") || sprite.equals("minecraft:block/" + kind.getKey().replace("minecraft:", "").replace("_map", "")), kind.getKey() + " sprite " + sprite);
				for (int v = 0; v < 4; v++) {
					float x = q.getAsJsonArray().get(5 + v * 5).getAsFloat(), z = q.getAsJsonArray().get(7 + v * 5).getAsFloat();
					minX = Math.min(minX, x);
					maxX = Math.max(maxX, x);
					minZ = Math.min(minZ, z);
					maxZ = Math.max(maxZ, z);
				}
			}
			float wide = kind.getKey().endsWith("_map") ? 1 : 0.75f;
			check(Math.abs(maxX - minX - wide) < 1e-3 && Math.abs(minZ - 0.9375f) < 1e-3 && Math.abs(maxZ - 1) < 1e-3, kind.getKey() + " is " + (maxX - minX) + " wide, z " + minZ + ".." + maxZ);
		}
	}

	private static boolean spawn(JsonObject view, String block, String flag) {
		return block(view, block).get(flag).getAsBoolean();
	}

	private static void checkGround(JsonObject view) {
		JsonArray inner = view.getAsJsonArray("inner");
		int width = view.getAsJsonArray("size").get(0).getAsInt();
		int below = inner.get(2).getAsInt() * width + inner.get(0).getAsInt();
		byte[] blocks = java.util.Base64.getDecoder().decode(view.get("blocks").getAsString());
		int id = (blocks[2 * below] & 255) | ((blocks[2 * below + 1] & 255) << 8);
		check(id >= view.get("terrainFrom").getAsInt() && view.getAsJsonArray("palette").get(id).getAsJsonObject()
			.get("n").getAsString().equals("minecraft:bedrock"), "terrain includes the world floor below the cottage");
	}

	static JsonObject block(JsonObject view, String name) {
		for (JsonElement e : view.getAsJsonArray("palette"))
			if (e.isJsonObject() && e.getAsJsonObject().get("n").getAsString().equals(name)) return e.getAsJsonObject();
		throw new IllegalStateException(name + " isn't in the view");
	}

	/** The textures of every view collected so far, for web-dev/serve.mjs. */
	void saveTextures(ClientGameTestContext ctx) throws IOException {
		record Texture(String path, Path file, CompletableFuture<HttpResponse<byte[]>> response) {}
		var remaining = textures.iterator();
		while (remaining.hasNext()) {
			var batch = new ArrayList<Texture>();
			// Match the web server's eight workers. Keep ticking while a sprite is read on the client.
			while (remaining.hasNext() && batch.size() < 8) {
				String t = remaining.next();
				int colon = t.indexOf(':');
				String path = "/tex/" + t.substring(0, colon) + "/" + t.substring(colon + 1);
				Path file = out.resolve(path.substring(1) + ".png");
				if (!Files.exists(file)) batch.add(new Texture(path, file, HTTP.sendAsync(req("GET", path), HttpResponse.BodyHandlers.ofByteArray())));
			}
			if (batch.isEmpty()) break;
			ctx.waitFor(mc -> batch.stream().allMatch(t -> t.response().isDone()), 200);
			for (Texture t : batch) {
				var response = t.response().join();
				check(response.statusCode() == 200, "texture " + t.path());
				Files.createDirectories(t.file().getParent());
				Files.write(t.file(), response.body());
			}
		}
	}

	private void collectTextures(JsonObject view) {
		for (JsonElement t : view.getAsJsonArray("tex")) textures.add(t.getAsJsonObject().get("id").getAsString());
		if (view.has("signs")) textures.add("minecraft:font/ascii"); // sign text's letters
		if (view.has("layers")) for (var l : view.getAsJsonObject("layers").entrySet())
			for (JsonElement layer : l.getValue().getAsJsonArray()) textures.add(layer.getAsJsonArray().get(1).getAsString());
		// Item icons in container contents, served by /tex/ like block textures.
		if (view.has("contents")) for (var c : view.getAsJsonObject("contents").entrySet()) {
			for (JsonElement item : c.getValue().getAsJsonArray()) {
				String icon = item.getAsJsonArray().get(3).getAsString();
				if (!icon.isEmpty()) textures.add(icon);
			}
		}
		if (view.has("icons")) for (var e : view.getAsJsonObject("icons").entrySet()) if (!e.getValue().getAsString().isEmpty()) textures.add(e.getValue().getAsString());
		if (view.has("recipes")) for (var e : view.getAsJsonObject("recipes").getAsJsonObject("items").entrySet()) {
			JsonElement icon = e.getValue().getAsJsonObject().get("i");
			if (icon != null && !icon.getAsString().isEmpty()) textures.add(icon.getAsString());
		}
		if (view.has("frames")) for (var f : view.getAsJsonObject("frames").entrySet())
			for (JsonElement q : f.getValue().getAsJsonArray()) textures.add(q.getAsJsonArray().get(0).getAsString());
		if (view.has("looks")) for (var l : view.getAsJsonObject("looks").entrySet())
			for (JsonElement q : l.getValue().getAsJsonArray()) textures.add(q.getAsJsonArray().get(0).getAsString());
	}

	private String save(String name, String body) throws IOException {
		Files.writeString(out.resolve(name), body);
		return body;
	}

	/** A tiny OptiFine-style pack: checks option discovery, profiles, program toggles and the GLSL ES translation in the real game. */
	private static void shaderPack(ClientGameTestContext ctx) throws IOException {
		Path pack = FabricLoader.getInstance().getGameDir().resolve("shaderpacks/litweb-test/shaders");
		Files.createDirectories(pack);
		Files.writeString(pack.resolve("shaders.properties"), "profile.LOW=!SHADOWS\nprofile.HIGH=SHADOWS\nscreen=SHADOWS STRENGTH\nprogram.composite.enabled=SHADOWS\n");
		Files.writeString(pack.resolve("block.properties"), "block.10001=minecraft:oak_planks oak_stairs:half=top\n");
		Files.writeString(pack.resolve("gbuffers_terrain.vsh"), """
			#version 120
			attribute vec4 mc_Entity;
			varying vec2 uv; varying vec2 lm; varying vec4 color;
			void main() { gl_Position = ftransform(); uv = gl_MultiTexCoord0.xy; lm = (gl_TextureMatrix[1] * gl_MultiTexCoord1).xy; color = gl_Color; if (mc_Entity.x == 10001) color.rgb *= 0.5; }
			""");
		Files.writeString(pack.resolve("gbuffers_terrain.fsh"), """
			#version 120
			#define STRENGTH 1.0 // [0.5 1.0 2.0]
			uniform sampler2D texture; uniform sampler2D lightmap;
			varying vec2 uv; varying vec2 lm; varying vec4 color;
			void main() { vec4 c = texture2D(texture, uv) * color * STRENGTH; c.rgb *= texture2D(lightmap, lm).rgb;
			/* DRAWBUFFERS:0 */ gl_FragData[0] = c; }
			""");
		String quad = "#version 120\nvarying vec2 tc;\nvoid main() { gl_Position = ftransform(); tc = gl_MultiTexCoord0.xy; }\n";
		Files.writeString(pack.resolve("composite.vsh"), quad);
		Files.writeString(pack.resolve("composite.fsh"), """
			#version 120
			#define SHADOWS // Sun shadows
			uniform sampler2D colortex0; uniform sampler2DShadow shadowtex0; varying vec2 tc;
			void main() { vec3 c = texture2D(colortex0, tc).rgb;
			#ifdef SHADOWS
			c *= shadow2D(shadowtex0, vec3(tc, 0.5)).r;
			#endif
			/* DRAWBUFFERS:0 */ gl_FragData[0] = vec4(c, 1); }
			""");
		Files.writeString(pack.resolve("final.vsh"), quad);
		// An option whose value is a function name, like Photon's tonemap and Bliss's TONEMAP.
		Files.writeString(pack.resolve("final.fsh"), """
			#version 120
			#define TONEMAP tonemap_soft // [tonemap_soft tonemap_none]
			uniform sampler2D colortex0; varying vec2 tc;
			vec3 tonemap_soft(vec3 c) { return c / (1.0 + c); }
			vec3 tonemap_none(vec3 c) { return c; }
			void main() { gl_FragColor = vec4(TONEMAP(texture2D(colortex0, tc).rgb), 1.0); }
			""");

		check(call(ctx, "GET", "/api/shaders").contains("\"id\":\"litweb-test\""), "test pack is listed");
		JsonObject on = json(call(ctx, "POST", "/api/shaders/load", "{\"pack\":\"litweb-test\"}"));
		JsonObject progs = on.getAsJsonObject("programs");
		for (String n : new String[] {"gbuffers_terrain", "composite", "final"}) {
			JsonObject p = progs.getAsJsonObject(n);
			check(p != null && !p.has("error") && p.get("fs").getAsString().startsWith("#version 300 es"), n + " translated: " + p);
		}
		check(on.toString().contains("\"n\":\"SHADOWS\",\"t\":\"b\"") && on.toString().contains("\"n\":\"STRENGTH\",\"t\":\"v\""), "options found " + on.get("options"));
		check(on.getAsJsonObject("blocks").has("minecraft:oak_stairs"), "block.properties parsed");
		check(on.getAsJsonObject("locked").isEmpty(), "options the pack doesn't pin stay unlocked: " + on.get("locked"));
		JsonObject off = json(call(ctx, "POST", "/api/shaders/load", "{\"pack\":\"litweb-test\",\"options\":{\"SHADOWS\":\"false\",\"STRENGTH\":\"2.0\"}}"));
		check(!off.getAsJsonObject("programs").has("composite"), "program.composite.enabled follows the option");
		check(off.getAsJsonObject("programs").getAsJsonObject("gbuffers_terrain").get("fs").getAsString().contains("2.0"), "option value reaches the shader");
	}

	/**
	 * Phone access, attacked the way another device on the network could: off, nothing changes and nothing listens; on, every
	 * request needs the pairing secret, the Host and Origin must be the phone page's own, and a paired device can only read.
	 */
	private static void phoneAccess(ClientGameTestContext ctx) throws IOException {
		attack(Stream.of("192.168.1.20", "10.0.0.7", "172.16.4.2", "172.31.255.1", "169.254.10.1", "fe80::1", "fd12:3456::1").allMatch(EndToEndTest::local)
			&& Stream.of("8.8.8.8", "100.64.0.1", "100.67.38.41", "172.32.0.1", "11.0.0.1", "::ffff:8.8.8.8", "2001:db8::1", "127.0.0.1").noneMatch(EndToEndTest::local),
			"a phone listener answers only private and link-local addresses");
		int port = URI.create(LitWebClient.url()).getPort();
		InetAddress loopback = InetAddress.getLoopbackAddress();
		String self = "127.0.0.1:" + port;
		// Off (the default): the computer's own listener is as strict as before, and nothing listens on the network.
		attack(!json(call(ctx, "GET", "/api/phone")).get("on").getAsBoolean(), "phone access starts off");
		attack(raw(ctx, loopback, port, "GET", "/api/state", "evil.example:" + port, null, null).code == 403, "a forged Host is refused on the computer's listener");
		attack(raw(ctx, loopback, port, "POST", "/api/phone?on=true", self, "http://evil.example", null).code == 403, "another site can't turn phone access on");
		attack(!json(call(ctx, "GET", "/api/phone")).get("on").getAsBoolean(), "still off after the cross-site attempt");
		InetAddress lan = Phone.lanAddress();
		if (lan == null) {
			check(System.getenv("CI") == null, "CI runners have a private network address to test phone access on");
			return; // a computer with no local network; nothing more to attack
		}
		attack(raw(ctx, lan, port, "GET", "/api/state", lan.getHostAddress() + ":" + port, null, null).code == -1, "nothing listens on the network while it's off");

		JsonObject on = json(call(ctx, "POST", "/api/phone?on=true"));
		String host = on.get("address").getAsString(), link = on.get("url").getAsString();
		InetAddress addr = InetAddress.getByName(host.substring(0, host.lastIndexOf(':')));
		int lanPort = URI.create("http://" + host).getPort();
		String pair = link.substring(link.indexOf("?pair=") + 6), id = pair.substring(0, pair.indexOf('.'));
		attack(pair.length() - id.length() - 1 >= 22, "the pairing secret has at least 128 bits: " + (pair.length() - id.length() - 1) + " base64 characters");
		Path log = FabricLoader.getInstance().getGameDir().resolve("logs/latest.log");
		attack(Files.notExists(log) || !Files.readString(log).contains(pair.substring(id.length() + 1)), "the secret isn't in the log");
		String cookie = "litescape=" + pair;
		// No secret, an old pairing, a wrong secret: nothing.
		attack(raw(ctx, addr, lanPort, "GET", "/", host, null, null).code == 401, "no secret, no page");
		attack(raw(ctx, addr, lanPort, "GET", "/api/state", host, null, null).code == 401, "no secret, no state");
		attack(raw(ctx, addr, lanPort, "GET", "/api/state", host, null, "litescape=00000000." + pair.substring(id.length() + 1)).code == 401, "a pairing from before isn't accepted");
		Raw wrong = raw(ctx, addr, lanPort, "GET", "/?pair=" + id + ".AAAA", host, null, null);
		attack(wrong.code == 403 && !wrong.head.toLowerCase(java.util.Locale.ROOT).contains("set-cookie"), "a wrong secret in the link pairs nothing");
		attack(raw(ctx, addr, lanPort, "GET", "/api/state", host, null, "litescape=" + id + ".AAAA").code == 403, "a wrong secret in the cookie reads nothing");
		attack(raw(ctx, addr, lanPort, "POST", "/?pair=" + pair, host, null, null).code == 403, "pairing takes a GET, so a form post from another page can't pair");
		Raw bad = raw(ctx, addr, lanPort, "GET", "/?pair=%zz", host, null, null);
		attack((bad.code == 400 || bad.code == 401) && !bad.head.toLowerCase(java.util.Locale.ROOT).contains("set-cookie"), "a malformed pairing link is no pairing: " + bad.code);
		// Pairing: the link's secret becomes an HttpOnly, SameSite=Strict cookie and leaves the address bar.
		Raw paired = raw(ctx, addr, lanPort, "GET", "/?pair=" + pair, host, null, null);
		String set = paired.head.toLowerCase(java.util.Locale.ROOT);
		attack(paired.code == 303 && set.contains("set-cookie: " + cookie.toLowerCase(java.util.Locale.ROOT) + ";") && set.contains("httponly") && set.contains("samesite=strict")
			&& set.contains("\nlocation: /\r"), "pairing sets an HttpOnly, SameSite=Strict cookie and drops the secret from the link");
		// A paired device reads.
		Raw state = raw(ctx, addr, lanPort, "GET", "/api/state", host, null, cookie);
		attack(state.code == 200 && json(state.body).get("phone").getAsBoolean() && json(state.body).has("inv"), "a paired device reads the state, the owner's inventory too, marked as a phone");
		attack(!json(state.body).has("zoneSession") && !state.body.contains("\"zoneRevision\""), "construction zones stay off the phone");
		attack(!json(state.body).has("viewAccount"), "the local saved view account stays off the phone");
		attack(raw(ctx, addr, lanPort, "GET", "/", host, null, cookie).body.contains("<html"), "a paired device gets the page");
		attack(raw(ctx, addr, lanPort, "GET", "/api/view?type=selection", host, "http://" + host, cookie).code == 200, "a paired device opens a view");
		attack(raw(ctx, addr, lanPort, "GET", "/api/names?lang=de_de", host, "http://" + host, cookie).code == 200, "a paired device names blocks in its own language");
		attack(raw(ctx, addr, lanPort, "GET", "/api/view?type=placement&id=x&margin=16", host, "http://" + host, cookie).code == 403,
			"a paired device cannot request a local terrain preview");
		attack(raw(ctx, addr, lanPort, "GET", "/api/changes?id=x&revision=1", host, "http://" + host, cookie).code == 403,
			"a paired device cannot request both plan copies");
		// DNS rebinding and cross-site requests still fail with a valid cookie.
		attack(raw(ctx, addr, lanPort, "GET", "/api/state", "evil.example:" + lanPort, null, cookie).code == 403, "a forged Host is refused on the phone listener");
		attack(raw(ctx, addr, lanPort, "GET", "/api/state", "127.0.0.1:" + lanPort, null, cookie).code == 403, "only the phone address is a valid Host there");
		attack(raw(ctx, addr, lanPort, "GET", "/api/state", host, "http://evil.example", cookie).code == 403, "a foreign Origin is refused on the phone listener");
		// A paired device can't change anything, see the shader packs or the pairing.
		for (String w : List.of("POST /api/share?id=x", "POST /api/unshare?id=x", "POST /api/answer?id=x&accept=true", "POST /api/where?id=x&on=true", "POST /api/load?id=x", "POST /api/unload?id=x",
			"POST /api/zones", "POST /api/notes", "POST /api/access", "POST /api/capture?id=x", "POST /api/link?id=x&other=y", "POST /api/phone?on=false", "GET /api/phone",
			"GET /api/share?id=x", "GET /api/shaders", "GET /api/shaders/featured", "POST /api/shaders/install?slug=x", "POST /api/shaders/settings",
			"POST /api/shaders/open-folder", "GET /api/shaders/file?pack=x&path=y", "PUT /api/state", "HEAD /api/state", "GET /export", "GET //api/share")) {
			String[] mp = w.split(" ");
			int code = raw(ctx, addr, lanPort, mp[0], mp[1], host, "http://" + host, cookie).code;
			attack(code >= 400 && code < 500, "a paired device is refused " + w + ": " + code);
		}
		JsonObject seen = json(call(ctx, "GET", "/api/phone"));
		attack(seen.getAsJsonArray("devices").toString().contains("\"" + addr.getHostAddress() + "\""), "Settings lists the paired device: " + seen.get("devices"));
		attack(!Files.exists(FabricLoader.getInstance().getConfigDir().resolve("litweb-phone-keep-on")), "access doesn't stay on after a restart unless asked");

		// Turned off mid-session: the listener closes at once; turned on again, the old pairing is worthless.
		attack(!json(call(ctx, "POST", "/api/phone?on=false")).get("on").getAsBoolean(), "phone access turns off");
		attack(raw(ctx, addr, lanPort, "GET", "/api/state", host, null, cookie).code == -1, "a paired device loses access the moment it's turned off");
		JsonObject again = json(call(ctx, "POST", "/api/phone?on=true&keep=true"));
		String host2 = again.get("address").getAsString();
		int port2 = URI.create("http://" + host2).getPort();
		attack(!again.get("url").getAsString().contains(pair), "a new secret each time it's turned on");
		attack(raw(ctx, addr, port2, "GET", "/api/state", host2, null, cookie).code == 401, "the old cookie doesn't work after turning it on again");
		attack(Files.exists(FabricLoader.getInstance().getConfigDir().resolve("litweb-phone-keep-on")), "keep on is saved when asked");
		// Wrong guesses turn it off.
		String id2 = again.get("url").getAsString().replaceAll(".*\\?pair=([0-9a-f]+)\\..*", "$1");
		for (int i = 0; i < 10; i++) raw(ctx, addr, port2, "GET", "/api/state", host2, null, "litescape=" + id2 + ".guess" + i);
		JsonObject locked = json(call(ctx, "GET", "/api/phone"));
		// The tenth reply goes out before access turns off, so give it a moment.
		for (int i = 0; i < 40 && locked.get("on").getAsBoolean(); i++, ctx.waitTicks(5)) locked = json(call(ctx, "GET", "/api/phone"));
		attack(!locked.get("on").getAsBoolean() && "guesses".equals(locked.get("stopped").getAsString()), "ten wrong guesses turn phone access off: " + locked);
		attack(raw(ctx, addr, port2, "GET", "/api/state", host2, null, null).code == -1, "and the listener is closed");
		attack(!Files.exists(FabricLoader.getInstance().getConfigDir().resolve("litweb-phone-keep-on")), "turning off forgets keep on");
	}

	/** check(), and print it, so a run shows which attacks were tried. */
	private static void attack(boolean ok, String what) {
		check(ok, what);
		System.out.println("Phone access check passed: " + what);
	}

	private static boolean local(String ip) {
		try {
			return Phone.localNetwork(InetAddress.getByName(ip));
		} catch (IOException e) {
			throw new IllegalArgumentException(ip, e);
		}
	}

	/** What the feature areas' own checks get: the views the test records (the selection, the cottage copy, its share) and their ids. */
	record Views(ClientGameTestContext ctx, TestServerContext server, JsonObject selection, JsonObject placement, JsonObject shared, String placementId, String sharedId) {}

	/** A response read off the wire; code -1 when nothing accepted the connection. */
	record Raw(int code, String head, String body) {}

	/** One HTTP request written by hand, so the test can send any Host, Origin and Cookie, as another device could. */
	static Raw raw(ClientGameTestContext ctx, InetAddress addr, int port, String method, String path, String host, String origin, String cookie) {
		CompletableFuture<Raw> f = CompletableFuture.supplyAsync(() -> {
			try (Socket s = new Socket()) {
				try {
					s.connect(new InetSocketAddress(addr, port), 3000);
				} catch (IOException e) {
					return new Raw(-1, "", "");
				}
				s.setSoTimeout(60_000);
				String req = method + " " + path + " HTTP/1.1\r\nHost: " + host + "\r\nConnection: close\r\n"
					+ (origin == null ? "" : "Origin: " + origin + "\r\n") + (cookie == null ? "" : "Cookie: " + cookie + "\r\n")
					+ (method.equals("POST") || method.equals("PUT") ? "Content-Length: 2\r\n\r\n{}" : "\r\n");
				s.getOutputStream().write(req.getBytes(StandardCharsets.UTF_8));
				String all = new String(s.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
				int split = all.indexOf("\r\n\r\n");
				java.util.regex.Matcher status = java.util.regex.Pattern.compile("^HTTP/1\\.1 (\\d{3}) ").matcher(all);
				check(status.find(), "an HTTP response: " + all);
				return new Raw(Integer.parseInt(status.group(1)), split < 0 ? all : all.substring(0, split), split < 0 ? "" : all.substring(split + 4));
			} catch (IOException e) {
				throw new java.io.UncheckedIOException(e);
			}
		});
		ctx.waitFor(unused -> f.isDone(), 2400);
		return f.join();
	}

	static JsonObject json(String s) {
		return JsonParser.parseString(s).getAsJsonObject();
	}

	static void check(boolean ok, String what) {
		if (!ok) throw new AssertionError("Failed: " + what);
	}

	private static HttpRequest req(String method, String path) {
		return req(method, path, null);
	}

	private static HttpRequest req(String method, String path, String body) {
		return HttpRequest.newBuilder(URI.create(LitWebClient.url() + path.substring(1)))
			.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body)).build();
	}

	/** The HTTP handlers hop onto the client thread, so keep ticking while waiting. */
	static String call(ClientGameTestContext ctx, String method, String path) {
		return call(ctx, method, path, null);
	}

	static String call(ClientGameTestContext ctx, String method, String path, String body) {
		HttpResponse<String> r = send(ctx, method, path, body);
		if (r.statusCode() != 200) throw new AssertionError(method + " " + path + " -> " + r.statusCode() + " " + r.body());
		return r.body();
	}

	static HttpResponse<String> send(ClientGameTestContext ctx, String method, String path, String body) {
		CompletableFuture<HttpResponse<String>> f = HTTP.sendAsync(req(method, path, body), HttpResponse.BodyHandlers.ofString());
		ctx.waitFor(mc -> f.isDone(), 2400);
		return f.join();
	}
}
