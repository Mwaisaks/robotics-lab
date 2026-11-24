import {
  AssetManager,
  BoxGeometry,
  createSystem,
  Entity,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Pressed,
  RayInteractable,
  SphereGeometry,
  UIKitMLAsset,
  Vector3,
} from '@iwsdk/core';
import { CircuitTap, GameState } from './lab-components.js';
import { ARM_SIGNAL, LAYOUT, placeGamePanel, toWorld } from './lab.js';
import { NAV, PHASE_BOARD } from './nav.js';
import { playSfx } from './sfx.js';
import { MISTAKE } from './core/events.js';
import { mistakeStars } from './core/stars.js';
import { BOARD_PARTS, BoardTour, type BoardPart } from './core/board/tour.js';
import { BoardQuiz } from './core/board/quiz.js';
import { learning, modeOf } from './learning.js';
import { markLevelDone } from './progress.js';
import { t, type StringKey } from './shell/i18n.js';

/**
 * Level 5, "Meet the board" (spec: docs/activities/board.md).
 * Step 1 Explore: tap each glowing dot on the board model to learn that part.
 * Step 2 Quiz: a question names a job, tap the part that does it.
 * Rules live in src/core/board; this system loads the model, places the dots and shows results.
 */

export const BOARD_ASSET = 'microcontroller-board';
/** CircuitTap ids for the dots (Levels 3-4 use 0..20). */
const TAP_BASE = 100;

/**
 * The model is Z-up (board in its XY plane, 1.163 units wide). MODEL_SCALE makes it
 * 0.30 m wide on the bench. Part bounds come from the model's mesh boxes:
 * centre x, centre y, top z, size x, size y (model units).
 */
const MODEL_SCALE = 0.3 / 1.163;
export const MODEL_CENTER: [number, number] = [-0.022, 0.033];
export const MODEL_BOTTOM = 0.166;
const BENCH_Z = -0.02;
const PART_BOUNDS: Record<BoardPart, [number, number, number, number, number]> = {
  usb: [-0.477, 0.172, 0.35, 0.255, 0.186],
  power_jack: [-0.436, -0.261, 0.321, 0.215, 0.18],
  chip: [0.215, -0.127, 0.258, 0.567, 0.138],
  digital_pins: [0.135, 0.403, 0.289, 0.76, 0.043],
  analog_pins: [0.376, -0.332, 0.285, 0.245, 0.043],
  power_pins: [0.066, -0.331, 0.289, 0.319, 0.043],
};

/** Model (x, y, z) -> bench-local metres (+Y up, +Z toward the player). */
function modelToBench(x: number, y: number, z: number, out: Vector3): Vector3 {
  return out.set(
    (x - MODEL_CENTER[0]) * MODEL_SCALE,
    (z - MODEL_BOTTOM) * MODEL_SCALE,
    -(y - MODEL_CENTER[1]) * MODEL_SCALE + BENCH_Z,
  );
}

const DOT_IDLE = 0x3ddc84;
const DOT_SEEN = 0x3e8ef7;
const DOT_SELECTED = 0xffe14d;
const DOT_WRONG = 0xe5484d;
const DOT_QUIZ = 0xf5c542;
const BOX_SELECTED = 0xffe14d;
const BOX_RIGHT = 0x3ddc84;
const BOX_WRONG = 0xe5484d;
const WRONG_FLASH_S = 0.8;

const dotGeo = new SphereGeometry(0.01, 16, 12);
const boxGeo = new BoxGeometry(1, 1, 1);

type UIElement = NonNullable<ReturnType<UIKitMLAsset['getElementById']>>;

