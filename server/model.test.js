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
  assert.match(rankArtUrl(tierForSr(5600)), /t_FE_SeasonRank_Deity\.png$/);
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
  assert.equal(teamAverage([{ profileId: "a", srStart: 1000 }, { profileId: "b", srStart: 2000 }], { a: { sr: 1200 } }), 1600);
  const fav = { gods: [{ name: "Ah Muzen Cab", games: 12, winRate: 0.58, kda: 2.1 }] };
  assert.deepEqual(recordOnGod(fav, "Ah Muzen Cab"), { games: 12, winRate: 0.58, kda: 2.1, found: true });
  assert.deepEqual(recordOnGod(fav, "Thor"), { found: false });
});
