import { subscribeGame, subscribePlayers, joinPlayer, submitGuess } from "./store.js";
import { leaderboard, nameById, HINTS_PER_ROUND } from "./game-logic.js";

const LS_ID = "gtc_playerId";
const LS_NAME = "gtc_playerName";

const state = {
  root: null,
  playerId: localStorage.getItem(LS_ID) || null,
  name: localStorage.getItem(LS_NAME) || null,
  game: null,
  me: null,        // my player doc, from the players subscription
  players: [],
};

export function startPlayer(root) {
  state.root = root;
  subscribeGame((g) => { state.game = g; ensureRegistered(); render(); });
  subscribePlayers((list) => {
    state.players = list;
    state.me = list.find((p) => p.playerId === state.playerId) || null;
    ensureRegistered();
    render();
  });
  render();
}

let registering = false;
/**
 * If we have a saved identity but our player doc is gone (e.g. the admin reset
 * the game) and a NEW lobby has opened, re-create our doc so guesses work and we
 * appear on the leaderboard. Only fires at "lobby"; joinPlayer is idempotent and
 * never resets an existing score (see store.js), so this is safe.
 */
async function ensureRegistered() {
  if (registering) return;
  if (state.playerId && state.name && state.game?.status === "lobby" && !state.me) {
    registering = true;
    try { await joinPlayer(state.playerId, state.name); }
    finally { registering = false; }
  }
}

function render() {
  if (!state.playerId || !state.name) return renderJoin();
  const g = state.game;
  if (!g || g.status === "idle" || g.status === "lobby") return renderWaiting();
  if (g.status === "in_round") return renderRound();
  if (g.status === "round_reveal" || g.status === "finished") return renderReveal();
  return renderWaiting();
}

function renderJoin() {
  state.root.innerHTML = `
    <div class="card">
      <h2>Join the game</h2>
      <label for="name">Your name</label>
      <input id="name" placeholder="e.g. Sam" maxlength="40" />
      <div class="row" style="margin-top:12px">
        <button id="joinBtn">Join</button>
      </div>
    </div>`;
  const input = state.root.querySelector("#name");
  const btn = state.root.querySelector("#joinBtn");
  const join = async () => {
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    btn.disabled = true;
    const id = state.playerId || crypto.randomUUID();
    try {
      await joinPlayer(id, name);
    } catch (err) {
      btn.disabled = false;
      alert("Couldn't join — try again: " + err.message);
      return;
    }
    localStorage.setItem(LS_ID, id);
    localStorage.setItem(LS_NAME, name);
    state.playerId = id; state.name = name;
    render();
  };
  btn.addEventListener("click", join);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") join(); });
  input.focus();
}

function renderWaiting() {
  state.root.innerHTML = `<div class="card">
    <h2>Hi, ${escapeHtml(state.name)}</h2>
    <p class="muted">Waiting for the next round to start…</p></div>`;
}

function myGuessThisRound() {
  const r = state.game?.currentRound;
  return state.me?.roundGuesses?.[r] || null;
}

function renderRound() {
  const g = state.game;
  const roundNo = g.currentRound + 1;
  const hints = g.revealedHints || [];
  const locked = myGuessThisRound();
  const canGuess = hints.length >= 1 && !locked;

  const hintsHtml = hints.length
    ? hints.map((h, i) => `<div class="hint"><strong>Hint ${i + 1}:</strong> ${escapeHtml(h)}</div>`).join("")
    : `<p class="muted">Waiting for the first hint…</p>`;

  const picksHtml = (g.roster || []).map((p) =>
    `<button class="pick${locked?.pickId === p.id ? " selected" : ""}"
       data-id="${escapeHtml(p.id)}" ${canGuess ? "" : "disabled"}>${escapeHtml(p.name)}</button>`
  ).join("");

  const potential = hints.length ? (HINTS_PER_ROUND + 1 - hints.length) : 0;
  const status = locked
    ? `<p class="result">Locked in: <strong>${escapeHtml(nameById(g.roster, locked.pickId))}</strong>
       — worth up to ${HINTS_PER_ROUND + 1 - locked.hintsAtGuess} pts if correct.</p>`
    : canGuess
      ? `<p class="muted">Guess now for up to <strong>${potential}</strong> pts. You can only guess once.</p>`
      : `<p class="muted">Guessing opens with the first hint.</p>`;

  state.root.innerHTML = `<div class="card">
    <h2>Round ${roundNo}</h2>
    ${hintsHtml}
    ${status}
    <div>${picksHtml}</div></div>`;

  if (canGuess) {
    state.root.querySelectorAll(".pick").forEach((btn) =>
      btn.addEventListener("click", () => lockGuess(btn.dataset.id)));
  }
}

async function lockGuess(pickId) {
  const g = state.game;
  if (!g || g.status !== "in_round") return;
  const hintsAtGuess = (g.revealedHints || []).length;
  if (hintsAtGuess < 1) return;
  if (myGuessThisRound()) return; // already locked
  const picks = state.root.querySelectorAll(".pick");
  picks.forEach((b) => (b.disabled = true));
  try {
    await submitGuess(state.playerId, g.currentRound, {
      pickId, hintsAtGuess, lockedAt: Date.now(),
    });
  } catch (err) {
    picks.forEach((b) => (b.disabled = false));
    alert("Couldn't lock your guess — try again: " + err.message);
  }
  // On success, the players subscription refreshes state.me and re-renders locked.
}

function renderReveal() {
  const g = state.game;
  const finished = g.status === "finished";
  const board = leaderboard(state.players);
  const myRank = board.findIndex((p) => p.playerId === state.playerId);

  let resultHtml = "";
  if (!finished) {
    const answerName = nameById(g.roster, g.revealedAnswerId);
    const guess = state.me?.roundGuesses?.[g.currentRound] || null;
    const correct = guess && guess.pickId === g.revealedAnswerId;
    const pts = correct ? HINTS_PER_ROUND + 1 - guess.hintsAtGuess : 0;
    resultHtml = `
      <h2>Round ${g.currentRound + 1} answer: ${escapeHtml(answerName)}</h2>
      <p class="result ${correct ? "good" : "bad"}">
        ${correct ? `Correct! +${pts} pts` :
          guess ? "Not this time — 0 pts" : "No guess — 0 pts"}</p>`;
  } else {
    resultHtml = `<h2>Final results 🎉</h2>`;
  }

  const boardHtml = board.map((p, i) =>
    `<li><span>${i + 1}. ${escapeHtml(p.name)}${p.playerId === state.playerId ? " (you)" : ""}</span>
       <strong>${p.totalScore}</strong></li>`).join("");

  state.root.innerHTML = `<div class="card">
    ${resultHtml}
    <h3>Leaderboard</h3>
    <ol class="board">${boardHtml}</ol>
    ${myRank >= 0 ? `<p class="muted">You're #${myRank + 1} of ${board.length}.</p>` : ""}
    ${finished ? "" : `<p class="muted">Waiting for the next round…</p>`}
  </div>`;
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
