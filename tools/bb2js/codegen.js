// BlitzBasic AST -> JavaScript code generator.
//
// The output is one ES module exporting createGame(RT). Semantics follow the Blitz3D TSS
// compiler (compiler/exprnode.cpp, stmtnode.cpp, codegen_x86) as used by BlitzPRO:
//  - int arithmetic wraps at 32 bits, `/` truncates, Mod follows C `%`
//  - every float operation rounds to float32 (the runtime sets the x87 FPU to 24 bits)
//  - float -> int conversion rounds half to even (fistp); Int() is that conversion
//  - And short-circuits (left 0 -> result 0, else left & right); Lor returns left if
//    non-zero, else right; Or/Xor/Shl/Shr/Sar are plain bitwise
//  - If/While/Until conditions are converted to int first (so 0.4 is false)
//  - For re-evaluates its To expression on every iteration; Select evaluates each Case
//    expression in order until one matches
//  - a Local without an initialiser keeps its value (locals start at zero on entry)

import { walk } from './program.js';

const ZERO = { i: '0', f: '0', s: '""', n: 'null' };

function tagType(tag) {
  if (tag === '%') return 'i';
  if (tag === '#') return 'f';
  if (tag === '$') return 's';
  if (tag && tag[0] === '.') return 'o:' + tag.slice(1);
  return null;
}
const isObj = (t) => t === 'n' || (typeof t === 'string' && t.startsWith('o:'));
const zeroOf = (t) => (isObj(t) ? 'null' : ZERO[t] ?? '0');

export class CodeGen {
  constructor(prog, builtins, opts) {
    this.prog = prog;
    this.builtins = builtins;
    this.opts = opts;
    this.overrides = new Set(opts.overrides || []);
    this.rngFuncs = opts.rngFuncs || new Set();
    this.warnings = [];
    this.usedBuiltins = new Map();
    this.consts = new Map();
    this.globals = new Map();
    this.types = new Map();
    this.dims = new Map();
    this.emitted = new Set();
    this.tmpCount = 0;
    this.prepareTypes();
    this.prepareConsts();
    this.prepareGlobals();
  }

  warn(msg, pos) {
    this.warnings.push(pos ? `${pos.file}:${pos.line}: ${msg}` : msg);
  }

  // ------------------------------------------------------------ declarations
  prepareTypes() {
    for (const [name, t] of this.prog.types) {
      const fields = new Map();
      for (const f of t.fields) fields.set(f.name, { name: f.name, type: tagType(f.tag) || 'i', vec: f.vec, init: f.init });
      this.types.set(name, { name, fields });
    }
  }

  prepareConsts() {
    const pending = new Map(this.prog.consts);
    const evalConst = (name, stack = new Set()) => {
      if (this.consts.has(name)) return this.consts.get(name);
      const c = pending.get(name);
      if (!c) return null;
      if (stack.has(name)) throw new Error('recursive const ' + name);
      stack.add(name);
      const t = tagType(c.tag) || 'i';
      const v = this.constEval(c.init, (n) => evalConst(n, stack));
      if (v === null) throw new Error(`const ${name} is not constant`);
      const val = this.constCast(v, t);
      this.consts.set(name, val);
      return val;
    };
    for (const name of pending.keys()) evalConst(name);
  }

  constCast(v, t) {
    const F = Math.fround;
    if (t === v.t) return v;
    if (t === 'i') {
      if (v.t === 'f') return { t, v: roundHalfEven(v.v) };
      if (v.t === 's') return { t, v: parseInt(v.v, 10) | 0 || 0 };
    }
    if (t === 'f') {
      if (v.t === 'i') return { t, v: F(v.v) };
      if (v.t === 's') return { t, v: F(parseFloat(v.v) || 0) };
    }
    if (t === 's') return { t, v: String(v.v) };
    return { t, v: v.v };
  }

