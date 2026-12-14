import { pinchDelta, TouchArbiter, type TouchPhase } from './touch-arbiter.js';

/**
 * Browser mode, phones: two-finger drag pans and pinch zooms the camera; one finger
 * still drags parts, taps pins and presses buttons exactly as before (phone retest).
 * Listens to touch pointer events on the window in the capture phase, so it decides
 * before the scene (IWSDK canvas pointer forwarding, BrowserModeSystem drags) sees
 * anything: TouchArbiter says pass, hold (replay later), or swallow.
 * Mouse and pen are never touched; nothing runs in the headset (`active()` is false).
 */
export interface TouchCameraHooks {
  /** Browser mode on a level with a bench. */
  active(): boolean;
  /** Two fingers down: midpoint in CSS px (client coordinates). */
  gestureStart(midX: number, midY: number): void;
  /** Since the start: zoom scale (>1 = fingers apart) and midpoint shift in CSS px. */
  gesture(scale: number, dx: number, dy: number): void;
  gestureEnd(): void;
}

const PHASES: Record<string, TouchPhase> = {
  pointerdown: 'down',
  pointermove: 'move',
  pointerup: 'up',
  pointercancel: 'cancel',
};
const HOLD_MS = 100;

type Init = PointerEventInit & { type: string };

function snapshot(e: PointerEvent, type = e.type): Init {
  return {
    type,
    pointerId: e.pointerId,
    pointerType: e.pointerType,
    isPrimary: e.isPrimary,
    clientX: e.clientX,
    clientY: e.clientY,
    screenX: e.screenX,
    screenY: e.screenY,
    button: e.button,
    buttons: e.buttons,
    width: e.width,
    height: e.height,
    pressure: e.pressure,
    bubbles: true,
    cancelable: true,
    composed: true,
  };
}

export function attachTouchCamera(canvas: HTMLCanvasElement, hooks: TouchCameraHooks): () => void {
  const arbiter = new TouchArbiter(HOLD_MS);
  const queues = new Map<number, Init[]>();
  const last = new Map<number, PointerEvent>();
  const points = new Map<number, [number, number]>();
  let start: { a: [number, number]; b: [number, number] } | null = null;
  let replaying = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const replay = (id: number) => {
    const queue = queues.get(id);
    queues.delete(id);
    if (!queue) return;
    replaying = true;
    try {
      for (const init of queue) canvas.dispatchEvent(new PointerEvent(init.type, init));
    } finally {
      replaying = false;
    }
  };

  const onTimer = () => {
    timer = undefined;
    const id = arbiter.tick(performance.now());
    if (id !== null) replay(id);
  };

  const handle = (e: PointerEvent) => {
    if (replaying || e.pointerType !== 'touch') return;
    const phase = PHASES[e.type];
    const known = points.has(e.pointerId);
    // Only touches that start on the 3D canvas while active; then follow them to the end.
    if (!known && (phase !== 'down' || e.target !== canvas || !hooks.active())) return;

    points.set(e.pointerId, [e.clientX, e.clientY]);
    last.set(e.pointerId, e);
    const decision = arbiter.event(phase, e.pointerId, e.timeStamp);
    if (decision.kind !== 'pass') e.stopImmediatePropagation();
    if (decision.kind === 'hold') {
      const queue = queues.get(e.pointerId) ?? [];
      queue.push(snapshot(e));
      queues.set(e.pointerId, queue);
      if (phase === 'down') {
        clearTimeout(timer);
        timer = setTimeout(onTimer, HOLD_MS);
      }
    } else if (decision.kind === 'flush') {
      clearTimeout(timer);
      queues.get(decision.id)?.push(snapshot(e));
      replay(decision.id);
    }

    const started = arbiter.takeGestureStart();
    if (started) {
      clearTimeout(timer);
      if (started.drop !== null) queues.delete(started.drop);
      if (started.cancel !== null) {
        // The first finger was already dragging / pressing in the scene: cancel it there.
        const prev = last.get(started.cancel);
        if (prev) {
          replaying = true;
          try {
            canvas.dispatchEvent(new PointerEvent('pointercancel', snapshot(prev, 'pointercancel')));
          } finally {
            replaying = false;
          }
        }
      }
      const a = points.get(started.ids[0]);
      const b = points.get(started.ids[1]);
      if (a && b) {
        start = { a: [...a], b: [...b] };
        hooks.gestureStart((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      }
    }
    const ids = arbiter.gestureIds();
    if (start && ids && phase === 'move' && ids.includes(e.pointerId)) {
      const a = points.get(ids[0]);
      const b = points.get(ids[1]);
      if (a && b) {
        const d = pinchDelta(start.a, start.b, a, b);
        hooks.gesture(d.scale, d.dx, d.dy);
      }
    }
    if (arbiter.takeGestureEnd()) {
      start = null;
      hooks.gestureEnd();
    }
    if (phase === 'up' || phase === 'cancel') {
      points.delete(e.pointerId);
      last.delete(e.pointerId);
    }
  };

  const types = Object.keys(PHASES);
  for (const type of types) window.addEventListener(type, handle as EventListener, { capture: true });
  return () => {
    clearTimeout(timer);
    for (const type of types) window.removeEventListener(type, handle as EventListener, { capture: true });
  };
}
