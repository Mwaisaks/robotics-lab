import {
  AssetManager,
  BoxGeometry,
  CanvasTexture,
  Color,
  createSystem,
  DoubleSide,
  Entity,
  Group,
  Hovered,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Pressed,
  RayInteractable,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  UIKitMLAsset,
  Vector3,
  VisibilityState,
} from '@iwsdk/core';
import { BOARD_ASSET, MODEL_BOTTOM, MODEL_CENTER } from './board.js';
import { CircuitTap, GameState } from './lab-components.js';
import { ARM_SIGNAL, LAYOUT, toWorld } from './lab.js';
import { learning, modeOf } from './learning.js';
import { NAV, PHASE_CODE } from './nav.js';
import { markLevelDone } from './progress.js';
import { playSfx } from './sfx.js';
import { t, type StringKey } from './shell/i18n.js';
import { mistakeStars } from './core/stars.js';
import { LED_PIN, PINS, PinTour, pinLabel, type Header, type PinDef, type PinKind } from './core/code/pins.js';
import { BoardSim, type SimMessage } from './core/code/sim.js';
import type { CodeError } from './core/code/lang.js';
import { CODE_TASKS, EXAMPLES, STARTER, TaskList, mistakeFor, type CodeTask } from './core/code/tasks.js';
import { CodeIde, type IdePin, type IdeState } from './web/code-ide.js';
import { WEB } from './web/state.js';

/**
 * Level 6, "Code the board" (spec: docs/activities/code.md).
 * A larger board where every header pin can be tapped (name, job, live state),
 * plus a code editor: in the browser a side panel where students type code; in the
 * headset (hands only, no typing) the game panel shows examples to pick and run.
 * The sketch runs in a simplified simulator (src/core/code); LEDs on OUTPUT pins
 * and the built-in "L" LED light up, buttons and analog values come from pin taps.
 */

/** CircuitTap ids for the pins (Levels 3-4 use 0..20, Level 5 uses 100..105). */
const TAP_BASE = 40; // CircuitTap.id is Int8: pins use 40..71 (Levels 3-4 use 0..20, Level 5 100..105)
/** Board width on the table, metres (Level 5 uses 0.30). */
const BOARD_WIDTH = 0.46;
const S = BOARD_WIDTH / 1.163;
/** Table-local centre of the board: left of centre so the headset panel fits on the right. */
const BOARD_X = -0.1;
const BOARD_Z = 0.02;
const HEADER_TOP = 0.289;
const BOARD_TOP = 0.228;

/** Header boxes measured from the model (centre x, centre y, width, pin count), model units. */
const HEADERS: Record<Header, [number, number, number, number]> = {
  top10: [-0.037, 0.401, 0.389, 10],
  top8: [0.338, 0.406, 0.317, 8],
  power: [0.066, -0.331, 0.319, 8],
  analog: [0.376, -0.332, 0.245, 6],
};
const PITCH = 0.0397;

/** Board-surface LEDs: L (D13), TX, ON. Approximate spots on the model, model units. */
const ONBOARD_LEDS: [number, number, number][] = [
  [-0.036, 0.315, 0xffb020],
  [-0.036, 0.208, 0xffd84a],
  [0.385, 0.269, 0x3ddc84],
];

const KIND_COLOR: Record<PinKind, number> = {
  digital: 0x6cc8ff,
  pwm: 0xc792ea,
  analog: 0x3ddc84,
  power: 0xff6b6b,
  gnd: 0xb8bac0,
  other: 0xf5c542,
};

/** Analog value steps when an analog pin is tapped again (headset has no slider). */
const ANALOG_STEPS = [0, 256, 512, 768, 1023];

function cssHex(c: number): string {
  return `#${c.toString(16).padStart(6, '0')}`;
}

function fill(text: string, args: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (_, k: string) => args[k] ?? '');
}

/** Model (x, y, z) -> board-root metres (+Y up, +Z toward the player). */
function modelToBoard(x: number, y: number, z: number, out: Vector3): Vector3 {
  return out.set((x - MODEL_CENTER[0]) * S, (z - MODEL_BOTTOM) * S, -(y - MODEL_CENTER[1]) * S);
}

function pinModelXY(p: PinDef): [number, number] {
  const [cx, cy, w, n] = HEADERS[p.header];
  return [cx - w / 2 + ((p.slot + 0.5) * w) / n, cy];
}

