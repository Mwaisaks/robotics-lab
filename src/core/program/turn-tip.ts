/**
 * Level 2 turns are turn-in-place (as on a real two-wheel robot): TURN changes the
 * direction, only FORWARD/BACK move. A one-time tip explains it the first time a
 * player adds a TURN block (phone test F5). Pure.
 */
export function shouldShowTurnTip(alreadyShown: boolean, cmd: string): boolean {
  return !alreadyShown && (cmd === 'left' || cmd === 'right');
}
