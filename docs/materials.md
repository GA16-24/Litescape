# Materials JSON, version 1

In **Materials**, choose **JSON** to download `materials.json`. **Copy** still copies text. Both use the whole list for the selected mode, including replacements. **Hide items** excludes entity and container items. Search, gathered ticks and **Hide what I have** don't affect the file. It stays local and contains no inventory, player or build details, notes or credentials.

```json
{
  "version": 1,
  "mode": "blocks",
  "rows": [
    {
      "category": "block",
      "blockId": "minecraft:wall_torch",
      "itemId": "minecraft:torch",
      "quantity": 6,
      "remaining": 2
    },
    { "category": "entity", "blockId": null, "itemId": "minecraft:item_frame", "quantity": 1, "remaining": null }
  ]
}
```

`version` is the integer format version. `mode` is `blocks` or `raw`. Each entry in `rows` has:

- `category`: in Blocks, `block`, `entity` (including held items) or `container` (schematic contents). In Raw materials, `raw` for ingredients or `leftover` for **surplus**, not additional requirements.
- `blockId` and `itemId`: namespaced Minecraft IDs, or `null` when absent or unknown. An unrecognized block or one with no placement item, such as water, keeps only its block ID even in raw mode. Older container rows with only a name have no ID.
- `quantity`: the list's integer total. Raw quantities follow the viewer's recipe rounding and use the blocks still needed when progress is available. Raw mode includes entity items unless hidden and always leaves out container contents.
- `remaining`: the integer block count left according to build progress, before inventory. Zero means complete. It's `null` without verified progress, including unloaded blocks, swaps the server didn't check and all non-block rows.

Rows sort by category then ID, independent of language. Keep categories separate: the same item can occur in several.

Inspired by [hellosagar's JSON request](https://github.com/maruohon/litematica/issues/1084) and [cacheci's request for Minecraft IDs](https://github.com/maruohon/litematica/issues/845).
