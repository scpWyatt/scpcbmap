// BlitzBasic (Blitz3D TSS dialect) tokenizer and parser.
// Modelled on compiler/toker.cpp and compiler/parser.cpp of Blitz3D TSS
// (https://github.com/ZiYueCommentary/Blitz3D). Produces a plain-object AST.

const KEYWORDS = {
  dim: 'DIM', goto: 'GOTO', gosub: 'GOSUB', return: 'RETURN', exit: 'EXIT', if: 'IF', then: 'THEN',
  else: 'ELSE', endif: 'ENDIF', 'end if': 'ENDIF', elseif: 'ELSEIF', 'else if': 'ELSEIF', while: 'WHILE',
  wend: 'WEND', 'end while': 'WEND', for: 'FOR', to: 'TO', step: 'STEP', next: 'NEXT', continue: 'CONTINUE',
  function: 'FUNCTION', 'end function': 'ENDFUNCTION', type: 'TYPE', 'end type': 'ENDTYPE', endtype: 'ENDTYPE',
  each: 'EACH', local: 'LOCAL', global: 'GLOBAL', field: 'FIELD', const: 'CONST', select: 'SELECT', case: 'CASE',
  default: 'DEFAULT', 'end select': 'ENDSELECT', endselect: 'ENDSELECT', repeat: 'REPEAT', until: 'UNTIL',
  forever: 'FOREVER', data: 'DATA', read: 'READ', restore: 'RESTORE', abs: 'ABS', sgn: 'SGN', mod: 'MOD',
  pi: 'PI', true: 'TRUE', false: 'FALSE', int: 'INT', float: 'FLOAT', str: 'STR', include: 'INCLUDE',
  new: 'NEW', delete: 'DELETE', first: 'FIRST', last: 'LAST', insert: 'INSERT', before: 'BEFORE', after: 'AFTER',
  object: 'OBJECT', handle: 'HANDLE', and: 'AND', or: 'OR', lor: 'LOR', xor: 'XOR', not: 'NOT', shl: 'SHL',
  shr: 'SHR', sar: 'SAR', null: 'NULL', infinity: 'INFINITY', powtwo: 'POWTWO', end: 'END',
};
const TWO_WORD = new Set(Object.keys(KEYWORDS).filter((k) => k.includes(' ')));

export function tokenize(src, file) {
  const toks = [];
  const lines = src.split(/\r?\n/);
  for (let ln = 0; ln < lines.length; ln++) {
    const line = lines[ln] + '\n';
    let k = 0;
    const push = (t, v, from) => toks.push({ t, v, file, line: ln + 1, col: from + 1 });
    while (k < line.length) {
      const c = line[k];
      const from = k;
      if (c === '\n') {
        push('\n', '\n', from);
        k++;
        continue;
      }
      if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v') {
        k++;
        continue;
      }
      if (c === ';') {
        k = line.length - 1;
        continue;
      }
      const isDigit = (ch) => ch >= '0' && ch <= '9';
      if (c === '.' && isDigit(line[k + 1])) {
        for (k += 2; isDigit(line[k]); k++);
        push('FLOAT_C', line.slice(from, k), from);
        continue;
      }
      if (isDigit(c)) {
        for (k++; isDigit(line[k]); k++);
        if (line[k] === '.') {
          for (k++; isDigit(line[k]); k++);
          push('FLOAT_C', line.slice(from, k), from);
          continue;
        }
        push('INT_C', line.slice(from, k), from);
        continue;
      }
      if (c === '%' && (line[k + 1] === '0' || line[k + 1] === '1')) {
        for (k += 2; line[k] === '0' || line[k] === '1'; k++);
        push('BIN_C', line.slice(from, k), from);
        continue;
      }
      if (c === '$' && /[0-9a-fA-F]/.test(line[k + 1])) {
        for (k += 2; /[0-9a-fA-F]/.test(line[k]); k++);
        push('HEX_C', line.slice(from, k), from);
        continue;
      }
      if (/[A-Za-z]/.test(c)) {
        for (k++; /[A-Za-z0-9_]/.test(line[k]); k++);
        let ident = line.slice(from, k).toLowerCase();
        if (line[k] === ' ' && /[A-Za-z]/.test(line[k + 1])) {
          let t = k + 2;
          while (/[A-Za-z0-9_]/.test(line[t])) t++;
          const s = line.slice(from, t).toLowerCase();
          if (TWO_WORD.has(s)) {
            k = t;
            ident = s;
          }
        }
        if (ident in KEYWORDS) push(KEYWORDS[ident], ident, from);
        else push('IDENT', ident, from);
        continue;
      }
      if (c === '"') {
        for (k++; line[k] !== '"' && line[k] !== '\n'; k++);
        const s = line.slice(from + 1, k);
        if (line[k] === '"') k++;
        push('STR_C', s, from);
        continue;
      }
      const n = line[k + 1];
      if ((c === '<' && n === '>') || (c === '>' && n === '<') || (c === '!' && n === '=')) {
        push('NE', '<>', from);
        k += 2;
        continue;
      }
      if ((c === '<' && n === '=') || (c === '=' && n === '<')) {
        push('LE', '<=', from);
        k += 2;
        continue;
      }
      if ((c === '>' && n === '=') || (c === '=' && n === '>')) {
        push('GE', '>=', from);
        k += 2;
        continue;
      }
      // BlitzPRO uses &var as an address-of operator (Main_Core.bb, Map_Core.bb); TSS's
      // "modern" & | ! operators are not used by the game.
      if (c === '|' || c === '!') throw new Error(`${file}:${ln + 1}: operator ${c} not supported`);
      push(c, c, from);
      k++;
    }
  }
  toks.push({ t: 'EOF', v: '', file, line: lines.length + 1, col: 1 });
  return toks;
}