type UIElement = NonNullable<ReturnType<UIKitMLAsset['getElementById']>>;

export class CodeSystem extends createSystem({
  game: { required: [GameState] },
  taps: { required: [CircuitTap, Pressed] },
  hovered: { required: [CircuitTap, Hovered] },
}) {
  private ui: Record<string, UIElement | undefined> = {};
  private uiReady = false;
  private lastPress: Record<string, number> = {};
  private tapAt: number[] = [];
  private readyAt = 0;
  private entities: Entity[] = [];
  private buildId = 0;
  private active = false;

  private sim = new BoardSim();
  private tour = new PinTour();
  private tasks = new TaskList();
  private code = STARTER;
  private exampleIndex = 0;
  private failedRuns = 0;
  private completed = false;
  private message = '';
  private messageKind: IdeState['messageKind'] = 'info';
  private messageLine = 0;
  private lastStatus = this.sim.status;
  private analogStep: number[] = [];
  private hoverIndex = -1;

  private ide: CodeIde | null = null;
  private webUi = false;
  private ideAt = 0;
  private panelAt = 0;
  private panelKey = '';

  // 3D
  private caps?: InstancedMesh;
  private leds?: InstancedMesh;
  private onboard?: InstancedMesh;
  private tag?: Mesh;
  private tagCanvas?: HTMLCanvasElement;
  private tagTexture?: CanvasTexture;
  private tagText = '';
  private textures: Texture[] = [];
  private pinPos: Vector3[] = PINS.map(() => new Vector3());
  private dummy = new Object3D();
  private color = new Color();
  private dark = new Color();
  private lit = new Color();
  private tx = 0;
  private serialCount = 0;
  private time = 0;

  init(): void {
    NAV.startCode = () => this.start();
    NAV.stopCode = () => this.stop();
    this.queries.taps.subscribe('qualify', (e) => this.onTap(e.getValue(CircuitTap, 'id') ?? -1));
    this.queries.hovered.subscribe('qualify', (e) => {
      const i = (e.getValue(CircuitTap, 'id') ?? -1) - TAP_BASE;
      if (i >= 0 && i < PINS.length) this.hoverIndex = i;
    });
    this.queries.hovered.subscribe('disqualify', (e) => {
      if ((e.getValue(CircuitTap, 'id') ?? -1) - TAP_BASE === this.hoverIndex) this.hoverIndex = -1;
    });
  }

  private phase(): number {
    for (const e of this.queries.game.entities) return e.getValue(GameState, 'phase') ?? 0;
    return 0;
  }

  // ------------------------------------------------------------ headset panel

  /** pointerdown only, debounced, ignored for 0.6 s after the view opens (as in Levels 2-5). */
  private bind(id: string, fn: () => void): void {
    const handler = () => {
      if (this.phase() !== PHASE_CODE || this.webUi) return;
      const now = performance.now();
      if (now < this.readyAt) return;
      if (now - (this.lastPress[id] ?? 0) < 350) return;
      this.lastPress[id] = now;
      fn();
    };
    this.ui[id]?.addEventListener('pointerdown', handler);
    this.cleanupFuncs.push(() => this.ui[id]?.removeEventListener('pointerdown', handler));
  }

  private wireUI(): void {
    if (this.uiReady) return;
    const panel = this.world.getSceneObject<UIKitMLAsset>('game-panel');
    if (panel == null) return;
    for (const id of [
      'code-step', 'code-sim', 'code-play', 'code-pin', 'code-pin-info', 'code-prev', 'code-next', 'code-ex-name',
      'code-listing', 'code-run', 'code-run-l', 'code-stop', 'code-stop-l', 'code-status', 'code-serial', 'code-tasks',
      'code-done', 'code-done-title', 'code-done-body', 'code-keep', 'code-keep-l', 'menu-button-code',
      'menu-button-code-done', 'code-menu-l', 'code-done-menu-l',
    ]) {
      this.ui[id] = panel.getElementById(id) ?? undefined;
    }
    this.bind('code-run', () => this.run(this.code));
    this.bind('code-stop', () => this.stopSketch());
    this.bind('code-prev', () => this.pickExample(-1));
    this.bind('code-next', () => this.pickExample(1));
    this.bind('code-keep', () => {
      this.show('code-done', false);
      this.show('code-play', true);
    });
    this.bind('menu-button-code', () => NAV.toMenu());
    this.bind('menu-button-code-done', () => NAV.toMenu());
    this.uiReady = true;
  }

  private text(id: string, text: string): void {
    this.ui[id]?.setProperties({ text });
  }

  private show(id: string, on: boolean): void {
    this.ui[id]?.setProperties({ display: on ? 'flex' : 'none' });
  }

  private pickExample(step: number): void {
    const n = EXAMPLES.length;
    this.exampleIndex = (this.exampleIndex + step + n) % n;
    this.code = EXAMPLES[this.exampleIndex].code;
    this.ide?.setCode(this.code, true);
    learning.action('code', `example_${EXAMPLES[this.exampleIndex].id}`);
    playSfx('grab');
    this.panelKey = '';
  }

  // ------------------------------------------------------------ lifecycle

  start(): void {
    this.wireUI();
    this.stop();
    this.active = true;
    this.readyAt = performance.now() + 600;
    this.sim = new BoardSim();
    this.tour = new PinTour();
    this.tasks = new TaskList();
    this.failedRuns = 0;
    this.completed = false;
    this.analogStep = [];
    this.exampleIndex = -1;
    this.setMessage(t('code.tapPin'), 'info', 0);
    this.text('code-step', t('code.title'));
    this.text('code-sim', t('code.sim'));
    this.text('code-menu-l', t('code.menu'));
    this.text('code-done-menu-l', t('code.menu'));
    this.text('code-run-l', t('code.run'));
    this.text('code-stop-l', t('code.stop'));
    this.text('code-keep-l', t('code.keepCoding'));
    this.text('code-done-title', t('code.doneTitle'));
    this.text('code-done-body', t('code.doneBody'));
    this.show('code-play', true);
    this.show('code-done', false);
    this.panelKey = '';
    learning.start('code', 0, modeOf(this.world));
    this.syncWebUi(true);
    void this.build();
  }

  stop(): void {
    if (learning.current === 'code') learning.abandon();
    this.active = false;
    this.buildId++;
    this.sim.stop();
    for (const e of this.entities) e.dispose();
    this.entities.length = 0;
    for (const tex of this.textures) tex.dispose();
    this.textures.length = 0;
    this.caps = this.leds = this.onboard = this.tag = undefined;
    this.tagTexture = undefined;
    this.tagText = '';
    this.hoverIndex = -1;
    if (this.ide) {
      this.code = this.ide.code;
      this.ide.dispose();
      this.ide = null;
    }
    WEB.focus = null;
    this.webUi = false;
  }

  /** Browser (no headset): show the page IDE and the close-up camera; headset: the panel. */
  private syncWebUi(force = false): void {
    const web = this.active && WEB.active && this.world.visibilityState.peek() === VisibilityState.NonImmersive;
    if (web === this.webUi && !force) return;
    this.webUi = web;
    if (web) {
      if (!this.ide) {
        this.ide = new CodeIde(
          {
            run: (code) => this.run(code),
            stop: () => this.stopSketch(),
            menu: () => NAV.toMenu(),
            press: (num, pressed) => this.sim.setPressed(num, pressed),
            analog: (num, value) => this.sim.setAnalog(num, value),
            clearSerial: () => {
              this.sim.serial.length = 0;
              this.sim.serialPart = '';
            },
            changed: (code) => {
              this.code = code;
              this.panelKey = '';
            },
          },
          EXAMPLES.map((e) => ({ id: e.id, name: t(`code.ex.${e.id}` as StringKey), code: e.code })),
          STARTER,
        );
        this.code = this.ide.code;
      }
      this.ide.setVisible(true);
      this.updateFocus();
    } else {
      this.ide?.setVisible(false);
      WEB.focus = null;
    }
    this.panelKey = '';
  }

  private updateFocus(): void {
    if (!this.ide) return;
    const inset = this.ide.insets();
    const f = WEB.focus ?? {
      x: BOARD_X,
      y: 0.02,
      z: BOARD_Z,
      halfWidth: BOARD_WIDTH / 2 + 0.03,
      halfDepth: 0.2,
      insetRight: 0,
      insetBottom: 0,
    };
    f.insetRight = inset.right;
    f.insetBottom = inset.bottom;
    WEB.focus = f;
  }

  // ------------------------------------------------------------ 3D board

  private async build(): Promise<void> {
    const id = this.buildId;
    let source: Object3D | undefined;
    try {
      await AssetManager.loadGLTFById(BOARD_ASSET);
      source = AssetManager.getGLTF(BOARD_ASSET)?.scene as unknown as Object3D | undefined;
    } catch (err) {
      console.warn('[code] model failed to load', err);
    }
    if (id !== this.buildId || this.phase() !== PHASE_CODE) return;

    const tmp: [number, number, number] = [0, 0, 0];
    const root = new Group();
    root.name = 'Code Board';
    root.position.set(...toWorld(BOARD_X, 0, BOARD_Z, tmp));
    root.rotation.y = LAYOUT.yaw;
    const rootEntity = this.world.createTransformEntity(root);
    this.entities.push(rootEntity);

    if (source) {
      // Clone: geometry and materials stay shared with the cache (and Level 5).
      const model = source.clone(true);
      model.rotation.x = -Math.PI / 2;
      model.scale.setScalar(S);
      modelToBoard(0, 0, 0, model.position);
      // Sharper silkscreen at grazing angles.
      const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      model.traverse((o) => {
        const mat = (o as Mesh).material as MeshStandardMaterial | undefined;
        if (mat?.map && mat.map.anisotropy !== aniso) {
          mat.map.anisotropy = aniso;
          mat.map.needsUpdate = true;
        }
      });
      root.add(model);
    } else {
      this.setMessage('Board failed to load', 'error', 0);
    }

    PINS.forEach((p, i) => {
      const [x, y] = pinModelXY(p);
      modelToBoard(x, y, HEADER_TOP, this.pinPos[i]);
    });

    // Pin caps: one instanced mesh, coloured by kind (1 draw call).
    const capSize = PITCH * S * 0.62;
    const caps = new InstancedMesh(new BoxGeometry(capSize, 0.003, capSize), new MeshBasicMaterial(), PINS.length);
    caps.name = 'Pin caps';
    // LED bulbs on OUTPUT pins (1 draw call); scale 0 hides one.
    const bulbGeo = new SphereGeometry(PITCH * S * 0.42, 14, 10);
    bulbGeo.scale(1, 1.5, 1);
    const leds = new InstancedMesh(bulbGeo, new MeshBasicMaterial(), PINS.length);
    leds.name = 'Pin LEDs';
    const onboard = new InstancedMesh(new BoxGeometry(0.008, 0.003, 0.005), new MeshBasicMaterial(), ONBOARD_LEDS.length);
    onboard.name = 'Board LEDs';
    for (const m of [caps, leds, onboard]) {
      m.frustumCulled = false;
      root.add(m);
    }
    this.caps = caps;
    this.leds = leds;
    this.onboard = onboard;
    ONBOARD_LEDS.forEach(([x, y], i) => {
      modelToBoard(x, y, BOARD_TOP, this.dummy.position);
      this.dummy.position.y += 0.0015;
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      onboard.setMatrixAt(i, this.dummy.matrix);
    });

    // Invisible tap boxes, one entity per pin (ray/mouse/touch pick them; nothing drawn).
    // The mesh stays visible (IWSDK pointers skip hidden objects); the material is
    // hidden, so the renderer skips it (no draw calls).
    const hitGeo = new BoxGeometry(PITCH * S * 0.96, 0.03, PITCH * S * 1.8);
    const hitMat = new MeshBasicMaterial({ visible: false });
    PINS.forEach((p, i) => {
      const hit = new Mesh(hitGeo, hitMat);
      hit.name = `Pin ${pinLabel(p)}`;
      hit.position.copy(this.pinPos[i]);
      hit.position.y += 0.008;
      root.add(hit);
      const e = this.world.createTransformEntity(hit, rootEntity);
      e.addComponent(CircuitTap, { id: TAP_BASE + i });
      e.addComponent(RayInteractable);
      this.entities.push(e);
    });

    this.addLabels(root);
    this.addTag(root);
    this.renderPins(true);
  }

  /** Pin names printed big on strips beside the headers (like the board's silkscreen, but readable). */
  private addLabels(root: Group): void {
    const rows: { headers: Header[]; top: boolean }[] = [
      { headers: ['top10', 'top8'], top: true },
      { headers: ['power', 'analog'], top: false },
    ];
    for (const row of rows) {
      const pins = PINS.filter((p) => row.headers.includes(p.header));
      const xs = pins.map((p) => pinModelXY(p)[0]);
      const minX = Math.min(...xs) - PITCH / 2;
      const maxX = Math.max(...xs) + PITCH / 2;
      const width = maxX - minX;
      const W = 1024;
      const H = 160;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const g = canvas.getContext('2d');
      if (!g) continue;
      g.fillStyle = 'rgba(16, 18, 24, 0.82)';
      g.beginPath();
      g.roundRect(0, 0, W, H, 18);
      g.fill();
      const pxPerUnit = W / width;
      for (const p of pins) {
        const label = (p.kind === 'pwm' ? '~' : '') + pinLabel(p);
        const cx = (pinModelXY(p)[0] - minX) * pxPerUnit;
        g.fillStyle = cssHex(KIND_COLOR[p.kind]);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        if (label.length <= 3) {
          g.font = `800 ${label.length === 3 ? 26 : 32}px system-ui, sans-serif`;
          g.fillText(label, cx, row.top ? H - 34 : 34);
        } else {
          g.save();
          g.translate(cx, H / 2);
          g.rotate(-Math.PI / 2);
          g.font = '800 26px system-ui, sans-serif';
          g.fillText(label, 0, 0);
          g.restore();
        }
      }
      const tex = new CanvasTexture(canvas);
      tex.colorSpace = SRGBColorSpace;
      tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      this.textures.push(tex);
      const planeW = width * S;
      const planeH = (planeW * H) / W;
      const strip = new Mesh(
        new PlaneGeometry(planeW, planeH),
        new MeshBasicMaterial({ map: tex, transparent: true, side: DoubleSide, depthWrite: false }),
      );
      strip.name = row.top ? 'Top pin labels' : 'Bottom pin labels';
      const cy = HEADERS[row.headers[0]][1];
      const centreX = (minX + maxX) / 2;
      if (row.top) {
        // Stands behind the top header, leaning back so the player can read it.
        modelToBoard(centreX, cy + 0.07, HEADER_TOP, strip.position);
        strip.position.y += planeH / 2 - 0.004;
        strip.rotation.x = -0.45;
      } else {
        // Lies in front of the bottom headers, tilted up toward the player.
        modelToBoard(centreX, cy - 0.12, MODEL_BOTTOM, strip.position);
        strip.position.y += 0.012;
        strip.position.z += planeH * 0.3;
        strip.rotation.x = -1.05;
      }
      root.add(strip);
    }
  }

  /** Floating name tag over the selected pin. */
  private addTag(root: Group): void {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 112;
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = SRGBColorSpace;
    this.textures.push(tex);
    const tag = new Mesh(
      new PlaneGeometry(0.11, 0.024),
      new MeshBasicMaterial({ map: tex, transparent: true, side: DoubleSide, depthTest: false }),
    );
    tag.name = 'Pin tag';
    tag.renderOrder = 10;
    tag.rotation.x = -0.6;
    tag.visible = false;
    root.add(tag);
    this.tag = tag;
    this.tagCanvas = canvas;
    this.tagTexture = tex;
  }

  private drawTag(text: string, color: number): void {
    if (!this.tagCanvas || !this.tagTexture || text === this.tagText) return;
    this.tagText = text;
    const g = this.tagCanvas.getContext('2d');
    if (!g) return;
    const { width: W, height: H } = this.tagCanvas;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(16, 18, 24, 0.92)';
    g.beginPath();
    g.roundRect(4, 4, W - 8, H - 8, 22);
    g.fill();
    g.strokeStyle = cssHex(color);
    g.lineWidth = 6;
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = '800 48px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, W / 2, H / 2 + 2, W - 40);
    this.tagTexture.needsUpdate = true;
  }

  // ------------------------------------------------------------ taps and sketch

  private onTap(id: number): void {
    if (this.phase() !== PHASE_CODE || id < TAP_BASE) return;
    const i = id - TAP_BASE;
    const pin = PINS[i];
    if (pin == null) return;
    const now = performance.now();
    if (now < this.readyAt || now - (this.tapAt[i] ?? 0) < 350) return;
    this.tapAt[i] = now;
    const again = this.tour.selected === pin;
    const firstKind = this.tour.view(pin);
    learning.action('code', `pin_${pinLabel(pin)}`);
    if (again && pin.num >= 0) {
      const st = this.sim.pins[pin.num];
      if (pin.kind === 'analog' && st.mode !== 'output') {
        // Turn the knob / change the light: next step.
        const step = ((this.analogStep[pin.num] ?? 2) + 1) % ANALOG_STEPS.length;
        this.analogStep[pin.num] = step;
        this.sim.setAnalog(pin.num, ANALOG_STEPS[step]);
      } else if (st.mode === 'input' || st.mode === 'pullup') {
        this.sim.setPressed(pin.num, !st.pressed);
      }
    }
    playSfx(firstKind ? 'correct' : 'grab');
    this.panelKey = '';
    this.renderPins(true);
  }

  private setMessage(text: string, kind: IdeState['messageKind'], line: number): void {
    this.message = text;
    this.messageKind = kind;
    this.messageLine = line;
    this.panelKey = '';
  }

  private describe(err: CodeError | SimMessage): string {
    return `${t('code.line')} ${err.line}: ${fill(t(`code.err.${err.code}` as StringKey), err.args)}`;
  }

  private run(code: string): void {
    if (!this.active) return;
    this.code = code;
    const err = this.sim.run(code);
    this.lastStatus = this.sim.status;
    this.serialCount = 0;
    if (err) {
      this.failedRuns++;
      const m = mistakeFor(err.code);
      if (m) learning.mistake('code', m, `line ${err.line}: ${err.code} ${JSON.stringify(err.args)}`);
      this.setMessage(this.describe(err), 'error', err.line);
      playSfx('wrong');
    } else {
      learning.action('code', 'run');
      this.setMessage(t('code.running'), 'info', 0);
      playSfx('correct');
      if (this.ide && /Serial\./.test(code) && this.ide.currentTab !== 'pin') this.ide.showTab('serial');
    }
    this.renderPins(true);
  }

  private stopSketch(): void {
    if (this.sim.status !== 'running') return;
    this.sim.stop();
    learning.action('code', 'stop');
    this.setMessage(t('code.stopped'), 'info', 0);
    this.renderPins(true);
  }

  private finish(): void {
    this.completed = true;
    learning.complete('code', mistakeStars(this.failedRuns));
    markLevelDone(6);
    playSfx('end');
    ARM_SIGNAL.celebrateUntil = performance.now() / 1000 + 1.2;
    this.setMessage(`${t('code.doneTitle')} ${t('code.doneBody')}`, 'ok', 0);
    this.show('code-play', false);
    this.show('code-done', true);
  }

  // ------------------------------------------------------------ per-frame

  update(delta: number): void {
    if (!this.uiReady) this.wireUI();
    if (!this.active || this.phase() !== PHASE_CODE) return;
    this.time += delta;
    this.syncWebUi();
    if (this.webUi) this.updateFocus();
    else this.placePanel();

    const sim = this.sim;
    sim.advance(Math.min(delta, 0.1) * 1000);

    // Warnings (each once per pin per run): mistake event + message.
    if (sim.warnings.length > 0) {
      for (const w of sim.warnings) {
        const m = mistakeFor(w.code);
        if (m) learning.mistake('code', m, `line ${w.line}: ${w.code} ${w.args.pin ?? ''}`);
        this.setMessage(`${t('code.warning')}. ${this.describe(w)}`, 'warning', w.line);
      }
      sim.warnings.length = 0;
      playSfx('wrong');
    }
    if (sim.status !== this.lastStatus) {
      this.lastStatus = sim.status;
      if (sim.status === 'error' && sim.error) {
        this.failedRuns++;
        const m = mistakeFor(sim.error.code);
        if (m) learning.mistake('code', m, `line ${sim.error.line}: ${sim.error.code}`);
        this.setMessage(this.describe(sim.error), 'error', sim.error.line);
        playSfx('wrong');
      }
    }
    if (sim.serial.length !== this.serialCount) {
      this.serialCount = sim.serial.length;
      this.tx = 0.08;
    }
    if (this.tx > 0) this.tx -= delta;

    for (const task of this.tasks.update(this.tour, sim.stats)) this.onTask(task);

    this.renderPins(false);
    const now = performance.now();
    if (this.webUi && this.ide && now - this.ideAt > 100) {
      this.ideAt = now;
      this.ide.render(this.ideState());
    }
    if (!this.webUi && now - this.panelAt > 150) {
      this.panelAt = now;
      this.renderPanel();
    }
  }

  private onTask(task: CodeTask): void {
    learning.action('code', `task_${task}`);
    if (this.tasks.allDone && !this.completed) {
      this.finish();
      return;
    }
    playSfx('correct');
    if (this.messageKind !== 'error') this.setMessage(`${t('code.taskDone')} ${t(`code.task.${task}` as StringKey)}`, 'ok', 0);
  }

  /** Headset: the game panel stands to the right of the board, turned toward the player. */
  private placePanel(): void {
    const panel = this.world.getSceneEntity('game-panel')?.object3D;
    if (!panel) return;
    const p: [number, number, number] = [0, 0, 0];
    toWorld(0.3, 0.34, -0.02, p);
    panel.position.set(p[0], p[1], p[2]);
    panel.rotation.set(-0.2, LAYOUT.yaw - 0.45, 0, 'YXZ');
  }

  private pinStateText(pin: PinDef): string {
    if (pin.num < 0) return '';
    const st = this.sim.pins[pin.num];
    if (pin.kind === 'analog' && st.mode !== 'output') return `${st.analog}`;
    if (st.mode === 'output') return st.pwm >= 0 ? `PWM ${st.pwm}` : st.out ? 'HIGH' : 'LOW';
    if (st.mode === 'input' || st.mode === 'pullup') return this.sim.read(pin.num) ? 'HIGH' : 'LOW';
    return '';
  }

  private renderPins(_force: boolean): void {
    const caps = this.caps;
    const leds = this.leds;
    if (!caps || !leds) return;
    const sim = this.sim;
    const sel = this.tour.selected;
    const pulse = 0.75 + 0.25 * Math.sin(this.time * 5);
    PINS.forEach((p, i) => {
      // Cap colour: kind colour; brighter on hover; white when selected; pressed buttons orange.
      const st = p.num >= 0 ? sim.pins[p.num] : null;
      this.color.setHex(KIND_COLOR[p.kind]);
      if (p === sel) this.color.setHex(0xffffff).multiplyScalar(pulse);
      else if (st?.pressed && st.mode !== 'output') this.color.setHex(0xff9a3c);
      else if (i !== this.hoverIndex) this.color.multiplyScalar(0.55);
      caps.setColorAt(i, this.color);
      this.dummy.position.copy(this.pinPos[i]);
      this.dummy.position.y += 0.0015;
      this.dummy.scale.setScalar(p === sel || i === this.hoverIndex ? 1.35 : 1);
      this.dummy.updateMatrix();
      caps.setMatrixAt(i, this.dummy.matrix);

      // LED bulb above OUTPUT pins (and the pull-up glow).
      const level = p.num >= 0 ? sim.level(p.num) : 0;
      const showBulb = st != null && (st.mode === 'output' || level > 0);
      this.dummy.position.copy(this.pinPos[i]);
      this.dummy.position.y += 0.016;
      this.dummy.scale.setScalar(showBulb ? 1 : 0);
      this.dummy.updateMatrix();
      leds.setMatrixAt(i, this.dummy.matrix);
      this.dark.setHex(0x3a0d0d);
      this.lit.setHex(p.kind === 'analog' ? 0x5dff9a : 0xff4040);
      this.color.copy(this.dark).lerp(this.lit, level);
      leds.setColorAt(i, this.color);
    });
    caps.instanceMatrix.needsUpdate = true;
    if (caps.instanceColor) caps.instanceColor.needsUpdate = true;
    leds.instanceMatrix.needsUpdate = true;
    if (leds.instanceColor) leds.instanceColor.needsUpdate = true;

    const onboard = this.onboard;
    if (onboard) {
      const running = sim.status === 'running';
      ONBOARD_LEDS.forEach(([, , hex], i) => {
        const on = i === 0 ? sim.level(LED_PIN) : i === 1 ? (this.tx > 0 ? 1 : 0) : running ? 1 : 0.15;
        this.dark.setHex(0x222222);
        this.lit.setHex(hex);
        this.color.copy(this.dark).lerp(this.lit, on);
        onboard.setColorAt(i, this.color);
      });
      if (onboard.instanceColor) onboard.instanceColor.needsUpdate = true;
    }

    const tag = this.tag;
    if (tag) {
      tag.visible = sel != null;
      if (sel) {
        const i = PINS.indexOf(sel);
        tag.position.copy(this.pinPos[i]);
        tag.position.y += 0.05;
        const state = this.pinStateText(sel);
        this.drawTag(state ? `${pinLabel(sel)}  ${state}` : pinLabel(sel), KIND_COLOR[sel.kind]);
      }
    }
  }

  private ideState(): IdeState {
    const sim = this.sim;
    const sel = this.tour.selected;
    let pin: IdePin | null = null;
    if (sel) {
      const st = sel.num >= 0 ? sim.pins[sel.num] : null;
      pin = {
        id: pinLabel(sel),
        kindKey: `code.kind.${sel.kind}` as StringKey,
        infoKey: `code.pin.${sel.info}` as StringKey,
        color: cssHex(KIND_COLOR[sel.kind]),
        num: sel.num,
        analog: sel.kind === 'analog' && st?.mode !== 'output',
        mode: st ? t(`code.mode.${st.mode}` as StringKey) : '',
        state: sel.kind === 'analog' && st?.mode !== 'output' ? '' : this.pinStateText(sel),
        value: st?.analog ?? 0,
        pressable: st != null && (st.mode === 'input' || st.mode === 'pullup'),
        pressed: st?.pressed ?? false,
      };
    }
    const errLine = sim.status === 'error' && sim.error ? sim.error.line : this.messageKind === 'warning' ? this.messageLine : 0;
    return {
      status: sim.status,
      timeMs: sim.time,
      errorLine: errLine,
      runLine: sim.line,
      message: this.message,
      messageKind: this.messageKind,
      serial: sim.serial,
      serialPart: sim.serialPart,
      tasks: CODE_TASKS.map((k) => ({ key: `code.task.${k}` as StringKey, done: this.tasks.has(k) })),
      pin,
    };
  }

  /** Headset panel text (only re-sent when it changed). */
  private renderPanel(): void {
    const sim = this.sim;
    const sel = this.tour.selected;
    const pinTitle = sel ? `${pinLabel(sel)}  ${t(`code.kind.${sel.kind}` as StringKey)}` : t('code.tapPin');
    let pinInfo = t('code.xrNote');
    if (sel) {
      pinInfo = t(`code.pin.${sel.info}` as StringKey);
      if (sel.num >= 0) {
        const st = sim.pins[sel.num];
        const state = this.pinStateText(sel);
        pinInfo += `\n${t('code.mode')}: ${t(`code.mode.${st.mode}` as StringKey)}${state ? `   ${state}` : ''}`;
        if (sel.kind === 'analog' && st.mode !== 'output') pinInfo += `\n${t('code.tapToTurn')}`;
        else if (st.mode === 'input' || st.mode === 'pullup') pinInfo += `\n${t('code.tapToPress')}`;
      } else pinInfo += `\n${t('code.noCode')}`;
    }
    const ex = EXAMPLES.find((e) => e.code === this.code);
    const exName = ex ? t(`code.ex.${ex.id}` as StringKey) : t('code.editor');

    // Code listing: a 12-line window that follows the running / error line.
    const lines = this.code.replace(/\n+$/, '').split('\n');
    const mark = sim.status === 'error' && sim.error ? sim.error.line : sim.status === 'running' ? sim.line : 0;
    const first = Math.max(0, Math.min(lines.length - 12, mark - 6));
    const listing = lines
      .slice(first, first + 12)
      .map((l, k) => {
        const n = first + k + 1;
        const m = n === mark ? (sim.status === 'error' ? '!' : '>') : ' ';
        const text = l.length > 44 ? `${l.slice(0, 43)}…` : l;
        return `${String(n).padStart(2, ' ')}${m} ${text}`;
      })
      .join('\n');

    const status =
      this.messageKind === 'info' && sim.status === 'running'
        ? `${t('code.running')} · ${(sim.time / 1000).toFixed(1)} s`
        : this.message;
    const serial = [...sim.serial.slice(-2), sim.serialPart].filter((s) => s !== '').slice(-3).join('\n') || ' ';
    const next = CODE_TASKS.find((k) => !this.tasks.has(k));
    const tasks = `${t('code.tasks')} ${this.tasks.count}/${CODE_TASKS.length}${next ? `  ·  ${t(`code.task.${next}` as StringKey)}` : ''}`;

    const key = [pinTitle, pinInfo, exName, listing, status, serial, tasks].join('\u0001');
    if (key === this.panelKey) return;
    this.panelKey = key;
    this.text('code-pin', pinTitle);
    this.text('code-pin-info', pinInfo);
    this.text('code-ex-name', exName);
    this.text('code-listing', listing);
    this.text('code-status', status);
    this.text('code-serial', serial);
    this.text('code-tasks', tasks);
  }
}
