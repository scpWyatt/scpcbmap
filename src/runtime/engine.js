// Minimal Blitz3D scene graph: entity handles, hierarchy, transforms, simple meshes.
// Altered port of logic from Blitz3D's blitz3d/entity.cpp and bbruntime/bbblitz3d.cpp,
// Copyright (c) 2013 Blitz Research Ltd, zlib/libpng licence: see licenses/blitz3d-zlib.txt. Rendering, collisions and
// animation are not emulated: the map generator only needs transforms.

import * as g from './geom.js';

const DTOR = Math.PI / 180;
const RTOD = 180 / Math.PI;

export class Engine {
  constructor() {
    this.next = 1;
    this.ents = new Map();
    this.surfs = new Map();
    this.tformed = g.vec();
  }

  handle() {
    return this.next++;
  }

  // ---------------------------------------------------------------- entities
  create(kind, parent = 0) {
    const id = this.handle();
    const e = {
      id,
      kind,
      parent: null,
      children: [],
      pos: g.vec(),
      rot: g.quat(),
      scl: g.vec(1, 1, 1),
      name: '',
      hidden: false,
      surfaces: kind === 'mesh' ? [] : null,
      wt: null,
    };
    this.ents.set(id, e);
    if (parent) this.setParent(e, this.get(parent), false);
    return id;
  }

  get(id) {
    if (!id) return null;
    const e = this.ents.get(id);
    if (!e) throw new Error(`Entity ${id} does not exist`);
    return e;
  }

  has(id) {
    return this.ents.has(id);
  }

  copy(id, parent = 0) {
    const src = this.get(id);
    const clone = (s, p) => {
      const nid = this.handle();
      const c = {
        ...s,
        id: nid,
        parent: null,
        children: [],
        pos: { ...s.pos },
        rot: { w: s.rot.w, v: { ...s.rot.v } },
        scl: { ...s.scl },
        surfaces: s.surfaces ? s.surfaces.slice() : null,
        wt: null,
      };
      this.ents.set(nid, c);
      if (p) {
        c.parent = p;
        p.children.push(c);
      }
      for (const ch of s.children) clone(ch, c);
      return c;
    };
    const c = clone(src, null);
    if (parent) this.setParent(c, this.get(parent), false);
    return c.id;
  }

  free(id) {
    const e = this.ents.get(id);
    if (!e) return;
    if (e.parent) e.parent.children.splice(e.parent.children.indexOf(e), 1);
    const kill = (x) => {
      this.ents.delete(x.id);
      for (const c of x.children) kill(c);
    };
    kill(e);
  }

  setParent(e, p, global) {
    if (e.parent === p) return;
    const world = global ? this.worldTform(e) : null;
    if (e.parent) e.parent.children.splice(e.parent.children.indexOf(e), 1);
    e.parent = p || null;
    if (p) p.children.push(e);
    this.inv(e, true);
    if (global) this.setWorldTform(e, world);
  }

  // Blitz3D invalidateWorld(): world transforms are cached until the entity or an
  // ancestor changes.
  inv(e, force = false) {
    if (e.wt === null && !force) return;
    e.wt = null;
    for (const c of e.children) this.inv(c, force);
  }

  localTform(e) {
    const m = g.quatMatrix(e.rot);
    return g.tform(g.mat(g.vmul(m.i, e.scl.x), g.vmul(m.j, e.scl.y), g.vmul(m.k, e.scl.z)), e.pos);
  }

  worldTform(e) {
    if (!e.wt) {
      const l = this.localTform(e);
      e.wt = e.parent ? g.tmul(this.worldTform(e.parent), l) : l;
    }
    return e.wt;
  }

  worldRot(e) {
    return e.parent ? g.qmul(this.worldRot(e.parent), e.rot) : e.rot;
  }

  worldScale(e) {
    return e.parent ? g.vmulv(this.worldScale(e.parent), e.scl) : e.scl;
  }

  setWorldTform(e, t) {
    const l = e.parent ? g.tmul(g.tinv(this.worldTform(e.parent)), t) : t;
    e.pos = l.v;
    e.scl = g.vec(g.vlen(l.m.i), g.vlen(l.m.j), g.vlen(l.m.k));
    e.rot = g.matrixQuat(l.m);
    this.inv(e);
  }

  position(id, x, y, z, global) {
    const e = this.get(id);
    const v = g.vec(x, y, z);
    e.pos = global && e.parent ? g.tmulv(g.tinv(this.worldTform(e.parent)), v) : v;
    this.inv(e);
  }

  translate(id, x, y, z, global) {
    const e = this.get(id);
    if (global) {
      const w = this.worldTform(e).v;
      this.position(id, w.x + x, w.y + y, w.z + z, true);
    } else {
      e.pos = g.vadd(e.pos, g.vec(x, y, z));
      this.inv(e);
    }
  }

  move(id, x, y, z) {
    const e = this.get(id);
    e.pos = g.vadd(e.pos, g.mvec(g.quatMatrix(e.rot), g.vec(x, y, z)));
    this.inv(e);
  }

  rotate(id, p, y, r, global) {
    const e = this.get(id);
    const q = g.rotationQuat(p * DTOR, y * DTOR, r * DTOR);
    e.rot = g.qnorm(global && e.parent ? g.qmul(g.qneg(this.worldRot(e.parent)), q) : q);
    this.inv(e);
  }

