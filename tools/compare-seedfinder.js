// Compares src/layout.js against NTF307/seed's seedfinder.py on many random seeds.
//
//   node tools/compare-seedfinder.js [count] [path/to/seedfinder.py]
//
// Needs Python 3 on PATH. seedfinder.py defaults to upstream/ntf307-seed/seedfinder.py.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generateLayout, initNewGameRolls, WHITE_KEY_ROOMS } from '../src/layout.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const count = Number(process.argv[2] || 10000);
const oraclePath = path.resolve(process.argv[3] || path.join(root, 'upstream', 'ntf307-seed', 'seedfinder.py'));

// Deterministic seed list: printable ASCII strings of 1..15 characters plus numbers
// (the game uses MilliSecs() as the seed when the box is left empty).
function makeSeeds(n) {
  let s = 0x2545f491;
  const next = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  const seeds = new Set();
  const fixed = ['a', 'NIL', 'NO', 'd9341', '5CP_I73', 'DONTBLINK', 'CRUNCH', 'die', 'HTAED', 'rustledjim',
    'larry', 'JORGE', 'dirtymetal', 'whatpumpkin', '0', '1', '123456789012345', 'zzzzzzzzzzzzzzz'];
  for (const f of fixed) seeds.add(f);
  while (seeds.size < n) {
    const r = next();
    if (r < 0.25) {
      seeds.add(String(Math.floor(next() * 2147483647)));
    } else {
      const len = 1 + Math.floor(next() * 15);
      let str = '';
      for (let i = 0; i < len; i++) str += String.fromCharCode(33 + Math.floor(next() * 94));
      seeds.add(str);
    }
  }
  return [...seeds].slice(0, n);
}

const GLYPH = ['1', '2', 'c', '3', '4'];
const CHECKPOINT_NAMES = {
  room2_checkpoint_lcz_hcz: 'checkpoint_lcz_hcz',
  room2_checkpoint_hcz_ez: 'checkpoint_hcz_ez',
};

function jsTiles(seed) {
  const lay = generateLayout(seed, { checkBounds: true });
  const tiles = lay.tiles
    .map((t) => [t.x, t.y, t.name ? CHECKPOINT_NAMES[t.name] || t.name : GLYPH[t.shape]])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { tiles, key2: initNewGameRolls(seed).key2SpawnRate };
}

const seeds = makeSeeds(count);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seedcmp-'));
const seedsFile = path.join(tmp, 'seeds.json');
const outFile = path.join(tmp, 'oracle.json');
fs.writeFileSync(seedsFile, JSON.stringify(seeds));

const t0 = Date.now();
execFileSync('python', ['-I', path.join(here, 'seedfinder_oracle.py'), oraclePath, seedsFile, outFile], {
  stdio: 'inherit',
});
const t1 = Date.now();
const oracle = JSON.parse(fs.readFileSync(outFile, 'utf8'));
fs.rmSync(tmp, { recursive: true, force: true });

let mismatches = 0;
const examples = [];
const t2 = Date.now();
for (const o of oracle) {
  const mine = jsTiles(o.seed);
  const a = JSON.stringify(mine.tiles);
  const b = JSON.stringify(o.tiles);
  if (a !== b || mine.key2 !== o.key2) {
    mismatches++;
    if (examples.length < 10) examples.push({ seed: o.seed, key2: [mine.key2, o.key2] });
  }
}
const t3 = Date.now();

console.log(`seeds compared: ${oracle.length}`);
console.log(`mismatches:     ${mismatches}`);
console.log(`python: ${t1 - t0} ms, js: ${t3 - t2} ms`);
if (examples.length) console.log('first mismatches:', JSON.stringify(examples, null, 1));
console.log(`white key rooms checked against: ${Object.values(WHITE_KEY_ROOMS).join(', ')}`);
process.exitCode = mismatches ? 1 : 0;
