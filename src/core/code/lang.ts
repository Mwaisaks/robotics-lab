/**
 * Level 6, "Code the board": a small subset of the board's C-like language,
 * enough for school sketches: setup()/loop(), int/long/float/bool/byte
 * variables and 1-D arrays, #define, if/else, for, while, do-while,
 * break/continue/return, user functions, and the usual operators.
 * compile() turns source into a checked program or friendly errors. Pure.
 */

export type ErrCode =
  | 'MISSING_SEMICOLON'
  | 'EXPECTED'
  | 'BAD_CHAR'
  | 'UNCLOSED_STRING'
  | 'UNCLOSED_COMMENT'
  | 'UNDECLARED'
  | 'UNKNOWN_FUNCTION'
  | 'ARG_COUNT'
  | 'DUPLICATE'
  | 'CONST_ASSIGN'
  | 'NOT_SUPPORTED'
  | 'BREAK_OUTSIDE'
  | 'VOID_VALUE'
  | 'NOT_ARRAY'
  | 'IS_ARRAY'
  | 'NO_SETUP'
  | 'NO_LOOP'
  | 'ARRAY_SIZE';

export interface CodeError {
  code: ErrCode;
  /** 1-based source line. */
  line: number;
  /** Extra values for the message, e.g. { name: 'ledPin' }. */
  args: Record<string, string>;
}

export class CompileError extends Error {
  constructor(public readonly info: CodeError) {
    super(`${info.code} line ${info.line} ${JSON.stringify(info.args)}`);
  }
}

function fail(code: ErrCode, line: number, args: Record<string, string> = {}): never {
  throw new CompileError({ code, line, args });
}

// ---------------------------------------------------------------- lexer

type TokKind = 'num' | 'id' | 'str' | 'op' | 'eof';
interface Tok {
  k: TokKind;
  v: string;
  line: number;
  /** Numbers: parsed value and whether it was written as a float (1.5, 2.0). */
  n?: number;
  f?: boolean;
}

const OPS = [
  '<<=', '>>=', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '==', '!=', '<=', '>=', '&&', '||', '<<', '>>',
  '{', '}', '(', ')', '[', ']', ';', ',', '.', '?', ':', '+', '-', '*', '/', '%', '=', '<', '>', '!', '&', '|', '^', '~',
];

function isIdStart(c: string): boolean {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_';
}
function isDigit(c: string): boolean {
  return c >= '0' && c <= '9';
}

