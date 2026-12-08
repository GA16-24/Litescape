# The open look

Litescape's own textures for Minecraft's blocks, items, banners, signs, chests, armor and paintings. With them the viewer can draw a build without any of the game's files.

```sh
node open-look/build.mjs <folder>
```

This writes about 4,300 PNG files, 850 kB in all, as `<folder>/minecraft/block/stone.png` and so on: the names and sizes the viewer asks for. It takes a second and needs Node 24 and nothing else. The images aren't committed. Whatever ships them runs the command while it's being built, so a change to a texture is reviewed as code and the files can't fall behind it. They stay separate files because a page only loads the ones its build uses, about 200 bytes each.

## How it's made

Every texture is drawn by the code in this folder. No image goes in: no game texture, no resource pack, no AI-generated picture, and nothing traced, recolored or scaled down from one. What a block is made of, its color and where its model puts its parts were written into the code, and the drawing is ours. Colors were then tuned until each texture's average came close to the game's, using the numbers `check.mjs` prints.

- `paint.mjs` has the rules all textures share. A picture is painted in tones of a few named colors; shadows lean violet, lights lean yellow, and light comes from the top left. Random choices are seeded by the texture's name, so it comes out the same every time.
- `surfaces.mjs` paints materials (planks, stone, bricks, bark, wool) and `sprites.mjs` turns rows of letters into shaded cut-outs.
- The other modules paint the textures themselves, each adding its own to the list in `look.mjs`. `letters.mjs` has the lettering.

The code and its textures were written by Claude (Opus 5.5) for this project, and checked by eye and by the numbers below.

## The check

`check.mjs` compares the set with the game's textures, given a Minecraft client jar. It reads the game's images only to compute numbers, and never writes anything from them. CI runs it on the oldest and the newest version. It fails when:

- the game has a texture the viewer draws and the look doesn't, or draws in another size
- a texture's average color is too far from the game's, since a build should keep its colors
- a texture's pattern of light and dark comes out more than 0.75 like the game's, where 1 is the same and 0 is unrelated

Any two textures are alike above 0.75 now and then: it happens to 1 pair in 200 of the game's own block textures picked at random. The ones here that go over it do so because of where the block's shape puts its parts, such as a pale cover over dark legs on a bed. Each was looked at next to the game's, and `LAYOUT` in `check.mjs` lists them with the reason and how alike each may be. `COLORS` does the same for colors. If you add one, look at both up close first. When the drawing is what's alike, redraw it.

The check doesn't compare outlines, since a block's model decides most of them. Look at a new cut-out, icon or letter beside the game's.

## Adding a Minecraft version

```sh
node open-look/check.mjs ~/.gradle/caches/fabric-loom/26.3/minecraft-client.jar
```

Run it on the new version's jar, which a Gradle build downloads. It prints a line for each new texture that has no painter. Paint those from what the block is, run it again for colors, and look at the result in a build. Then put the new jar in the place of the last one in `.github/workflows/ci.yml` and `.github/workflows/website.yml`. Textures of older versions stay, so one set serves every version.

## License

The images are [CC0](LICENSE): use them for anything, no credit needed. A build's pictures end up in videos, exported pages and other people's sites, where carrying a license notice along isn't practical. The code that draws them is under the repository's [MIT license](../LICENSE).
