import { describe, expect, it } from 'vitest';
import { CHALLENGES } from '../../../src/core/program/challenges.js';
import { simulate, type Block } from '../../../src/core/program/program.js';
import { decodeFacts, encodeFacts, runFacts } from '../../../src/core/program/run-facts.js';

const F: Block = { cmd: 'fwd' };
const L: Block = { cmd: 'left' };
const R: Block = { cmd: 'right' };
const facts = (i: number, blocks: Block[]) => runFacts(CHALLENGES[i]!, simulate(CHALLENGES[i]!, blocks));

describe('run facts (F6)', () => {
  it('MISSED_GOAL: star straight ahead, N squares short', () => {
    expect(facts(0, [F])).toEqual({ kind: 'missed', ahead: 2, right: 0 });
  });

  it("MISSED_GOAL: uses the robot's own frame after turns", () => {
    // Challenge 2: start (0,4) facing N, star (2,2). F F -> (0,2) facing N: star is 2 to its right.
    expect(facts(1, [F, F])).toEqual({ kind: 'missed', ahead: 0, right: 2 });
    // Same spot but turned RIGHT (facing E): star straight ahead.
    expect(facts(1, [F, F, R])).toEqual({ kind: 'missed', ahead: 2, right: 0 });
    // Turned LEFT (facing W): star behind.
    expect(facts(1, [F, F, L])).toEqual({ kind: 'missed', ahead: -2, right: 0 });
    // Only one FORWARD: 1 ahead and 2 to the right.
    expect(facts(1, [F])).toEqual({ kind: 'missed', ahead: 1, right: 2 });
  });

  it('HIT_WALL / HIT_OBSTACLE: which block in the row bumped (1-based), through REPEAT', () => {
    expect(facts(0, [L, F, F, F])).toEqual({ kind: 'bump', what: 'wall', block: 4, cmd: 'fwd' });
    expect(facts(2, [F, F])).toEqual({ kind: 'bump', what: 'obstacle', block: 2, cmd: 'fwd' });
    // LEFT, REPEAT 4, FORWARD on challenge 1: 2 squares to the W edge, so the FORWARD block (3rd) bumps.
    expect(facts(0, [L, { cmd: 'repeat', n: 4 }, F])).toEqual({ kind: 'bump', what: 'wall', block: 3, cmd: 'fwd' });
  });

  it('nothing to report for a solved run', () => {
    expect(facts(0, [F, F, F])).toBeNull();
  });

  it('round-trips through the event detail string', () => {
    for (const f of [
      { kind: 'missed', ahead: -1, right: 3 },
      { kind: 'bump', what: 'obstacle', block: 7, cmd: 'back' },
    ] as const) {
      expect(decodeFacts(encodeFacts(f))).toEqual(f);
    }
    expect(decodeFacts('HIT_WALL')).toBeNull(); // WRONG_TURN detail stays as it was
    expect(decodeFacts(undefined)).toBeNull();
  });
});