export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  const defines = new Map<string, Tok[]>();
  let i = 0;
  let line = 1;
  let lineStart = true;
  /** Where tokens go: the main list, or a #define body being collected. */
  let sink: Tok[] = out;
  let defineLine = -1;

  const push = (t: Tok) => {
    const body = t.k === 'id' && sink === out ? defines.get(t.v) : undefined;
    if (body) for (const b of body) out.push({ ...b, line: t.line });
    else sink.push(t);
  };

  while (i < src.length) {
    const c = src[i];
    if (c === '\n') {
      line++;
      i++;
      lineStart = true;
      if (sink !== out) {
        sink = out;
        defineLine = -1;
      }
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      i++;
      continue;
    }
    if (c === '\\' && src[i + 1] === '\n' && sink !== out) {
      // line continuation inside a #define
      i += 2;
      line++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const start = line;
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') line++;
        i++;
      }
      if (i >= src.length) fail('UNCLOSED_COMMENT', start);
      i += 2;
      continue;
    }
    if (c === '#' && lineStart) {
      let j = i + 1;
      while (src[j] === ' ' || src[j] === '\t') j++;
      let word = '';
      while (j < src.length && isIdStart(src[j])) word += src[j++];
      if (word === 'define') {
        while (src[j] === ' ' || src[j] === '\t') j++;
        let name = '';
        while (j < src.length && (isIdStart(src[j]) || isDigit(src[j]))) name += src[j++];
        if (!name) fail('EXPECTED', line, { what: 'name' });
        if (src[j] === '(') fail('NOT_SUPPORTED', line, { what: '#define ( )' });
        const body: Tok[] = [];
        defines.set(name, body);
        sink = body;
        defineLine = line;
        i = j;
        lineStart = false;
        continue;
      }
      // #include, #pragma, ...: the simulator has everything built in; skip the line.
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    lineStart = false;
    void defineLine;

    if (isDigit(c) || (c === '.' && isDigit(src[i + 1] ?? ''))) {
      let j = i;
      let text = '';
      let isFloat = false;
      if (c === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X')) {
        j += 2;
        while (j < src.length && /[0-9a-fA-F]/.test(src[j])) text += src[j++];
        while (j < src.length && /[uUlL]/.test(src[j])) j++;
        push({ k: 'num', v: src.slice(i, j), line, n: parseInt(text || '0', 16), f: false });
        i = j;
        continue;
      }
      if (c === '0' && (src[i + 1] === 'b' || src[i + 1] === 'B')) {
        j += 2;
        while (j < src.length && (src[j] === '0' || src[j] === '1')) text += src[j++];
        push({ k: 'num', v: src.slice(i, j), line, n: parseInt(text || '0', 2), f: false });
        i = j;
        continue;
      }
      while (j < src.length && (isDigit(src[j]) || src[j] === '.')) {
        if (src[j] === '.') isFloat = true;
        j++;
      }
      if (src[j] === 'e' || src[j] === 'E') {
        isFloat = true;
        j++;
        if (src[j] === '+' || src[j] === '-') j++;
        while (j < src.length && isDigit(src[j])) j++;
      }
      const raw = src.slice(i, j);
      while (j < src.length && /[uUlLfF]/.test(src[j])) {
        if (src[j] === 'f' || src[j] === 'F') isFloat = true;
        j++;
      }
      const value = Number(raw);
      if (Number.isNaN(value)) fail('BAD_CHAR', line, { char: raw });
      push({ k: 'num', v: raw, line, n: value, f: isFloat });
      i = j;
      continue;
    }
    if (isIdStart(c)) {
      let j = i;
      while (j < src.length && (isIdStart(src[j]) || isDigit(src[j]))) j++;
      push({ k: 'id', v: src.slice(i, j), line });
      i = j;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let text = '';
      while (j < src.length && src[j] !== '"') {
        if (src[j] === '\n') fail('UNCLOSED_STRING', line);
        if (src[j] === '\\') {
          const e = src[j + 1];
          text += e === 'n' ? '\n' : e === 't' ? '\t' : (e ?? '');
          j += 2;
          continue;
        }
        text += src[j++];
      }
      if (j >= src.length) fail('UNCLOSED_STRING', line);
      push({ k: 'str', v: text, line });
      i = j + 1;
      continue;
    }
    if (c === "'") {
      // A char literal is its code: 'A' == 65.
      let ch = src[i + 1] ?? '';
      let len = 3;
      if (ch === '\\') {
        const e = src[i + 2] ?? '';
        ch = e === 'n' ? '\n' : e === 't' ? '\t' : e === '0' ? '\0' : e;
        len = 4;
      }
      if (src[i + len - 1] !== "'") fail('UNCLOSED_STRING', line);
      push({ k: 'num', v: src.slice(i, i + len), line, n: ch.charCodeAt(0), f: false });
      i += len;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op == null) fail('BAD_CHAR', line, { char: c });
    push({ k: 'op', v: op, line });
    i += op.length;
  }
  out.push({ k: 'eof', v: '', line });
  return out;
}

// ---------------------------------------------------------------- AST

export type Ty = 'int' | 'float' | 'bool' | 'void' | 'str';

export interface VarRef {
  /** Global slot or local frame slot. */
  scope: 'g' | 'l';
  slot: number;
  ty: Ty;
  isConst: boolean;
  /** Array length, or -1 for a plain variable. */
  size: number;
}

export type Expr =
  | { t: 'num'; v: number; ty: Ty; line: number; y: false }
  | { t: 'str'; v: string; ty: 'str'; line: number; y: false }
  | { t: 'var'; name: string; ref?: VarRef; ty: Ty; line: number; y: false }
  | { t: 'index'; name: string; ref?: VarRef; index: Expr; ty: Ty; line: number; y: boolean }
  | { t: 'assign'; op: string; target: Expr; value: Expr; ty: Ty; line: number; y: boolean }
  | { t: 'update'; op: '++' | '--'; prefix: boolean; target: Expr; ty: Ty; line: number; y: boolean }
  | { t: 'bin'; op: string; l: Expr; r: Expr; ty: Ty; line: number; y: boolean }
  | { t: 'un'; op: string; a: Expr; ty: Ty; line: number; y: boolean }
  | { t: 'cond'; c: Expr; a: Expr; b: Expr; ty: Ty; line: number; y: boolean }
  | { t: 'cast'; to: Ty; a: Expr; ty: Ty; line: number; y: boolean }
  | { t: 'call'; name: string; args: Expr[]; fn?: Func; ty: Ty; line: number; y: boolean };

export interface Declarator {
  name: string;
  ty: Ty;
  isConst: boolean;
  /** -1 = not an array; otherwise the array length. */
  size: number;
  init?: Expr;
  list?: Expr[];
  ref?: VarRef;
  line: number;
}

