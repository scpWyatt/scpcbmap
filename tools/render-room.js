// Renders a room's .rmesh top-down to a PNG (colour = height), with optional markers.
// Development aid for describing places inside rooms.
//
//   node tools/render-room.js <room.rmesh> <out.png> [x,y,z,label ...]
//
// Marker coordinates are in rmesh units (the FillRoom() offsets before * RoomScale).

import fs from 'node:fs';
import zlib from 'node:zlib';

const [file, out, ...marks] = process.argv.slice(2);
const buf = fs.readFileSync(file);
let p = 0;
const int = () => {
  const v = buf.readInt32LE(p);
  p += 4;
  return v;
};
const flt = () => {
  const v = buf.readFloatLE(p);
  p += 4;
  return v;
};
const str = () => {
  const n = int();
  const s = buf.toString('latin1', p, p + n);
  p += n;
  return s;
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

let minx = Infinity;
let maxx = -Infinity;
let minz = Infinity;
let maxz = -Infinity;
let miny = Infinity;
let maxy = -Infinity;
for (const t of tris)
  for (const [x, y, z] of t) {
    minx = Math.min(minx, x);
    maxx = Math.max(maxx, x);
    minz = Math.min(minz, z);
    maxz = Math.max(maxz, z);
    miny = Math.min(miny, y);
    maxy = Math.max(maxy, y);
  }
const S = 8; // rmesh units per pixel
const WIND = Number(process.env.WIND || 1); // which triangle winding faces up
const W = Math.ceil((maxx - minx) / S) + 1;
const H = Math.ceil((maxz - minz) / S) + 1;
const img = new Uint8Array(W * H * 3).fill(20);
const zbuf = new Float32Array(W * H).fill(-Infinity);
// floors only (upward-facing), so walls and ceilings don't hide the layout
const floors = tris.filter(([a, b, c]) => {
  const ux = b[0] - a[0];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vz = c[2] - a[2];
  const uy = b[1] - a[1];
  const vy = c[1] - a[1];
  const ny = uz * vx - ux * vz;
  const len = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
  return len > 0 && (WIND * ny) / len > 0.7;
});
const px = (x) => (x - minx) / S;
const pz = (z) => H - 1 - (z - minz) / S; // +z up the image
for (const [a, b, c] of floors) {
  const y = (a[1] + b[1] + c[1]) / 3;
  if (y > 1500) continue; // skip ceilings
  const P = [a, b, c].map((v) => [px(v[0]), pz(v[2])]);
  const x0 = Math.max(0, Math.floor(Math.min(...P.map((q) => q[0]))));
  const x1 = Math.min(W - 1, Math.ceil(Math.max(...P.map((q) => q[0]))));
  const y0 = Math.max(0, Math.floor(Math.min(...P.map((q) => q[1]))));
  const y1 = Math.min(H - 1, Math.ceil(Math.max(...P.map((q) => q[1]))));
  const area = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]);
  if (Math.abs(area) < 1e-9) continue;
  const t = Math.max(0, Math.min(1, (y - miny) / 1200));
  const col = [Math.round(40 + 200 * t), Math.round(200 - 120 * t), Math.round(220 - 200 * t)];
  for (let yy = y0; yy <= y1; yy++)
    for (let xx = x0; xx <= x1; xx++) {
      const w0 = ((P[1][0] - xx) * (P[2][1] - yy) - (P[2][0] - xx) * (P[1][1] - yy)) / area;
      const w1 = ((P[2][0] - xx) * (P[0][1] - yy) - (P[0][0] - xx) * (P[2][1] - yy)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < -0.01 || w1 < -0.01 || w2 < -0.01) continue;
      const k = yy * W + xx;
      if (y < zbuf[k]) continue;
      zbuf[k] = y;
      img.set(col, k * 3);
    }
}
for (const m of marks) {
  const parts = m.split(',');
  const [x, , z] = parts.map(Number);
  const color = { r: [255, 40, 40], b: [80, 140, 255], g: [80, 255, 80], y: [255, 230, 0] }[parts[3] || 'r'];
  const cx = Math.round(px(x));
  const cy = Math.round(pz(z));
  for (let dy = -6; dy <= 6; dy++)
    for (let dx = -6; dx <= 6; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 7 || Math.abs(dx) + Math.abs(dy) < 4) continue;
      const xx = cx + dx;
      const yy = cy + dy;
      if (xx >= 0 && yy >= 0 && xx < W && yy < H) img.set(color, (yy * W + xx) * 3);
    }
}
// origin cross
for (let d = -10; d <= 10; d++) {
  for (const [xx, yy] of [[Math.round(px(0)) + d, Math.round(pz(0))], [Math.round(px(0)), Math.round(pz(0)) + d]])
    if (xx >= 0 && yy >= 0 && xx < W && yy < H) img.set([255, 255, 255], (yy * W + xx) * 3);
}
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W * 3 + 1)] = 0;
  Buffer.from(img.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1);
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32 ? zlib.crc32(td) : crc32(td));
  return Buffer.concat([len, td, crc]);
};
function crc32(b) {
  let c = ~0;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 2;
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`${out}: ${W}x${H}, x ${minx.toFixed(0)}..${maxx.toFixed(0)}, z ${minz.toFixed(0)}..${maxz.toFixed(0)}, y ${miny.toFixed(0)}..${maxy.toFixed(0)}`);
