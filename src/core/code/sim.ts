/**
 * Level 6, "Code the board": runs a compiled sketch on a simplified board.
 * Time is virtual: advance(ms) runs the sketch until it waits (delay) past that
 * time, or until a work budget is used (busy loops can't freeze the app).
 * Pins, serial output and simple stats (for the tasks) are plain data. Pure.
 */
import { compile, type CodeError, type Expr, type Func, type Program, type Stmt, type VarRef } from './lang.js';
import { LED_PIN, PIN_COUNT, PWM_PINS, pinName } from './pins.js';

export type PinMode = 'unset' | 'input' | 'output' | 'pullup';

export interface PinState {
  mode: PinMode;
  /** Digital level written by the sketch (0/1). */
  out: number;
  /** Last analogWrite value 0..255, or -1 when the pin is driven digitally. */
  pwm: number;
  /** A button on this pin is held down (student taps the pin). */
  pressed: boolean;
  /** Analog input value 0..1023 (A0..A5 only). */
  analog: number;
}

/** Things the student should know about, but the sketch keeps running. */
export type WarnCode = 'PIN_NOT_OUTPUT' | 'PIN_NOT_PWM' | 'SERIAL_NOT_BEGUN';
/** Things that stop the sketch. */
export type RunErrCode = 'PIN_INVALID' | 'ARRAY_BOUNDS' | 'DIV_ZERO' | 'TOO_DEEP';

export interface SimMessage {
  code: WarnCode | RunErrCode;
  line: number;
  args: Record<string, string>;
}

export interface SimStats {
  /** HIGH/LOW changes per pin while it is an OUTPUT. */
  toggles: number[];
  /** Most OUTPUT pins HIGH at the same moment. */
  maxHigh: number;
  /** Distinct analogWrite values per pin. */
  pwmLevels: Set<number>[];
  analogReads: number;
  /** Serial lines finished after an analogRead. */
  printsAfterRead: number;
  /** digitalRead calls on an input pin while its button was pressed. */
  pressedReads: number;
}

export type SimStatus = 'idle' | 'running' | 'error' | 'stopped';

/** Statements run per advance() before the sketch is paused until the next frame. */
export const WORK_BUDGET = 4000;
const MAX_DEPTH = 60;
const MAX_SERIAL_LINES = 200;

/** Thrown inside the interpreter to stop the sketch. */
class RunError extends Error {
  constructor(public readonly msg: SimMessage) {
    super(msg.code);
  }
}

/** Yield values from the interpreter. */
const BUDGET = -1;

type Gen<T> = Generator<number, T, void>;
const enum Flow {
  Normal,
  Break,
  Continue,
  Return,
}

function toInt(v: number): number {
  // Board ints are 16-bit, but long counters (millis) need more; 32-bit keeps both sensible.
  return v | 0;
}

export function newPins(): PinState[] {
  const pins: PinState[] = [];
  for (let i = 0; i < PIN_COUNT; i++) pins.push({ mode: 'unset', out: 0, pwm: -1, pressed: false, analog: 512 });
  return pins;
}

export class BoardSim {
  status: SimStatus = 'idle';
  /** Virtual time since RUN, ms. */
  time = 0;
  pins: PinState[] = newPins();
  serial: string[] = [];
  /** Text printed without a newline yet. */
  serialPart = '';
  serialBegun = false;
  /** Line of the statement running now (for the editor's marker). */
  line = 0;
  /** Compile error, or the runtime error that stopped the sketch. */
  error: CodeError | SimMessage | null = null;
  /** Warnings not yet read by the renderer (each once per pin per run). */
  warnings: SimMessage[] = [];
  stats: SimStats = BoardSim.emptyStats();
  /** Tone frequency on a pin (0 = silent), for an optional buzzer sound. */
  tone = 0;

  private program: Program | null = null;
  private globals: (number | number[])[] = [];
  private frames: (number | number[])[][] = [];
  private main: Gen<void> | null = null;
  private waitUntil = 0;
  private work = 0;
  private depth = 0;
  private retVal = 0;
  private seed = 1;
  private warned = new Set<string>();
  private readSinceLine = false;

