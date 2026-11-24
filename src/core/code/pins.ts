/**
 * Level 6, "Code the board": every header pin on the simplified board.
 * Numbering follows the board's language: D0..D13 = 0..13, A0..A5 = 14..19.
 * Power and ground pins have no number (they can't be used in code). Pure.
 */

export type PinKind = 'digital' | 'pwm' | 'analog' | 'power' | 'gnd' | 'other';

/** Which header the pin sits in (renderer uses this for placement). */
export type Header = 'top10' | 'top8' | 'power' | 'analog';

export interface PinDef {
  /** Unique id, also the label printed next to the pin. */
  id: string;
  kind: PinKind;
  /** Number used in code (pinMode(13, OUTPUT)), or -1 for power/ground. */
  num: number;
  header: Header;
  /** Index in its header, left to right with the USB port on the left. */
  slot: number;
  /** i18n key suffix for the pin's job (code.pin.<info>). */
  info: string;
}

/** Pins that can make a PWM (analogWrite) signal. */
export const PWM_PINS: readonly number[] = [3, 5, 6, 9, 10, 11];
/** The built-in LED "L" is wired to D13. */
export const LED_PIN = 13;
export const PIN_COUNT = 20;

function digital(n: number, header: Header, slot: number): PinDef {
  const pwm = PWM_PINS.includes(n);
  const info = n === 0 ? 'rx' : n === 1 ? 'tx' : n === LED_PIN ? 'd13' : pwm ? 'pwm' : 'digital';
  return { id: `D${n}`, kind: pwm ? 'pwm' : 'digital', num: n, header, slot, info };
}

function special(id: string, kind: PinKind, header: Header, slot: number, info: string): PinDef {
  return { id, kind, num: -1, header, slot, info };
}

/** All header pins, in header order. */
export const PINS: readonly PinDef[] = [
  // Top 10-pin header: SCL SDA AREF GND D13..D8
  special('SCL', 'other', 'top10', 0, 'scl'),
  special('SDA', 'other', 'top10', 1, 'sda'),
  special('AREF', 'other', 'top10', 2, 'aref'),
  special('GND', 'gnd', 'top10', 3, 'gnd'),
  ...[13, 12, 11, 10, 9, 8].map((n, i) => digital(n, 'top10', 4 + i)),
  // Top 8-pin header: D7..D0
  ...[7, 6, 5, 4, 3, 2, 1, 0].map((n, i) => digital(n, 'top8', i)),
  // Bottom power header: NC IOREF RESET 3V3 5V GND GND VIN
  special('NC', 'other', 'power', 0, 'nc'),
  special('IOREF', 'power', 'power', 1, 'ioref'),
  special('RESET', 'other', 'power', 2, 'reset'),
  special('3V3', 'power', 'power', 3, 'v3'),
  special('5V', 'power', 'power', 4, 'v5'),
  { ...special('GND', 'gnd', 'power', 5, 'gnd'), id: 'GND ' },
  { ...special('GND', 'gnd', 'power', 6, 'gnd'), id: 'GND  ' },
  special('VIN', 'power', 'power', 7, 'vin'),
  // Bottom analog header: A0..A5
  ...[0, 1, 2, 3, 4, 5].map(
    (i): PinDef => ({
      id: `A${i}`,
      kind: 'analog',
      num: 14 + i,
      header: 'analog',
      slot: i,
      info: i === 4 ? 'a4' : i === 5 ? 'a5' : 'analog',
    }),
  ),
];

/** Label printed on the board (the duplicate GND ids carry trailing spaces to stay unique). */
export function pinLabel(p: PinDef): string {
  return p.id.trim();
}

/** Pin name in messages: 13 -> "D13", 14 -> "A0". */
export function pinName(num: number): string {
  if (num >= 14 && num < PIN_COUNT) return `A${num - 14}`;
  return `D${num}`;
}

/** The kinds a student must tap in the pin tour, in teaching order. */
export const TOUR_KINDS: readonly PinKind[] = ['digital', 'pwm', 'analog', 'power', 'gnd'];

/** Pin tour: tap at least one pin of every kind. */
export class PinTour {
  private seen = new Set<PinKind>();
  selected: PinDef | null = null;

  /** Select a pin. Returns true the first time its kind is seen. */
  view(pin: PinDef): boolean {
    this.selected = pin;
    if (!TOUR_KINDS.includes(pin.kind) || this.seen.has(pin.kind)) return false;
    this.seen.add(pin.kind);
    return true;
  }

  has(kind: PinKind): boolean {
    return this.seen.has(kind);
  }

  get seenCount(): number {
    return this.seen.size;
  }

  get done(): boolean {
    return this.seen.size === TOUR_KINDS.length;
  }
}
