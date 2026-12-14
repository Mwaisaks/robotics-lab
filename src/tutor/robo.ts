/**
 * Robo, the tutor hook. Listens to the learning-event bus and, on every mistake:
 * 1. shows the built-in hint at once (offline-safe) and emits hint_shown 'builtin';
 * 2. asks /api/hint in the background (not in Kiswahili while AI_HINTS_SW is off); if an AI answer arrives within 6 s and no
 *    newer mistake has happened, replaces the text and emits hint_shown 'ai'.
 * Attempts are counted per activity+code (reset when that activity starts again).
 *
 * Usage (browser mode, default DOM hint box):  startTutor({ lang: 'en' })
 * Headset mode: pass `show` to draw the hint on an in-world panel instead.
 */
import { events as appEvents, type ActivityId, type EventBus } from '../core/events.js';
import { conceptName, conceptOf } from '../core/concepts.js';
import { fetchAiHint } from './ai-client.js';
import { AI_HINTS_SW, aiHintsAllowed, CLIENT_HINT_TIMEOUT_MS } from './ai-hint.js';
import { builtinHint, type HintRequest, type Lang } from './hints.js';
import { showHintBox } from './hint-box.js';
import { programRunContext, programRunHint } from './program-hints.js';

export type HintSource = 'builtin' | 'ai';
/** The mistake a hint is about (so the card can name its concept, src/core/concepts.ts). */
export interface HintAbout {
  activity: ActivityId;
  code: string;
}
/** Draws the hint. Called with the built-in text first, then possibly again with the AI text. */
export type ShowHint = (text: string, source: HintSource, about?: HintAbout) => void;

export interface TutorOptions {
  /** Current language, or a getter so a language toggle takes effect on the next hint. */
  lang: Lang | (() => Lang);
  /** Where to draw the hint. Default: the DOM hint box (browser mode only). */
  show?: ShowHint;
  bus?: EventBus;
  /** AI hint source; default calls /api/hint. Return null for "no AI answer". */
  fetchHint?: (req: HintRequest) => Promise<string | null>;
  now?: () => number;
  /** AI answers arriving later than this are ignored (the built-in hint stays). */
  aiTimeoutMs?: number;
  /** Override AI_HINTS_SW (tests). */
  aiSw?: boolean;
  /** "activity|code" pairs whose hint shows at most once per round (until the activity starts again). */
  oncePerRound?: ReadonlySet<string>;
}

/**
 * Hints shown at most once per round. Level 1's arm reach warning comes on every
 * stretched grab; after the first time the red forearm says enough (phone test F8).
 */
export const ONCE_PER_ROUND: ReadonlySet<string> = new Set(['sort|OUT_OF_REACH']);

export interface Tutor {
  /** How many times this mistake happened since the activity (re)started. */
  attempts(activity: ActivityId, code: string): number;
  /** Unsubscribe; pending AI answers are ignored. */
  stop(): void;
}

export function startTutor({
  lang,
  show,
  bus = appEvents,
  fetchHint = (req) => fetchAiHint(req),
  now = Date.now,
  aiTimeoutMs = CLIENT_HINT_TIMEOUT_MS,
  aiSw = AI_HINTS_SW,
  oncePerRound = ONCE_PER_ROUND,
}: TutorOptions): Tutor {
  const getLang = typeof lang === 'function' ? lang : () => lang;
  const draw: ShowHint =
    show ??
    ((text, source, about) => {
      const concept = about ? conceptOf(about.activity, about.code) : undefined;
      showHintBox(text, source, getLang(), concept ? conceptName(concept, getLang()) : undefined);
    });
  const counts = new Map<string, number>();
  let latest = 0; // id of the newest mistake; older AI answers are dropped
  let stopped = false;

  const display = (activity: ActivityId, code: string, text: string, source: HintSource) => {
    try {
      draw(text, source, { activity, code });
    } catch (err) {
      console.error('[robo] show failed', err);
      return;
    }
    bus.emit({ type: 'hint_shown', activity, code, source, t: now() });
  };

  const off = bus.on((e) => {
    if (e.type === 'activity_started') {
      for (const key of [...counts.keys()]) if (key.startsWith(`${e.activity}|`)) counts.delete(key);
      return;
    }
    if (e.type !== 'mistake') return;

    const key = `${e.activity}|${e.code}`;
    const attempt = (counts.get(key) ?? 0) + 1;
    counts.set(key, attempt);
    if (attempt > 1 && oncePerRound.has(key)) return; // already explained this round
    const id = ++latest;
    const l = getLang();

    // Level 2: say where the star is / which block bumped, from the run itself (F6).
    const runHint = e.activity === 'program' ? programRunHint(e.code, e.detail, l) : undefined;
    display(e.activity, e.code, runHint ?? builtinHint(e.activity, e.code, l), 'builtin');
    if (!aiHintsAllowed(l, aiSw)) return; // Kiswahili: reviewed built-in hints only

    const started = now();
    const context = (e.activity === 'program' ? programRunContext(e.detail) : undefined) ?? e.detail;
    const req: HintRequest = { activity: e.activity, code: e.code, attempt, lang: l, ...(context ? { context } : {}) };
    fetchHint(req)
      .then((text) => {
        if (!text || stopped || id !== latest || now() - started > aiTimeoutMs) return;
        display(e.activity, e.code, text, 'ai');
      })
      .catch(() => {}); // built-in hint already shown
  });

  return {
    attempts: (activity, code) => counts.get(`${activity}|${code}`) ?? 0,
    stop() {
      stopped = true;
      off();
    },
  };
}
