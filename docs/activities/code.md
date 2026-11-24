# Level 6: Code the board (`code`)

**Goal:** students learn every pin on a microcontroller board and write their first board programs:
`setup()`/`loop()`, `pinMode`, `digitalWrite`, `digitalRead`, `analogRead`, `analogWrite` (PWM), `delay`, `Serial`.
Simplified simulation (said on screen): no electrical limits, LEDs appear on any OUTPUT pin, time is simulated.

## What the student sees
- **The board** (0.46 m wide, bigger than Level 5). All 32 header pins have a coloured cap:
  blue digital, purple PWM (~), green analog, red power, grey GND, yellow special. Pin names are printed on
  strips beside the headers. An LED bulb appears over every OUTPUT pin and glows with its level (PWM = dimmer).
  The built-in "L" LED follows D13, "TX" flashes on each Serial line, "ON" is lit while a program runs.
- **Tap a pin** (point + pinch / click / tap): a tag over the pin shows its name and live state, the IDE (or the
  headset panel) shows its kind, job, mode and state. **Tap the same pin again** while a program runs:
  an analog pin steps its input value (0, 256, 512, 768, 1023: a knob or light sensor), an INPUT pin
  presses / releases its button (INPUT_PULLUP reads LOW when pressed).
- **Browser mode IDE** (side panel; bottom sheet on phones/portrait): code editor with line numbers and colours,
  RUN (Ctrl+Enter) / STOP, examples, the running line marked, errors marked on their line with a plain message
  (tap the message to jump to it), tabs for Tasks, Pin (with an analog slider and a HOLD BUTTON) and the Serial
  monitor. Code is remembered on this device.
- **Headset** (hands only, no typing): the game panel stands right of the board with the example picker
  (◀ ▶), a code listing that follows the running line, RUN / STOP, status, the last Serial lines and the next task.

## Tasks (all six complete the level; the sketch keeps running)
| Task | Done when |
| --- | --- |
| `pins` | One pin of each kind tapped: digital, PWM, analog, power, GND |
| `blink` | D13 (OUTPUT) changes HIGH/LOW 4 times |
| `three` | 3 OUTPUT pins HIGH at the same moment |
| `fade` | 5 different analogWrite levels on one PWM pin |
| `sensor` | analogRead, then a finished Serial line |
| `button` | digitalRead while a button is pressed, and an output pin toggled twice |

Stars: `mistakeStars(failed runs)` (compile errors + runtime stops): 0 = 3, <= 2 = 2, else 1.

## Language (src/core/code/lang.ts)
Types int/long/byte/char/short (32-bit int), float/double, bool/boolean, `const`, `unsigned`; 1-D arrays with
`{...}` initialisers; `#define NAME value`; `#include` ignored; if/else, for, while, do-while, break, continue,
return; user functions with parameters; `+ - * / % == != < > <= >= && || ! & | ^ ~ << >> ?:`, `= += -= ...`,
`++ --`, casts `(int)x` / `int(x)`. Built-ins: pinMode, digitalWrite, digitalRead, analogRead, analogWrite,
delay, delayMicroseconds, millis, micros, random, randomSeed, map, constrain, min, max, abs, sqrt, pow, sin, cos,
tone, noTone, Serial.begin/print/println/available. Constants HIGH LOW INPUT OUTPUT INPUT_PULLUP LED_BUILTIN
A0..A5 true false PI DEC HEX BIN OCT. Not supported (says so): String, struct/class/enum, switch, prototypes.
A busy loop can't freeze the app: the simulator runs a work budget per frame.

## Events
- `activity_started` on open; `action` `pin_<label>`, `run`, `stop`, `example_<id>`, `task_<task>`.
- `mistake` (codes in mistake-codes.md): `CODE_SYNTAX`, `CODE_UNDECLARED`, `CODE_NO_SETUP_LOOP` on RUN;
  `PIN_NOT_OUTPUT`, `PIN_NOT_PWM` (warnings, once per pin per run); `PIN_INVALID`, `CODE_RUNTIME` (program stops).
  Detail: line, error code and values.
- `activity_completed` when all six tasks are done.

## Code
Rules: `src/core/code/` (`pins.ts`, `lang.ts`, `sim.ts`, `tasks.ts`; tests in `tests/core/code/`).
Renderer: `src/code.ts` (board, pins, LEDs, headset panel), `src/web/code-ide.ts` (browser IDE).
Model: the Level 5 board (`public/models/microcontroller-board.glb`, CC-BY-4.0, credit in README).
