import { describe, expect, it } from 'vitest';
import { PINS, PinTour, TOUR_KINDS, pinName } from '../../../src/core/code/pins.js';
import { BoardSim } from '../../../src/core/code/sim.js';
import { EXAMPLES, TaskList } from '../../../src/core/code/tasks.js';

const ex = (id: string) => EXAMPLES.find((e) => e.id === id)!.code;

describe('pins', () => {
  it('has the 32 header pins with unique ids and numbers', () => {
    expect(PINS).toHaveLength(32);
    expect(new Set(PINS.map((p) => p.id)).size).toBe(32);
    const nums = PINS.filter((p) => p.num >= 0).map((p) => p.num);
    expect(nums.sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i));
  });

  it('names pins like the board', () => {
    expect(pinName(13)).toBe('D13');
    expect(pinName(14)).toBe('A0');
  });

  it('pin tour needs one pin of every kind', () => {
    const tour = new PinTour();
    for (const kind of TOUR_KINDS) {
      expect(tour.done).toBe(false);
      tour.view(PINS.find((p) => p.kind === kind)!);
    }
    expect(tour.done).toBe(true);
    expect(tour.view(PINS[0])).toBe(false);
  });
});

describe('TaskList', () => {
  function stats(id: string, ms: number, setup?: (s: BoardSim) => void) {
    const sim = new BoardSim();
    sim.run(ex(id));
    setup?.(sim);
    for (let t = 0; t < ms; t += 20) sim.advance(20);
    return sim.stats;
  }

  it('marks tasks from what the sketches did', () => {
    const tasks = new TaskList();
    const tour = new PinTour();
    expect(tasks.update(tour, stats('blink', 2100))).toEqual(['blink']);
    expect(tasks.update(tour, stats('chaser', 100))).toEqual([]); // one LED at a time
    expect(tasks.update(tour, stats('fade', 500))).toEqual(['fade']);
    expect(tasks.update(tour, stats('sensor', 100))).toEqual(['sensor']);
    expect(
      tasks.update(
        tour,
        stats('button', 200, (s) => {
          s.advance(50);
          s.setPressed(2, true);
          s.advance(50);
          s.setPressed(2, false);
        }),
      ),
    ).toEqual(['button']);
    expect(tasks.has('blink')).toBe(true); // stays done
    expect(tasks.allDone).toBe(false);
  });

  it('three LEDs at once', () => {
    const tasks = new TaskList();
    const s = new BoardSim();
    s.run(`void setup() { for (int p = 2; p <= 4; p++) { pinMode(p, OUTPUT); digitalWrite(p, HIGH); } } void loop() {}`);
    s.advance(10);
    expect(tasks.update(new PinTour(), s.stats)).toEqual(['three']);
  });
});

describe('mistakeFor', () => {
  it('maps errors and warnings to mistake codes', async () => {
    const { mistakeFor } = await import('../../../src/core/code/tasks.js');
    expect(mistakeFor('MISSING_SEMICOLON')).toBe('CODE_SYNTAX');
    expect(mistakeFor('UNKNOWN_FUNCTION')).toBe('CODE_UNDECLARED');
    expect(mistakeFor('NO_LOOP')).toBe('CODE_NO_SETUP_LOOP');
    expect(mistakeFor('PIN_NOT_OUTPUT')).toBe('PIN_NOT_OUTPUT');
    expect(mistakeFor('DIV_ZERO')).toBe('CODE_RUNTIME');
    expect(mistakeFor('SERIAL_NOT_BEGUN')).toBeNull();
  });
});
