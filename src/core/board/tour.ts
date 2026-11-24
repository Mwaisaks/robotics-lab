/**
 * Level 5 part 1, "Meet the board": tap each part of the microcontroller board
 * to learn its name and job. NEXT unlocks once every part has been seen. Pure.
 */

export const BOARD_PARTS = ['usb', 'power_jack', 'chip', 'digital_pins', 'analog_pins', 'power_pins'] as const;
export type BoardPart = (typeof BOARD_PARTS)[number];

export class BoardTour {
  private seen = new Set<BoardPart>();
  current: BoardPart | null = null;

  /** Select a part. Returns true the first time this part is seen. */
  view(part: BoardPart): boolean {
    this.current = part;
    if (this.seen.has(part)) return false;
    this.seen.add(part);
    return true;
  }

  has(part: BoardPart): boolean {
    return this.seen.has(part);
  }

  get seenCount(): number {
    return this.seen.size;
  }

  get done(): boolean {
    return this.seen.size === BOARD_PARTS.length;
  }
}