  static emptyStats(): SimStats {
    return {
      toggles: new Array<number>(PIN_COUNT).fill(0),
      maxHigh: 0,
      pwmLevels: Array.from({ length: PIN_COUNT }, () => new Set<number>()),
      analogReads: 0,
      printsAfterRead: 0,
      pressedReads: 0,
    };
  }

  /** Compile and start. Inputs (buttons, analog values) carry over from the last run. */
  run(src: string): CodeError | null {
    const keep = this.pins;
    this.reset();
    for (let i = 0; i < PIN_COUNT; i++) {
      this.pins[i].pressed = keep[i].pressed;
      this.pins[i].analog = keep[i].analog;
    }
    const result = compile(src);
    if (!result.ok) {
      this.status = 'error';
      this.error = result.error;
      return result.error;
    }
    this.program = result.program;
    this.globals = new Array(result.program.globalCount).fill(0);
    this.status = 'running';
    this.main = this.start(result.program);
    return null;
  }

  /** Stop the sketch: outputs go LOW (like pressing RESET), inputs stay. */
  stop(): void {
    if (this.status === 'running') this.status = 'stopped';
    this.main = null;
    for (const p of this.pins) {
      p.mode = 'unset';
      p.out = 0;
      p.pwm = -1;
    }
    this.tone = 0;
    this.line = 0;
  }

  private reset(): void {
    this.status = 'idle';
    this.time = 0;
    this.pins = newPins();
    this.serial = [];
    this.serialPart = '';
    this.serialBegun = false;
    this.line = 0;
    this.error = null;
    this.warnings = [];
    this.stats = BoardSim.emptyStats();
    this.tone = 0;
    this.program = null;
    this.main = null;
    this.waitUntil = 0;
    this.depth = 0;
    this.frames = [];
    this.seed = 1;
    this.warned.clear();
    this.readSinceLine = false;
  }

  /** Move virtual time forward by ms (real frame time x speed). */
  advance(ms: number): void {
    if (this.status !== 'running' || this.main == null) return;
    const target = this.time + Math.max(0, ms);
    this.work = 0;
    try {
      for (;;) {
        if (this.waitUntil > target) {
          this.time = target;
          return;
        }
        if (this.waitUntil > this.time) this.time = this.waitUntil;
        const r = this.main.next();
        if (r.done) {
          this.status = 'stopped';
          return;
        }
        if (r.value === BUDGET) {
          // Busy code: let this frame's time pass, continue next frame.
          this.time = target;
          this.waitUntil = target;
          this.work = 0;
          return;
        }
        this.waitUntil = this.time + r.value;
      }
    } catch (err) {
      if (err instanceof RunError) {
        this.status = 'error';
        this.error = err.msg;
        this.main = null;
        return;
      }
      if (err instanceof RangeError) {
        this.status = 'error';
        this.error = { code: 'TOO_DEEP', line: this.line, args: {} };
        this.main = null;
        return;
      }
      throw err;
    }
  }

  /** Student taps a digital input pin: press / release its button. */
  setPressed(num: number, pressed: boolean): void {
    if (this.pins[num]) this.pins[num].pressed = pressed;
  }

  /** Student turns the knob / light on an analog pin. */
  setAnalog(num: number, value: number): void {
    if (this.pins[num]) this.pins[num].analog = Math.max(0, Math.min(1023, Math.round(value)));
  }

  /** 0..1 brightness of an LED on this pin (what the renderer shows). */
  level(num: number): number {
    const p = this.pins[num];
    if (!p) return 0;
    if (p.mode === 'output') return p.pwm >= 0 ? p.pwm / 255 : p.out;
    // Writing HIGH to an input only turns on a weak pull-up: an LED glows very dimly.
    if (p.mode === 'pullup' || ((p.mode === 'unset' || p.mode === 'input') && p.out === 1)) return 0.08;
    return 0;
  }

  /** What digitalRead() would see. */
  read(num: number): number {
    const p = this.pins[num];
    if (!p) return 0;
    if (p.mode === 'output') return p.out;
    if (p.mode === 'pullup') return p.pressed ? 0 : 1;
    return p.pressed ? 1 : 0;
  }

  // ------------------------------------------------------------ interpreter

