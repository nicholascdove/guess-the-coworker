import {
  doc, collection, onSnapshot, getDoc, getDocs,
  setDoc, updateDoc, writeBatch, arrayUnion,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { db } from "./firebase.js";

const GAME_DOC = doc(db, "games", "current");
const playersCol = collection(db, "games", "current", "players");
const playerDoc = (playerId) => doc(db, "games", "current", "players", playerId);

/** Subscribe to the game document. cb receives the data object or null. */
export function subscribeGame(cb) {
  return onSnapshot(GAME_DOC, (snap) => cb(snap.exists() ? snap.data() : null));
}

/** Subscribe to all players. cb receives an array of { playerId, ...data }. */
export function subscribePlayers(cb) {
  return onSnapshot(playersCol, (snap) =>
    cb(snap.docs.map((d) => ({ playerId: d.id, ...d.data() })))
  );
}

/** One-shot read of all players. */
export async function getPlayersOnce() {
  const snap = await getDocs(playersCol);
  return snap.docs.map((d) => ({ playerId: d.id, ...d.data() }));
}

/** Merge a partial update into the game document. */
export async function writeGame(partial) {
  await setDoc(GAME_DOC, partial, { merge: true });
}

/** One-shot read of the game document (or null). */
export async function readGame() {
  const snap = await getDoc(GAME_DOC);
  return snap.exists() ? snap.data() : null;
}

/**
 * Create the player document if it doesn't exist (initial score 0, no guesses).
 * If it already exists, only update the name — never resets an existing score
 * or guesses. Safe to call repeatedly (idempotent re-registration).
 */
export async function joinPlayer(playerId, name) {
  const ref = playerDoc(playerId);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    await updateDoc(ref, { name });
  } else {
    await setDoc(ref, { name, totalScore: 0, roundGuesses: {} });
  }
}

/** Lock in a guess for a round. Stored under roundGuesses.<roundIndex>. */
export async function submitGuess(playerId, roundIndex, guess) {
  await updateDoc(playerDoc(playerId), {
    [`roundGuesses.${roundIndex}`]: guess,
  });
}

/**
 * Apply scoring for a round: set each player's new totalScore and record the
 * round in scoredRounds (idempotency marker). `updates` is
 * [{ playerId, newTotal }]. Done as one atomic batch.
 */
export async function applyScores(updates, roundIndex) {
  const batch = writeBatch(db);
  for (const u of updates) {
    batch.update(playerDoc(u.playerId), { totalScore: u.newTotal });
  }
  batch.set(GAME_DOC, { scoredRounds: arrayUnion(roundIndex) }, { merge: true });
  await batch.commit();
}

/**
 * Delete all players and reset the game document to idle.
 * Note: this is two independent writes (batch-delete players, then reset the
 * game doc) — Firestore can't atomically combine a dynamic-size delete with a
 * separate doc write. If one half fails the other still applies; acceptable for
 * a manual admin reset.
 */
export async function resetGame() {
  const snap = await getDocs(playersCol);
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  await setDoc(GAME_DOC, {
    status: "idle",
    roster: [],
    totalRounds: 3,
    currentRound: -1,
    revealedHints: [],
    roundRevealed: false,
    revealedAnswerId: null,
    scoredRounds: [],
  });
}
