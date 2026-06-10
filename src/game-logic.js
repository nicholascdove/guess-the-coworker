// Pure game logic. No DOM, no Firebase, no I/O. Everything here is unit-tested.

export const HINTS_PER_ROUND = 5;
export const TOTAL_ROUNDS = 3;

/**
 * Points for a single guess against the round's answer.
 * Correct guess => 6 - hintsAtGuess (hint 1 -> 5 ... hint 5 -> 1).
 * Wrong / missing / out-of-range => 0.
 */
export function pointsFor(guess, answerId) {
  if (!guess || guess.pickId == null) return 0;
  if (guess.pickId !== answerId) return 0;
  const h = guess.hintsAtGuess;
  if (typeof h !== "number" || h < 1 || h > HINTS_PER_ROUND) return 0;
  return HINTS_PER_ROUND + 1 - h;
}

/**
 * Rank players for the leaderboard: highest totalScore first,
 * ties broken alphabetically by name. Returns a new array.
 */
export function leaderboard(players) {
  return [...players].sort(
    (a, b) => b.totalScore - a.totalScore || a.name.localeCompare(b.name)
  );
}