  private *start(p: Program): Gen<void> {
    for (const d of p.globals) this.initDecl(d, this.globals);
    yield* this.call(p.setup, []);
    for (;;) {
      yield* this.call(p.loop, []);
      // An empty loop still costs time on a real board.
      if (++this.work >= WORK_BUDGET) yield BUDGET;
    }
  }

  private initDecl(d: { ref?: VarRef; size: number; init?: Expr; list?: Expr[]; ty: string }, store: (number | number[])[]): void {
    const ref = d.ref!;
    if (d.size >= 0) {
      const arr = new Array<number>(d.size).fill(0);
      if (d.list) d.list.forEach((e, i) => (arr[i] = this.conv(this.evalSync(e), d.ty)));
      store[ref.slot] = arr;
    } else {
      store[ref.slot] = d.init ? this.conv(this.evalSync(d.init), d.ty) : 0;
    }
  }

  private conv(v: number, ty: string): number {
    if (ty === 'int') return toInt(Number.isFinite(v) ? Math.trunc(v) : 0);
    if (ty === 'bool') return v ? 1 : 0;
    return v;
  }

  private *call(f: Func, args: number[]): Gen<number> {
    if (++this.depth > MAX_DEPTH) throw new RunError({ code: 'TOO_DEEP', line: f.line, args: { name: f.name } });
    const frame: (number | number[])[] = new Array(f.frame).fill(0);
    f.params.forEach((p, i) => (frame[p.ref!.slot] = this.conv(args[i] ?? 0, p.ty)));
    this.frames.push(frame);
    this.retVal = 0;
    try {
      yield* this.exec(f.body);
    } finally {
      this.frames.pop();
      this.depth--;
    }
    const v = this.retVal;
    this.retVal = 0;
    return this.conv(v, f.ret);
  }

  private store(ref: VarRef): (number | number[])[] {
    return ref.scope === 'g' ? this.globals : this.frames[this.frames.length - 1];
  }

  private *exec(s: Stmt): Gen<Flow> {
    this.line = s.line;
    if (++this.work >= WORK_BUDGET) {
      this.work = 0;
      yield BUDGET;
    }
    switch (s.t) {
      case 'block':
        for (const b of s.body) {
          const f = yield* this.exec(b);
          if (f !== Flow.Normal) return f;
        }
        return Flow.Normal;
      case 'decl':
        for (const d of s.decls) {
          if (d.size >= 0 || !d.init?.y) this.initDecl(d, this.store(d.ref!));
          else this.store(d.ref!)[d.ref!.slot] = this.conv(yield* this.evalGen(d.init), d.ty);
        }
        return Flow.Normal;
      case 'expr':
        yield* this.eval(s.e);
        return Flow.Normal;
      case 'if':
        if (yield* this.eval(s.c)) return yield* this.exec(s.a);
        if (s.b) return yield* this.exec(s.b);
        return Flow.Normal;
      case 'while':
        while (yield* this.eval(s.c)) {
          const f = yield* this.exec(s.body);
          if (f === Flow.Break) break;
          if (f === Flow.Return) return f;
          this.line = s.line;
        }
        return Flow.Normal;
      case 'do':
        do {
          const f = yield* this.exec(s.body);
          if (f === Flow.Break) break;
          if (f === Flow.Return) return f;
        } while (yield* this.eval(s.c));
        return Flow.Normal;
      case 'for':
        if (s.init) yield* this.exec(s.init);
        for (;;) {
          if (s.c && !(yield* this.eval(s.c))) break;
          const f = yield* this.exec(s.body);
          if (f === Flow.Break) break;
          if (f === Flow.Return) return f;
          if (s.step) yield* this.eval(s.step);
          if (++this.work >= WORK_BUDGET) {
            this.work = 0;
            yield BUDGET;
          }
        }
        return Flow.Normal;
      case 'break':
        return Flow.Break;
      case 'continue':
        return Flow.Continue;
      case 'return':
        this.retVal = s.e ? yield* this.eval(s.e) : 0;
        return Flow.Return;
      case 'empty':
        return Flow.Normal;
    }
  }

  /** Expressions that can't wait run without generators (fast path). */
  private *eval(e: Expr): Gen<number> {
    if (!e.y) return this.evalSync(e);
    return yield* this.evalGen(e);
  }