export type Stmt =
  | { t: 'block'; body: Stmt[]; line: number }
  | { t: 'decl'; decls: Declarator[]; line: number }
  | { t: 'expr'; e: Expr; line: number }
  | { t: 'if'; c: Expr; a: Stmt; b?: Stmt; line: number }
  | { t: 'while'; c: Expr; body: Stmt; line: number }
  | { t: 'do'; c: Expr; body: Stmt; line: number }
  | { t: 'for'; init?: Stmt; c?: Expr; step?: Expr; body: Stmt; line: number }
  | { t: 'break'; line: number }
  | { t: 'continue'; line: number }
  | { t: 'return'; e?: Expr; line: number }
  | { t: 'empty'; line: number };

export interface Func {
  name: string;
  ret: Ty;
  params: Declarator[];
  body: Stmt;
  line: number;
  /** Local frame size (params first). */
  frame: number;
  /** True if calling it can wait (delay inside, directly or through another function). */
  y: boolean;
}

export interface Program {
  globals: Declarator[];
  globalCount: number;
  funcs: Map<string, Func>;
  setup: Func;
  loop: Func;
}

// ---------------------------------------------------------------- built-ins

/** Named values every sketch can use. */
export const CONSTANTS: Record<string, number> = {
  HIGH: 1,
  LOW: 0,
  INPUT: 0,
  OUTPUT: 1,
  INPUT_PULLUP: 2,
  LED_BUILTIN: 13,
  true: 1,
  false: 0,
  A0: 14,
  A1: 15,
  A2: 16,
  A3: 17,
  A4: 18,
  A5: 19,
  PI: Math.PI,
};

interface Builtin {
  min: number;
  max: number;
  ret: Ty | 'arg';
  /** Can wait (delay). */
  y?: boolean;
}

export const BUILTINS: Record<string, Builtin> = {
  pinMode: { min: 2, max: 2, ret: 'void' },
  digitalWrite: { min: 2, max: 2, ret: 'void' },
  digitalRead: { min: 1, max: 1, ret: 'int' },
  analogRead: { min: 1, max: 1, ret: 'int' },
  analogWrite: { min: 2, max: 2, ret: 'void' },
  delay: { min: 1, max: 1, ret: 'void', y: true },
  delayMicroseconds: { min: 1, max: 1, ret: 'void', y: true },
  millis: { min: 0, max: 0, ret: 'int' },
  micros: { min: 0, max: 0, ret: 'int' },
  random: { min: 1, max: 2, ret: 'int' },
  randomSeed: { min: 1, max: 1, ret: 'void' },
  map: { min: 5, max: 5, ret: 'int' },
  constrain: { min: 3, max: 3, ret: 'arg' },
  min: { min: 2, max: 2, ret: 'arg' },
  max: { min: 2, max: 2, ret: 'arg' },
  abs: { min: 1, max: 1, ret: 'arg' },
  sqrt: { min: 1, max: 1, ret: 'float' },
  pow: { min: 2, max: 2, ret: 'float' },
  sin: { min: 1, max: 1, ret: 'float' },
  cos: { min: 1, max: 1, ret: 'float' },
  tone: { min: 2, max: 3, ret: 'void' },
  noTone: { min: 1, max: 1, ret: 'void' },
  'Serial.begin': { min: 1, max: 1, ret: 'void' },
  'Serial.print': { min: 1, max: 2, ret: 'void' },
  'Serial.println': { min: 0, max: 2, ret: 'void' },
  'Serial.available': { min: 0, max: 0, ret: 'int' },
};

const TYPE_WORDS: Record<string, Ty> = {
  int: 'int',
  long: 'int',
  short: 'int',
  byte: 'int',
  char: 'int',
  word: 'int',
  float: 'float',
  double: 'float',
  bool: 'bool',
  boolean: 'bool',
  void: 'void',
  int8_t: 'int',
  uint8_t: 'int',
  int16_t: 'int',
  uint16_t: 'int',
  int32_t: 'int',
  uint32_t: 'int',
};
const QUALIFIERS = new Set(['unsigned', 'signed', 'static', 'volatile', 'const']);
const UNSUPPORTED_TYPES = new Set(['String', 'struct', 'class', 'enum', 'union', 'switch', 'case', 'goto']);

// ---------------------------------------------------------------- parser

class Parser {
  private i = 0;
  constructor(private readonly toks: Tok[]) {}

