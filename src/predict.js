// Seed + settings -> everything the page shows. Runs in the browser (in a worker) and in
// Node. Combines the hand-written layout port (src/layout.js: codes, hand-placed rooms,
// missing rooms) with a full run of the game's own InitNewGame() code (src/sim.js).

import { normalizeSeed, roomTemplate, SCP005_VARIANTS } from './generator.js';
import { generateLayout, initNewGameRolls, MAP_GRID_SIZE, SHAPE_NAMES, ZONE_NAMES, getZone, WHITE_KEY_ROOMS } from './layout.js';
import { generateSeedNumber } from './blitz.js';
import { simulate, DIFFICULTIES } from './sim.js';
import { EVENT_NAMES } from './data/events.js';

const RoomScale = 8 / 2048;

// Places the White Key can spawn, in room-local units (FillRoom() offsets before
// * RoomScale), with descriptions worked out from the room geometry and the doors and
// items FillRoom() places around them. Not checked in the game itself.
export const WHITE_KEY_SPOTS = {
  cont1_173: [
    { pos: [2255, 1015, 4618], level: 'upper', text: 'Upper floor, at the far end of the top corridor.' },
    { pos: [339, 150, 2630], level: 'ground', text: 'Ground floor of the big room, past the toppled table and cabinet.' },
    { pos: [410, 150, 1120], level: 'ground', text: 'Ground floor of the big room, by the doorway to the exit corridor.' },
    { pos: [-124, 250, 3810], level: 'ground', text: 'In the side room with the "Emergency Evacuation Shelters" paper, right next to it.' },
  ],
  room2_closets: [
    { pos: [-625, -276, -332], level: 'lower', text: 'Down in the side room, on one of its two shelves.' },
    { pos: [-625, -276, 332], level: 'lower', text: 'Down in the side room, on one of its two shelves.' },
  ],
  room2_gw_2: [{ pos: [-920, 280, 158], level: 'ground', text: 'Always the same spot in this room.' }],
  cont2c_066_1162_arc: [{ pos: [533, 150, 374], level: 'ground', text: 'Always the same spot in this room.' }],
  cont2_1123: [{ pos: [1061, 200, -160], level: 'ground', text: 'Always the same spot in this room.' }],
  room2_storage: [{ pos: [-354, 220, 516], level: 'ground', text: 'Always the same spot. It appears when the room\'s event first runs, as you get close.' }],
};

export const DEFAULT_SETTINGS = {
  difficulty: 'euclid',
  otherFactors: null, // Esoteric only (0 easy .. 3 extreme)
  aggressiveNPCs: null, // Esoteric only
  intro: false,
  debugMode: false,
  unlocks: { keter: false, apollyon: false, snav: false, ereader: false },
};

function roomLocal(r, wx, wz) {
  // inverse of the room's yaw rotation (Blitz: positive yaw turns z towards -x)
  const a = (r.angle * Math.PI) / 180;
  const dx = (wx - r.x) / RoomScale;
  const dz = (wz - r.z) / RoomScale;
  return [dx * Math.cos(a) + dz * Math.sin(a), -dx * Math.sin(a) + dz * Math.cos(a)];
}

