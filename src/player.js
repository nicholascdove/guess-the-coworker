import { subscribeGame, subscribePlayers, joinPlayer } from "./store.js";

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
  // Gameplay views are added in later tasks; placeholder until then:
  state.root.innerHTML = `<div class="card"><h2>Hi, ${escapeHtml(state.name)}</h2>
    <p class="muted">Waiting for the game…</p></div>`;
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

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
