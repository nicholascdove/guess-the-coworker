# Guess-the-Coworker Score Tracker — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a static web app (GitHub Pages + Firebase Firestore) that runs a live "guess the co-worker" icebreaker: admin reveals hints one at a time, players guess from a roster, and scores are awarded based on how few hints it took.

**Architecture:** Vanilla JS ES-modules, no build step. Firestore holds only player-visible state; the answers and unrevealed hints live solely in the admin's browser (`localStorage`), so there is nothing secret in the database. Scoring runs in the admin's browser at reveal time. All game-logic decisions live in a pure, unit-tested module (`src/game-logic.js`); Firestore and DOM code is thin glue verified manually.

**Tech Stack:** HTML/CSS/vanilla JS (ES modules), Firebase Web SDK v10 (modular, via gstatic CDN), `node:test` for unit tests, `python3 -m http.server` for local manual testing, GitHub Pages for hosting.

**Reference spec:** `docs/superpowers/specs/2026-06-10-gtc-score-tracker-design.md`

---

## File structure

```
index.html                 # single page; landing + role routing (admin / player)
styles.css                 # shared + responsive (mobile player, laptop admin)
src/firebase-config.js     # public Firebase config + ADMIN_PASSCODE (user fills in)
src/firebase.js            # initializes Firebase app + exports `db`
src/store.js               # Firestore data-access layer (subscribe + write helpers)
src/game-logic.js          # PURE functions: scoring, validation, state — unit tested
src/app.js                 # entry point: role routing, wires modules to DOM
src/admin.js               # admin: passcode gate, setup, control panel, scoring
src/player.js              # player: join, play, guess lock, reveal/leaderboard
test/game-logic.test.js    # node:test for game-logic.js
firestore.rules            # Firestore security rules (scoped, permissive — see spec §8)
package.json               # type:module + test script (no runtime deps)
README.md                  # Firebase setup, Firestore rules, GitHub Pages deploy
```

**Module boundaries:**
- `game-logic.js` — no DOM, no Firebase, no I/O. Pure functions only. Everything testable lives here.
- `store.js` — the only file that imports Firestore functions. Exposes a small typed-by-convention API. No DOM.
- `admin.js` / `player.js` — own their DOM and orchestrate `store` + `game-logic`. No direct Firestore imports.
- `app.js` — decides which role module to boot based on the URL.

---

## Task 1: Repair Node and scaffold the project

**Files:**
- Create: `package.json`
- Create: `src/` and `test/` directories (via the files below in later tasks)

- [ ] **Step 1: Repair the broken Homebrew Node**

The local Node (22.8.0) links against `icu4c` v74 but the system has v78, so `node` crashes on launch. Tests need Node.

Run:
```bash
brew reinstall node
```

- [ ] **Step 2: Verify Node works**

Run:
```bash
node --version
```
Expected: prints a version like `v22.x.x` (or newer) with **no** `dyld`/`icu4c` error.

If it still errors, run `brew reinstall node` again after `brew update`, or install a current LTS via `brew install node@22 && brew link --overwrite node@22`. Do not proceed until `node --version` prints cleanly.

- [ ] **Step 3: Create `package.json`**

```json
{
  "name": "gtc-score-tracker",
  "version": "1.0.0",
  "description": "Guess-the-coworker icebreaker score tracker",
  "type": "module",
  "private": true,
  "scripts": {
    "test": "node --test"
  }
}
```

- [ ] **Step 4: Verify the test runner is wired (no tests yet)**

Run:
```bash
mkdir -p src test && node --test
```
Note: with zero test files Node exits non-zero ("Could not find any test files") — that's expected and harmless; Task 2 adds the first test file. (Use `node --test`, not `node --test test/`: on Node 26+ the directory-argument form emits a spurious phantom failure.)

- [ ] **Step 5: Commit**

```bash
git add package.json
git commit -m "chore: scaffold project and repair node toolchain"
```

---

## Task 2: Pure scoring — `pointsFor`

**Files:**
- Create: `src/game-logic.js`
- Test: `test/game-logic.test.js`

- [ ] **Step 1: Write the failing test**

