import { describe, expect, it } from 'vitest';
import { shouldShowTurnTip } from '../../../src/core/program/turn-tip.js';
import { STRINGS } from '../../../src/shell/i18n.js';

describe('turn tip (F5)', () => {
  it('shows on the first TURN block only', () => {
    expect(shouldShowTurnTip(false, 'left')).toBe(true);
    expect(shouldShowTurnTip(false, 'right')).toBe(true);
    expect(shouldShowTurnTip(true, 'left')).toBe(false);
    expect(shouldShowTurnTip(false, 'fwd')).toBe(false);
    expect(shouldShowTurnTip(false, 'rep')).toBe(false);
  });

  it('has the tip and TURN label in English and Kiswahili, 5 words max', () => {
    expect(STRINGS.en['prog.turnTip']).toBe('TURN changes direction; FORWARD moves.');
    for (const lang of ['en', 'sw'] as const) {
      expect(STRINGS[lang]['prog.turnTip'].split(/\s+/).length).toBeLessThanOrEqual(5);
      expect(STRINGS[lang]['prog.turn']).toMatch(/^[A-Z]+$/);
    }
  });
});
