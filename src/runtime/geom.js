// Altered port (to JavaScript) of the parts of Blitz3D's blitz3d/geom.h used for entity
// transforms. Copyright (c) 2013 Blitz Research Ltd, zlib/libpng licence: see
// licenses/blitz3d-zlib.txt. This is not the original software. Computed in double precision;
// results feed positions only, never the random number stream.

export const vec = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const vadd = (a, b) => vec(a.x + b.x, a.y + b.y, a.z + b.z);
export const vsub = (a, b) => vec(a.x - b.x, a.y - b.y, a.z - b.z);
export const vmul = (a, s) => vec(a.x * s, a.y * s, a.z * s);
export const vmulv = (a, b) => vec(a.x * b.x, a.y * b.y, a.z * b.z);
export const vdivv = (a, b) => vec(a.x / b.x, a.y / b.y, a.z / b.z);
export const vneg = (a) => vec(-a.x, -a.y, -a.z);
export const vdot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const vcross = (a, b) => vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const vlen = (a) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const vnorm = (a) => {
  const l = vlen(a);
  return vec(a.x / l, a.y / l, a.z / l);
};
export const vyaw = (a) => -Math.atan2(a.x, a.z);
export const vpitch = (a) => -Math.atan2(a.y, Math.sqrt(a.x * a.x + a.z * a.z));

// Quat(w, v)
export const quat = (w = 1, v = vec()) => ({ w, v });
export const qneg = (q) => quat(q.w, vneg(q.v));
export const qmul = (a, b) => quat(a.w * b.w - vdot(a.v, b.v), vadd(vadd(vcross(b.v, a.v), vmul(b.v, a.w)), vmul(a.v, b.w)));
export const qlen = (q) => Math.sqrt(q.w * q.w + vdot(q.v, q.v));
export const qnorm = (q) => {
  const l = qlen(q);
  return quat(q.w / l, vmul(q.v, 1 / l));
};
export const pitchQuat = (p) => quat(Math.cos(p / -2), vec(Math.sin(p / -2), 0, 0));
export const yawQuat = (y) => quat(Math.cos(y / 2), vec(0, Math.sin(y / 2), 0));
export const rollQuat = (r) => quat(Math.cos(r / -2), vec(0, 0, Math.sin(r / -2)));
export const rotationQuat = (p, y, r) => qmul(qmul(yawQuat(y), pitchQuat(p)), rollQuat(r));

// Matrix with columns i, j, k
export const mat = (i, j, k) => ({ i, j, k });
export const identity = () => mat(vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1));
export function quatMatrix(q) {
  const { x, y, z } = q.v;
  const w = q.w;
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;
  return mat(vec(1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy)), vec(2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx)), vec(2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy)));
}
export const mvec = (m, q) =>
  vec(m.i.x * q.x + m.j.x * q.y + m.k.x * q.z, m.i.y * q.x + m.j.y * q.y + m.k.y * q.z, m.i.z * q.x + m.j.z * q.y + m.k.z * q.z);
export const mmul = (a, b) => mat(mvec(a, b.i), mvec(a, b.j), mvec(a, b.k));
export function minv(m) {
  const { i, j, k } = m;
  const det = i.x * (j.y * k.z - j.z * k.y) - i.y * (j.x * k.z - j.z * k.x) + i.z * (j.x * k.y - j.y * k.x);
  const t = 1 / det;
  return mat(
    vec(t * (j.y * k.z - j.z * k.y), -t * (i.y * k.z - i.z * k.y), t * (i.y * j.z - i.z * j.y)),
    vec(-t * (j.x * k.z - j.z * k.x), t * (i.x * k.z - i.z * k.x), -t * (i.x * j.z - i.z * j.x)),
    vec(t * (j.x * k.y - j.y * k.x), -t * (i.x * k.y - i.y * k.x), t * (i.x * j.y - i.y * j.x)),
  );
}
function orthogonalize(m) {
  const k = vnorm(m.k);
  const i = vnorm(vcross(m.j, k));
  const j = vcross(k, i);
  return mat(i, j, k);
}
export function matrixQuat(p) {
  const m = orthogonalize(p);
  let t = m.i.x + m.j.y + m.k.z;
  let w;
  let x;
  let y;
  let z;
  const EPS = 0.000001;
  if (t > EPS) {
    t = Math.sqrt(t + 1) * 2;
    x = (m.k.y - m.j.z) / t;
    y = (m.i.z - m.k.x) / t;
    z = (m.j.x - m.i.y) / t;
    w = t / 4;
  } else if (m.i.x > m.j.y && m.i.x > m.k.z) {
    t = Math.sqrt(m.i.x - m.j.y - m.k.z + 1) * 2;
    x = t / 4;
    y = (m.j.x + m.i.y) / t;
    z = (m.i.z + m.k.x) / t;
    w = (m.k.y - m.j.z) / t;
  } else if (m.j.y > m.k.z) {
    t = Math.sqrt(m.j.y - m.k.z - m.i.x + 1) * 2;
    x = (m.j.x + m.i.y) / t;
    y = t / 4;
    z = (m.k.y + m.j.z) / t;
    w = (m.i.z - m.k.x) / t;
  } else {
    t = Math.sqrt(m.k.z - m.j.y - m.i.x + 1) * 2;
    x = (m.i.z + m.k.x) / t;
    y = (m.k.y + m.j.z) / t;
    z = t / 4;
    w = (m.j.x - m.i.y) / t;
  }
  return quat(w, vec(x, y, z));
}
export const quatPitch = (q) => vpitch(quatMatrix(q).k);
export const quatYaw = (q) => vyaw(quatMatrix(q).k);
export const quatRoll = (q) => {
  const m = quatMatrix(q);
  return Math.atan2(m.i.y, m.j.y);
};

// Transform { m, v }
export const tform = (m = identity(), v = vec()) => ({ m, v });
export const tmulv = (t, q) => vadd(mvec(t.m, q), t.v);
export const tmul = (a, b) => tform(mmul(a.m, b.m), vadd(mvec(a.m, b.v), a.v));
export const tinv = (t) => {
  const m = minv(t.m);
  return tform(m, mvec(m, vneg(t.v)));
};
