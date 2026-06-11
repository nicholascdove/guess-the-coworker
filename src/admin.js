import { ADMIN_PASSCODE } from "./firebase-config.js";
import {
  subscribeGame, subscribePlayers, getPlayersOnce,
  writeGame, applyScores, resetGame,
} from "./store.js";
import {
  validateGameDefinition, nameById,
  pointsFor, leaderboard, TOTAL_ROUNDS, HINTS_PER_ROUND,
} from "./game-logic.js";
import { escapeHtml } from "./player.js";

const LS_DEF = "gtc_admin_def";
const LS_UNLOCKED = "gtc_admin_unlocked";

const state = {
  root: null,
  unlocked: localStorage.getItem(LS_UNLOCKED) === "1",
  def: loadDef(),       // { roster:[{id,name}], rounds:[{answerId,hints[5]}] }
  game: null,
  players: [],
};

function loadDef() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LS_DEF));
    return isWellFormedDef(parsed) ? parsed : blankDef();
  } catch { return blankDef(); }
}
/**
 * Structural shape check (looser than validateGameDefinition, which requires a
 * COMPLETE game). A def being edited is legitimately incomplete, but it must
 * still have array roster/rounds with array hints, or renderSetup's .map() throws
 * and wedges the screen. Used to reject corrupt localStorage and bad imports.
 */
function isWellFormedDef(def) {
  return !!def && Array.isArray(def.roster) && Array.isArray(def.rounds) &&
    def.rounds.every((r) => r && Array.isArray(r.hints));
}
function blankDef() {
  return {
    roster: [],
    rounds: Array.from({ length: TOTAL_ROUNDS }, () => ({
      answerId: "", hints: Array.from({ length: HINTS_PER_ROUND }, () => ""),
    })),
  };
}
function saveDef() { localStorage.setItem(LS_DEF, JSON.stringify(state.def)); }

export function startAdmin(root) {
  state.root = root;
  root.classList.add("admin-wide");
  subscribeGame((g) => { state.game = g; render(); });
  subscribePlayers((list) => { state.players = list; render(); });
  render();
}

function render() {
  if (!state.unlocked) return renderGate();
  const s = state.game?.status;
  if (s && s !== "idle") return renderControl();
  return renderSetup();
}

function renderGate() {
  state.root.innerHTML = `<div class="card">
    <h2>Admin access</h2>
    <label for="pc">Passcode</label>
    <input id="pc" type="password" />
    <div class="row" style="margin-top:12px"><button id="go">Unlock</button></div>
    <p id="err" class="result bad"></p></div>`;
  const input = state.root.querySelector("#pc");
  const submit = () => {
    if (input.value === ADMIN_PASSCODE) {
      state.unlocked = true;
      localStorage.setItem(LS_UNLOCKED, "1");
      render();
    } else {
      state.root.querySelector("#err").textContent = "Wrong passcode.";
    }
  };
  state.root.querySelector("#go").addEventListener("click", submit);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
  input.focus();
}

