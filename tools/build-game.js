// Generates src/gen/game.js from the game's BlitzBasic source.
//
//   node tools/build-game.js [path/to/scpcb-ue-my checkout] [path/to/Blitz3D-TSS checkout]
//
// What is generated: the program's start-up code (everything before the main loop),
// plus every function reachable from the entry points below, translated to JavaScript.
// Game functions listed in OVERRIDES are replaced by hand-written runtime code in
// src/runtime/overrides.js; each one is either a UI/IO routine or provably leaves the
// random number generator unchanged (see the notes there).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProgram, loadBuiltins, callGraph } from './bb2js/program.js';
import { CodeGen } from './bb2js/codegen.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const gameDir = path.resolve(process.argv[2] || path.join(root, 'upstream', 'scpcb-ue'));
const tssDir = path.resolve(process.argv[3] || path.join(root, 'upstream', 'blitz-ref', 'tss'));

// Entry points beyond the start-up code; src/sim.js calls these.
export const ENTRIES = ['initnewgame', 'createmap', 'generateseednumber'];

// Replaced by runtime code. Keep this list short and justified.
export const OVERRIDES = [
  // Rendering/UI. RenderLoading saves the seed with RndSeed() and restores it with
  // SeedRnd() on every exit path, so it never changes the random stream.
  'renderloading', 'updateloadingcontinuous', 'catcherrors', 'initlauncher', 'playstartupvideos',
  'updateerrormessages', 'loadfonts', 'initloadingscreens', 'initmainmenuassets', 'deinitmainmenuassets',
  'applygraphicoptions', 'graphics3dex', 'resizeimageex', 'scaleimageex', 'setfontex',
  // Room meshes: data extracted from the .rmesh files by tools/extract-rmesh.js.
  'loadrmesh', 'calculateroomtemplateextents',
  // Per-frame and rendering work at the end of InitNewGame(): it runs after SCP-106's
  // timer, and LoadEvents() reseeds before choosing events. GenerateReflectionProbes()
  // renders cube maps (UpdateLights() rolls light flicker from what the camera sees).
  'updatenpcs', 'raycastitems', 'resetrender', 'generatereflectionprobes',
];

// Top-level calls skipped while running the start-up code.
const SKIP_TOPLEVEL = ['initerrormsgs', 'seterrormsg'];

const prog = loadProgram(gameDir);
const builtins = loadBuiltins(tssDir, path.join(gameDir, 'Source Code'));
const calls = callGraph(prog);

// Functions that (transitively) use the random number generator, ignoring the
// seed-preserving RenderLoading.
const RNG = new Set(['rand', 'rnd', 'seedrnd', 'rndseed']);
const NEUTRAL = new Set(['renderloading', 'updateloadingcontinuous']);
const rngFuncs = new Set();
for (let changed = true; changed; ) {
  changed = false;
  for (const [f, cs] of calls) {
    if (rngFuncs.has(f) || NEUTRAL.has(f)) continue;
    for (const c of cs) {
      if (!NEUTRAL.has(c) && (RNG.has(c) || rngFuncs.has(c))) {
        rngFuncs.add(f);
        changed = true;
        break;
      }
    }
  }
}
// Overrides allowed to touch the random stream, because they run after everything this
// project predicts from that stream (see the comment above).
const LATE = new Set(['updatenpcs', 'raycastitems', 'resetrender', 'generatereflectionprobes']);
for (const o of OVERRIDES) {
  if (rngFuncs.has(o) && !LATE.has(o)) throw new Error(`override ${o} uses the random number generator`);
}

const gen = new CodeGen(prog, builtins, {
  overrides: OVERRIDES,
  rngFuncs,
  stopAt: { file: 'Main_Core.bb', line: 216 },
  // observation only: lets src/sim.js know which room FillRoom() is filling
  hookFns: ['fillroom', 'preventroomoverlap'],
  skipTopLevelCalls: SKIP_TOPLEVEL,
});
const code = gen.generate(ENTRIES);
const out = path.join(root, 'src', 'gen', 'game.js');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, code);

const used = [...gen.usedBuiltins.keys()].sort();
fs.writeFileSync(
  path.join(root, 'src', 'gen', 'builtins-used.json'),
  JSON.stringify(
    used.map((n) => {
      const b = builtins.get(n);
      return b && b.params ? { name: n, ret: b.ret, params: b.params.map((p) => p.tag + p.name + (p.def !== undefined ? '=' + p.def : '')) } : { name: n, unknown: true };
    }),
    null,
    1,
  ),
);
console.log(`wrote ${path.relative(root, out)}: ${(code.length / 1024).toFixed(0)} KB, ${gen.emitted.size} functions, ${used.length} builtins`);
for (const w of gen.warnings) console.log('warning:', w);
