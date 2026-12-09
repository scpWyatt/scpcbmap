// Finds seeds that exercise edge cases of the layout generator, to ask for real saves.
//
//   node tools/find-test-seeds.js [count]
//
// Reports seeds where:
//  - float32 vs exact maths in SetRoom() put a hand-placed room on a different tile
//  - grid row 14 has a non-checkpoint room (counted as HCZ, created with Zone 1)
//  - a hand-placed room could not be placed (SetRoom() returned False)

import { generateLayout, initNewGameRolls } from '../src/layout.js';

const count = Number(process.argv[2] || 20000);
const words = ['apple', 'tiger', 'frog', 'moon', 'cake', 'lamp', 'rock', 'snow', 'fish', 'wolf', 'pear', 'star'];
const seeds = [];
for (let i = 0; seeds.length < count; i++) {
  seeds.push(words[i % words.length] + Math.floor(i / words.length));
}

const placement = (lay) =>
  lay.tiles
    .filter((t) => t.name)
    .map((t) => `${t.name}@${t.x},${t.y}`)
    .sort()
    .join(' ');

const stats = { f32Differs: [], row14: [], row14Forced: [], unplaced: [], unplacedNames: {} };
for (const seed of seeds) {
  const a = generateLayout(seed);
  const b = generateLayout(seed, { exactSetRoom: true });
  if (placement(a) !== placement(b)) stats.f32Differs.push(seed);
  const r14 = a.tiles.filter((t) => t.y === 14 && !t.checkpoint);
  if (r14.length) stats.row14.push(seed);
  if (r14.some((t) => t.forced)) stats.row14Forced.push(seed);
  if (a.unplaced.length) {
    stats.unplaced.push(seed);
    for (const n of a.unplaced) stats.unplacedNames[n] = (stats.unplacedNames[n] || 0) + 1;
  }
}

const pct = (n) => ((100 * n) / seeds.length).toFixed(1) + '%';
console.log(`seeds: ${seeds.length}`);
console.log(`float32 vs exact SetRoom differ: ${stats.f32Differs.length} (${pct(stats.f32Differs.length)})`, stats.f32Differs.slice(0, 8));
console.log(`non-checkpoint room on row 14:    ${stats.row14.length} (${pct(stats.row14.length)})`, stats.row14.slice(0, 8));
console.log(`  ...with a hand-placed room:     ${stats.row14Forced.length}`, stats.row14Forced.slice(0, 8));
console.log(`some hand-placed room unplaced:   ${stats.unplaced.length} (${pct(stats.unplaced.length)})`, stats.unplaced.slice(0, 8));
console.log('unplaced room counts:', stats.unplacedNames);

const pick = process.argv.slice(3);
for (const seed of pick) {
  const lay = generateLayout(seed);
  const rolls = initNewGameRolls(seed);
  console.log(seed, {
    key2: rolls.key2SpawnRate,
    chance005: rolls.chance005,
    codes: rolls.codes,
    unplaced: lay.unplaced,
    row14: lay.tiles.filter((t) => t.y === 14 && !t.checkpoint).map((t) => `${t.name || 'filler'}@${t.x}`),
  });
}