Create `test/game-logic.test.js`:
```javascript
import { test } from "node:test";
import assert from "node:assert/strict";
import { pointsFor, HINTS_PER_ROUND, TOTAL_ROUNDS } from "../src/game-logic.js";

test("constants", () => {
  assert.equal(HINTS_PER_ROUND, 5);
  assert.equal(TOTAL_ROUNDS, 3);
});

test("pointsFor: correct guess scores 6 - hintsAtGuess", () => {
  assert.equal(pointsFor({ pickId: "p1", hintsAtGuess: 1 }, "p1"), 5);
  assert.equal(pointsFor({ pickId: "p1", hintsAtGuess: 2 }, "p1"), 4);
  assert.equal(pointsFor({ pickId: "p1", hintsAtGuess: 5 }, "p1"), 1);
});

test("pointsFor: wrong guess scores 0", () => {
  assert.equal(pointsFor({ pickId: "p2", hintsAtGuess: 1 }, "p1"), 0);
});

test("pointsFor: missing or malformed guess scores 0", () => {
  assert.equal(pointsFor(null, "p1"), 0);
  assert.equal(pointsFor(undefined, "p1"), 0);
  assert.equal(pointsFor({ hintsAtGuess: 1 }, "p1"), 0);
});

test("pointsFor: out-of-range hint count scores 0 (guard)", () => {
  assert.equal(pointsFor({ pickId: "p1", hintsAtGuess: 0 }, "p1"), 0);
  assert.equal(pointsFor({ pickId: "p1", hintsAtGuess: 6 }, "p1"), 0);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/game-logic.test.js`
Expected: FAIL — cannot find module `../src/game-logic.js`.

- [ ] **Step 3: Write minimal implementation**

Create `src/game-logic.js`:
```javascript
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/game-logic.test.js`
Expected: PASS — all `pointsFor` tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/game-logic.js test/game-logic.test.js
git commit -m "feat: pure pointsFor scoring function"
```

---

## Task 3: Pure aggregation — `leaderboard`

**Files:**
- Modify: `src/game-logic.js`
- Test: `test/game-logic.test.js`

- [ ] **Step 1: Write the failing test (append to test file)**

Add to `test/game-logic.test.js`:
```javascript
import { leaderboard } from "../src/game-logic.js";

test("leaderboard: sorts by totalScore desc, then name asc", () => {
  const players = [
    { playerId: "a", name: "Zoe", totalScore: 3 },
    { playerId: "b", name: "Amy", totalScore: 8 },
    { playerId: "c", name: "Bob", totalScore: 8 },
  ];
  const ranked = leaderboard(players);
  assert.deepEqual(ranked.map((p) => p.playerId), ["b", "c", "a"]);
});

test("leaderboard: does not mutate input", () => {
  const players = [
    { playerId: "a", name: "Zoe", totalScore: 3 },
    { playerId: "b", name: "Amy", totalScore: 8 },
  ];
  const copy = JSON.parse(JSON.stringify(players));
  leaderboard(players);
  assert.deepEqual(players, copy);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/game-logic.test.js`
Expected: FAIL — `leaderboard` is not exported.

- [ ] **Step 3: Write minimal implementation (append to `src/game-logic.js`)**

```javascript
/**
 * Rank players for the leaderboard: highest totalScore first,
 * ties broken alphabetically by name. Returns a new array.
 */
export function leaderboard(players) {
  return [...players].sort(
    (a, b) => b.totalScore - a.totalScore || a.name.localeCompare(b.name)
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/game-logic.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/game-logic.js test/game-logic.test.js
git commit -m "feat: leaderboard ranking"
```

---

## Task 4: Pure validation — `validateGameDefinition`

**Files:**
- Modify: `src/game-logic.js`
- Test: `test/game-logic.test.js`

The admin's local game definition has shape:
```javascript
{
  roster: [{ id: "p1", name: "Alice" }, ...],          // >= 2 entries
  rounds: [ { answerId: "p1", hints: ["h1","h2","h3","h4","h5"] }, ... ] // exactly TOTAL_ROUNDS
}
```

- [ ] **Step 1: Write the failing test (append to test file)**

```javascript
import { validateGameDefinition } from "../src/game-logic.js";

const validDef = () => ({
  roster: [
    { id: "p1", name: "Alice" },
    { id: "p2", name: "Bob" },
    { id: "p3", name: "Cara" },
  ],
  rounds: [
    { answerId: "p1", hints: ["a", "b", "c", "d", "e"] },
    { answerId: "p2", hints: ["a", "b", "c", "d", "e"] },
    { answerId: "p3", hints: ["a", "b", "c", "d", "e"] },
  ],
});

test("validateGameDefinition: a complete definition is valid", () => {
  const res = validateGameDefinition(validDef());
  assert.equal(res.valid, true);
  assert.deepEqual(res.errors, []);
});

test("validateGameDefinition: roster needs >= 2 named people", () => {
  const def = validDef();
  def.roster = [{ id: "p1", name: "Alice" }];
  const res = validateGameDefinition(def);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => /roster/i.test(e)));
});

test("validateGameDefinition: roster names must be non-empty", () => {
  const def = validDef();
  def.roster[1].name = "   ";
  const res = validateGameDefinition(def);
  assert.equal(res.valid, false);
});

test("validateGameDefinition: needs exactly TOTAL_ROUNDS rounds", () => {
  const def = validDef();
  def.rounds = def.rounds.slice(0, 2);
  const res = validateGameDefinition(def);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => /round/i.test(e)));
});

