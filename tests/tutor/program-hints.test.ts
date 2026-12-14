import { describe, expect, it } from 'vitest';
import { createEventBus } from '../../src/core/events.js';
import type { HintRequest } from '../../src/tutor/hints.js';
import { programRunContext, programRunHint } from '../../src/tutor/program-hints.js';
import { startTutor } from '../../src/tutor/robo.js';

describe('Level 2 run hints (F6)', () => {
  it('MISSED_GOAL says how far and which way, in English', () => {
    expect(programRunHint('MISSED_GOAL', 'missed:2,0', 'en')).toBe('2 squares short. The star is straight ahead.');
    expect(programRunHint('MISSED_GOAL', 'missed:1,0', 'en')).toBe('1 square short. The star is straight ahead.');
    expect(programRunHint('MISSED_GOAL', 'missed:-1,0', 'en')).toBe('1 square too far. The star is behind the robot.');
    expect(programRunHint('MISSED_GOAL', 'missed:0,-2', 'en')).toBe("The star is 2 squares to the robot's left. TURN, then FORWARD.");
    expect(programRunHint('MISSED_GOAL', 'missed:1,2', 'en')).toBe("The star is 1 square ahead and 2 squares to the robot's right.");
  });

  it('HIT_WALL / HIT_OBSTACLE say which block hit it', () => {
    expect(programRunHint('HIT_WALL', 'bump:wall,4,fwd', 'en')).toBe('Block 4 (FORWARD) hit the edge. Count the squares first.');
    expect(programRunHint('HIT_OBSTACLE', 'bump:obstacle,2,fwd', 'en')).toBe('Block 2 (FORWARD) hit the box. TURN before you move.');
  });

  it('has Kiswahili for every case', () => {
    expect(programRunHint('MISSED_GOAL', 'missed:2,0', 'sw')).toBe('Bado miraba 2. Nyota iko mbele moja kwa moja.');
    expect(programRunHint('MISSED_GOAL', 'missed:0,-1', 'sw')).toBe('Nyota iko mraba 1 upande wa kushoto wa roboti. GEUKA, kisha FORWARD.');
    expect(programRunHint('MISSED_GOAL', 'missed:-2,1', 'sw')).toBe('Nyota iko miraba 2 nyuma na mraba 1 upande wa kulia wa roboti.');
    expect(programRunHint('HIT_WALL', 'bump:wall,3,back', 'sw')).toBe('Kipande cha 3 (BACK) kimegonga ukingo. Hesabu miraba kwanza.');
  });

  it('falls back to the table hint when there are no facts', () => {
    expect(programRunHint('MISSED_GOAL', undefined, 'en')).toBeUndefined();
    expect(programRunHint('WRONG_TURN', 'HIT_WALL', 'en')).toBeUndefined();
  });

  it('gives the AI a context its filter keeps whole (no apostrophes, <= 120 chars)', () => {
    for (const d of ['missed:2,0', 'missed:-3,-4', 'missed:1,2', 'bump:wall,8,back', 'bump:obstacle,1,fwd']) {
      const c = programRunContext(d)!;
      expect(c).toMatch(/^[A-Za-z0-9 ,.:+()-]+$/);
      expect(c.length).toBeLessThanOrEqual(120);
    }
    expect(programRunContext('missed:1,-2')).toBe('Run ended. Star is 1 square ahead of the robot and 2 squares to the left of the robot.');
  });

  it('Robo shows the run hint at once (offline) and sends the context to the AI', async () => {
    const bus = createEventBus();
    const shown: string[] = [];
    const reqs: HintRequest[] = [];
    startTutor({ lang: 'en', bus, show: (t) => shown.push(t), fetchHint: async (r) => (reqs.push(r), null) });
    bus.emit({ type: 'mistake', activity: 'program', code: 'MISSED_GOAL', detail: 'missed:2,0', t: 1 });
    expect(shown).toEqual(['2 squares short. The star is straight ahead.']);
    expect(reqs[0]!.context).toBe('Run ended. Star is 2 squares ahead of the robot.');
  });
});
