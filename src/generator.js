// Public entry point: seed -> predicted map. Runs in the browser and in Node.
//
// Stage 1 (layout): grid, zones, checkpoints, hand-placed rooms, White Key room,
// access codes, SCP-005 variant. Filler rooms, ROOM2/ROOM4 rotations, the overlap
// fix-up, events and items are not predicted yet.

import { blitzTrim, generateSeedNumber, isAsciiSeed } from './blitz.js';
import {
  generateLayout,
  initNewGameRolls,
  MAP_GRID_SIZE,
  SHAPE_NAMES,
  WHITE_KEY_ROOMS,
  ZONE_NAMES,
} from './layout.js';
import { ROOM_TEMPLATES, SOURCE_COMMIT } from './data/rooms.js';

export const GAME_VERSION = 'v2.2 Beta';
export const GAME_TITLE = 'SCP: Containment Breach Ultimate Edition Reborn';
export { SOURCE_COMMIT, MAP_GRID_SIZE, SHAPE_NAMES, ZONE_NAMES };

const TEMPLATE_BY_NAME = Object.fromEntries(ROOM_TEMPLATES.map((t) => [t.name, t]));

export function roomTemplate(name) {
  return TEMPLATE_BY_NAME[name] || null;
}

// Rooms CreateMap() always creates outside the 21x21 grid.
export const OFF_GRID_ROOMS = [
  { name: 'gate_b', note: 'Gate B (outside)' },
  { name: 'gate_a', note: 'Gate A (outside)' },
  { name: 'dimension_106', note: "SCP-106's pocket dimension" },
  { name: 'cont1_173_intro', note: 'Intro area, only when the intro is enabled', introOnly: true },
  { name: 'dimension_1499', note: 'SCP-1499 dimension' },
];

// I_005\ChanceToSpawn (FillRoom cases r_cont1_005 and r_room2_scientists in
// Map_Rooms_Core.bb, UpdateEvent_Cont2_409 in Event_Scripts_Core.bb).
export const SCP005_VARIANTS = {
  1: 'SCP-005 is in its own chamber (cont1_005).',
  2: "Crystallized SCP-005 appears in SCP-409's chamber (cont2_409). The SCP-005 chamber door starts open.",
  3: 'SCP-005 is in room2_scientists, in place of a Level 4 key card. The SCP-005 chamber holds a note from Dr. Maynard.',
};

// Rooms CreateRoom() can pick for a random tile, with their odds. It sums Commonness
// over templates whose Zone1..Zone5 contains the zone and whose shape matches, rolls
// Rand(total) and walks the templates in rooms.ini order, so each template's chance is
// Commonness / total.
const candidateCache = new Map();
export function fillerCandidates(zone, shapeIndex) {
  const key = zone + ':' + shapeIndex;
  if (candidateCache.has(key)) return candidateCache.get(key);
  const list = ROOM_TEMPLATES.filter((t) => t.shape === shapeIndex && t.zones.includes(zone) && t.commonness > 0);
  const total = list.reduce((s, t) => s + t.commonness, 0);
  const out = list.map((t) => ({ name: t.name, weight: t.commonness, p: t.commonness / total }));
  candidateCache.set(key, out);
  return out;
}

// The game's own "New Game" seed (Menu_Core.bb): 1 in 15 picks an easter-egg seed,
// otherwise 4..8 characters, each a digit (1 in 3) or a lowercase letter.
export const EASTER_EGG_SEEDS = ['NIL', 'NO', 'd9341', '5CP_I73', 'DONTBLINK', 'CRUNCH', 'die', 'HTAED',
  'rustledjim', 'larry', 'JORGE', 'dirtymetal', 'whatpumpkin'];
export function randomSeedLikeGame(random = Math.random) {
  const rand = (a, b) => a + Math.floor(random() * (b - a + 1));
  if (rand(1, 15) === 1) return EASTER_EGG_SEEDS[rand(0, EASTER_EGG_SEEDS.length - 1)];
  let s = '';
  const n = rand(4, 8);
  for (let j = 0; j < n; j++) s += rand(1, 3) === 1 ? String(rand(0, 9)) : String.fromCharCode(rand(97, 122));
  return s;
}

// What the game would do with the text typed in the seed box.
export function normalizeSeed(input) {
  const warnings = [];
  const trimmed = blitzTrim(input);
  if (trimmed !== input) warnings.push('The game trims spaces from the ends of the seed.');
  if ([...trimmed].length > 15) warnings.push('The game\'s seed box only holds 15 characters.');
  if (!isAsciiSeed(trimmed)) {
    warnings.push('Non-ASCII seed: the hash follows Blitz3D TSS string rules and has not been checked against the game.');
  }
  return { seed: trimmed, warnings };
}

export function generate(input) {
  const { seed, warnings } = normalizeSeed(input);
  if (seed === '') {
    return { seed, warnings: ['An empty seed makes the game use its clock as the seed.'], empty: true };
  }

  const layout = generateLayout(seed);
  const rolls = initNewGameRolls(seed);

  // Checkpoint rooms share one template per border, so `teleport` reaches only the
  // first one created. Track first instances for the console command.
  const seen = new Set();
  const tiles = layout.tiles.map((t, order) => {
    const name = t.name;
    const firstOfName = name ? !seen.has(name) : false;
    if (name) seen.add(name);
    return {
      order, // creation order (y from 20 down to 1, x from 1 to 19)
      x: t.x,
      y: t.y,
      shape: SHAPE_NAMES[t.shape],
      zone: ZONE_NAMES[t.gridZone],
      createZone: t.createZone,
      checkpoint: t.checkpoint,
      name,
      forced: t.forced,
      predicted: !!name,
      angle: t.angle, // degrees, or null when CreateMap() rolls it (ROOM2, ROOM4)
      angleRolled: !!t.angleRoll,
      teleport: name && firstOfName ? `teleport ${name}` : null,
      descr: name ? roomTemplate(name)?.descr || '' : '',
      candidates: name ? null : fillerCandidates(t.createZone, t.shape),
    };
  });

  const whiteKeyRoom = WHITE_KEY_ROOMS[rolls.key2SpawnRate];
  const placedNames = new Set(tiles.filter((t) => t.name).map((t) => t.name));

  return {
    seed,
    seedNumber: generateSeedNumber(seed),
    warnings,
    gridSize: MAP_GRID_SIZE,
    tiles,
    startRoom: 'cont1_173',
    whiteKey: {
      spawnRate: rolls.key2SpawnRate,
      room: whiteKeyRoom,
      inMap: placedNames.has(whiteKeyRoom),
    },
    scp005: { variant: rolls.chance005, text: SCP005_VARIANTS[rolls.chance005] },
    codes: rolls.codes,
    fixedCodes: rolls.fixedCodes,
    lczRoom3Order: layout.lczRoom3Order,
    unplaced: layout.unplaced,
    roomAmount: layout.roomAmount,
    transition: layout.transition,
  };
}
