/**
 * Level 2 hints worded from the run result (phone test F6): how far and which way
 * the star is from where the robot stopped, or which block bumped. Built-in, works
 * offline, English + Kiswahili (Kiswahili needs the native-speaker check, #17).
 * Block names stay as on the buttons: FORWARD/BACK; TURN is GEUKA in Kiswahili.
 * Pure: no DOM or network.
 */
import { decodeFacts, type RunFacts } from '../core/program/run-facts.js';
import type { Lang } from './hints.js';

const MOVE: Record<string, string> = { fwd: 'FORWARD', back: 'BACK', left: 'TURN', right: 'TURN' };

function en(f: RunFacts): string {
  if (f.kind === 'bump') {
    return f.what === 'wall'
      ? `Block ${f.block} (${MOVE[f.cmd]}) hit the edge. Count the squares first.`
      : `Block ${f.block} (${MOVE[f.cmd]}) hit the box. TURN before you move.`;
  }
  const sq = (n: number) => `${Math.abs(n)} square${Math.abs(n) === 1 ? '' : 's'}`;
  const side = f.right > 0 ? 'right' : 'left';
  if (f.right === 0) {
    return f.ahead > 0
      ? `${sq(f.ahead)} short. The star is straight ahead.`
      : `${sq(f.ahead)} too far. The star is behind the robot.`;
  }
  if (f.ahead === 0) return `The star is ${sq(f.right)} to the robot's ${side}. TURN, then FORWARD.`;
  return `The star is ${sq(f.ahead)} ${f.ahead > 0 ? 'ahead' : 'behind'} and ${sq(f.right)} to the robot's ${side}.`;
}

function sw(f: RunFacts): string {
  if (f.kind === 'bump') {
    return f.what === 'wall'
      ? `Kipande cha ${f.block} (${MOVE[f.cmd]}) kimegonga ukingo. Hesabu miraba kwanza.`
      : `Kipande cha ${f.block} (${MOVE[f.cmd]}) kimegonga kizuizi. GEUKA kabla ya kusonga.`;
  }
  const sq = (n: number) => (Math.abs(n) === 1 ? 'mraba 1' : `miraba ${Math.abs(n)}`);
  const side = f.right > 0 ? 'kulia' : 'kushoto';
  if (f.right === 0) {
    return f.ahead > 0
      ? `Bado ${sq(f.ahead)}. Nyota iko mbele moja kwa moja.`
      : `Umepita kwa ${sq(f.ahead)}. Nyota iko nyuma ya roboti.`;
  }
  if (f.ahead === 0) return `Nyota iko ${sq(f.right)} upande wa ${side} wa roboti. GEUKA, kisha FORWARD.`;
  return `Nyota iko ${sq(f.ahead)} ${f.ahead > 0 ? 'mbele' : 'nyuma'} na ${sq(f.right)} upande wa ${side} wa roboti.`;
}

/** The run-specific hint for a Level 2 mistake, or undefined (then the table hint is used). */
export function programRunHint(code: string, detail: string | undefined, lang: Lang): string | undefined {
  if (code !== 'MISSED_GOAL' && code !== 'HIT_WALL' && code !== 'HIT_OBSTACLE') return undefined;
  const facts = decodeFacts(detail);
  if (!facts) return undefined;
  return lang === 'sw' ? sw(facts) : en(facts);
}

/**
 * Plain-English game state for the AI prompt (its context filter allows letters,
 * digits and , . : + ( ) - only, max 120 characters).
 */
export function programRunContext(detail: string | undefined): string | undefined {
  const f = decodeFacts(detail);
  if (!f) return undefined;
  if (f.kind === 'bump') return `Block ${f.block} (${MOVE[f.cmd]}) hit the ${f.what === 'wall' ? 'grid edge' : 'obstacle'}.`;
  const n = (v: number) => `${Math.abs(v)} square${Math.abs(v) === 1 ? '' : 's'}`;
  const parts: string[] = [];
  if (f.ahead !== 0) parts.push(`${n(f.ahead)} ${f.ahead > 0 ? 'ahead of' : 'behind'} the robot`);
  if (f.right !== 0) parts.push(`${n(f.right)} to the ${f.right > 0 ? 'right' : 'left'} of the robot`);
  return `Run ended. Star is ${parts.join(' and ')}.`;
}
