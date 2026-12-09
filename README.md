# Seed map viewer for SCP: Containment Breach Ultimate Edition Reborn v2.2 Beta

Type a seed, see the facility the game will generate: every room including the random ones
and their rotations, events and starting items per room, the White Key's exact spot, door
codes, SCP-005's placement, SCP-106's first-appearance timer and SCP-860-1's forest path.
Static files only, all logic runs in the browser, works on a phone.

**Supported game version: Ultimate Edition Reborn v2.2 Beta** (source tag
[`v2.2_Beta`](https://github.com/Jabka666/scpcb-ue-my/tree/v2.2_Beta), commit
`6970faf`). Other versions, including later commits on the way to v2.3, generate different
maps.

**Use it at <https://wyatt.gg/scpcbmap>** (the same page is also at
<https://scpwyatt.github.io/scpcbmap/>).

## Found a map that doesn't match?

Please [open an issue](https://github.com/scpWyatt/scpcbmap/issues/new?template=wrong-map.yml)
with the page's address after generating the seed; it includes the seed and the settings.
If you can, attach a save made right after starting a new game with that seed (zip the
`Saves\<save name>` folder in the game's folder). A save records every room, door and item,
so the difference can be checked exactly, and it can become a test case.

## How it works

The page doesn't re-implement the map generator by hand. `tools/build-game.js` translates the
game's own BlitzBasic source to JavaScript (`src/gen/game.js`) and the page runs it: the
start-up code, then `InitNewGame()` (`LoadEntities()`, `CreateMap()` with every
`CreateRoom()`/`FillRoom()`, doors, waypoints, NPCs, `LoadEvents()`). Only the steps that
draw, play sound or load assets are stubbed. That's the only way to predict random rooms:
each one depends on every random number every earlier room used.

- `tools/bb2js/` is a BlitzBasic (Blitz3D TSS / BlitzPRO dialect) parser and JavaScript code
  generator. It follows the TSS compiler's semantics: 32-bit integer wrap, `/` truncates,
  every float operation rounds to float32 (the runtime sets the x87 FPU to 24 bits), float
  to int rounds half to even, `And` short-circuits, `Lor` returns its left operand, `For`
  re-evaluates `To` every iteration, `Select` evaluates cases in order, `Local` arrays are
  allocated once per call, deleted objects stay linked and are skipped by `Each`.
- `src/runtime/` emulates the engine commands the code needs: the Park–Miller RNG,
  strings, files, INI and BlitzToolbox maps, and an entity scene graph with Blitz3D's exact
  quaternion transforms, so positions in saves can be compared.
- `src/data/` is extracted from the game files by scripts: `rooms.ini`, item and event
  names, each room template's `.rmesh` point entities (lights, save screens, waypoints, sound
  emitters) and bounding boxes, the SCP-860-1 forest heightmaps (their pixels decide how many
  random numbers the forest uses), floor plans of the White Key rooms, and a file list.
- `src/layout.js` is the earlier hand port of the layout half of `CreateMap()`, kept as a
  cross-check and for door codes and missing rooms. `src/predict.js` combines both for the
  page; the page runs it in a Web Worker (about 0.5 s per seed).

To regenerate everything for another game version:

```
git clone --branch <tag> https://github.com/Jabka666/scpcb-ue-my upstream/scpcb-ue
git clone https://github.com/ZiYueCommentary/Blitz3D upstream/blitz-ref/tss
npm run build
npm test
```

`build-game.js` prints every place where the translation can't be exact; see the notes below.

## Verification

Ground truth is the game's own save files (`src/save.js` parses `SaveGame()`'s format).

| Check | Result |
|---|---|
| Layout port vs NTF307/seed's `seedfinder.py` | 10,000 random seeds, 0 mismatches |
| Rooms (template, rotation, position, zone) vs saves | 10 of 10 saves, 1,372 of 1,372 rooms |
| Full simulation vs saves made right at the start (`test/fixtures/saves`) | 7 of 7 saves |

For the 7 fresh saves (`tiger0`, `lamp5`, `moon2`, `snow0`, `pear7`, `frog0`, `star101`, Safe,
intro off, Keter achievement unlocked), everything below matches exactly:

| | Matched |
|---|---|
| Rooms | 971 of 971 |
| Doors (position, auto-close roll) | 3,210 of 3,210 |
| Events (which event, which room) | 685 of 685 |
| SCP-106 timer | 7 of 7 |
| SCP-860-1 forest grid | 7 of 7 |
| Items (name, position, spawn yaw) | 1,858 of 1,858 generated items |
| White Key spot | 6 of 6 seeds where it spawns at the start; the seventh uses room2_storage, where an event places it later. All six White Key rooms are covered |

Not matched: each save also holds "Document SCP-789-J", which an event creates during the
first seconds of play, and blood decals from one `CreateDecal()` call in `InitNewGame()` (see
below). Neither appears on the page. The three older saves (`scpWyatt`, `jellytoothbell`,
`DONTBLINK`) were played for a while, so only their rooms are compared; all match, and the
short one matches on events and SCP-106's timer as well.

## Notes from the source

Things that matter for exact results, found while porting:

- **Your profile changes the map.** If the Keter or Apollyon achievement is unlocked, or the
  S-NAV Ultimate or E-Reader Ultimate, `FillRoom()` adds a screen (with a light, so a random
  call) or an item to SCP-173's chamber. That's the first room built, so every random room
  after it changes. The game keeps these in `%AppData%\scpcb-ue\Data\Does the Black Moon howl.cb`;
  they are inputs on the page.
- **Debug Mode** adds three random calls per room (debug box colours) and changes every random
  room. **Difficulty never changes the rooms**: it changes battery types, the door-damage
  roll, and (aggressive NPCs) event chances and how fast SCP-106's timer runs. **The intro**
  adds the intro area after the grid rooms, so it changes SCP-106's timer but not the rooms.
- **`And` short-circuits in the real game** (as in Blitz3D TSS): `CreateDoor()`'s
  `AutoClose = (Open And … And Rand(10) = 1)` only rolls for some doors, and every door
  matches the saves.
- **The overlap fix-up never changes anything in v2.2 Beta.** `CalculateRoomExtents()` uses
  `TFormVector`, which ignores position, so every room's box sits at the origin and overlaps
  every other; `PreventRoomOverlap()` tries a turn or a swap, still finds an overlap and undoes
  it. The simulation runs that code and matches all saves.
- **SCP-860-1's forest** rolls `Rand(100, 255)` for every pixel of each tile's 30×30 heightmap
  and more where the pixel is brighter, so its random-call count depends on the image data.
  Its draw-dependent consumption also makes runs that started a few calls apart fall into step,
  which is why SCP-106's timer often survives small changes earlier in the map.
- **SCP-106's timer** (`State2`, 70 ticks per second) counts down only in ordinary rooms: at
  half speed in some, stopping 20 s short in others, paused in rooms like SCP-173's chamber,
  twice as fast with aggressive NPCs.
- **Argument evaluation order**: Blitz evaluates call arguments in the order its register
  allocator prefers, which is usually right to left. It only matters when two or more
  arguments make random calls, and it never changes how many numbers are drawn. The
  generator evaluates those calls right to left, which matches every decal `FillRoom()` makes;
  the six-argument blood-decal call in `InitNewGame()` uses a different order, so those decals'
  positions are not exact. Nothing on the page depends on it.
- Grid row 14 is counted as Heavy Containment for hand-placed rooms but built with Light
  Containment settings, so a random room there comes from the LCZ list.
- Float32 matters in `SetRoom()`: `RoomPosWeight * (MaxPos - MinPos)` is rounded before
  `Floor()`, which moves a hand-placed room in about 20% of seeds.
- In about a third of seeds a hand-placed room has no free tile of its shape and is left out.
- The game is built with "BlitzPRO", a Blitz3D TSS fork; it adds function overloading by
  parameter count, `&var` and `@Function`, all handled by the parser.
- TSS strings are UTF-8: the seed hash of a non-ASCII seed follows that and is unverified.

## Running it

ES modules and workers need HTTP: `node tools/serve.js 8080`, then <http://localhost:8080/>.
The server also answers at <http://localhost:8080/scpcbmap>, without a trailing slash, the
way wyatt.gg serves the page. Any static host works.

Every push runs the tests on GitHub Actions (`.github/workflows/pages.yml`), and pushes to
`main` publish the page to GitHub Pages. To run your own copy from a fork, enable Actions on
the fork's Actions tab and set Settings → Pages → Source to "GitHub Actions". wyatt.gg shows
the GitHub Pages copy at `/scpcbmap` through a rewrite in its Next.js config.

| Command | What |
|---|---|
| `npm test` | Unit tests, layout vs saves and seedfinder, full simulation vs saves |
| `npm run build` | Regenerate `src/data/*` and `src/gen/game.js` from the game source |
| `node tools/check-saves.js <dir>` | Compare the layout with every `save.cb` under `<dir>` |
| `node tools/compare-seedfinder.js [n]` | Layout vs NTF307's `seedfinder.py` on `n` seeds |
| `node tools/render-room.js <rmesh> <png>` | Top-down render of a room mesh (development aid) |

## Attribution and license

This project is licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
(see `LICENSE`), the same license as the game it is ported from.

- **SCP: Containment Breach Ultimate Edition Reborn**, v2.2 Beta, by the Ultimate Edition
  Reborn team ([Jabka666/scpcb-ue-my](https://github.com/Jabka666/scpcb-ue-my)), licensed
  CC BY-SA 3.0. `src/gen/game.js` is translated from its BlitzBasic source; `src/data/` is
  extracted from its data files, room meshes and forest heightmaps; the room descriptions on
  the page come from its `rooms.ini`.
- **SCP: Containment Breach** by Joonas Rikkonen ("Regalis") and contributors, CC BY-SA 3.0.
  See the game's `Credits.txt` for the full list.
- Based on the works of the **SCP Foundation** community (<https://scp-wiki.wikidot.com/>),
  CC BY-SA 3.0.
- **[NTF307/seed](https://github.com/NTF307/seed)** by NTF307: the first port of the layout
  code and the test oracle for the layout. It has no license file, so none of its code is
  included; it is only run from a separate checkout.
- **[sooslick's SCP:CB map viewer](https://sooslick.art/scpcbmap/)** for vanilla SCP:CB
  1.3.11 inspired what this tool does. None of its code or design is used.
- **Blitz3D** by Blitz Research Ltd (zlib/libpng): `src/runtime/geom.js` and
  `src/runtime/engine.js` are altered ports of its transform code; see
  `licenses/blitz3d-zlib.txt`. Language and runtime behaviour was also checked against
  **[Blitz3D TSS](https://github.com/ZiYueCommentary/Blitz3D)**, whose built-in command
  signatures the build script reads; no TSS code is included.