  private peek(o = 0): Tok {
    return this.toks[Math.min(this.i + o, this.toks.length - 1)];
  }
  private next(): Tok {
    const t = this.peek();
    if (this.i < this.toks.length - 1) this.i++;
    return t;
  }
  private isOp(v: string, o = 0): boolean {
    const t = this.peek(o);
    return t.k === 'op' && t.v === v;
  }
  private eat(v: string): boolean {
    if (this.isOp(v)) {
      this.i++;
      return true;
    }
    return false;
  }
  /** Line of the previous token: a missing ';' belongs to the line that should end with it. */
  private prevLine(): number {
    return this.toks[Math.max(0, this.i - 1)].line;
  }
  private expect(v: string): Tok {
    if (this.isOp(v)) return this.next();
    if (v === ';') fail('MISSING_SEMICOLON', this.prevLine());
    const got = this.peek();
    fail('EXPECTED', got.k === 'eof' ? this.prevLine() : got.line, { what: v, got: got.v || 'end' });
  }
  private ident(): Tok {
    const t = this.peek();
    if (t.k !== 'id') fail('EXPECTED', t.line, { what: 'name', got: t.v || 'end' });
    return this.next();
  }

  /** At a type (with qualifiers)? */
  private atType(): boolean {
    let o = 0;
    while (this.peek(o).k === 'id' && QUALIFIERS.has(this.peek(o).v)) o++;
    const t = this.peek(o);
    if (t.k !== 'id') return o > 0; // "unsigned x" means unsigned int
    if (UNSUPPORTED_TYPES.has(t.v) && t.v !== 'switch' && t.v !== 'case' && t.v !== 'goto') return true;
    return t.v in TYPE_WORDS || (o > 0 && this.peek(o + 1).k !== 'op');
  }

  private type(): { ty: Ty; isConst: boolean; line: number } {
    let isConst = false;
    let sawQual = false;
    const line = this.peek().line;
    while (this.peek().k === 'id' && QUALIFIERS.has(this.peek().v)) {
      if (this.peek().v === 'const') isConst = true;
      sawQual = true;
      this.next();
    }
    const t = this.peek();
    if (t.k === 'id' && UNSUPPORTED_TYPES.has(t.v)) fail('NOT_SUPPORTED', t.line, { what: t.v });
    if (t.k === 'id' && t.v in TYPE_WORDS) {
      this.next();
      // "long int", "unsigned long int"
      while (this.peek().k === 'id' && (this.peek().v === 'int' || this.peek().v === 'long') && this.peek(1).k === 'id')
        this.next();
      return { ty: TYPE_WORDS[t.v], isConst, line };
    }
    if (sawQual) return { ty: 'int', isConst, line };
    fail('EXPECTED', t.line, { what: 'type', got: t.v || 'end' });
  }

  program(): { globals: Declarator[]; funcs: Func[] } {
    const globals: Declarator[] = [];
    const funcs: Func[] = [];
    while (this.peek().k !== 'eof') {
      if (this.eat(';')) continue;
      if (!this.atType()) {
        const t = this.peek();
        if (t.k === 'id' && UNSUPPORTED_TYPES.has(t.v)) fail('NOT_SUPPORTED', t.line, { what: t.v });
        fail('EXPECTED', t.line, { what: 'type', got: t.v || 'end' });
      }
      const { ty, isConst, line } = this.type();
      const name = this.ident();
      if (this.isOp('(')) {
        funcs.push(this.func(ty, name.v, line));
        continue;
      }
      globals.push(...this.declRest(ty, isConst, name).decls);
    }
    return { globals, funcs };
  }

  private func(ret: Ty, name: string, line: number): Func {
    this.expect('(');
    const params: Declarator[] = [];
    if (!this.isOp(')')) {
      if (this.peek().k === 'id' && this.peek().v === 'void' && this.isOp(')', 1)) this.next();
      else
        do {
          const { ty, isConst } = this.type();
          const n = this.ident();
          if (this.isOp('[')) fail('NOT_SUPPORTED', n.line, { what: 'array parameter' });
          params.push({ name: n.v, ty, isConst, size: -1, line: n.line });
        } while (this.eat(','));
    }
    this.expect(')');
    if (this.isOp(';')) fail('NOT_SUPPORTED', line, { what: 'prototype' });
    if (!this.isOp('{')) this.expect('{');
    const body = this.block();
    return { name, ret, params, body, line, frame: 0, y: false };
  }

