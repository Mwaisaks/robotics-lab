import { describe, expect, it } from 'vitest';
import { createPressGate } from '../../src/core/press-gate.js';

describe('press gate (F4)', () => {
  it('two separate quick taps (0.3-1 s apart) are two presses', () => {
    for (const gap of [300, 500, 1000]) {
      const g = createPressGate();
      expect(g.down('fwd', 1000)).toBe(true);
      g.up('fwd');
      expect(g.down('fwd', 1000 + gap)).toBe(true);
    }
  });

  it('even fast taps 150 ms apart count when each was released', () => {
    const g = createPressGate();
    expect(g.down('fwd', 0)).toBe(true);
    g.upAll(); // finger lifted (canvas pointerup)
    expect(g.down('fwd', 150)).toBe(true);
  });

  it('one press is one block: duplicate pointerdowns of the same press are ignored', () => {
    const g = createPressGate();
    expect(g.down('fwd', 0)).toBe(true);
    expect(g.down('fwd', 16)).toBe(false); // second pointer / next frame
    expect(g.down('fwd', 300)).toBe(false); // still held, no release yet
  });

  it('a pointerdown right after a release is still the same press (jitter)', () => {
    const g = createPressGate();
    expect(g.down('fwd', 0)).toBe(true);
    g.up('fwd');
    expect(g.down('fwd', 60)).toBe(false);
  });

  it('a press whose release got lost stops blocking after 600 ms', () => {
    const g = createPressGate();
    expect(g.down('fwd', 0)).toBe(true);
    expect(g.down('fwd', 599)).toBe(false);
    expect(g.down('fwd', 600)).toBe(true);
  });

  it('ignores the first press after a view opens (the press that opened it)', () => {
    const g = createPressGate();
    g.open(1000);
    expect(g.down('fwd', 1100)).toBe(false);
    expect(g.down('fwd', 1600)).toBe(true);
  });

  it('a caller can ask for a longer duplicate window (headset fingertip pokes)', () => {
    const g = createPressGate();
    expect(g.down('fwd', 0, 300)).toBe(true);
    g.up('fwd');
    expect(g.down('fwd', 200, 300)).toBe(false);
    expect(g.down('fwd', 300, 300)).toBe(true);
  });

  it('buttons are independent', () => {
    const g = createPressGate();
    expect(g.down('fwd', 0)).toBe(true);
    expect(g.down('left', 10)).toBe(true);
  });
});
