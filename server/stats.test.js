import test from "node:test";
import assert from "node:assert/strict";
import { banIdeas, filterHistory, godMastery, historyCsv, srBase, srEstimate } from "./stats.js";
import { dueAlerts, gameClock, objectiveStatus, timerAction } from "./timer.js";
import { cleanName, namesFromWords, pickEnemySide } from "./banocr.js";
import { Scout, validAccelerator } from "./scout.js";
import { Store } from "./store.js";

const god = (name, games, winRate, extra = {}) => ({ name, games, winRate, status: "open", comfort: games >= 8 && winRate >= 0.55, ...extra });

test("ban ideas rank gods several enemies are comfortable on", () => {
  const enemies = [
    { name: "A", gods: [god("Thor", 30, 0.6), god("Zeus", 5, 0.4)] },
    { name: "B", gods: [god("Thor", 12, 0.58), god("Ra", 40, 0.62)] },
    { name: "C", gods: [god("Thor", 4, 0.5), god("Loki", 9, 0.3), god("Ymir", 20, 0.7, { status: "banned" })] },
  ];
  const ideas = banIdeas(enemies);
  assert.equal(ideas[0].name, "Thor");
  assert.equal(ideas[0].count, 3);
  assert.ok(ideas.some((i) => i.name === "Ra"), "one player's comfort main still counts");
  assert.ok(!ideas.some((i) => i.name === "Ymir"), "banned gods are left out");
  assert.ok(!ideas.some((i) => i.name === "Loki"), "one player's off-pick is left out");
});

test("SR estimate leans on win chance", () => {
  const rows = [
    { won: true, delta: 60, start: "2026-12-01T10:00:00Z" },
    { won: true, delta: 70, start: "2026-12-01T11:00:00Z" },
    { won: false, delta: -50, start: "2026-12-01T12:00:00Z" },
  ];
  const base = srBase(rows);
  assert.equal(base.avgWin, 65);
  assert.equal(base.avgLoss, 50);
  assert.deepEqual(srEstimate(base, 0.5), { win: 65, loss: 50, chance: 0.5, games: 3 });
  const fav = srEstimate(base, 0.7);
  assert.ok(fav.win < 65 && fav.loss > 50);
  assert.equal(srEstimate(null, 0.5), null);
});

test("history filters by role, god and date", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  const rows = [
    { id: "a", god: "Thor", role: "Jungle", start: "2026-12-08T10:00:00Z", won: true },
    { id: "b", god: "Ra", role: "Mid", start: "2026-12-03T10:00:00Z", won: false },
    { id: "c", god: "Thor", role: "Solo", start: "2026-10-01T10:00:00Z", won: true },
  ];
  assert.deepEqual(filterHistory(rows, { god: "thor" }, now).map((r) => r.id), ["a", "c"]);
  assert.deepEqual(filterHistory(rows, { role: "Mid" }, now).map((r) => r.id), ["b"]);
  assert.deepEqual(filterHistory(rows, { range: "7d" }, now).map((r) => r.id), ["a", "b"]);
  assert.deepEqual(filterHistory(rows, { range: "custom", from: "2026-09-30", to: "2026-10-02" }, now).map((r) => r.id), ["c"]);
});

test("god mastery sums games and trends the last 10", () => {
  const rows = [];
  for (let i = 0; i < 14; i++) rows.push({ id: String(i), god: "Thor", role: "Jungle", won: i >= 10, kills: 5, deaths: i >= 10 ? 1 : 5, assists: 5, delta: i >= 10 ? 50 : -40, start: new Date(Date.UTC(2026, 10, 1 + i)).toISOString() });
  const [thor] = godMastery(rows);
  assert.equal(thor.games, 14);
  assert.equal(thor.wins, 4);
  assert.equal(thor.recent.games, 10);
  assert.ok(thor.trend.winRate > 0);
  assert.equal(thor.points.length, 14);
  assert.equal(thor.points[13].winRate, 4 / 14);
});

test("CSV escapes quotes and formula-looking cells", () => {
  const csv = historyCsv([{ start: "2026-12-08T10:00:00Z", god: 'Th"or', mode: "=cmd", won: true, kills: 1, deaths: 2, assists: 3, kda: 2, delta: -12 }]);
  const [head, line] = csv.replace(/^﻿/, "").split("\r\n");
  assert.ok(head.startsWith("date,mode,god"));
  assert.ok(line.includes('"Th""or"'));
  assert.ok(line.includes("'=cmd"));
  assert.ok(line.includes(",-12,"), "negative numbers stay numbers");
});

