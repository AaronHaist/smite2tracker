/**
 * Screenshots of the app's main views at 1080p and 1440p, from the test
 * fixtures (no Smitesource needed). Fails if a view throws or logs a page error.
 *
 *   npx vite build && node scripts/preview.mjs [out-dir]
 */
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApi } from "../server/api.js";
import { Scout } from "../server/scout.js";
import { Store } from "../server/store.js";
import { matchPage, PROFILE_ID, profilePage } from "../server/fixtures/pages.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../dist");
const out = path.resolve(process.argv[2] || "preview-shots");
const LIVE_ID = "11111111-2222-4333-8444-555555555555";

const transport = {
  async readProfile(id) {
    if (id !== PROFILE_ID) {
      const n = parseInt(id.slice(-2), 16) || 7;
      return {
        ok: true,
        header: { playerUuid: id, displayName: `Player${n}` },
        stats: {
          currentRank: { sr: 1500 + n * 37, tier: null },
          totals: { totalMatches: 120 + n, wins: 60 + (n % 20), losses: 60, winRate: 0.52, kdaRatio: 2.4, totalKills: 600, totalDeaths: 500, totalAssists: 900 },
          topGods: ["Thor", "Ymir", "Neith", "Anubis", "Loki"].map((g, i) => ({ godName: g, gamesPlayed: 20 - i * 3 + (n % 5), winRate: 0.45 + ((n + i) % 4) * 0.05, kdaRatio: 2 + i * 0.2 })),
          topRoles: [{ role: "Jungle", gamesPlayed: 40, winRate: 0.55 }, { role: "Mid", gamesPlayed: 20, winRate: 0.5 }],
        },
        matches: profilePage.matches,
        live: null,
      };
    }
    return { ...profilePage, live: { liveMatch: { hirezMatchId: LIVE_ID }, liveTouch: { state: "live" } } };
  },
  async readMatch(id) {
    if (id === LIVE_ID) {
      const summary = { ...matchPage.summary, match: { ...matchPage.summary.match, isComplete: false, winningTeam: null } };
      return { ok: true, summary, board: { ...matchPage.board, matchId: LIVE_ID, matchIsComplete: false } };
    }
    return matchPage;
  },
  async searchPlayers() {
    return { rows: [] };
  },
};

const scout = new Scout({ transport, store: new Store(null) });
scout.setPlayer({ id: PROFILE_ID, name: "AaronPlusOne" });
scout.stop();
await scout.refresh();
await new Promise((r) => setTimeout(r, 300));
scout.stop();
const api = createApi(scout);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://local");
  if (url.pathname.startsWith("/api/")) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const r = await api(req.method, `${url.pathname}${url.search}`, Buffer.concat(chunks));
    res.writeHead(r.status, { "content-type": "application/json" });
    return res.end(JSON.stringify(r.body));
  }
  let file = path.join(root, url.pathname === "/" ? "index.html" : url.pathname);
  try {
    const data = await readFile(file);
    const type = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png", ".woff2": "font/woff2", ".woff": "font/woff" }[path.extname(file)] || "application/octet-stream";
    res.writeHead(200, { "content-type": type });
    res.end(data);
  } catch {
    file = path.join(root, "index.html");
    res.writeHead(200, { "content-type": "text/html" });
    res.end(await readFile(file));
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

// Playwright from the project, or the copy installed globally.
const { createRequire } = await import("node:module");
const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require("playwright");
} catch {
  const { execSync } = await import("node:child_process");
  playwright = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));
}
const { chromium } = playwright;
const browser = await chromium.launch();
const errors = [];
const sizes = [["1080p", 1920, 1080], ["1440p", 2560, 1440]];
const views = [
  ["scout", async (p) => p.click(".switch button:has-text('Scout')")],
  ["picks", async (p) => p.click(".switch button:has-text('Picks')")],
  ["board", async (p) => p.click(".switch button:has-text('Scoreboard')")],
  ["matches", async (p) => p.click(".tabs button:has-text('Matches')")],
  ["stats", async (p) => p.click(".tabs button:has-text('Stats')")],
];
const { mkdir } = await import("node:fs/promises");
await mkdir(out, { recursive: true });
for (const [label, width, height] of sizes) {
  // The desktop app zooms by window size (1.0 at 1080p, about 1.6 at 1440p): the same here.
  const zoom = Math.max(1, Math.min(1.75, Math.floor(Math.min(width / 1600, height / 900) * 20) / 20));
  const page = await browser.newPage({ viewport: { width: Math.round(width / zoom), height: Math.round((height - 40) / zoom) }, deviceScaleFactor: zoom });
  page.on("pageerror", (e) => errors.push(`${label}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource|cdn\.smitesource/.test(m.text()) && errors.push(`${label}: ${m.text()}`));
  await page.route(/cdn\.smitesource\.com/, (r) => r.abort());
  await page.goto(`${base}/index.html`);
  await page.waitForSelector(".topbar", { timeout: 15000 });
  for (const [name, go] of views) {
    if (name === "scout") await page.click(".tabs button:has-text('Lobby')");
    await go(page).catch((e) => errors.push(`${label} ${name}: ${e.message.split("\n")[0]}`));
    await page.waitForTimeout(700);
    const broke = await page.$(".view-error");
    if (broke) errors.push(`${label} ${name}: ${await broke.innerText()}`);
    await page.screenshot({ path: path.join(out, `${label}-${name}.png`) });
  }
  await page.close();
  const mini = await browser.newPage({ viewport: { width: 440, height: 640 } });
  mini.on("pageerror", (e) => errors.push(`mini: ${e.message}`));
  await mini.route(/cdn\.smitesource\.com/, (r) => r.abort());
  await mini.goto(`${base}/index.html#mini`);
  await mini.waitForTimeout(1500);
  await mini.screenshot({ path: path.join(out, `${label}-mini.png`) });
  await mini.close();
}
await browser.close();
server.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`Saved to ${out}`);
