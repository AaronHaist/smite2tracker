import test from "node:test";
import assert from "node:assert/strict";
import { Scout } from "./scout.js";
import { Store } from "./store.js";
import { MATCH_ID, PROFILE_ID, matchPage, profilePage } from "./fixtures/pages.js";

const LIVE_ID = "11111111-2222-4333-8444-555555555555";

function setup() {
  const calls = { profile: 0, others: 0, match: [] };
  let live = null;
  const transport = {
    async readProfile(id) {
      if (id === PROFILE_ID) calls.profile += 1;
      else calls.others += 1;
      if (id !== PROFILE_ID) {
        return { ok: true, header: { playerUuid: id, displayName: "Other" }, stats: { currentRank: { sr: 2450, tier: "Gold 1" }, topGods: [{ godName: "Thor", gamesPlayed: 9, winRate: 0.6 }] }, matches: [], live: null };
      }
      return { ...profilePage, live: live ? { liveMatch: { hirezMatchId: live }, liveTouch: { state: "live" } } : profilePage.live };
    },
    async readMatch(id) {
      calls.match.push(id);
      if (id === LIVE_ID) {
        const summary = { ...matchPage.summary, match: { ...matchPage.summary.match, isComplete: false, winningTeam: null } };
        return { ok: true, summary, board: { ...matchPage.board, matchId: LIVE_ID, matchIsComplete: false } };
      }
      return matchPage;
    },
    async searchPlayers(q) {
      calls.search = (calls.search || 0) + 1;
      if (/^enemy/i.test(q)) return { rows: [{ playerUuid: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee" + (q.length % 10), displayName: q === "enemyone" ? "EnemyOne" : `${q}_x` }] };
      if (/^nobody/i.test(q)) return { rows: [] };
      return { rows: [{ playerUuid: PROFILE_ID, displayName: "AaronPlusOne", sr: 1809, rankTier: "Silver 1", platforms: [{ portalName: "Steam", portalDisplayName: "HasteLuck" }] }] };
    },
  };
  let t = 1_000_000;
  const scout = new Scout({ transport, store: new Store(null), now: () => t });
  return { scout, calls, setLive: (id) => (live = id), tick: (ms) => (t += ms) };
}

test("with no live match the lobby shows the last match", async () => {
  const { scout } = setup();
  scout.setPlayer({ id: PROFILE_ID, name: "AaronPlusOne" });
  await scout.refresh();
  scout.stop();
  const s = scout.snapshot();
  assert.equal(s.profile.tier.name, "Silver 1");
  assert.equal(s.matches.length, 1);
  assert.equal(s.lobby.kind, "last");
  assert.equal(s.lobby.match.id, MATCH_ID);
});

test("a new live match replaces the lobby, and stays as the last match once it ends", async () => {
  const { scout, setLive, tick } = setup();
  scout.setPlayer({ id: PROFILE_ID });
  await scout.refresh();
  setLive(LIVE_ID);
  tick(60_000);
  await scout.refresh();
  assert.equal(scout.snapshot().lobby.kind, "live");
  assert.equal(scout.snapshot().lobby.match.id, LIVE_ID);
  // favorites load for the other players in the lobby
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(scout.snapshot().lobby.favorites["736a4b7e-d435-4bf1-ab79-b25cbb0074b7"].gods[0].name, "Thor");

  setLive(null);
  tick(60_000);
  await scout.refresh();
  scout.stop();
  const lobby = scout.snapshot().lobby;
  assert.equal(lobby.kind, "last");
  assert.equal(lobby.match.id, LIVE_ID, "the game that just ended stays up");
});

test("finished matches and fresh profiles come from cache", async () => {
  const { scout, calls, tick } = setup();
  scout.setPlayer({ id: PROFILE_ID });
  await scout.refresh();
  await scout.refresh();
  assert.equal(calls.profile, 1, "a second check inside the cache window does not reload the page");
  tick(60_000);
  await scout.refresh();
  scout.stop();
  assert.equal(calls.profile, 2);
  await scout.match(MATCH_ID);
  assert.equal(calls.match.filter((id) => id === MATCH_ID).length, 1, "a finished match page is read once");
});

test("a failed check keeps what is on screen", async () => {
  const { scout, tick } = setup();
  scout.setPlayer({ id: PROFILE_ID });
  await scout.refresh();
  scout.transport.readProfile = async () => ({ ok: false, blocked: true });
  tick(60_000);
  await scout.refresh();
  scout.stop();
  const s = scout.snapshot();
  assert.equal(s.lobby.match.id, MATCH_ID);
  assert.ok(s.status.error);
});

test("search maps suggestions", async () => {
  const { scout } = setup();
  const res = await scout.search("Aaron");
  assert.equal(res.suggestions[0].name, "AaronPlusOne");
  assert.equal(res.suggestions[0].also, "HasteLuck");
});

test("an unchanged last match still loads everyone's usual gods, and a failed profile stops showing loading", async () => {
  const { scout, calls } = setup();
  const failing = scout.transport.readProfile;
  let fail = true;
  scout.transport.readProfile = async (id) => (id !== PROFILE_ID && fail ? { ok: false } : failing(id));
  scout.setPlayer({ id: PROFILE_ID });
  await scout.refresh();
  await new Promise((r) => setTimeout(r, 10));
  const other = "736a4b7e-d435-4bf1-ab79-b25cbb0074b7";
  assert.equal(scout.snapshot().lobby.favorites[other].failed, true);
  // Later checks of the same finished match retry the missing profiles.
  fail = false;
  scout.now = () => 1_000_000 + 5 * 60_000;
  await scout.refresh();
  await new Promise((r) => setTimeout(r, 10));
  scout.stop();
  assert.equal(scout.snapshot().lobby.favorites[other].gods[0].name, "Thor");
});

const NEW_DEFAULTS = {
  avoidAlert: true,
  friendAlert: true,
  miniOpacity: "100",
  recap: true,
  rankedOnly: false,
  friendWatch: false,
  friendMuted: [],
  srAlert: true,
  dailySummary: "off",
  customTags: [],
  seenVersion: "",
  streamer: false,
  timerVoice: "voice",
  timerAuto: true,
  furyFirst: "300",
  furyRespawn: "240",
  giantFirst: "1140",
  giantRespawn: "300",
  timerLead: "30",
  background: "none",
  backgroundGod: "",
  backgroundName: "",
  backgroundDim: "75",
  favGods: "",
  startTab: "lobby",
  tabOrder: "lobby,matches,stats,friends",
  startView: "auto",
  viewOrder: "scout,picks,board",
  font: "default",
  textSize: "1",
  hotkeys: { banshot: "Ctrl+Shift+B", timer: "Ctrl+Shift+T", fury: "Ctrl+Shift+F", giant: "Ctrl+Shift+G" },
};

test("settings survive switching players", async () => {
  const { scout } = setup();
  scout.setSettings({ notify: false, junk: 1, hotkey: "Ctrl+Q", uiScale: "1.25", accent: "purple", density: "loose", scoutHide: "rank,gods", sound: "airhorn", streakAlert: "4", goal: "Gold 1" });
  scout.setSettings({ scoutHide: "rank,bogus" });
  scout.setPlayer({ id: PROFILE_ID });
  scout.stop();
  const { goal, ...settings } = scout.snapshot().settings;
  assert.deepEqual(settings, {
    notify: false,
    hotkey: "Ctrl+Shift+M",
    uiScale: "1.25",
    autoUpdate: false,
    beta: false,
    streakAlert: "4",
    accent: "purple",
    density: "comfy",
    scoutHide: "rank,gods",
    sound: "windows",
    soundName: "",
    startWithWindows: false,
    ...NEW_DEFAULTS,
  });
  assert.equal(goal.name, "Gold 1");
  scout.setSettings({ goal: null });
  assert.equal(scout.snapshot().settings.goal, null);
});

test("notes and tags on players are kept, and clearing both removes the entry", () => {
  const { scout } = setup();
  const other = "736a4b7e-d435-4bf1-ab79-b25cbb0074b7";
  scout.setNote(other, { name: "Other", note: "  great jungle  ", tags: ["good", "bogus", "good"] });
  assert.deepEqual(scout.snapshot().notes[other], { name: "Other", note: "great jungle", tags: ["good"] });
  scout.setNote(other, { note: "", tags: [] });
  assert.equal(scout.snapshot().notes[other], undefined);
  assert.equal(scout.setNote("nope", { note: "x" }).ok, false);
});

test("a duo's live match shows in the lobby before your own profile lists it", async () => {
  const { scout } = setup();
  const duoId = "99999999-2222-4333-8444-555555555555";
  const base = scout.transport.readProfile;
  scout.transport.readProfile = async (id) =>
    id === duoId ? { ok: true, header: { playerUuid: id, displayName: "Duo" }, stats: { currentRank: { sr: 1500 } }, matches: [], live: { liveMatch: { hirezMatchId: LIVE_ID }, liveTouch: { state: "live" } } } : base(id);
  scout.setPlayer({ id: PROFILE_ID });
  scout.setDuo({ id: duoId, name: "Duo" });
  await scout.refresh();
  await new Promise((r) => setTimeout(r, 10));
  scout.stop();
  const s = scout.snapshot();
  assert.equal(s.settings.duo.id, duoId);
  assert.equal(s.duo.name, "Duo");
  assert.equal(s.lobby.kind, "live");
  assert.equal(s.lobby.via, "duo");
  assert.equal(s.lobby.match.id, LIVE_ID);
});

test("1.39: a match your duo plays without you never takes over your Lobby", async () => {
  const { scout } = setup();
  const duoId = "99999999-2222-4333-8444-555555555555";
  const notInIt = "88888888-2222-4333-8444-555555555555";
  const base = scout.transport.readProfile;
  scout.transport.readProfile = async (id) =>
    id === duoId ? { ok: true, header: { playerUuid: id, displayName: "Duo" }, stats: { currentRank: { sr: 1500 } }, matches: [], live: { liveMatch: { hirezMatchId: LIVE_ID }, liveTouch: { state: "live" } } } : base(id);
  scout.setPlayer({ id: notInIt });
  scout.setDuo({ id: duoId, name: "Duo" });
  await scout.refresh();
  await new Promise((r) => setTimeout(r, 10));
  scout.stop();
  const lobby = scout.snapshot().lobby;
  assert.notEqual(lobby?.match?.id, LIVE_ID);
  assert.notEqual(lobby?.kind, "live");
  // With the Lobby free, the friends watch is not paused, so a duo who is also a friend alerts.
  scout.setNote(duoId, { name: "Duo", tags: ["friend"] });
  scout.setSettings({ friendWatch: true });
  const found = await scout.checkFriend();
  assert.equal(found?.id, duoId);
  assert.equal(found.matchId, LIVE_ID);
});

test("recent matches are backfilled one per check for the played-before marker", async () => {
  const { scout, calls } = setup();
  scout.setPlayer({ id: PROFILE_ID });
  await scout.refresh();
  await new Promise((r) => setTimeout(r, 10));
  scout.stop();
  assert.ok(calls.match.length >= 1);
  assert.ok(scout.snapshot().lobby.met);
});

test("typed names scout a ban-phase lobby until the real match shows up", async () => {
  const { scout, calls, setLive, tick } = setup();
  scout.setPlayer({ id: PROFILE_ID, name: "AaronPlusOne" });
  await scout.refresh();
  const res = await scout.scoutNames("enemyone, enemytwo\nnobodyhere, enemyone");
  assert.equal(res.ok, true);
  assert.equal(calls.search, 3);
  let lobby = scout.snapshot().lobby;
  assert.equal(lobby.kind, "manual");
  assert.deepEqual(lobby.match.chaos.map((p) => [p.name, p.guess, p.missing]), [["EnemyOne", false, false], ["enemytwo_x", true, false], ["nobodyhere", false, true]]);
  assert.equal(lobby.match.order[0].profileId, PROFILE_ID);
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(scout.snapshot().lobby.favorites[lobby.match.chaos[0].profileId]?.gods?.length);
  // A normal check keeps the typed lobby up.
  tick(20_000);
  await scout.refresh();
  assert.equal(scout.snapshot().lobby.kind, "manual");
  // The real match replaces it, and its listing is recorded.
  setLive(LIVE_ID);
  tick(20_000);
  await scout.refresh();
  lobby = scout.snapshot().lobby;
  assert.equal(lobby.kind, "live");
  assert.ok(lobby.listing);
  assert.equal(scout.snapshot().listings.count, 1);
  scout.stop();
});

test("clearing typed names goes back to the last match", async () => {
  const { scout } = setup();
  scout.setPlayer({ id: PROFILE_ID });
  await scout.refresh();
  await scout.scoutNames(["enemyone"]);
  assert.equal(scout.snapshot().lobby.kind, "manual");
  await scout.scoutNames("");
  assert.equal(scout.snapshot().lobby.kind, "last");
  scout.stop();
});

test("listed games are kept for the weekly recap", async () => {
  const { scout } = setup();
  scout.setPlayer({ id: PROFILE_ID });
  await scout.refresh();
  scout.stop();
  assert.ok(Object.keys(scout.store.data.history || {}).length >= 1);
  assert.equal(Object.values(scout.store.data.history)[0].value.player, PROFILE_ID);
});

test("a LIVE link on the profile opens the match while the roster is pending, then the teams take over", async () => {
  const { scout, tick } = setup();
  const PENDING = "22222222-2222-4333-8444-555555555555";
  const lobbyIds = Array.from({ length: 10 }, (_, i) => `3333333${i}-2222-4333-8444-555555555555`);
  let split = false;
  const baseProfile = scout.transport.readProfile;
  scout.transport.readProfile = async (id) => {
    const page = await baseProfile(id);
    return id === PROFILE_ID ? { ...page, live: null, header: { ...page.header, initialLiveMatch: null }, liveLink: PENDING } : page;
  };
  const baseMatch = scout.transport.readMatch;
  scout.transport.readMatch = async (id) => {
    if (id !== PENDING) return baseMatch(id);
    if (split) {
      const summary = { ...matchPage.summary, match: { ...matchPage.summary.match, isComplete: false, winningTeam: null } };
      return { ok: true, summary, board: { ...matchPage.board, matchId: PENDING, matchIsComplete: false } };
    }
    const players = [{ profileId: PROFILE_ID, name: "AaronPlusOne", rank: "Silver 1" }, ...lobbyIds.slice(1).map((p, i) => ({ profileId: p, name: `P${i}`, rank: "Gold 2" }))];
    return { ok: true, summary: null, board: null, pending: { pending: true, players, elapsed: 125 } };
  };
  scout.setPlayer({ id: PROFILE_ID });
  await scout.refresh();
  await new Promise((r) => setTimeout(r, 10));
  let lobby = scout.snapshot().lobby;
  assert.equal(lobby.kind, "live");
  assert.equal(lobby.match.pendingRoster, true);
  assert.equal(lobby.match.roster.length, 10);
  assert.ok(Object.keys(lobby.favorites).length >= 5, "lobby profiles are read while teams are pending");
  // Timer starts from the page clock: 2m05s before the read.
  assert.ok(scout.snapshot().timer.startedAt);
  split = true;
  tick(60_000);
  await scout.refresh();
  lobby = scout.snapshot().lobby;
  assert.equal(lobby.match.pendingRoster, undefined);
  assert.ok(lobby.match.order.length > 0);
  scout.stop();
});

test("a LIVE link to a match that already finished shows it as the last match", async () => {
  const { scout } = setup();
  const baseProfile = scout.transport.readProfile;
  scout.transport.readProfile = async (id) => ({ ...(await baseProfile(id)), live: null, liveLink: id === PROFILE_ID ? MATCH_ID : null });
  scout.setPlayer({ id: PROFILE_ID });
  await scout.refresh();
  scout.stop();
  assert.equal(scout.snapshot().lobby.kind, "last");
});

test("lobby profile reads skip the live wait, and never stand in for your duo's live check", async () => {
  const { scout } = setup();
  const seen = [];
  const base = scout.transport.readProfile;
  scout.transport.readProfile = async (id, opts) => {
    seen.push([id, opts?.live]);
    return base(id, opts);
  };
  const other = "77777777-2222-4333-8444-555555555555";
  await scout.profile(other, 60_000, { live: false });
  await scout.profile(other, 60_000);
  scout.stop();
  assert.deepEqual(seen, [[other, false], [other, true]]);
});

test("a match that just ended stays as the last match until the profile lists it", async () => {
  const { scout, setLive, tick } = setup();
  scout.setPlayer({ id: PROFILE_ID });
  await scout.refresh();
  setLive(LIVE_ID);
  tick(60_000);
  await scout.refresh();
  assert.equal(scout.snapshot().lobby.match.id, LIVE_ID);
  // The match ends: the LIVE badge goes away, but the match list still shows the older game.
  setLive(null);
  for (let i = 0; i < 3; i++) {
    tick(20_000);
    await scout.refresh();
    assert.equal(scout.snapshot().lobby.kind, "last");
    assert.equal(scout.snapshot().lobby.match.id, LIVE_ID, `check ${i + 1} still shows the game just played`);
  }
  scout.stop();
});

test("timer presses reach the timer, and a sync during a live match is remembered", async () => {
  const { scout, setLive, tick } = setup();
  scout.setPlayer({ id: PROFILE_ID });
  setLive(LIVE_ID);
  await scout.refresh();
  assert.equal(typeof scout.timer, "function");
  const lobbyAt = scout.snapshot().timer.lobbyAt;
  assert.ok(lobbyAt);
  tick(lobbyAt + 300_000 - 1_000_000);
  scout.timer({ type: "set", at: 60 });
  assert.equal(scout.snapshot().timerSamples.length, 1);
  scout.stop();
});
