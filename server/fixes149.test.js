import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "./store.js";
import { Scout } from "./scout.js";
import { freshRank } from "./model.js";

const ME = "11111111-1111-4111-8111-111111111111";
const NOW = Date.parse("2026-12-10T05:00:00Z");

const page = (sr, matches) => ({
  ok: true,
  header: { playerUuid: ME, displayName: "Me" },
  stats: { currentRank: { sr: 1959, tier: "Silver 1" }, peakRank: { sr: 1959, tier: "Silver 1" }, totals: {} },
  matches,
});
const row = (start, startingSr, finishingSr, queueType = "ranked_conquest") => ({ startTimestamp: start, startingSr, finishingSr, queueType, godName: "Sobek", kills: 1, deaths: 1, assists: 1 });

test("1.49: the header uses the newest ranked game's SR when the rank box lags behind", async () => {
  const transport = {
    readProfile: async () => page(1959, [row("2026-12-10T04:20:00Z", 1935, 2051), row("2026-12-10T03:40:00Z", 1959, 1935), row("2026-12-10T04:40:00Z", 0, 0, "casual_conquest")]),
    readMatch: async () => ({ ok: false }),
    searchPlayers: async () => ({ rows: [] }),
  };
  const scout = new Scout({ transport, store: new Store(), now: () => NOW });
  scout.stop();
  const read = await scout.profile(ME);
  assert.equal(read.profile.sr, 2051);
  assert.equal(read.profile.tier.name, "Gold 3");
  assert.equal(read.profile.peakSr, 2051, "the season peak rises with it");
  assert.equal(read.profile.peakTier.name, "Gold 3");
});

test("1.49: an old game (say, before a season reset) never overrides the rank box", () => {
  const p = { sr: 1200, tier: { name: "Bronze 1" }, peakSr: 1300 };
  const out = freshRank(p, [{ queue: "ranked_conquest", srEnd: 2400, start: "2026-11-01T00:00:00Z" }], NOW);
  assert.equal(out, p);
});

test("1.49: a drop below the peak keeps the peak", () => {
  const p = { sr: 2010, tier: { name: "Gold 3" }, peakSr: 2051 };
  const out = freshRank(p, [{ queue: "ranked_conquest", srStart: 2010, srEnd: 1980, start: "2026-12-10T04:50:00Z" }], NOW);
  assert.equal(out.sr, 1980);
  assert.equal(out.tier.name, "Silver 1");
  assert.equal(out.peakSr, 2051);
});

test("1.51: a match list that is behind the rank box never shows a false drop", () => {
  // The box already has the newest game (2051); the list's newest game is the one before it.
  const p = { sr: 2051, tier: { name: "Gold 3" }, peakSr: 2051 };
  const out = freshRank(p, [{ queue: "ranked_conquest", srStart: 1959, srEnd: 1935, start: "2026-12-10T04:00:00Z" }], NOW);
  assert.equal(out, p);
});

test("1.52: a friend's match found by Check now still sends the alert", async () => {
  const PAL = "33333333-3333-4333-8333-333333333333";
  const M = "44444444-4444-4444-8444-444444444444";
  const transport = {
    readProfile: async (id) => ({ ok: true, header: { playerUuid: id, displayName: "Pal" }, stats: { currentRank: { sr: 1500 }, totals: {} }, matches: [], live: { liveTouch: { liveMatchId: M } } }),
    readMatch: async () => ({ ok: false }),
    searchPlayers: async () => ({ rows: [] }),
  };
  const scout = new Scout({ transport, store: new Store(), now: () => NOW });
  scout.stop();
  scout.setPlayer({ id: ME });
  scout.stop();
  scout.setNote(PAL, { name: "Pal", tags: ["friend"] });
  scout.setSettings({ friendWatch: true });
  const alerts = [];
  scout.startFriends((f) => alerts.push(f.id));
  scout.stopFriends();
  await scout.checkAllFriends();
  assert.equal(scout.state.friendsLive.some((f) => f.id === PAL), true, "Check now finds the match");
  assert.deepEqual(alerts, [PAL], "and alerts once");
  assert.equal(await scout.checkFriend(), null, "the regular check does not alert again");
});

test("1.55: Cloudflare's hard block stops all reads for 30 minutes; Try again gets one read every 5 minutes", async () => {
  let t = NOW;
  let reads = 0;
  let blocked = true;
  const good = { ok: true, header: { playerUuid: ME, displayName: "Me" }, stats: { currentRank: { sr: 1959, tier: "Silver 1" }, totals: {} }, matches: [] };
  const transport = {
    readProfile: async () => (reads++, blocked ? { ok: false, blocked: true, hardBlock: true } : good),
    readMatch: async () => (reads++, blocked ? { ok: false, blocked: true, hardBlock: true } : { ok: false }),
    searchPlayers: async () => (reads++, { blocked: true, hardBlock: true, rows: [] }),
  };
  const scout = new Scout({ transport, store: new Store(), now: () => t });
  scout.setPlayer({ id: ME });
  scout.stop();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(reads, 1, "the first check finds the block");
  assert.equal(scout.state.status.hardBlock, true);
  assert.ok(scout.nextWait() >= 29 * 60_000, "the next check waits about 30 minutes");
  t += 60_000;
  await scout.refresh();
  assert.equal(reads, 1, "no reads while blocked");
  await scout.tryAgain();
  assert.equal(reads, 2, "Try again makes one read");
  t += 60_000;
  await scout.tryAgain();
  assert.equal(reads, 2, "and not again within 5 minutes");
  blocked = false;
  t += 30 * 60_000;
  await scout.refresh();
  assert.equal(reads, 3, "after 30 minutes it tries again");
  assert.equal(scout.state.status.hardBlock, false, "and the block is cleared once a page loads");
  assert.equal(scout.state.profile.sr, 1959);
});