  private evalSync(e: Expr): number {
    switch (e.t) {
      case 'num':
        return e.v;
      case 'str':
        return 0;
      case 'var':
        return this.store(e.ref!)[e.ref!.slot] as number;
      case 'index':
        return this.getIndex(e, this.evalSync(e.index));
      case 'assign':
        return this.assign(e, this.evalSync(e.value), e.target.t === 'index' ? this.evalSync(e.target.index) : 0);
      case 'update':
        return this.update(e, e.target.t === 'index' ? this.evalSync(e.target.index) : 0);
      case 'bin':
        if (e.op === '&&') return this.evalSync(e.l) && this.evalSync(e.r) ? 1 : 0;
        if (e.op === '||') return this.evalSync(e.l) || this.evalSync(e.r) ? 1 : 0;
        return this.binop(e, this.evalSync(e.l), this.evalSync(e.r));
      case 'un':
        return this.unop(e.op, this.evalSync(e.a), e.ty);
      case 'cond':
        return this.evalSync(e.c) ? this.evalSync(e.a) : this.evalSync(e.b);
      case 'cast':
        return this.conv(this.evalSync(e.a), e.to);
      case 'call':
        return this.builtin(e, e.args.map((a) => this.evalSync(a)));
    }
  }

  private *evalGen(e: Expr): Gen<number> {
    switch (e.t) {
      case 'index':
        return this.getIndex(e, yield* this.eval(e.index));
      case 'assign': {
        const idx = e.target.t === 'index' ? yield* this.eval(e.target.index) : 0;
        return this.assign(e, yield* this.eval(e.value), idx);
      }
      case 'update':
        return this.update(e, e.target.t === 'index' ? yield* this.eval(e.target.index) : 0);
      case 'bin':
        if (e.op === '&&') return (yield* this.eval(e.l)) && (yield* this.eval(e.r)) ? 1 : 0;
        if (e.op === '||') return (yield* this.eval(e.l)) || (yield* this.eval(e.r)) ? 1 : 0;
        return this.binop(e, yield* this.eval(e.l), yield* this.eval(e.r));
      case 'un':
        return this.unop(e.op, yield* this.eval(e.a), e.ty);
      case 'cond':
        return (yield* this.eval(e.c)) ? yield* this.eval(e.a) : yield* this.eval(e.b);
      case 'cast':
        return this.conv(yield* this.eval(e.a), e.to);
      case 'call': {
        const args: number[] = [];
        for (const a of e.args) args.push(yield* this.eval(a));
        if (e.fn) {
          const line = this.line;
          const v = yield* this.call(e.fn, args);
          this.line = line;
          return v;
        }
        if (e.name === 'delay' || e.name === 'delayMicroseconds') {
          const ms = e.name === 'delay' ? args[0] : args[0] / 1000;
          this.line = e.line;
          this.work = 0;
          // delay(0) still lets time move a little, so loops of delay(0) can't hang.
          yield Math.max(ms, 0.001);
          return 0;
        }
        return this.builtin(e, args);
      }
      default:
        return this.evalSync(e);
    }
  }

  private getIndex(e: Expr & { t: 'index' }, i: number): number {
    const arr = this.store(e.ref!)[e.ref!.slot] as number[];
    const k = Math.trunc(i);
    if (k < 0 || k >= arr.length)
      throw new RunError({ code: 'ARRAY_BOUNDS', line: e.line, args: { name: e.name, i: String(k), n: String(arr.length) } });
    return arr[k];
  }

  private assign(e: Expr & { t: 'assign' }, value: number, idx: number): number {
    const target = e.target as Expr & { t: 'var' | 'index' };
    const ref = target.ref!;
    const cur = target.t === 'index' ? this.getIndex(target, idx) : (this.store(ref)[ref.slot] as number);
    let v = value;
    if (e.op !== '=') v = this.binop({ op: e.op.slice(0, -1), ty: ref.ty === 'float' || e.value.ty === 'float' ? 'float' : 'int', line: e.line }, cur, value);
    v = this.conv(v, ref.ty);
    if (target.t === 'index') (this.store(ref)[ref.slot] as number[])[Math.trunc(idx)] = v;
    else this.store(ref)[ref.slot] = v;
    return v;
  }