test("timer counts, pauses, and alerts once before a spawn", () => {
  let t = timerAction(null, { type: "start" }, 1000);
  assert.equal(gameClock(t, 61_000), 60);
  t = timerAction(t, { type: "toggle" }, 61_000);
  assert.equal(gameClock(t, 99_000), 60);
  t = timerAction(t, { type: "toggle" }, 99_000);
  assert.equal(gameClock(t, 100_000), 61);
  const status = objectiveStatus(t, { furyFirst: "300" }, 100_000);
  assert.equal(status[0].at, 300);
  assert.deepEqual(dueAlerts(269, 270, status, 30).map((a) => a.text), ["Gold Fury in 30 seconds"]);
  assert.deepEqual(dueAlerts(270, 271, status, 30), []);
  t = timerAction(t, { type: "taken", key: "fury" }, 1000 + 38_000 + 320_000);
  assert.equal(t.taken.fury, 320);
  assert.equal(objectiveStatus(t, {}, 400_000)[0].at, 560);
  t = timerAction(t, { type: "nudge", by: 10 }, 400_000);
  assert.equal(Math.round(gameClock(t, 400_000)), Math.round(gameClock(timerAction(t, { type: "noop" }), 400_000)));
});

test("ban screen names split by side and skip labels", () => {
  const w = (text, left, top, conf = 90) => ({ text, left, top, width: text.length * 12, height: 22, conf });
  const words = [w("BAN", 900, 20), w("PHASE", 950, 20), w("Zark", 100, 200), w("Solo", 100, 230), w("Anubis", 160, 230), w("Kratos_Main", 1600, 200), w("[TTV]", 1550, 300), w("Rogue", 1620, 300)];
  const sides = namesFromWords(words, 1920);
  assert.deepEqual(sides.left.map((p) => p.name), ["Zark"]);
  assert.deepEqual(sides.right.map((p) => p.name), ["Kratos_Main", "Rogue"]);
  assert.equal(pickEnemySide(sides, ["Zark"]), "right");
  assert.equal(cleanName("[ABC] Player One"), "Player One");
});

test("hotkeys need a modifier and settings reject bad values", () => {
  assert.ok(validAccelerator("Ctrl+Shift+B"));
  assert.ok(validAccelerator("F8"));
  assert.ok(!validAccelerator("B"));
  assert.ok(!validAccelerator("Ctrl+Shift+Banana"));
  const scout = new Scout({ transport: {}, store: new Store(null) });
  scout.setSettings({ hotkeys: { timer: "Ctrl+Alt+T" }, tabOrder: "stats,lobby,matches,friends", favGods: "Thor,Ra", font: "comic" });
  const s = scout.state.settings;
  assert.equal(s.hotkeys.timer, "Ctrl+Alt+T");
  assert.equal(s.hotkeys.banshot, "Ctrl+Shift+B", "other hotkeys stay");
  assert.equal(s.tabOrder, "stats,lobby,matches,friends");
  assert.equal(s.favGods, "Thor,Ra");
  assert.equal(s.font, "default");
  scout.setSettings({ hotkeys: { timer: "T" }, tabOrder: "stats,lobby", favGods: "Nobody" });
  assert.equal(scout.state.settings.hotkeys.timer, "Ctrl+Alt+T");
  assert.equal(scout.state.settings.tabOrder, "stats,lobby,matches,friends");
  assert.equal(scout.state.settings.favGods, "Thor,Ra");
});

