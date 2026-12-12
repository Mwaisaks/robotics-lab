import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLang, initLang, LANG_KEY, onLangChange, setLang, STRINGS, t, toggleLang, type LangStore } from '../../src/shell/i18n.js';

function memory(initial?: string): LangStore & { data: Map<string, string> } {
  const data = new Map<string, string>(initial ? [[LANG_KEY, initial]] : []);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

afterEach(() => initLang('', undefined)); // back to English, no storage

describe('initLang', () => {
  it('defaults to English with no URL option and nothing saved', () => {
    expect(initLang('', memory())).toBe('en');
  });

  it('uses the saved choice', () => {
    expect(initLang('', memory('sw'))).toBe('sw');
  });

  it('lets ?lang= win over the saved choice and remembers it', () => {
    const store = memory('en');
    expect(initLang('?lang=sw', store)).toBe('sw');
    expect(store.data.get(LANG_KEY)).toBe('sw');
    expect(initLang('?debug=1&lang=EN', store)).toBe('en');
  });

  it('ignores unknown languages in the URL and in storage', () => {
    expect(initLang('?lang=fr', memory('sw'))).toBe('sw');
    expect(initLang('?lang=fr', memory('de'))).toBe('en');
  });

  it('still works when storage throws (private mode)', () => {
    const broken: LangStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(initLang('', broken)).toBe('en');
    setLang('sw');
    expect(getLang()).toBe('sw');
  });
});

describe('setLang / toggleLang', () => {
  it('switches the UI strings and saves the choice', () => {
    const store = memory();
    initLang('', store);
    expect(t('join.start')).toBe('START');
    setLang('sw');
    expect(t('join.start')).toBe('ANZA');
    expect(store.data.get(LANG_KEY)).toBe('sw');
    expect(toggleLang()).toBe('en');
    expect(t('join.start')).toBe('START');
  });

  it('notifies listeners once per real change, and stops after unsubscribe', () => {
    initLang('', memory());
    const fn = vi.fn();
    const off = onLangChange(fn);
    setLang('sw');
    setLang('sw');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('sw');
    off();
    setLang('en');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('ignores values that are not a language', () => {
    initLang('', memory());
    setLang('xx' as never);
    expect(getLang()).toBe('en');
  });
});

describe('strings', () => {
  it('every English string has a non-empty Kiswahili string, and no extra keys', () => {
    expect(Object.keys(STRINGS.sw).sort()).toEqual(Object.keys(STRINGS.en).sort());
    for (const v of Object.values(STRINGS.sw)) expect(v.trim()).not.toBe('');
  });
});
