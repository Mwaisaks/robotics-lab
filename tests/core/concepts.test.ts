import { describe, expect, it } from 'vitest';
import { CONCEPT_NAMES, conceptName, conceptOf, MISTAKE_CONCEPTS, type ConceptId } from '../../src/core/concepts.js';
import { MISTAKE, MISTAKE_CODES, type ActivityId } from '../../src/core/events.js';

describe('mistake -> concept map', () => {
  it('every one of the 24 mistake codes has a concept, in every activity that uses it', () => {
    expect(Object.keys(MISTAKE)).toHaveLength(24);
    for (const [activity, codes] of Object.entries(MISTAKE_CODES) as [ActivityId, readonly string[]][]) {
      for (const code of codes) expect(conceptOf(activity, code), `${activity} ${code}`).toBeDefined();
    }
  });

  it('maps no code that the activity cannot emit', () => {
    for (const [activity, map] of Object.entries(MISTAKE_CONCEPTS)) {
      expect(Object.keys(map).sort()).toEqual([...MISTAKE_CODES[activity as ActivityId]].sort());
    }
  });

  it('every concept has an English and a Kiswahili name, and is used', () => {
    const used = new Set(Object.values(MISTAKE_CONCEPTS).flatMap((m) => Object.values(m) as ConceptId[]));
    for (const id of Object.keys(CONCEPT_NAMES) as ConceptId[]) {
      expect(CONCEPT_NAMES[id].en.trim()).not.toBe('');
      expect(CONCEPT_NAMES[id].sw.trim()).not.toBe('');
      expect(used.has(id), id).toBe(true);
    }
  });

  it('matches the brief', () => {
    expect(conceptOf('circuit', 'LED_REVERSED')).toBe('polarity');
    expect(conceptOf('micro', 'LED_REVERSED')).toBe('polarity');
    expect(conceptOf('circuit', 'OPEN_LOOP')).toBe('closed_circuit');
    expect(conceptOf('circuit', 'NO_RESISTOR')).toBe('current_limiting');
    expect(conceptOf('sort', 'OUT_OF_REACH')).toBe('workspace');
    expect(conceptOf('program', 'HIT_WALL')).toBe('sequencing');
    expect(conceptOf('program', 'MISSED_GOAL')).toBe('sequencing');
    expect(conceptOf('program', 'TOO_MANY_BLOCKS')).toBe('loops');
    expect(conceptOf('build', 'WRONG_SLOT')).toBe('subsystems');
    expect(conceptOf('micro', 'LED_WRONG_PIN')).toBe('output_pins');
    expect(conceptOf('micro', 'SENSOR_MISWIRED')).toBe('sensors');
    expect(conceptOf('micro', 'PROGRAM_INCOMPLETE')).toBe('conditions');
  });

  it('unknown activity or code: no concept (never throws)', () => {
    expect(conceptOf('program', 'NOPE')).toBeUndefined();
    expect(conceptOf('toString', 'x')).toBeUndefined();
    expect(conceptOf('sort', 'constructor')).toBeUndefined();
  });

  it('names in both languages', () => {
    expect(conceptName('polarity', 'en')).toBe('Polarity');
    expect(conceptName('polarity', 'sw')).toBe('Ncha chanya na hasi');
  });
});
