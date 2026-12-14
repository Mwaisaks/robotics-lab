/**
 * Browser-mode touch helpers, pure (no three.js or DOM) so they are unit-tested.
 * Phone test F1: in Levels 3-4 the pins were too small to hit with a finger.
 */

/**
 * Radius of the invisible tap area around each pin: bigger than the pin, up to
 * `maxR`, but under half the distance to the nearest other pin so neighbours'
 * areas don't overlap (a tap always means one pin).
 */
export function tapRadii(positions: ReadonlyArray<readonly [number, number]>, visualR: number, maxR: number): number[] {
  return positions.map(([x, z], i) => {
    let nearest = Infinity;
    positions.forEach(([ox, oz], j) => {
      if (j !== i) nearest = Math.min(nearest, Math.hypot(ox - x, oz - z));
    });
    return Math.max(visualR, Math.min(maxR, nearest * 0.48));
  });
}

/** Two taps close in time and place = a double-tap (toggles zoom). */
export function createDoubleTap({ maxGapMs = 350, maxDistPx = 30 } = {}) {
  let last: { x: number; y: number; t: number } | null = null;
  return (x: number, y: number, t: number): boolean => {
    const hit = last != null && t - last.t <= maxGapMs && Math.hypot(x - last.x, y - last.y) <= maxDistPx;
    last = hit ? null : { x, y, t }; // a third tap starts a new pair
    return hit;
  };
}

/** Camera distance multiplier when zoomed in (closer to the bench). */
export const ZOOM_IN = 0.45;

/** Closest pinch zoom (camera distance multiplier); 1 = the full view, never further out. */
export const ZOOM_MAX_IN = 0.3;

export function clampZoom(k: number): number {
  return Math.min(1, Math.max(ZOOM_MAX_IN, Number.isFinite(k) ? k : 1));
}

/**
 * Two-finger pan: the bench follows the fingers, so the focus moves the other way.
 * Screen x maps to table x; screen y to table depth, stretched by the camera pitch.
 * Clamped so the focus stays on the bench (it can't be lost).
 */
export function panFocus(
  start: readonly [number, number],
  dxPx: number,
  dyPx: number,
  metresPerPx: number,
  pitch: number,
  halfW: number,
  halfD: number,
): [number, number] {
  const x = start[0] - dxPx * metresPerPx;
  const z = start[1] - (dyPx * metresPerPx) / Math.max(0.2, Math.sin(pitch));
  return clampFocus(x, z, halfW, halfD);
}

/** Keep the zoom focus (table-local x, z) on the table, `margin` inside its edges. */
export function clampFocus(x: number, z: number, halfW: number, halfD: number, margin = 0.08): [number, number] {
  const mx = Math.max(0, halfW - margin);
  const mz = Math.max(0, halfD - margin);
  return [Math.min(mx, Math.max(-mx, x)), Math.min(mz, Math.max(-mz, z))];
}

/** Ease `current` toward `target` (frame-rate independent). */
export function approach(current: number, target: number, delta: number, rate = 8): number {
  return current + (target - current) * (1 - Math.exp(-rate * delta));
}
