import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "./store.js";
import { Scout } from "./scout.js";
import { goalProgress } from "./model.js";

const quiet = { readProfile: async () => ({ ok: false }), readMatch: async () => ({ ok: false }), searchPlayers: async () => ({ rows: [] }) };
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

test("1.35: the rank goal bar counts from the start of the tier you were in, so it is never empty", () => {
  const g = goalProgress({ name: "Gold 1", from: 2390 }, 2390);
  assert.equal(g.from, 2200);
  assert.equal(g.fromTier, "Gold 2");
  assert.equal(g.progress, 0.95);
  assert.ok(goalProgress({ name: "Gold 1" }, 2250).progress > 0);
});

test("1.35: logging out takes the duo and goal off screen and brings them back for that profile", () => {
  const scout = new Scout({ transport: quiet, store: new Store() });
  scout.setPlayer({ id: A, name: "A" });
  scout.setSettings({ goal: "Gold 1" });
  scout.setPlayer(null);
  assert.equal(scout.snapshot().settings.goal, null);
  scout.setPlayer({ id: B, name: "B" });
  assert.equal(scout.snapshot().settings.goal, null, "another profile does not inherit A's goal");
  scout.setPlayer(null);
  scout.setPlayer({ id: A, name: "A" });
  assert.equal(scout.snapshot().settings.goal?.name, "Gold 1");
  scout.stop();
});