function renderSetup() {
  const d = state.def;
  const rosterRows = d.roster.map((p, i) => `
    <div class="row" data-roster="${i}" style="margin:4px 0">
      <input class="r-name" data-i="${i}" value="${escapeHtml(p.name)}" placeholder="Name" style="flex:1" />
      <button class="secondary r-del" data-i="${i}">✕</button>
    </div>`).join("");

  const roundEditors = d.rounds.map((round, ri) => {
    const options = `<option value="">— pick answer —</option>` + d.roster.map((p) =>
      `<option value="${escapeHtml(p.id)}" ${round.answerId === p.id ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("");
    const hintInputs = round.hints.map((h, hi) =>
      `<input class="h-in" data-r="${ri}" data-h="${hi}" value="${escapeHtml(h)}"
        placeholder="Hint ${hi + 1}" style="margin:4px 0" />`).join("");
    return `<div class="round-editor">
      <h3>Round ${ri + 1}</h3>
      <label>Answer (the mystery co-worker)</label>
      <select class="ans" data-r="${ri}">${options}</select>
      <label>Hints (revealed in order)</label>
      ${hintInputs}</div>`;
  }).join("");

  state.root.innerHTML = `
    <div class="card">
      <h2>Game setup</h2>
      <p class="muted">Roster names are the choices players pick from. Answers &amp; hints
        stay in this browser only.</p>
      <div class="admin-grid">
        <div>
          <h3>Roster</h3>
          ${rosterRows || `<p class="muted">No one yet.</p>`}
          <div class="row" style="margin-top:8px">
            <input id="newName" placeholder="Add a name" style="flex:1" />
            <button id="addName">Add</button>
          </div>
        </div>
        <div>${roundEditors}</div>
      </div>
      <p id="setupErr" class="result bad"></p>
      <div class="row" style="margin-top:12px">
        <button id="openLobby">Open lobby</button>
        <button id="exportBtn" class="secondary">Export JSON</button>
        <button id="importBtn" class="secondary">Import JSON</button>
      </div>
    </div>`;

  wireSetup();
}

function wireSetup() {
  const r = state.root;
  r.querySelector("#addName").addEventListener("click", () => {
    const v = r.querySelector("#newName").value.trim();
    if (!v) return;
    state.def.roster.push({ id: crypto.randomUUID(), name: v });
    saveDef(); render();
  });
  r.querySelectorAll(".r-name").forEach((el) =>
    el.addEventListener("input", () => {
      state.def.roster[+el.dataset.i].name = el.value; saveDef();
    }));
  r.querySelectorAll(".r-del").forEach((el) =>
    el.addEventListener("click", () => {
      const removed = state.def.roster[+el.dataset.i].id;
      state.def.roster.splice(+el.dataset.i, 1);
      state.def.rounds.forEach((rd) => { if (rd.answerId === removed) rd.answerId = ""; });
      saveDef(); render();
    }));
  r.querySelectorAll(".ans").forEach((el) =>
    el.addEventListener("change", () => {
      state.def.rounds[+el.dataset.r].answerId = el.value; saveDef();
    }));
  r.querySelectorAll(".h-in").forEach((el) =>
    el.addEventListener("input", () => {
      state.def.rounds[+el.dataset.r].hints[+el.dataset.h] = el.value; saveDef();
    }));
  r.querySelector("#exportBtn").addEventListener("click", exportDef);
  r.querySelector("#importBtn").addEventListener("click", importDef);
  r.querySelector("#openLobby").addEventListener("click", openLobby);
}

function exportDef() {
  const blob = new Blob([JSON.stringify(state.def, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "gtc-game.json";
  a.click();
  URL.revokeObjectURL(a.href);
}

function importDef() {
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = "application/json";
  inp.addEventListener("change", async () => {
    const file = inp.files[0]; if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!isWellFormedDef(parsed)) {
        throw new Error("Not a valid game file (needs roster[] and rounds[] with hints[]).");
      }
      state.def = parsed; saveDef(); render();
    } catch (e) {
      alert("Import failed: " + e.message);
    }
  });
  inp.click();
}

async function openLobby() {
  const { valid, errors } = validateGameDefinition(state.def);
  if (!valid) {
    state.root.querySelector("#setupErr").innerHTML = errors.map(escapeHtml).join("<br>");
    return;
  }
  await writeGame({
    status: "lobby", roster: state.def.roster, totalRounds: TOTAL_ROUNDS,
    currentRound: -1, revealedHints: [], roundRevealed: false,
    revealedAnswerId: null, scoredRounds: [],
  });
}

function renderControl() {
  const g = state.game;
  const d = state.def;
  const status = g.status;
  const round = g.currentRound;
  const board = leaderboard(state.players);

  let phase = "";
  if (status === "lobby") {
    phase = `<p class="muted">Lobby open. ${state.players.length} player(s) joined.</p>
      <button id="startRound">Start Round 1</button>`;
  } else if (status === "in_round") {
    const shown = (g.revealedHints || []).length;
    const localHints = d.rounds[round]?.hints || [];
    const nextHint = shown < HINTS_PER_ROUND
      ? `<button id="revealHint">Reveal hint ${shown + 1} of ${HINTS_PER_ROUND}</button>`
      : `<p class="muted">All hints shown.</p>`;
    const guessed = state.players.filter((p) => p.roundGuesses?.[round]).length;
    phase = `
      <p class="muted">Round ${round + 1} in progress. ${shown}/${HINTS_PER_ROUND} hints shown.
        ${guessed}/${state.players.length} players have guessed.</p>
      <div class="hint"><strong>Answer (you only):</strong> ${escapeHtml(nameById(d.roster, d.rounds[round].answerId))}</div>
      ${(g.revealedHints || []).map((h, i) => `<div class="hint">Hint ${i + 1}: ${escapeHtml(h)}</div>`).join("")}
      ${shown < HINTS_PER_ROUND ? `<div class="hint muted">Next: ${escapeHtml(localHints[shown] || "")}</div>` : ""}
      <div class="row" style="margin-top:10px">${nextHint}
        <button id="revealAnswer" class="secondary">Reveal answer &amp; score</button></div>`;
  } else if (status === "round_reveal") {
    const last = round + 1 >= TOTAL_ROUNDS;
    phase = `<p class="result">Round ${round + 1} scored. Answer was
      <strong>${escapeHtml(nameById(d.roster, g.revealedAnswerId))}</strong>.</p>
      ${last ? `<button id="finish">Show final results</button>`
             : `<button id="nextRound">Start Round ${round + 2}</button>`}`;
  } else if (status === "finished") {
    phase = `<h3>Game over 🎉</h3>`;
  }

  const boardHtml = board.map((p, i) =>
    `<li><span>${i + 1}. ${escapeHtml(p.name)}</span><strong>${p.totalScore}</strong></li>`).join("");

  state.root.innerHTML = `<div class="card">
    <h2>Game control — ${escapeHtml(status)}</h2>
    ${phase}
    <h3 style="margin-top:16px">Leaderboard</h3>
    <ol class="board">${boardHtml || `<li class="muted">No players yet.</li>`}</ol>
    <div class="row" style="margin-top:14px">
      <button id="resetGame" class="secondary">Reset game</button></div>
  </div>`;

  wireControl();
}

function wireControl() {
  const r = state.root;
  r.querySelector("#startRound")?.addEventListener("click", () => startRound(0));
  r.querySelector("#nextRound")?.addEventListener("click",
    () => startRound(state.game.currentRound + 1));
  r.querySelector("#revealHint")?.addEventListener("click", revealNextHint);
  r.querySelector("#revealAnswer")?.addEventListener("click", revealAnswer);
  r.querySelector("#finish")?.addEventListener("click", finishGame);
  r.querySelector("#resetGame")?.addEventListener("click", doReset);
}

async function startRound(index) {
  await writeGame({
    status: "in_round", currentRound: index, revealedHints: [],
    roundRevealed: false, revealedAnswerId: null,
  });
}

async function revealNextHint() {
  const g = state.game;
  const shown = (g.revealedHints || []).length;
  const hint = state.def.rounds[g.currentRound].hints[shown];
  if (shown >= HINTS_PER_ROUND || hint == null) return;
  await writeGame({ revealedHints: [...(g.revealedHints || []), hint] });
}

async function revealAnswer() {
  const g = state.game;
  const round = g.currentRound;
  const answerId = state.def.rounds[round].answerId;
  // Score each round exactly once (idempotent via scoredRounds), but ALWAYS
  // (re)assert the reveal state below — so if scoring succeeded on a prior click
  // but the status write failed, a retry still completes the transition.
  if (!(g.scoredRounds || []).includes(round)) {
    const players = await getPlayersOnce();
    const updates = players.map((p) => ({
      playerId: p.playerId,
      newTotal: (p.totalScore || 0) + pointsFor(p.roundGuesses?.[round], answerId),
    }));
    await applyScores(updates, round);
  }
  // Every reveal lands on round_reveal (incl. the last round) so players always
  // see their per-round result. The admin ends the game explicitly via the
  // "Show final results" button (finishGame), which sets status "finished".
  await writeGame({
    status: "round_reveal",
    roundRevealed: true,
    revealedAnswerId: answerId,
  });
}

async function finishGame() {
  await writeGame({ status: "finished" });
}

async function doReset() {
  if (!confirm("Reset the game? This deletes all players and scores.")) return;
  await resetGame();
  // Keep the local definition so you can re-run the same game; clear if you prefer:
  // localStorage.removeItem(LS_DEF);
  render();
}
