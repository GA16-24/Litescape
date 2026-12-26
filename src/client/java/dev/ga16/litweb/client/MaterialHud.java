package dev.ga16.litweb.client;

import com.mojang.blaze3d.platform.InputConstants;
import dev.ga16.litweb.Volume;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
//? if >=26.1 {
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
//?} else
//import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents;
//? if >=1.21.6 {
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
//?} elif >=1.21.4 {
/*import net.fabricmc.fabric.api.client.rendering.v1.HudLayerRegistrationCallback;
import net.fabricmc.fabric.api.client.rendering.v1.IdentifiedLayer;
*///?} else {
/*import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;
*///?}
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.screens.ChatScreen;
import net.minecraft.client.gui.screens.Screen;
//? if >=26.1 {
import net.minecraft.client.gui.GuiGraphicsExtractor;
//?} else
//import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.BedPart;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.level.block.state.properties.DoubleBlockHalf;
import net.minecraft.world.level.block.state.properties.Property;
import net.minecraft.world.level.block.state.properties.SlabType;
import org.jspecify.annotations.Nullable;

/** Toggleable in-game HUD showing required, on-hand and missing materials for the selected schematic. */
public final class MaterialHud {
	public record Row(Item item, ItemStack stack, int required, int onHand, int missing) {}

	private record Need(Item item, ItemStack stack, int required) {}

	private static final Identifier HUD_ID = Identifier.fromNamespaceAndPath("litweb", "material_hud");
	private static final Set<String> FACES = Set.of("up", "down", "north", "south", "east", "west");
	private static final int REFRESH_TICKS = 4;
	private static final int MARGIN = 6, BOTTOM_RESERVE = 48, PAD_X = 6, PAD_Y = 4, ROW_H = 18, ICON_W = 16, ICON_GAP = 5, COL_GAP = 8;
	private static final int BG_HEADER = 0xCC111318, BG_BODY = 0xA6111318, BG_SUB = 0x40000000, BG_ALT = 0x16FFFFFF;
	private static final int BORDER = 0x80000000, DIVIDER = 0x38FFFFFF;
	private static final int TEXT_WHITE = 0xFFFFFFFF, TEXT_ITEM = 0xFFF2F2F2, TEXT_MUTED = 0xFFAAAAAA;
	private static final int TEXT_REQ = 0xFFCCCCCC, TEXT_ZERO = 0xFF888888;
	private static final int TEXT_GREEN = 0xFF55FF55, TEXT_DONE_ITEM = 0xFF88DD88, TEXT_YELLOW = 0xFFFFFF55, TEXT_RED = 0xFFFF6B6B;

	private static @Nullable KeyMapping toggleKey;
	private static boolean enabled;
	private static int tickCount, page;
	private static @Nullable String cachedKey;
	private static @Nullable String schematicName;
	private static boolean tooLarge;
	private static List<Need> cachedNeeds = List.of();
	private static Map<Item, Integer> lastInventory = Map.of();
	private static List<Row> rows = List.of();
	private static int gatheredTypes;

	static void init() {
		if (toggleKey != null) return;
		//? if >=1.21.9 {
		var category = KeyMapping.Category.MISC;
		//?} else
		//var category = KeyMapping.CATEGORY_MISC;
		KeyMapping mapping = new KeyMapping("key.litweb.material_hud", InputConstants.KEY_U, category);
		//? if >=26.1 {
		toggleKey = KeyMappingHelper.registerKeyMapping(mapping);
		//?} else
		//toggleKey = KeyBindingHelper.registerKeyBinding(mapping);
		ClientTickEvents.END_CLIENT_TICK.register(MaterialHud::tick);
		ClientPlayConnectionEvents.DISCONNECT.register((handler, mc) -> setEnabled(false));
		//? if >=1.21.6 {
		HudElementRegistry.attachElementBefore(VanillaHudElements.CHAT, HUD_ID, (graphics, delta) -> render(graphics));
		//?} elif >=1.21.4 {
		/*HudLayerRegistrationCallback.EVENT.register(wrapper -> wrapper.attachLayerBefore(IdentifiedLayer.CHAT, HUD_ID, (graphics, delta) -> render(graphics)));
		*///?} else {
		/*HudRenderCallback.EVENT.register((graphics, delta) -> render(graphics));
		*///?}
	}

