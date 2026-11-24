/**
 * Level 6, "Code the board": the task list and the example sketches.
 * A task is done once the simulator's stats (or the pin tour) show it. Pure.
 */
import { MISTAKE, type MistakeCode } from '../events.js';
import type { ErrCode } from './lang.js';
import { LED_PIN } from './pins.js';
import type { PinTour } from './pins.js';
import type { RunErrCode, SimStats, WarnCode } from './sim.js';

/** Learning-event mistake code for a compile error, runtime error or warning (null = not a mistake). */
export function mistakeFor(code: ErrCode | RunErrCode | WarnCode): MistakeCode<'code'> | null {
  switch (code) {
    case 'UNDECLARED':
    case 'UNKNOWN_FUNCTION':
      return MISTAKE.CODE_UNDECLARED;
    case 'NO_SETUP':
    case 'NO_LOOP':
      return MISTAKE.CODE_NO_SETUP_LOOP;
    case 'PIN_NOT_OUTPUT':
      return MISTAKE.PIN_NOT_OUTPUT;
    case 'PIN_NOT_PWM':
      return MISTAKE.PIN_NOT_PWM;
    case 'PIN_INVALID':
      return MISTAKE.PIN_INVALID;
    case 'ARRAY_BOUNDS':
    case 'DIV_ZERO':
    case 'TOO_DEEP':
      return MISTAKE.CODE_RUNTIME;
    case 'SERIAL_NOT_BEGUN':
      return null;
    default:
      return MISTAKE.CODE_SYNTAX;
  }
}

export const CODE_TASKS = ['pins', 'blink', 'three', 'fade', 'sensor', 'button'] as const;
export type CodeTask = (typeof CODE_TASKS)[number];

/** Is this task done, given the pin tour and the current run's stats? */
export function taskDone(task: CodeTask, tour: PinTour, s: SimStats): boolean {
  switch (task) {
    case 'pins':
      return tour.done;
    case 'blink':
      // On, off, on, off: at least two full blinks of the built-in LED.
      return s.toggles[LED_PIN] >= 4;
    case 'three':
      return s.maxHigh >= 3;
    case 'fade':
      return s.pwmLevels.some((levels) => levels.size >= 5);
    case 'sensor':
      return s.analogReads > 0 && s.printsAfterRead > 0;
    case 'button':
      return s.pressedReads > 0 && s.toggles.some((n) => n >= 2);
  }
}

/** Tracks which tasks are done across runs (a task stays done). */
export class TaskList {
  private done = new Set<CodeTask>();

  /** Check every task; returns the ones that became done just now. */
  update(tour: PinTour, stats: SimStats): CodeTask[] {
    const fresh: CodeTask[] = [];
    for (const t of CODE_TASKS) {
      if (!this.done.has(t) && taskDone(t, tour, stats)) {
        this.done.add(t);
        fresh.push(t);
      }
    }
    return fresh;
  }

  has(t: CodeTask): boolean {
    return this.done.has(t);
  }

  get count(): number {
    return this.done.size;
  }

  get allDone(): boolean {
    return this.done.size === CODE_TASKS.length;
  }
}

export interface Example {
  /** i18n key suffix: code.ex.<id> */
  id: string;
  code: string;
}

/** Starter sketch: the empty frame every sketch needs. */
export const STARTER = `// Your code. Press RUN.
void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
}
`;

export const EXAMPLES: readonly Example[] = [
  {
    id: 'blink',
    code: `// Blink: the built-in LED (D13)
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  delay(500);
}
`,
  },
  {
    id: 'traffic',
    code: `// Traffic light on D2, D3, D4
int red = 2;
int yellow = 3;
int green = 4;

void setup() {
  pinMode(red, OUTPUT);
  pinMode(yellow, OUTPUT);
  pinMode(green, OUTPUT);
}

void loop() {
  digitalWrite(red, HIGH);
  delay(2000);
  digitalWrite(red, LOW);
  digitalWrite(green, HIGH);
  delay(2000);
  digitalWrite(green, LOW);
  digitalWrite(yellow, HIGH);
  delay(700);
  digitalWrite(yellow, LOW);
}
`,
  },
  {
    id: 'chaser',
    code: `// LED chaser on D2..D7
int leds[] = {2, 3, 4, 5, 6, 7};

void setup() {
  for (int i = 0; i < 6; i++) {
    pinMode(leds[i], OUTPUT);
  }
}

void loop() {
  for (int i = 0; i < 6; i++) {
    digitalWrite(leds[i], HIGH);
    delay(120);
    digitalWrite(leds[i], LOW);
  }
}
`,
  },
  {
    id: 'fade',
    code: `// Fade: PWM on D9 (pins with ~)
int brightness = 0;
int step = 5;

void setup() {
  pinMode(9, OUTPUT);
}

void loop() {
  analogWrite(9, brightness);
  brightness = brightness + step;
  if (brightness <= 0 || brightness >= 255) {
    step = -step;
  }
  delay(30);
}
`,
  },
  {
    id: 'sensor',
    code: `// Light sensor on A0 -> Serial
void setup() {
  Serial.begin(9600);
}

void loop() {
  int light = analogRead(A0);
  Serial.print("Light: ");
  Serial.println(light);
  delay(500);
}
`,
  },
  {
    id: 'button',
    code: `// Button on D2 turns on the LED
void setup() {
  pinMode(2, INPUT_PULLUP);
  pinMode(13, OUTPUT);
}

void loop() {
  if (digitalRead(2) == LOW) {
    digitalWrite(13, HIGH);
  } else {
    digitalWrite(13, LOW);
  }
}
`,
  },
  {
    id: 'nightlight',
    code: `// Night light: dark on A0 -> LED on D13
int threshold = 300;

void setup() {
  pinMode(13, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int light = analogRead(A0);
  Serial.println(light);
  if (light < threshold) {
    digitalWrite(13, HIGH);
  } else {
    digitalWrite(13, LOW);
  }
  delay(200);
}
`,
  },
];
