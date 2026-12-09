import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "./store.js";
import { Scout } from "./scout.js";
import { goalForecast, godsToTry, personalRecords, roleTrends } from "./stats.js";
import { bootOk, bootStart, rollbackTarget } from "./boot.js";
import { releaseFor } from "./update.js";

const quiet = { readProfile: async () => ({ ok: false }), readMatch: async () => ({ ok: false }), searchPlayers: async () => ({ rows: [] }) };
const ME = "11111111-1111-4111-8111-111111111111";
const id = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;
const game = (n, over = {}) => ({ id: id(n), player: ME, start: new Date(Date.UTC(2026, 10, 1) + n * 3600_000).toISOString(), won: n % 2 === 0, delta: n % 2 === 0 ? 20 : -15, god: "Thor", role: "Jungle", kills: 5, deaths: 3, assists: 7, damage: 20000, ...over });

test("1.34: goal forecast uses the average SR change of recent games", () => {
  const rows = Array.from({ length: 20 }, (_, i) => game(i));
  const f = goalForecast(rows, 100);
  assert.equal(f.sample, 20);
  assert.equal(f.perGame, 2.5);
  assert.equal(f.games, 40);
  assert.equal(goalForecast(rows.slice(0, 5), 100).games, null, "too few games");
  assert.equal(goalForecast(rows.map((r) => ({ ...r, delta: -5 })), 100).games, null, "going down");
  assert.equal(goalForecast(rows, 0), null);
});

test("1.34: role trends by month", () => {
  const rows = [game(0, { role: "Mid" }), game(1, { role: "Mid" }), game(2, { start: "2026-12-05T10:00:00Z" })];
  const t = roleTrends(rows);
  assert.deepEqual(t.months, ["2026-12", "2026-11"]);
  const mid = t.roles.find((r) => r.role === "Mid");
  assert.equal(mid.cells[1].games, 2);
  assert.equal(mid.cells[1].winRate, 0.5);
  assert.equal(mid.cells[0].games, 0);
});

test("1.34: gods to try finds hidden gems and slipping gods", () => {
  const gems = [0, 1, 2, 3].map((n) => game(100 + n, { god: "Ra", won: n !== 3 }));
  // Thor: won 8 of the older 8, lost 5 of the newest 6.
  const thor = Array.from({ length: 14 }, (_, n) => game(n, { won: n < 8 ? true : n === 8 }));
  const out = godsToTry([...gems, ...thor]);
  assert.equal(out.gems[0].name, "Ra");
  assert.equal(out.slipping[0].name, "Thor");
});

test("1.34: personal records", () => {
  const rows = [game(0, { kills: 12, won: true }), game(1, { won: true }), game(2, { won: true }), game(3, { won: false }), game(4, { damage: 50000 })];
  const recs = personalRecords(rows);
  const by = Object.fromEntries(recs.map((r) => [r.label, r]));
  assert.equal(by["Most kills"].value, 12);
  assert.equal(by["Most damage"].value, 50000);
  assert.equal(by["Longest win streak"].value, 3);
});

test("1.34: match tags and history search", () => {
  const scout = new Scout({ transport: quiet, store: new Store() });
  scout.setPlayer({ id: ME, name: "Me" });
  scout.stop();
  scout.keepHistory([game(1, { god: "Thor" }), game(2, { god: "Ra" })]);
  scout.store.put("matches", id(2), { id: id(2), complete: true, order: [{ profileId: ME, name: "Me", team: 1 }], chaos: [{ profileId: "x", name: "Zeus Fan", team: 2 }] });
  assert.equal(scout.setMatchTags(id(1), ["tilted", "nonsense"]).ok, true);
  assert.deepEqual(scout.matchTags()[id(1)], ["tilted"]);
  assert.deepEqual(scout.searchHistory("thor").ids, [id(1)]);
  assert.deepEqual(scout.searchHistory("zeus fan").ids, [id(2)]);
  assert.deepEqual(scout.searchHistory("tilted").ids, [id(1)]);
  assert.equal(scout.searchHistory("t").ids, null, "too short to search");
  scout.setMatchTags(id(1), []);
  assert.equal(scout.matchTags()[id(1)], undefined);
});

test("1.34: season splits are kept", () => {
  const scout = new Scout({ transport: quiet, store: new Store() });
  scout.setPlayer({ id: ME, name: "Me" });
  scout.stop();
  scout.keepSplit({ split: "Season 0 Split 3", sr: 1700, wins: 40, losses: 30, topGods: [{ name: "Thor", games: 20, winRate: 0.6 }] });
  scout.keepSplit({ split: "Season 0 Split 4", sr: 1800, wins: 2, losses: 1 });
  const list = scout.splits();
  assert.equal(list.length, 2);
  assert.ok(list.some((s) => s.split === "Season 0 Split 3" && s.topGods[0].name === "Thor"));
});

test("1.34: rollback is offered after two failed starts of a new version", () => {
  let boot = bootOk("1.33");
  boot = bootStart(boot, "1.34");
  assert.equal(rollbackTarget(boot, "1.34"), null, "first start");
  boot = bootStart(boot, "1.34");
  assert.equal(rollbackTarget(boot, "1.34"), null, "one failure");
  boot = bootStart(boot, "1.34");
  assert.equal(rollbackTarget(boot, "1.34"), "1.33", "two failures");
  assert.equal(rollbackTarget(bootStart(bootOk("1.34"), "1.34"), "1.34"), null, "a good start resets");
  assert.equal(rollbackTarget(bootStart(bootStart(bootStart(null, "1.34"), "1.34"), "1.34"), "1.34"), null, "nothing worked before");
});

test("1.34: the release to go back to is the exact version", () => {
  const releases = [
    { tag_name: "v1.34", assets: [{ name: "Smite2Tracker.exe", browser_download_url: "https://x/1.34.exe" }] },
    { tag_name: "v1.33", html_url: "https://x/v1.33", assets: [{ name: "Smite2Tracker.exe", browser_download_url: "https://x/1.33.exe", digest: "sha256:ABCDEF" }] },
  ];
  assert.equal(releaseFor(releases, "1.33").download, "https://x/1.33.exe");
  assert.equal(releaseFor(releases, "1.33").sha256, "abcdef");
  assert.equal(releaseFor(releases, "1.20"), null);
});
