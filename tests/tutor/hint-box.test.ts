import { describe, expect, it } from 'vitest';
import { conceptName, conceptOf } from '../../src/core/concepts.js';
import { conceptLine } from '../../src/tutor/hint-box.js';

describe('concept label on the hint card', () => {
  it('reads "Concept: polarity" in English and "Dhana: ..." in Kiswahili', () => {
    const id = conceptOf('circuit', 'LED_REVERSED')!;
    expect(conceptLine(conceptName(id, 'en'), 'en')).toBe('Concept: polarity');
    expect(conceptLine(conceptName(id, 'sw'), 'sw')).toBe('Dhana: ncha chanya na hasi');
  });

  it('keeps acronyms readable after the first letter', () => {
    expect(conceptLine(conceptName('conditions', 'en'), 'en')).toBe('Concept: conditions (IF / ELSE)');
  });
});