const TERM = new Set(['\n', ':', 'EOF']);

export class Parser {
  constructor(tokens, arrayNames) {
    this.toks = tokens;
    this.i = 0;
    this.arrayNames = arrayNames; // names declared with Dim anywhere
  }
  get cur() {
    return this.toks[this.i].t;
  }
  get tok() {
    return this.toks[this.i];
  }
  la(n) {
    return this.toks[Math.min(this.i + n, this.toks.length - 1)].t;
  }
  next() {
    if (this.i < this.toks.length - 1) this.i++;
    return this.cur;
  }
  err(msg) {
    const t = this.tok;
    throw new Error(`${t.file}:${t.line}:${t.col}: ${msg} (got ${JSON.stringify(t.v)})`);
  }
  expect(t, what) {
    if (this.cur !== t) this.err(`expected ${what || t}`);
    this.next();
  }
  ident() {
    if (this.cur !== 'IDENT') this.err('expected identifier');
    const v = this.tok.v;
    this.next();
    return v;
  }
  typeTag() {
    switch (this.cur) {
      case '%':
        this.next();
        return '%';
      case '#':
        this.next();
        return '#';
      case '$':
        this.next();
        return '$';
      case '.':
        this.next();
        return '.' + this.ident();
    }
    return '';
  }
  pos() {
    const t = this.tok;
    return { file: t.file, line: t.line };
  }

  // ---- program
  parseProgram() {
    const out = { consts: [], types: [], funcs: [], stmts: [] };
    this.stmtSeq('PROG', out.stmts, out);
    if (this.cur !== 'EOF') this.err('expected end of file');
    return out;
  }

