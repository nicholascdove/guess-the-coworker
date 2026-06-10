# Guess-the-Coworker Score Tracker — Design

**Date:** 2026-06-10
**Status:** Approved design, pre-implementation

## 1. Purpose

A live score tracker for a "guess the co-worker" icebreaker game, run by an
admin and played by a room of co-workers on their own devices.

Game rules:

- The game has **3 rounds**. Each round features one mystery co-worker (the answer).
- Each round has **5 hints**, revealed one at a time by the admin.
- Players guess who the co-worker is. The goal is to guess with the **fewest hints**.
- Scoring for a **correct** guess depends on how many hints were visible when the
  guess was submitted: 1 hint → 5 pts, 2 → 4, 3 → 3, 4 → 2, 5 → 1.
- A **wrong** guess (or no guess) → 0 pts.

The admin controls pacing: hints are revealed on the admin's command, and the
answer is not revealed until the admin decides. Players may submit a guess at any
point during a round; the guess locks immediately and captures the hint count at
that moment.

## 2. Roles & devices

- **Admin** — one person on a **laptop**. Runs setup and controls the game.
- **Players** — co-workers on **laptop or mobile**. Player screens must be
  **responsive / mobile-friendly**; the admin panel is optimized for laptop width.

## 3. Key product decisions (from brainstorming)

| Decision | Choice |
| --- | --- |
| Hosting / backend | Static frontend on **GitHub Pages** + **Firebase Firestore** for live state |
| Frontend stack | **Vanilla JS (ES modules)**, no build step, Firebase Web SDK via CDN |
| Guess input | Players **pick from a roster list** (admin-loaded pool); exact auto-scoring |
| Guess locking | **Lock on submit, final** — one guess per round, hint count captured at submit |
| Game lifecycle | **One game at a time**, resettable / overwritable; no saved history |
| Access control | **Admin passcode** (soft gate) + **player display name only**; identity persists across refresh |
| Reveal flow | After each round: reveal answer + per-player result + **running leaderboard** |

## 4. Architecture

A static site talking to Firestore. No server, no build step.

The security model that makes this safe **without Firebase Auth**: the answers and
unrevealed hints **never enter Firestore**. They live only in the admin's browser
(loaded via the setup form, persisted in `localStorage`). Firestore only ever holds
what players are allowed to see. A curious player inspecting the database in
dev-tools finds no answers — there is nothing secret there.

- **Admin's browser** holds the full game definition: roster + 3 answers + 15 hints.
- Admin **writes to Firestore** only: the roster (names are not secret), the hints
  revealed *so far*, the current round/status, and — at reveal — the answer and
  updated scores.
- **Players' browsers** subscribe to that public state and write only their own guess.
- **Scoring runs in the admin's browser** at reveal time (admin knows the answer
  locally), then writes final scores to each player document.

### Data flow per round

1. Admin starts round N → Firestore `status=in_round`, `currentRound=N`,
   `revealedHints=[]`, `roundRevealed=false`, `revealedAnswerId=null`.
2. Admin reveals next hint → admin appends `answers[N].hints[k]` (from local config)
   into `revealedHints`. Players see hints accumulate live.
3. A player submits a guess → writes `roundGuesses[N] = {pickId, hintsAtGuess, lockedAt}`
   to their own player doc. `hintsAtGuess = revealedHints.length` at that moment.
4. Admin reveals the answer → admin reads all player guesses, computes points,
   adds to each `totalScore`, sets `revealedAnswerId` and `roundRevealed=true`,
   `status=round_reveal`. Players see their result + the running leaderboard.
5. Next round, or finish after round 3 (`status=finished`).

## 5. Data model (Firestore)

```
games/current  (single document — "one game at a time")
  status:           "idle" | "lobby" | "in_round" | "round_reveal" | "finished"
  roster:           [{ id, name }]        // pickable pool; names not secret
  totalRounds:      3
  currentRound:     0..2  (-1 when idle)
  revealedHints:    [string]              // only hints shown so far this round
  roundRevealed:    bool
  revealedAnswerId: string | null         // set only after admin reveals
  scoredRounds:     [number]              // rounds already scored (idempotency guard)

games/current/players/{playerId}
  name:         string
  totalScore:   number
  roundGuesses: { "<roundIndex>": { pickId, hintsAtGuess, lockedAt } }
```

