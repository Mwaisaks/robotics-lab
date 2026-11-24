import { getLang, t, type StringKey } from '../shell/i18n.js';

/**
 * Level 6 browser IDE: a code editor docked at the side of the page (bottom on
 * narrow screens) with RUN/STOP, examples, a serial monitor, the pin card and the
 * task list. Pure DOM; CodeSystem owns the simulator and pushes state in with
 * render(). Works with mouse, touch and keyboard.
 */

export interface IdePin {
  id: string;
  kindKey: StringKey;
  infoKey: StringKey;
  color: string;
  /** Number used in code, -1 for power/ground. */
  num: number;
  analog: boolean;
  mode: string;
  /** "HIGH" / "LOW" / "PWM 128" / "" */
  state: string;
  value: number;
  /** Digital input whose button can be held. */
  pressable: boolean;
  pressed: boolean;
}

export interface IdeState {
  status: 'idle' | 'running' | 'error' | 'stopped';
  timeMs: number;
  /** 1-based line to mark: the error line, or the line running now. */
  errorLine: number;
  runLine: number;
  message: string;
  messageKind: 'error' | 'warning' | 'info' | 'ok';
  serial: string[];
  serialPart: string;
  tasks: { key: StringKey; done: boolean }[];
  pin: IdePin | null;
}

export interface IdeCallbacks {
  run(code: string): void;
  stop(): void;
  menu(): void;
  press(num: number, pressed: boolean): void;
  analog(num: number, value: number): void;
  clearSerial(): void;
  /** Code changed by typing (debounced). */
  changed(code: string): void;
}

const STORE_KEY = 'robotics-lab.code.v1';

const KEYWORDS = new Set([
  'void', 'int', 'long', 'short', 'float', 'double', 'bool', 'boolean', 'byte', 'char', 'unsigned', 'const', 'static',
  'if', 'else', 'for', 'while', 'do', 'return', 'break', 'continue', 'word', 'volatile',
]);
const CONSTS = new Set([
  'HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'LED_BUILTIN', 'true', 'false', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5',
  'PI', 'DEC', 'HEX', 'BIN', 'OCT',
]);
const FUNCS = new Set([
  'pinMode', 'digitalWrite', 'digitalRead', 'analogRead', 'analogWrite', 'delay', 'delayMicroseconds', 'millis',
  'micros', 'random', 'randomSeed', 'map', 'constrain', 'min', 'max', 'abs', 'sqrt', 'pow', 'sin', 'cos', 'tone',
  'noTone', 'Serial', 'setup', 'loop', 'begin', 'print', 'println', 'available',
]);

const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|#\s*\w+|\b0[xX][0-9a-fA-F]+\b|\b\d+\.?\d*(?:[eE][+-]?\d+)?[uUlLfF]*\b|[A-Za-z_]\w*)/g;

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Syntax colours for one block of code (multi-line comments are split per line by the caller). */
function highlight(code: string): string {
  let out = '';
  let last = 0;
  for (const m of code.matchAll(TOKEN)) {
    const tok = m[0];
    const i = m.index ?? 0;
    out += esc(code.slice(last, i));
    last = i + tok.length;
    let cls = '';
    const c = tok[0];
    if (tok.startsWith('//') || tok.startsWith('/*')) cls = 'c';
    else if (c === '"' || c === "'") cls = 's';
    else if (c === '#') cls = 'p';
    else if (c >= '0' && c <= '9') cls = 'n';
    else if (KEYWORDS.has(tok)) cls = 'k';
    else if (CONSTS.has(tok)) cls = 'n';
    else if (FUNCS.has(tok)) cls = 'f';
    out += cls ? `<span class="${cls}">${esc(tok)}</span>` : esc(tok);
  }
  return out + esc(code.slice(last));
}

