/**
 * Which button presses count. Pure: times are passed in (ms).
 * One physical press can arrive as more than one pointerdown (a poke and a ray on the
 * same button, or a jittery fingertip), and the press that opened a view must not
 * also press the button that appears under it. But two separate quick taps are two
 * presses (phone test F4: the old fixed 350 ms window dropped real second taps).
 *
 * A pointerdown counts when:
 * - the view has been open for `readyMs` (the opening press is over), and
 * - it is at least `minGapMs` after the last counted press on that button (same-press
 *   duplicates arrive within a few frames), and
 * - the last counted press on that button has been released, or `staleMs` has passed
 *   (its pointerup can get lost when the finger slides off the button).
 */
export interface PressGateOptions {
  minGapMs?: number;
  staleMs?: number;
}

export interface PressGate {
  /** A view opened at `now`: ignore presses for `readyMs`. */
  open(now: number, readyMs?: number): void;
  /** pointerdown on button `id`. True if it counts as a new press. `minGapMs` overrides the default for this press. */
  down(id: string, now: number, minGapMs?: number): boolean;
  /** pointerup / pointercancel on button `id`. */
  up(id: string): void;
  /** Any pointer released anywhere (a finger lifted off the screen). */
  upAll(): void;
}

export function createPressGate({ minGapMs = 120, staleMs = 600 }: PressGateOptions = {}): PressGate {
  let readyAt = -Infinity;
  const last = new Map<string, { at: number; held: boolean }>();
  return {
    open(now, readyMs = 600) {
      readyAt = now + readyMs;
      last.clear();
    },
    down(id, now, minGap = minGapMs) {
      if (now < readyAt) return false;
      const prev = last.get(id);
      if (prev) {
        const gap = now - prev.at;
        if (gap < minGap) return false;
        if (prev.held && gap < staleMs) return false;
      }
      last.set(id, { at: now, held: true });
      return true;
    },
    up(id) {
      const prev = last.get(id);
      if (prev) prev.held = false;
    },
    upAll() {
      for (const prev of last.values()) prev.held = false;
    },
  };
}
