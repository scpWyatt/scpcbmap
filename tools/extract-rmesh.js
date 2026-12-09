// Extracts what the map generator needs from each room template's .rmesh file into
// src/data/rmesh.js, following LoadRMesh() and CalculateRoomTemplateExtents() in
// Source Code/Map_Core.bb and GetMeshExtents() in Math_Core.bb:
//  - the drawn mesh's bounding box, in full and limited to |y| <= 1590
//  - every point entity (lights, spotlights, save screens, waypoints, props, sound
//    emitters, reflection probes) in file order, with values converted as LoadRMesh does
//
//   node tools/extract-rmesh.js [path/to/scpcb-ue-my checkout]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOM_TEMPLATES } from '../src/data/rooms.js';
import { ti, atoi } from '../src/runtime/core.js';

const F = Math.fround;
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const game = path.resolve(process.argv[2] || path.join(root, 'upstream', 'scpcb-ue'));

const mapCore = fs.readFileSync(path.join(game, 'Source Code', 'Deferred_Core.bb'), 'latin1');
const constOf = (name) => {
  const m = new RegExp(`\\b${name}%?\\s*=\\s*(\\d+)`, 'i').exec(mapCore);
  if (!m) throw new Error('constant not found: ' + name);
  return Number(m[1]);
};
const DEFERRED_LIGHT_POINT = constOf('DEFERRED_LIGHT_POINT');
const DEFERRED_LIGHT_SPOT = constOf('DEFERRED_LIGHT_SPOT');
const RoomScale = F(8.0 / 2048.0);
const LightRangeScale = F(RoomScale * F(1.3));

// INI_Core.bb Piece$()
function piece(s, entry, ch = ' ') {
  while (s.includes(ch + ch)) s = s.split(ch + ch).join(ch);
  for (let n = 1; n <= entry - 1; n++) {
    const p = s.indexOf(ch) + 1;
    s = s.slice(p);
  }
  const p = s.indexOf(ch) + 1;
  return p < 1 ? s : s.slice(0, p - 1);
}

class Reader {
  constructor(buf) {
    this.b = buf;
    this.dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    this.p = 0;
  }
  byte() {
    return this.b[this.p++];
  }
  int() {
    const v = this.dv.getInt32(this.p, true);
    this.p += 4;
    return v;
  }
  float() {
    const v = this.dv.getFloat32(this.p, true);
    this.p += 4;
    return v;
  }
  str() {
    const n = this.int();
    const s = this.b.subarray(this.p, this.p + n).toString('latin1');
    this.p += n;
    return s;
  }
}

function extract(file) {
  const r = new Reader(fs.readFileSync(file));
  const header = r.str();
  const version = header === 'RoomMesh' ? 1 : header === 'RoomMesh2' ? 2 : 0;
  if (!version) throw new Error(`${file}: not an rmesh (${header})`);

  // drawn meshes: their vertices make up GetChild(OBJ, 2)
  const verts = [];
  const count = r.int();
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < 2; j++) {
      const t = r.byte();
      if (t !== 0) r.str();
    }
    const nv = r.int();
    for (let j = 0; j < nv; j++) {
      verts.push(r.float(), r.float(), r.float());
      r.p += 16; // two sets of texture coordinates
      r.p += 3; // vertex colour
      if (version === 2) r.p += 12; // normal
    }
    const nt = r.int();
    r.p += nt * 12;
  }
  // invisible collision meshes
  const hidden = r.int();
  for (let i = 0; i < hidden; i++) {
    const nv = r.int();
    r.p += nv * 12;
    const nt = r.int();
    r.p += nt * 12;
  }

  const temps = [];
  const entities = r.int();
  for (let i = 0; i < entities; i++) {
    const kind = r.str();
    switch (kind) {
      case 'screen':
      case 'model':
        throw new Error(`${file}: unsupported point entity ${kind} (the game raises an error too)`);
      case 'save_screen': {
        const t = { type: 'tempscreens', x: F(r.float() * RoomScale), y: F(r.float() * RoomScale), z: F(r.float() * RoomScale) };
        r.str();
        t.pitch = r.float();
        t.yaw = r.float();
        t.roll = r.float();
        t.scalex = F(r.float() * RoomScale);
        t.scaley = F(r.float() * RoomScale);
        t.scalez = F(r.float() * RoomScale);
        t.imgpath = r.str();
        temps.push(t);
        break;
      }
      case 'waypoint':
        temps.push({ type: 'tempwaypoints', x: F(r.float() * RoomScale), y: F(r.float() * RoomScale), z: F(r.float() * RoomScale) });
        break;
      case 'light':
      case 'spotlight': {
        const t = { type: 'templights', x: F(r.float() * RoomScale), y: F(r.float() * RoomScale), z: F(r.float() * RoomScale) };
        t.ltype = kind === 'light' ? DEFERRED_LIGHT_POINT : DEFERRED_LIGHT_SPOT;
        t.range = F(r.float() * LightRangeScale);
        const color = r.str();
        const intensity = r.float();
        t.r = ti(F(atoi(piece(color, 1)) * intensity));
        t.g = ti(F(atoi(piece(color, 2)) * intensity));
        t.b = ti(F(atoi(piece(color, 3)) * intensity));
        t.hassprite = r.byte();
        t.spritescale = r.float();
        t.castshadows = r.byte();
        if (kind === 'spotlight') {
          t.pitch = r.float();
          t.yaw = r.float();
          t.outerconeangle = r.float();
        }
        t.scattering = r.float();
        r.p += 31 * 4;
        temps.push(t);
        break;
      }
      case 'soundemitter': {
        const t = { type: 'tempsoundemitters', x: F(r.float() * RoomScale), y: F(r.float() * RoomScale), z: F(r.float() * RoomScale) };
        t.id = r.int();
        t.range = r.float();
        temps.push(t);
        break;
      }
      case 'mesh': {
        const t = { type: 'tempprops', x: F(r.float() * RoomScale), y: F(r.float() * RoomScale), z: F(r.float() * RoomScale) };
        t.name = r.str() + '.b3d';
        t.pitch = r.float();
        t.yaw = r.float();
        t.roll = r.float();
        t.scalex = r.float();
        t.scaley = r.float();
        t.scalez = r.float();
        t.hascollision = r.byte();
        t.fx = r.int();
        t.texture = r.str();
        temps.push(t);
        break;
      }
      case 'reflectionprobe': {
        const nv = r.int();
        const pv = [];
        for (let j = 0; j < nv; j++) pv.push(r.float(), r.float(), r.float());
        const nt = r.int();
        r.p += nt * 12;
        const e = extents(pv, null);
        temps.push({ type: 'tempreflectionprobe', realtime: 0, size: 256, pitch: 0, yaw: 0, roll: 0, scalex: F(1.05), scaley: F(1.08), scalez: F(1.05), x: e.mid[0], y: e.mid[1], z: e.mid[2], minx: e.min[0], miny: e.min[1], minz: e.min[2], maxx: e.max[0], maxy: e.max[1], maxz: e.max[2] });
        break;
      }
      default:
        throw new Error(`${file}: unknown point entity ${kind}`);
    }
  }
  return { full: extents(verts, null), limited: extents(verts, 1590), temps };

  function extents(v, height) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < v.length; i += 3) {
      if (height !== null && Math.abs(v[i + 1]) > height) continue;
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], v[i + k]);
        max[k] = Math.max(max[k], v[i + k]);
      }
    }
    if (height === null && v.length === 0) {
      min.fill(0);
      max.fill(0);
    }
    return { min, max, mid: [0, 1, 2].map((k) => F(F(min[k] + max[k]) / 2)) };
  }
}

