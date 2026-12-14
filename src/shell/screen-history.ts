/**
 * Browser-mode screens in the browser's history, so the phone/browser BACK button
 * steps level -> menu -> start screen instead of leaving the site (phone test F3).
 * Pure: the history object and the screen changes are passed in, so tests need no browser.
 *
 * - The app moves deeper (start -> menu -> level): push one entry per step.
 * - The app moves back by its own buttons (MENU, EXIT): go back in history by the same
 *   number of steps and ignore the popstate events that this causes.
 * - BACK pressed: show the screen of the entry we landed on.
 *   FORWARD pressed: we can't rebuild a level from history, so we step back again.
 * Headset mode never calls show(), so its history stays as it was.
 */
export type Screen = 'start' | 'menu' | 'level';

const DEPTH: Record<Screen, number> = { start: 0, menu: 1, level: 2 };
const KEY = 'roboticsLabScreen';

/** The bit of window.history we use. */
export interface HistoryLike {
  readonly state: unknown;
  pushState(data: unknown, unused: string): void;
  replaceState(data: unknown, unused: string): void;
  go(delta: number): void;
}

export interface ScreenHandlers {
  /** BACK landed on the level menu (from a level). */
  toMenu(): void;
  /** BACK landed on the start screen (from the menu). */
  toStart(): void;
}

export interface ScreenHistory {
  /** The app now shows `screen` (call after every screen change in browser mode). */
  show(screen: Screen): void;
  /** Call from window 'popstate' with event.state. */
  onPop(state: unknown): void;
  current(): Screen;
}

export function screenOf(state: unknown): Screen {
  const value = (state as Record<string, unknown> | null)?.[KEY];
  return value === 'menu' || value === 'level' ? value : 'start';
}

export function createScreenHistory(history: HistoryLike, handlers: ScreenHandlers): ScreenHistory {
  let current: Screen = 'start';
  let ignorePops = 0;
  const entry = (screen: Screen) => ({ ...((history.state as object | null) ?? {}), [KEY]: screen });
  history.replaceState(entry('start'), '');

  const goBack = (steps: number) => {
    if (steps <= 0) return;
    ignorePops++;
    history.go(-steps);
  };

  return {
    current: () => current,
    show(screen) {
      if (screen === current) return;
      const delta = DEPTH[screen] - DEPTH[current];
      if (delta > 0) {
        for (let d = DEPTH[current] + 1; d <= DEPTH[screen]; d++) {
          history.pushState({ [KEY]: d === 1 ? 'menu' : 'level' }, '');
        }
      } else {
        goBack(-delta);
      }
      current = screen;
    },
    onPop(state) {
      if (ignorePops > 0) {
        ignorePops--;
        return;
      }
      const target = screenOf(state);
      if (DEPTH[target] >= DEPTH[current]) {
        // FORWARD (or a stale entry): stay where we are.
        goBack(DEPTH[target] - DEPTH[current]);
        return;
      }
      current = target;
      if (target === 'menu') handlers.toMenu();
      else handlers.toStart();
    },
  };
}

/**
 * True while a tap that just opened the start screen may still deliver its click:
 * on phones the click of the EXIT tap lands on whatever DOM button now sits under
 * the finger (PLAY IN BROWSER), which sent players straight back to the menu (F2).
 */
export function isGhostClick(now: number, shownAt: number, windowMs = 600): boolean {
  return now - shownAt < windowMs;
}
