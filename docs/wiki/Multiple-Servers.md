# Multiple Servers

If you play on more than one server or switch between singleplayer worlds, Litescape remembers every server and world you visit that has the server mod installed. You can browse saved copies of their shared schematics even while you are on a different server or sitting on the Minecraft title screen.

## Switching servers

The server switcher near the top of the left sidebar shows the server's monogram, name, and whether it is **Connected** or a **Saved copy** (with how long ago you last visited).

1. Click the server button in the sidebar to open the dropdown, or open the command palette (`⌘K` / `Ctrl+K`) and type the server name.
2. Type in the search box to filter by server name or address, or use `↑`, `↓`, and `Enter` to pick one.

When you join a server in Minecraft, Litescape automatically switches the viewer to that server.

## How saved copies work

Each time you connect to a server running Litescape, your client saves the list of shared schematics you have permission to see. Whenever you open a shared schematic while connected to that server, your client also saves a local copy of its blocks on disk.

While browsing a remembered server that you are not currently connected to:

- You can inspect any shared schematic you opened during an earlier visit in full 3D, including layer slicing, Order mode, materials, mob spawning, and shader packs.
- If a schematic was on the server's list when you last visited, you never opened it there, and you click it offline, the viewer shows **Not downloaded yet**. Join the server once and open it to cache its blocks.
- Live build progress, surroundings snapshots, portal checks, and sharing/management actions are unavailable until you join that server again.

## Storage and privacy

Remembered server lists and cached schematic files are stored per Minecraft account at:

```text
~/.litescape/<your player UUID>/
```

Because storage is keyed by your Minecraft account UUID:

- Every Minecraft instance you launch with that account shares the same server list and saved copies.
- Other Minecraft accounts on the same computer get their own folder, so Litescape never shows them your saved lists or copies.
- When you next join a server, Litescape automatically deletes local copies of any schematic that was unshared or that you no longer have access to.
