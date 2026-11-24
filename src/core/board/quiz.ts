/**
 * Level 5 part 2, "Find the part": each question names a job; the student taps
 * the board part that does it. A wrong tap is a WRONG_PART mistake and the
 * question stays until answered. Pure.
 */
import type { BoardPart } from './tour.js';

export interface BoardQuestion {
  /** i18n key suffix: board.q.<id> */
  id: string;
  answer: BoardPart;
}

/** One question per part, in teaching order (job first, then where it plugs in). */
export const BOARD_QUESTIONS: readonly BoardQuestion[] = [
  { id: 'brain', answer: 'chip' },
  { id: 'upload', answer: 'usb' },
  { id: 'battery', answer: 'power_jack' },
  { id: 'led', answer: 'digital_pins' },
  { id: 'light', answer: 'analog_pins' },
  { id: 'ground', answer: 'power_pins' },
];

export type QuizResult =
  | { correct: true; done: boolean }
  | { correct: false; expected: BoardPart; tapped: BoardPart }
  | { correct: false; finished: true };

export class BoardQuiz {
  private index = 0;
  mistakes = 0;

  constructor(private readonly questions: readonly BoardQuestion[] = BOARD_QUESTIONS) {}

  get current(): BoardQuestion | null {
    return this.questions[this.index] ?? null;
  }

  get number(): number {
    return Math.min(this.index + 1, this.questions.length);
  }

  get total(): number {
    return this.questions.length;
  }

  get done(): boolean {
    return this.index >= this.questions.length;
  }

  answer(part: BoardPart): QuizResult {
    const q = this.current;
    if (q == null) return { correct: false, finished: true };
    if (part !== q.answer) {
      this.mistakes++;
      return { correct: false, expected: q.answer, tapped: part };
    }
    this.index++;
    return { correct: true, done: this.done };
  }
}