  turn(id, p, y, r, global) {
    const e = this.get(id);
    const q = g.rotationQuat(p * DTOR, y * DTOR, r * DTOR);
    if (global) {
      const w = g.qmul(q, this.worldRot(e));
      e.rot = g.qnorm(e.parent ? g.qmul(g.qneg(this.worldRot(e.parent)), w) : w);
    } else e.rot = g.qnorm(g.qmul(e.rot, q));
    this.inv(e);
  }

  scale(id, x, y, z, global) {
    const e = this.get(id);
    const v = g.vec(x, y, z);
    e.scl = global && e.parent ? g.vdivv(v, this.worldScale(e.parent)) : v;
    this.inv(e);
  }

  point(id, target, roll) {
    const e = this.get(id);
    const v = g.vsub(this.worldTform(this.get(target)).v, this.worldTform(e).v);
    const q = g.rotationQuat(g.vpitch(v), g.vyaw(v), roll * DTOR);
    e.rot = g.qnorm(e.parent ? g.qmul(g.qneg(this.worldRot(e.parent)), q) : q);
    this.inv(e);
  }

  x(id, global) {
    const e = this.get(id);
    return Math.fround(global ? this.worldTform(e).v.x : e.pos.x);
  }
  y(id, global) {
    const e = this.get(id);
    return Math.fround(global ? this.worldTform(e).v.y : e.pos.y);
  }
  z(id, global) {
    const e = this.get(id);
    return Math.fround(global ? this.worldTform(e).v.z : e.pos.z);
  }
  pitch(id, global) {
    const e = this.get(id);
    return Math.fround(g.quatPitch(global ? this.worldRot(e) : e.rot) * RTOD);
  }
  yaw(id, global) {
    const e = this.get(id);
    return Math.fround(g.quatYaw(global ? this.worldRot(e) : e.rot) * RTOD);
  }
  roll(id, global) {
    const e = this.get(id);
    return Math.fround(g.quatRoll(global ? this.worldRot(e) : e.rot) * RTOD);
  }
  scaleX(id, global) {
    const e = this.get(id);
    return Math.fround(global ? this.worldScale(e).x : e.scl.x);
  }
  scaleY(id, global) {
    const e = this.get(id);
    return Math.fround(global ? this.worldScale(e).y : e.scl.y);
  }
  scaleZ(id, global) {
    const e = this.get(id);
    return Math.fround(global ? this.worldScale(e).z : e.scl.z);
  }

  tformPoint(x, y, z, src, dst) {
    let v = g.vec(x, y, z);
    if (src) v = g.tmulv(this.worldTform(this.get(src)), v);
    if (dst) v = g.tmulv(g.tinv(this.worldTform(this.get(dst))), v);
    this.tformed = v;
  }

  tformVector(x, y, z, src, dst) {
    let v = g.vec(x, y, z);
    if (src) v = g.mvec(this.worldTform(this.get(src)).m, v);
    if (dst) v = g.mvec(g.minv(this.worldTform(this.get(dst)).m), v);
    this.tformed = v;
  }

  distanceSquared(a, b) {
    const pa = this.worldTform(this.get(a)).v;
    const pb = this.worldTform(this.get(b)).v;
    const d = g.vsub(pa, pb);
    return Math.fround(g.vdot(d, d));
  }

  child(id, index) {
    const e = this.get(id);
    const c = e.children[index - 1];
    return c ? c.id : 0;
  }

  countChildren(id) {
    return this.get(id).children.length;
  }

  findChild(id, name) {
    const lower = name.toLowerCase();
    const search = (e) => {
      for (const c of e.children) {
        if (c.name.toLowerCase() === lower) return c.id;
        const r = search(c);
        if (r) return r;
      }
      return 0;
    };
    return search(this.get(id));
  }

  // ---------------------------------------------------------------- meshes
  createSurface(meshId) {
    const sid = this.handle();
    const s = { id: sid, verts: [], tris: 0 };
    this.surfs.set(sid, s);
    const m = this.get(meshId);
    if (!m.surfaces) m.surfaces = [];
    m.surfaces.push(sid);
    return sid;
  }

  surf(id) {
    const s = this.surfs.get(id);
    if (!s) throw new Error(`Surface ${id} does not exist`);
    return s;
  }

  addVertex(sid, x, y, z) {
    const s = this.surf(sid);
    s.verts.push(Math.fround(x), Math.fround(y), Math.fround(z));
    return s.verts.length / 3 - 1;
  }

  meshBounds(id) {
    const e = this.get(id);
    let min = [Infinity, Infinity, Infinity];
    let max = [-Infinity, -Infinity, -Infinity];
    if (e.bounds) return e.bounds;
    for (const sid of e.surfaces || []) {
      const v = this.surf(sid).verts;
      for (let i = 0; i < v.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          if (v[i + k] < min[k]) min[k] = v[i + k];
          if (v[i + k] > max[k]) max[k] = v[i + k];
        }
      }
    }
    if (min[0] === Infinity) {
      min = [0, 0, 0];
      max = [0, 0, 0];
    }
    return { min, max };
  }
}
