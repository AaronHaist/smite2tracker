import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Store } from "./store.js";
import { Scout, BLOCKED_BACKOFF_MS } from "./scout.js";

const quiet = { readProfile: async () => ({ ok: false }), readMatch: async () => ({ ok: false }), searchPlayers: async () => ({ rows: [] }) };

test("1.32: the big buckets live in their own files, and a note only rewrites the small main file", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "s2-split-"));
  const file = path.join(dir, "scout-cache.json");
  try {
    // A save file from before 1.32 holds everything in one file.
    const history = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`g${i}`, { at: i, value: { id: `g${i}`, big: "x".repeat(500) } }]));
    await writeFile(file, JSON.stringify({ history, notes: { a: { at: 1, value: { note: "kept" } } }, matches: {}, profiles: {}, searches: {}, state: null }));
    const store = new Store(file);
    assert.equal(Object.keys(store.data.history).length, 50);
    store.flush();
    const main = JSON.parse(await readFile(file, "utf8"));
    assert.equal(main.history, undefined, "history moved out of the main file");
    assert.equal(main.notes.a.value.note, "kept");
    const split = JSON.parse(await readFile(file.replace(/\.json$/, ".history.json"), "utf8"));
    assert.equal(Object.keys(split).length, 50);

    // A note change writes only the main file.
    const before = (await stat(file.replace(/\.json$/, ".history.json"))).mtimeMs;
    await new Promise((r) => setTimeout(r, 20));
    store.put("notes", "b", { note: "new" });
    store.flush();
    assert.equal((await stat(file.replace(/\.json$/, ".history.json"))).mtimeMs, before);
    assert.equal(JSON.parse(await readFile(file, "utf8")).notes.b.value.note, "new");

    // Reading back joins the files again.
    const again = new Store(file);
    assert.equal(Object.keys(again.data.history).length, 50);
    assert.equal(again.get("notes", "b").value.note, "new");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("1.32: while Cloudflare blocks, checks back off and return to normal after a good one", () => {
  const scout = new Scout({ transport: quiet, store: new Store() });
  scout.state.status = { blocked: true };
  const waits = [1, 2, 3, 4, 5].map(() => scout.nextWait());
  assert.deepEqual(waits.slice(0, 4).map((w, i) => w >= BLOCKED_BACKOFF_MS[i]), [true, true, true, true]);
  assert.ok(waits[4] >= BLOCKED_BACKOFF_MS.at(-1));
  scout.state.status = { blocked: false };
  assert.ok(scout.nextWait() < BLOCKED_BACKOFF_MS[0] || scout.blockedChecks === 0);
  assert.equal(scout.blockedChecks, 0);
});

test("1.32: a load of older games left running by a closed app does not stay stuck", () => {
  const store = new Store();
  store.data.state = { player: { id: "p" }, older: { running: true, done: 3, total: 10 } };
  const scout = new Scout({ transport: quiet, store });
  assert.equal(scout.state.older.running, false);
});

test("1.32: friends are not checked during your own live match", async () => {
  let reads = 0;
  const scout = new Scout({ transport: { ...quiet, readProfile: async () => { reads += 1; return { ok: false }; } }, store: new Store() });
  scout.state.lobby = { kind: "live" };
  assert.equal(await scout.checkFriend("11111111-1111-1111-1111-111111111111"), null);
  assert.equal(reads, 0);
});
