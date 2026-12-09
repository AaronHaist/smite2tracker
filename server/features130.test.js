import test from "node:test";
import assert from "node:assert/strict";
import { BACKUP_KIND, Scout, validCustomTags } from "./scout.js";
import { Store } from "./store.js";
import { changesSince, CHANGELOG, releaseMarkdown } from "./changelog.js";
import { RELEASE } from "./release.js";

const ME = "11111111-1111-4111-8111-111111111111";
const PAL = "22222222-2222-4222-8222-222222222222";
const FOE = "33333333-3333-4333-8333-333333333333";
const MATCH = "44444444-4444-4444-8444-444444444444";
const NOW = Date.parse("2026-12-09T20:00:00Z");

function makeScout({ live = null, store = new Store() } = {}) {
  const transport = {
    readProfile: async () => ({ ok: true, header: { displayName: "Pal" }, stats: {}, matches: [], live }),
    readMatch: async () => ({ ok: false }),
    searchPlayers: async () => ({ rows: [] }),
  };
  const scout = new Scout({ transport, store, now: () => NOW });
  scout.state.player = { id: ME, name: "Me" };
  return scout;
}

test("1.30: backup and restore bring notes, history and settings back", () => {
  const a = makeScout();
  a.setNote(PAL, { name: "Pal", note: "great support", tags: ["friend"] });
  a.store.put("history", "g1", { id: "g1", won: true, start: "2026-12-08T20:00:00Z" }, NOW);
  a.store.put("matches", "b1", { complete: true, order: [{ profileId: ME }], chaos: [] }, NOW);
  a.store.put("matches", "b2", { complete: true, order: [{ profileId: FOE }], chaos: [] }, NOW);
  a.setSettings({ accent: "gold" });
  const file = JSON.parse(JSON.stringify(a.backup()));
  assert.equal(file.kind, BACKUP_KIND);
  assert.ok(file.matches.b1, "your own board is kept");
  assert.equal(file.matches.b2, undefined, "boards you were not in are left out");

  const b = makeScout();
  b.state.player = null;
  const res = b.restore(file);
  assert.equal(res.ok, true);
  assert.equal(b.notes()[PAL].note, "great support");
  assert.ok(b.store.get("history", "g1"));
  assert.equal(b.state.settings.accent, "gold");
  assert.equal(b.state.player.id, ME);
  assert.equal(b.restore({ hello: 1 }).ok, false);
});

test("1.30: clearing saved pages keeps your own data", () => {
  const s = makeScout();
  s.store.put("profiles", FOE, { profile: {} }, NOW);
  s.store.put("searches", "abc", [], NOW);
  s.store.put("matches", "mine", { order: [{ profileId: ME }], chaos: [] }, NOW);
  s.store.put("matches", "theirs", { order: [{ profileId: FOE }], chaos: [] }, NOW);
  s.store.put("history", "g1", { id: "g1" }, NOW);
  const res = s.clearCache();
  assert.equal(res.removed, 3);
  assert.ok(s.store.get("matches", "mine"));
  assert.ok(s.store.get("history", "g1"));
  assert.equal(s.store.get("profiles", FOE), null);
});

test("1.30: custom tags are checked and usable on notes", () => {
  assert.equal(validCustomTags([{ id: "cabc", label: "Good jungler", icon: "🔥" }]), true);
  assert.equal(validCustomTags([{ id: "bad id", label: "x" }]), false);
  assert.equal(validCustomTags([{ id: "ca", label: "" }]), false);
  assert.equal(validCustomTags(Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, label: "x" }))), false);
  const s = makeScout();
  s.setSettings({ customTags: [{ id: "cjg", label: "Good jungler", icon: "🔥" }] });
  s.setNote(PAL, { name: "Pal", tags: ["cjg", "nope", "friend"] });
  assert.deepEqual(s.notes()[PAL].tags, ["cjg", "friend"]);
  s.setSettings({ customTags: [{ id: "BAD", label: "x" }] });
  assert.equal(s.state.settings.customTags.length, 1, "a bad list is ignored");
});

test("1.30: recent players skip you and keep the newest 8", () => {
  const s = makeScout();
  assert.equal(s.addRecent({ id: ME, name: "Me" }).ok, false);
  for (let i = 0; i < 10; i++) {
    const id = `5555555${i}-5555-4555-8555-555555555555`;
    s.now = () => NOW + i * 1000;
    s.addRecent({ id, name: `P${i}` });
  }
  const list = s.snapshot().recent;
  assert.equal(list.length, 8);
  assert.equal(list[0].name, "P9");
});

test("1.30: friends watch list reports a friend going live once", async () => {
  const s = makeScout({ live: { liveMatch: { matchId: MATCH, godName: "Ymir" } } });
  s.setNote(PAL, { name: "Pal", tags: ["friend"] });
  assert.equal(await s.checkFriend(), null, "off until turned on");
  s.setSettings({ friendWatch: true });
  const first = await s.checkFriend();
  assert.equal(first?.id, PAL);
  assert.equal(s.state.friendsLive.length, 1);
  s.store.data.profiles = {};
  assert.equal(await s.checkFriend(), null, "same match does not alert again");
});

test("1.30: debug info leaves names out", () => {
  const s = makeScout();
  s.setSettings({ customTags: [{ id: "cx", label: "Secret tag" }] });
  s.status({ error: "The profile page did not load." });
  const { text } = s.debugInfo({ Windows: "10.0" });
  assert.match(text, new RegExp(`Smite 2 Tracker ${RELEASE.replace(".", "\\.")}`));
  assert.match(text, /The profile page did not load/);
  assert.doesNotMatch(text, /Secret tag|"Me"/);
});

test("1.30: the changelog covers this version", () => {
  assert.equal(CHANGELOG[0].version, RELEASE);
  assert.ok(releaseMarkdown(RELEASE).includes("What's new"));
  assert.deepEqual(changesSince("1.28", "1.30").map((e) => e.version), ["1.30", "1.29"]);
  assert.equal(changesSince("1.30", "1.30").length, 0);
});
