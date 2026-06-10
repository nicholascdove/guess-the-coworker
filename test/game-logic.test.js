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