  // Constant folding with the compiler's rules (FloatConstNode keeps a C float).
  constEval(e, lookup) {
    const F = Math.fround;
    if (!e) return null;
    switch (e.k) {
      case 'int':
        return { t: 'i', v: e.v };
      case 'float':
        return { t: 'f', v: F(e.v) };
      case 'str':
        return { t: 's', v: e.v };
      case 'var':
        if (e.tag && e.tag[0] === '.') return null;
        return lookup(e.name);
      case 'cast': {
        const v = this.constEval(e.e, lookup);
        return v && this.constCast(v, tagType(e.to));
      }
      case 'un': {
        const v = this.constEval(e.e, lookup);
        if (!v) return null;
        const f = v.t === 'f';
        switch (e.op) {
          case '-':
            return { t: v.t, v: f ? F(-v.v) : -v.v | 0 };
          case '+':
            return v;
          case 'ABS':
            return { t: v.t, v: f ? Math.abs(v.v) : Math.abs(v.v) | 0 };
          case 'SGN':
            return { t: v.t, v: Math.sign(v.v) };
          case 'POWTWO':
            return { t: v.t, v: f ? F(v.v * v.v) : Math.imul(v.v, v.v) };
        }
        return null;
      }
      case 'arith': {
        const l = this.constEval(e.l, lookup);
        const r = this.constEval(e.r, lookup);
        if (!l || !r) return null;
        if (l.t === 's' || r.t === 's') return { t: 's', v: String(l.v) + String(r.v) };
        if (e.op === '^' || l.t === 'f' || r.t === 'f') {
          const a = F(l.v);
          const b = F(r.v);
          const ops = { '+': a + b, '-': a - b, '*': a * b, '/': a / b, MOD: a % b, '^': Math.pow(a, b) };
          return { t: 'f', v: F(ops[e.op]) };
        }
        const a = l.v;
        const b = r.v;
        const ops = { '+': (a + b) | 0, '-': (a - b) | 0, '*': Math.imul(a, b), '/': Math.trunc(a / b) | 0, MOD: a % b | 0 };
        return { t: 'i', v: ops[e.op] };
      }
      case 'bin': {
        const l = this.constEval(e.l, lookup);
        const r = this.constEval(e.r, lookup);
        if (!l || !r) return null;
        const a = this.constCast(l, 'i').v;
        const b = this.constCast(r, 'i').v;
        const ops = { AND: a & b, OR: a | b, LOR: a || b ? 1 : 0, XOR: a ^ b, SHL: a << b, SHR: (a >>> b) | 0, SAR: a >> b };
        return { t: 'i', v: ops[e.op] };
      }
      default:
        return null;
    }
  }

  prepareGlobals() {
    for (const [name, g] of this.prog.globals) {
      const t = tagType(g.tag) || 'i';
      this.globals.set(name, { name, type: t, vec: g.vec });
    }
    for (const [name, d] of this.prog.dims) this.dims.set(name, { name, type: tagType(d.tag) || 'i', ndims: d.ndims });
  }

  // ------------------------------------------------------------ functions
  funcSig(fn) {
    return {
      ret: tagType(fn.tag) || 'i',
      params: fn.params.map((p) => ({ name: p.name, type: tagType(p.tag) || 'i', def: p.init })),
    };
  }

  resolveUser(name, nargs) {
    const list = this.prog.overloads.get(name) || (this.prog.funcs.has(name) ? [this.prog.funcs.get(name)] : null);
    if (!list) return null;
    if (list.length === 1) return { fn: list[0], idx: 0 };
    // BlitzPRO overloads: pick the one that accepts this many arguments
    for (let i = 0; i < list.length; i++) {
      const ps = list[i].params;
      const required = ps.filter((p) => !p.init).length;
      if (nargs >= required && nargs <= ps.length) return { fn: list[i], idx: i };
    }
    throw new Error(`no overload of ${name} takes ${nargs} arguments`);
  }

  jsName(fnName, idx) {
    return idx ? `f_${fnName}$${idx}` : `f_${fnName}`;
  }

  // ------------------------------------------------------------ scopes
  newScope(fn) {
    const scope = { vars: new Map(), fnName: fn ? fn.name : '$main', ret: fn ? tagType(fn.tag) || 'i' : 'i', temps: [] };
    if (fn) {
      for (const p of fn.params) {
        scope.vars.set(p.name, { type: tagType(p.tag) || 'i', js: 'v_' + p.name, param: true, vec: p.vec });
      }
      // explicit Locals anywhere in the body
      walkStmts(fn.body, (s) => {
        if (s.k === 'local' && !scope.vars.has(s.d.name)) {
          scope.vars.set(s.d.name, { type: tagType(s.d.tag) || 'i', js: 'v_' + s.d.name, vec: s.d.vec });
        }
      });
    }
    return scope;
  }

  lookupVar(name, tag, scope, pos) {
    const v = scope.vars.get(name);
    if (v) return { kind: 'local', ...v };
    if (scope.mainLocals && scope.mainLocals.has(name)) return { kind: 'local', ...scope.mainLocals.get(name) };
    const g = this.globals.get(name);
    if (g) return { kind: 'global', type: g.type, js: 'G.' + name, vec: g.vec };
    const c = this.consts.get(name);
    if (c) return { kind: 'const', type: c.t, value: c.v };
    // ugly auto decl!
    const t = tagType(tag) || 'i';
    const nv = { type: t, js: 'v_' + name, implicit: true };
    if (scope.fnName === '$main') {
      scope.mainLocals = scope.mainLocals || new Map();
      scope.mainLocals.set(name, nv);
    } else scope.vars.set(name, nv);
    return { kind: 'local', ...nv };
  }

  tmp(scope) {
    const name = `$t${scope.temps.length}`;
    scope.temps.push(name);
    return name;
  }