const CSS = `
#code-ide { position: fixed; z-index: 20; top: 0; right: 0; bottom: 0; width: clamp(340px, 42vw, 640px);
  display: flex; flex-direction: column; background: #1b1d23; color: #e6e8ee; box-sizing: border-box;
  font: 15px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; border-left: 1px solid #2e313a;
  touch-action: manipulation; }
#code-ide * { box-sizing: border-box; }
#code-ide.bottom { top: auto; left: 0; width: auto; height: 54vh; border-left: 0; border-top: 1px solid #2e313a; }
#code-ide .head { display: flex; align-items: center; gap: 10px; padding: 10px 12px 6px; }
#code-ide .title { font-weight: 800; letter-spacing: .06em; font-size: 13px; color: #f5d90a; flex: 1; min-width: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#code-ide .sim { font-size: 12px; color: #9aa0ab; padding: 0 12px 6px; }
#code-ide button, #code-ide select { font: inherit; border-radius: 10px; border: 1px solid #3a3e48; background: #2a2d35;
  color: #e6e8ee; min-height: 40px; padding: 0 14px; cursor: pointer; }
#code-ide button:focus-visible, #code-ide select:focus-visible, #code-ide textarea:focus-visible { outline: 2px solid #3e8ef7; outline-offset: 1px; }
#code-ide button.run { background: #1f9d55; border-color: #1f9d55; color: #fff; font-weight: 800; }
#code-ide button.stop { font-weight: 800; }
#code-ide button:disabled { opacity: .45; cursor: default; }
#code-ide .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 6px 12px 8px; }
#code-ide .bar select { flex: 1; min-width: 120px; }
#code-ide .pill { font-size: 12px; font-weight: 800; padding: 4px 10px; border-radius: 999px; background: #2a2d35; color: #b8bac0;
  white-space: nowrap; }
#code-ide .pill.running { background: #133d26; color: #7ee787; }
#code-ide .pill.error { background: #4a1717; color: #ff9a9a; }
#code-ide .editor { position: relative; flex: 1 1 auto; min-height: 140px; display: flex; background: #13151a;
  border-top: 1px solid #2e313a; border-bottom: 1px solid #2e313a; overflow: hidden; }
#code-ide .gutter { flex: none; width: 44px; padding: 10px 6px 10px 0; text-align: right; color: #596070; overflow: hidden;
  user-select: none; background: #16181e; }
#code-ide .gutter div, #code-ide .hl div { height: 20px; }
#code-ide .gutter .err { color: #ff6b6b; font-weight: 800; }
#code-ide .gutter .run { color: #7ee787; font-weight: 800; }
#code-ide .area { position: relative; flex: 1; min-width: 0; overflow: hidden; }
#code-ide .hl, #code-ide textarea { position: absolute; inset: 0; margin: 0; padding: 10px 12px; border: 0;
  font: 14px/20px ui-monospace, "Cascadia Mono", Consolas, "Liberation Mono", monospace; white-space: pre; tab-size: 2;
  letter-spacing: 0; }
#code-ide .hl { pointer-events: none; color: #d7e3f4; min-width: 100%; width: max-content; }
#code-ide .hl .errl { background: rgba(255, 80, 80, .22); }
#code-ide .hl .runl { background: rgba(62, 142, 247, .18); }
#code-ide textarea { width: 100%; height: 100%; resize: none; background: transparent; color: transparent;
  caret-color: #fff; outline: none; overflow: auto; -webkit-text-fill-color: transparent; }
#code-ide textarea::selection { background: rgba(62, 142, 247, .35); -webkit-text-fill-color: transparent; }
#code-ide .k { color: #ff7b9c; } #code-ide .f { color: #6cc8ff; } #code-ide .n { color: #f5c542; }
#code-ide .s { color: #a5e07a; } #code-ide .c { color: #6b7385; font-style: italic; } #code-ide .p { color: #c792ea; }
#code-ide .msg { padding: 8px 12px; font-size: 14px; min-height: 38px; cursor: default; }
#code-ide .msg.error { background: #3a1414; color: #ffb4b4; cursor: pointer; }
#code-ide .msg.warning { background: #3a2f10; color: #ffe08a; cursor: pointer; }
#code-ide .msg.ok { background: #10301d; color: #9ff0b5; }
#code-ide .msg.info { color: #9aa0ab; }
#code-ide .tabs { display: flex; gap: 4px; padding: 6px 12px 0; }
#code-ide .tabs button { flex: 1; min-height: 36px; border-radius: 10px 10px 0 0; border-bottom: 0; background: #20232a;
  font-size: 13px; font-weight: 700; padding: 0 6px; }
#code-ide .tabs button.on { background: #2a2d35; color: #fff; }
#code-ide .pane { height: 168px; flex: none; background: #2a2d35; margin: 0 12px 12px; border-radius: 0 0 12px 12px;
  padding: 10px 12px; overflow: auto; }
#code-ide.bottom .pane { height: 120px; }
#code-ide .serial { font: 13px/18px ui-monospace, Consolas, monospace; color: #7ee787; white-space: pre-wrap;
  word-break: break-all; margin: 0; }
#code-ide .pin-name { font-size: 26px; font-weight: 800; display: flex; align-items: center; gap: 10px; }
#code-ide .chip { font-size: 12px; font-weight: 800; padding: 3px 8px; border-radius: 999px; color: #111; }
#code-ide .pin-info { color: #c9ccd3; margin: 4px 0 8px; }
#code-ide .pin-state { font-weight: 700; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
#code-ide .pin-state input[type=range] { flex: 1; min-width: 140px; height: 32px; }
#code-ide .tasks { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
#code-ide .tasks li { display: flex; align-items: center; gap: 10px; }
#code-ide .box { width: 22px; height: 22px; flex: none; border-radius: 6px; border: 2px solid #596070; display: grid;
  place-items: center; font-weight: 900; font-size: 15px; color: #111; }
#code-ide .done .box { background: #3ddc84; border-color: #3ddc84; }
#code-ide .done span:last-child { color: #9aa0ab; text-decoration: line-through; }
`;