test("validateGameDefinition: each round needs HINTS_PER_ROUND non-empty hints", () => {
  const def = validDef();
  def.rounds[0].hints = ["a", "b", "c", "d", ""];
  const res = validateGameDefinition(def);
  assert.equal(res.valid, false);
});

test("validateGameDefinition: each round answerId must exist in roster", () => {
  const def = validDef();
  def.rounds[0].answerId = "ghost";
  const res = validateGameDefinition(def);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => /answer/i.test(e)));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/game-logic.test.js`
Expected: FAIL — `validateGameDefinition` not exported.

- [ ] **Step 3: Write minimal implementation (append to `src/game-logic.js`)**

```javascript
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

  const rosterIds = new Set(roster.map((p) => p?.id));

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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/game-logic.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/game-logic.js test/game-logic.test.js
git commit -m "feat: validate game definition"
```

---

## Task 5: Pure state helpers — `nextStatusAfterReveal`, `nameById`

**Files:**
- Modify: `src/game-logic.js`
- Test: `test/game-logic.test.js`

- [ ] **Step 1: Write the failing test (append to test file)**

```javascript
import { nextStatusAfterReveal, nameById } from "../src/game-logic.js";

test("nextStatusAfterReveal: mid-game stays in round_reveal", () => {
  assert.equal(nextStatusAfterReveal(0), "round_reveal");
  assert.equal(nextStatusAfterReveal(1), "round_reveal");
});

test("nextStatusAfterReveal: last round finishes the game", () => {
  assert.equal(nextStatusAfterReveal(2), "finished");
});

