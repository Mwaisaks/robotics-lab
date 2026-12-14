/**
 * Level 2 turns are turn-in-place (as on a real two-wheel robot): TURN changes the
 * direction, only FORWARD/BACK move. A one-time tip explains it the first time a
 * player adds a TURN block (phone test F5). Pure.
 */
export function shouldShowTurnTip(alreadyShown: boolean, cmd: string): boolean {
  return !alreadyShown && (cmd === 'left' || cmd === 'right');
}

/**
 * TURN button look. Browser mode (phones): a big rotate arrow (its line scales with
 * it, so it reads bolder) plus L / R, same in both languages because KUSHOTO / KULIA
 * don't fit; the word TURN doesn't fit beside the big arrow either, so it shows only
 * in the headset (unchanged there). The one-time tip still teaches the word.
 */
export function turnButtonStyle(web: boolean): { big: boolean } {
  return { big: web };
}
