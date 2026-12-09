// Runs the game's own start-up and InitNewGame() code (translated by tools/build-game.js)
// headless, for one seed, and returns what it built: rooms, doors, items, events, NPCs.

import { createGame, BUILTIN_RET } from './gen/game.js';
import * as core from './runtime/core.js';
import { createBuiltins } from './runtime/builtins.js';
import { createOverrides } from './runtime/overrides.js';
import { GAME_DATA_FILES } from './data/files.js';
import { GAME_FILES } from './data/manifest.js';
import { FOREST_HEIGHTMAPS } from './data/forest.js';

function b64(s) {
  if (typeof atob === 'function') return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  return new Uint8Array(Buffer.from(s, 'base64'));
}

// Pixel data for textures the generated code reads back with GetColor().
let pixels = null;
function pixelData() {
  if (!pixels) {
    pixels = {};
    for (const [k, v] of Object.entries(FOREST_HEIGHTMAPS)) pixels[k] = { w: v.w, h: v.h, pixels: b64(v.red) };
  }
  return pixels;
}

let fileSet = null;
let dirSet = null;
function manifest() {
  if (!fileSet) {
    fileSet = new Set(GAME_FILES.split('\n'));
    dirSet = new Set();
    for (const f of fileSet) {
      let i = f.lastIndexOf('\\');
      while (i > 0) {
        dirSet.add(f.slice(0, i));
        i = f.lastIndexOf('\\', i - 1);
      }
    }
  }
  return { fileSet, dirSet };
}

// Difficulty indices (Difficulty_Core.bb)
export const DIFFICULTIES = ['safe', 'euclid', 'keter', 'apollyon', 'esoteric'];

function makeVfs(opts) {
  const files = new Map();
  for (const [k, v] of Object.entries(GAME_DATA_FILES)) files.set(k.toLowerCase(), v);
  // The game reads its options from %AppData%\scpcb-ue\Data\options.ini; only these two
  // settings matter for map generation.
  const options = [
    '[Global]',
    `Debug Mode = ${opts.debugMode ? 1 : 0}`,
    `Enable Intro = ${opts.intro ? 1 : 0}`,
  ].join('\n');
  // %AppData%\scpcb-ue\Data\Does the Black Moon howl.cb: the player's profile unlocks,
  // one byte each (SaveAchievementsFile in Save_Core.bb). FillRoom(cont1_173) adds a
  // screen (and a light, so one random call) for Keter and for Apollyon, and an item
  // for each of the S-NAV and E-Reader unlocks.
  const u = opts.unlocks || {};
  files.set(
    '\\scpcb-ue\\data\\does the black moon howl.cb',
    new Uint8Array([u.keter ? 1 : 0, u.apollyon ? 1 : 0, u.snav ? 1 : 0, u.ereader ? 1 : 0]),
  );
  const { fileSet, dirSet } = manifest();
  const fileSet2 = new Set(fileSet);
  fileSet2.add('\\scpcb-ue\\data\\does the black moon howl.cb');
  return { files, options, fileSet: fileSet2, dirSet };
}

export function createSim(opts = {}) {
  const vfs = makeVfs(opts);
  const trace = opts.trace ? [] : null;
  const rt = {};
  const { B, eng, rng, missing, emptyReads } = createBuiltins({ vfs, retTypes: BUILTIN_RET, trace, pixelData: pixelData() });
  rt.$ = core;
  rt.builtins = B;
  rt.eng = eng;
  rt.overrides = createOverrides(rt);
  // FillRoom() hook: remember which room is being filled, so items can be listed by room
  rt.filling = null;
  rt.beforeOverlap = null;
  rt.enter = (name, room) => {
    if (name === 'fillroom') core.observe.room = room;
    // snapshot every room before the overlap fix-up first runs
    if (name === 'preventroomoverlap' && !rt.beforeOverlap) {
      rt.beforeOverlap = new Map();
      for (let r = core.first(game.T.rooms); r; r = core.next(r)) rt.beforeOverlap.set(r, { x: r.x, z: r.z, angle: r.angle });
    }
  };
  rt.leave = (name) => {
    if (name === 'fillroom') core.observe.room = null;
  };
  const game = createGame(rt);
  game.$ = core;
  rt.game = game;
  // options.ini lives under AppDataPath; route any *options.ini read to our copy
  vfs.files.set('\\scpcb-ue\\data\\options.ini', vfs.options);
  return { rt, game, B, eng, rng, missing, emptyReads, trace, vfs };
}

// Simulates pressing "Start" on the New Game screen with these settings.
export function simulate(seed, opts = {}) {
  const sim = createSim(opts);
  const { game } = sim;
  const { G, T, f, $ } = { ...game, $: core };
  game.main();
  // Menu_Core.bb new-game button: RandomSeed, CurrSave, SelectedDifficulty
  G.randomseed = seed;
  G.currsave = $.newObj(T.save);
  G.currsave.name = opts.saveName || 'untitled';
  const diff = opts.difficulty ?? (G.opt.debugmode ? 0 : 1);
  G.selecteddifficulty = G.difficulties[typeof diff === 'number' ? diff : DIFFICULTIES.indexOf(diff)];
  if (opts.otherFactors !== undefined) G.selecteddifficulty.otherfactors = opts.otherFactors;
  if (opts.aggressiveNPCs !== undefined) G.selecteddifficulty.aggressivenpcs = opts.aggressiveNPCs ? 1 : 0;
  f.initnewgame();
  return sim;
}