  // ------------------------------------------------------------ expressions
  cast(x, to) {
    const from = x.t;
    if (to === from) return x.c;
    if (to === 'i') {
      if (from === 'f') return `$.ti(${x.c})`;
      if (from === 's') return `$.atoi(${x.c})`;
      if (from === 'v') return `(${x.c}, 0)`;
      if (isObj(from)) return `$.handleOf(${x.c})`;
      return x.c;
    }
    if (to === 'f') {
      if (from === 'i') return x.c;
      if (from === 's') return `$.atof(${x.c})`;
      if (from === 'v') return `(${x.c}, 0)`;
      return x.c;
    }
    if (to === 's') {
      if (from === 'i') return `$.istr(${x.c})`;
      if (from === 'f') return `$.fstr(${x.c})`;
      if (isObj(from)) return `$.ostr(${x.c})`;
      if (from === 'v') return `(${x.c}, "")`;
      return x.c;
    }
    if (isObj(to)) {
      if (from === 'n' || isObj(from)) return x.c;
      if (from === 'i') return `$.objectOf(${x.c})`;
      return 'null';
    }
    return x.c;
  }

  // does this expression call Rand/Rnd or a function that does?
  touchesRng(e) {
    let hit = false;
    walk(e, (n) => {
      if (n.k === 'call' && (n.name === 'rand' || n.name === 'rnd' || this.rngFuncs.has(n.name))) hit = true;
    });
    return hit;
  }

  checkOrder(e, scope, pos) {
    if (this.touchesRng(e.l) && this.touchesRng(e.r)) {
      this.warn(`both operands of ${e.op} make random calls (${scope.fnName}); evaluation order may differ`, pos);
    }
  }

