import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketFor, buildScript, hasBlockedWord, isLegal, pointsFor, rateLimiter, scorecard } from "../src/logic.js";
import { answer, isOutOfScope, matchIntent } from "../src/ask.js";

test("buckets and points", () => {
  assert.equal(bucketFor(5), "0-5");
  assert.equal(bucketFor(6), "6-10");
  assert.equal(bucketFor(11), "11+");
  assert.equal(pointsFor("6-10", "6-10"), 10);
  assert.equal(pointsFor("0-5", "6-10"), 3);
  assert.equal(pointsFor("0-5", "11+"), 0);
});

test("wides and no-balls are not legal balls", () => {
  const script = buildScript();
  for (const n of [1, 2]) {
    const balls = script.filter((b) => b.innings === n);
    const card = scorecard(script).innings[n - 1];
    assert.equal(card.legal, balls.filter(isLegal).length);
    assert.equal(card.runs, balls.reduce((s, b) => s + b.runsBat + b.extras, 0));
    assert.ok(card.legal <= 120 && card.wickets <= 10);
  }
});

test("the demo script is the same every time", () => assert.deepEqual(buildScript(), buildScript()));

test("chat limit is 5 per 10 seconds", () => {
  const ok = rateLimiter(5, 10_000);
  for (let i = 0; i < 5; i++) assert.ok(ok("a", i));
  assert.equal(ok("a", 9_999), false);
  assert.ok(ok("a", 10_001));
});

test("word filter", () => {
  assert.ok(hasBlockedWord("you chutiya"));
  assert.equal(hasBlockedWord("what a classic shot"), false);
});

test("answers come from the data and unknowns are refused", () => {
  const card = scorecard(buildScript().slice(0, 30));
  const top = Object.entries(card.innings[0].batters).sort((a, b) => b[1].runs - a[1].runs)[0];
  assert.equal(matchIntent("who is the top scorer?", card), "top_scorer");
  assert.match(answer("top_scorer", "", card, null), new RegExp(`${top[0]}.*${top[1].runs}`));
  assert.ok(isOutOfScope("who will win?"));
  assert.equal(matchIntent("what is the capital of France", card), null);
});