test("nameById: looks up a roster name, falls back to 'Unknown'", () => {
  const roster = [{ id: "p1", name: "Alice" }, { id: "p2", name: "Bob" }];
  assert.equal(nameById(roster, "p2"), "Bob");
  assert.equal(nameById(roster, "ghost"), "Unknown");
  assert.equal(nameById(roster, null), "Unknown");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/game-logic.test.js`
Expected: FAIL — functions not exported.

- [ ] **Step 3: Write minimal implementation (append to `src/game-logic.js`)**

```javascript
/**
 * Status to set after revealing round `currentRound` (0-based).
 * The last round transitions the game to "finished".
 */
export function nextStatusAfterReveal(currentRound) {
  return currentRound + 1 >= TOTAL_ROUNDS ? "finished" : "round_reveal";
}

/** Roster name for an id, or "Unknown" if not found. */
export function nameById(roster, id) {
  const found = (roster || []).find((p) => p?.id === id);
  return found ? found.name : "Unknown";
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/game-logic.test.js`
Expected: PASS — all game-logic tests green.

- [ ] **Step 5: Commit**

```bash
git add src/game-logic.js test/game-logic.test.js
git commit -m "feat: round-state and roster lookup helpers"
```

---

## Task 6: Firebase config + initialization

**Files:**
- Create: `src/firebase-config.js`
- Create: `src/firebase.js`
- Create: `README.md` (Firebase setup section)

> The Firebase config keys are **public** by design for client apps and are safe to commit. The user must create a free Firebase project first (documented in README).

- [ ] **Step 1: Create `src/firebase-config.js` with placeholders**

```javascript
// PUBLIC Firebase client config — safe to commit. Fill these in from your
// Firebase project (Project settings -> General -> "Your apps" -> Web app).
// See README.md "Firebase setup".
export const firebaseConfig = {
  apiKey: "REPLACE_ME",
  authDomain: "REPLACE_ME.firebaseapp.com",
  projectId: "REPLACE_ME",
  storageBucket: "REPLACE_ME.appspot.com",
  messagingSenderId: "REPLACE_ME",
  appId: "REPLACE_ME",
};

// Soft gate for the admin screen. Not a security boundary (client-side only).
// Change this to whatever you'll type to open the admin panel.
export const ADMIN_PASSCODE = "changeme";
```

- [ ] **Step 2: Create `src/firebase.js`**

```javascript
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
```

- [ ] **Step 3: Create `README.md` with the Firebase setup section**

```markdown
# Guess-the-Coworker Score Tracker

A live "guess the co-worker" icebreaker scoreboard. Static site (GitHub Pages)
+ Firebase Firestore for live state. No build step.

## Firebase setup (one time)

1. Go to https://console.firebase.google.com and create a project (free).
2. In the project, open **Build -> Firestore Database -> Create database**.
   Start in **production mode**; pick a region close to you.
3. Open **Project settings (gear) -> General -> Your apps -> Web (</>)**.
   Register an app (no hosting needed). Copy the `firebaseConfig` values.
4. Paste those values into `src/firebase-config.js`, and set `ADMIN_PASSCODE`.
5. Apply the security rules: **Firestore Database -> Rules**, paste the contents
   of `firestore.rules`, and **Publish**.

## Run locally

```bash
python3 -m http.server 8000
```
Then open http://localhost:8000 (admin: http://localhost:8000/#admin).
```

- [ ] **Step 4: Verify it loads in a browser**

Run:
```bash
python3 -m http.server 8000
```
Open `http://localhost:8000` — there is no UI yet, but open dev-tools console and confirm **no module/import errors** once `index.html` exists (this is fully verified in Task 8). For now just confirm the server serves files. Stop the server with Ctrl-C.

- [ ] **Step 5: Commit**

```bash
git add src/firebase-config.js src/firebase.js README.md
git commit -m "feat: firebase init + config placeholders + setup docs"
```

---

## Task 7: Firestore data-access layer — `src/store.js`

**Files:**
- Create: `src/store.js`

This is the **only** file that imports Firestore functions. It exposes a small API used by `admin.js` and `player.js`.

- [ ] **Step 1: Create `src/store.js`**

```javascript
import {
  doc, collection, onSnapshot, getDoc, getDocs,
  setDoc, updateDoc, deleteDoc, writeBatch, arrayUnion,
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

/** Create/ensure a player document. Does not reset score if it exists. */
export async function joinPlayer(playerId, name) {
  await setDoc(
    playerDoc(playerId),
    { name, totalScore: 0, roundGuesses: {} },
    { merge: true }
  );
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

/** Delete all players and reset the game document to idle. */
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
```

- [ ] **Step 2: Sanity-check syntax with Node**

Node cannot resolve the `https://` CDN imports, so a full import would fail — instead just confirm the file parses (no syntax errors):
```bash
node --check src/store.js
```
Expected: exits 0 (silent). If it errors, fix the syntax.

- [ ] **Step 3: Commit**

```bash
git add src/store.js
git commit -m "feat: firestore data-access layer"
```

---

## Task 8: App shell + role routing + base styles

**Files:**
- Create: `index.html`
- Create: `styles.css`
- Create: `src/app.js`

Routing: default view is the player app. `#admin` in the URL boots the admin app.

- [ ] **Step 1: Create `index.html`**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Guess the Co-worker</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <header class="topbar">
    <h1>Guess the Co-worker</h1>
  </header>
  <main id="app" class="app"></main>
  <script type="module" src="src/app.js"></script>
</body>
</html>
```

- [ ] **Step 2: Create `styles.css` (base, mobile-first)**

```css
:root {
  --bg: #0f172a; --card: #1e293b; --ink: #f1f5f9; --muted: #94a3b8;
  --accent: #38bdf8; --good: #22c55e; --bad: #ef4444; --line: #334155;
}
* { box-sizing: border-box; }
body {
  margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
  background: var(--bg); color: var(--ink);
}
.topbar { padding: 14px 18px; border-bottom: 1px solid var(--line); }
.topbar h1 { margin: 0; font-size: 1.15rem; }
.app { max-width: 720px; margin: 0 auto; padding: 18px; }
.card {
  background: var(--card); border: 1px solid var(--line);
  border-radius: 12px; padding: 16px; margin-bottom: 14px;
}
.muted { color: var(--muted); }
button {
  font: inherit; cursor: pointer; border: none; border-radius: 10px;
  padding: 12px 16px; background: var(--accent); color: #062a3a; font-weight: 600;
}
button.secondary { background: transparent; color: var(--ink); border: 1px solid var(--line); }
button:disabled { opacity: .5; cursor: not-allowed; }
input, textarea, select {
  font: inherit; width: 100%; padding: 11px 12px; border-radius: 10px;
  border: 1px solid var(--line); background: #0b1220; color: var(--ink);
}
label { display: block; margin: 10px 0 4px; color: var(--muted); font-size: .9rem; }
.row { display: flex; gap: 10px; flex-wrap: wrap; }
.hint { padding: 10px 12px; border-left: 3px solid var(--accent); background: #0b1220;
  border-radius: 6px; margin: 8px 0; }
.pick { display: block; width: 100%; text-align: left; background: #0b1220;
  border: 1px solid var(--line); color: var(--ink); margin: 6px 0; }
.pick.selected { border-color: var(--accent); }
.result.good { color: var(--good); } .result.bad { color: var(--bad); }
ol.board { list-style: none; padding: 0; margin: 0; }
ol.board li { display: flex; justify-content: space-between;
  padding: 10px 4px; border-bottom: 1px solid var(--line); }
/* Admin is laptop-oriented: wider, denser. */
.admin-wide { max-width: 960px; }
.round-editor { border: 1px solid var(--line); border-radius: 10px; padding: 12px; margin: 10px 0; }
@media (min-width: 760px) {
  .admin-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
}
```

- [ ] **Step 3: Create `src/app.js`**

```javascript
const root = document.getElementById("app");

async function boot() {
  const isAdmin = window.location.hash.replace(/^#/, "") === "admin";
  try {
    if (isAdmin) {
      const { startAdmin } = await import("./admin.js");
      startAdmin(root);
    } else {
      const { startPlayer } = await import("./player.js");
      startPlayer(root);
    }
  } catch (err) {
    root.innerHTML = `<div class="card"><h2>Couldn't start</h2>
      <p class="muted">${err.message}</p>
      <p class="muted">If this mentions Firebase config, fill in
      <code>src/firebase-config.js</code> (see README).</p></div>`;
    console.error(err);
  }
}

window.addEventListener("hashchange", () => window.location.reload());
boot();
```

- [ ] **Step 4: Create temporary stubs so the app boots**

Create `src/player.js`:
```javascript
export function startPlayer(root) {
  root.innerHTML = `<div class="card"><h2>Player</h2>
    <p class="muted">Coming soon.</p></div>`;
}
```

Create `src/admin.js`:
```javascript
export function startAdmin(root) {
  root.parentElement; // no-op
  root.innerHTML = `<div class="card"><h2>Admin</h2>
    <p class="muted">Coming soon.</p></div>`;
}
```

- [ ] **Step 5: Verify routing in a browser**

Run: `python3 -m http.server 8000`
- Open `http://localhost:8000` → shows the **Player** "Coming soon" card.
- Open `http://localhost:8000/#admin` → shows the **Admin** "Coming soon" card.
- Confirm the dev-tools console shows **no errors**.
Stop the server with Ctrl-C.

- [ ] **Step 6: Commit**

```bash
git add index.html styles.css src/app.js src/player.js src/admin.js
git commit -m "feat: app shell, base styles, role routing"
```

---

## Task 9: Player — join flow

**Files:**
- Modify: `src/player.js`

Identity: generate a `playerId` once (via `crypto.randomUUID()`), persist `playerId` + name in `localStorage`, write the player doc to Firestore.

- [ ] **Step 1: Replace `src/player.js` with the join flow**

```javascript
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

/**
 * If we have a saved identity but our player doc is gone (e.g. the admin reset
 * the game) and a NEW lobby has opened, re-create our doc so guesses work and we
 * appear on the leaderboard. Only fires at "lobby" so it never zeroes a live score.
 */
function ensureRegistered() {
  if (state.playerId && state.name && state.game?.status === "lobby" && !state.me) {
    joinPlayer(state.playerId, state.name);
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
    await joinPlayer(id, name);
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
```

> Note: `submitGuess`, `leaderboard`, `nameById`, `HINTS_PER_ROUND` are imported now and used in Tasks 10–11. Leaving them imported keeps the diff focused; they are exercised next.

- [ ] **Step 2: Verify the join flow in a browser**

(Requires a real Firebase project configured — Task 6.) Run `python3 -m http.server 8000`, open `http://localhost:8000`:
- Type a name, click **Join**.
- Confirm the view changes to "Hi, &lt;name&gt; … Waiting for the game".
- Refresh the page → it should **skip the join screen** (identity persisted).
- In the Firebase console (Firestore), confirm a doc exists under
  `games/current/players/<id>` with your name, `totalScore: 0`, `roundGuesses: {}`.
Stop the server.

- [ ] **Step 3: Commit**

```bash
git add src/player.js
git commit -m "feat: player join flow with persistent identity"
```

---

## Task 10: Player — in-round play + guess lock

**Files:**
- Modify: `src/player.js`

- [ ] **Step 1: Update `render()` in `src/player.js` to route by game status**

Replace the body of `render()` (the part after the join check) with:
```javascript
  const g = state.game;
  if (!g || g.status === "idle" || g.status === "lobby") return renderWaiting();
  if (g.status === "in_round") return renderRound();
  if (g.status === "round_reveal" || g.status === "finished") return renderReveal();
  return renderWaiting();
```

- [ ] **Step 2: Add the waiting + round views (append to `src/player.js`)**

```javascript
function renderWaiting() {
  state.root.innerHTML = `<div class="card">
    <h2>Hi, ${escapeHtml(state.name)}</h2>
    <p class="muted">Waiting for the next round to start…</p></div>`;
}

function myGuessThisRound() {
  const r = state.game.currentRound;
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
       data-id="${p.id}" ${canGuess ? "" : "disabled"}>${escapeHtml(p.name)}</button>`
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
  state.root.querySelectorAll(".pick").forEach((b) => (b.disabled = true));
  await submitGuess(state.playerId, g.currentRound, {
    pickId, hintsAtGuess, lockedAt: Date.now(),
  });
  // The players subscription will refresh state.me and re-render with the lock.
}
```

- [ ] **Step 3: Verify in a browser**

This needs the admin side to push state. Since admin isn't built yet, temporarily set the game doc by hand in the Firebase console: create `games/current` with
`status: "in_round"`, `currentRound: 0`, `revealedHints: ["Loves hiking"]`,
`roster: [{id:"p1",name:"Alice"},{id:"p2",name:"Bob"}]`, `roundRevealed: false`,
`revealedAnswerId: null`.
- Reload the player page: you should see Round 1, Hint 1, and two pickable buttons.
- Click **Alice** → it locks, buttons disable, status shows "Locked in: Alice".
- In Firestore, your player doc should have `roundGuesses.0 = { pickId:"p1", hintsAtGuess:1, ... }`.
- Reload → still locked (no re-guess).
Clean up the manual game doc afterward (or leave it; Task 14 resets).

- [ ] **Step 4: Commit**

```bash
git add src/player.js
git commit -m "feat: player in-round play with one-shot guess lock"
```

---

## Task 11: Player — reveal result + leaderboard

**Files:**
- Modify: `src/player.js`

- [ ] **Step 1: Add the reveal view (append to `src/player.js`)**

```javascript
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
```

- [ ] **Step 2: Verify in a browser**

In the Firebase console, edit `games/current`: set `status: "round_reveal"`,
`roundRevealed: true`, `revealedAnswerId: "p1"`. Bump your player doc `totalScore` to e.g. 5.
- Reload the player page: shows "Round 1 answer: Alice", "Correct! +5 pts" (if you guessed Alice), and a leaderboard with your score.
- Set `status: "finished"` → shows "Final results" + leaderboard.
Reset the manual doc afterward.

- [ ] **Step 3: Commit**

```bash
git add src/player.js
git commit -m "feat: player reveal result and leaderboard view"
```

---

## Task 12: Admin — passcode gate + setup form + localStorage + import/export

**Files:**
- Modify: `src/admin.js`

The admin's full game definition lives in `localStorage` (key `gtc_admin_def`) and is **never fully written to Firestore**.

- [ ] **Step 1: Replace `src/admin.js` with the gate + setup form**

```javascript
import { ADMIN_PASSCODE } from "./firebase-config.js";
import {
  subscribeGame, subscribePlayers, getPlayersOnce,
  writeGame, applyScores, resetGame, readGame,
} from "./store.js";
import {
  validateGameDefinition, nextStatusAfterReveal, nameById,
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
  try { return JSON.parse(localStorage.getItem(LS_DEF)) || blankDef(); }
  catch { return blankDef(); }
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
  if (state.game && state.game.status !== "idle" && state.game.status !== "lobby"
      || state.game?.status === "lobby") return renderControl();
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
      `<option value="${p.id}" ${round.answerId === p.id ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("");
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
      if (!parsed.roster || !parsed.rounds) throw new Error("Missing roster/rounds.");
      state.def = parsed; saveDef(); render();
    } catch (e) {
      alert("Import failed: " + e.message);
    }
  });
  inp.click();
}

// openLobby + control panel implemented in Tasks 13–15.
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
```

- [ ] **Step 2: Verify the gate, setup, and persistence in a browser**

Set `ADMIN_PASSCODE` in `src/firebase-config.js` to a known value. Run the server, open `http://localhost:8000/#admin`:
- Wrong passcode → "Wrong passcode." Correct → setup form appears.
- Add 3 roster names; each round's answer dropdown lists them; pick an answer per round; fill all 5 hints per round.
- Click **Export JSON** → downloads `gtc-game.json`.
- Reload the page (still unlocked) → all your entries persist (localStorage).
- Click **Import JSON**, choose the file → reloads the same data.
Don't click **Open lobby** yet (verified in Task 13).

- [ ] **Step 3: Commit**

```bash
git add src/admin.js
git commit -m "feat: admin passcode gate, setup form, import/export, open lobby"
```

---

## Task 13: Admin — control panel: start round + reveal hints

**Files:**
- Modify: `src/admin.js`

- [ ] **Step 1: Add the control-panel view (append to `src/admin.js`)**

```javascript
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

// revealAnswer / finishGame / doReset implemented in Tasks 14–15 (stubs for now):
async function revealAnswer() { /* Task 14 */ }
async function finishGame() { /* Task 15 */ }
async function doReset() { /* Task 15 */ }
```

> Note: `renderControl` must be reachable. Confirm the `render()` written in Task 12 routes to `renderControl()` when `status` is `lobby`, `in_round`, `round_reveal`, or `finished`. If not, update `render()` to:
> ```javascript
> function render() {
>   if (!state.unlocked) return renderGate();
>   const s = state.game?.status;
>   if (s && s !== "idle") return renderControl();
>   return renderSetup();
> }
> ```

- [ ] **Step 2: Verify start-round and hint reveal in a browser**

Open `#admin`, complete setup, click **Open lobby**. Open the player page in a second tab/window and join.
- Admin shows "Lobby open. 1 player(s) joined." Click **Start Round 1**.
- Admin shows Round 1 controls, including the answer (admin-only) and the "Next:" preview hint.
- Click **Reveal hint 1** → the player tab shows Hint 1 live; admin hint count increments.
- Reveal hints 2–5; confirm the player sees each appear and the button disables after 5.
- Have the player lock a guess; admin "players have guessed" count goes up.

- [ ] **Step 3: Commit**

```bash
git add src/admin.js
git commit -m "feat: admin control panel — start round and reveal hints"
```

---

## Task 14: Admin — reveal answer + scoring (idempotent)

**Files:**
- Modify: `src/admin.js`

- [ ] **Step 1: Implement `revealAnswer` (replace the stub in `src/admin.js`)**

```javascript
async function revealAnswer() {
  const g = state.game;
  const round = g.currentRound;
  // Idempotency: never score the same round twice.
  if ((g.scoredRounds || []).includes(round)) return;

  const answerId = state.def.rounds[round].answerId;
  const players = await getPlayersOnce();
  const updates = players.map((p) => ({
    playerId: p.playerId,
    newTotal: (p.totalScore || 0) + pointsFor(p.roundGuesses?.[round], answerId),
  }));

  await applyScores(updates, round);
  await writeGame({
    status: nextStatusAfterReveal(round),
    roundRevealed: true,
    revealedAnswerId: answerId,
  });
}
```

- [ ] **Step 2: Verify scoring in a browser**

Continue the Task 13 session (Round 1 in progress, a few hints shown, player guessed).
- Note how many hints were shown when the player guessed (e.g. guessed after hint 2 → expect 4 pts if correct).
- Click **Reveal answer & score**.
- Confirm the player tab flips to the reveal view showing correct/incorrect and the right points.
- Confirm both the admin and player leaderboards show the expected total.
- Click **Reveal answer & score** again (it should now be the round_reveal view, but if you navigate back, re-clicking must NOT double-add points — verify `scoredRounds` contains the round in Firestore and totals are unchanged).

- [ ] **Step 3: Add a regression test for the scoring math used here**

The scoring delta is `pointsFor`, already tested in Task 2. Add one integration-style pure test confirming a multi-player round total (append to `test/game-logic.test.js`):
```javascript
test("round scoring: totals via pointsFor across players", () => {
  const answerId = "p1";
  const players = [
    { playerId: "a", totalScore: 0, roundGuesses: { 0: { pickId: "p1", hintsAtGuess: 1 } } }, // +5
    { playerId: "b", totalScore: 2, roundGuesses: { 0: { pickId: "p2", hintsAtGuess: 1 } } }, // +0
    { playerId: "c", totalScore: 1, roundGuesses: {} },                                       // +0
  ];
  const totals = players.map((p) => (p.totalScore || 0) + pointsFor(p.roundGuesses?.[0], answerId));
  assert.deepEqual(totals, [5, 2, 1]);
});
```
Run: `node --test test/game-logic.test.js` → Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/admin.js test/game-logic.test.js
git commit -m "feat: admin reveal answer with idempotent scoring"
```

---

## Task 15: Admin — next round, finish, reset

**Files:**
- Modify: `src/admin.js`

- [ ] **Step 1: Implement `finishGame` and `doReset` (replace the stubs)**

```javascript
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
```

> `nextRound` already calls `startRound(currentRound + 1)` from Task 13 — no new code needed; this task just confirms the full 3-round loop and reset.

- [ ] **Step 2: Verify the full game loop end-to-end**

Fresh run with the admin tab + at least 2 player tabs (use an incognito window for a second player so it gets its own `localStorage` identity):
- Setup → Open lobby → both players join.
- Round 1: reveal some hints, players guess at different hint counts, **Reveal answer & score** → verify each player's points match `6 - hintsAtGuess` (correct) or 0.
- Click **Start Round 2** → players see Round 2, fresh hints, can guess again. Score it.
- Round 3 → after scoring, the button reads **Show final results**; click it.
- Players and admin show "Final results" + the final leaderboard with cumulative totals.
- Click **Reset game** → confirm players are deleted in Firestore and the game returns to setup/idle. Player tabs show "waiting…".
- Run a **second game**: in admin, set up and **Open lobby** again. Confirm the existing player tabs (same identity) auto-re-register for the new lobby (they reappear in Firestore `players` with score 0, via `ensureRegistered`) without needing to re-enter a name.

- [ ] **Step 3: Commit**

```bash
git add src/admin.js
git commit -m "feat: admin next-round, finish, and reset"
```

---

## Task 16: Responsive polish

**Files:**
- Modify: `styles.css`

Players are on phones; the admin is on a laptop. Verify and tighten.

- [ ] **Step 1: Add mobile-friendly tap targets + small-screen tweaks (append to `styles.css`)**

```css
@media (max-width: 520px) {
  .app { padding: 12px; }
  .topbar h1 { font-size: 1rem; }
  .pick { padding: 14px 12px; }     /* bigger tap targets on phones */
  button { padding: 14px 16px; width: 100%; }
  .row { gap: 8px; }
  .row button { width: auto; flex: 1; }
}
.pick:active { transform: scale(0.99); }
ol.board li strong { font-variant-numeric: tabular-nums; }
```

- [ ] **Step 2: Verify responsiveness**

Run the server. In the browser dev-tools, toggle device emulation (e.g. iPhone):
- Player join, in-round picks, and leaderboard are readable and tappable with no horizontal scroll.
- On a laptop-width window, the admin setup uses the two-column `admin-grid` layout.

- [ ] **Step 3: Commit**

```bash
git add styles.css
git commit -m "style: responsive polish for mobile players"
```

---

## Task 17: Firestore rules + deploy docs + GitHub Pages

**Files:**
- Create: `firestore.rules`
- Modify: `README.md` (add rules + deploy sections)

- [ ] **Step 1: Create `firestore.rules`**

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Only the single live game and its players are accessible.
    // No Firebase Auth in this app, so access is open within this path.
    // Nothing secret is stored here (see design spec §4, §8).
    match /games/current {
      allow read, write: if true;
      match /players/{playerId} {
        allow read, write: if true;
      }
    }
    // Everything else is locked.
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

- [ ] **Step 2: Append rules + deploy sections to `README.md`**

```markdown
## Firestore security rules

This app uses **no login**, so the rules below allow open read/write only within
`games/current` (and its `players`). This is acceptable because nothing secret is
stored in Firestore — answers and unrevealed hints live only in the admin's
browser. Paste `firestore.rules` into **Firestore Database -> Rules -> Publish**.

> Trade-off: anyone with your Firebase config could write to the game doc. For an
> internal icebreaker this is fine. To lock it down later, add Firebase Auth and
> gate writes on an authenticated admin uid.

## Deploy to GitHub Pages

1. Create a GitHub repo and push this project to the default branch.
   ```bash
   git remote add origin https://github.com/<you>/gtc_score_tracker.git
   git push -u origin main
   ```
2. In the repo: **Settings -> Pages -> Build and deployment**. Source:
   **Deploy from a branch**. Branch: `main`, folder: `/ (root)`. Save.
3. Wait for the Pages build, then visit the published URL.
   - Players: the base URL.
   - Admin: append `#admin` to the URL.
4. Make sure `src/firebase-config.js` has your real config and the Firestore
   rules are published, or live sync won't work.

## How to run a game

1. Open the admin URL (`.../#admin`), enter the passcode.
2. Add the roster, set each round's answer and 5 hints, **Open lobby**.
   (Use **Export JSON** to save/reuse a game.)
3. Players open the base URL on their phones/laptops and enter a name.
4. Start the round, reveal hints one at a time, then **Reveal answer & score**.
5. Repeat for 3 rounds; show final results. **Reset** to play again.
```

- [ ] **Step 3: Final full-suite test run**

Run: `npm test`
Expected: all `game-logic` tests pass (`pass <n>`, `fail 0`).

- [ ] **Step 4: Verify no leftover placeholders block a real run**

Confirm `src/firebase-config.js` is the only file requiring user-specific values, and the README documents filling it in. (Do not commit real secrets beyond the public Firebase config, which is safe.)

- [ ] **Step 5: Commit**

```bash
git add firestore.rules README.md
git commit -m "docs: firestore rules and GitHub Pages deploy guide"
```

---

## Self-review notes (for the implementer)

- **Spec coverage:** backend=Firebase (Tasks 6–7), roster-pick guessing (Task 10),
  lock-on-submit (Task 10), one-game-resettable (Tasks 12, 15), admin passcode +
  name-only join (Tasks 9, 12), reveal-per-round + leaderboard (Tasks 11, 14),
  responsive (Tasks 8, 16), pure tested scoring (Tasks 2–5, 14), deploy + rules
  (Task 17), Node repair (Task 1).
- **Manual-test dependency:** Tasks 9–15 require a configured Firebase project
  (Task 6). If you want to validate logic before wiring Firebase, Tasks 2–5 run
  fully offline via `npm test`.
- **Idempotency:** the `scoredRounds` array (written in `applyScores`, checked in
  `revealAnswer`) is the single guard against double-scoring; do not remove it.
- **Cross-file naming to keep consistent:** `escapeHtml` is exported from
  `player.js` and imported by `admin.js`; `store.js` function names
  (`writeGame`, `applyScores`, `getPlayersOnce`, `submitGuess`, `joinPlayer`,
  `resetGame`, `subscribeGame`, `subscribePlayers`, `readGame`) are referenced
  across `admin.js`/`player.js` exactly as defined.
```
