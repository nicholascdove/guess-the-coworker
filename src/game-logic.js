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

/**
 * Validate the admin's local game definition.
 * Returns { valid: boolean, errors: string[] }.
 */
export function validateGameDefinition(def) {
  const errors = [];
  const roster = Array.isArray(def?.roster) ? def.roster : [];
  const rounds = Array.isArray(def?.rounds) ? def.rounds : [];

  if (roster.length < 2) {
    errors.push("Roster needs at least 2 people.");
  }
  if (roster.some((p) => !p || typeof p.name !== "string" || p.name.trim() === "")) {
    errors.push("Every roster entry needs a non-empty name.");
  }

  const rosterIds = new Set(
    roster.map((p) => p?.id).filter((id) => id !== undefined)
  );

  if (rounds.length !== TOTAL_ROUNDS) {
    errors.push(`Game needs exactly ${TOTAL_ROUNDS} rounds.`);
  }
  rounds.forEach((round, i) => {
    const hints = Array.isArray(round?.hints) ? round.hints : [];
    if (hints.length !== HINTS_PER_ROUND ||
        hints.some((h) => typeof h !== "string" || h.trim() === "")) {
      errors.push(`Round ${i + 1} needs ${HINTS_PER_ROUND} non-empty hints.`);
    }
    if (!rosterIds.has(round?.answerId)) {
      errors.push(`Round ${i + 1} answer must be a roster member.`);
    }
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Status to set after revealing round `currentRound` (0-based).
 * The last round transitions the game to "finished".
 */
export function nextStatusAfterReveal(currentRound) {
  return currentRound + 1 >= TOTAL_ROUNDS ? "finished" : "round_reveal";
}

/** Roster name for an id, or "Unknown" if not found. */
export function nameById(roster, id) {
  const list = Array.isArray(roster) ? roster : [];
  const found = list.find((p) => p?.id === id);
  return found ? found.name : "Unknown";
}
