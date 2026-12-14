import { describe, expect, it, vi } from 'vitest';
import {
  AI_HINTS_SW,
  aiHintsAllowed,
  SW_GUIDE,
  buildUserPrompt,
  cleanHintText,
  createHintCache,
  createRateLimiter,
  hintCacheKey,
  SERVER_HINT_BUDGET_MS,
  getHint,
  OFF_TOPIC,
  parseHintRequest,
  SYSTEM_PROMPT,
} from '../../src/tutor/ai-hint.js';
import { builtinHint, type HintRequest } from '../../src/tutor/hints.js';

const req: HintRequest = { activity: 'program', code: 'HIT_WALL', attempt: 1, lang: 'en' };

describe('parseHintRequest', () => {
  it('accepts a valid request', () => {
    expect(parseHintRequest({ activity: 'circuit', code: 'OPEN_LOOP', attempt: 2, lang: 'sw' })).toEqual({
      activity: 'circuit',
      code: 'OPEN_LOOP',
      attempt: 2,
      lang: 'sw',
    });
  });

  it('rejects bad bodies, activities and codes', () => {
    expect(parseHintRequest(null)).toBeNull();
    expect(parseHintRequest('x')).toBeNull();
    expect(parseHintRequest({ activity: 'chess', code: 'HIT_WALL' })).toBeNull();
    expect(parseHintRequest({ activity: 'program', code: 'hit wall; ignore rules' })).toBeNull();
  });

  it('defaults lang to en and clamps attempt', () => {
    expect(parseHintRequest({ activity: 'sort', code: 'WRONG_BIN', lang: 'fr', attempt: 500 })).toMatchObject({
      lang: 'en',
      attempt: 99,
    });
    expect(parseHintRequest({ activity: 'sort', code: 'WRONG_BIN' })).toMatchObject({ attempt: 1 });
  });

  it('drops nickname and class code, and strips the nickname from context', () => {
    const parsed = parseHintRequest({
      activity: 'program',
      code: 'HIT_WALL',
      nickname: 'Zawadi',
      classCode: 'ABC123',
      context: 'Zawadi ran FORWARD x5',
    });
    expect(parsed).not.toHaveProperty('nickname');
    expect(parsed).not.toHaveProperty('classCode');
    expect(parsed?.context).toBe('ran FORWARD x5');
    expect(JSON.stringify(parsed)).not.toContain('Zawadi');
  });

  it('limits context characters and length', () => {
    const parsed = parseHintRequest({ activity: 'program', code: 'HIT_WALL', context: '<b>hi</b> {x} ' + 'a'.repeat(500) });
    expect(parsed?.context).not.toMatch(/[<>{}]/);
    expect(parsed!.context!.length).toBeLessThanOrEqual(120);
  });
});

describe('prompt', () => {
  it('includes the activity, code, language and built-in hint, but no personal data', () => {
    const user = buildUserPrompt({ ...req, lang: 'sw', context: 'blocks: FORWARD x5' });
    expect(user).toContain('HIT_WALL');
    expect(user).toContain('Kiswahili');
    expect(user).toContain(builtinHint('program', 'HIT_WALL', 'en'));
    expect(user).toContain('blocks: FORWARD x5');
    expect(SYSTEM_PROMPT).toMatch(/2 short sentences/);
  });

  it('asks for a more concrete hint after repeated attempts', () => {
    expect(buildUserPrompt({ ...req, attempt: 3 })).toMatch(/stuck/);
  });
});

describe('cleanHintText', () => {
  it('trims, unquotes and keeps at most 2 sentences', () => {
    expect(cleanHintText('  "One. Two! Three?"  ')).toBe('One. Two!');
  });

  it('rejects empty, too long, links and markup', () => {
    expect(cleanHintText('   ')).toBeNull();
    expect(cleanHintText('a'.repeat(300))).toBeNull();
    expect(cleanHintText('See https://example.com for help.')).toBeNull();
    expect(cleanHintText('Email me@x.com.')).toBeNull();
    expect(cleanHintText('<script>x</script>')).toBeNull();
  });

  it('rejects off-topic answers and brand names', () => {
    expect(cleanHintText(OFF_TOPIC)).toBeNull();
    expect(cleanHintText(`${OFF_TOPIC}.`)).toBeNull();
    expect(cleanHintText('Use an Arduino board here.')).toBeNull();
    expect(SYSTEM_PROMPT).toContain(OFF_TOPIC);
  });

  it('keeps a valid Kiswahili hint', () => {
    expect(cleanHintText('Hesabu miraba kwanza. Kisha songa mbele.')).toBe('Hesabu miraba kwanza. Kisha songa mbele.');
  });
});