	public static boolean enabled() {
		return enabled;
	}

	private static void setEnabled(boolean on) {
		enabled = on;
		if (on) {
			tickCount = 0;
			refresh(Minecraft.getInstance());
		} else {
			clearState();
		}
	}

	public static @Nullable String schematicName() {
		return schematicName;
	}

	public static int page() {
		return page;
	}

	public static List<Row> rows() {
		return rows;
	}

	private static void clearState() {
		page = 0;
		cachedKey = null;
		schematicName = null;
		tooLarge = false;
		cachedNeeds = List.of();
		lastInventory = Map.of();
		rows = List.of();
		gatheredTypes = 0;
	}

	private static void tick(Minecraft mc) {
		if (mc.level == null || mc.player == null) return;
		while (toggleKey != null && toggleKey.consumeClick()) {
			int pages = Math.ceilDiv(rows.size(), pageSize(mc, panelTop(mc)));
			if (enabled && mc.options.keyShift.isDown() && pages > 1) {
				page = (page + 1) % pages;
			} else {
				setEnabled(!enabled);
			}
		}
		if (!enabled) return;
		if (++tickCount < REFRESH_TICKS) return;
		tickCount = 0;
		refresh(mc);
	}

	/** Refreshes the selected schematic's material list and on-hand counts on the client thread. */
	private static void refresh(Minecraft mc) {
		if (mc.level == null || mc.player == null) {
			clearState();
			return;
		}
		Schematics.Placement selected = Schematics.selected();
		if (selected == null) {
			clearState();
			return;
		}
		String key = selected.id() + "\0" + selected.version();
		boolean planChanged = !key.equals(cachedKey);
		schematicName = selected.name();
		if (planChanged) {
			page = 0;
			cachedKey = key;
			tooLarge = false;
			cachedNeeds = loadNeeds(selected);
			lastInventory = Map.of();
		}
		if (tooLarge || cachedNeeds.isEmpty()) {
			rows = List.of();
			gatheredTypes = 0;
			return;
		}
		Map<Item, Integer> inv = WebServer.countInventory(mc.player.getInventory());
		if (!planChanged && inv.equals(lastInventory)) return;
		lastInventory = inv;
		List<Row> next = new ArrayList<>(cachedNeeds.size());
		int gathered = 0;
		for (Need need : cachedNeeds) {
			int onHand = inv.getOrDefault(need.item(), 0);
			int missing = Math.max(0, need.required() - onHand);
			if (missing == 0) gathered++;
			next.add(new Row(need.item(), need.stack(), need.required(), onHand, missing));
		}
		next.sort(Comparator.comparingInt(Row::missing).reversed()
			.thenComparing(Comparator.comparingInt(Row::required).reversed())
			.thenComparing(r -> BuiltInRegistries.ITEM.getKey(r.item()).toString()));
		rows = List.copyOf(next);
		gatheredTypes = gathered;
	}

	private static List<Need> loadNeeds(Schematics.Placement p) {
		if (p.boxes().isEmpty()) return List.of();
		int[] u = Volume.union(p.boxes());
		if (Volume.blocks(u[3] - u[0] + 1L, u[4] - u[1] + 1L, u[5] - u[2] + 1L) > Volume.MAX_VOLUME) {
			tooLarge = true;
			return List.of();
		}
		return countVolume(p.volume().get());
	}

	/** Aggregates block states into item requirements, matching the viewer's multi-block item rules. */
	private static List<Need> countVolume(Volume v) {
		int size = v.palette.size();
		Item[] items = new Item[size];
		// Positive = fixed item count per voxel; -1 = upper half of double block; -2 = head of bed; 0 = skip.
		int[] costs = new int[size];
		for (int k = 0; k < size; k++) {
			BlockState state = v.palette.get(k);
			if (state == null || state.isAir()) continue;
			Item item = state.getBlock().asItem();
			if (item == Items.AIR) continue;
			items[k] = item;
			costs[k] = paletteCost(state);
		}
		int[] totals = new int[size];
		for (int y = 0, i = 0; y < v.sy; y++)
			for (int z = 0; z < v.sz; z++)
				for (int x = 0; x < v.sx; x++, i++) {
					int p = v.blocks[i] & 0xFFFF;
					int c = costs[p];
					if (c > 0) totals[p] += c;
					else if (c < 0) totals[p] += pairedCount(v, p, c, x, y, z);
				}
		Map<Item, Integer> byItem = new HashMap<>();
		for (int k = 0; k < size; k++) if (totals[k] > 0) byItem.merge(items[k], totals[k], Integer::sum);
		List<Need> out = new ArrayList<>(byItem.size());
		byItem.forEach((item, count) -> out.add(new Need(item, new ItemStack(item), count)));
		return out;
	}

