// Loads the game's BlitzBasic source into one program: functions, types, constants,
// globals, arrays, plus built-in command signatures (Blitz3D TSS runtime + .decls files).

import fs from 'node:fs';
import path from 'node:path';
import { tokenize, Parser, collectDimNames } from './parse.js';

// rtSym signature strings, e.g. "#EntityX%entity%global=0": a leading type char gives the
// return type (none = void), then each parameter is <type char><name>[=default].
function parseRtSym(sig) {
  let i = 0;
  let ret = '';
  if ('#%$'.includes(sig[0])) {
    ret = sig[0];
    i = 1;
  }
  let name = '';
  while (i < sig.length && !'#%$'.includes(sig[i])) name += sig[i++];
  const params = [];
  while (i < sig.length) {
    const tag = sig[i++];
    let p = '';
    while (i < sig.length && !'#%$'.includes(sig[i])) p += sig[i++];
    const [pname, def] = p.split('=');
    params.push({ tag, name: pname, def: def === undefined ? undefined : def });
  }
  return { name: name.toLowerCase(), displayName: name, ret, params, source: 'runtime' };
}

// .decls lines: Name[tag](p[tag], ...):"symbol"
function parseDecls(text, file) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/;.*$/, '').trim();
    if (!line || line.startsWith('.')) continue;
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)([%#$*]?)\s*\(([^)]*)\)/);
    if (!m) continue;
    const params = m[3]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const pm = s.match(/^([A-Za-z_][A-Za-z0-9_]*)([%#$*]?)(?:\s*=\s*(.*))?$/);
        return { tag: pm ? pm[2] || '%' : '%', name: pm ? pm[1] : s, def: pm ? pm[3] : undefined };
      });
    out.push({ name: m[1].toLowerCase(), displayName: m[1], ret: m[2] === '*' ? '%' : m[2], params, source: file });
  }
  return out;
}

// BlitzPRO commands that are not in Blitz3D TSS. Return types inferred from how the game
// uses them; parameters are passed through untyped.
const BLITZPRO_EXTRA = {
  geteffecterror: '$',
  loadeffect: '%',
  meshx: '#',
  meshy: '#',
  meshz: '#',
  getinstance: '%',
  entityinstance: '%',
  bankpointer: '%',
  getbrushblend: '%',
};

export function loadBuiltins(tssDir, declsDir) {
  const map = new Map();
  for (const [name, ret] of Object.entries(BLITZPRO_EXTRA)) {
    map.set(name, { name, displayName: name, ret, params: null, source: 'blitzpro' });
  }
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.cpp')) {
        const src = fs.readFileSync(p, 'latin1');
        for (const m of src.matchAll(/rtSym\(\s*"([^"]+)"/g)) {
          const b = parseRtSym(m[1]);
          if (!map.has(b.name)) map.set(b.name, b);
        }
      }
    }
  };
  walk(tssDir);
  for (const f of fs.readdirSync(declsDir)) {
    if (!f.endsWith('.decls')) continue;
    for (const b of parseDecls(fs.readFileSync(path.join(declsDir, f), 'latin1'), f)) {
      if (!map.has(b.name)) map.set(b.name, b);
    }
  }
  return map;
}

// Files in the order Game.bb includes them (Include is followed depth-first).
function includeOrder(gameDir) {
  const order = [];
  const seen = new Set();
  const visit = (rel) => {
    const full = path.join(gameDir, rel.replace(/\\/g, '/'));
    const key = full.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    order.push(full);
    const src = fs.readFileSync(full, 'latin1');
    for (const m of src.matchAll(/^\s*Include\s+"([^"]+)"/gim)) visit(m[1]);
  };
  visit('Game.bb');
  return order;
}

export function loadProgram(gameDir) {
  const files = includeOrder(gameDir);
  const toks = new Map();
  const dims = new Set();
  for (const f of files) {
    const t = tokenize(fs.readFileSync(f, 'latin1'), path.basename(f));
    toks.set(f, t);
    collectDimNames(t, dims);
  }
  // funcs: name -> function; overloads (BlitzPRO, by parameter count) -> name -> [functions]
  const prog = { funcs: new Map(), overloads: new Map(), types: new Map(), consts: new Map(), globals: new Map(), dims: new Map(), files: {}, fileOrder: files.map((f) => path.basename(f)) };
  const addGlobals = (stmts, file) => {
    for (const s of stmts) {
      if (s.k === 'global') prog.globals.set(s.d.name, { ...s.d, file });
      else if (s.k === 'dim' && !prog.dims.has(s.name)) prog.dims.set(s.name, { name: s.name, tag: s.tag, ndims: s.dims.length });
    }
  };
  const scanDims = (stmts) => {
    for (const s of stmts) {
      if (s.k === 'dim' && !prog.dims.has(s.name)) prog.dims.set(s.name, { name: s.name, tag: s.tag, ndims: s.dims.length });
      for (const key of ['then', 'else', 'body', 'def']) if (Array.isArray(s[key])) scanDims(s[key]);
      if (s.cases) for (const c of s.cases) scanDims(c.body);
    }
  };
  for (const f of files) {
    const p = new Parser(toks.get(f), dims).parseProgram();
    const base = path.basename(f);
    prog.files[base] = p;
    for (const fn of p.funcs) {
      fn.file = base;
      if (prog.funcs.has(fn.name)) {
        const list = prog.overloads.get(fn.name) || [prog.funcs.get(fn.name)];
        list.push(fn);
        prog.overloads.set(fn.name, list);
      } else prog.funcs.set(fn.name, fn);
      scanDims(fn.body);
    }
    for (const t of p.types) prog.types.set(t.name, t);
    for (const c of p.consts) prog.consts.set(c.name, { ...c, file: base });
    addGlobals(p.stmts, base);
  }
  return prog;
}

// Walks every expression/statement node.
export function walk(node, fn) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const n of node) walk(n, fn);
    return;
  }
  fn(node);
  for (const key of Object.keys(node)) {
    if (key === 'pos') continue;
    const v = node[key];
    if (v && typeof v === 'object') walk(v, fn);
  }
}

export function callGraph(prog) {
  const calls = new Map();
  for (const [name, fn0] of prog.funcs) {
    const set = new Set();
    for (const fn of prog.overloads.get(name) || [fn0]) {
      walk(fn.body, (n) => {
        if (n.k === 'call') set.add(n.name);
        if (n.k === 'funcptr') set.add(n.name);
      });
      for (const p of fn.params) walk(p.init, (n) => n.k === 'call' && set.add(n.name));
    }
    calls.set(name, set);
  }
  return calls;
}

export function reachable(prog, calls, entries, stop = new Set()) {
  const seen = new Set();
  const builtins = new Set();
  const stack = [...entries];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f)) continue;
    if (!prog.funcs.has(f)) {
      builtins.add(f);
      continue;
    }
    seen.add(f);
    if (stop.has(f)) continue;
    for (const c of calls.get(f)) stack.push(c);
  }
  return { funcs: seen, builtins };
}
