/**
 * What each mistake reveals: the concept behind it (understanding beyond right
 * answers). Robo's hint card names it, and the teacher dashboard counts how many
 * students hit each concept ("Concepts to reteach").
 * Mapped per activity, because LED_REVERSED and SHORT_CIRCUIT occur in Level 3 and
 * Level 4. tests/core/concepts.test.ts checks every code has a concept.
 * Kiswahili names need the native-speaker check (#17). Pure TypeScript.
 */
import type { ActivityId, MistakeCode } from './events.js';

export type ConceptId =
  | 'classification'
  | 'workspace'
  | 'safe_handling'
  | 'sequencing'
  | 'path_planning'
  | 'direction'
  | 'loops'
  | 'programs'
  | 'closed_circuit'
  | 'polarity'
  | 'current_limiting'
  | 'short_circuit'
  | 'switches'
  | 'subsystems'
  | 'output_pins'
  | 'ground'
  | 'sensors'
  | 'conditions'
  | 'joint_limits';

export type Lang = 'en' | 'sw';

export const CONCEPT_NAMES: Record<ConceptId, Record<Lang, string>> = {
  classification: { en: 'Sorting by features', sw: 'Kupanga kwa sifa' },
  workspace: { en: 'Robot workspace', sw: 'Eneo la kufikia la roboti' },
  safe_handling: { en: 'Safe handling', sw: 'Kushika vifaa kwa usalama' },
  sequencing: { en: 'Sequencing and counting', sw: 'Mfuatano na kuhesabu' },
  path_planning: { en: 'Path planning', sw: 'Kupanga njia' },
  direction: { en: "Direction from the robot's view", sw: 'Uelekeo kwa mtazamo wa roboti' },
  loops: { en: 'Loops', sw: 'Vitanzi (kurudia)' },
  programs: { en: 'Programs are instructions', sw: 'Programu ni maagizo' },
  closed_circuit: { en: 'Closed circuits', sw: 'Saketi iliyofungwa' },
  polarity: { en: 'Polarity', sw: 'Ncha chanya na hasi' },
  current_limiting: { en: 'Current limiting', sw: 'Kudhibiti mkondo wa umeme' },
  short_circuit: { en: 'Short circuits', sw: 'Saketi fupi' },
  switches: { en: 'Switches', sw: 'Swichi' },
  subsystems: { en: 'Robot subsystems', sw: 'Mifumo midogo ya roboti' },
  output_pins: { en: 'Output pins', sw: 'Pini za kutoa' },
  ground: { en: 'Ground and the return path', sw: 'GND na njia ya kurudi' },
  sensors: { en: 'Sensor wiring', sw: 'Kuunganisha kihisi' },
  conditions: { en: 'Conditions (IF / ELSE)', sw: 'Masharti (IF / ELSE)' },
  joint_limits: { en: 'Joint limits', sw: 'Mipaka ya viungo' },
};

/** Every activity's every mistake code -> concept. The type makes a missing code a compile error. */
export const MISTAKE_CONCEPTS: { [A in ActivityId]: Record<MistakeCode<A>, ConceptId> } = {
  sort: { WRONG_BIN: 'classification', OUT_OF_REACH: 'workspace', DROPPED_OFF_TABLE: 'safe_handling' },
  program: {
    HIT_WALL: 'sequencing',
    MISSED_GOAL: 'sequencing',
    HIT_OBSTACLE: 'path_planning',
    WRONG_TURN: 'direction',
    TOO_MANY_BLOCKS: 'loops',
    EMPTY_PROGRAM: 'programs',
  },
  circuit: {
    OPEN_LOOP: 'closed_circuit',
    LED_NOT_IN_LOOP: 'closed_circuit',
    LED_REVERSED: 'polarity',
    NO_RESISTOR: 'current_limiting',
    SHORT_CIRCUIT: 'short_circuit',
    SWITCH_NOT_IN_LOOP: 'switches',
    SWITCH_OFF: 'switches',
  },
  build: { WRONG_SLOT: 'subsystems' },
  micro: {
    LED_WRONG_PIN: 'output_pins',
    LED_REVERSED: 'polarity',
    NO_GND: 'ground',
    SENSOR_MISWIRED: 'sensors',
    SHORT_CIRCUIT: 'short_circuit',
    PROGRAM_INCOMPLETE: 'conditions',
    LOGIC_REVERSED: 'conditions',
  },
  arm: { TARGET_UNREACHABLE: 'workspace', JOINT_LIMIT: 'joint_limits' },
};

/** The concept a mistake reveals, or undefined for an unknown activity/code. */
export function conceptOf(activity: string, code: string): ConceptId | undefined {
  if (!Object.prototype.hasOwnProperty.call(MISTAKE_CONCEPTS, activity)) return undefined;
  const codes = MISTAKE_CONCEPTS[activity as ActivityId] as Record<string, ConceptId>;
  return Object.prototype.hasOwnProperty.call(codes, code) ? codes[code] : undefined;
}

export function conceptName(id: ConceptId, lang: Lang = 'en'): string {
  return CONCEPT_NAMES[id][lang] ?? CONCEPT_NAMES[id].en;
}
