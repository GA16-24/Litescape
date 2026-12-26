package dev.ga16.litweb.client;

import net.minecraft.core.BlockPos;

/** One player's target in the shared copy's dimension, with inclusive world corners. */
record ZoneFocus(String shareId, String zoneId, String name, String dim, BlockPos min, BlockPos max) {}
