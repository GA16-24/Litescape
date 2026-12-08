# Open look: prototype

Litescape's own block textures, for drawing a build without any game files. This branch is a working copy for other threads. It won't be merged; the real set replaces it.

`textures/` holds the finished images under the names the viewer already asks for: `textures/block/oak_planks.png` is what it loads as `tex/minecraft/block/oak_planks.png`. All 1,298 textures that Minecraft 26.3's blocks use are there. Thirteen are placeholders, and item icons, entities, paintings and the sign font are missing, so let those requests answer 404 for now.

A view's `tex` list carries each texture's width and height. The prototype's sizes match the game's, except animated textures, which have only their first frame. If you read the sizes from the PNG headers you are safe.

## Generate the set

```sh
pip install numpy pillow
gunzip -c ~/.litescape/blocks/26.3/states.json.gz > states.json   # the mod writes this from your own game
python3 gen.py states.json out
```

`gen.py` reads the block table only to learn which textures exist, how big they are and which part of each image a block shows. It opens no image. The final generator won't need the table.

## Compare it with the game

Make a folder outside the repo and call it `ROOT`. It needs `vanilla/` (your own client jar, unpacked), `sets/gen/` (the generated set) and `builds/`. None of that belongs in git.

```sh
export ROOT=/somewhere/outside/the/repo
node town.mjs <repo> $ROOT/builds/town.json       # a harbour town, 55,724 blocks
node serve.mjs <repo> $ROOT &                     # http://127.0.0.1:8310/gen/town/ and /vanilla/town/
node shots.mjs town,town-street vanilla,gen       # needs playwright-core and Chrome; writes $ROOT/shots
python3 montage.py town.jpg town 1100 vanilla,gen # side by side
python3 colour.py                                 # average colour of each texture against the game's
python3 close-match.py $ROOT/sets/gen/block       # share of textures whose light and dark pattern matches the game's
```

`extra.mjs` makes the board of special blocks (chests, banners, plants). It also wants a `lighthouse.nbt`, which isn't here; drop that line.

## Use my Minecraft textures

`own-textures/own.html` is the whole prototype: pick a client jar or a resource pack zip, and the page reads it, keeps the textures, models and blockstates in IndexedDB, and sends nothing. `node own-textures/test.mjs <client.jar>` runs it in Chrome, WebKit and Firefox. With the 41 MB 26.3 jar each took under a second and had everything back after a reload in under 20 ms.

- Use a file input or drag and drop. Firefox and Safari have no folder picker, and Chrome's refuses the folder `.minecraft` is in on Windows.
- It reads the whole file into memory first. That was fine on a desktop; nobody has tried it on a phone.
- Drag and drop is untested.