- **Leaderboard** = the `players` subcollection ordered by `totalScore` descending.
- The full secret game definition (roster + per-round `answerId` + 5 hints each)
  lives only in the admin's `localStorage`, with **JSON export/import** so the admin
  can back it up or move to another device.

## 6. Screens & flow

### Admin (laptop)

1. **Passcode gate** — soft gate to reveal admin controls (client-side compare;
   not a security boundary).
2. **Setup** — add roster names; for each of 3 rounds, pick the answer from the
   roster and type 5 hints. **Export / Import JSON.** "Open lobby" publishes the
   roster and sets `status=lobby`.
3. **Control panel** — per round: *Start round* → *Reveal next hint* (×5) →
   *Reveal answer* (computes + writes scores) → *Next round*. After round 3:
   *Final results*. A **Reset game** button clears Firestore state + players and
   local config.

### Player (laptop or mobile, responsive)

1. **Join** — type a display name; a generated `playerId` is stored in `localStorage`
   so identity persists across refresh.
2. **Lobby** — "waiting for the game to start."
3. **In round** — hints accumulate; pick a name from the roster; **Submit locks it**
   (captures visible-hint count). UI disables changes after submit. Guessing is
   disabled until ≥1 hint is shown.
4. **Reveal** — "Correct! +4" or "It was Jordan — 0 pts," then the running leaderboard.
5. Repeat for 3 rounds → final leaderboard.

## 7. Scoring (pure, unit-tested)

```
pointsFor(guess, answerId):
  if guess is missing            -> 0
  if guess.pickId !== answerId   -> 0
  else                           -> 6 - guess.hintsAtGuess
        // hint 1 -> 5, 2 -> 4, 3 -> 3, 4 -> 2, 5 -> 1
```

- Guessing disabled until ≥1 hint shown, so `hintsAtGuess` is always 1–5.
- Reveal is **idempotent**: `scoredRounds` guards against double-applying a round's
  points if the admin double-clicks *Reveal answer*.

## 8. Edge cases & decisions

- **Join mid-game** — allowed; rounds the player missed score 0.
- **No guess in a round** — 0 points.
- **Duplicate display names** — allowed (identity is the generated id); not enforced.
- **Admin refresh** — fine; config restored from `localStorage`. Switching devices →
  re-import the JSON.
- **Security honesty** — without Firebase Auth, Firestore rules cannot verify the
  passcode, so write rules are permissive. Residual risk: someone with the URL +
  Firebase config could write junk to the game doc. Acceptable for an internal
  icebreaker; **answers remain safe** because they are never in Firestore. A future
  upgrade to Firebase Auth would close this if ever needed.

## 9. Code structure & testing

```
index.html
styles.css
src/firebase.js          // Firebase init + config (public client keys)
src/game-logic.js        // PURE scoring/state helpers — unit tested
src/admin.js             // setup + control panel
src/player.js            // join + play
src/ui.js                // small state -> render helpers
test/game-logic.test.js  // node:test
```

- **Test-driven** for `game-logic.js` (pure functions: `pointsFor`, score
  aggregation, round-state transitions). Tests run with `node:test` once the local
  Node install is repaired.
- DOM/Firestore glue is thin and validated manually against a real Firebase project.

## 10. Deployment

- **GitHub Pages** serving the repo root (vanilla, no build).
- A **free Firebase project** with Firestore enabled; config pasted into
  `src/firebase.js` (public client keys are safe to commit).
- Firestore security rules: permissive for the `games/current` doc and its
  `players` subcollection (see §8 trade-off). Documented in the README with the
  exact Firebase setup steps.

## 11. Known prerequisite / environment note

The local Node install (Homebrew node 22.8.0) is currently broken — it links
against `icu4c` v74 but the system has v78. `brew reinstall node` fixes it. Node is
**not needed to ship** (no build step) but **is needed to run the unit tests**
locally. To be repaired before/at implementation.

## 12. Out of scope (YAGNI)

- Saved game history / multiple concurrent games.
- Real user accounts / OAuth.
- Free-text guessing and fuzzy name matching.
- Server-side scoring / Cloud Functions.
- Admin-side anti-cheat beyond the passcode soft gate.
