import test from "node:test";
import assert from "node:assert/strict";
import { cdnImage, liveMatchId, normalizeListedMatch, normalizeLive, normalizeMatch, normalizeProfile, rankArtUrl, roleIcon, streakOf, tierForSr } from "./model.js";
import { MATCH_ID, PROFILE_ID, matchPage, profilePage } from "./fixtures/pages.js";

test("SR maps onto the Smitesource ladder", () => {
  assert.equal(tierForSr(1809).name, "Silver 1");
  assert.equal(tierForSr(1799).name, "Silver 2");
  assert.equal(tierForSr(150).name, "Clay");
  assert.equal(tierForSr(5200).name, "Demigod");
  assert.equal(tierForSr(9000).name, "Deity");
  assert.equal(tierForSr(null), null);
});

test("rank art is the shield file alone, from the public CDN", () => {
  assert.match(rankArtUrl(tierForSr(1809)), /SeasonRankArt\/t_FE_SeasonRank_Silver_1\.png$/);
  assert.match(rankArtUrl(tierForSr(6700)), /t_FE_SeasonRank_Deity\.png$/);
  assert.match(cdnImage("Gods/XingTian/Default/t_GodPortrait_XingTian.png", 80), /^https:\/\/cdn\.smitesource\.com\/cdn-cgi\/image\/width=80.*\/Gods\/XingTian\//);
  assert.match(roleIcon("Middle"), /T_GodRole_Mid_Small\.png$/);
});

test("a profile page becomes rank, SR, peak and usual gods", () => {
  const p = normalizeProfile(profilePage, PROFILE_ID);
  assert.equal(p.name, "AaronPlusOne");
  assert.equal(p.also, "HasteLuck");
  assert.equal(p.tier.name, "Silver 1");
  assert.equal(p.sr, 1809);
  assert.equal(p.peakSr, 1936);
  assert.equal(p.wins, 13);
  assert.deepEqual(p.topGods.map((g) => g.name), ["Sobek", "Pele"]);
});

test("the page's own match list becomes real history rows, not page labels", () => {
  const row = normalizeListedMatch(profilePage.matches[0]);
  assert.equal(row.id, MATCH_ID);
  assert.equal(row.god, "Sobek");
  assert.equal(row.role, "Support");
  assert.equal(row.mode, "Ranked Conquest");
  assert.equal(`${row.kills}/${row.deaths}/${row.assists}`, "6/4/16");
  assert.equal(row.delta, -67);
  assert.equal(row.won, false);
  assert.deepEqual(row.items.map((i) => i.kind), ["Starter", "Items", "Items", "Relic"]);
  assert.match(row.items[1].icon, /GauntletOfThebes/);
});

test("a match page becomes a full Order/Chaos board", () => {
  const m = normalizeMatch(matchPage, MATCH_ID);
  assert.equal(m.complete, true);
  assert.equal(m.winningTeam, 1);
  assert.deepEqual(m.score, { order: 32, chaos: 37 });
  assert.equal(m.order[0].name, "TheNethro");
  assert.equal(m.order[0].role, "Mid");
  assert.equal(m.order[0].tier.name, "Silver 1");
  assert.equal(m.order[0].tierStart.name, "Silver 2");
  assert.equal(m.order[0].delta, 92);
  assert.equal(m.order[0].damage, 40112);
  assert.equal(m.order[0].items.length, 2);
  assert.equal(m.order[0].profileId, "736a4b7e-d435-4bf1-ab79-b25cbb0074b7");
  assert.equal(m.chaos[0].profileId, PROFILE_ID);
  assert.equal(m.mvp.name, "TheNethro");
  assert.equal(m.svp.name, "AaronPlusOne");
  assert.equal(m.bans.order[0].name, "Nox");
  assert.equal(m.totals.order.towers, 2);
  assert.equal(m.start, "2026-12-07T03:44:48.870Z");
});

test("a live roster with only the summary still draws, with placeholders for hidden names", () => {
  const summary = { ...matchPage.summary, match: { ...matchPage.summary.match, isComplete: false, winningTeam: null }, rosterUnresolved: true };
  summary.team2Players = [{ playerUuid: "x", playerName: null, god: { name: "Ymir", smallIconPath: "Gods/Ymir/Default/t_GodPortrait_Ymir.png" }, hover: {} }];
  const m = normalizeMatch({ summary, board: null }, MATCH_ID);
  assert.equal(m.live, true);
  assert.equal(m.chaos[0].name, "Chaos 1");
  assert.equal(m.chaos[0].named, false);
  assert.equal(m.rosterUnresolved, true);
});

test("the live panel's match id is found in whatever shape it comes in", () => {
  assert.equal(liveMatchId({ match: { hirezMatchId: MATCH_ID } }), MATCH_ID);
  assert.equal(liveMatchId({ href: `/match/${MATCH_ID}` }), MATCH_ID);
  assert.equal(normalizeLive(profilePage.live, null), null);
  const live = normalizeLive({ liveMatch: { matchId: MATCH_ID, godName: "Sobek" }, liveTouch: { state: "live" } });
  assert.equal(live.id, MATCH_ID);
  assert.equal(live.god, "Sobek");
});

test("streak counts from the newest game", () => {
  assert.deepEqual(streakOf([{ won: false }, { won: false }, { won: true }]), { won: false, count: 2 });
});

test("party tags, team averages, win chance and record on a god", async () => {
  const { tagParties, winChance, teamAverage, recordOnGod } = await import("./model.js");
  const tagged = tagParties([{ party: "x" }, { party: "y" }, { party: "x" }, { party: null }, { party: "z" }]);
  assert.deepEqual(tagged.map((p) => p.partyTag), ["A", null, "A", null, null]);
  assert.equal(tagged[0].partySize, 2);
  assert.equal(winChance(2000, 2000), 0.5);
  assert.ok(winChance(2600, 2000) > 0.9);
  assert.equal(winChance(null, 2000), null);
  assert.equal(teamAverage([{ profileId: "a", srStart: 1000 }, { profileId: "b", srStart: 2000 }], { a: { sr: 1200 } }), 1500);
  assert.equal(teamAverage([{ profileId: "a" }, { profileId: "b", srStart: 2000 }], { a: { sr: 1200 } }), 1600);
  const fav = { gods: [{ name: "Ah Muzen Cab", games: 12, winRate: 0.58, kda: 2.1 }] };
  assert.deepEqual(recordOnGod(fav, "Ah Muzen Cab"), { games: 12, winRate: 0.58, kda: 2.1, found: true });
  assert.deepEqual(recordOnGod(fav, "Thor"), { found: false });
});

test("today's session stops at a 3 hour gap and adds up SR", async () => {
  const { sessionOf } = await import("./model.js");
  const at = (h) => new Date(Date.UTC(2026, 11, 7, h)).toISOString();
  const rows = [
    { id: "4", start: at(22), won: true, delta: 60, srEnd: 1900 },
    { id: "3", start: at(21), won: false, delta: -40, srEnd: 1840 },
    { id: "2", start: at(20), won: true, delta: 80, srEnd: 1880 },
    { id: "1", start: at(12), won: true, delta: 90, srEnd: 1800 },
  ];
  const s = sessionOf(rows, Date.parse(at(23)));
  assert.equal(s.games, 3);
  assert.equal(s.wins, 2);
  assert.equal(s.delta, 100);
  assert.equal(s.startSr, 1800);
  assert.deepEqual(s.points.map((p) => p.id), ["2", "3", "4"]);
  assert.equal(s.current, true);
  assert.equal(sessionOf([], 0), null);
});

test("played before counts games with and against you from finished boards", async () => {
  const { metBefore } = await import("./model.js");
  const me = "me", friend = "fr", foe = "fo";
  const now = { id: "now", order: [{ profileId: me, team: 1 }, { profileId: friend, team: 1 }], chaos: [{ profileId: foe, team: 2 }] };
  const past = [
    { id: "a", complete: true, winningTeam: 1, start: "2026-12-01T00:00:00Z", order: [{ profileId: me, team: 1 }, { profileId: friend, team: 1 }], chaos: [{ profileId: foe, team: 2 }] },
    { id: "b", complete: true, winningTeam: 1, start: "2026-12-02T00:00:00Z", order: [{ profileId: foe, team: 1 }], chaos: [{ profileId: me, team: 2 }] },
    { id: "now", complete: true, winningTeam: 1, order: [{ profileId: me, team: 1 }, { profileId: friend, team: 1 }], chaos: [] },
  ];
  const met = metBefore(now, me, past);
  assert.deepEqual(met[friend], { games: 1, with: 1, withWins: 1, against: 0, againstWins: 0, last: "2026-12-01T00:00:00Z", lastMatch: "a", lastWith: true });
  assert.equal(met[foe].games, 2);
  assert.equal(met[foe].against, 2);
  assert.equal(met[foe].againstWins, 1);
});

test("record against enemy gods and the pick helper", async () => {
  const { vsGods, pickHelper } = await import("./model.js");
  const me = "me";
  const past = [
    { id: "a", complete: true, winningTeam: 1, order: [{ profileId: me, team: 1, kills: 5, deaths: 1, assists: 5 }], chaos: [{ team: 2, god: "Thor" }, { team: 2, god: "Loki" }] },
    { id: "b", complete: true, winningTeam: 2, order: [{ profileId: me, team: 1, kills: 1, deaths: 5, assists: 1 }], chaos: [{ team: 2, god: "Thor" }] },
    { id: "c", complete: true, winningTeam: 2, order: [{ team: 1, god: "Ymir" }], chaos: [{ profileId: "x", team: 2 }] },
  ];
  const vs = vsGods(me, past);
  assert.equal(vs[0].god, "Thor");
  assert.equal(vs[0].games, 2);
  assert.equal(vs[0].winRate, 0.5);
  assert.equal(vs.find((r) => r.god === "Ymir"), undefined);

  const match = {
    bans: { order: [{ name: "Loki" }], chaos: [] },
    order: [{ profileId: me, team: 1, god: null }, { profileId: "a1", name: "Mate", team: 1, god: null }],
    chaos: [{ profileId: "e1", name: "Enemy", team: 2, god: "Kali" }],
  };
  const favorites = { a1: { gods: [{ name: "Thor", games: 9, winRate: 0.5 }] }, e1: { gods: [{ name: "Thor", games: 20, winRate: 0.6 }, { name: "Loki", games: 5, winRate: 0.4 }, { name: "Kali", games: 3, winRate: 0.3 }] } };
  const mine = [{ name: "Sobek", games: 15, winRate: 0.6 }, { name: "Kali", games: 30, winRate: 0.7 }, { name: "Pele", games: 2, winRate: 1 }];
  const h = pickHelper(match, me, favorites, mine, vs);
  assert.equal(h.picking, true);
  assert.deepEqual(h.enemies[0].gods.map((g) => g.status), ["open", "banned", "locked"]);
  assert.equal(h.enemies[0].gods[0].comfort, true);
  assert.equal(h.enemies[0].gods[0].yourRecord.games, 2);
  assert.deepEqual(h.yourPicks.map((g) => g.name), ["Sobek", "Pele"]);
  assert.deepEqual(h.gone.map((g) => g.name), ["Kali"]);
  assert.deepEqual(h.allies.map((a) => a.name), ["Mate"]);
  assert.equal(h.allies[0].gods[0].yourRecord, null);
});

test("aspects of one god fold into one top-god row", async () => {
  const { mergeTopGods } = await import("./model.js");
  const merged = mergeTopGods([
    { name: "Amaterasu", games: 8, wins: 2, winRate: 0.25, kda: 2 },
    { name: "Khepri", games: 5, wins: 2, winRate: 0.4, kda: 1 },
    { name: "Amaterasu", games: 4, wins: 2, winRate: 0.5, kda: 5 },
    { name: "Khepri", games: 4, wins: 1, winRate: 0.25, kda: 1 },
    { name: "Ra", games: 3, wins: null, winRate: 1, kda: null },
  ]);
  assert.deepEqual(merged.map((g) => [g.name, g.games, g.wins]), [["Amaterasu", 12, 4], ["Khepri", 9, 3], ["Ra", 3, 3]]);
  assert.equal(merged[0].winRate, 4 / 12);
  assert.equal(merged[0].kda, 3);
  assert.equal(merged[2].winRate, 1);
});

test("typed names split and the listing summary", async () => {
  const { splitNames, listingSummary } = await import("./model.js");
  assert.deepEqual(splitNames(" Foo Bar , baz;foo bar\nxy\nq1q,a2a,b3b,c4c,d5d"), ["Foo Bar", "baz", "q1q", "a2a", "b3b"]);
  const s = listingSummary([{ afterStart: 90, duringPicks: true }, { afterStart: 30, duringPicks: false }, { afterStart: 60, duringPicks: true }]);
  assert.deepEqual(s, { count: 3, duringPicks: 2, medianAfterStart: 60, fastest: 30, slowest: 90 });
});

test("week recap, streak and rank goal", async () => {
  const { weekOf, currentStreak, goalProgress } = await import("./model.js");
  const now = Date.parse("2026-12-08T12:00:00Z");
  const at = (h) => new Date(now - h * 3600_000).toISOString();
  const rows = [
    { id: "a", start: at(1), won: false, god: "Sobek", role: "Support", kills: 1, deaths: 5, assists: 3, delta: -60, srStart: 1900, srEnd: 1840 },
    { id: "b", start: at(2), won: false, god: "Sobek", role: "Support", kills: 2, deaths: 4, assists: 8, delta: -60, srStart: 1960, srEnd: 1900 },
    { id: "c", start: at(3), won: false, god: "Fenrir", role: "Jungle", kills: 7, deaths: 2, assists: 9, delta: -60, srStart: 2020, srEnd: 1960 },
    { id: "d", start: at(30), won: true, god: "Sobek", role: "Support", kills: 3, deaths: 1, assists: 20, delta: 70, srStart: 1950, srEnd: 2020 },
    { id: "old", start: at(24 * 9), won: true, god: "Ra", role: "Mid", kills: 9, deaths: 0, assists: 9, delta: 70 },
  ];
  const w = weekOf(rows, now);
  assert.equal(w.games, 4);
  assert.equal(w.wins, 1);
  assert.equal(w.delta, -110);
  assert.equal(w.startSr, 1950);
  assert.equal(w.endSr, 1840);
  assert.deepEqual(w.roles.map((r) => [r.name, r.games, r.wins]), [["Support", 3, 1], ["Jungle", 1, 0]]);
  assert.equal(w.gods[0].name, "Sobek");
  assert.equal(w.best.god, "Sobek");
  assert.equal(w.days, 2);
  assert.deepEqual(currentStreak(rows, now), { won: false, count: 3, lastId: "a" });
  assert.equal(currentStreak(rows, now + 10 * 3600_000), null);
  const g = goalProgress({ name: "Gold 1", from: 1800 }, 2100);
  assert.equal(g.target, 2400);
  assert.equal(g.left, 300);
  assert.equal(g.progress, 0.5);
  assert.equal(goalProgress({ name: "Nope" }, 2100), null);
  assert.equal(goalProgress({ name: "Silver 1", from: 1700 }, 1850).done, true);
});

test("a pending roster becomes a lobby list with the clock counted back from the page", () => {
  const players = Array.from({ length: 10 }, (_, i) => ({ profileId: `3333333${i}-2222-4333-8444-555555555555`, name: `P${i}`, rank: "Gold 2" }));
  const m = normalizeMatch({ summary: null, board: null, pending: { pending: true, players, elapsed: 90, readAt: Date.parse("2026-12-09T03:05:00Z") } }, MATCH_ID);
  assert.equal(m.pendingRoster, true);
  assert.equal(m.live, true);
  assert.equal(m.roster.length, 10);
  assert.equal(m.order.length, 0);
  assert.equal(m.clockStart, "2026-12-09T03:03:30.000Z");
  assert.equal(m.clockExact, false);
  assert.equal(normalizeMatch({ summary: null, board: null, pending: { players: [] } }, MATCH_ID), null);
});
