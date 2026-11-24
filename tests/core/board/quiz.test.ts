import { describe, expect, it } from 'vitest';
import { BOARD_QUESTIONS, BoardQuiz } from '../../../src/core/board/quiz.js';
import { BOARD_PARTS } from '../../../src/core/board/tour.js';

describe('BoardQuiz', () => {
  it('asks one question per board part', () => {
    expect(BOARD_QUESTIONS.map((q) => q.answer).sort()).toEqual([...BOARD_PARTS].sort());
    expect(new Set(BOARD_QUESTIONS.map((q) => q.id)).size).toBe(BOARD_QUESTIONS.length);
  });

  it('moves on only after the right part', () => {
    const quiz = new BoardQuiz();
    const first = quiz.current!;
    const wrong = BOARD_PARTS.find((p) => p !== first.answer)!;
    expect(quiz.answer(wrong)).toEqual({ correct: false, expected: first.answer, tapped: wrong });
    expect(quiz.current).toBe(first);
    expect(quiz.mistakes).toBe(1);
    expect(quiz.answer(first.answer)).toEqual({ correct: true, done: false });
    expect(quiz.number).toBe(2);
  });

  it('is done after the last right answer and ignores later taps', () => {
    const quiz = new BoardQuiz();
    let last;
    for (const q of BOARD_QUESTIONS) last = quiz.answer(q.answer);
    expect(last).toEqual({ correct: true, done: true });
    expect(quiz.done).toBe(true);
    expect(quiz.current).toBeNull();
    expect(quiz.number).toBe(BOARD_QUESTIONS.length);
    expect(quiz.answer('chip')).toEqual({ correct: false, finished: true });
    expect(quiz.mistakes).toBe(0);
  });
});