  private update(e: Expr & { t: 'update' }, idx: number): number {
    const target = e.target as Expr & { t: 'var' | 'index' };
    const ref = target.ref!;
    const cur = target.t === 'index' ? this.getIndex(target, idx) : (this.store(ref)[ref.slot] as number);
    const v = this.conv(cur + (e.op === '++' ? 1 : -1), ref.ty);
    if (target.t === 'index') (this.store(ref)[ref.slot] as number[])[Math.trunc(idx)] = v;
    else this.store(ref)[ref.slot] = v;
    return e.prefix ? v : cur;
  }

  private binop(e: { op: string; ty: string; line: number }, a: number, b: number): number {
    const isInt = e.ty !== 'float';
    switch (e.op) {
      case '+':
        return isInt ? toInt(a + b) : a + b;
      case '-':
        return isInt ? toInt(a - b) : a - b;
      case '*':
        return isInt ? toInt(Math.imul(a, b)) : a * b;
      case '/':
        if (isInt) {
          if (b === 0) throw new RunError({ code: 'DIV_ZERO', line: e.line, args: {} });
          return toInt(Math.trunc(a / b));
        }
        return a / b;
      case '%':
        if (b === 0) throw new RunError({ code: 'DIV_ZERO', line: e.line, args: {} });
        return toInt(a % b);
      case '==':
        return a === b ? 1 : 0;
      case '!=':
        return a !== b ? 1 : 0;
      case '<':
        return a < b ? 1 : 0;
      case '>':
        return a > b ? 1 : 0;
      case '<=':
        return a <= b ? 1 : 0;
      case '>=':
        return a >= b ? 1 : 0;
      case '&':
        return a & b;
      case '|':
        return a | b;
      case '^':
        return a ^ b;
      case '<<':
        return a << b;
      case '>>':
        return a >> b;
      case '&&':
        return a && b ? 1 : 0;
      case '||':
        return a || b ? 1 : 0;
    }
    return 0;
  }

  private unop(op: string, a: number, ty: string): number {
    if (op === '-') return ty === 'float' ? -a : toInt(-a);
    if (op === '!') return a ? 0 : 1;
    if (op === '~') return ~a;
    return a;
  }

  private warn(code: WarnCode, line: number, pin: number, args: Record<string, string> = {}): void {
    const key = `${code}:${pin}`;
    if (this.warned.has(key)) return;
    this.warned.add(key);
    this.warnings.push({ code, line, args: { pin: pinName(pin), ...args } });
  }

  private pin(e: Expr & { t: 'call' }, n: number, analogOnly = false): number {
    let k = Math.trunc(n);
    if (analogOnly && k >= 0 && k <= 5) k += 14; // analogRead(0) means A0
    const ok = analogOnly ? k >= 14 && k < PIN_COUNT : k >= 0 && k < PIN_COUNT;
    if (!ok) throw new RunError({ code: 'PIN_INVALID', line: e.line, args: { pin: String(Math.trunc(n)), name: e.name } });
    return k;
  }

  private countHigh(): void {
    let high = 0;
    for (const p of this.pins) if (p.mode === 'output' && (p.pwm >= 0 ? p.pwm > 0 : p.out === 1)) high++;
    if (high > this.stats.maxHigh) this.stats.maxHigh = high;
  }

  private print(text: string, newline: boolean): void {
    this.serialPart += text;
    if (!newline) return;
    this.serial.push(this.serialPart);
    if (this.serial.length > MAX_SERIAL_LINES) this.serial.shift();
    this.serialPart = '';
    if (this.readSinceLine) this.stats.printsAfterRead++;
    this.readSinceLine = false;
  }

  private format(e: Expr, v: number, base?: number): string {
    if (e.t === 'str') return e.v;
    if (e.ty === 'float') return v.toFixed(base ?? 2);
    if (base === 16) return (v >>> 0).toString(16).toUpperCase();
    if (base === 2) return (v >>> 0).toString(2);
    if (base === 8) return (v >>> 0).toString(8);
    return String(Math.trunc(v));
  }

  private rand(): number {
    // Small deterministic generator so runs repeat (randomSeed changes it).
    this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff;
    return this.seed / 0x80000000;
  }

