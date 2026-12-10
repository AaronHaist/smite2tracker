import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "./store.js";
import { Scout } from "./scout.js";

const ME = "11111111-1111-4111-8111-111111111111";
const PAL = "33333333-3333-4333-8333-333333333333";
const M = "44444444-4444-4444-8444-444444444444";

test("1.45: a friend in your own live match shows as in a match on Friends, without an alert", async () => {
  let reads = 0;
  const transport = { readProfile: async () => (reads++, { ok: false }), readMatch: async () => ({ ok: false }), searchPlayers: async () => ({ rows: [] }) };
  const scout = new Scout({ transport, store: new Store() });
  scout.setPlayer({ id: ME });
  scout.setNote(PAL, { name: "Pal", tags: ["friend"] });
  scout.setSettings({ friendWatch: true });
  // Roster pending: the ten players are listed, no teams or gods yet.
  scout.changed({ lobby: { kind: "live", match: { id: M, order: [{ profileId: ME, name: "Me" }, { profileId: PAL, name: "Pal", team: null }], chaos: [] } } });
  scout.stop();
  await new Promise((r) => setTimeout(r, 20));
  reads = 0;
  assert.equal(await scout.checkFriend(), null, "no alert: you are in that match with them");
  assert.equal(reads, 0, "your match's lobby keeps the page windows");
  const entry = scout.state.friendsLive.find((f) => f.id === PAL);
  assert.ok(entry, "the friend is in a match");
  assert.equal(entry.matchId, M);
  assert.equal(entry.withYou, true);
  const row = scout.friendsPage().find((f) => f.id === PAL);
  assert.equal(row.live?.matchId, M, "the Friends page shows them live");
  // Your match ends: the entry from your match drops off.
  scout.changed({ lobby: { kind: "last", match: { id: M, order: [], chaos: [] } } });
  scout.syncLobbyFriends();
  assert.equal(scout.state.friendsLive.some((f) => f.id === PAL), false);
});

test("1.46: a player can be tagged Trash, and the tag is kept with the note", () => {
  const scout = new Scout({ transport: { readProfile: async () => ({ ok: false }), readMatch: async () => ({ ok: false }), searchPlayers: async () => ({ rows: [] }) }, store: new Store() });
  scout.setNote(PAL, { name: "Pal", note: "fed all game", tags: ["trash"] });
  assert.deepEqual(scout.store.get("notes", PAL)?.value?.tags, ["trash"]);
});

test("1.47: a friend shows as in your match while the roster is still pending (ten names, no teams)", async () => {
  const transport = { readProfile: async () => ({ ok: false }), readMatch: async () => ({ ok: false }), searchPlayers: async () => ({ rows: [] }) };
  const scout = new Scout({ transport, store: new Store() });
  scout.setPlayer({ id: ME });
  scout.stop();
  scout.setNote(PAL, { name: "Pal", tags: ["friend"] });
  scout.setSettings({ friendWatch: true });
  scout.changed({ lobby: { kind: "live", match: { id: M, order: [], chaos: [], roster: [{ profileId: ME, name: "Me" }, { profileId: PAL, name: "Pal" }] } } });
  scout.syncLobbyFriends();
  assert.equal(scout.state.friendsLive.find((f) => f.id === PAL)?.withYou, true);
  assert.equal(scout.friendsPage().find((f) => f.id === PAL).live?.matchId, M);
});