export function predict(input, settings = {}) {
  const s = { ...DEFAULT_SETTINGS, ...settings, unlocks: { ...DEFAULT_SETTINGS.unlocks, ...(settings.unlocks || {}) } };
  const { seed, warnings } = normalizeSeed(input);
  if (seed === '') return { seed, empty: true, warnings: ['An empty seed makes the game use its clock as the seed.'] };

  const layout = generateLayout(seed);
  const rolls = initNewGameRolls(seed);
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const sim = simulate(seed, {
    difficulty: DIFFICULTIES.indexOf(s.difficulty),
    otherFactors: s.difficulty === 'esoteric' && s.otherFactors !== null ? s.otherFactors : undefined,
    aggressiveNPCs: s.difficulty === 'esoteric' && s.aggressiveNPCs !== null ? s.aggressiveNPCs : undefined,
    intro: s.intro,
    debugMode: s.debugMode,
    unlocks: s.unlocks,
  });
  const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  const { G, T, $ } = { ...sim.game, $: sim.game.$ };
  const B = sim.B;

  // hand-placed (forced) room names by grid tile, from the layout port
  const forcedAt = new Map(layout.tiles.filter((t) => t.name).map((t) => [`${t.x},${t.y}`, t.name]));
  const before = sim.rt.beforeOverlap;
  const movedByOverlap = (r) => {
    const b = before && before.get(r);
    return !!b && (b.x !== r.x || b.z !== r.z || ((b.angle - r.angle) % 360 + 360) % 360 !== 0);
  };

  const rooms = [];
  const byObj = new Map();
  let order = 0;
  for (let r = $.first(T.rooms); r; r = $.next(r)) {
    const tpl = r.roomtemplate;
    const gx = r.x / 8;
    const gy = r.z / 8;
    const onGrid = r.y === 0 && Number.isInteger(gx) && Number.isInteger(gy) && gx >= 1 && gx <= 19 && gy >= 1 && gy <= 20 && tpl.name !== 'dimension_106';
    const placedName = onGrid ? forcedAt.get(`${gx},${gy}`) : null;
    const room = {
      order: order++,
      name: tpl.name,
      descr: roomTemplate(tpl.name)?.descr || '',
      shape: SHAPE_NAMES[tpl.shape],
      angle: ((r.angle % 360) + 360) % 360,
      onGrid,
      x: onGrid ? gx : null,
      y: onGrid ? gy : null,
      world: [r.x, r.y, r.z],
      zone: onGrid ? ZONE_NAMES[getZone(gy)] : null,
      createZone: r.zone,
      handPlaced: !!placedName || ['room2_checkpoint_lcz_hcz', 'room2_checkpoint_hcz_ez'].includes(tpl.name),
      random: onGrid && !placedName && !tpl.name.startsWith('room2_checkpoint'),
      // the overlap fix-up turned this room or swapped it with another
      movedByOverlap: movedByOverlap(r),
      events: [],
      items: [],
    };
    rooms.push(room);
    byObj.set(r, room);
  }
  for (let e = $.first(T.events); e; e = $.next(e)) {
    const room = byObj.get(e.room);
    if (room) room.events.push(EVENT_NAMES[e.eventid] || `event ${e.eventid}`);
  }
  let whiteKeyItem = null;
  for (let it = $.first(T.items); it; it = $.next(it)) {
    const room = it.__room && byObj.get(it.__room);
    if (room) room.items.push(it.name);
    if (it.name === 'White Key') whiteKeyItem = it;
  }

  // White Key: which room and which of its spots
  const keyRoomName = WHITE_KEY_ROOMS[rolls.key2SpawnRate];
  let whiteKey = { spawnRate: rolls.key2SpawnRate, room: keyRoomName, inMap: false };
  const spots = WHITE_KEY_SPOTS[keyRoomName] || [];
  let keyRoomObj = null;
  if (whiteKeyItem && whiteKeyItem.__room) keyRoomObj = whiteKeyItem.__room;
  else {
    for (let r = $.first(T.rooms); r; r = $.next(r)) if (r.roomtemplate.name === keyRoomName) { keyRoomObj = r; break; }
  }
  if (keyRoomObj) {
    const room = byObj.get(keyRoomObj);
    let spotIndex = 0;
    if (whiteKeyItem) {
      const wx = B.entityx(whiteKeyItem.collider, 1);
      const wz = B.entityz(whiteKeyItem.collider, 1);
      const [lx, lz] = roomLocal(keyRoomObj, wx, wz);
      let best = Infinity;
      spots.forEach((sp, i) => {
        const d = Math.hypot(sp.pos[0] - lx, sp.pos[2] - lz);
        if (d < best) {
          best = d;
          spotIndex = i;
        }
      });
    }
    whiteKey = {
      ...whiteKey,
      inMap: true,
      roomOrder: room.order,
      x: room.x,
      y: room.y,
      angle: room.angle,
      spotIndex,
      spots: spots.map((sp) => ({ pos: sp.pos, level: sp.level, text: sp.text })),
      text: spots[spotIndex]?.text || '',
      spawnsLater: keyRoomName === 'room2_storage',
    };
  }

  let timer = null;
  for (let n = $.first(T.npcs); n; n = $.next(n)) if (n.npctype === 7) timer = n.state2;

  let forest = null;
  for (let r = $.first(T.rooms); r; r = $.next(r)) {
    if (r.fr) forest = { room: r.roomtemplate.name, grid: Array.from(r.fr.grid.slice(0, 100)) };
  }

  const tilesShown = rooms.filter((r) => r.onGrid);
  return {
    seed,
    seedNumber: generateSeedNumber(seed),
    warnings,
    settings: s,
    gridSize: MAP_GRID_SIZE,
    rooms,
    tiles: tilesShown,
    startRoom: s.intro ? 'cont1_173_intro' : 'cont1_173',
    whiteKey,
    scp005: { variant: rolls.chance005, text: SCP005_VARIANTS[rolls.chance005] },
    codes: rolls.codes,
    unplaced: layout.unplaced,
    timer106: timer === null ? null : { ticks: timer, seconds: timer / 70 },
    forest,
    stats: { ms: Math.round(ms), rooms: rooms.length, gridRooms: tilesShown.length, random: tilesShown.filter((r) => r.random).length },
  };
}