  gen(e, scope, pos) {
    switch (e.k) {
      case 'int':
        return { c: e.v < 0 ? `(${e.v})` : String(e.v), t: 'i' };
      case 'float':
        return { c: fnum(e.v), t: 'f' };
      case 'str':
        return { c: JSON.stringify(e.v), t: 's' };
      case 'null':
        return { c: 'null', t: 'n' };
      case 'var': {
        const v = this.lookupVar(e.name, e.tag, scope, pos);
        if (v.kind === 'const') {
          return { c: v.type === 's' ? JSON.stringify(v.value) : v.type === 'f' ? fnum(v.value) : v.value < 0 ? `(${v.value})` : String(v.value), t: v.type };
        }
        return { c: v.js, t: v.type, vec: v.vec };
      }
      case 'field': {
        const o = this.gen(e.obj, scope, pos);
        if (!isObj(o.t)) throw new Error(`${pos?.file}:${pos?.line}: field access on non-object (${o.t})`);
        const tname = o.t.slice(2);
        const td = this.types.get(tname);
        if (!td) throw new Error(`unknown type ${tname}`);
        const f = td.fields.get(e.name);
        if (!f) throw new Error(`${pos?.file}:${pos?.line}: type ${tname} has no field ${e.name}`);
        return { c: `${o.c}.${safeProp(e.name)}`, t: f.type, vec: f.vec };
      }
      case 'vec': {
        const o = this.gen(e.obj, scope, pos);
        const i = this.cast(this.gen(e.idx, scope, pos), 'i');
        return { c: `${o.c}[${i}]`, t: o.t };
      }
      case 'arr': {
        const d = this.dims.get(e.name);
        if (!d) throw new Error(`unknown array ${e.name}`);
        const idx = e.idx.map((x) => this.cast(this.gen(x, scope, pos), 'i'));
        return { c: `$.da(D.${e.name}, ${idx.join(', ')})`, t: d.type, arr: { name: e.name, idx } };
      }
      case 'call':
        return this.genCall(e, scope, pos);
      case 'funcptr':
        return { c: this.prog.funcs.has(e.name) ? this.ensureFn(e.name) : '0', t: 'i' };
      case 'addr':
        return { c: '0', t: 'i' };
      case 'cast':
        return { c: this.cast(this.gen(e.e, scope, pos), tagType(e.to)), t: tagType(e.to) };
      case 'not': {
        // Not x  ==  (x = 0) with relational typing
        return this.gen({ k: 'rel', op: '=', l: e.e, r: { k: 'int', v: 0 } }, scope, pos);
      }
      case 'un': {
        const x = this.gen(e.e, scope, pos);
        const t = x.t === 'f' ? 'f' : 'i';
        const c = this.cast(x, t);
        if (t === 'f') {
          switch (e.op) {
            case '-':
              return { c: `(-${wrap(c)})`, t };
            case '+':
              return { c, t };
            case 'ABS':
              return { c: `Math.abs(${c})`, t };
            case 'SGN':
              return { c: `Math.sign(${c})`, t };
            case 'POWTWO':
              return { c: `$.F(${wrap(c)} * ${wrap(c)})`, t };
          }
        } else {
          switch (e.op) {
            case '-':
              return { c: `(-${wrap(c)} | 0)`, t };
            case '+':
              return { c, t };
            case 'ABS':
              return { c: `(Math.abs(${c}) | 0)`, t };
            case 'SGN':
              return { c: `Math.sign(${c})`, t };
            case 'POWTWO': {
              const tmp = this.tmp(scope);
              return { c: `(${tmp} = ${c}, Math.imul(${tmp}, ${tmp}))`, t };
            }
          }
        }
        throw new Error('unary ' + e.op);
      }
      case 'arith': {
        this.checkOrder(e, scope, pos);
        const l = this.gen(e.l, scope, pos);
        const r = this.gen(e.r, scope, pos);
        if (isObj(l.t) || isObj(r.t)) throw new Error(`${pos?.file}:${pos?.line}: arithmetic on objects`);
        if (l.t === 's' || r.t === 's') {
          if (e.op !== '+') throw new Error('string operator ' + e.op);
          return { c: `(${this.cast(l, 's')} + ${this.cast(r, 's')})`, t: 's' };
        }
        if (e.op === '^' || l.t === 'f' || r.t === 'f') {
          const a = wrap(this.cast(l, 'f'));
          const b = wrap(this.cast(r, 'f'));
          switch (e.op) {
            case '+':
              return { c: `$.F(${a} + ${b})`, t: 'f' };
            case '-':
              return { c: `$.F(${a} - ${b})`, t: 'f' };
            case '*':
              return { c: `$.F(${a} * ${b})`, t: 'f' };
            case '/':
              return { c: `$.F(${a} / ${b})`, t: 'f' };
            case 'MOD':
              return { c: `$.F(${a} % ${b})`, t: 'f' };
            case '^':
              return { c: `$.F(Math.pow(${a}, ${b}))`, t: 'f' };
          }
        }
        const a = this.cast(l, 'i');
        const b = this.cast(r, 'i');
        switch (e.op) {
          case '+':
            return { c: `((${a} + ${b}) | 0)`, t: 'i' };
          case '-':
            return { c: `((${a} - ${b}) | 0)`, t: 'i' };
          case '*':
            return { c: `Math.imul(${a}, ${b})`, t: 'i' };
          case '/':
            return { c: `$.idiv(${a}, ${b})`, t: 'i' };
          case 'MOD':
            return { c: `$.imod(${a}, ${b})`, t: 'i' };
        }
        throw new Error('arith ' + e.op);
      }
      case 'rel': {
        this.checkOrder(e, scope, pos);
        const l = this.gen(e.l, scope, pos);
        const r = this.gen(e.r, scope, pos);
        const ops = { '=': '===', NE: '!==', '<': '<', '>': '>', LE: '<=', GE: '>=' };
        let a;
        let b;
        if (isObj(l.t) || isObj(r.t)) {
          if (e.op !== '=' && e.op !== 'NE') throw new Error('object comparison ' + e.op);
          const eq = `$.oeq(${l.c}, ${r.c})`;
          return { c: e.op === '=' ? `(${eq} ? 1 : 0)` : `(${eq} ? 0 : 1)`, t: 'i' };
        } else if (l.t === 's' || r.t === 's') {
          a = this.cast(l, 's');
          b = this.cast(r, 's');
        } else if (l.t === 'f' || r.t === 'f') {
          a = this.cast(l, 'f');
          b = this.cast(r, 'f');
        } else {
          a = this.cast(l, 'i');
          b = this.cast(r, 'i');
        }
        return { c: `(${wrap(a)} ${ops[e.op]} ${wrap(b)} ? 1 : 0)`, t: 'i' };
      }
      case 'bin': {
        if (e.op !== 'AND' && e.op !== 'LOR') this.checkOrder(e, scope, pos);
        const a = this.cast(this.gen(e.l, scope, pos), 'i');
        const b = this.cast(this.gen(e.r, scope, pos), 'i');
        switch (e.op) {
          case 'AND': {
            const t = this.tmp(scope);
            return { c: `((${t} = ${a}) === 0 ? 0 : (${t} & ${wrap(b)}))`, t: 'i' };
          }
          case 'LOR': {
            const t = this.tmp(scope);
            return { c: `((${t} = ${a}) !== 0 ? ${t} : ${wrap(b)})`, t: 'i' };
          }
          case 'OR':
            return { c: `(${wrap(a)} | ${wrap(b)})`, t: 'i' };
          case 'XOR':
            return { c: `(${wrap(a)} ^ ${wrap(b)})`, t: 'i' };
          case 'SHL':
            return { c: `(${wrap(a)} << ${wrap(b)})`, t: 'i' };
          case 'SHR':
            return { c: `((${wrap(a)} >>> ${wrap(b)}) | 0)`, t: 'i' };
          case 'SAR':
            return { c: `(${wrap(a)} >> ${wrap(b)})`, t: 'i' };
        }
        throw new Error('bin ' + e.op);
      }
      case 'new':
        return { c: `$.newObj(T.${e.type})`, t: 'o:' + e.type };
      case 'first':
        return { c: `$.first(T.${e.type})`, t: 'o:' + e.type };
      case 'last':
        return { c: `$.last(T.${e.type})`, t: 'o:' + e.type };
      case 'before': {
        const x = this.gen(e.e, scope, pos);
        return { c: `$.before(${x.c})`, t: x.t };
      }
      case 'after': {
        const x = this.gen(e.e, scope, pos);
        return { c: `$.after(${x.c})`, t: x.t };
      }
      case 'handle':
        return { c: `$.handleOf(${this.gen(e.e, scope, pos).c})`, t: 'i' };
      case 'objcast':
        return { c: `$.objectOf(${this.cast(this.gen(e.e, scope, pos), 'i')}, T.${e.type})`, t: 'o:' + e.type };
      default:
        throw new Error(`${pos?.file}:${pos?.line}: expression ${e.k}`);
    }
  }

