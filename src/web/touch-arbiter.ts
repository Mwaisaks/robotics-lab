/**
 * Decides, for browser-mode touches on the 3D canvas, which go to the scene (one
 * finger: drag parts, tap pins, press buttons, exactly as before) and which become a
 * two-finger camera gesture (pan + pinch zoom). Pure: events in, decisions out; the
 * DOM wrapper (touch-camera.ts) holds, replays or swallows the real events.
 *
 * A new first finger is HELD for `holdMs` (or until it lifts, so a tap is never late
 * by more than the tap itself). If a second finger lands meanwhile, both become the
 * gesture and the held events are dropped: nothing reaches the scene, so a pinch can
 * never add a block or a wire. If the second finger comes after the first was passed
 * on, the first is cancelled in the scene (pointercancel) and the gesture starts.
 */
export type TouchPhase = 'down' | 'move' | 'up' | 'cancel';

export type Decision =
  /** Let this event reach the scene now. */
  | { kind: 'pass' }
  /** Keep this event; it may be replayed later. */
  | { kind: 'hold' }
  /** Drop this event (it belongs to a gesture or a cancelled finger). */
  | { kind: 'swallow' }
  /** Replay the held events of `id` now, this event included (finger lifted). */
  | { kind: 'flush'; id: number };

export interface GestureStart {
  ids: [number, number];
  /** Finger already passed to the scene that must be cancelled there, if any. */
  cancel: number | null;
  /** Held events of this finger must be dropped, if any. */
  drop: number | null;
}

export class TouchArbiter {
  private held: { id: number; since: number } | null = null;
  private passed = new Set<number>();
  private swallowed = new Set<number>();
  private gesture: [number, number] | null = null;
  /** Set when a gesture starts; read once with takeGestureStart(). */
  private started: GestureStart | null = null;
  private ended = false;

  constructor(private readonly holdMs = 100) {}

  /** Time passed: the held finger becomes a normal touch. Returns its id if it must be replayed now. */
  tick(now: number): number | null {
    if (this.held && now - this.held.since >= this.holdMs) {
      const id = this.held.id;
      this.held = null;
      this.passed.add(id);
      return id;
    }
    return null;
  }

  event(phase: TouchPhase, id: number, now: number): Decision {
    if (phase === 'down') return this.down(id, now);
    const last = phase === 'up' || phase === 'cancel';
    if (this.held?.id === id) {
      if (!last) return { kind: 'hold' };
      this.held = null; // a tap: replay it whole, right now
      return { kind: 'flush', id };
    }
    if (this.swallowed.has(id)) {
      if (last) this.lift(id);
      return { kind: 'swallow' };
    }
    if (last) this.passed.delete(id);
    return { kind: 'pass' };
  }

  private down(id: number, now: number): Decision {
    if (this.gesture) {
      this.swallowed.add(id); // a third finger: ignored until lifted
      return { kind: 'swallow' };
    }
    if (this.held) {
      const first = this.held.id;
      this.held = null;
      this.startGesture(first, id, null, first);
      return { kind: 'swallow' };
    }
    const [first] = this.passed;
    if (first !== undefined) {
      this.passed.delete(first);
      this.startGesture(first, id, first, null);
      return { kind: 'swallow' };
    }
    this.held = { id, since: now };
    return { kind: 'hold' };
  }

  private startGesture(a: number, b: number, cancel: number | null, drop: number | null): void {
    this.gesture = [a, b];
    this.swallowed.add(a).add(b);
    this.started = { ids: [a, b], cancel, drop };
  }

  private lift(id: number): void {
    this.swallowed.delete(id);
    if (this.gesture && this.gesture.includes(id)) {
      this.gesture = null;
      this.ended = true;
    }
  }

  takeGestureStart(): GestureStart | null {
    const s = this.started;
    this.started = null;
    return s;
  }

  takeGestureEnd(): boolean {
    const e = this.ended;
    this.ended = false;
    return e;
  }

  gestureIds(): readonly [number, number] | null {
    return this.gesture;
  }
}

/** Two-finger gesture since it started: zoom scale (>1 = fingers apart) and midpoint shift in px. */
export function pinchDelta(
  a0: readonly [number, number],
  b0: readonly [number, number],
  a: readonly [number, number],
  b: readonly [number, number],
): { scale: number; dx: number; dy: number } {
  const d0 = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]);
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return {
    scale: d0 > 1 && d > 1 ? d / d0 : 1,
    dx: (a[0] + b[0]) / 2 - (a0[0] + b0[0]) / 2,
    dy: (a[1] + b[1]) / 2 - (a0[1] + b0[1]) / 2,
  };
}