  /** After "type name": [size] [= init] {, name ...} ; */
  private declRest(ty: Ty, isConst: boolean, first: Tok): { t: 'decl'; decls: Declarator[]; line: number } {
    const decls: Declarator[] = [];
    let name = first;
    for (;;) {
      if (ty === 'void') fail('EXPECTED', name.line, { what: '(', got: this.peek().v || 'end' });
      const d: Declarator = { name: name.v, ty, isConst, size: -1, line: name.line };
      if (this.eat('[')) {
        if (this.isOp(']')) d.size = 0;
        else {
          const n = this.peek();
          if (n.k !== 'num' || n.f) fail('ARRAY_SIZE', n.line, { name: d.name });
          this.next();
          d.size = n.n ?? 0;
        }
        this.expect(']');
        if (this.eat('=')) {
          this.expect('{');
          d.list = [];
          if (!this.isOp('}'))
            do {
              if (this.isOp('}')) break;
              d.list.push(this.assign());
            } while (this.eat(','));
          this.expect('}');
          if (d.size === 0) d.size = d.list.length;
        }
        if (d.size <= 0 || d.size > 1000) fail('ARRAY_SIZE', d.line, { name: d.name });
      } else if (this.eat('=')) {
        d.init = this.assign();
      }
      decls.push(d);
      if (!this.eat(',')) break;
      name = this.ident();
    }
    this.expect(';');
    return { t: 'decl', decls, line: first.line };
  }

  private block(): Stmt {
    const line = this.expect('{').line;
    const body: Stmt[] = [];
    while (!this.isOp('}')) {
      if (this.peek().k === 'eof') fail('EXPECTED', this.prevLine(), { what: '}', got: 'end' });
      body.push(this.stmt());
    }
    this.next();
    return { t: 'block', body, line };
  }

  private stmt(): Stmt {
    const t = this.peek();
    const line = t.line;
    if (t.k === 'op' && t.v === '{') return this.block();
    if (t.k === 'op' && t.v === ';') {
      this.next();
      return { t: 'empty', line };
    }
    if (t.k === 'id') {
      switch (t.v) {
        case 'if': {
          this.next();
          this.expect('(');
          const c = this.expr();
          this.expect(')');
          const a = this.stmt();
          let b: Stmt | undefined;
          if (this.peek().k === 'id' && this.peek().v === 'else') {
            this.next();
            b = this.stmt();
          }
          return { t: 'if', c, a, b, line };
        }
        case 'while': {
          this.next();
          this.expect('(');
          const c = this.expr();
          this.expect(')');
          return { t: 'while', c, body: this.stmt(), line };
        }
        case 'do': {
          this.next();
          const body = this.stmt();
          const w = this.ident();
          if (w.v !== 'while') fail('EXPECTED', w.line, { what: 'while', got: w.v });
          this.expect('(');
          const c = this.expr();
          this.expect(')');
          this.expect(';');
          return { t: 'do', c, body, line };
        }
        case 'for': {
          this.next();
          this.expect('(');
          let init: Stmt | undefined;
          if (this.atType()) {
            const { ty, isConst } = this.type();
            init = this.declRest(ty, isConst, this.ident());
          } else if (!this.eat(';')) {
            init = { t: 'expr', e: this.expr(), line };
            this.expect(';');
          }
          const c = this.isOp(';') ? undefined : this.expr();
          this.expect(';');
          const step = this.isOp(')') ? undefined : this.expr();
          this.expect(')');
          return { t: 'for', init, c, step, body: this.stmt(), line };
        }
        case 'break':
          this.next();
          this.expect(';');
          return { t: 'break', line };
        case 'continue':
          this.next();
          this.expect(';');
          return { t: 'continue', line };
        case 'return': {
          this.next();
          const e = this.isOp(';') ? undefined : this.expr();
          this.expect(';');
          return { t: 'return', e, line };
        }
        case 'else':
          fail('EXPECTED', line, { what: 'if', got: 'else' });
      }
      if (UNSUPPORTED_TYPES.has(t.v)) fail('NOT_SUPPORTED', line, { what: t.v });
      if (this.atType() && !(this.peek(1).k === 'op' && this.peek(1).v !== '*')) {
        const { ty, isConst } = this.type();
        return this.declRest(ty, isConst, this.ident());
      }
    }
    const e = this.expr();
    this.expect(';');
    return { t: 'expr', e, line };
  }

  // Expressions, lowest to highest precedence.
  expr(): Expr {
    const e = this.assign();
    if (this.isOp(',')) fail('NOT_SUPPORTED', e.line, { what: ',' });
    return e;
  }