  genArgs(params, args, scope, pos, what) {
    if (args.length > params.length) throw new Error(`${pos?.file}:${pos?.line}: too many arguments to ${what}`);
    const out = [];
    for (let i = 0; i < params.length; i++) {
      const p = params[i];
      if (i < args.length && args[i]) {
        out.push(this.castStore(this.gen(args[i], scope, pos), p.type));
      } else if (p.def !== undefined && p.def !== null) {
        out.push(this.castStore(this.gen(p.def, scope, pos), p.type));
      } else throw new Error(`${pos?.file}:${pos?.line}: missing argument ${i + 1} to ${what}`);
    }
    return out;
  }

  // value as stored into a variable/parameter of type t (floats are rounded on store)
  castStore(x, t) {
    const c = this.cast(x, t);
    if (t === 'f' && x.t !== 'f') return `$.F(${c})`;
    return c;
  }

  genCall(e, scope, pos) {
    const name = e.name;
    const rngArgs = e.args.filter((a) => a && this.touchesRng(a)).length;
    if (rngArgs >= 2) this.warn(`call ${name}() has ${rngArgs} arguments that make random calls (${scope.fnName}); argument order matters`, pos);
    // Blitz evaluates a call's argument list as a right-nested sequence and the x86 tile
    // generator evaluates the side needing more registers first, which in practice runs
    // the arguments right to left. It only matters when two or more arguments make random
    // calls (it decides which value lands in which argument, never how many are drawn);
    // checked against saved decal IDs and sizes.
    const reorder = rngArgs >= 2;
    const callWith = (fnCode, args) => {
      if (!reorder) return `${fnCode}(${args.join(', ')})`;
      const temps = args.map(() => this.tmp(scope));
      const evals = args.map((a, i) => `${temps[i]} = ${a}`).reverse();
      return `(${evals.join(', ')}, ${fnCode}(${temps.join(', ')}))`;
    };
    const user = this.resolveUser(name, e.args.length);
    if (user) {
      const sig = this.funcSig(user.fn);
      const args = this.genArgs(sig.params, e.args, scope, pos, name);
      if (this.overrides.has(name)) {
        return { c: callWith(`O.${name}`, args), t: sig.ret };
      }
      const js = this.ensureFn(name, user.idx);
      return { c: callWith(js, args), t: sig.ret };
    }
    const b = this.builtins.get(name);
    let params;
    let ret;
    if (b && b.params) {
      params = b.params.map((p) => ({ name: p.name, type: tagType(p.tag) || 'i', def: parseDefault(p.def, tagType(p.tag) || 'i') }));
      ret = b.ret ? tagType(b.ret) : 'v';
    } else if (b) {
      // BlitzPRO-only command: known return type, arguments passed through
      params = e.args.map((a, i) => ({ name: 'a' + i, type: null }));
      ret = b.ret ? tagType(b.ret) : 'v';
    } else {
      // BlitzPRO command missing from the TSS tables: pass arguments through
      params = e.args.map((a, i) => ({ name: 'a' + i, type: null }));
      ret = tagType(e.tag) || 'i';
      this.warn(`unknown builtin ${name}`, pos);
    }
    const args = [];
    for (let i = 0; i < params.length; i++) {
      const p = params[i];
      if (i < e.args.length && e.args[i]) {
        const x = this.gen(e.args[i], scope, pos);
        args.push(p.type ? this.castStore(x, p.type) : x.c);
      } else if (p.def !== undefined) args.push(p.def);
      else if (b) {
        // BlitzPRO signature differs from the TSS table: pass zero
        this.warn(`builtin ${name}: argument ${i + 1} missing in BlitzPRO call, passing zero`, pos);
        args.push(zeroOf(p.type));
      }
    }
    this.usedBuiltins.set(name, (this.usedBuiltins.get(name) || 0) + 1);
    if (name === 'rand' || name === 'rnd' || name === 'seedrnd') {
      args.push(JSON.stringify(`${pos?.file}:${pos?.line}:${scope.fnName}`));
    }
    return { c: callWith(`B.${name}`, args), t: ret };
  }

