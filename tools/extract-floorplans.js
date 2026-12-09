// Extracts simple floor plans (walkable floors seen from above) of the rooms that can hold
// the White Key, for the small plan shown on the page. Floors are rasterised on a grid,
// classed by height, and merged into rectangles in room-local units.
//
//   node tools/extract-floorplans.js [path/to/scpcb-ue-my checkout]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOM_TEMPLATES } from '../src/data/rooms.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const game = path.resolve(process.argv[2] || path.join(root, 'upstream', 'scpcb-ue'));
const ROOMS = ['cont1_173', 'room2_closets', 'room2_gw_2', 'cont2c_066_1162_arc', 'cont2_1123', 'room2_storage'];
const CELL = 32;
// floor height classes
const level = (y) => (y < -150 ? 0 : y < 200 ? 1 : y < 600 ? 2 : 3);

function floors(file) {
  const buf = fs.readFileSync(file);
  let p = 0;
  const int = () => ((p += 4), buf.readInt32LE(p - 4));
  const flt = () => ((p += 4), buf.readFloatLE(p - 4));
  const str = () => {
    const n = int();
    p += n;
    return buf.toString('latin1', p - n, p);
  };
  const version = str() === 'RoomMesh2' ? 2 : 1;
  const tris = [];
  const count = int();
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < 2; j++) if (buf[p++]) str();
    const nv = int();
    const v = [];
    for (let j = 0; j < nv; j++) {
      v.push([flt(), flt(), flt()]);
      p += 16 + 3 + (version === 2 ? 12 : 0);
    }
    const nt = int();
    for (let j = 0; j < nt; j++) tris.push([v[int()], v[int()], v[int()]]);
  }
  // upward-facing (rmesh triangles are wound so that this sign faces up)
  return tris.filter(([a, b, c]) => {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const ny = uz * vx - ux * vz;
    const len = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
    return len > 0 && ny / len > 0.7 && (a[1] + b[1] + c[1]) / 3 < 1500;
  });
}

function plan(tris) {
  let minx = Infinity;
  let maxx = -Infinity;
  let minz = Infinity;
  let maxz = -Infinity;
  for (const t of tris)
    for (const [x, , z] of t) {
      minx = Math.min(minx, x);
      maxx = Math.max(maxx, x);
      minz = Math.min(minz, z);
      maxz = Math.max(maxz, z);
    }
  const W = Math.ceil((maxx - minx) / CELL);
  const H = Math.ceil((maxz - minz) / CELL);
  const cell = new Int8Array(W * H).fill(-1);
  const top = new Float32Array(W * H).fill(-Infinity);
  for (const [a, b, c] of tris) {
    const y = (a[1] + b[1] + c[1]) / 3;
    const P = [a, b, c].map((v) => [(v[0] - minx) / CELL, (v[2] - minz) / CELL]);
    const area = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(...P.map((q) => q[0]))));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(...P.map((q) => q[0]))));
    const z0 = Math.max(0, Math.floor(Math.min(...P.map((q) => q[1]))));
    const z1 = Math.min(H - 1, Math.ceil(Math.max(...P.map((q) => q[1]))));
    for (let zz = z0; zz <= z1; zz++)
      for (let xx = x0; xx <= x1; xx++) {
        const cx = xx + 0.5;
        const cz = zz + 0.5;
        const w0 = ((P[1][0] - cx) * (P[2][1] - cz) - (P[2][0] - cx) * (P[1][1] - cz)) / area;
        const w1 = ((P[2][0] - cx) * (P[0][1] - cz) - (P[0][0] - cx) * (P[2][1] - cz)) / area;
        if (w0 < 0 || w1 < 0 || 1 - w0 - w1 < 0) continue;
        const k = zz * W + xx;
        if (y > top[k]) {
          top[k] = y;
          cell[k] = level(y);
        }
      }
  }
  // merge runs per row, then identical runs on consecutive rows
  const rects = [];
  const open = new Map();
  for (let zz = 0; zz <= H; zz++) {
    const runs = [];
    if (zz < H) {
      let xx = 0;
      while (xx < W) {
        const l = cell[zz * W + xx];
        if (l < 0) {
          xx++;
          continue;
        }
        let e = xx;
        while (e + 1 < W && cell[zz * W + e + 1] === l) e++;
        runs.push([xx, e, l]);
        xx = e + 1;
      }
    }
    const keys = new Set(runs.map((r) => r.join(',')));
    for (const [k, r] of open) {
      if (!keys.has(k)) {
        rects.push(r);
        open.delete(k);
      }
    }
    for (const run of runs) {
      const k = run.join(',');
      if (open.has(k)) open.get(k)[3] = zz + 1;
      else open.set(k, [run[0], zz, run[1] + 1, zz + 1, run[2]]);
    }
  }
  return {
    cell: CELL,
    origin: [Math.round(minx), Math.round(minz)],
    size: [W, H],
    rects: rects.map(([x0, z0, x1, z1, l]) => [x0, z0, x1 - x0, z1 - z0, l]),
  };
}

const out = {};
for (const name of ROOMS) {
  const t = ROOM_TEMPLATES.find((r) => r.name === name);
  out[name] = plan(floors(path.join(game, 'GFX', 'Map', t.mesh.replace(/\\/g, '/'))));
}
fs.writeFileSync(
  path.join(root, 'src', 'data', 'floorplans.js'),
  [
    '// Generated by tools/extract-floorplans.js from the room meshes. Do not edit.',
    '// From SCP:CB Ultimate Edition Reborn v2.2 Beta, licensed CC BY-SA 3.0.',
    '// Per room: cell size and origin in room-local units; rects [x, z, w, h, level] in cells;',
    '// level 0 below ground, 1 ground, 2 raised (~384), 3 upper floor (~768).',
    `export const FLOORPLANS = ${JSON.stringify(out)};`,
    '',
  ].join('\n'),
);
for (const [k, v] of Object.entries(out)) console.log(k, v.size.join('x'), v.rects.length, 'rects');