  private assign(): Expr {
    const left = this.ternary();
    const t = this.peek();
    if (t.k === 'op' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].includes(t.v)) {
      this.next();
      if (left.t !== 'var' && left.t !== 'index') fail('EXPECTED', t.line, { what: 'name', got: t.v });
      const value = this.assign();
      return { t: 'assign', op: t.v, target: left, value, ty: 'int', line: t.line, y: false };
    }
    return left;
  }

  private ternary(): Expr {
    const c = this.binary(0);
    if (this.eat('?')) {
      const a = this.assign();
      this.expect(':');
      const b = this.assign();
      return { t: 'cond', c, a, b, ty: 'int', line: c.line, y: false };
    }
    return c;
  }

  private static readonly LEVELS: string[][] = [
    ['||'],
    ['&&'],
    ['|'],
    ['^'],
    ['&'],
    ['==', '!='],
    ['<', '>', '<=', '>='],
    ['<<', '>>'],
    ['+', '-'],
    ['*', '/', '%'],
  ];

  private binary(level: number): Expr {
    if (level >= Parser.LEVELS.length) return this.unary();
    let l = this.binary(level + 1);
    for (;;) {
      const t = this.peek();
      if (t.k !== 'op' || !Parser.LEVELS[level].includes(t.v)) return l;
      this.next();
      const r = this.binary(level + 1);
      l = { t: 'bin', op: t.v, l, r, ty: 'int', line: t.line, y: false };
    }
  }

  private unary(): Expr {
    const t = this.peek();
    if (t.k === 'op' && (t.v === '-' || t.v === '+' || t.v === '!' || t.v === '~')) {
      this.next();
      return { t: 'un', op: t.v, a: this.unary(), ty: 'int', line: t.line, y: false };
    }
    if (t.k === 'op' && (t.v === '++' || t.v === '--')) {
      this.next();
      const target = this.unary();
      return { t: 'update', op: t.v, prefix: true, target, ty: 'int', line: t.line, y: false };
    }
    // C cast: (int) x, (float) x
    if (t.k === 'op' && t.v === '(' && this.peek(1).k === 'id' && this.peek(1).v in TYPE_WORDS && this.isOp(')', 2)) {
      this.next();
      const to = TYPE_WORDS[this.next().v];
      this.next();
      return { t: 'cast', to, a: this.unary(), ty: to, line: t.line, y: false };
    }
    return this.postfix();
  }

  private postfix(): Expr {
    let e = this.primary();
    for (;;) {
      const t = this.peek();
      if (t.k === 'op' && (t.v === '++' || t.v === '--')) {
        this.next();
        e = { t: 'update', op: t.v, prefix: false, target: e, ty: 'int', line: t.line, y: false };
        continue;
      }
      if (t.k === 'op' && t.v === '[') {
        if (e.t !== 'var') fail('NOT_ARRAY', t.line, { name: '?' });
        this.next();
        const index = this.expr();
        this.expect(']');
        e = { t: 'index', name: e.name, index, ty: 'int', line: e.line, y: false };
        continue;
      }
      return e;
    }
  }

  private primary(): Expr {
    const t = this.next();
    if (t.k === 'num') return { t: 'num', v: t.n ?? 0, ty: t.f ? 'float' : 'int', line: t.line, y: false };
    if (t.k === 'str') return { t: 'str', v: t.v, ty: 'str', line: t.line, y: false };
    if (t.k === 'op' && t.v === '(') {
      const e = this.expr();
      this.expect(')');
      return e;
    }
    if (t.k === 'id') {
      let name = t.v;
      if (name === 'Serial' && this.isOp('.')) {
        this.next();
        name = `Serial.${this.ident().v}`;
        if (!this.isOp('(')) fail('EXPECTED', t.line, { what: '(', got: this.peek().v || 'end' });
      }
      // int(x), float(x) conversions
      if (name in TYPE_WORDS && name !== 'void' && this.isOp('(')) {
        this.next();
        const a = this.expr();
        this.expect(')');
        return { t: 'cast', to: TYPE_WORDS[name], a, ty: TYPE_WORDS[name], line: t.line, y: false };
      }
      if (this.eat('(')) {
        const args: Expr[] = [];
        if (!this.isOp(')'))
          do {
            args.push(this.assign());
          } while (this.eat(','));
        this.expect(')');
        return { t: 'call', name, args, ty: 'int', line: t.line, y: false };
      }
      return { t: 'var', name, ty: 'int', line: t.line, y: false };
    }
    if (t.k === 'eof') fail('EXPECTED', this.prevLine(), { what: 'value', got: 'end' });
    fail('EXPECTED', t.line, { what: 'value', got: t.v });
  }
}

// ---------------------------------------------------------------- checker

class Checker {
  private scopes: Map<string, VarRef>[] = [];
  private globals = new Map<string, VarRef>();
  private globalCount = 0;
  private frame = 0;
  private loops = 0;
  private current: Func | null = null;
  /** Calls from each function, to work out which functions can wait. */
  private calls = new Map<Func, Set<Func>>();

