# Level 5: Meet the board (`board`)

**Goal:** students learn the main parts of a microcontroller board before they wire one (Level 4).
Simplified model: a real-looking board (logo removed), six parts only. Works in the headset (point + pinch) and
in browser mode (click or tap).

## Steps
1. **Explore.** Six glowing dots sit on the board. Tapping a dot frames that part and shows its name and job.
   NEXT appears once all six have been seen.
2. **Quiz.** A question names a job; the student taps the part that does it. A wrong tap is `WRONG_PART`
   (the part flashes red, Robo gives a hint) and the question stays. Six questions, one per part.

| Part | Name (en / sw) | Job | Quiz question |
| --- | --- | --- | --- |
| `usb` | USB port / Mlango wa USB | Loads your program. Gives power. | Plug in a computer here |
| `power_jack` | Power jack / Tundu la umeme | Battery power, no computer needed. | Plug a battery in here |
| `chip` | Microcontroller chip / Chipu ya kidhibiti | The brain. Runs your program. | Where does your program run? |
| `digital_pins` | Digital pins / Pini za dijitali | ON or OFF. LEDs, buttons, sensors. | Turn an LED on or off |
| `analog_pins` | Analog pins / Pini za analogi | Read values like light or heat. | Read a light sensor value |
| `power_pins` | Power pins / Pini za umeme | 5V and GND feed your parts. | Find 5V and GND |

## Events
- `activity_started` on open; `action` `view_<part>`, `next`, `answer_<part>`.
- `mistake` `WRONG_PART` (detail: question id, tapped part, wanted part).
- `activity_completed` after the sixth correct answer. Stars: `mistakeStars` (0 mistakes = 3, <= 2 = 2, else 1).

## Code
Rules: `src/core/board/tour.ts`, `src/core/board/quiz.ts` (tests in `tests/core/board/`).
Renderer: `src/board.ts`. Model: `public/models/microcontroller-board.glb`
(CC-BY-4.0, "Arduino Uno" by kakaeka on Sketchfab, logo painted over; credit in README).
