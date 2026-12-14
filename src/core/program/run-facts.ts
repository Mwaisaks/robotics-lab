/**
 * What a failed Level 2 run tells the player (phone test F6), as plain data:
 * - MISSED_GOAL: where the star is from where the robot stopped, in the robot's own
 *   frame (squares ahead, squares to its right; negative = behind / left);
 * - HIT_WALL / HIT_OBSTACLE: which block in the program row bumped (1-based) and its move.
 * Encoded into the mistake event's `detail` so Robo can word it (en + sw, offline)
 * and pass it on to the AI. Pure.
 */
import type { Challenge } from './challenges.js';
import type { Move, RunResult } from './program.js';

export type RunFacts =
  | { kind: 'missed'; ahead: number; right: number }
  | { kind: 'bump'; what: 'wall' | 'obstacle'; block: number; cmd: Move };

const DC = [0, 1, 0, -1];
const DR = [-1, 0, 1, 0];

export function runFacts(ch: Challenge, result: RunResult): RunFacts | null {
  if (result.outcome === 'MISSED_GOAL') {
    const { col, row, dir } = result.final;
    const dc = ch.goal.col - col;
    const dr = ch.goal.row - row;
    const right = (dir + 1) % 4;
    return { kind: 'missed', ahead: dc * DC[dir] + dr * DR[dir], right: dc * DC[right] + dr * DR[right] };
  }
  if (result.outcome === 'HIT_WALL' || result.outcome === 'HIT_OBSTACLE') {
    const step = result.steps[result.steps.length - 1];
    if (!step?.bump) return null;
    return { kind: 'bump', what: step.bump, block: step.block + 1, cmd: step.cmd };
  }
  return null;
}

/** "missed:2,-1" or "bump:wall,3,fwd". */
export function encodeFacts(f: RunFacts): string {
  return f.kind === 'missed' ? `missed:${f.ahead},${f.right}` : `bump:${f.what},${f.block},${f.cmd}`;
}

export function decodeFacts(detail: string | undefined): RunFacts | null {
  if (!detail) return null;
  let m = /^missed:(-?\d+),(-?\d+)$/.exec(detail);
  if (m) return { kind: 'missed', ahead: Number(m[1]), right: Number(m[2]) };
  m = /^bump:(wall|obstacle),(\d+),(fwd|back|left|right)$/.exec(detail);
  if (m) return { kind: 'bump', what: m[1] as 'wall' | 'obstacle', block: Number(m[2]), cmd: m[3] as Move };
  return null;
}
