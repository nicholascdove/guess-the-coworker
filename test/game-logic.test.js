import { test } from "node:test";
import assert from "node:assert/strict";
import { pointsFor, HINTS_PER_ROUND, TOTAL_ROUNDS, leaderboard, validateGameDefinition, nextStatusAfterReveal, nameById } from "../src/game-logic.js";

test("constants", () => {
  assert.equal(HINTS_PER_ROUND, 5);
  assert.equal(TOTAL_ROUNDS, 3);
});

test("pointsFor: correct guess scores 6 - hintsAtGuess", () => {
  assert.equal(pointsFor({ pickId: "p1", hintsAtGuess: 1 }, "p1"), 5);
  assert.equal(pointsFor({ pickId: "p1", hintsAtGuess: 2 }, "p1"), 4);
  assert.equal(pointsFor({ pickId: "p1", hintsAtGuess: 3 }, "p1"), 3);
  assert.equal(pointsFor({ pickId: "p1", hintsAtGuess: 5 }, "p1"), 1);
});

test("pointsFor: wrong guess scores 0", () => {
  assert.equal(pointsFor({ pickId: "p2", hintsAtGuess: 1 }, "p1"), 0);
});

test("pointsFor: missing or malformed guess scores 0", () => {
  assert.equal(pointsFor(null, "p1"), 0);
  assert.equal(pointsFor(undefined, "p1"), 0);
  assert.equal(pointsFor({ hintsAtGuess: 1 }, "p1"), 0);   // missing pickId
  assert.equal(pointsFor({ pickId: null, hintsAtGuess: 1 }, "p1"), 0); // explicit null pickId
});

test("pointsFor: non-numeric or missing hintsAtGuess scores 0 (type guard)", () => {
  assert.equal(pointsFor({ pickId: "p1" }, "p1"), 0);          // missing hintsAtGuess
  assert.equal(pointsFor({ pickId: "p1", hintsAtGuess: "3" }, "p1"), 0); // string, not number
});

test("pointsFor: out-of-range hint count scores 0 (guard)", () => {
  assert.equal(pointsFor({ pickId: "p1", hintsAtGuess: 0 }, "p1"), 0);
  assert.equal(pointsFor({ pickId: "p1", hintsAtGuess: 6 }, "p1"), 0);
});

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
  assert.ok(res.errors.some((e) => /roster/i.test(e)));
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
  assert.ok(res.errors.some((e) => /round/i.test(e)));
});

test("validateGameDefinition: each round answerId must exist in roster", () => {
  const def = validDef();
  def.rounds[0].answerId = "ghost";
  const res = validateGameDefinition(def);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => /answer/i.test(e)));
});

test("validateGameDefinition: null/undefined def is invalid, not a throw", () => {
  assert.equal(validateGameDefinition(null).valid, false);
  assert.equal(validateGameDefinition(undefined).valid, false);
});

test("validateGameDefinition: whitespace-only hint is rejected", () => {
  const def = validDef();
  def.rounds[0].hints = ["a", "b", "c", "d", "   "];
  const res = validateGameDefinition(def);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => /round/i.test(e)));
});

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