	private static int paletteCost(BlockState state) {
		if (state.hasProperty(BlockStateProperties.DOUBLE_BLOCK_HALF) && state.getValue(BlockStateProperties.DOUBLE_BLOCK_HALF) == DoubleBlockHalf.UPPER) return -1;
		if (state.hasProperty(BlockStateProperties.BED_PART) && state.hasProperty(BlockStateProperties.HORIZONTAL_FACING)
			&& state.getValue(BlockStateProperties.BED_PART) == BedPart.HEAD) return -2;
		Identifier id = BuiltInRegistries.BLOCK.getKey(state.getBlock());
		if (!id.getNamespace().equals("minecraft")) return 1;
		if (state.hasProperty(BlockStateProperties.SLAB_TYPE)) return state.getValue(BlockStateProperties.SLAB_TYPE) == SlabType.DOUBLE ? 2 : 1;
		if (state.hasProperty(BlockStateProperties.CANDLES)) return state.getValue(BlockStateProperties.CANDLES);
		return switch (id.getPath()) {
			case "sea_pickle" -> state.getValue(BlockStateProperties.PICKLES);
			case "turtle_egg" -> state.getValue(BlockStateProperties.EGGS);
			case "snow" -> state.getValue(BlockStateProperties.LAYERS);
			case "pink_petals", "wildflowers", "leaf_litter" -> {
				Property<?> amount = state.getBlock().getStateDefinition().getProperty(id.getPath().equals("leaf_litter") ? "segment_amount" : "flower_amount");
				yield amount != null && state.getValue(amount) instanceof Integer n ? n : 1;
			}
			case "glow_lichen", "resin_clump", "sculk_vein", "vine" -> {
				int faces = 0;
				for (Property<?> p : state.getProperties()) if (FACES.contains(p.getName()) && Boolean.TRUE.equals(state.getValue(p))) faces++;
				yield Math.max(1, faces);
			}
			default -> 1;
		};
	}

	private static int pairedCount(Volume v, int p, int kind, int x, int y, int z) {
		BlockState state = v.palette.get(p);
		if (state == null) return 0;
		if (kind == -1) {
			if (y <= 0) return 1;
			BlockState below = v.state(v.at(x, y - 1, z));
			return below != null && below.is(state.getBlock()) && below.hasProperty(BlockStateProperties.DOUBLE_BLOCK_HALF)
				&& below.getValue(BlockStateProperties.DOUBLE_BLOCK_HALF) == DoubleBlockHalf.LOWER ? 0 : 1;
		}
		Direction facing = state.getValue(BlockStateProperties.HORIZONTAL_FACING);
		Direction back = facing.getOpposite();
		int nx = x + back.getStepX(), nz = z + back.getStepZ();
		if (nx < 0 || nx >= v.sx || nz < 0 || nz >= v.sz) return 1;
		BlockState foot = v.state(v.at(nx, y, nz));
		return foot != null && foot.is(state.getBlock()) && foot.hasProperty(BlockStateProperties.BED_PART)
			&& foot.getValue(BlockStateProperties.BED_PART) == BedPart.FOOT
			&& foot.hasProperty(BlockStateProperties.HORIZONTAL_FACING) && foot.getValue(BlockStateProperties.HORIZONTAL_FACING) == facing ? 0 : 1;
	}

	private static int panelTop(Minecraft mc) {
		// Vanilla draws helpful effects in row one and harmful ones in row two, even when row one is empty.
		int rows = 0;
		if (mc.player != null) {
			for (var effect : mc.player.getActiveEffects()) {
				if (effect.showIcon()) rows = Math.max(rows, effect.getEffect().value().isBeneficial() ? 1 : 2);
			}
		}
		return MARGIN + (mc.isDemo() ? 15 : 0) + rows * 26;
	}

	private static int pageSize(Minecraft mc, int top) {
		int available = mc.getWindow().getGuiScaledHeight() - top - BOTTOM_RESERVE - 3 * mc.font.lineHeight - 4 * PAD_Y - 4;
		return Math.clamp(available / ROW_H, 1, 10);
	}

