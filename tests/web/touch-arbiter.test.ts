import { describe, expect, it } from 'vitest';
import { pinchDelta, TouchArbiter } from '../../src/web/touch-arbiter.js';

describe('touch arbiter: one finger works as before', () => {
  it('a quick tap is held, then replayed whole the moment the finger lifts', () => {
    const t = new TouchArbiter(100);
    expect(t.event('down', 1, 0)).toEqual({ kind: 'hold' });
    expect(t.event('up', 1, 60)).toEqual({ kind: 'flush', id: 1 });
    expect(t.takeGestureStart()).toBeNull();
  });

  it('a drag is held for 100 ms, then passed on (held events replayed once)', () => {
    const t = new TouchArbiter(100);
    t.event('down', 1, 0);
    expect(t.event('move', 1, 50)).toEqual({ kind: 'hold' });
    expect(t.tick(99)).toBeNull();
    expect(t.tick(100)).toBe(1);
    expect(t.tick(101)).toBeNull();
    expect(t.event('move', 1, 120)).toEqual({ kind: 'pass' });
    expect(t.event('up', 1, 400)).toEqual({ kind: 'pass' });
  });

  it('separate taps one after another each pass (Level 2 double taps still add two blocks)', () => {
    const t = new TouchArbiter(100);
    t.event('down', 1, 0);
    expect(t.event('up', 1, 50)).toEqual({ kind: 'flush', id: 1 });
    expect(t.event('down', 2, 300)).toEqual({ kind: 'hold' });
    expect(t.event('up', 2, 350)).toEqual({ kind: 'flush', id: 2 });
  });
});

describe('touch arbiter: two fingers are a camera gesture, never a press', () => {
  it('second finger inside the hold window: nothing reaches the scene', () => {
    const t = new TouchArbiter(100);
    expect(t.event('down', 1, 0)).toEqual({ kind: 'hold' });
    expect(t.event('down', 2, 40)).toEqual({ kind: 'swallow' });
    expect(t.takeGestureStart()).toEqual({ ids: [1, 2], cancel: null, drop: 1 });
    expect(t.tick(500)).toBeNull(); // the held finger is never replayed
    expect(t.event('move', 1, 60)).toEqual({ kind: 'swallow' });
    expect(t.event('move', 2, 60)).toEqual({ kind: 'swallow' });
    expect(t.event('up', 1, 300)).toEqual({ kind: 'swallow' });
    expect(t.takeGestureEnd()).toBe(true);
    expect(t.event('up', 2, 320)).toEqual({ kind: 'swallow' }); // the other finger stays out of the scene
  });

  it('second finger after the first was passed on: the first is cancelled in the scene', () => {
    const t = new TouchArbiter(100);
    t.event('down', 1, 0);
    t.tick(100); // first finger is now dragging a part
    expect(t.event('down', 2, 300)).toEqual({ kind: 'swallow' });
    expect(t.takeGestureStart()).toEqual({ ids: [1, 2], cancel: 1, drop: null });
    expect(t.event('move', 1, 320)).toEqual({ kind: 'swallow' });
  });

  it('a third finger during a gesture is ignored', () => {
    const t = new TouchArbiter(100);
    t.event('down', 1, 0);
    t.event('down', 2, 10);
    expect(t.event('down', 3, 20)).toEqual({ kind: 'swallow' });
    expect(t.gestureIds()).toEqual([1, 2]);
  });

  it('after the gesture, a new single finger works normally again', () => {
    const t = new TouchArbiter(100);
    t.event('down', 1, 0);
    t.event('down', 2, 10);
    t.event('up', 1, 200);
    t.event('up', 2, 210);
    expect(t.event('down', 3, 400)).toEqual({ kind: 'hold' });
    expect(t.event('up', 3, 450)).toEqual({ kind: 'flush', id: 3 });
  });
});

describe('pinchDelta', () => {
  it('scale from finger distance, pan from the midpoint', () => {
    const r = pinchDelta([100, 100], [200, 100], [80, 120], [240, 120]);
    expect(r.scale).toBeCloseTo(1.6);
    expect(r.dx).toBe(10);
    expect(r.dy).toBe(20);
  });
  it('fingers on the same spot: no zoom', () => {
    expect(pinchDelta([1, 1], [1, 1], [5, 5], [9, 9]).scale).toBe(1);
  });
});