  // ------------------------------------------------------------ lvalues
  genStore(target, valueX, scope, pos) {
    switch (target.k) {
      case 'var': {
        const v = this.lookupVar(target.name, target.tag, scope, pos);
        if (v.kind === 'const') throw new Error(`assignment to const ${target.name}`);
        return `${v.js} = ${this.castStore(valueX, v.type)};`;
      }
      case 'field':
      case 'vec': {
        const lv = this.gen(target, scope, pos);
        return `${lv.c} = ${this.castStore(valueX, lv.t)};`;
      }
      case 'arr': {
        const d = this.dims.get(target.name);
        const idx = target.idx.map((x) => this.cast(this.gen(x, scope, pos), 'i'));
        return `$.ds(D.${target.name}, ${this.castStore(valueX, d.type)}, ${idx.join(', ')});`;
      }
    }
    throw new Error('bad assignment target ' + target.k);
  }

  lvalueType(target, scope, pos) {
    return this.gen(target, scope, pos).t;
  }

  // ------------------------------------------------------------ statements
  genBlock(stmts, scope, ind) {
    const out = [];
    for (const s of stmts) {
      const code = this.genStmt(s, scope, ind);
      if (code) out.push(code);
    }
    return out.join('\n');
  }

  genStmt(s, scope, ind) {
    const I = '  '.repeat(ind);
    const pos = s.pos;
    switch (s.k) {
      case 'expr': {
        const x = this.genCall(s.e, scope, pos);
        return `${I}${x.c};`;
      }
      case 'assign':
        return `${I}${this.genStore(s.target, this.gen(s.e, scope, pos), scope, pos)}`;
      case 'local': {
        const v = this.lookupVar(s.d.name, s.d.tag, scope, pos);
        // Local Blitz arrays are allocated (zeroed) once on function entry; executing the
        // declaration again, e.g. inside a loop, does not reset them.
        if (s.d.vec) return '';
        if (s.d.init) return `${I}${v.js} = ${this.castStore(this.gen(s.d.init, scope, pos), v.type)};`;
        return '';
      }
      case 'global': {
        const g = this.globals.get(s.d.name);
        if (s.d.vec) {
          const n = this.constEval(s.d.vec, (nm) => this.consts.get(nm) || null);
          return `${I}G.${s.d.name} = $.vec(${this.constCast(n, 'i').v + 1}, ${zeroOf(g.type)});`;
        }
        if (s.d.init) return `${I}G.${s.d.name} = ${this.castStore(this.gen(s.d.init, scope, pos), g.type)};`;
        return '';
      }
      case 'dim': {
        const d = this.dims.get(s.name);
        const dims = s.dims.map((x) => this.cast(this.gen(x, scope, pos), 'i'));
        return `${I}D.${s.name} = $.dim([${dims.join(', ')}], ${zeroOf(d.type)});`;
      }
      case 'if': {
        const c = this.cast(this.gen(s.cond, scope, pos), 'i');
        let code = `${I}if (${c} !== 0) {\n${this.genBlock(s.then, scope, ind + 1)}\n${I}}`;
        if (s.else && s.else.length) {
          if (s.else.length === 1 && s.else[0].k === 'if') {
            code += ` else ${this.genStmt(s.else[0], scope, ind).trimStart()}`;
          } else code += ` else {\n${this.genBlock(s.else, scope, ind + 1)}\n${I}}`;
        }
        return code;
      }
      case 'while': {
        const c = this.cast(this.gen(s.cond, scope, pos), 'i');
        return `${I}while (${c} !== 0) {\n${this.genBlock(s.body, scope, ind + 1)}\n${I}}`;
      }
      case 'repeat': {
        if (!s.until) return `${I}for (;;) {\n${this.genBlock(s.body, scope, ind + 1)}\n${I}}`;
        const c = this.cast(this.gen(s.until, scope, pos), 'i');
        return `${I}do {\n${this.genBlock(s.body, scope, ind + 1)}\n${I}} while (${c} === 0);`;
      }
      case 'for': {
        const vt = this.lvalueType(s.v, scope, pos);
        if (vt !== 'i' && vt !== 'f') throw new Error('For variable must be int or float');
        const lv = this.gen(s.v, scope, pos).c;
        const from = this.castStore(this.gen(s.from, scope, pos), vt);
        const to = this.cast(this.gen(s.to, scope, pos), vt);
        const stepC = this.constEval(s.step, (nm) => this.consts.get(nm) || null);
        if (!stepC) throw new Error('Step must be constant');
        const step = this.constCast(stepC, vt).v;
        const cmp = step > 0 ? '<=' : '>=';
        const upd = vt === 'f' ? `${lv} = $.F(${lv} + ${fnum(step)})` : `${lv} = (${lv} + ${step}) | 0`;
        return `${I}for (${lv} = ${from}; ${lv} ${cmp} ${wrap(to)}; ${upd}) {\n${this.genBlock(s.body, scope, ind + 1)}\n${I}}`;
      }
      case 'foreach': {
        const lv = this.gen(s.v, scope, pos).c;
        return `${I}for (${lv} = $.first(T.${s.type}); ${lv} !== null; ${lv} = $.next(${lv})) {\n${this.genBlock(s.body, scope, ind + 1)}\n${I}}`;
      }
      case 'select': {
        const x = this.gen(s.e, scope, pos);
        const t = x.t === 'v' ? 'i' : x.t;
        const tmp = this.tmp(scope);
        let code = `${I}${tmp} = ${x.c};\n`;
        const conds = s.cases.map((c) =>
          c.exprs
            .map((ce) => {
              const v = this.cast(this.gen(ce, scope, pos), t);
              return `${tmp} === ${wrap(v)}`;
            })
            .join(' || '),
        );
        s.cases.forEach((c, k) => {
          code += `${k ? ' else ' : I}if (${conds[k]}) {\n${this.genBlock(c.body, scope, ind + 1)}\n${I}}`;
        });
        if (s.def) {
          if (s.cases.length) code += ` else {\n${this.genBlock(s.def, scope, ind + 1)}\n${I}}`;
          else code += `${I}{\n${this.genBlock(s.def, scope, ind + 1)}\n${I}}`;
        }
        return code;
      }
      case 'exit':
        return `${I}break;`;
      case 'continue':
        return `${I}continue;`;
      case 'return': {
        if (scope.fnName === '$main') return `${I}return;`;
        if (!s.e) return `${I}return ${zeroOf(scope.ret)};`;
        return `${I}return ${this.castStore(this.gen(s.e, scope, pos), scope.ret)};`;
      }
      case 'delete':
        return `${I}$.del(${this.gen(s.e, scope, pos).c});`;
      case 'deleteEach':
        return `${I}$.delEach(T.${s.type});`;
      case 'insert':
        return `${I}$.insert(${this.gen(s.e1, scope, pos).c}, ${this.gen(s.e2, scope, pos).c}, ${s.before});`;
      case 'end':
        return `${I}$.end();`;
      case 'label':
        return `${I}// .${s.name}`;
      case 'restore':
      case 'read':
        return `${I}/* ${s.k} not supported */ $.unsupported(${JSON.stringify(s.k)});`;
      case 'include':
        return null;
      default:
        throw new Error(`${pos?.file}:${pos?.line}: statement ${s.k}`);
    }
  }