	//? if >=26.1 {
	private static void render(GuiGraphicsExtractor g) {
	//?} else
	//private static void render(GuiGraphics g) {
		if (!enabled) return;
		Minecraft mc = Minecraft.getInstance();
		if (mc.level == null || mc.player == null || mc.getDebugOverlay().showDebugScreen()) return;
		//? if >=26.2 {
		if (mc.gui.hud.isHidden()) return;
		Screen screen = mc.gui.screen();
		//?} else {
		/*if (mc.options.hideGui) return;
		Screen screen = mc.screen;
		*///?}
		if (screen != null && !(screen instanceof ChatScreen)) return;
		Font font = mc.font;
		int guiWidth = g.guiWidth();
		int maxPanelW = guiWidth / 2 - MARGIN - 8;
		int headerH = font.lineHeight + PAD_Y * 2;
		int y = panelTop(mc);

		if (schematicName == null || tooLarge || rows.isEmpty()) {
			String title = schematicName != null ? schematicName : Component.translatable("litweb.hud.title").getString();
			String message = Component.translatable(schematicName == null ? "litweb.hud.none" : tooLarge ? "litweb.hud.too_large" : "litweb.hud.empty").getString();
			int bodyH = font.lineHeight + PAD_Y * 2;
			int panelW = Math.min(maxPanelW, Math.max(font.width(title), font.width(message)) + PAD_X * 2);
			int x = guiWidth - MARGIN - panelW;
			drawPanel(g, x, y, panelW, headerH, bodyH);
			drawText(g, font, fit(font, title, panelW - PAD_X * 2), x + PAD_X, y + PAD_Y, TEXT_WHITE);
			drawText(g, font, fit(font, message, panelW - PAD_X * 2), x + PAD_X, y + headerH + PAD_Y, TEXT_MUTED);
			return;
		}

		String colReq = Component.translatable("litweb.hud.col.required").getString();
		String colHave = Component.translatable("litweb.hud.col.on_hand").getString();
		String colMiss = Component.translatable("litweb.hud.col.missing").getString();
		String summary = gatheredTypes + "/" + rows.size();
		boolean allDone = gatheredTypes == rows.size();
		int subH = font.lineHeight + 4;
		int footerH = font.lineHeight + PAD_Y * 2;
		int capacity = pageSize(mc, y);
		int pages = Math.ceilDiv(rows.size(), capacity);
		page = Math.min(page, pages - 1);
		int first = page * capacity;
		int shown = Math.min(rows.size() - first, capacity);
		boolean hasFooter = pages > 1 || allDone;

		int reqW = font.width(colReq), haveW = font.width(colHave), missW = font.width(colMiss), nameW = 64;
		String[] names = new String[shown];
		for (int i = 0; i < shown; i++) {
			Row r = rows.get(first + i);
			names[i] = r.stack().getHoverName().getString();
			nameW = Math.max(nameW, Math.min(116, font.width(names[i])));
			reqW = Math.max(reqW, font.width(Integer.toString(r.required())));
			haveW = Math.max(haveW, font.width(Integer.toString(r.onHand())));
			missW = Math.max(missW, font.width(Integer.toString(r.missing())));
		}
		int numbersW = reqW + COL_GAP + haveW + COL_GAP + missW;
		int contentW = Math.max(ICON_W + ICON_GAP + nameW + COL_GAP + numbersW, font.width(schematicName) + COL_GAP + font.width(summary));
		int panelW = Math.max(2 * PAD_X + ICON_W + ICON_GAP + numbersW, Math.min(maxPanelW, contentW + PAD_X * 2));
		int x = guiWidth - MARGIN - panelW;
		int actualNameW = panelW - PAD_X * 2 - ICON_W - ICON_GAP - COL_GAP - numbersW;

		int bodyH = subH + shown * ROW_H + (hasFooter ? footerH : PAD_Y);
		drawPanel(g, x, y, panelW, headerH, bodyH);

		int summaryW = font.width(summary);
		drawText(g, font, fit(font, schematicName, Math.max(24, panelW - PAD_X * 2 - summaryW - COL_GAP)), x + PAD_X, y + PAD_Y, TEXT_WHITE);
		drawText(g, font, summary, x + panelW - PAD_X - summaryW, y + PAD_Y, allDone ? TEXT_GREEN : TEXT_MUTED);

		int missRight = x + panelW - PAD_X;
		int haveRight = missRight - missW - COL_GAP;
		int reqRight = haveRight - haveW - COL_GAP;

		int subY = y + headerH;
		g.fill(x, subY, x + panelW, subY + subH, BG_SUB);
		int subTextY = subY + 2;
		String plan = Component.translatable("litweb.hud.plan").getString();
		if (font.width(plan) <= reqRight - reqW - COL_GAP - x - PAD_X) drawText(g, font, plan, x + PAD_X, subTextY, TEXT_MUTED);
		drawText(g, font, colReq, reqRight - font.width(colReq), subTextY, TEXT_MUTED);
		drawText(g, font, colHave, haveRight - font.width(colHave), subTextY, TEXT_MUTED);
		drawText(g, font, colMiss, missRight - font.width(colMiss), subTextY, TEXT_MUTED);

		int rowY = subY + subH;
		for (int i = 0; i < shown; i++, rowY += ROW_H) {
			Row r = rows.get(first + i);
			if ((i & 1) == 1) g.fill(x, rowY, x + panelW, rowY + ROW_H, BG_ALT);
			drawItem(g, r.stack(), x + PAD_X, rowY + 1);
			int ty = rowY + (ROW_H - font.lineHeight) / 2 + 1;
			boolean done = r.missing() == 0;
			drawText(g, font, fit(font, names[i], actualNameW), x + PAD_X + ICON_W + ICON_GAP, ty, done ? TEXT_DONE_ITEM : TEXT_ITEM);
			String req = Integer.toString(r.required());
			String have = Integer.toString(r.onHand());
			String miss = Integer.toString(r.missing());
			drawText(g, font, req, reqRight - font.width(req), ty, TEXT_REQ);
			drawText(g, font, have, haveRight - font.width(have), ty, done ? TEXT_GREEN : r.onHand() > 0 ? TEXT_YELLOW : TEXT_ZERO);
			drawText(g, font, miss, missRight - font.width(miss), ty, done ? TEXT_GREEN : TEXT_RED);
		}
		if (hasFooter) {
			String footer = pages > 1 && toggleKey != null
				? (page + 1) + "/" + pages + "  " + mc.options.keyShift.getTranslatedKeyMessage().getString() + " + " + toggleKey.getTranslatedKeyMessage().getString() + " →"
				: Component.translatable("litweb.hud.complete").getString();
			drawText(g, font, fit(font, footer, panelW - PAD_X * 2), x + PAD_X, rowY + PAD_Y, allDone ? TEXT_GREEN : TEXT_MUTED);
		}
	}

