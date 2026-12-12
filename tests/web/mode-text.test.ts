import { afterEach, describe, expect, it } from 'vitest';
import { MODE_TEXT, modeText, type ModeTextKey } from '../../src/web/mode-text.js';
import { WEB } from '../../src/web/state.js';

const keys = Object.keys(MODE_TEXT) as ModeTextKey[];
const words = (s: string) => s.trim().split(/\s+/).length;
/** Card lines/labels allowed to be longer than an instruction (they match their headset length). */
const LONG_OK: ModeTextKey[] = ['sortStart', 'ledLabel'];

afterEach(() => {
  WEB.active = false;
});

describe('mode text', () => {
  it('follows WEB.active: headset wording by default, browser wording after PLAY IN BROWSER', () => {
    expect(modeText('pins')).toBe('Point + pinch the pins');
    WEB.active = true;
    expect(modeText('pins')).toBe('Tap two pins to wire');
    expect(modeText('ledLabel')).toBe('LED (tap to flip)');
  });

  for (const key of keys) {
    it(`${key}: browser text has no hand/pinch words and is short`, () => {
      const web = MODE_TEXT[key].web;
      expect(web).not.toMatch(/pinch|hand|point \+|poke/i);
      expect(web).not.toBe(MODE_TEXT[key].xr);
      if (!LONG_OK.includes(key)) expect(words(web)).toBeLessThanOrEqual(5);
    });
  }

  it('headset text keeps the hand wording', () => {
    for (const key of ['tutHands', 'tutGrab', 'pins', 'buildPart', 'ledLabel'] as const) {
      expect(MODE_TEXT[key].xr).toMatch(/hand|pinch/i);
    }
  });
});
