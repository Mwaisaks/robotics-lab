import { describe, expect, it } from 'vitest';
import { approach, clampFocus, createDoubleTap, tapRadii } from '../../src/web/tap-math.js';

describe('tap areas (F1)', () => {
  it('grows pins up to the max when they are far apart', () => {
    expect(tapRadii([[0, 0], [0.2, 0]], 0.012, 0.035)).toEqual([0.035, 0.035]);
  });

  it('stays under half the gap so neighbours never overlap', () => {
    const r = tapRadii([[0, 0], [0.04, 0], [0.2, 0]], 0.012, 0.035);
    expect(r[0]! + r[1]!).toBeLessThan(0.04);
    expect(r[0]).toBeCloseTo(0.0192);
    expect(r[2]).toBe(0.035);
  });

  it('is never smaller than the pin itself', () => {
    expect(tapRadii([[0, 0], [0.01, 0]], 0.012, 0.035)).toEqual([0.012, 0.012]);
  });
});

describe('double-tap (F1 zoom)', () => {
  it('two taps within 350 ms and 30 px', () => {
    const dt = createDoubleTap();
    expect(dt(100, 100, 0)).toBe(false);
    expect(dt(110, 105, 300)).toBe(true);
  });

  it('not when too slow or too far apart', () => {
    const dt = createDoubleTap();
    dt(100, 100, 0);
    expect(dt(100, 100, 400)).toBe(false);
    expect(dt(200, 100, 500)).toBe(false);
  });

  it('a third quick tap starts a new pair (no zoom in and straight back out)', () => {
    const dt = createDoubleTap();
    dt(0, 0, 0);
    expect(dt(0, 0, 100)).toBe(true);
    expect(dt(0, 0, 200)).toBe(false);
    expect(dt(0, 0, 300)).toBe(true);
  });
});

describe('zoom focus', () => {
  it('keeps the focus on the table', () => {
    const [x, z] = clampFocus(1, -1, 0.45, 0.25);
    expect(x).toBeCloseTo(0.37);
    expect(z).toBeCloseTo(-0.17);
    expect(clampFocus(0.1, 0.05, 0.45, 0.25)).toEqual([0.1, 0.05]);
  });

  it('eases toward the target without overshooting', () => {
    const v = approach(0, 1, 1 / 60);
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThan(1);
    expect(approach(0, 1, 10)).toBeCloseTo(1);
  });
});