  stmtSeq(scope, stmts, prog) {
    for (;;) {
      while (this.cur === ':' || (scope !== 'LINE' && this.cur === '\n')) this.next();
      const pos = this.pos();
      let r = null;
      switch (this.cur) {
        case 'INCLUDE':
          this.next();
          if (this.cur !== 'STR_C') this.err('expected include file');
          r = { k: 'include', file: this.tok.v };
          this.next();
          break;
        case 'IDENT': {
          const name = this.tok.v;
          this.next();
          const tag = this.typeTag();
          if (!this.arrayNames.has(name) && this.cur !== '=' && this.cur !== '\\' && this.cur !== '[') {
            // a function call statement, with or without parentheses
            let args;
            if (this.cur === '(') {
              let nest = 1;
              let k = 1;
              for (;; k++) {
                const c = this.la(k);
                if (TERM.has(c)) this.err('mismatched brackets');
                else if (c === '(') nest++;
                else if (c === ')' && !--nest) break;
              }
              if (TERM.has(this.la(k + 1)) || ['ELSE', 'ELSEIF', 'ENDIF'].includes(this.la(k + 1))) {
                this.next();
                args = this.exprSeq();
                this.expect(')', "')'");
              } else args = this.exprSeq();
            } else args = this.exprSeq();
            r = { k: 'expr', e: { k: 'call', name, tag, args }, pos };
          } else {
            const v = this.parseVar(name, tag);
            this.expect('=', "'='");
            r = { k: 'assign', target: v, e: this.expr(false), pos };
          }
          break;
        }
        case 'IF':
          this.next();
          r = this.parseIf();
          if (this.cur === 'ENDIF') this.next();
          break;
        case 'WHILE': {
          this.next();
          const cond = this.expr(false);
          const body = [];
          this.stmtSeq('BLOCK', body, prog);
          this.expect('WEND', "'Wend'");
          r = { k: 'while', cond, body, pos };
          break;
        }
        case 'REPEAT': {
          this.next();
          const body = [];
          this.stmtSeq('BLOCK', body, prog);
          const c = this.cur;
          if (c !== 'UNTIL' && c !== 'FOREVER') this.err("expected 'Until' or 'Forever'");
          this.next();
          r = { k: 'repeat', body, until: c === 'UNTIL' ? this.expr(false) : null, pos };
          break;
        }
        case 'SELECT': {
          this.next();
          const e = this.expr(false);
          const cases = [];
          let def = null;
          for (;;) {
            while (TERM.has(this.cur) && this.cur !== 'EOF') this.next();
            if (this.cur === 'CASE') {
              this.next();
              const exprs = this.exprSeq();
              const body = [];
              this.stmtSeq('BLOCK', body, prog);
              cases.push({ exprs, body });
              continue;
            } else if (this.cur === 'DEFAULT') {
              this.next();
              def = [];
              this.stmtSeq('BLOCK', def, prog);
              if (this.cur !== 'ENDSELECT') this.err("expected 'End Select'");
              break;
            } else if (this.cur === 'ENDSELECT') break;
            this.err("expected 'Case', 'Default' or 'End Select'");
          }
          this.next();
          r = { k: 'select', e, cases, def, pos };
          break;
        }
        case 'FOR': {
          this.next();
          const v = this.parseVar(this.ident(), this.typeTag());
          this.expect('=', "'='");
          if (this.cur === 'EACH') {
            this.next();
            const type = this.ident();
            const body = [];
            this.stmtSeq('BLOCK', body, prog);
            this.expect('NEXT', "'Next'");
            r = { k: 'foreach', v, type, body, pos };
          } else {
            const from = this.expr(false);
            this.expect('TO', "'To'");
            const to = this.expr(false);
            let step = { k: 'int', v: 1 };
            if (this.cur === 'STEP') {
              this.next();
              step = this.expr(false);
            }
            const body = [];
            this.stmtSeq('BLOCK', body, prog);
            this.expect('NEXT', "'Next'");
            r = { k: 'for', v, from, to, step, body, pos };
          }
          break;
        }
        case 'CONTINUE':
          this.next();
          r = { k: 'continue', pos };
          break;
        case 'EXIT':
          this.next();
          r = { k: 'exit', pos };
          break;
        case 'END':
          this.next();
          if (this.cur === '(' && this.la(1) === ')') {
            this.next();
            this.next();
          }
          r = { k: 'end', pos };
          break;
        case 'GOTO':
        case 'GOSUB':
          this.err('Goto/Gosub not supported');
          break;
        case 'RETURN':
          this.next();
          r = { k: 'return', e: this.expr(true), pos };
          break;
        case 'DELETE':
          if (this.next() === 'EACH') {
            this.next();
            r = { k: 'deleteEach', type: this.ident(), pos };
          } else r = { k: 'delete', e: this.expr(false), pos };
          break;
        case 'INSERT': {
          this.next();
          const e1 = this.expr(false);
          if (this.cur !== 'BEFORE' && this.cur !== 'AFTER') this.err("expected 'Before' or 'After'");
          const before = this.cur === 'BEFORE';
          this.next();
          r = { k: 'insert', e1, e2: this.expr(false), before, pos };
          break;
        }
        case 'TYPE':
          if (scope !== 'PROG') this.err('Type outside main program');
          this.next();
          prog.types.push(this.parseType());
          break;
        case 'CONST':
          do {
            this.next();
            prog.consts.push(this.varDecl(true));
          } while (this.cur === ',');
          break;
        case 'FUNCTION':
          if (scope !== 'PROG') this.err('Function outside main program');
          this.next();
          prog.funcs.push(this.parseFunc(prog));
          break;
        case 'DIM':
          do {
            this.next();
            const name = this.ident();
            const tag = this.typeTag();
            this.expect('(', "'('");
            const dims = this.exprSeq();
            this.expect(')', "')'");
            stmts.push({ k: 'dim', name, tag, dims, pos });
          } while (this.cur === ',');
          break;
        case 'LOCAL':
        case 'GLOBAL': {
          const kind = this.cur === 'LOCAL' ? 'local' : 'global';
          do {
            this.next();
            const d = this.varDecl(false);
            stmts.push({ k: kind, d, pos });
          } while (this.cur === ',');
          break;
        }
        case '.':
          this.next();
          r = { k: 'label', name: this.ident(), pos };
          if (prog) prog.lastLabel = r.name;
          break;
        case 'DATA':
          prog.datas = prog.datas || [];
          do {
            this.next();
            prog.datas.push({ label: prog.lastLabel || '', e: this.expr(false) });
          } while (this.cur === ',');
          break;
        case 'READ': {
          const vars = [];
          do {
            this.next();
            vars.push(this.parseVar(this.ident(), this.typeTag()));
          } while (this.cur === ',');
          r = { k: 'read', vars, pos };
          break;
        }
        case 'RESTORE':
          if (this.next() === 'IDENT') {
            r = { k: 'restore', label: this.tok.v, pos };
            this.next();
          } else r = { k: 'restore', label: '', pos };
          break;
        default:
          return;
      }
      if (r) stmts.push(r);
    }
  }

