// Compares a parsed save (src/save.js) with the prediction for its seed (src/generator.js).
// Only fields the generator claims to predict are compared.

import { generate, OFF_GRID_ROOMS } from './generator.js';
import { ROOM_TEMPLATES } from './data/rooms.js';
import { SHAPE_NAMES, MAP_GRID_SIZE } from './layout.js';

const G = MAP_GRID_SIZE;

export function compareSave(save) {
  const checks = [];
  const add = (what, expected, actual, extra = {}) =>
    checks.push({ what, expected, actual, ok: JSON.stringify(expected) === JSON.stringify(actual), ...extra });

  if (save.isCustomMap) {
    return { seed: null, checks, skipped: 'custom map, not a seed' };
  }
  const pred = generate(save.seed);
  const introEnabled = save.rooms.some((r) => r.name === 'cont1_173_intro');

  // InitNewGame() rolls
  add('KEY2_SPAWNRATE', pred.whiteKey.spawnRate, save.key2SpawnRate);
  add('I_005\\ChanceToSpawn', pred.scp005.variant, save.chance005);
  add('CODE_DR_MAYNARD', pred.codes.drMaynard, save.codes.drMaynard);
  add('CODE_CMR', pred.codes.cmr, save.codes.cmr);
  add('CODE_MAINTENANCE_TUNNELS', pred.codes.maintenanceTunnels, save.codes.maintenanceTunnels);
  add('CODE_DR_GEARS', pred.codes.drGears, save.codes.drGears);
  add('I_Zone\\Transition', pred.transition, save.transition);

  // Grid occupancy (CreateMap() clamps every cell to 0/1 before the save writes it).
  const predicted = new Array((G + 1) ** 2).fill(0);
  for (const t of pred.tiles) predicted[t.x + t.y * G] = 1;
  const gridDiff = [];
  for (let i = 0; i < predicted.length; i++) {
    if (predicted[i] !== Math.min(save.grid[i], 1)) gridDiff.push({ x: i % G, y: Math.floor(i / G), expected: predicted[i], actual: save.grid[i] });
  }
  checks.push({ what: 'grid occupancy', ok: gridDiff.length === 0, detail: gridDiff.slice(0, 10), count: gridDiff.length });

  // Rooms, in creation order: grid rooms first, then the off-grid rooms.
  const offGrid = OFF_GRID_ROOMS.filter((o) => !o.introOnly || introEnabled).map((o) => o.name);
  const expectedCount = pred.tiles.length + offGrid.length;
  add('room count', expectedCount, save.rooms.length);

  const roomRows = [];
  pred.tiles.forEach((t, i) => {
    const s = save.rooms[i];
    if (!s) return;
    const tpl = ROOM_TEMPLATES[s.templateId];
    const row = { i, x: t.x, y: t.y, predictedName: t.name, savedName: s.name, problems: [] };
    const sx = s.x / 8;
    const sz = s.z / 8;
    if (sx !== t.x || sz !== t.y || s.y !== 0) row.problems.push(`position: expected grid ${t.x},${t.y}, save has ${sx},${sz} (y ${s.y})`);
    if (tpl && SHAPE_NAMES[tpl.shape] !== t.shape) row.problems.push(`shape: expected ${t.shape}, save has ${SHAPE_NAMES[tpl.shape]}`);
    if (t.name && t.name !== s.name) row.problems.push(`room: expected ${t.name}, save has ${s.name}`);
    if (t.angle !== null && t.angle !== s.angle) row.problems.push(`angle: expected ${t.angle}, save has ${s.angle}`);
    if (t.createZone !== s.zone) row.problems.push(`zone: expected ${t.createZone}, save has ${s.zone}`);
    row.angleChecked = t.angle !== null;
    row.savedAngle = s.angle;
    roomRows.push(row);
  });
  offGrid.forEach((name, k) => {
    const s = save.rooms[pred.tiles.length + k];
    const row = { i: pred.tiles.length + k, predictedName: name, savedName: s?.name, problems: [] };
    if (!s || s.name !== name) row.problems.push(`room: expected ${name}, save has ${s?.name}`);
    roomRows.push(row);
  });

  const bad = roomRows.filter((r) => r.problems.length);
  checks.push({
    what: 'rooms (position, shape, hand-placed name, predicted angle, zone)',
    ok: bad.length === 0,
    count: bad.length,
    detail: bad.slice(0, 20),
  });

  const named = roomRows.filter((r) => r.predictedName).length;
  const anglesChecked = roomRows.filter((r) => r.angleChecked).length;
  return {
    seed: save.seed,
    version: save.version,
    difficulty: save.difficultyLabel,
    introEnabled,
    usedConsole: save.usedConsole,
    checks,
    ok: checks.every((c) => c.ok),
    stats: { rooms: save.rooms.length, gridRooms: pred.tiles.length, named, anglesChecked },
  };
}
