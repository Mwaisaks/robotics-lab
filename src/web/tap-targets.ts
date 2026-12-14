import { Mesh, MeshBasicMaterial, RingGeometry, SphereGeometry } from '@iwsdk/core';

/**
 * Browser-mode touch aids for the small pins of Levels 3-4 (phone test F1).
 * - Tap proxy: an invisible, larger sphere inside a pin. It draws nothing (no colour or
 *   depth writes) but is "visible" to the canvas pointer, so a finger near the pin hits
 *   it and the press goes to the pin's RayInteractable entity. In the headset the
 *   proxies are hidden and shrunk, so hands and rays hit exactly what they did before.
 * - Select ring: a pulsing ring on the bench under the selected pin (browser only).
 */
const unitSphere = new SphereGeometry(1, 12, 8);
const proxyMaterial = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
const OFF_SCALE = 1e-4;

/** Add an invisible tap area of `radius` (metres, in the parent's world scale) inside `pin`. Keep the returned list. */
export function addTapProxy(pin: Mesh, radius: number, list: Mesh[]): void {
  const proxy = new Mesh(unitSphere, proxyMaterial);
  proxy.name = `${pin.name} tap area`;
  proxy.userData.tapRadius = radius / (pin.scale.x || 1);
  proxy.visible = false;
  proxy.scale.setScalar(OFF_SCALE);
  proxy.renderOrder = -1;
  pin.add(proxy);
  list.push(proxy);
}

/** Browser mode on: proxies catch taps. Off (headset): they don't exist for any pointer. */
export function showTapProxies(list: readonly Mesh[], on: boolean): void {
  for (const proxy of list) {
    proxy.visible = on;
    proxy.scale.setScalar(on ? (proxy.userData.tapRadius as number) : OFF_SCALE);
  }
}

/** Flat ring lying on the bench, to sit under the selected pin. Hidden until placed. */
export function createSelectRing(inner: number, outer: number): Mesh {
  const ring = new Mesh(
    new RingGeometry(inner, outer, 32).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  ring.name = 'Selected pin ring';
  ring.visible = false;
  return ring;
}

/** Show the ring under `pin` (or hide it), pulsing gently with `time` (seconds). */
export function updateSelectRing(ring: Mesh | undefined, pin: Mesh | undefined, on: boolean, time: number): void {
  if (!ring) return;
  ring.visible = on && pin != null;
  if (!ring.visible || !pin) return;
  ring.position.set(pin.position.x, 0.004, pin.position.z);
  ring.scale.setScalar(1 + 0.15 * Math.sin(time * 6));
}
