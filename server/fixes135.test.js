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

test("1.38: a profile read without rank and season numbers keeps the last good ones and is read again next time", async () => {
  let withStats = true;
  const transport = {
    ...quiet,
    readProfile: async () => ({ ok: true, header: { playerUuid: B, displayName: "B" }, stats: withStats ? { currentRank: { sr: 1400, tier: "Silver 3" }, totals: { totalMatches: 9, wins: 6, losses: 3 } } : null, matches: [] }),
  };
  let now = 1_000_000;
  const scout = new Scout({ transport, store: new Store(), now: () => now });
  const first = await scout.profile(B, 0, { live: false });
  assert.equal(first.profile.sr, 1400);
  withStats = false;
  now += 60_000;
  const second = await scout.profile(B, 0, { live: false });
  assert.equal(second.profile.sr, 1400, "kept from the good read");
  assert.equal(second.profile.wins, 6);
  const third = await scout.profile(B, 10 * 60_000, { live: false });
  assert.equal(third.cached, false, "the partial read is not reused as fresh");
  scout.stop();
});

test("1.38: Compare's SR change counts ranked games only and skips a placement jump", async () => {
  const { recentOf } = await import("./model.js");
  const r = recentOf([
    { won: true, queue: "ranked_conquest", delta: 1539, srStart: 0 },
    { won: true, queue: "ranked_conquest", delta: 18, srStart: 1382 },
    { won: false, queue: "ranked_conquest", delta: -14, srStart: 1396 },
    { won: true, queue: "casual_conquest", delta: 40, srStart: 900 },
  ]);
  assert.equal(r.srChange, 4);
  assert.equal(r.srGames, 2);
});
