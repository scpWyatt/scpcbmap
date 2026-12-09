// Helpers the generated code calls through `$`: number conversions, strings, arrays,
// and Blitz object lists (bbruntime/basic.cpp semantics).

export const F = Math.fround;

// float -> int: x87 fistp with round-to-nearest-even; out of range gives 0x80000000
export function ti(x) {
  if (!Number.isFinite(x) || x >= 2147483647.5 || x < -2147483648.5) return -2147483648;
  let r = Math.round(x);
  if (r - x === 0.5 && r % 2 !== 0) r -= 1; // Math.round rounds .5 up
  return r | 0;
}

export function idiv(a, b) {
  if (b === 0) throw new BlitzError('Integer divide by zero');
  return (a / b) | 0;
}

export function imod(a, b) {
  if (b === 0) throw new BlitzError('Integer divide by zero');
  return a % b | 0;
}

// C atoi / atof
export function atoi(s) {
  const m = /^[ \t\n\v\f\r]*([+-]?\d+)/.exec(s);
  return m ? Number(m[1]) | 0 : 0;
}
export function atof(s) {
  const m = /^[ \t\n\v\f\r]*([+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)/.exec(s);
  return m ? F(Number(m[1])) : 0;
}

export const istr = (i) => String(i);

// Blitz3D stdutil ftoa(): 6 significant digits, no trailing zeros, at least one decimal
export function fstr(n) {
  if (Number.isNaN(n)) return 'NaN';
  if (n === Infinity) return 'Infinity';
  if (n === -Infinity) return '-Infinity';
  if (n === 0) return '0.0';
  const exp = Math.floor(Math.log10(Math.abs(n))) + 1;
  if (exp <= -3 || exp > 8) {
    return n.toExponential(5).replace(/\.?0+e/, 'e').replace(/e([+-])(\d)$/, 'e$10$2').replace(/e\+/, 'e+');
  }
  let t = n.toPrecision(6);
  if (t.includes('e')) t = Number(t).toString();
  if (!t.includes('.')) t += '.0';
  t = t.replace(/(\.\d*?)0+$/, '$1');
  if (t.endsWith('.')) t += '0';
  return t;
}

export function ostr(o) {
  return o && !o.__del ? '[Object]' : '[NULL]';
}

export class BlitzError extends Error {}
export class BlitzEnd extends Error {}

export function end() {
  throw new BlitzEnd('End');
}

export function unsupported(what) {
  throw new BlitzError(`unsupported statement: ${what}`);
}

// ---------------------------------------------------------------- arrays
export function vec(n, zero) {
  return new Array(n).fill(zero);
}

export function dim(dims, zero) {
  const sizes = dims.map((d) => d + 1);
  const total = sizes.reduce((a, b) => a * b, 1);
  return { sizes, a: new Array(total).fill(zero) };
}

function dimIndex(arr, idx) {
  let k = 0;
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i];
    if (v < 0 || v >= arr.sizes[i]) throw new BlitzError(`Array index out of bounds (${idx.join(',')})`);
    k = k * arr.sizes[i] + v;
  }
  return k;
}

export function da(arr, ...idx) {
  return arr.a[dimIndex(arr, idx)];
}

export function ds(arr, value, ...idx) {
  arr.a[dimIndex(arr, idx)] = value;
}

// ---------------------------------------------------------------- objects
// Each type keeps a circular list with a sentinel. Deleted objects stay linked (Blitz keeps
// them while referenced) and are skipped by Next/Prev/First/Last, so deleting inside a
// For Each loop behaves as in the game.
export function defType(name, init) {
  const sentinel = { __sentinel: true };
  sentinel.__n = sentinel;
  sentinel.__p = sentinel;
  return { name, init, head: sentinel, count: 0 };
}

function link(o, nextNode) {
  o.__n = nextNode;
  o.__p = nextNode.__p;
  nextNode.__p.__n = o;
  nextNode.__p = o;
}

function unlink(o) {
  o.__n.__p = o.__p;
  o.__p.__n = o.__n;
}

// Set by the simulation while FillRoom() runs; recorded on each new object (observation only).
export const observe = { room: null };

export function newObj(T) {
  const o = { __t: T, __del: false, __room: observe.room };
  T.init(o);
  link(o, T.head);
  T.count++;
  return o;
}

export function next(o) {
  if (!o) throw new BlitzError('Object does not exist');
  let n = o.__n;
  for (;;) {
    if (n.__sentinel) return null;
    if (!n.__del) return n;
    n = n.__n;
  }
}

export function prev(o) {
  let n = o.__p;
  for (;;) {
    if (n.__sentinel) return null;
    if (!n.__del) return n;
    n = n.__p;
  }
}

export const first = (T) => next(T.head);
export const last = (T) => prev(T.head);
export const after = (o) => (o ? next(o) : null);
export const before = (o) => (o ? prev(o) : null);

export function del(o) {
  if (!o || o.__del) return;
  o.__del = true;
  o.__t.count--;
}

export function delEach(T) {
  for (let o = first(T); o; o = next(o)) del(o);
}

export function insert(o1, o2, beforeIt) {
  if (!o1 || !o2) throw new BlitzError('Object does not exist');
  if (o1 === o2) return;
  unlink(o1);
  link(o1, beforeIt ? o2 : o2.__n);
}

export function oeq(a, b) {
  const x = a && !a.__del ? a : null;
  const y = b && !b.__del ? b : null;
  return x === y;
}

const handles = new Map();
const objects = new Map();
let nextHandle = 1;
export function handleOf(o) {
  if (!o || o.__del) return 0;
  let h = handles.get(o);
  if (!h) {
    h = nextHandle++;
    handles.set(o, h);
    objects.set(h, o);
  }
  return h;
}
export function objectOf(h, T) {
  const o = objects.get(h);
  if (!o || o.__del || (T && o.__t !== T)) return null;
  return o;
}