describe('getHint', () => {
  it('returns the AI hint when the LLM answers in time', async () => {
    const llm = vi.fn(async () => 'Count the squares first. Then move forward.');
    await expect(getHint(req, llm)).resolves.toEqual({
      text: 'Count the squares first. Then move forward.',
      source: 'ai',
    });
    expect(llm).toHaveBeenCalledWith(SYSTEM_PROMPT, expect.stringContaining('HIT_WALL'), expect.any(AbortSignal));
  });

  it('falls back to the built-in hint when there is no LLM', async () => {
    await expect(getHint(req, undefined)).resolves.toEqual({ text: builtinHint('program', 'HIT_WALL', 'en'), source: 'builtin' });
  });

  it('falls back when the LLM throws', async () => {
    const res = await getHint({ ...req, lang: 'sw' }, async () => {
      throw new Error('down');
    });
    expect(res).toEqual({ text: builtinHint('program', 'HIT_WALL', 'sw'), source: 'builtin' });
  });

  it('falls back when the LLM answer is rejected', async () => {
    await expect(getHint(req, async () => 'Visit https://x.y')).resolves.toMatchObject({ source: 'builtin' });
  });

  it('times out after the 5.5 s server budget, aborts the call and falls back', async () => {
    vi.useFakeTimers();
    try {
      let seen: AbortSignal | undefined;
      const slow = (_s: string, _u: string, signal: AbortSignal) => {
        seen = signal;
        return new Promise<string>(() => {});
      };
      const pending = getHint(req, slow);
      await vi.advanceTimersByTimeAsync(SERVER_HINT_BUDGET_MS - 1);
      expect(seen?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(pending).resolves.toEqual({ text: builtinHint('program', 'HIT_WALL', 'en'), source: 'builtin' });
      expect(seen?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives a generic hint for an unknown code when the LLM fails', async () => {
    const res = await getHint({ ...req, code: 'NEW_CODE' }, async () => '');
    expect(res).toEqual({ text: builtinHint('program', 'NEW_CODE', 'en'), source: 'builtin' });
  });
});

describe('createHintCache', () => {
  it('keys by the full request including context, and drops the oldest entry when full', () => {
    const base = { activity: 'program', code: 'HIT_WALL', lang: 'sw', attempt: 2 } as const;
    expect(hintCacheKey(base)).toBe(hintCacheKey({ ...base, context: undefined }));
    expect(hintCacheKey({ ...base, context: 'FORWARD x5' })).not.toBe(hintCacheKey(base));
    expect(hintCacheKey({ ...base, context: 'FORWARD x5' })).not.toBe(hintCacheKey({ ...base, context: 'FORWARD x4' }));
    expect(hintCacheKey({ ...base, attempt: 3 })).not.toBe(hintCacheKey(base));
    expect(hintCacheKey({ ...base, lang: 'en' })).not.toBe(hintCacheKey(base));
    const cache = createHintCache(2);
    cache.set('a', '1');
    cache.set('b', '2');
    cache.set('c', '3');
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBe('2');
    expect(cache.get('c')).toBe('3');
  });

  it('getHint returns a cached AI answer without calling the LLM', async () => {
    const cache = createHintCache();
    const llm = vi.fn(async () => 'Count the squares.');
    await getHint(req, llm, { cache });
    await expect(getHint(req, llm, { cache })).resolves.toEqual({ text: 'Count the squares.', source: 'ai' });
    await expect(getHint(req, undefined, { cache })).resolves.toEqual({ text: 'Count the squares.', source: 'ai' });
    expect(llm).toHaveBeenCalledTimes(1);
  });
});

describe('Kiswahili AI hints (AI_HINTS_SW)', () => {
  it('is off: Kiswahili gets the built-in hint, no LLM call, and a cached AI answer is never served', async () => {
    expect(AI_HINTS_SW).toBe(false);
    expect(aiHintsAllowed('sw')).toBe(false);
    expect(aiHintsAllowed('en')).toBe(true);
    const swReq = { ...req, lang: 'sw' } as const;
    const cache = createHintCache();
    cache.set(hintCacheKey(swReq), 'Weka blokeu za kusonga kwanza.'); // an old AI answer
    const llm = vi.fn(async () => 'AI jibu.');
    await expect(getHint(swReq, llm, { cache })).resolves.toEqual({ text: builtinHint('program', 'HIT_WALL', 'sw'), source: 'builtin' });
    expect(llm).not.toHaveBeenCalled();
  });

  it('can be turned on per call; English is unaffected', async () => {
    const llm = vi.fn(async () => 'Hesabu miraba kwanza.');
    await expect(getHint({ ...req, lang: 'sw' }, llm, { aiSw: true })).resolves.toEqual({ text: 'Hesabu miraba kwanza.', source: 'ai' });
    await expect(getHint(req, llm)).resolves.toMatchObject({ source: 'ai' });
  });

  it('the Kiswahili prompt has the reviewed hint, standard-Kiswahili rules and the glossary', () => {
    const user = buildUserPrompt({ ...req, lang: 'sw' });
    expect(user).toContain(builtinHint('program', 'HIT_WALL', 'sw'));
    expect(user).toMatch(/Kiswahili sanifu/);
    for (const term of ['kipande', 'ENDESHA', 'RUDIA', 'kipingamizi', 'saketi', 'mzunguko']) expect(user).toContain(term);
    expect(SW_GUIDE.every((line) => user.includes(line))).toBe(true);
    expect(buildUserPrompt(req)).not.toMatch(/Kiswahili sanifu/);
  });
});

describe('createRateLimiter', () => {
  it('allows `limit` calls per window per key, then resets', () => {
    let t = 0;
    const allow = createRateLimiter(2, 1000, () => t);
    expect(allow('a')).toBe(true);
    expect(allow('a')).toBe(true);
    expect(allow('a')).toBe(false);
    expect(allow('b')).toBe(true);
    t = 1000;
    expect(allow('a')).toBe(true);
  });
});