type Tab = 'tasks' | 'pin' | 'serial';

export class CodeIde {
  readonly root: HTMLDivElement;
  private style: HTMLStyleElement;
  private ta: HTMLTextAreaElement;
  private hl: HTMLDivElement;
  private gutter: HTMLDivElement;
  private runBtn: HTMLButtonElement;
  private stopBtn: HTMLButtonElement;
  private pill: HTMLSpanElement;
  private msg: HTMLDivElement;
  private examples: HTMLSelectElement;
  private panes: Record<Tab, HTMLDivElement>;
  private tabBtns: Record<Tab, HTMLButtonElement>;
  private tab: Tab = 'tasks';
  private serialEl: HTMLPreElement;
  private lastKey = '';
  private lastMarks = '';
  private lastSerial = '';
  private lastPinKey = '';
  private lastTasks = '';
  private msgLine = 0;
  private saveTimer = 0;
  private pinNum = -1;
  private slider: HTMLInputElement | null = null;
  private resizeObs: ResizeObserver | null = null;

  constructor(
    private readonly cb: IdeCallbacks,
    examples: { id: string; name: string; code: string }[],
    starter: string,
  ) {
    this.style = document.createElement('style');
    this.style.textContent = CSS;
    document.head.appendChild(this.style);

    const root = document.createElement('div');
    root.id = 'code-ide';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', t('code.editor'));
    root.lang = getLang();
    this.root = root;

    const head = el('div', 'head');
    head.append(el('div', 'title', t('code.title')));
    const menu = button(t('code.menu'), '');
    menu.addEventListener('click', () => this.cb.menu());
    head.append(menu);
    root.append(head, el('div', 'sim', `${t('code.sim')} · ${t('code.webNote')}`));

    const bar = el('div', 'bar');
    this.runBtn = button(`▶ ${t('code.run')}`, 'run');
    this.runBtn.title = 'Ctrl+Enter';
    this.runBtn.addEventListener('click', () => this.cb.run(this.ta.value));
    this.stopBtn = button(`■ ${t('code.stop')}`, 'stop');
    this.stopBtn.addEventListener('click', () => this.cb.stop());
    this.examples = document.createElement('select');
    this.examples.setAttribute('aria-label', t('code.examples'));
    const placeholder = new Option(`${t('code.examples')}…`, '');
    placeholder.disabled = true;
    this.examples.append(placeholder);
    for (const ex of examples) this.examples.append(new Option(ex.name, ex.id));
    this.examples.append(new Option(t('code.restore'), '__starter'));
    this.examples.value = '';
    this.examples.addEventListener('change', () => {
      const id = this.examples.value;
      const code = id === '__starter' ? starter : examples.find((e) => e.id === id)?.code;
      if (code != null) this.setCode(code, true);
      this.examples.value = '';
    });
    this.pill = el('span', 'pill', t('code.ready'));
    bar.append(this.runBtn, this.stopBtn, this.examples, this.pill);
    root.append(bar);

    const editor = el('div', 'editor');
    this.gutter = el('div', 'gutter');
    const area = el('div', 'area');
    this.hl = el('div', 'hl');
    this.hl.setAttribute('aria-hidden', 'true');
    this.ta = document.createElement('textarea');
    this.ta.spellcheck = false;
    this.ta.setAttribute('autocapitalize', 'off');
    this.ta.setAttribute('autocomplete', 'off');
    this.ta.setAttribute('autocorrect', 'off');
    this.ta.setAttribute('wrap', 'off');
    this.ta.setAttribute('aria-label', t('code.editor'));
    area.append(this.hl, this.ta);
    editor.append(this.gutter, area);
    root.append(editor);

    this.msg = el('div', 'msg info', t('code.tapPin'));
    this.msg.addEventListener('click', () => this.goToLine(this.msgLine));
    root.append(this.msg);

    const tabs = el('div', 'tabs');
    tabs.setAttribute('role', 'tablist');
    this.tabBtns = {
      tasks: button(t('code.tasks'), ''),
      pin: button('Pin', ''),
      serial: button(t('code.serial'), ''),
    };
    this.panes = { tasks: el('div', 'pane'), pin: el('div', 'pane'), serial: el('div', 'pane') };
    for (const k of ['tasks', 'pin', 'serial'] as Tab[]) {
      this.tabBtns[k].setAttribute('role', 'tab');
      this.tabBtns[k].addEventListener('click', () => this.showTab(k));
      tabs.append(this.tabBtns[k]);
    }
    root.append(tabs, this.panes.tasks, this.panes.pin, this.panes.serial);
    this.serialEl = document.createElement('pre');
    this.serialEl.className = 'serial';
    const clear = button(t('code.clear'), '');
    clear.style.cssText = 'float:right;min-height:30px;padding:0 10px;font-size:12px';
    clear.addEventListener('click', () => this.cb.clearSerial());
    this.panes.serial.append(clear, this.serialEl);
    this.panes.pin.textContent = t('code.tapPin');
    this.showTab('tasks');

    // Keyboard: keep keys away from the 3D app (no walking while typing), editor helpers.
    root.addEventListener('keydown', (e) => e.stopPropagation());
    root.addEventListener('keyup', (e) => e.stopPropagation());
    this.ta.addEventListener('keydown', (e) => this.onKey(e));
    this.ta.addEventListener('input', () => {
      this.renderCode();
      window.clearTimeout(this.saveTimer);
      this.saveTimer = window.setTimeout(() => {
        save(this.ta.value);
        this.cb.changed(this.ta.value);
      }, 400);
    });
    this.ta.addEventListener('scroll', () => this.syncScroll());

    document.body.appendChild(root);
    this.setCode(load() ?? starter, false);
    this.layout();
    this.resizeObs = new ResizeObserver(() => this.layout());
    this.resizeObs.observe(document.body);
  }

