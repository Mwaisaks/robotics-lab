import { describe, expect, it } from 'vitest';
import { MISTAKE_CODES } from '../../src/core/events.js';
import { builtinHint, builtinHintResponse, findBuiltinHint, GENERIC_HINT } from '../../src/tutor/hints.js';
import en from '../../src/tutor/hints.en.json' with { type: 'json' };
import sw from '../../src/tutor/hints.sw.json' with { type: 'json' };

describe('builtinHint', () => {
  it('returns the English hint for a known code', () => {
    expect(builtinHint('program', 'HIT_WALL', 'en')).toBe(en.program.HIT_WALL);
  });

  it('returns the Kiswahili hint for a known code', () => {
    expect(builtinHint('circuit', 'NO_RESISTOR', 'sw')).toBe(sw.circuit.NO_RESISTOR);
  });

  it('defaults to English when no language is given or the language is unknown', () => {
    expect(builtinHint('sort', 'WRONG_BIN')).toBe(en.sort.WRONG_BIN);
    expect(builtinHint('sort', 'WRONG_BIN', 'fr')).toBe(en.sort.WRONG_BIN);
  });

  it('has a non-empty generic hint in both en and sw', () => {
    expect(GENERIC_HINT.en.trim()).not.toBe('');
    expect(GENERIC_HINT.sw.trim()).not.toBe('');
    expect(GENERIC_HINT.sw).not.toBe(GENERIC_HINT.en);
  });

  it('falls back to the generic hint for an unknown code, in the requested language', () => {
    expect(builtinHint('program', 'NOT_A_CODE', 'en')).toBe(GENERIC_HINT.en);
    expect(builtinHint('program', 'NOT_A_CODE', 'sw')).toBe(GENERIC_HINT.sw);
  });

  it('falls back to the generic hint for an activity without hints yet', () => {
    expect(builtinHint('nope', 'HIT_WALL', 'en')).toBe(GENERIC_HINT.en);
    expect(builtinHint('nope', 'HIT_WALL', 'sw')).toBe(GENERIC_HINT.sw);
  });

  it('does not match codes case-insensitively or through the prototype', () => {
    expect(builtinHint('program', 'hit_wall', 'en')).toBe(GENERIC_HINT.en);
    expect(findBuiltinHint('program', 'toString', 'en')).toBeUndefined();
    expect(findBuiltinHint('constructor', 'name', 'en')).toBeUndefined();
  });

  it('wraps the hint as a builtin HintResponse', () => {
    expect(builtinHintResponse({ activity: 'circuit', code: 'OPEN_LOOP', lang: 'en' })).toEqual({
      text: en.circuit.OPEN_LOOP,
      source: 'builtin',
    });
  });
});

type Table = Record<string, Record<string, string>>;
const EN = en as Table;
const SW = sw as Table;

/** Every (activity, code) pair in a hint table whose text is not a non-empty string. */
function pairs(table: Table): string[] {
  return Object.entries(table).flatMap(([activity, codes]) => Object.keys(codes).map((code) => `${activity}/${code}`));
}
const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
function text(table: Table, pair: string): unknown {
  const [activity, code] = pair.split('/');
  return has(table, activity) && has(table[activity], code) ? table[activity][code] : undefined;
}
const nonEmpty = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';

describe('hint files: en and sw match', () => {
  it('every English hint has a non-empty Kiswahili hint', () => {
    expect(pairs(EN).filter((p) => !nonEmpty(text(SW, p)))).toEqual([]);
  });

  it('every Kiswahili hint has a non-empty English hint', () => {
    expect(pairs(SW).filter((p) => !nonEmpty(text(EN, p)))).toEqual([]);
  });
});

describe('hint files cover every mistake code in events.ts', () => {
  for (const [activity, codes] of Object.entries(MISTAKE_CODES)) {
    for (const code of codes) {
      it(`${activity}/${code} has an en and sw hint`, () => {
        expect(nonEmpty(text(EN, `${activity}/${code}`))).toBe(true);
        expect(nonEmpty(text(SW, `${activity}/${code}`))).toBe(true);
      });
    }
  }
});