  constructor(private readonly funcs: Map<string, Func>) {}

  run(globals: Declarator[]): number {
    for (const d of globals) this.declare(d, true);
    for (const f of this.funcs.values()) this.func(f);
    // Can-wait flag spreads through the call graph (delay inside a helper).
    let changed = true;
    while (changed) {
      changed = false;
      for (const [f, callees] of this.calls)
        if (!f.y) for (const c of callees) if (c.y) (f.y = true), (changed = true);
    }
    return this.globalCount;
  }

  private declare(d: Declarator, global: boolean): void {
    if (d.init) this.expr(d.init, true);
    if (d.list) {
      if (d.list.length > d.size) fail('ARRAY_SIZE', d.line, { name: d.name });
      for (const e of d.list) this.expr(e, true);
    }
    const table = global ? this.globals : this.scopes[this.scopes.length - 1];
    if (table.has(d.name) || (global && this.funcs.has(d.name))) fail('DUPLICATE', d.line, { name: d.name });
    if (d.name in CONSTANTS || d.name in BUILTINS) fail('DUPLICATE', d.line, { name: d.name });
    const ref: VarRef = {
      scope: global ? 'g' : 'l',
      slot: global ? this.globalCount++ : this.frame++,
      ty: d.ty,
      isConst: d.isConst,
      size: d.size,
    };
    d.ref = ref;
    table.set(d.name, ref);
  }

