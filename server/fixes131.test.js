import test from "node:test";
import assert from "node:assert/strict";
import { currentStreak, recentOf } from "./model.js";
import { sessionBuckets, sessionsOf } from "./stats.js";

const NOW = Date.parse("2026-12-09T20:00:00Z");
const h = 3600_000;
const game = (hoursAgo, won, extra = {}) => ({ id: `g${hoursAgo}`, start: new Date(NOW - hoursAgo * h).toISOString(), won, ...extra });

test("1.31: sessions split on a 3-hour break, newest first, with times", () => {
  const rows = [game(1, true, { delta: 20 }), game(2, false, { delta: -15 }), game(30, true), game(31, true)];
  const s = sessionsOf(rows);
  assert.equal(s.length, 2);
  assert.equal(s[0].games, 2);
  assert.equal(s[0].srChange, 5);
  assert.deepEqual(s[0].results, [false, true], "oldest game of the session first");
  assert.ok(Date.parse(s[0].start) > Date.parse(s[1].start));
  const b = sessionBuckets(rows);
  assert.equal(b[0].games, 2, "two sessions, two first games");
  assert.equal(b[1].games, 2);
});

test("1.31: a losing streak ends at a break between sessions", () => {
  const rows = [game(0.5, false), game(1, false), game(20, false), game(21, false)];
  assert.equal(currentStreak(rows, NOW).count, 2);
});

test("1.31: compare's recent games average the last games", () => {
  const rows = [
    game(1, true, { kills: 4, deaths: 2, assists: 6, damage: 20000, role: "Mid", god: "Ra", delta: 18, mode: "Ranked Conquest" }),
    game(2, false, { kills: 2, deaths: 4, assists: 2, damage: 10000, role: "Mid", god: "Ra", delta: -14, mode: "Conquest" }),
    game(3, null),
  ];
  const r = recentOf(rows);
  assert.equal(r.games, 2, "games without a result are left out");
  assert.equal(r.winRate, 0.5);
  assert.equal(r.damage, 15000);
  assert.equal(r.srChange, 18, "since 1.38 only ranked games count toward SR change");
  assert.equal(r.role, "Mid");
  assert.equal(r.ranked, 1);
  assert.equal(r.gods[0].name, "Ra");
  assert.equal(r.kda, (6 + 8) / 6);
  assert.equal(recentOf([]), null);
});

import { Scout } from "./scout.js";
import { Store } from "./store.js";

test("1.31: switching profiles keeps each one's duo and goal", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";
  const D = "33333333-3333-4333-8333-333333333333";
  const scout = new Scout({ transport: { readProfile: async () => ({ ok: false }), readMatch: async () => ({ ok: false }), searchPlayers: async () => ({ rows: [] }) }, store: new Store(null) });
  scout.refresh = async () => scout.snapshot();
  scout.start = () => {};
  scout.setPlayer({ id: A, name: "A" });
  scout.setDuo({ id: D, name: "Duo" });
  scout.setPlayer({ id: B, name: "B" });
  assert.equal(scout.state.settings.duo, null, "B has no duo");
  assert.deepEqual(scout.state.friendsLive, []);
  scout.setPlayer({ id: A, name: "A" });
  assert.equal(scout.state.settings.duo?.id, D, "A's duo comes back");
});