  // ------------------------------------------------------------ functions
  ensureFn(name, idx = 0) {
    const key = name + '$' + idx;
    if (!this.emitted.has(key)) {
      this.emitted.add(key);
      this.queue.push({ name, idx });
    }
    return this.jsName(name, idx);
  }

  genFunction(fn, idx) {
    const scope = this.newScope(fn);
    const body = this.genBlock(fn.body, scope, 1);
    const params = fn.params.map((p) => 'v_' + p.name);
    const locals = [...scope.vars.values()].filter((v) => !v.param);
    const decl = [];
    for (const v of locals) decl.push(`${v.js} = ${v.vec ? '$.vec(' + (this.constCast(this.constEval(v.vec, (nm) => this.consts.get(nm) || null), 'i').v + 1) + ', ' + zeroOf(v.type) + ')' : zeroOf(v.type)}`);
    for (const t of scope.temps) decl.push(`${t} = 0`);
    const ret = tagType(fn.tag) || 'i';
    // Observation hooks (no effect on the game's behaviour): the runtime is told when a
    // hooked function starts and ends, e.g. which room FillRoom() is filling.
    if ((this.opts.hookFns || []).includes(fn.name)) {
      return (
        `// ${fn.file}:${fn.pos.line} ${fn.name} (hooked)\n` +
        `function ${this.jsName(fn.name, idx)}(${params.join(', ')}) {\n` +
        (decl.length ? `  let ${decl.join(', ')};\n` : '') +
        `  RT.enter(${JSON.stringify(fn.name)}, ${params.join(', ') || 'null'});\n  try {\n` +
        `${body}\n  return ${zeroOf(ret)};\n  } finally {\n    RT.leave(${JSON.stringify(fn.name)});\n  }\n}\n`
      );
    }
    return (
      `// ${fn.file}:${fn.pos.line} ${fn.name}\n` +
      `function ${this.jsName(fn.name, idx)}(${params.join(', ')}) {\n` +
      (decl.length ? `  let ${decl.join(', ')};\n` : '') +
      `${body}\n  return ${zeroOf(ret)};\n}\n`
    );
  }