export class BoardSystem extends createSystem({
  game: { required: [GameState] },
  taps: { required: [CircuitTap, Pressed] },
}) {
  private ui: Record<string, UIElement | undefined> = {};
  private uiReady = false;
  private lastPress: Record<string, number> = {};
  private tapAt: number[] = [];
  private readyAt = 0;
  private entities: Entity[] = [];
  private root?: Group;
  private dotMats: MeshStandardMaterial[] = [];
  private dots: Mesh[] = [];
  private box?: Mesh;
  private boxMat?: MeshBasicMaterial;
  private buildId = 0;
  private step = 1;
  private tour = new BoardTour();
  private quiz = new BoardQuiz();
  /** Quiz feedback: the part to frame and its colour. */
  private shown: BoardPart | null = null;
  private wrongPart: BoardPart | null = null;
  private wrongFor = 0;
  private time = 0;

  init(): void {
    NAV.startBoard = () => this.start();
    NAV.stopBoard = () => this.stop();
    this.queries.taps.subscribe('qualify', (e) => this.onTap(e.getValue(CircuitTap, 'id') ?? -1));
  }

  private phase(): number {
    for (const e of this.queries.game.entities) return e.getValue(GameState, 'phase') ?? 0;
    return 0;
  }

  /** pointerdown only, debounced, ignored for 0.6 s after the view opens (as in Levels 2-4). */
  private bind(id: string, fn: () => void): void {
    const handler = () => {
      if (this.phase() !== PHASE_BOARD) return;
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
      'board-step', 'board-sim', 'board-msg', 'board-play', 'board-info', 'board-count', 'board-next', 'board-next-l',
      'board-done', 'board-done-title', 'board-done-body', 'menu-button-board', 'menu-button-board-done',
      'board-menu-l', 'board-done-menu-l',
    ]) {
      this.ui[id] = panel.getElementById(id) ?? undefined;
    }
    this.bind('board-next', () => {
      if (this.step !== 1 || !this.tour.done) return;
      learning.action('board', 'next');
      playSfx('correct');
      this.startQuiz();
    });
    this.bind('menu-button-board', () => NAV.toMenu());
    this.bind('menu-button-board-done', () => NAV.toMenu());
    this.uiReady = true;
  }

  private text(id: string, text: string): void {
    this.ui[id]?.setProperties({ text });
  }

  private show(id: string, on: boolean): void {
    this.ui[id]?.setProperties({ display: on ? 'flex' : 'none' });
  }

  start(): void {
    this.wireUI();
    this.stop();
    placeGamePanel(this.world);
    this.readyAt = performance.now() + 600;
    this.step = 1;
    this.tour = new BoardTour();
    this.quiz = new BoardQuiz();
    this.shown = null;
    this.wrongPart = null;
    this.text('board-sim', t('board.sim'));
    this.text('board-menu-l', t('board.menu'));
    this.text('board-done-menu-l', t('board.menu'));
    this.text('board-next-l', t('board.next'));
    this.text('board-done-title', t('board.doneTitle'));
    this.text('board-done-body', t('board.doneBody'));
    this.show('board-play', true);
    this.show('board-done', false);
    this.render();
    learning.start('board', 0, modeOf(this.world));
    void this.build();
  }

  stop(): void {
    if (learning.current === 'board') learning.abandon();
    this.buildId++;
    for (const e of this.entities) e.dispose();
    this.entities.length = 0;
    this.root = undefined;
    this.dots.length = 0;
    this.dotMats.length = 0;
    this.box = undefined;
  }

  /** Load the board model (lazy, cached by the AssetManager) and add a dot on each part. */
  private async build(): Promise<void> {
    const id = this.buildId;
    let model: Object3D | undefined;
    try {
      await AssetManager.loadGLTFById(BOARD_ASSET);
      // Fresh clone per visit; geometry and materials stay shared with the cache.
      model = AssetManager.getGLTF(BOARD_ASSET)?.scene as unknown as Object3D | undefined;
    } catch (err) {
      console.warn('[board] model failed to load', err);
    }
    if (id !== this.buildId || this.phase() !== PHASE_BOARD) return; // left the level while loading
    if (model == null) {
      this.text('board-msg', 'Board failed to load');
      return;
    }

    const tmp: [number, number, number] = [0, 0, 0];
    const root = new Group();
    root.name = 'Board Explorer';
    root.position.set(...toWorld(0, 0, 0, tmp));
    root.rotation.y = LAYOUT.yaw;
    const rootEntity = this.world.createTransformEntity(root);
    this.entities.push(rootEntity);
    this.root = root;

    // Lay the Z-up model flat, scale it to 0.30 m, centre it with its bottom on the table.
    model.rotation.x = -Math.PI / 2;
    model.scale.setScalar(MODEL_SCALE);
    modelToBench(0, 0, 0, model.position);
    root.add(model);

    this.boxMat = new MeshBasicMaterial({ color: BOX_SELECTED, transparent: true, opacity: 0.35, depthWrite: false });
    const box = new Mesh(boxGeo, this.boxMat);
    box.visible = false;
    root.add(box);
    this.box = box;

    BOARD_PARTS.forEach((part, i) => {
      const [x, y, top] = PART_BOUNDS[part];
      const mat = new MeshStandardMaterial({ color: DOT_IDLE, emissive: DOT_IDLE, emissiveIntensity: 0.8 });
      const dot = new Mesh(dotGeo, mat);
      dot.name = `Board part ${part}`;
      modelToBench(x, y, top, dot.position);
      dot.position.y += 0.016;
      root.add(dot);
      const e = this.world.createTransformEntity(dot, rootEntity);
      e.addComponent(CircuitTap, { id: TAP_BASE + i });
      e.addComponent(RayInteractable);
      this.entities.push(e);
      this.dotMats[i] = mat;
      this.dots[i] = dot;
    });
    this.render();
  }

  private onTap(id: number): void {
    if (this.phase() !== PHASE_BOARD || id < TAP_BASE) return;
    const part = BOARD_PARTS[id - TAP_BASE];
    if (part == null || this.step > 2) return;
    const now = performance.now();
    if (now < this.readyAt || now - (this.tapAt[id] ?? 0) < 400) return;
    this.tapAt[id] = now;
    if (this.step === 1) this.explore(part);
    else this.answer(part);
  }

  private explore(part: BoardPart): void {
    const first = this.tour.view(part);
    playSfx(first && this.tour.done ? 'correct' : 'grab');
    learning.action('board', `view_${part}`);
    this.render();
  }

  private startQuiz(): void {
    this.step = 2;
    this.shown = null;
    this.render();
  }

  private answer(part: BoardPart): void {
    const q = this.quiz.current;
    const result = this.quiz.answer(part);
    if (!result.correct) {
      if ('finished' in result) return;
      learning.mistake('board', MISTAKE.WRONG_PART, `${q?.id}: tapped ${part}, wants ${result.expected}`);
      playSfx('wrong');
      this.wrongPart = part;
      this.wrongFor = WRONG_FLASH_S;
      this.text('board-info', t('board.wrong'));
      this.render(false);
      return;
    }
    learning.action('board', `answer_${part}`);
    this.shown = part;
    this.wrongPart = null;
    if (result.done) {
      this.finish();
      return;
    }
    playSfx('correct');
    this.render();
    this.text('board-info', `${t('board.right')} ${t(`board.${part}` as StringKey)}`);
  }

  private finish(): void {
    this.step = 3;
    learning.complete('board', mistakeStars(this.quiz.mistakes));
    markLevelDone(5);
    playSfx('end');
    ARM_SIGNAL.celebrateUntil = performance.now() / 1000 + 1.2;
    this.show('board-play', false);
    this.show('board-done', true);
    this.render();
  }

  /** Panel text, dot colours and the frame box for the current state. */
  private render(updateInfo = true): void {
    const total = BOARD_PARTS.length;
    if (this.step === 1) {
      const part = this.tour.current;
      this.text('board-step', t('board.step1'));
      this.text('board-msg', part ? t(`board.${part}` as StringKey) : t('board.tap'));
      if (updateInfo) this.text('board-info', part ? t(`board.${part}.info` as StringKey) : t('board.tap'));
      this.text('board-count', `${t('board.seen')}: ${this.tour.seenCount}/${total}`);
      this.show('board-next', this.tour.done);
    } else if (this.step === 2) {
      const q = this.quiz.current;
      this.text('board-step', t('board.step2'));
      this.text('board-msg', q ? t(`board.q.${q.id}` as StringKey) : '');
      if (updateInfo && this.shown == null) this.text('board-info', t('board.quizIntro'));
      this.text('board-count', `${t('board.question')} ${this.quiz.number}/${this.quiz.total}`);
      this.show('board-next', false);
    } else {
      this.text('board-step', t('board.step2'));
      this.text('board-msg', t('board.doneTitle'));
    }

    BOARD_PARTS.forEach((p, i) => {
      const mat = this.dotMats[i];
      if (!mat) return;
      let color = DOT_IDLE;
      let big = false;
      if (this.step === 1) {
        if (p === this.tour.current) (color = DOT_SELECTED), (big = true);
        else if (this.tour.has(p)) color = DOT_SEEN;
      } else {
        color = p === this.wrongPart ? DOT_WRONG : DOT_QUIZ;
        big = p === this.wrongPart;
      }
      mat.color.setHex(color);
      mat.emissive.setHex(color);
      this.dots[i]?.scale.setScalar(big ? 1.4 : 1);
      if (this.dots[i]) this.dots[i].visible = this.step <= 2;
    });

    const framed = this.step === 1 ? this.tour.current : (this.wrongPart ?? this.shown);
    const color = this.step === 1 ? BOX_SELECTED : this.wrongPart ? BOX_WRONG : BOX_RIGHT;
    this.frame(framed, color);
  }

  private frame(part: BoardPart | null, color: number): void {
    const box = this.box;
    if (!box) return;
    box.visible = part != null;
    if (part == null) return;
    this.boxMat?.color.setHex(color);
    const [x, y, top, sx, sy] = PART_BOUNDS[part];
    modelToBench(x, y, (top + MODEL_BOTTOM) / 2, box.position);
    box.scale.set(sx * MODEL_SCALE + 0.01, (top - MODEL_BOTTOM) * MODEL_SCALE + 0.008, sy * MODEL_SCALE + 0.01);
  }

  update(delta: number): void {
    if (!this.uiReady) this.wireUI();
    if (this.phase() !== PHASE_BOARD) return;
    this.time += delta;
    const pulse = 0.55 + 0.45 * Math.sin(this.time * 4);
    for (let i = 0; i < this.dotMats.length; i++) this.dotMats[i].emissiveIntensity = pulse;
    if (this.wrongFor > 0) {
      this.wrongFor -= delta;
      if (this.wrongFor <= 0) {
        this.wrongPart = null;
        this.render(false);
      }
    }
  }
}
