import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "./store.js";
import { Scout } from "./scout.js";

const ME = "11111111-1111-4111-8111-111111111111";
const DUO = "22222222-2222-4222-8222-222222222222";
const PAL = "33333333-3333-4333-8333-333333333333";
const M = "44444444-4444-4444-8444-444444444444";
const profile = (id, extra = {}) => ({ ok: true, header: { playerUuid: id, displayName: id.slice(0, 4) }, stats: { currentRank: { sr: 1500 } }, matches: [], ...extra });

test("1.40: your duo's live match whose page has no roster yet does not take over your Lobby", async () => {
  const transport = {
    readProfile: async (id) => profile(id, id === DUO ? { live: { liveMatch: { hirezMatchId: M }, liveTouch: { state: "live" } } } : {}),
    readMatch: async () => ({ ok: false }),
    searchPlayers: async () => ({ rows: [] }),
  };
  const scout = new Scout({ transport, store: new Store() });
  scout.setPlayer({ id: ME });
  scout.setDuo({ id: DUO, name: "Duo" });
  await scout.refresh();
  scout.stop();
  assert.notEqual(scout.snapshot().lobby?.kind, "live", "no Match found alert for a game you may not be in");
});

test("1.40: a finished match read without its full board is read again, and never replaces a full one", async () => {
  let full = false;
  const player = (n, team) => ({ playerUuid: `p${n}`, playerName: `P${n}`, profileHref: `/player/${ME.slice(0, -1)}${n}`, god: { name: "Ra" } });
  const summary = { team1Players: [player(1)], team2Players: [player(2)], match: { isComplete: true, winningTeam: 1 } };
  const board = { matchIsComplete: true, team1Players: [{ hirezPlayerUuid: "p1", totalDamage: 30000 }], team2Players: [{ hirezPlayerUuid: "p2", totalDamage: 20000 }] };
  let reads = 0;
  const transport = { readProfile: async () => ({ ok: false }), readMatch: async () => (reads++, { ok: true, summary, board: full ? board : null }), searchPlayers: async () => ({ rows: [] }) };
  const scout = new Scout({ transport, store: new Store() });
  const first = await scout.match(M);
  assert.equal(first.match.hasBoard, false);
  full = true;
  const second = await scout.match(M, { fresh: true });
  assert.equal(reads, 2, "the summary-only read was not kept as final");
  assert.equal(second.match.hasBoard, true);
  full = false;
  const third = await scout.match(M, { fresh: true });
  assert.equal(reads, 2, "a full finished board is final");
  assert.equal(third.match.hasBoard, true);
});

test("1.40: a friend's LIVE badge left over from a game that started hours ago is not 'in a match'", async () => {
  const now = Date.parse("2026-12-09T20:00:00Z");
  const transport = {
    readProfile: async (id) => profile(id, { live: { liveMatch: { hirezMatchId: M, startTimestamp: "2026-12-09T17:00:00Z" }, liveTouch: { state: "live" } } }),
    readMatch: async () => ({ ok: false }),
    searchPlayers: async () => ({ rows: [] }),
  };
  const scout = new Scout({ transport, store: new Store(), now: () => now });
  scout.setNote(PAL, { name: "Pal", tags: ["friend"] });
  scout.setSettings({ friendWatch: true });
  assert.equal(await scout.checkFriend(), null);
  assert.equal(scout.state.friendsLive.length, 0);
});