  parseIf() {
    const pos = this.pos();
    const cond = this.expr(false);
    if (this.cur === 'THEN') this.next();
    const blk = this.cur === ':' || this.cur === '\n'; // isTerm()
    const then = [];
    this.stmtSeq(blk ? 'BLOCK' : 'LINE', then);
    let els = null;
    if (this.cur === 'ELSEIF') {
      this.next();
      const inner = this.parseIf();
      els = [inner];
    } else if (this.cur === 'ELSE') {
      this.next();
      els = [];
      this.stmtSeq(blk ? 'BLOCK' : 'LINE', els);
    }
    if (blk) {
      if (this.cur !== 'ENDIF') this.err("expected 'EndIf'");
    } else if (this.cur !== '\n' && this.cur !== 'EOF') this.err('expected end of line');
    return { k: 'if', cond, then, else: els, pos };
  }

  varDecl(constant) {
    const name = this.ident();
    const tag = this.typeTag();
    if (this.cur === '[') {
      this.next();
      const size = this.exprSeq();
      this.expect(']', "']'");
      return { name, tag, vec: size[0] };
    }
    let init = null;
    if (this.cur === '=') {
      this.next();
      init = this.expr(false);
    } else if (constant) this.err('constant must be initialised');
    return { name, tag, init };
  }

  parseType() {
    const name = this.ident();
    while (this.cur === '\n') this.next();
    const fields = [];
    while (this.cur === 'FIELD') {
      do {
        this.next();
        fields.push(this.varDecl(false));
      } while (this.cur === ',');
      while (this.cur === '\n' || this.cur === ':') this.next();
    }
    if (this.cur !== 'ENDTYPE') this.err("expected 'Field' or 'End Type'");
    this.next();
    return { name, fields };
  }