  get code(): string {
    return this.ta.value;
  }

  /** Narrow or portrait screens: dock at the bottom instead of the side. */
  private layout(): void {
    const bottom = window.innerWidth < 760 || window.innerHeight > window.innerWidth * 1.1;
    this.root.classList.toggle('bottom', bottom);
  }

  /** Space the 3D view must leave free (CSS px). */
  insets(): { right: number; bottom: number } {
    if (this.root.style.display === 'none') return { right: 0, bottom: 0 };
    const r = this.root.getBoundingClientRect();
    return this.root.classList.contains('bottom') ? { right: 0, bottom: r.height } : { right: r.width, bottom: 0 };
  }

  setVisible(on: boolean): void {
    this.root.style.display = on ? 'flex' : 'none';
  }

  setCode(code: string, store: boolean): void {
    this.ta.value = code;
    this.ta.scrollTop = 0;
    this.renderCode();
    if (store) {
      save(code);
      this.cb.changed(code);
    }
  }

  private onKey(e: KeyboardEvent): void {
    const ta = this.ta;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      this.cb.run(ta.value);
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input'));
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.isComposing) {
      const before = ta.value.slice(0, ta.selectionStart);
      const lineStart = before.lastIndexOf('\n') + 1;
      const line = before.slice(lineStart);
      let indent = /^\s*/.exec(line)?.[0] ?? '';
      if (/\{\s*$/.test(line)) indent += '  ';
      e.preventDefault();
      ta.setRangeText(`\n${indent}`, ta.selectionStart, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input'));
      return;
    }
    if (e.key === '}' && !e.ctrlKey && !e.altKey) {
      // Typing } on an indented empty line steps back one level.
      const before = ta.value.slice(0, ta.selectionStart);
      const lineStart = before.lastIndexOf('\n') + 1;
      if (/^ {2,}$/.test(before.slice(lineStart)) && ta.selectionStart === ta.selectionEnd) {
        e.preventDefault();
        ta.setRangeText('}', ta.selectionStart - 2, ta.selectionEnd, 'end');
        ta.dispatchEvent(new Event('input'));
      }
    }
  }

  private syncScroll(): void {
    this.hl.style.transform = `translate(${-this.ta.scrollLeft}px, ${-this.ta.scrollTop}px)`;
    this.gutter.scrollTop = this.ta.scrollTop;
  }

  private errorLine = 0;
  private runLine = 0;

  /** Re-draw highlighted lines and the gutter. */
  private renderCode(): void {
    const code = this.ta.value;
    // Highlight the whole text once (so /* */ spanning lines works), then split into line divs.
    const lines = code.split('\n');
    const html = highlight(code);
    // Split highlighted HTML on newlines, closing/reopening spans that cross a line break.
    const parts: string[] = [];
    let open = '';
    let cur = '';
    for (const seg of html.split(/(<span class="[a-z]">|<\/span>|\n)/)) {
      if (seg === '\n') {
        parts.push(cur + (open ? '</span>' : ''));
        cur = open;
      } else if (seg.startsWith('<span')) {
        open = seg;
        cur += seg;
      } else if (seg === '</span>') {
        open = '';
        cur += seg;
      } else cur += seg;
    }
    parts.push(cur);
    this.hl.innerHTML = parts
      .map((p, i) => {
        const n = i + 1;
        const cls = n === this.errorLine ? ' class="errl"' : n === this.runLine ? ' class="runl"' : '';
        return `<div${cls}>${p || ' '}</div>`;
      })
      .join('');
    let g = '';
    for (let i = 1; i <= lines.length; i++) {
      const cls = i === this.errorLine ? ' class="err"' : i === this.runLine ? ' class="run"' : '';
      g += `<div${cls}>${i === this.runLine && i !== this.errorLine ? '▸' : ''}${i}</div>`;
    }
    this.gutter.innerHTML = g + '<div style="height:200px"></div>';
    this.lastMarks = `${this.errorLine}:${this.runLine}`;
    this.syncScroll();
  }

  private goToLine(line: number): void {
    if (line <= 0) return;
    const lines = this.ta.value.split('\n');
    let pos = 0;
    for (let i = 0; i < line - 1 && i < lines.length; i++) pos += lines[i].length + 1;
    this.ta.focus();
    this.ta.setSelectionRange(pos, pos + (lines[line - 1]?.length ?? 0));
    this.ta.scrollTop = Math.max(0, (line - 4) * 20);
    this.syncScroll();
  }

  showTab(tab: Tab): void {
    this.tab = tab;
    for (const k of Object.keys(this.panes) as Tab[]) {
      this.panes[k].style.display = k === tab ? 'block' : 'none';
      this.tabBtns[k].classList.toggle('on', k === tab);
      this.tabBtns[k].setAttribute('aria-selected', String(k === tab));
    }
  }

  get currentTab(): Tab {
    return this.tab;
  }

  /** Push the latest state (cheap when nothing changed). */
  render(s: IdeState): void {
    const running = s.status === 'running';
    this.stopBtn.disabled = !running;
    const pillText =
      s.status === 'running'
        ? `${t('code.running')} · ${(s.timeMs / 1000).toFixed(1)} s`
        : s.status === 'error'
          ? t('code.error')
          : s.status === 'stopped'
            ? t('code.stopped')
            : t('code.ready');
    if (this.pill.textContent !== pillText) this.pill.textContent = pillText;
    this.pill.className = `pill ${s.status}`;

    const runLine = running ? s.runLine : 0;
    if (`${s.errorLine}:${runLine}` !== this.lastMarks) {
      this.errorLine = s.errorLine;
      this.runLine = runLine;
      this.renderCode();
    }

    const key = `${s.messageKind}|${s.message}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.msg.className = `msg ${s.messageKind}`;
      this.msg.textContent = s.message;
      this.msgLine = s.messageKind === 'error' || s.messageKind === 'warning' ? s.errorLine : 0;
    }

    // Serial: whole text, only when it changed.
    const text = s.serial.join('\n') + (s.serialPart ? `\n${s.serialPart}` : '');
    if (text !== this.lastSerial) {
      this.lastSerial = text;
      this.serialEl.textContent = text;
      this.panes.serial.scrollTop = this.panes.serial.scrollHeight;
    }

    const tasksKey = s.tasks.map((x) => (x.done ? 1 : 0)).join('');
    if (tasksKey !== this.lastTasks) {
      this.lastTasks = tasksKey;
      const done = s.tasks.filter((x) => x.done).length;
      this.tabBtns.tasks.textContent = `${t('code.tasks')} ${done}/${s.tasks.length}`;
      const ul = document.createElement('ul');
      ul.className = 'tasks';
      for (const task of s.tasks) {
        const li = document.createElement('li');
        if (task.done) li.className = 'done';
        li.append(el('span', 'box', task.done ? '✓' : ''), el('span', '', t(task.key)));
        ul.append(li);
      }
      this.panes.tasks.replaceChildren(ul);
    }

    this.renderPin(s.pin);
  }

  private renderPin(p: IdePin | null): void {
    const key = p ? `${p.id}|${p.mode}|${p.state}|${p.pressable}|${p.pressed}|${p.analog}` : '';
    // Analog value changes from the slider itself must not rebuild the slider while dragging.
    if (key === this.lastPinKey) {
      if (p && this.slider && document.activeElement !== this.slider) this.slider.value = String(p.value);
      return;
    }
    this.lastPinKey = key;
    this.slider = null;
    const pane = this.panes.pin;
    if (!p) {
      pane.textContent = t('code.tapPin');
      this.tabBtns.pin.textContent = 'Pin';
      return;
    }
    const firstShow = this.pinNum !== (p.num >= 0 ? p.num : -100 - p.id.length) || this.tabBtns.pin.textContent === 'Pin';
    this.pinNum = p.num >= 0 ? p.num : -100 - p.id.length;
    this.tabBtns.pin.textContent = `Pin ${p.id}`;
    const name = el('div', 'pin-name', p.id);
    const chip = el('span', 'chip', t(p.kindKey));
    chip.style.background = p.color;
    name.append(chip);
    const info = el('div', 'pin-info', t(p.infoKey));
    const state = el('div', 'pin-state');
    if (p.num < 0) state.append(el('span', '', t('code.noCode')));
    else {
      state.append(el('span', '', `${t('code.mode')}: ${p.mode}`));
      if (p.state) state.append(el('span', '', `${t('code.state')}: ${p.state}`));
      if (p.analog) {
        const slider = document.createElement('input');
        slider.type = 'range';
        slider.min = '0';
        slider.max = '1023';
        slider.value = String(p.value);
        slider.setAttribute('aria-label', `${p.id} ${t('code.value')}`);
        const out = el('span', '', `${t('code.value')}: ${p.value}`);
        const num = p.num;
        slider.addEventListener('input', () => {
          out.textContent = `${t('code.value')}: ${slider.value}`;
          this.cb.analog(num, Number(slider.value));
        });
        state.append(slider, out);
        this.slider = slider;
      }
      if (p.pressable) {
        const btn = button(p.pressed ? t('code.pressed') : t('code.press'), p.pressed ? 'run' : '');
        const num = p.num;
        const down = (e: PointerEvent) => {
          e.preventDefault();
          btn.setPointerCapture(e.pointerId);
          this.cb.press(num, true);
        };
        const up = () => this.cb.press(num, false);
        btn.addEventListener('pointerdown', down);
        btn.addEventListener('pointerup', up);
        btn.addEventListener('pointercancel', up);
        btn.addEventListener('keydown', (e) => {
          if (e.key === ' ' || e.key === 'Enter') this.cb.press(num, true);
        });
        btn.addEventListener('keyup', (e) => {
          if (e.key === ' ' || e.key === 'Enter') this.cb.press(num, false);
        });
        state.append(btn);
      }
    }
    pane.replaceChildren(name, info, state);
    if (firstShow) this.showTab('pin');
  }

  dispose(): void {
    window.clearTimeout(this.saveTimer);
    save(this.ta.value);
    this.resizeObs?.disconnect();
    this.root.remove();
    this.style.remove();
  }
}

function el(tag: 'div' | 'span', className: string, text?: string): HTMLDivElement {
  const node = document.createElement(tag) as HTMLDivElement;
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(label: string, cls: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  if (cls) b.className = cls;
  return b;
}

function load(): string | null {
  try {
    return window.localStorage.getItem(STORE_KEY);
  } catch {
    return null;
  }
}

function save(code: string): void {
  try {
    window.localStorage.setItem(STORE_KEY, code);
  } catch {
    // Private window or blocked storage: the code just isn't remembered.
  }
}
