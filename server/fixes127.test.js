import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Store } from "./store.js";
import { Scout } from "./scout.js";
import { normalizeListedMatch, sessionOf, streakOf } from "./model.js";
import { pickEnemySide } from "./banocr.js";
import { historyCsv } from "./stats.js";

test("1.27: a broken save file falls back to the backup instead of wiping notes", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "s2-store-"));
  const file = path.join(dir, "scout-cache.json");
  try {
    const good = { notes: { a: { at: 1, value: { note: "kept" } } }, matches: {}, profiles: {}, searches: {}, state: null };
    await writeFile(`${file}.bak`, JSON.stringify(good));
    await writeFile(file, '{"notes": {"a": tru');
    const store = new Store(file);
    assert.equal(store.recovered, true);
    assert.equal(store.get("notes", "a").value.note, "kept");
    assert.equal(existsSync(`${file}.broken`), true);
    store.put("notes", "b", { note: "new" });
    store.flush();
    const saved = JSON.parse(await readFile(file, "utf8"));
    assert.equal(saved.notes.b.value.note, "new");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("1.27: old lobby profiles and searches are dropped, your own boards outlive others", () => {
  const now = Date.now();
  const store = new Store(null, { maxMatches: 2, now: () => now });
  store.data.profiles = { old: { at: now - 3 * 86400_000, value: {} }, fresh: { at: now - 1000, value: {} } };
  store.data.searches = { old: { at: now - 2 * 3600_000, value: [] } };
  store.prune();
  assert.deepEqual(Object.keys(store.data.profiles), ["fresh"]);
  assert.deepEqual(Object.keys(store.data.searches), []);
  store.setOwner("me");
  const board = (who) => ({ order: [{ profileId: who }], chaos: [] });
  store.put("matches", "mine-old", board("me"), now - 5000);
  for (let i = 0; i < 4; i++) store.put("matches", `other-${i}`, board("x"), now - i);
  assert.ok(store.get("matches", "mine-old"), "your own board is kept");
  assert.equal(Object.keys(store.data.matches).length, 3);
});

test("1.27: a game with no listed result is not a loss", () => {
  const row = normalizeListedMatch({ hirezMatchId: "11111111-1111-1111-1111-111111111111", startTimestamp: "2026-12-01T10:00:00Z" });
  assert.equal(row.won, null);
  const rows = [
    { id: "1", start: "2026-12-01T12:00:00Z", won: null },
    { id: "2", start: "2026-12-01T11:00:00Z", won: false },
    { id: "3", start: "2026-12-01T10:00:00Z", won: true },
  ];
  assert.deepEqual(streakOf(rows), { won: false, count: 1 });
  const session = sessionOf(rows, Date.parse("2026-12-01T12:10:00Z"));
  assert.equal(session.wins, 1);
  assert.equal(session.losses, 1);
  assert.match(historyCsv([{ id: "1", won: null }]), /\r\n,,,,,,/);
});

test("1.27: an SR change posted after the game reaches saved history", () => {
  const store = new Store(null);
  const scout = new Scout({ transport: {}, store });
  const base = { id: "11111111-1111-1111-1111-111111111111", start: "2026-12-01T10:00:00Z", won: true, delta: null };
  scout.keepHistory([base]);
  scout.keepHistory([{ ...base, delta: 18, srEnd: 2418 }]);
  const saved = store.get("history", base.id).value;
  assert.equal(saved.delta, 18);
  assert.equal(saved.srEnd, 2418);
});

test("1.27: a failing read never leaves the app on Checking", async () => {
  const store = new Store(null);
  const transport = { readProfile: async () => ({ ok: true, header: null, stats: { currentRank: { sr: "x" }, topGods: 5 } }), readMatch: async () => ({ ok: false }), searchPlayers: async () => ({ rows: [] }) };
  const scout = new Scout({ transport, store });
  scout.state.player = { id: "11111111-1111-1111-1111-111111111111" };
  scout.doRefresh = async () => {
    scout.status({ checking: true });
    throw new Error("shape changed");
  };
  await scout.refresh();
  assert.equal(scout.state.status.checking, false);
  assert.match(scout.state.status.error, /could not be read/);
});

test("1.27: a short own name does not claim an enemy whose name contains it", () => {
  assert.equal(pickEnemySide({ left: [{ name: "Spacecat" }], right: [{ name: "Bob" }] }, ["Ace"]), null);
  assert.equal(pickEnemySide({ left: [{ name: "Ace" }], right: [{ name: "Bob" }] }, ["Ace"]), "right");
  assert.equal(pickEnemySide({ left: [{ name: "Zarkhaist1" }], right: [{ name: "Bob" }] }, ["Zarkhaist"]), "right");
});

test("1.27: the state poll answers 'same' when nothing changed", async () => {
  const { createApi } = await import("./api.js");
  const scout = new Scout({ transport: {}, store: new Store(null) });
  const api = createApi(scout);
  const full = await api("GET", "/api/state");
  const same = await api("GET", `/api/state?since=${full.body.version}`);
  assert.equal(same.body.same, true);
  scout.setSettings({ accent: "red" });
  const next = await api("GET", `/api/state?since=${full.body.version}`);
  assert.equal(next.body.same, undefined);
  assert.equal(next.body.settings.accent, "red");
});