  // Top-level code in include order, stopping at the main loop.
  genMain(stopAt, skipCalls) {
    const scope = this.newScope(null);
    const lines = [];
    let stopped = false;
    const visit = (file) => {
      const p = this.prog.files[file];
      for (const s of p.stmts) {
        if (stopped) return;
        if (stopAt && s.pos && s.pos.file === stopAt.file && s.pos.line === stopAt.line) {
          stopped = true;
          lines.push(`  // ${file}:${s.pos.line}: main loop not run`);
          return;
        }
        if (s.k === 'include') {
          const base = s.file.replace(/\\/g, '/').split('/').pop();
          lines.push(`  // include ${base}`);
          visit(base);
          continue;
        }
        if (s.k === 'expr' && skipCalls.has(s.e.name)) {
          lines.push(`  // skipped ${s.e.name}() (${file}:${s.pos.line})`);
          continue;
        }
        lines.push(this.genStmt(s, scope, 1));
      }
    };
    visit('Game.bb');
    const decl = [...(scope.mainLocals || new Map()).values()].map((v) => `${v.js} = ${zeroOf(v.type)}`);
    for (const t of scope.temps) decl.push(`${t} = 0`);
    return `function $main() {\n${decl.length ? `  let ${decl.join(', ')};\n` : ''}${lines.join('\n')}\n}\n`;
  }

  genTypes() {
    const out = [];
    for (const [name, t] of this.types) {
      const inits = [];
      const scope = this.newScope(null);
      for (const f of t.fields.values()) {
        let v;
        if (f.vec) {
          const n = this.constEval(f.vec, (nm) => this.consts.get(nm) || null);
          v = `$.vec(${this.constCast(n, 'i').v + 1}, ${zeroOf(f.type)})`;
        } else if (f.init) v = this.castStore(this.gen(f.init, scope, null), f.type);
        else v = zeroOf(f.type);
        inits.push(`o.${safeProp(f.name)} = ${v};`);
      }
      out.push(`T.${name} = $.defType(${JSON.stringify(name)}, (o) => { ${inits.join(' ')} });`);
    }
    return out.join('\n');
  }

  generate(entries) {
    this.queue = [];
    const mainCode = this.genMain(this.opts.stopAt, new Set(this.opts.skipTopLevelCalls || []));
    for (const e of entries) this.ensureFn(e);
    const fnCode = [];
    while (this.queue.length) {
      const { name, idx } = this.queue.shift();
      const list = this.prog.overloads.get(name) || [this.prog.funcs.get(name)];
      fnCode.push(this.genFunction(list[idx], idx));
    }
    const typeCode = this.genTypes();
    const globals = [...this.globals.values()].map((g) => `  ${g.name}: ${g.vec ? 'null' : zeroOf(g.type)},`);
    const fnTable = [...this.emitted].map((k) => {
      const [n, i] = k.split('$');
      return `    ${i === '0' ? n : n + '$' + i}: ${this.jsName(n, +i)},`;
    });
    const retTypes = {};
    for (const name of this.usedBuiltins.keys()) {
      const b = this.builtins.get(name);
      retTypes[name] = b ? (b.ret ? tagType(b.ret) : 'v') : 'i';
    }
    return [
      '// Generated by tools/bb2js from the SCP:CB Ultimate Edition Reborn v2.2 Beta source.',
      '// Do not edit. Licensed CC BY-SA 3.0 (derived from the game source).',
      '/* eslint-disable */',
      `export const BUILTIN_RET = ${JSON.stringify(retTypes)};`,
      'export function createGame(RT) {',
      'const $ = RT.$, B = RT.builtins, O = RT.overrides;',
      'const T = {};',
      'const D = {};',
      'const G = {',
      ...globals,
      '};',
      typeCode,
      fnCode.join('\n'),
      mainCode,
      'return {',
      '  G, D, T, main: $main,',
      '  f: {',
      ...fnTable,
      '  },',
      '};',
      '}',
      '',
    ].join('\n');
  }
}

function walkStmts(stmts, fn) {
  for (const s of stmts || []) {
    fn(s);
    for (const key of ['then', 'else', 'body', 'def']) if (Array.isArray(s[key])) walkStmts(s[key], fn);
    if (s.cases) for (const c of s.cases) walkStmts(c.body, fn);
  }
}

function parseDefault(def, t) {
  if (def === undefined) return undefined;
  if (t === 's') return JSON.stringify(def.replace(/^"|"$/g, ''));
  const n = Number(def);
  if (Number.isNaN(n)) return '0';
  return t === 'f' ? fnum(Math.fround(n)) : String(n | 0);
}

function fnum(v) {
  if (v === Infinity) return 'Infinity';
  if (v === -Infinity) return '-Infinity';
  if (Number.isNaN(v)) return 'NaN';
  const s = String(v);
  return v < 0 ? `(${s})` : s;
}

function wrap(c) {
  return /^[\w.$]+$/.test(c) ? c : `(${c})`;
}

const RESERVED = new Set(['constructor', '__proto__', 'prototype']);
function safeProp(n) {
  return RESERVED.has(n) ? `f_${n}` : n;
}

function roundHalfEven(x) {
  const r = Math.round(x);
  if (Math.abs(x % 1) === 0.5 && r % 2 !== 0) return r - 1;
  return r | 0;
}
