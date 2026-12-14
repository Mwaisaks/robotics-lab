import { describe, expect, it, vi } from 'vitest';
import { createScreenHistory, isGhostClick, screenOf, type HistoryLike } from '../../src/shell/screen-history.js';

/** A small in-memory browser history: go() fires popstate later, like a browser. */
function fakeHistory() {
  const entries: unknown[] = [{ fromApp: 1 }];
  let index = 0;
  const pops: unknown[] = [];
  const h: HistoryLike = {
    get state() {
      return entries[index];
    },
    pushState(data) {
      entries.splice(index + 1);
      entries.push(data);
      index++;
    },
    replaceState(data) {
      entries[index] = data;
    },
    go(delta) {
      index = Math.max(0, Math.min(entries.length - 1, index + delta));
      pops.push(entries[index]);
    },
  };
  /** User presses BACK / FORWARD. */
  const press = (delta: -1 | 1) => {
    index += delta;
    pops.push(entries[index]);
  };
  return { h, entries, pops, press, index: () => index };
}

function setup() {
  const f = fakeHistory();
  const toMenu = vi.fn();
  const toStart = vi.fn();
  const s = createScreenHistory(f.h, { toMenu, toStart });
  /** Deliver queued popstate events (the browser does this after go()). */
  const deliver = () => {
    while (f.pops.length) s.onPop(f.pops.shift());
  };
  return { ...f, s, toMenu, toStart, deliver };
}

describe('screen history (F3)', () => {
  it('pushes one entry per screen going deeper, keeping the first entry', () => {
    const { s, entries } = setup();
    s.show('menu');
    s.show('level');
    expect(entries.map(screenOf)).toEqual(['start', 'menu', 'level']);
    expect(entries[0]).toMatchObject({ fromApp: 1 }); // existing state kept
  });

  it('BACK from a level opens the menu, BACK again the start screen', () => {
    const { s, press, deliver, toMenu, toStart } = setup();
    s.show('menu');
    s.show('level');
    press(-1);
    deliver();
    expect(toMenu).toHaveBeenCalledTimes(1);
    expect(s.current()).toBe('menu');
    s.show('menu'); // the app's toMenu reports back: no new entry
    press(-1);
    deliver();
    expect(toStart).toHaveBeenCalledTimes(1);
    expect(s.current()).toBe('start');
  });

  it('never leaves the site: on the start screen there is no app entry behind', () => {
    const { s, press, deliver, index } = setup();
    s.show('menu');
    press(-1);
    deliver();
    expect(index()).toBe(0); // the next BACK leaves, as on any site's first page
  });

  it('in-app MENU and EXIT step history back without running the handlers again', () => {
    const { s, deliver, toMenu, toStart, index } = setup();
    s.show('menu');
    s.show('level');
    s.show('menu'); // MENU button in a level
    deliver();
    expect(index()).toBe(1);
    s.show('start'); // EXIT
    deliver();
    expect(index()).toBe(0);
    expect(toMenu).not.toHaveBeenCalled();
    expect(toStart).not.toHaveBeenCalled();
  });

  it('level to level (NEXT LEVEL) adds no entry', () => {
    const { s, entries } = setup();
    s.show('menu');
    s.show('level');
    s.show('level');
    expect(entries).toHaveLength(3);
  });

  it('FORWARD into a screen it cannot rebuild steps back again', () => {
    const { s, press, deliver, toMenu, index } = setup();
    s.show('menu');
    s.show('level');
    press(-1);
    deliver();
    s.show('menu');
    press(1); // FORWARD to the old level entry
    deliver();
    expect(index()).toBe(1);
    expect(s.current()).toBe('menu');
    expect(toMenu).toHaveBeenCalledTimes(1);
  });

  it('reads unknown states as the start screen', () => {
    expect(screenOf(null)).toBe('start');
    expect(screenOf({ other: 1 })).toBe('start');
    expect(screenOf({ roboticsLabScreen: 'level' })).toBe('level');
  });
});

describe('ghost click guard (F2)', () => {
  it('ignores clicks for 600 ms after the start screen appears', () => {
    expect(isGhostClick(1000, 900)).toBe(true);
    expect(isGhostClick(1599, 1000)).toBe(true);
    expect(isGhostClick(1600, 1000)).toBe(false);
    expect(isGhostClick(5, -Infinity)).toBe(false); // never shown by EXIT: first visit
  });
});