  parseFunc(prog) {
    const pos = this.pos();
    const name = this.ident();
    const tag = this.typeTag();
    this.expect('(', "'('");
    const params = [];
    if (this.cur !== ')') {
      for (;;) {
        params.push(this.varDecl(false));
        if (this.cur !== ',') break;
        this.next();
      }
    }
    this.expect(')', "')'");
    const body = [];
    this.stmtSeq('BLOCK', body, prog);
    this.expect('ENDFUNCTION', "'End Function'");
    return { name, tag, params, body, pos };
  }

  parseVar(name, tag) {
    let v;
    if (this.cur === '(') {
      this.next();
      const idx = this.exprSeq();
      this.expect(')', "')'");
      v = { k: 'arr', name, tag, idx };
    } else v = { k: 'var', name, tag };
    for (;;) {
      if (this.cur === '\\') {
        this.next();
        const f = this.ident();
        const ftag = this.typeTag();
        v = { k: 'field', obj: v, name: f, tag: ftag };
      } else if (this.cur === '[') {
        this.next();
        const idx = this.exprSeq();
        if (idx.length !== 1) this.err('one index expected');
        this.expect(']', "']'");
        v = { k: 'vec', obj: v, idx: idx[0] };
      } else break;
    }
    return v;
  }

  exprSeq() {
    const out = [];
    let opt = true;
    for (;;) {
      const e = this.expr(opt);
      if (!e) break;
      out.push(e);
      if (this.cur !== ',') break;
      this.next();
      opt = false;
    }
    return out;
  }