const out = {};
for (const t of ROOM_TEMPLATES) {
  const key = ('GFX\\Map\\' + t.mesh).toLowerCase();
  if (out[key]) continue;
  out[key] = extract(path.join(game, 'GFX', 'Map', t.mesh.replace(/\\/g, '/')));
}

// Shortest decimal that reads back as the same float32.
function f32s(x) {
  if (!Number.isFinite(x)) return x > 0 ? 'Infinity' : x < 0 ? '-Infinity' : 'NaN';
  for (let p = 1; p <= 17; p++) {
    const s = Number(x.toPrecision(p));
    if (Math.fround(s) === x) return String(s);
  }
  return String(x);
}
const enc = (v) => {
  if (typeof v === 'number') return f32s(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(enc).join(',') + ']';
  return '{' + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ':' + enc(x)).join(',') + '}';
};

// Compact layout: one array of field values per point entity, grouped by type, in file
// order. TempProps are left out: CreateProp() only builds scenery and never touches the
// random number generator, and they are 75% of the data.
const FIELDS = {
  templights: ['x', 'y', 'z', 'ltype', 'range', 'r', 'g', 'b', 'hassprite', 'spritescale', 'castshadows', 'pitch', 'yaw', 'outerconeangle', 'scattering'],
  tempscreens: ['x', 'y', 'z', 'pitch', 'yaw', 'roll', 'scalex', 'scaley', 'scalez', 'imgpath'],
  tempwaypoints: ['x', 'y', 'z'],
  tempsoundemitters: ['x', 'y', 'z', 'id', 'range'],
  tempreflectionprobe: ['realtime', 'size', 'pitch', 'yaw', 'roll', 'scalex', 'scaley', 'scalez', 'x', 'y', 'z', 'minx', 'miny', 'minz', 'maxx', 'maxy', 'maxz'],
};
const lines = [
  '// Generated by tools/extract-rmesh.js from the game\'s room meshes (GFX/Map/*.rmesh).',
  '// Do not edit. Licensed CC BY-SA 3.0 (derived from SCP:CB Ultimate Edition Reborn v2.2 Beta).',
  '// Key: RoomTemplate\\OBJPath, lowercased. full/limited: drawn-mesh extents [minX, minY, minZ,',
  '// maxX, maxY, maxZ] (limited: vertices with |y| <= 1590). Point entities per type, in file',
  '// order, values as LoadRMesh() stores them; field order in RMESH_FIELDS. TempProps omitted.',
  `export const RMESH_FIELDS = ${JSON.stringify(FIELDS)};`,
  'export const RMESH = {',
];
for (const [k, v] of Object.entries(out)) {
  const rec = { full: [...v.full.min, ...v.full.max], limited: [...v.limited.min, ...v.limited.max] };
  for (const [type, fields] of Object.entries(FIELDS)) {
    const list = v.temps.filter((t) => t.type === type).map((t) => fields.map((f) => t[f] ?? 0));
    if (list.length) rec[type] = list;
  }
  lines.push(`  ${JSON.stringify(k)}: ${enc(rec)},`);
}
lines.push('};', '');
fs.writeFileSync(path.join(root, 'src', 'data', 'rmesh.js'), lines.join('\n'));
console.log(`wrote src/data/rmesh.js: ${Object.keys(out).length} room meshes`);