  private builtin(e: Expr & { t: 'call' }, a: number[]): number {
    this.line = e.line;
    switch (e.name) {
      case 'pinMode': {
        const k = this.pin(e, a[0]);
        const p = this.pins[k];
        p.mode = a[1] === 1 ? 'output' : a[1] === 2 ? 'pullup' : 'input';
        if (p.mode !== 'output') p.pwm = -1;
        return 0;
      }
      case 'digitalWrite': {
        const k = this.pin(e, a[0]);
        const p = this.pins[k];
        const v = a[1] ? 1 : 0;
        if (p.mode !== 'output') this.warn('PIN_NOT_OUTPUT', e.line, k);
        if (p.mode === 'output' && (p.out !== v || p.pwm >= 0)) this.stats.toggles[k]++;
        p.out = v;
        p.pwm = -1;
        this.countHigh();
        return 0;
      }
      case 'digitalRead': {
        const k = this.pin(e, a[0]);
        if (this.pins[k].pressed && this.pins[k].mode !== 'output') this.stats.pressedReads++;
        return this.read(k);
      }
      case 'analogRead': {
        const k = this.pin(e, a[0], true);
        this.stats.analogReads++;
        this.readSinceLine = true;
        return this.pins[k].analog;
      }
      case 'analogWrite': {
        const k = this.pin(e, a[0]);
        const p = this.pins[k];
        const v = Math.max(0, Math.min(255, Math.trunc(a[1])));
        if (p.mode !== 'output') this.warn('PIN_NOT_OUTPUT', e.line, k);
        if (!PWM_PINS.includes(k)) {
          // A pin without PWM can only be fully on or off.
          this.warn('PIN_NOT_PWM', e.line, k);
          const d = v >= 128 ? 1 : 0;
          if (p.mode === 'output' && p.out !== d) this.stats.toggles[k]++;
          p.out = d;
          p.pwm = -1;
        } else {
          if (p.mode === 'output' && p.pwm !== v) {
            this.stats.pwmLevels[k].add(v);
            if (k === LED_PIN) this.stats.toggles[k]++;
          }
          p.pwm = v;
          p.out = v > 0 ? 1 : 0;
        }
        this.countHigh();
        return 0;
      }
      case 'millis':
        return toInt(Math.floor(this.time));
      case 'micros':
        return toInt(Math.floor(this.time * 1000));
      case 'random': {
        const [lo, hi] = a.length === 2 ? [a[0], a[1]] : [0, a[0]];
        if (hi <= lo) return Math.trunc(lo);
        return Math.trunc(lo + this.rand() * (hi - lo));
      }
      case 'randomSeed':
        this.seed = (Math.trunc(a[0]) & 0x7fffffff) || 1;
        return 0;
      case 'map': {
        const [x, inLo, inHi, outLo, outHi] = a;
        if (inHi === inLo) return toInt(outLo);
        return toInt(Math.trunc(((x - inLo) * (outHi - outLo)) / (inHi - inLo) + outLo));
      }
      case 'constrain':
        return Math.max(a[1], Math.min(a[2], a[0]));
      case 'min':
        return Math.min(a[0], a[1]);
      case 'max':
        return Math.max(a[0], a[1]);
      case 'abs':
        return Math.abs(a[0]);
      case 'sqrt':
        return Math.sqrt(a[0]);
      case 'pow':
        return Math.pow(a[0], a[1]);
      case 'sin':
        return Math.sin(a[0]);
      case 'cos':
        return Math.cos(a[0]);
      case 'tone':
        this.pin(e, a[0]);
        this.tone = Math.max(0, a[1]);
        return 0;
      case 'noTone':
        this.pin(e, a[0]);
        this.tone = 0;
        return 0;
      case 'Serial.begin':
        this.serialBegun = true;
        return 0;
      case 'Serial.print':
      case 'Serial.println': {
        if (!this.serialBegun) this.warn('SERIAL_NOT_BEGUN', e.line, 0);
        const text = e.args[0] ? this.format(e.args[0], a[0], e.args[1] ? a[1] : undefined) : '';
        this.print(text, e.name === 'Serial.println');
        return 0;
      }
      case 'Serial.available':
        return 0;
    }
    return 0;
  }
}
