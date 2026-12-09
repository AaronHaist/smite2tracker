import test from "node:test";
import assert from "node:assert/strict";
import { playTimes, tiltCurve, srSeries, lengthBuckets, aspectSplit, itemName, teammates } from "./stats.js";

const at = (iso, won, extra = {}) => ({ start: iso, won, ...extra });

test("playTimes buckets by weekday and 4-hour block", () => {
  // 2026-12-07 is a Monday.
  const rows = [];
  for (let i = 0; i < 5; i++) rows.push(at(new Date(2026, 11, 7, 21, i).toISOString(), i < 4));
  rows.push(at(new Date(2026, 11, 8, 9).toISOString(), false));
  rows.push(at(new Date(2026, 11, 8, 9).toISOString(), null));
  const { cells, best } = playTimes(rows);
  assert.equal(cells[0][5].games, 5);
  assert.equal(cells[0][5].wins, 4);
  assert.equal(cells[1][2].games, 1, "game without a result is skipped");
  assert.equal(best.day, 0);
  assert.equal(best.block, 5);
});

test("tiltCurve counts game number inside a session", () => {
  const base = Date.parse("2026-12-07T18:00:00Z");
  const h = 3600e3;
  const rows = [
    at(new Date(base).toISOString(), true),
    at(new Date(base + 0.5 * h).toISOString(), false),
    at(new Date(base + 1 * h).toISOString(), false),
    at(new Date(base + 10 * h).toISOString(), true), // new session
  ];
  const curve = tiltCurve(rows, 3);
  assert.equal(curve[0].games, 2);
  assert.equal(curve[0].wins, 2);
  assert.equal(curve[1].games, 1);
  assert.equal(curve[2].games, 1);
});

test("srSeries is sorted and skips rows without SR", () => {
  const s = srSeries([
    at("2026-12-07T20:00:00Z", true, { srEnd: 1520 }),
    at("2026-12-07T19:00:00Z", false, { srEnd: 1500 }),
    at("2026-12-07T21:00:00Z", true, {}),
  ]);
  assert.deepEqual(s.map((p) => p.sr), [1500, 1520]);
});

test("lengthBuckets splits at 20 and 35 minutes", () => {
  const b = lengthBuckets([
    at("2026-12-07T20:00:00Z", true, { duration: 15 * 60 }),
    at("2026-12-07T20:00:00Z", false, { duration: 30 * 60 }),
    at("2026-12-07T20:00:00Z", true, { duration: 40 * 60 }),
    at("2026-12-07T20:00:00Z", true, {}),
  ]);
  assert.deepEqual(b.map((x) => x.games), [1, 1, 1]);
  assert.equal(b[0].winRate, 1);
});

test("aspectSplit groups base and aspects", () => {
  const a = aspectSplit([
    at("2026-12-07T20:00:00Z", true),
    at("2026-12-07T20:00:00Z", false, { aspect: "Aspect of Fury" }),
  ]);
  assert.deepEqual(a.map((x) => x.name).sort(), ["Aspect of Fury", "Base"]);
});

test("itemName makes readable names", () => {
  assert.equal(itemName("https://x/Icon_T3_BookofThroth.png"), "Book of Throth");
  assert.equal(itemName("Icon_T3_SandsOfTime.png").toLowerCase(), "sands of time");
});

test("teammates needs 2 games on your side", () => {
  const board = (won) => ({
    complete: true,
    start: "2026-12-07T20:00:00Z",
    winningTeam: won ? 1 : 2,
    order: [
      { profileId: "me", team: 1, name: "Me" },
      { profileId: "pal", team: 1, name: "Pal" },
    ],
    chaos: [{ profileId: "foe", team: 2, name: "Foe" }],
  });
  const rows = teammates("me", [board(true), board(false), { complete: false }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "pal");
  assert.equal(rows[0].winRate, 0.5);
  assert.deepEqual(teammates(null, [board(true)]), []);
});
