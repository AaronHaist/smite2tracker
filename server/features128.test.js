import test from "node:test";
import assert from "node:assert/strict";
import { compareProfiles, formOf, lobbyText, teamSummary, youVsLobby } from "./model.js";
import { Scout } from "./scout.js";
import { Store } from "./store.js";

const NOW = Date.parse("2026-12-09T20:00:00Z");
const row = (i, won, god = "Thor") => ({ id: `m${i}`, start: new Date(NOW - (i + 1) * 3600_000).toISOString(), won, god });

test("1.28: form shows the last 5, today's record, the run and new gods", () => {
  const rows = [row(0, false, "Bellona"), row(1, false, "Bellona"), row(2, false), row(3, true), row(4, true), row(5, true)];
  const f = formOf(rows, [{ name: "Thor" }], { games: 200, winRate: 0.5, kda: 2 }, NOW);
  assert.deepEqual(f.last, [false, false, false, true, true]);
  assert.deepEqual(f.run, { won: false, count: 3 });
  assert.equal(f.lately[0].name, "Bellona");
  assert.equal(f.lately[0].games, 2);
  assert.equal(f.smurf, false);
  assert.ok(f.today.losses >= 3);
  assert.equal(formOf([], [], { games: 20, winRate: 0.8, kda: 3 }, NOW).smurf, true);
});

test("1.28: team summary finds role clashes and hot streaks", () => {
  const players = [{ profileId: "a", name: "A" }, { profileId: "b", name: "B" }, { profileId: "c", name: "C" }];
  const favs = {
    a: { winRate: 0.5, games: 100, roles: [{ role: "Jungle" }], gods: [{ games: 10, winRate: 0.6 }], form: { run: { won: true, count: 4 } } },
    b: { winRate: 0.6, games: 50, preferredRole: "Jungle", gods: [] },
    c: { failed: true },
  };
  const s = teamSummary(players, favs);
  assert.equal(s.loaded, 2);
  assert.equal(s.games, 150);
  assert.equal(s.comfort, 1);
  assert.equal(s.hot, 1);
  assert.deepEqual(s.clashes, [{ role: "Jungle", names: ["A", "B"] }]);
});

test("1.28: lobby text hides other names in streamer mode", () => {
  const match = { mode: "Ranked Conquest", live: true, order: [{ profileId: "me", name: "Me", god: "Ra" }], chaos: [{ profileId: "x", name: "Secret", god: "Thor" }] };
  const favs = { x: { tier: { name: "Gold 1" }, sr: 2400, winRate: 0.55, games: 80, roles: [{ role: "Solo" }], gods: [{ name: "Thor" }] } };
  const text = lobbyText(match, favs, "me", { hideNames: true });
  assert.match(text, /▶ Me on Ra/);
  assert.match(text, /Chaos 1 on Thor · Gold 1 2400 SR · 55% wins in 80 games · mains Solo/);
  assert.doesNotMatch(text, /Secret/);
});

test("1.28: compare lines up both players and shared gods", () => {
  const a = { id: "a", name: "A", sr: 2000, winRate: 0.55, kda: 2.5, games: 100, topGods: [{ name: "Thor", games: 20 }, { name: "Ra", games: 5 }] };
  const b = { id: "b", name: "B", sr: 2200, winRate: 0.5, kda: 3, games: 80, topGods: [{ name: "Thor", games: 9 }, { name: "Loki", games: 30 }] };
  const c = compareProfiles(a, b, { now: NOW });
  assert.equal(c.shared, 1);
  assert.equal(c.gods[0].name, "Thor");
  assert.deepEqual(c.edge, { sr: "b", peak: null, winRate: "a", kda: "b", games: "a" });
});

test("1.28: you vs the lobby ranks your stats", () => {
  const p = (id, team, damage) => ({ profileId: id, team, damage, kda: 2, gold: 10000 });
  const match = { order: [p("me", 1, 30000), p("b", 1, 10000)], chaos: [p("c", 2, 40000), p("d", 2, 5000)] };
  const r = youVsLobby(match, "me").rows.find((x) => x.key === "damage");
  assert.equal(r.rank, 2);
  assert.equal(r.of, 4);
  assert.equal(r.team, 20000);
});

test("1.28: match notes save, clear, and reach history and the snapshot", () => {
  const scout = new Scout({ transport: {}, store: new Store(null) });
  const id = "11111111-1111-4111-8111-111111111111";
  scout.state.player = { id: "me" };
  scout.state.matches = [{ id, start: "2026-12-01T10:00:00Z", won: true }];
  assert.equal(scout.setMatchNote(id, "  threw at giant ").ok, true);
  assert.equal(scout.snapshot().matchNotes[id], "threw at giant");
  assert.equal(scout.history()[0].note, "threw at giant");
  scout.setMatchNote(id, "");
  assert.equal(scout.snapshot().matchNotes[id], undefined);
  assert.equal(scout.setMatchNote("nope", "x").ok, false);
});