	//? if >=26.1 {
	private static void drawPanel(GuiGraphicsExtractor g, int x, int y, int w, int headerH, int bodyH) {
	//?} else
	//private static void drawPanel(GuiGraphics g, int x, int y, int w, int headerH, int bodyH) {
		int totalH = headerH + bodyH;
		g.fill(x - 1, y - 1, x + w + 1, y + totalH + 1, BORDER);
		g.fill(x, y, x + w, y + headerH, BG_HEADER);
		g.fill(x, y + headerH, x + w, y + totalH, BG_BODY);
		g.fill(x, y + headerH, x + w, y + headerH + 1, DIVIDER);
	}

	//? if >=26.1 {
	private static void drawText(GuiGraphicsExtractor g, Font font, String text, int x, int y, int color) {
		g.text(font, text, x, y, color, true);
	}

	private static void drawItem(GuiGraphicsExtractor g, ItemStack stack, int x, int y) {
		g.item(stack, x, y);
	}
	//?} else {
	/*private static void drawText(GuiGraphics g, Font font, String text, int x, int y, int color) {
		g.drawString(font, text, x, y, color, true);
	}

	private static void drawItem(GuiGraphics g, ItemStack stack, int x, int y) {
		g.renderItem(stack, x, y);
	}
	*///?}

	private static String fit(Font font, String text, int maxWidth) {
		if (font.width(text) <= maxWidth) return text;
		int ellipsis = font.width("…");
		if (maxWidth <= ellipsis) return "";
		return font.plainSubstrByWidth(text, maxWidth - ellipsis) + "…";
	}

	private MaterialHud() {}
}
