import { WEB } from './state.js';

/**
 * Instructions that depend on how the player plays: headset (hands: point, pinch)
 * or browser (mouse / touch: click, tap, drag). One table so both stay in step;
 * tests/web/mode-text.test.ts checks that browser text never mentions hands or
 * pinching and stays within 5 words (AGENTS.md rule 9, except the Level 1 card
 * line and the LED label, which keep their headset length).
 */
export const MODE_TEXT = {
  sortStart: { xr: 'Pinch a part. Drop it on its color.', web: 'Drag a part onto its color.' },
  tutHands: { xr: 'Hold up your hands', web: 'Use a mouse or finger' },
  tutGrab: { xr: 'Touch a part, then pinch', web: 'Press a part, then drag' },
  tutPress: { xr: 'Point, then pinch to press', web: 'Click or tap to press' },
  sortFeedback: { xr: 'Pinch the glowing part!', web: 'Drag the glowing part!' },
  pins: { xr: 'Point + pinch the pins', web: 'Tap two pins to wire' },
  anotherPin: { xr: 'Point + pinch another pin', web: 'Tap another pin' },
  buildPart: { xr: 'Pinch a part', web: 'Drag a part' },
  ledLabel: { xr: 'LED (pinch to flip)', web: 'LED (tap to flip)' },
  microNear: { xr: 'Move your hand near it', web: 'Tap 5 or 10 cm' },
  microFar: { xr: 'Now move it away', web: 'Now tap 25 or 40' },
} as const satisfies Record<string, { xr: string; web: string }>;

export type ModeTextKey = keyof typeof MODE_TEXT;

/** The text for the current mode (browser after PLAY IN BROWSER, else headset). */
export function modeText(key: ModeTextKey, web: boolean = WEB.active): string {
  return MODE_TEXT[key][web ? 'web' : 'xr'];
}
