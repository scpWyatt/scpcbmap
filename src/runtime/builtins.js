// Blitz3D / BlitzPRO built-in commands used by the generated game code.
// Anything that only draws, plays sound or talks to the GPU is a no-op that returns a
// valid handle where the game checks for one. Commands that can change control flow or
// the random number stream are implemented properly.

import { BlitzRandom, f32 } from '../blitz.js';
import { Engine } from './engine.js';
import { BlitzError, atoi, fstr } from './core.js';

const DTOR = Math.PI / 180;
const RTOD = 180 / Math.PI;

function parseIni(text) {
  const sections = new Map();
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    if (line.startsWith('[')) {
      const name = line.slice(1, line.indexOf(']') > 0 ? line.indexOf(']') : line.length).trim().toLowerCase();
      cur = sections.get(name) || new Map();
      sections.set(name, cur);
      continue;
    }
    const i = line.indexOf('=');
    if (i < 0 || !cur) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    if (!cur.has(key)) cur.set(key, line.slice(i + 1).trim());
  }
  return sections;
}

// vfs: { files: Map(lowercased path -> string|Uint8Array), exists: Set(lowercased path) }
export function createBuiltins({ vfs, retTypes, trace = null, millisecs = 0, pixelData = null }) {
  const eng = new Engine();
  const rng = new BlitzRandom();
  const norm = (p) => p.replace(/\//g, '\\').replace(/^\.\\/, '').toLowerCase();
  const fileExists = (p) => vfs.files.has(norm(p)) || vfs.fileSet.has(norm(p));
  const fileType = (p) => {
    const n = norm(p).replace(/\\+$/, '');
    if (vfs.files.has(n) || vfs.fileSet.has(n)) return 1;
    if (vfs.dirSet.has(n)) return 2;
    return 0;
  };
  const iniCache = new Map();
  const ini = (path) => {
    const key = norm(path);
    if (!iniCache.has(key)) {
      const f = vfs.files.get(key);
      iniCache.set(key, f === undefined ? null : parseIni(typeof f === 'string' ? f : new TextDecoder('latin1').decode(f)));
    }
    return iniCache.get(key);
  };
  const iniGet = (path, section, key) => {
    const data = ini(path);
    if (!data) return undefined;
    const s = data.get(section.toLowerCase());
    if (!s) return undefined;
    return s.get(key.toLowerCase());
  };
  const files = new Map();
  let nextFile = 1;
  const handle = () => eng.handle();
  const missing = new Map();
  const emptyReads = new Set();
  const maps = new Map();
  const textures = new Map();
  const buffers = new Map();
  let currentBuffer = 0;
  let colorRGB = [0, 0, 0];

  const B = {
    // ------------------------------------------------------------ random
    rand(a, b, site) {
      const v = rng.rand(a, b);
      if (trace) trace.push({ site, fn: 'Rand', args: [a, b], v, u: rng.last });
      return v;
    },
    rnd(a, b, site) {
      const v = rng.rnd(a, b);
      if (trace) trace.push({ site, fn: 'Rnd', args: [a, b], v, u: rng.last });
      return v;
    },
    seedrnd(s, site) {
      rng.seed(s);
      if (trace) trace.push({ site, fn: 'SeedRnd', args: [s] });
    },
    rndseed: () => rng.getState(),
    // ------------------------------------------------------------ maths
    sin: (x) => f32(Math.sin(x * DTOR)),
    cos: (x) => f32(Math.cos(x * DTOR)),
    tan: (x) => f32(Math.tan(x * DTOR)),
    asin: (x) => f32(Math.asin(x) * RTOD),
    acos: (x) => f32(Math.acos(x) * RTOD),
    atan: (x) => f32(Math.atan(x) * RTOD),
    atan2: (y, x) => f32(Math.atan2(y, x) * RTOD),
    sqr: (x) => f32(Math.sqrt(x)),
    floor: (x) => f32(Math.floor(x)),
    ceil: (x) => f32(Math.ceil(x)),
    exp: (x) => f32(Math.exp(x)),
    log: (x) => f32(Math.log(x)),
    log10: (x) => f32(Math.log10(x)),
    min: (a, b) => Math.min(a, b),
    max: (a, b) => Math.max(a, b),
    clamp: (v, lo, hi) => Math.min(Math.max(v, lo), hi),
    isnan: (x) => (Number.isNaN(x) ? 1 : 0),
    // ------------------------------------------------------------ strings
    len: (s) => [...s].length,
    left: (s, n) => [...s].slice(0, Math.max(0, n)).join(''),
    right: (s, n) => {
      const a = [...s];
      return n <= 0 ? '' : a.slice(Math.max(0, a.length - n)).join('');
    },
    mid: (s, start, count) => {
      const a = [...s];
      const o = Math.max(0, start - 1);
      return (count >= 0 ? a.slice(o, o + count) : a.slice(o)).join('');
    },
    instr: (s, find, from) => {
      const i = s.indexOf(find, Math.max(0, from - 1));
      return i < 0 ? 0 : i + 1;
    },
    lower: (s) => s.toLowerCase(),
    upper: (s) => s.toUpperCase(),
    trim: (s) => s.replace(/^[\x00-\x20\x7f]+|[\x00-\x20\x7f]+$/g, ''),
    replace: (s, from, to) => (from === '' ? s : s.split(from).join(to)),
    chr: (n) => String.fromCharCode(n & 255),
    asc: (s) => (s.length ? s.charCodeAt(0) & 255 : -1),
    hex: (n) => (n >>> 0).toString(16).toUpperCase().padStart(8, '0'),
    string: (s, n) => s.repeat(Math.max(0, n)),
    lset: (s, n) => (s + ' '.repeat(Math.max(0, n))).slice(0, n),
    rset: (s, n) => (' '.repeat(Math.max(0, n)) + s).slice(-n),
    // ------------------------------------------------------------ time / system
    millisecs: () => millisecs,
    currentdate: () => '01 Jan 2026',
    currenttime: () => '00:00:00',
    getenv: () => '',
    systemproperty: () => '',
    totalphys: () => 8 * 1024 * 1024,
    countgfxdrivers: () => 1,
    gfxdrivername: () => 'emulated',
    desktopwidth: () => 1920,
    desktopheight: () => 1080,
    graphicswidth: () => 1920,
    graphicsheight: () => 1080,
    runtimeerror(msg) {
      throw new BlitzError(String(msg));
    },
    // Screens that wait for "press any key" (e.g. CreateMap's Debug Mode map) get one at once.
    getkey: () => 32,
    // ------------------------------------------------------------ files
    filetype: (p) => fileType(p),
    filesize: (p) => {
      const f = vfs.files.get(norm(p));
      return f === undefined ? (fileExists(p) ? 1 : 0) : f.length;
    },
    readfile(p) {
      let f = vfs.files.get(norm(p));
      if (f === undefined) {
        // a game file whose contents cannot change map generation: read as empty
        if (!vfs.fileSet.has(norm(p))) return 0;
        emptyReads.add(norm(p));
        f = '';
      }
      const id = nextFile++;
      const bytes = typeof f === 'string' ? new TextEncoder().encode(f) : f;
      files.set(id, { bytes, pos: 0 });
      return id;
    },
    openfile(p) {
      return B.readfile(p);
    },
    writefile: () => 0,
    closefile(id) {
      files.delete(id);
    },
    eof(id) {
      const f = files.get(id);
      return !f || f.pos >= f.bytes.length ? 1 : 0;
    },
    readline(id) {
      const f = files.get(id);
      if (!f) return '';
      let s = '';
      while (f.pos < f.bytes.length) {
        const c = f.bytes[f.pos++];
        if (c === 10) break;
        if (c !== 13) s += String.fromCharCode(c);
      }
      return s;
    },
    readbyte(id) {
      const f = files.get(id);
      return f && f.pos < f.bytes.length ? f.bytes[f.pos++] : 0;
    },
    readint(id) {
      const f = files.get(id);
      const v = new DataView(f.bytes.buffer, f.bytes.byteOffset + f.pos, 4).getInt32(0, true);
      f.pos += 4;
      return v;
    },
    readfloat(id) {
      const f = files.get(id);
      const v = new DataView(f.bytes.buffer, f.bytes.byteOffset + f.pos, 4).getFloat32(0, true);
      f.pos += 4;
      return v;
    },
    readstring(id) {
      const n = B.readint(id);
      const f = files.get(id);
      const s = String.fromCharCode(...f.bytes.subarray(f.pos, f.pos + n));
      f.pos += n;
      return s;
    },
    readdir: () => 0,
    nextfile: () => '',
    createdir: () => 0,
    // ------------------------------------------------------------ INI (IniController.dll)
    inigetstring_: (p, s, k, d) => {
      const v = iniGet(p, s, k);
      return v === undefined ? d : v;
    },
    inigetbufferstring_: (p, s, k, d) => {
      const v = iniGet(p, s, k);
      return v === undefined ? d : v;
    },
    inigetint_: (p, s, k, d) => {
      const v = iniGet(p, s, k);
      return v === undefined ? d : atoi(v);
    },
    inigetfloat_: (p, s, k, d) => {
      const v = iniGet(p, s, k);
      if (v === undefined) return d;
      const n = parseFloat(v);
      return Number.isNaN(n) ? 0 : f32(n);
    },
    inisectionexist_: (p, s) => (ini(p)?.has(s.toLowerCase()) ? 1 : 0),
    inikeyexist_: (p, s, k) => (iniGet(p, s, k) === undefined ? 0 : 1),
    // ------------------------------------------------------------ entities
    createpivot: (p) => eng.create('pivot', p),
    createmesh: (p) => eng.create('mesh', p),
    createcube: (p) => eng.create('mesh', p),
    createsphere: (s, p) => eng.create('mesh', p),
    createcylinder: (s, solid, p) => eng.create('mesh', p),
    createcone: (s, solid, p) => eng.create('mesh', p),
    createplane: (s, p) => eng.create('mesh', p),
    createsprite: (p) => eng.create('sprite', p),
    createcamera: (p) => eng.create('camera', p),
    createlight: (t, p) => eng.create('light', p),
    createlistener: (p) => eng.create('pivot', p),
    loadmesh: (f, p) => eng.create('mesh', p),
    loadanimmesh: (f, p) => eng.create('mesh', p),
    loadsprite: (f, fl, p) => eng.create('sprite', p),
    copyentity: (e, p) => eng.copy(e, p),
    copymesh: (e, p) => eng.copy(e, p),
    freeentity: (e) => eng.free(e),
    entityparent: (e, p, glob) => eng.setParent(eng.get(e), eng.get(p), glob),
    getparent: (e) => eng.get(e).parent?.id || 0,
    positionentity: (e, x, y, z, glob) => eng.position(e, x, y, z, glob),
    moveentity: (e, x, y, z) => eng.move(e, x, y, z),
    translateentity: (e, x, y, z, glob) => eng.translate(e, x, y, z, glob),
    rotateentity: (e, p, y, r, glob) => eng.rotate(e, p, y, r, glob),
    turnentity: (e, p, y, r, glob) => eng.turn(e, p, y, r, glob),
    scaleentity: (e, x, y, z, glob) => eng.scale(e, x, y, z, glob),
    pointentity: (e, t, roll) => eng.point(e, t, roll),
    entityx: (e, glob) => eng.x(e, glob),
    entityy: (e, glob) => eng.y(e, glob),
    entityz: (e, glob) => eng.z(e, glob),
    entitypitch: (e, glob) => eng.pitch(e, glob),
    entityyaw: (e, glob) => eng.yaw(e, glob),
    entityroll: (e, glob) => eng.roll(e, glob),
    entityscalex: (e, glob) => eng.scaleX(e, glob),
    entityscaley: (e, glob) => eng.scaleY(e, glob),
    entityscalez: (e, glob) => eng.scaleZ(e, glob),
    entitydistance: (a, b) => f32(Math.sqrt(eng.distanceSquared(a, b))),
    entitydistancesquared: (a, b) => eng.distanceSquared(a, b),
    tformpoint: (x, y, z, s, d) => eng.tformPoint(x, y, z, s, d),
    tformvector: (x, y, z, s, d) => eng.tformVector(x, y, z, s, d),
    tformnormal: (x, y, z, s, d) => eng.tformVector(x, y, z, s, d),
    tformedx: () => f32(eng.tformed.x),
    tformedy: () => f32(eng.tformed.y),
    tformedz: () => f32(eng.tformed.z),
    getchild: (e, i) => eng.child(e, i),
    countchildren: (e) => eng.countChildren(e),
    findchild: (e, n) => eng.findChild(e, n),
    nameentity: (e, n) => {
      eng.get(e).name = n;
    },
    entityname: (e) => eng.get(e).name,
    entityclass: (e) => ({ pivot: 'Pivot', mesh: 'Mesh', sprite: 'Sprite', camera: 'Camera', light: 'Light' })[eng.get(e).kind] || 'Pivot',
    hideentity: (e) => {
      eng.get(e).hidden = true;
    },
    showentity: (e) => {
      eng.get(e).hidden = false;
    },
    entityhidden: (e) => (eng.get(e).hidden ? 1 : 0),
    resetentity: () => {},
    // ------------------------------------------------------------ meshes
    createsurface: (m) => eng.createSurface(m),
    addvertex: (s, x, y, z) => eng.addVertex(s, x, y, z),
    addtriangle: (s) => {
      eng.surf(s).tris++;
      return eng.surf(s).tris - 1;
    },
    countsurfaces: (m) => (eng.get(m).surfaces || []).length,
    getsurface: (m, i) => (eng.get(m).surfaces || [])[i - 1] || 0,
    countvertices: (s) => eng.surf(s).verts.length / 3,
    counttriangles: (s) => eng.surf(s).tris,
    vertexx: (s, i) => eng.surf(s).verts[i * 3] ?? 0,
    vertexy: (s, i) => eng.surf(s).verts[i * 3 + 1] ?? 0,
    vertexz: (s, i) => eng.surf(s).verts[i * 3 + 2] ?? 0,
    meshwidth: (m) => {
      const b = eng.meshBounds(m);
      return f32(b.max[0] - b.min[0]);
    },
    meshheight: (m) => {
      const b = eng.meshBounds(m);
      return f32(b.max[1] - b.min[1]);
    },
    meshdepth: (m) => {
      const b = eng.meshBounds(m);
      return f32(b.max[2] - b.min[2]);
    },
    // BlitzPRO: MeshX/Y/Z(mesh, 0 = min | 1 = max)
    meshx: (m, w) => f32(eng.meshBounds(m)[w ? 'max' : 'min'][0]),
    meshy: (m, w) => f32(eng.meshBounds(m)[w ? 'max' : 'min'][1]),
    meshz: (m, w) => f32(eng.meshBounds(m)[w ? 'max' : 'min'][2]),
    addmesh: (src, dst) => {
      const d = eng.get(dst);
      d.surfaces = (d.surfaces || []).concat(eng.get(src).surfaces || []);
      d.bounds = undefined;
    },
    // ------------------------------------------------------------ textures with pixel data
    // Only the SCP-860-1 forest heightmaps are read back (PlaceForest uses GetColor on
    // them); other textures are plain handles.
    loadtexture: (path) => {
      const h = handle();
      const data = pixelData && pixelData[norm(path)];
      if (data) textures.set(h, data);
      return h;
    },
    texturewidth: (t) => textures.get(t)?.w ?? 256,
    textureheight: (t) => textures.get(t)?.h ?? 256,
    texturebuffer: (t) => {
      const b = handle();
      buffers.set(b, t);
      return b;
    },
    setbuffer: (b) => {
      currentBuffer = b;
    },
    getcolor: (x, y) => {
      const tex = textures.get(buffers.get(currentBuffer));
      if (!tex) {
        colorRGB = [0, 0, 0];
        return;
      }
      if (x < 0 || y < 0 || x >= tex.w || y >= tex.h) colorRGB = [0, 0, 0];
      else {
        const v = tex.pixels[y * tex.w + x];
        colorRGB = [v, v, v];
      }
    },
    colorred: () => colorRGB[0],
    colorgreen: () => colorRGB[1],
    colorblue: () => colorRGB[2],
    // ------------------------------------------------------------ handles for other resources
    loadanimtexture: () => handle(),
    createtexture: () => handle(),
    loadbrush: () => handle(),
    createbrush: () => handle(),
    loadimage: () => handle(),
    loadanimimage: () => handle(),
    createimage: () => handle(),
    copyimage: () => handle(),
    loadfont: () => handle(),
    loadsound: () => handle(),
    load3dsound: () => handle(),
    createbank: () => handle(),
    loadeffect: () => handle(),
    getsurfacebrush: () => handle(),
    getentitybrush: () => handle(),
    getbrushtexture: () => handle(),
    texturename: () => '',
    imagewidth: () => 64,
    imageheight: () => 64,
    fontheight: () => 16,
    animlength: () => 0,
    // BlitzToolbox string->int and int->int maps (achievements, item IDs, ...)
    creates2imap: () => {
      const h = handle();
      maps.set(h, new Map());
      return h;
    },
    s2imapset: (m, k, v) => {
      maps.get(m)?.set(k, v);
    },
    s2imapget: (m, k) => maps.get(m)?.get(k) ?? 0,
    s2imapcontains: (m, k) => (maps.get(m)?.has(k) ? 1 : 0),
    s2imaperase: (m, k) => {
      maps.get(m)?.delete(k);
    },
    s2imapsize: (m) => maps.get(m)?.size ?? 0,
    clears2imap: (m) => maps.get(m)?.clear(),
    destroys2imap: (m) => {
      maps.delete(m);
    },
    createi2imap: () => {
      const h = handle();
      maps.set(h, new Map());
      return h;
    },
    i2imapset: (m, k, v) => {
      maps.get(m)?.set(k, v);
    },
    i2imapget: (m, k) => maps.get(m)?.get(k) ?? 0,
    i2imapcontains: (m, k) => (maps.get(m)?.has(k) ? 1 : 0),
    i2imaperase: (m, k) => {
      maps.get(m)?.delete(k);
    },
    i2imapsize: (m) => maps.get(m)?.size ?? 0,
    entityinstance: () => 0,
    getinstance: () => 0,
    fileextension: (p) => {
      const m = /\.([^.\\/]*)$/.exec(p);
      return m ? m[1].toLowerCase() : '';
    },
  };

  // Every other command the generated code uses: a typed no-op (counted for diagnostics).
  for (const [name, ret] of Object.entries(retTypes)) {
    if (name in B) continue;
    const zero = ret === 's' ? '' : 0;
    B[name] = () => {
      missing.set(name, (missing.get(name) || 0) + 1);
      return zero;
    };
  }
  return { B, eng, rng, missing, emptyReads, fstr };
}