  expr(opt) {
    if (this.cur === 'NOT') {
      this.next();
      return { k: 'not', e: this.expr1(false) };
    }
    return this.expr1(opt);
  }
  expr1(opt) {
    let l = this.expr1and(opt);
    if (!l) return null;
    for (;;) {
      const c = this.cur;
      if (c !== 'OR' && c !== 'LOR' && c !== 'XOR') return l;
      this.next();
      l = { k: 'bin', op: c, l, r: this.expr1and(false) };
    }
  }
  expr1and(opt) {
    let l = this.expr2(opt);
    if (!l) return null;
    for (;;) {
      if (this.cur !== 'AND') return l;
      this.next();
      l = { k: 'bin', op: 'AND', l, r: this.expr2(false) };
    }
  }
  expr2(opt) {
    let l = this.expr3(opt);
    if (!l) return null;
    for (;;) {
      const c = this.cur;
      if (!['<', '>', '=', 'LE', 'GE', 'NE'].includes(c)) return l;
      this.next();
      l = { k: 'rel', op: c, l, r: this.expr3(false) };
    }
  }
  expr3(opt) {
    let l = this.expr4(opt);
    if (!l) return null;
    for (;;) {
      const c = this.cur;
      if (c !== '+' && c !== '-') return l;
      this.next();
      l = { k: 'arith', op: c, l, r: this.expr4(false) };
    }
  }
  expr4(opt) {
    let l = this.expr5(opt);
    if (!l) return null;
    for (;;) {
      const c = this.cur;
      if (c !== 'SHL' && c !== 'SHR' && c !== 'SAR') return l;
      this.next();
      l = { k: 'bin', op: c, l, r: this.expr5(false) };
    }
  }
  expr5(opt) {
    let l = this.expr6(opt);
    if (!l) return null;
    for (;;) {
      const c = this.cur;
      if (c !== '*' && c !== '/' && c !== 'MOD') return l;
      this.next();
      l = { k: 'arith', op: c, l, r: this.expr6(false) };
    }
  }
  expr6(opt) {
    let l = this.uni(opt);
    if (!l) return null;
    for (;;) {
      if (this.cur !== '^') return l;
      this.next();
      l = { k: 'arith', op: '^', l, r: this.uni(false) };
    }
  }
  uni(opt) {
    const c = this.cur;
    switch (c) {
      case 'INT':
        if (this.next() === '%') this.next();
        return { k: 'cast', to: '%', e: this.uni(false) };
      case 'FLOAT':
        if (this.next() === '#') this.next();
        return { k: 'cast', to: '#', e: this.uni(false) };
      case 'STR':
        if (this.next() === '$') this.next();
        return { k: 'cast', to: '$', e: this.uni(false) };
      case 'OBJECT': {
        if (this.next() === '.') this.next();
        const type = this.ident();
        return { k: 'objcast', type, e: this.uni(false) };
      }
      case 'HANDLE':
        this.next();
        return { k: 'handle', e: this.uni(false) };
      case '&':
        this.next();
        return { k: 'addr', e: this.uni(false) };
      case '@': // BlitzPRO function pointer
        this.next();
        return { k: 'funcptr', name: this.ident() };
      case 'BEFORE':
        this.next();
        return { k: 'before', e: this.uni(false) };
      case 'AFTER':
        this.next();
        return { k: 'after', e: this.uni(false) };
      case '+':
      case '-':
      case '~':
      case 'ABS':
      case 'SGN':
      case 'POWTWO': {
        this.next();
        const e = this.uni(false);
        if (c === '~') return { k: 'bin', op: 'XOR', l: e, r: { k: 'int', v: -1 } };
        return { k: 'un', op: c, e };
      }
      default:
        return this.primary(opt);
    }
  }
  primary(opt) {
    const t = this.tok;
    switch (t.t) {
      case '(': {
        this.next();
        const e = this.expr(false);
        this.expect(')', "')'");
        return e;
      }
      case 'NEW':
        this.next();
        return { k: 'new', type: this.ident() };
      case 'FIRST':
        this.next();
        return { k: 'first', type: this.ident() };
      case 'LAST':
        this.next();
        return { k: 'last', type: this.ident() };
      case 'NULL':
        this.next();
        return { k: 'null' };
      case 'INT_C':
        this.next();
        return { k: 'int', v: parseInt(t.v, 10) | 0 };
      case 'FLOAT_C':
        this.next();
        return { k: 'float', v: Math.fround(parseFloat(t.v)) };
      case 'STR_C':
        this.next();
        return { k: 'str', v: t.v };
      case 'BIN_C': {
        this.next();
        let n = 0;
        for (const ch of t.v.slice(1)) n = (n << 1) | (ch === '1' ? 1 : 0);
        return { k: 'int', v: n | 0 };
      }
      case 'HEX_C': {
        this.next();
        return { k: 'int', v: parseInt(t.v.slice(1), 16) | 0 };
      }
      case 'PI':
        this.next();
        return { k: 'float', v: Math.fround(Math.PI) };
      case 'INFINITY':
        this.next();
        return { k: 'float', v: Infinity };
      case 'TRUE':
        this.next();
        return { k: 'int', v: 1 };
      case 'FALSE':
        this.next();
        return { k: 'int', v: 0 };
      case 'IDENT': {
        const name = t.v;
        this.next();
        const tag = this.typeTag();
        if (this.cur === '(' && !this.arrayNames.has(name)) {
          this.next();
          const args = this.exprSeq();
          this.expect(')', "')'");
          return { k: 'call', name, tag, args };
        }
        return this.parseVar(name, tag);
      }
      default:
        if (!opt) this.err('expected expression');
        return null;
    }
  }
}

// Names declared with Dim anywhere (TSS decides "array or function call" by what has
// been Dim'd so far; a whole-program pre-pass gives the same answer for this code base).
export function collectDimNames(tokens, set = new Set()) {
  for (let i = 0; i < tokens.length - 1; i++) {
    if (tokens[i].t !== 'DIM') continue;
    let j = i + 1;
    for (;;) {
      if (tokens[j].t === 'IDENT') set.add(tokens[j].v);
      // skip to the matching ')' then check for ','
      while (tokens[j] && tokens[j].t !== '(') j++;
      let nest = 0;
      for (; tokens[j]; j++) {
        if (tokens[j].t === '(') nest++;
        else if (tokens[j].t === ')' && --nest === 0) break;
      }
      j++;
      if (tokens[j] && tokens[j].t === ',') {
        j++;
        continue;
      }
      break;
    }
  }
  return set;
}