  private lookup(name: string): VarRef | undefined {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const r = this.scopes[i].get(name);
      if (r) return r;
    }
    return this.globals.get(name);
  }

  private func(f: Func): void {
    this.current = f;
    this.frame = 0;
    this.scopes = [new Map()];
    this.calls.set(f, new Set());
    for (const p of f.params) this.declare(p, false);
    this.stmt(f.body, true);
    f.frame = this.frame;
    this.current = null;
  }

  private stmt(s: Stmt, sameScope = false): void {
    switch (s.t) {
      case 'block':
        if (!sameScope) this.scopes.push(new Map());
        for (const b of s.body) this.stmt(b);
        if (!sameScope) this.scopes.pop();
        return;
      case 'decl':
        for (const d of s.decls) this.declare(d, false);
        return;
      case 'expr':
        this.expr(s.e, false);
        return;
      case 'if':
        this.expr(s.c, true);
        this.scoped(s.a);
        if (s.b) this.scoped(s.b);
        return;
      case 'while':
      case 'do':
        this.expr(s.c, true);
        this.loops++;
        this.scoped(s.body);
        this.loops--;
        return;
      case 'for':
        this.scopes.push(new Map());
        if (s.init) this.stmt(s.init);
        if (s.c) this.expr(s.c, true);
        if (s.step) this.expr(s.step, false);
        this.loops++;
        this.scoped(s.body);
        this.loops--;
        this.scopes.pop();
        return;
      case 'break':
      case 'continue':
        if (this.loops === 0) fail('BREAK_OUTSIDE', s.line, { what: s.t });
        return;
      case 'return':
        if (s.e) this.expr(s.e, true);
        return;
      case 'empty':
        return;
    }
  }

  private scoped(s: Stmt): void {
    this.scopes.push(new Map());
    this.stmt(s, true);
    this.scopes.pop();
  }

  /** Resolve names, set types and the can-wait flag. `value`: the result is used. */
  private expr(e: Expr, value: boolean): void {
    switch (e.t) {
      case 'num':
      case 'str':
        return;
      case 'var': {
        if (e.name in CONSTANTS && !this.lookup(e.name)) {
          const v = CONSTANTS[e.name];
          const asNum = e as unknown as { t: 'num'; v: number; ty: Ty };
          asNum.t = 'num';
          asNum.v = v;
          asNum.ty = e.name === 'true' || e.name === 'false' ? 'bool' : Number.isInteger(v) ? 'int' : 'float';
          return;
        }
        const ref = this.lookup(e.name);
        if (!ref) {
          if (this.funcs.has(e.name) || e.name in BUILTINS) fail('EXPECTED', e.line, { what: '(', got: e.name });
          fail('UNDECLARED', e.line, { name: e.name });
        }
        if (ref.size >= 0) fail('IS_ARRAY', e.line, { name: e.name });
        e.ref = ref;
        e.ty = ref.ty;
        return;
      }
      case 'index': {
        const ref = this.lookup(e.name);
        if (!ref) fail('UNDECLARED', e.line, { name: e.name });
        if (ref.size < 0) fail('NOT_ARRAY', e.line, { name: e.name });
        e.ref = ref;
        e.ty = ref.ty;
        this.expr(e.index, true);
        e.y = e.index.y;
        return;
      }
      case 'assign':
      case 'update': {
        this.expr(e.target, true);
        const ref = e.target.t === 'var' || e.target.t === 'index' ? e.target.ref : undefined;
        if (e.target.t !== 'var' && e.target.t !== 'index') fail('EXPECTED', e.line, { what: 'name', got: '' });
        if (ref?.isConst) fail('CONST_ASSIGN', e.line, { name: e.target.name });
        if (e.t === 'assign') this.expr(e.value, true);
        e.ty = e.target.ty;
        e.y = e.target.y || (e.t === 'assign' && e.value.y);
        return;
      }
      case 'bin': {
        this.expr(e.l, true);
        this.expr(e.r, true);
        e.y = e.l.y || e.r.y;
        if (['==', '!=', '<', '>', '<=', '>=', '&&', '||'].includes(e.op)) e.ty = 'bool';
        else if (['%', '&', '|', '^', '<<', '>>'].includes(e.op)) e.ty = 'int';
        else e.ty = e.l.ty === 'float' || e.r.ty === 'float' ? 'float' : 'int';
        if (e.l.ty === 'str' || e.r.ty === 'str') fail('NOT_SUPPORTED', e.line, { what: 'text + text' });
        return;
      }
      case 'un':
        this.expr(e.a, true);
        e.y = e.a.y;
        e.ty = e.op === '!' ? 'bool' : e.op === '~' ? 'int' : e.a.ty === 'float' ? 'float' : 'int';
        return;
      case 'cond':
        this.expr(e.c, true);
        this.expr(e.a, true);
        this.expr(e.b, true);
        e.y = e.c.y || e.a.y || e.b.y;
        e.ty = e.a.ty === 'float' || e.b.ty === 'float' ? 'float' : e.a.ty;
        return;
      case 'cast':
        this.expr(e.a, true);
        e.y = e.a.y;
        return;
      case 'call': {
        for (const a of e.args) this.expr(a, true);
        const argsWait = e.args.some((a) => a.y);
        const user = this.funcs.get(e.name);
        if (user) {
          if (e.args.length !== user.params.length)
            fail('ARG_COUNT', e.line, { name: e.name, n: String(user.params.length) });
          e.fn = user;
          e.ty = user.ret;
          if (this.current) this.calls.get(this.current)?.add(user);
          // y is finalised after the call graph pass; mark calls to user functions lazily.
          e.y = true;
        } else {
          const b = BUILTINS[e.name];
          if (!b) {
            if (this.lookup(e.name)) fail('EXPECTED', e.line, { what: ';', got: '(' });
            fail('UNKNOWN_FUNCTION', e.line, { name: e.name });
          }
          if (e.args.length < b.min || e.args.length > b.max)
            fail('ARG_COUNT', e.line, { name: e.name, n: String(b.min) });
          e.ty = b.ret === 'arg' ? (e.args.some((a) => a.ty === 'float') ? 'float' : 'int') : b.ret;
          e.y = argsWait || b.y === true;
          if (e.name.startsWith('Serial.print') && e.args[1]) {
            // second argument is a base (DEC/HEX) or decimal places: allowed as a number only
          }
        }
        if (value && e.ty === 'void') fail('VOID_VALUE', e.line, { name: e.name });
        return;
      }
    }
  }
}

/** Extra names Serial.print accepts as its second argument. */
CONSTANTS.DEC = 10;
CONSTANTS.HEX = 16;
CONSTANTS.BIN = 2;
CONSTANTS.OCT = 8;

export type CompileResult = { ok: true; program: Program } | { ok: false; error: CodeError };

/** Parse and check a sketch. Never throws. */
export function compile(src: string): CompileResult {
  try {
    const { globals, funcs } = new Parser(tokenize(src)).program();
    const map = new Map<string, Func>();
    for (const f of funcs) {
      if (map.has(f.name) || f.name in BUILTINS) fail('DUPLICATE', f.line, { name: f.name });
      map.set(f.name, f);
    }
    const setup = map.get('setup');
    const loop = map.get('loop');
    if (!setup) fail('NO_SETUP', 1);
    if (!loop) fail('NO_LOOP', 1);
    const globalCount = new Checker(map).run(globals);
    return { ok: true, program: { globals, globalCount, funcs: map, setup, loop } };
  } catch (err) {
    if (err instanceof CompileError) return { ok: false, error: err.info };
    // Deep nesting can overflow the parser: report it as a syntax problem, not a crash.
    return { ok: false, error: { code: 'NOT_SUPPORTED', line: 1, args: { what: String(err) } } };
  }
}
