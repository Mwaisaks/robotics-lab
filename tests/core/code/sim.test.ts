import { describe, expect, it } from 'vitest';
import { BoardSim } from '../../../src/core/code/sim.js';
import { EXAMPLES } from '../../../src/core/code/tasks.js';

const ex = (id: string) => EXAMPLES.find((e) => e.id === id)!.code;

function run(src: string, ms = 0): BoardSim {
  const sim = new BoardSim();
  const e = sim.run(src);
  if (e) throw new Error(JSON.stringify(e));
  sim.advance(ms);
  return sim;
}

describe('BoardSim', () => {
  it('blinks D13 with virtual time', () => {
    const sim = run(ex('blink'), 100);
    expect(sim.pins[13].mode).toBe('output');
    expect(sim.level(13)).toBe(1);
    sim.advance(500); // t = 600: LOW half
    expect(sim.level(13)).toBe(0);
    sim.advance(500); // t = 1100: HIGH again
    expect(sim.level(13)).toBe(1);
    expect(sim.stats.toggles[13]).toBe(3);
  });

  it('runs integer and float maths like the board', () => {
    const sim = run(
      `int a; float b; int c; long m;
       void setup() { a = 7 / 2; b = 7 / 2.0; c = 7 % 3; m = 100000; m = m * 3; }
       void loop() { Serial.begin(9600); Serial.println(a); Serial.println(b); Serial.println(c); Serial.println(m); delay(1000); }`,
      1,
    );
    expect(sim.serial).toEqual(['3', '3.50', '1', '300000']);
  });

  it('supports arrays, for, while, functions and return values', () => {
    const sim = run(
      `int v[] = {1, 2, 3, 4};
       int sum(int n) { int s = 0; int i = 0; while (i < n) { s += v[i]; i++; } return s; }
       int twice(int x) { return x * 2; }
       void setup() { Serial.begin(9600); }
       void loop() { Serial.println(twice(sum(4))); for (int i = 0; i < 10; i++) { if (i == 3) break; Serial.print(i); } Serial.println(""); delay(1000); }`,
      1,
    );
    expect(sim.serial).toEqual(['20', '012']);
  });

  it('waits inside user functions that call delay', () => {
    const sim = run(
      `void flash(int pin) { digitalWrite(pin, HIGH); delay(200); digitalWrite(pin, LOW); delay(200); }
       void setup() { pinMode(5, OUTPUT); }
       void loop() { flash(5); }`,
      100,
    );
    expect(sim.level(5)).toBe(1);
    sim.advance(200);
    expect(sim.level(5)).toBe(0);
  });

  it('keeps time moving in a busy loop and uses millis()', () => {
    const sim = run(
      `unsigned long last = 0; int state = LOW;
       void setup() { pinMode(13, OUTPUT); }
       void loop() { if (millis() - last >= 250) { last = millis(); state = !state; digitalWrite(13, state); } }`,
    );
    for (let i = 0; i < 60; i++) sim.advance(16.7); // ~1 s of frames
    expect(sim.status).toBe('running');
    expect(sim.stats.toggles[13]).toBeGreaterThanOrEqual(3);
  });

  it('warns once when writing to a pin that is not an OUTPUT', () => {
    const sim = run(`void setup() {} void loop() { digitalWrite(7, HIGH); delay(10); }`, 100);
    expect(sim.warnings).toEqual([{ code: 'PIN_NOT_OUTPUT', line: 1, args: { pin: 'D7' } }]);
    expect(sim.level(7)).toBeGreaterThan(0);
    expect(sim.level(7)).toBeLessThan(0.2);
  });

  it('fades only on PWM pins', () => {
    const fade = run(ex('fade'), 1000);
    expect(fade.stats.pwmLevels[9].size).toBeGreaterThan(5);
    expect(fade.level(9)).toBeGreaterThan(0);
    const bad = run(`void setup() { pinMode(8, OUTPUT); } void loop() { analogWrite(8, 100); delay(10); }`, 50);
    expect(bad.warnings[0].code).toBe('PIN_NOT_PWM');
    expect(bad.level(8)).toBe(0);
  });

  it('reads analog values and buttons set by the student', () => {
    const sim = new BoardSim();
    sim.setAnalog(14, 800);
    sim.run(ex('sensor'));
    sim.advance(10);
    expect(sim.serial).toEqual(['Light: 800']);
    expect(sim.stats.printsAfterRead).toBe(1);

    const btn = new BoardSim();
    btn.run(ex('button'));
    btn.advance(20);
    expect(btn.level(13)).toBe(0); // pull-up: not pressed reads HIGH
    btn.setPressed(2, true);
    btn.advance(20);
    expect(btn.level(13)).toBe(1);
    expect(btn.stats.pressedReads).toBeGreaterThan(0);
  });

  it('stops with a runtime error on a bad pin or array index', () => {
    const pin = run(`void setup() { pinMode(25, OUTPUT); } void loop() {}`);
    expect(pin.status).toBe('error');
    expect(pin.error).toMatchObject({ code: 'PIN_INVALID', args: { pin: '25' } });
    const arr = run(`int a[3]; void setup() {} void loop() { a[3] = 1; }`);
    expect(arr.error).toMatchObject({ code: 'ARRAY_BOUNDS' });
    const div = run(`int z = 0; void setup() { int x = 5 / z; } void loop() {}`);
    expect(div.error).toMatchObject({ code: 'DIV_ZERO' });
  });

  it('stops deep recursion instead of crashing', () => {
    const sim = run(`int f(int n) { return f(n + 1); } void setup() { f(0); } void loop() {}`);
    expect(sim.status).toBe('error');
    expect(sim.error).toMatchObject({ code: 'TOO_DEEP' });
  });

  it('stop() turns outputs off but keeps inputs', () => {
    const sim = new BoardSim();
    sim.setAnalog(15, 100);
    sim.run(ex('blink'));
    sim.advance(10);
    sim.stop();
    expect(sim.status).toBe('stopped');
    expect(sim.level(13)).toBe(0);
    expect(sim.pins[15].analog).toBe(100);
  });

  it('reports compile errors from run()', () => {
    const sim = new BoardSim();
    expect(sim.run('void loop() {}')).toMatchObject({ code: 'NO_SETUP' });
    expect(sim.status).toBe('error');
  });
});
