import { describe, expect, it } from 'vitest';
import { BOARD_PARTS, BoardTour } from '../../../src/core/board/tour.js';

describe('BoardTour', () => {
  it('starts with nothing seen', () => {
    const tour = new BoardTour();
    expect(tour.seenCount).toBe(0);
    expect(tour.current).toBeNull();
    expect(tour.done).toBe(false);
  });

  it('counts each part once and remembers the current one', () => {
    const tour = new BoardTour();
    expect(tour.view('usb')).toBe(true);
    expect(tour.view('usb')).toBe(false);
    expect(tour.view('chip')).toBe(true);
    expect(tour.seenCount).toBe(2);
    expect(tour.current).toBe('chip');
    expect(tour.has('usb')).toBe(true);
    expect(tour.has('analog_pins')).toBe(false);
  });

  it('is done only after every part is seen', () => {
    const tour = new BoardTour();
    for (const part of BOARD_PARTS.slice(0, -1)) tour.view(part);
    expect(tour.done).toBe(false);
    tour.view(BOARD_PARTS[BOARD_PARTS.length - 1]);
    expect(tour.done).toBe(true);
  });
});
