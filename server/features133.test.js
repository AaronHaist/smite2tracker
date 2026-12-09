import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "./store.js";
import { Scout } from "./scout.js";
import { formOf, laneOpponent, metBefore, srMilestone } from "./model.js";
import { duoRecord } from "./stats.js";

const quiet = { readProfile: async () => ({ ok: false }), readMatch: async () => ({ ok: false }), searchPlayers: async () => ({ rows: [] }) };
const ME = "11111111-1111-4111-8111-111111111111";
const DUO = "22222222-2222-4222-8222-222222222222";
const X = "33333333-3333-4333-8333-333333333333";
const board = (id, start, mates, enemies, won) => ({
  id,
  start,
  complete: true,
  winningTeam: won ? 1 : 2,
  order: [{ profileId: ME, team: 1 }, ...mates.map((m) => ({ profileId: m, team: 1 }))],
  chaos: enemies.map((m) => ({ profileId: m, team: 2 })),
});

test("1.33: duo record with and without them", () => {
  const boards = [board("a", "2026-12-01T10:00:00Z", [DUO], [], true), board("b", "2026-12-01T11:00:00Z", [DUO], [], false), board("c", "2026-12-01T12:00:00Z", [], [DUO], true)];
  assert.deepEqual(duoRecord(ME, DUO, boards), { with: 2, withWins: 1, without: 1, withoutWins: 1 });
});

test("1.33: 'met before' remembers the last match together", () => {
  const boards = [board("a", "2026-12-01T10:00:00Z", [X], [], true), board("b", "2026-12-02T10:00:00Z", [], [X], false)];
  const met = metBefore({ id: "now", order: [{ profileId: ME, team: 1 }], chaos: [{ profileId: X, team: 2 }] }, ME, boards)[X];
  assert.equal(met.lastMatch, "b");
  assert.equal(met.lastWith, false);
});

test("1.33: tilt needs 3 losses in a row today", () => {
  const now = new Date(2026, 11, 9, 20, 0).getTime();
  const at = (h) => new Date(2026, 11, 9, h).toISOString();
  const yesterday = new Date(2026, 11, 8, 22).toISOString();
  assert.equal(formOf([{ won: false, start: at(19) }, { won: false, start: at(18) }, { won: false, start: at(17) }], [], {}, now).tilt, 3);
  assert.equal(formOf([{ won: false, start: at(19) }, { won: false, start: at(18) }, { won: false, start: yesterday }], [], {}, now).tilt, 0);
  assert.equal(formOf([{ won: true, start: at(19) }, { won: false, start: at(18) }, { won: false, start: at(17) }, { won: false, start: at(16) }], [], {}, now).tilt, 0);
});

test("1.33: rank milestones: a new tier, a new peak, nothing on a loss", () => {
  const gold3 = { id: ME, sr: 2190, peakSr: 2300, tier: { name: "Gold 3" } };
  assert.equal(srMilestone(gold3, { id: ME, sr: 2210, peakSr: 2300, tier: { name: "Gold 2" } }).kind, "tier");
  const gold2 = { id: ME, sr: 2290, peakSr: 2300, tier: { name: "Gold 2" } };
  assert.equal(srMilestone(gold2, { id: ME, sr: 2310, peakSr: 2310, tier: { name: "Gold 2" } }).kind, "peak");
  assert.equal(srMilestone(gold2, { id: ME, sr: 2280, peakSr: 2300, tier: { name: "Gold 2" } }), null);
  assert.equal(srMilestone(gold2, { id: X, sr: 2400, peakSr: 2400, tier: { name: "Gold 1" } }), null);
});

test("1.33: lane opponent is the enemy in your role", () => {
  const match = { order: [{ profileId: ME, team: 1, role: "Mid" }, { profileId: DUO, team: 1, role: "Jungle" }], chaos: [{ profileId: X, team: 2, role: "Mid" }] };
  assert.equal(laneOpponent(match, ME).profileId, X);
  assert.equal(laneOpponent({ order: [{ profileId: ME, team: 1, role: null }], chaos: [] }, ME), null);
});

test("1.33: rating a teammate sets Good teammate or Avoid and keeps the note", () => {
  const scout = new Scout({ transport: quiet, store: new Store() });
  scout.setPlayer({ id: ME, name: "Me" });
  scout.stop();
  scout.setNote(X, { name: "X", note: "good rotations", tags: ["carry"] });
  scout.rateTeammate(X, { rating: "up" });
  assert.deepEqual(scout.store.get("notes", X).value.tags.sort(), ["carry", "good"]);
  scout.rateTeammate(X, { rating: "down" });
  assert.deepEqual(scout.store.get("notes", X).value.tags.sort(), ["avoid", "carry"]);
  scout.rateTeammate(X, { rating: null });
  assert.deepEqual(scout.store.get("notes", X).value.tags, ["carry"]);
  assert.equal(scout.store.get("notes", X).value.note, "good rotations");
});

test("1.33: the daily summary comes once, after the hour set, only on a day you played", () => {
  const scout = new Scout({ transport: quiet, store: new Store() });
  scout.setPlayer({ id: ME, name: "Me" });
  scout.stop();
  const day = (h, m = 0) => new Date(2026, 11, 9, h, m).getTime();
  assert.equal(scout.dailySummary(day(22)), null, "off by default");
  scout.setSettings({ dailySummary: "21" });
  assert.equal(scout.dailySummary(day(22)), null, "no games today");
  scout.keepHistory([
    { id: "aaaaaaaa-0000-4000-8000-000000000001", player: ME, start: new Date(day(18)).toISOString(), won: true, delta: 20 },
    { id: "aaaaaaaa-0000-4000-8000-000000000002", player: ME, start: new Date(day(19)).toISOString(), won: false, delta: -15 },
  ]);
  assert.equal(scout.dailySummary(day(20, 59)), null, "too early");
  const s = scout.dailySummary(day(21, 5));
  assert.equal(s.title, "Today: 1 win, 1 loss, +5 SR");
  assert.equal(scout.dailySummary(day(22)), null, "once a day");
});