test("timer follows Smitesource's game clock until you take over", async () => {
  const { syncTimer } = await import("./timer.js");
  const now = Date.parse("2026-12-08T20:00:00Z");
  const live = { id: "m1", clockStart: "2026-12-08T19:55:00Z", exact: true };
  let t = syncTimer(null, live, now, 0);
  assert.equal(gameClock(t, now), 300, "starts at the listed game time");
  t = timerAction(t, { type: "taken", key: "fury" }, now);
  t = syncTimer(t, { ...live, clockStart: "2026-12-08T19:55:03Z" }, now, 0);
  assert.equal(gameClock(t, now), 297, "a corrected clock is followed");
  assert.equal(t.taken.fury, 300, "kills you marked stay");
  t = timerAction(t, { type: "nudge", by: 5 }, now);
  t = syncTimer(t, live, now, 0);
  assert.equal(gameClock(t, now), 302, "your nudge wins for this match");
  t = syncTimer(t, { id: "m2", clockStart: "2026-12-08T19:59:00Z" }, now, 0);
  assert.equal(gameClock(t, now), 60);
  assert.equal(t.taken.fury, null, "a new match clears kills");
  assert.equal(syncTimer(t, null, now).startedAt, null, "the match ending stops it");
});

test("match boards carry the game clock start", async () => {
  const { normalizeMatch } = await import("./model.js");
  const { matchPage, MATCH_ID } = await import("./fixtures/pages.js");
  const m = normalizeMatch(matchPage, MATCH_ID);
  // Anchored on the match start; the pre-game gap is added by the timer.
  assert.equal(m.clockStart, "2026-12-07T03:44:48.870Z");
});

test("timer spawn rules: Fury respawns in 4:00, Giant comes 1:00 after the Pyromancer or at 19:00", async () => {
  const { objectiveStatus, timerAction } = await import("./timer.js");
  let t = timerAction(null, { type: "start" }, 1000);
  let [fury, giant] = objectiveStatus(t, {}, 1000);
  assert.equal(fury.at, 300);
  assert.equal(giant.at, 1140);
  assert.equal(giant.latest, true);
  t = timerAction(t, { type: "pyro" }, 701_000);
  giant = objectiveStatus(t, {}, 701_000)[1];
  assert.equal(giant.at, 760);
  assert.equal(giant.latest, false);
  t = timerAction(t, { type: "taken", key: "fury" }, 401_000);
  assert.equal(objectiveStatus(t, {}, 401_000)[0].at, 640);
});

test("a sync sets the clock to the in-game time, and the learned gap starts later matches", async () => {
  const { syncTimer, timerAction, gameClock, learnedOffset } = await import("./timer.js");
  const lobby = Date.parse("2026-12-09T04:00:00Z");
  let t = syncTimer(null, { id: "m1", clockStart: new Date(lobby).toISOString() }, lobby + 400_000, null);
  assert.equal(Math.round(gameClock(t, lobby + 400_000)), 90, "default: 0:00 about 5:10 after the match start");
  assert.equal(t.estimated, true);
  t = timerAction(t, { type: "set", at: 130 }, lobby + 300_000);
  assert.equal(Math.round(gameClock(t, lobby + 300_000)), 130);
  assert.equal(learnedOffset([170, 160, 400, 175]), 173);
  const next = syncTimer(null, { id: "m2", clockStart: new Date(lobby).toISOString() }, lobby + 300_000, 170);
  assert.equal(Math.round(gameClock(next, lobby + 300_000)), 130);
  assert.equal(next.estimated, false);
});

test("pre-game gap is measured from finished matches, and objective counts mark kills", async () => {
  const { pregameSamples, learnedOffset, autoTaken, timerAction } = await import("./timer.js");
  const rows = [
    { duration: 2575, gameSeconds: 2262, gameSecondsEstimated: true },
    { duration: 2400, gameSeconds: 2160, gameSecondsEstimated: false },
    { duration: 1800, gameSeconds: 1550, gameSecondsEstimated: false },
  ];
  assert.deepEqual(pregameSamples(rows), [240, 250]);
  assert.equal(learnedOffset(pregameSamples(rows)), 245);
  let t = timerAction(null, { type: "start" }, 1_000);
  const none = { order: { fury: 0, giant: 0 }, chaos: { fury: 0, giant: 0 } };
  const fury = { order: { fury: 1, giant: 0 }, chaos: { fury: 0, giant: 0 } };
  t = autoTaken(t, none, fury, 361_000, 541_000, 545_000);
  assert.equal(t.taken.fury, 450, "middle of the window between the two reads");
  assert.equal(t.autoTaken.fury, true);
  const pressed = timerAction(timerAction(null, { type: "start" }, 1_000), { type: "taken", key: "fury" }, 421_000);
  assert.equal(autoTaken(pressed, none, fury, 361_000, 541_000, 545_000).taken.fury, 420, "your press wins");
});
