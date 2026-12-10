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
// PREVIEW_README=1: the pictures for the README (a match that started minutes ago,
// ordinary player names, no Smitesource-paused banner). CI keeps the stress case.
const README = !!process.env.PREVIEW_README;
const NAMES = ["", "", "", "", "", "", "", "", "", "", "", "Kestrel", "MossyRampart", "Velvetine", "OxbowTide", "", "", "", "", "", "", "QuietHarbor", "Brindle", "LanternFox", "Copperfield"];
const playerName = (n) => (README && NAMES[n]) || `LongPlayerName${n}`;

// The fixture has one player a side: fill both teams to five for a real-sized board.
// Long god names on purpose: the lobby must show "Baron Samedi: not in their top 5" whole.
const GODS = ["Ymir", "Neith", "Thor", "Anubis", "Loki", "Athena", "Baron Samedi", "Geb", "Scylla", "Bellona"];
const ROLES = ["Solo", "Jungle", "Middle", "Carry", "Support"];
function fiveAside(page, live) {
  const fill = (teamId, summaryList, boardList) => {
    const sums = [...summaryList];
    const boards = [...boardList];
    for (let i = sums.length; i < 5; i++) {
      const n = teamId * 10 + i;
      const uuid = `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
      const pid = `aaaaaaaa-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
      const god = GODS[(n * 3) % GODS.length];
      sums.push({ ...sums[0], playerUuid: uuid, playerName: playerName(n), profileHref: `/player/${pid}`, award: null, god: { name: god, smallIconPath: null, aspectName: null }, hover: { ...sums[0].hover, displayName: playerName(n), profileHref: `/player/${pid}`, role: ROLES[i] } });
      boards.push({ ...boards[0], hirezPlayerUuid: uuid, playedRole: ROLES[i], godRawName: `Gods.${god}`, godMaster: { displayName: god }, partySessionId: i === 2 ? "p1" : i === 3 ? "p1" : null, smitePlayer: { displayName: playerName(n), person: { publicUuid: pid } } });
    }
    return [sums, boards];
  };
  const [s1, b1] = fill(1, page.summary.team1Players, page.board.team1Players);
  const [s2, b2] = fill(2, page.summary.team2Players, page.board.team2Players);
  // For the README, a live match that started a few minutes ago.
  const recent = README && live ? { startTimestamp: new Date(Date.now() - 13 * 60_000).toISOString() } : {};
  const clock = README && live ? { gameClockStart: `$D${new Date(Date.now() - 12 * 60_000).toISOString()}` } : {};
  return {
    ok: true,
    summary: { ...page.summary, ...clock, team1Players: s1, team2Players: s2, match: { ...page.summary.match, ...(live ? { isComplete: false, winningTeam: null } : {}), ...recent } },
    board: { ...page.board, team1Players: b1, team2Players: b2, ...(live ? { matchId: LIVE_ID, matchIsComplete: false } : {}) },
  };
}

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
        matches: Array.from({ length: 8 }, (_, i) => ({
          ...profilePage.matches[0],
          hirezMatchId: `bbbbbbbb-0000-4000-8000-0000000000${String(i).padStart(2, "0")}`,
          startTimestamp: new Date(Date.now() - (i + 1) * 40 * 60_000).toISOString(),
          won: (n + i) % 3 !== 0,
          godName: i < 2 ? "Bellona" : "Thor",
        })),
        live: null,
      };
    }
    return { ...profilePage, live: { liveMatch: { hirezMatchId: LIVE_ID }, liveTouch: { state: "live" } } };
  },
  async readMatch(id) {
    return fiveAside(matchPage, id === LIVE_ID);
  },
  async searchPlayers() {
    return { rows: [] };
  },
};

const scout = new Scout({ transport, store: new Store(null) });
// About 150 saved games over two months, so Stats has something to show.
{
  const gods = ["Sobek", "Ymir", "Athena", "Geb", "Khepri", "Ares"];
  const items = ["Items/T3/Icon_T3_BookofThroth.png", "Items/T3/Icon_T3_Mystical.png", "Items/T3/Icon_T3_SpectralArmor.png", "Items/T3/Icon_T3_Breastplate.png", "Items/T3/Icon_T3_GauntletofThebes.png"];
  let sr = 1500;
  const rows = [];
  for (let i = 0; i < 150; i++) {
    // Sessions of 1 to 6 games, 45 minutes apart, about a day between sessions.
    const size = [3, 5, 1, 6, 2, 4][Math.floor(i / 4) % 6];
    const session = Math.floor(i / 4);
    const start = new Date(Date.now() - (40 - session) * 26 * 3600_000 + Math.min(i % 4, size - 1) * 45 * 60_000 + ((i % 4) >= size ? (i % 4) * 4 * 3600_000 : 0));
    const won = (i * 7 + (start.getHours() > 18 ? 3 : 0)) % 10 < 5 + (i % 3 === 0 ? 1 : 0);
    const delta = won ? 18 + (i % 7) : -(15 + (i % 6));
    sr += delta;
    rows.push({
      id: `cccccccc-0000-4000-8000-${String(i).padStart(12, "0")}`,
      player: PROFILE_ID,
      start: start.toISOString(),
      mode: i % 5 === 0 ? "Conquest" : "Ranked Conquest",
      god: gods[i % gods.length],
      aspect: i % 4 === 0 ? "Aspect of Tides" : null,
      role: "Support",
      won,
      kills: 3 + (i % 5),
      deaths: 2 + (i % 4),
      assists: 10 + (i % 9),
      damage: 15000 + (i % 10) * 1500,
      gold: 12000 + (i % 7) * 600,
      duration: (15 + (i % 30)) * 60,
      delta,
      srEnd: sr,
      items: items.filter((_, k) => (i + k) % 3 !== 0).map((icon) => ({ icon, kind: "Item" })),
    });
  }
  scout.keepHistory(rows);
}
scout.setPlayer({ id: PROFILE_ID, name: "AaronPlusOne" });
scout.stop();
// 1.33: a duo, for the duo record.
scout.setDuo({ id: "aaaaaaaa-0000-4000-8000-000000000012", name: playerName(12) });
scout.stop();
await scout.refresh();
await new Promise((r) => setTimeout(r, 300));
scout.stop();
// 1.30 extras on screen: a friend in a match, a blocked check, your own tags and recent players.
scout.setSettings({ friendWatch: true, customTags: [{ id: "cjg", label: "Good jungler", icon: "🔥" }] });
scout.changed({ friendsLive: [{ id: "aaaaaaaa-0000-4000-8000-000000000011", name: playerName(11), matchId: LIVE_ID, god: "Ymir", since: new Date(Date.now() - 4 * 60_000).toISOString() }] });
scout.addRecent({ id: "aaaaaaaa-0000-4000-8000-000000000012", name: playerName(12) });
// 1.32 Friends page: three friends, one in a match, one with alerts off.
for (const n of [11, 13, 14]) {
  const id = `aaaaaaaa-0000-4000-8000-0000000000${n}`;
  scout.setFriend(id, { name: playerName(n) });
  await scout.profile(id, 0, { live: false }).catch(() => null);
}
scout.muteFriend("aaaaaaaa-0000-4000-8000-000000000014", true);
if (!README) scout.status({ error: "Cloudflare stopped the profile page.", blocked: true });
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
await new Promise((r) => server.listen(Number(process.env.PREVIEW_PORT) || 0, "127.0.0.1", r));
if (process.env.PREVIEW_HOLD) { console.log("serving"); await new Promise(() => {}); }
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
const sizes = [["1080p", 1920, 1080], ["1440p", 2560, 1440], ["laptop", 1366, 768]];
// The rank change title, icons and SR all fit on screen (the laptop size too).
async function rankStageFits(p) {
  const bad = await p.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll(".rc-kicker, .rc-new, .rc-names, .rc-sr, .rc-line")) {
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) out.push(el.className);
    }
    return out;
  });
  if (bad.length) throw new Error(`rank change runs off the screen: ${bad.join(", ")}`);
}
const views = [
  ["scout", async (p) => p.click(".switch button:has-text('Scout')")],
  ["picks", async (p) => p.click(".switch button:has-text('Picks')")],
  ["board", async (p) => p.click(".switch button:has-text('Scoreboard')")],
  ["board-note", async (p) => {
    // Scoreboard rows have the Lobby's note and Compare buttons on hover; the note box opens above everything.
    const row = p.locator(".scoreboard tbody tr:has(.board-actions .note-btn)").last();
    await row.hover();
    if (!(await row.locator(".board-actions .pin-btn").count())) throw new Error("the scoreboard hover tray has no Pin button (the Lobby's has one)");
    // A pin moves the player to the top of their team, and stays on them (like a tag) until unpinned.
    const name = (await row.locator(".god-cell b").first().innerText()).split("\n")[0].trim();
    await row.locator(".board-actions .pin-btn").click();
    const team = p.locator(".team", { has: p.locator(`.scoreboard tbody tr:first-child .god-cell b:has-text("${name}")`) });
    if (!(await team.count())) throw new Error(`pinning ${name} did not move them to the top of their team`);
    await p.waitForTimeout(300);
    const kept = await p.evaluate(async () => ((await (await fetch("/api/state?since=-1")).json()).settings?.pins || []).length);
    if (kept !== 1) throw new Error(`a pin should be kept on the player (found ${kept})`);
    const first = p.locator(`.scoreboard tbody tr:first-child:has(.god-cell b:has-text("${name}"))`);
    await first.hover();
    await first.locator(".board-actions .pin-btn").click();
    await p.waitForTimeout(150);
    // Every button of the tray shows whole inside its team card, the last row included.
    const cut = await row.evaluate((tr) => {
      const card = tr.closest(".team").getBoundingClientRect();
      return [...tr.querySelectorAll(".board-actions button")].filter((b) => { const r = b.getBoundingClientRect(); return r.bottom > card.bottom + 0.5 || r.top < card.top - 0.5; }).map((b) => b.className);
    });
    if (cut.length) throw new Error(`the scoreboard hover tray is cut off by the team card: ${cut.join(", ")}`);
    await row.locator(".board-actions .note-btn-wrap .note-btn").click();
    await p.waitForSelector(".floating.note-pop", { timeout: 5000 });
  }],
  ["pending", async (p) => {
    // Roster pending: ten names, no teams. Each player but you (and your duo) has "+ My team".
    await p.keyboard.press("Escape");
    await p.waitForSelector(".floating", { state: "detached", timeout: 5000 }).catch(() => {});
    await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("s2-team:")).forEach((k) => localStorage.removeItem(k)));
    await p.route(/\/api\/state/, async (route) => {
      const res = await route.fetch({ url: route.request().url().replace(/since=[^&]*/, "since=-1") });
      const body = await res.json();
      const m = body.lobby?.match;
      if (m && body.lobby.kind === "live") {
        // The last player has a private profile (no id): they can be marked too.
        const roster = [...(m.order || []), ...(m.chaos || [])].map((pl, i, all) => ({ uuid: null, profileId: i === all.length - 1 ? null : pl.profileId, name: pl.name, rank: null, team: null, god: null, godIcon: null, role: null }));
        body.lobby.match = { ...m, pendingRoster: true, rosterUnresolved: true, order: [], chaos: [], roster };
        if (!body.same) body.version = (body.version || 0) + 200000;
      }
      await route.fulfill({ response: res, json: body });
    });
    await p.click(".switch button:has-text('Scout')").catch(() => {});
    await p.waitForSelector(".pending-top", { timeout: 8000 });
    const buttons = await p.locator(".team-pick").count();
    if (buttons < 8) throw new Error(`the pending lobby shows ${buttons} "+ My team" buttons, expected one on each player but you and your duo`);
  }],
  ["pending-sorted", async (p) => {
    // Mark your teammates: they join you on your side, the rest become the enemy team, and a sixth can't be added.
    // You and your duo are on your side already, so it takes three clicks here.
    for (let i = 0; i < 4 && (await p.locator(".team-pick:not(.on):not(:disabled)").count()) && !/5 of 5/.test(await p.locator(".scout-team-title").first().innerText()); i++) {
      await p.locator(".scout-team:nth-child(2) .team-pick:not(.on):not(:disabled)").first().click();
      await p.waitForTimeout(120);
    }
    const titles = await p.locator(".scout-team-title").allInnerTexts();
    if (!/YOUR TEAM · 5 of 5/.test(titles[0] || "") || !/ENEMY TEAM/.test(titles[1] || "")) throw new Error(`after marking your team the columns read ${JSON.stringify(titles)}`);
    const enemyOpen = await p.locator(".scout-team:nth-child(2) .team-pick:not(:disabled)").count();
    if (enemyOpen) throw new Error("with your team full, players on the enemy side can still be added");
    // Once Smitesource lists the teams, the buttons are gone (clicking can't put anyone on the wrong side).
  }],
  ["pending-done", async (p) => {
    await p.unroute(/\/api\/state/).catch(() => {});
    await p.waitForSelector(".pending-top", { state: "detached", timeout: 10000 });
    if (await p.locator(".team-pick").count()) throw new Error("the + My team buttons still show after the teams are listed");
  }],
  ["scout-final", async (p) => {
    // A finished match: every player has an SR change after the K/D/A, the widest that line gets.
    await p.keyboard.press("Escape");
    await p.waitForSelector(".floating", { state: "detached", timeout: 5000 }).catch(() => {});
    await p.route(/\/api\/state/, async (route) => {
      const res = await route.fetch({ url: route.request().url().replace(/since=[^&]*/, "since=-1") });
      const body = await res.json();
      const m = body.lobby?.match;
      if (m) {
        m.live = false;
        for (const pl of [...(m.order || []), ...(m.chaos || [])]) if (pl.god === "Baron Samedi") pl.role = "Support";
        for (const pl of [...(m.order || []), ...(m.chaos || [])]) pl.delta = pl.team === m.order?.[0]?.team ? 163 : -155;
        if (!body.same) body.version = (body.version || 0) + 100000;
      }
      await route.fulfill({ response: res, json: body });
    });
    await p.click(".switch button:has-text('Scout')");
    await p.waitForSelector(".scout-player .sp-now i", { timeout: 8000 });
  }],
  ["note-pop", async (p) => {
    // The note popup of a player low on the enemy side: above every row, inside the window.
    await p.unroute(/\/api\/state/).catch(() => {});
    await p.click(".switch button:has-text('Scout')");
    const rows = p.locator(".scout-team.chaos .scout-player");
    const row = rows.nth(1);
    await row.hover();
    await row.locator(".note-btn").first().click();
    await p.waitForSelector(".floating.note-pop", { timeout: 5000 });
  }],
  ["compare", async (p) => {
    await p.keyboard.press("Escape");
    await p.waitForSelector(".floating", { state: "detached", timeout: 5000 }).catch(() => {});
    await p.click(".switch button:has-text('Scout')");
    await p.click("button[title='Compare this player with you']");
    await p.waitForSelector(".cmp-table", { timeout: 10000 });
  }],
  ["matches", async (p) => {
    await p.keyboard.press("Escape");
    await p.click(".tabs button:has-text('Matches')");
  }],
  ["opened", async (p) => {
    await p.click(".form-tile");
    await p.waitForSelector(".opened-bar", { timeout: 10000 });
  }],
  ["back-trail", async (p) => {
    // Match → player → their match: each Back goes exactly one page back.
    await p.locator(".opened .plink:visible").last().click();
    await p.waitForSelector(".person .form-tile", { timeout: 15000 });
    // The player's header: the "Top gods" label is not squeezed to one word a line.
    const squeezed = await p.evaluate(() => { const l = document.querySelector(".person .hero-label"); return l && l.getBoundingClientRect().width < 80 ? Math.round(l.getBoundingClientRect().width) : 0; });
    if (squeezed) throw new Error(`the player's Top gods label is squeezed to ${squeezed}px`);
    await p.click(".person .form-tile");
    await p.waitForSelector(".opened-bar", { timeout: 10000 });
    await p.click(".opened-bar .back");
    await p.waitForSelector(".person", { timeout: 5000 }).catch(() => { throw new Error("Back from a player's match skipped their page"); });
    await p.click(".person .back");
    await p.waitForSelector(".opened-bar", { timeout: 10000 }).catch(() => { throw new Error("Back from a player skipped the match you came from"); });
  }],
  ["recap", async (p) => {
    await p.click(".opened-bar button:has-text('Recap')");
    await p.waitForSelector(".recap-modal", { timeout: 5000 });
  }],
  ["shortcuts", async (p) => {
    await p.keyboard.press("Escape");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".modal-back", { state: "detached", timeout: 5000 }).catch(() => {});
    await p.keyboard.press("Shift+Slash");
    await p.waitForSelector(".shortcuts-modal", { timeout: 5000 });
  }],
  ["data", async (p) => {
    await p.click(".shortcuts-modal button:has-text('Done')");
    await p.waitForSelector(".modal-back", { state: "detached", timeout: 5000 });
    await p.click("button[title='Settings']");
    await p.click(".settings-nav button:has-text('Your data')");
  }],
  ["search", async (p) => {
    await p.click(".settings-modal button:has-text('Done')");
    await p.focus(".topbar .search input");
  }],
  ["stats", async (p) => {
    await p.keyboard.press("Escape");
    await p.keyboard.press("Escape");
    await p.click(".tabs button:has-text('Stats')");
  }],
  ["rankup", async (p) => {
    // A game ends with a new rank: the floating SR change, the flash and the confetti.
    await p.route(/\/api\/state/, async (route) => {
      const res = await route.fetch({ url: route.request().url().replace(/since=[^&]*/, "since=-1") });
      const body = await res.json();
      if (body.profile) body.profile = { ...body.profile, sr: 2014, tier: { name: "Gold 3", base: "Gold", division: 3 }, peakSr: 2014 };
      if (!body.same) body.version = (body.version || 0) + 100000;
      await route.fulfill({ response: res, json: body });
    });
    await p.waitForSelector(".sr-float", { timeout: 8000 });
    // The full-screen rank up plays over every tab: shot once the new rank has landed.
    await p.waitForSelector(".rc-overlay.rc-up", { timeout: 8000 });
    await p.waitForTimeout(3600);
    await rankStageFits(p);
  }],
  ["rankdown", async (p) => {
    await p.keyboard.press("Escape");
    await p.waitForSelector(".rc-overlay", { state: "detached", timeout: 5000 });
    await p.evaluate(() => {
      const t = (name, base, division) => ({ name, base, division });
      window.dispatchEvent(new CustomEvent("rank-preview", { detail: { from: t("Gold 3", "Gold", 3), to: t("Silver 1", "Silver", 1), fromSr: 2012, sr: 1959, up: false } }));
    });
    await p.waitForSelector(".rc-overlay.rc-down", { timeout: 5000 });
    await p.waitForTimeout(3600);
    await rankStageFits(p);
  }],
  ["rank-buttons", async (p) => {
    // Settings' test buttons start from your rank now (Gold 3 here): down is Silver 1, up is Gold 2.
    await p.keyboard.press("Escape");
    await p.waitForSelector(".rc-overlay", { state: "detached", timeout: 5000 });
    await p.click("button[title='Settings']");
    await p.fill(".settings-search", "rank change");
    for (const [label, want] of [["Rank down", "Gold 3 → Silver 1"], ["Rank up", "Gold 3 → Gold 2"]]) {
      await p.click(`.rank-preview-buttons button:has-text('${label}')`);
      await p.waitForSelector(".rc-overlay", { timeout: 5000 });
      const got = await p.evaluate(() => `${document.querySelector(".rc-from")?.textContent} → ${document.querySelector(".rc-to")?.textContent}`);
      if (got !== want) throw new Error(`Settings ${label} shows ${got}, expected ${want}`);
      await p.keyboard.press("Escape");
      await p.waitForSelector(".rc-overlay", { state: "detached", timeout: 5000 });
    }
    await p.keyboard.press("Escape");
    await p.waitForSelector(".settings-modal", { state: "detached", timeout: 5000 });
    // The pointer leaves the page so no chart tip opens where the button was.
    await p.mouse.move(1, 1);
    await p.waitForTimeout(300);
  }],
  ["friends", async (p) => {
    await p.keyboard.press("Escape");
    await p.waitForSelector(".rc-overlay", { state: "detached", timeout: 5000 });
    await p.unroute(/\/api\/state/).catch(() => {});
    // The faked Gold 3 goes back to the real Silver 1: that rank down plays too, then closes.
    if (await p.waitForSelector(".rc-overlay", { timeout: 6000 }).catch(() => null)) {
      await p.keyboard.press("Escape");
      await p.waitForSelector(".rc-overlay", { state: "detached", timeout: 5000 });
    }
    await p.click(".tabs button:has-text('Friends')");
    await p.waitForSelector(".friend-row", { timeout: 5000 });
  }],
  ["friend-search", async (p) => {
    await p.fill(".friends-add input", "Pla");
    await p.waitForSelector(".friends-add .suggest", { timeout: 5000 });
  }],
  ["command", async (p) => {
    await p.keyboard.press("Control+k");
    await p.waitForSelector(".command-modal", { timeout: 5000 });
    await p.keyboard.type("th");
  }],
  ["settings-search", async (p) => {
    await p.keyboard.press("Escape");
    await p.waitForSelector(".command-modal", { state: "detached", timeout: 5000 });
    await p.click("button[title='Settings']");
    await p.fill(".settings-search", "friend");
  }],
  ["history-search", async (p) => {
    await p.click(".settings-modal button:has-text('Done')");
    await p.click(".tabs button:has-text('Matches')");
    await p.fill(".history-search input", "Thor");
    await p.waitForTimeout(600);
  }],
  ["hard-block", async (p) => {
    // Cloudflare's firewall block: a plain message saying what happened and when the app tries again.
    await p.keyboard.press("Escape").catch(() => {});
    await p.route(/\/api\/state/, async (route) => {
      const res = await route.fetch({ url: route.request().url().replace(/since=[^&]*/, "since=-1") });
      const body = await res.json();
      body.status = { ...(body.status || {}), blocked: true, hardBlock: true, error: "Smitesource has blocked this connection for now. Showing saved data.", retryAt: new Date(Date.now() + 30 * 60_000).toISOString() };
      if (!body.same) body.version = (body.version || 0) + 300000;
      await route.fulfill({ response: res, json: body });
    });
    await p.waitForSelector(".status-banner:has-text('blocked your connection')", { timeout: 8000 });
    await p.unroute(/\/api\/state/).catch(() => {});
  }],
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
  // "What's new" opens once after an update: keep a picture of it, then close it.
  const fresh = await page.waitForSelector(".whatsnew-modal", { timeout: 3000 }).catch(() => null);
  if (fresh) {
    await page.screenshot({ path: path.join(out, `${label}-whatsnew.png`) });
    await page.click(".whatsnew-modal button:has-text('Got it')");
  }
  for (const [name, go] of views) {
    if (name === "scout") await page.click(".tabs button:has-text('Lobby')");
    await go(page).catch(async (e) => {
      // Say what was in the way, so a failure in CI can be fixed without the screenshots.
      const why = await page
        .evaluate(() => {
          const b = document.querySelector("button[title='Settings']")?.getBoundingClientRect();
          const top = b ? document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) : null;
          const n = [...document.querySelectorAll(".settings-nav button")].find((x) => /Your data/.test(x.textContent));
          const nb = n?.getBoundingClientRect();
          const nTop = nb ? document.elementFromPoint(nb.x + nb.width / 2, nb.y + nb.height / 2) : null;
          return JSON.stringify({ nav: nb && [nb.x, nb.y, nb.width, nb.height], navTop: nTop ? `${nTop.tagName}.${nTop.className}:${nTop.textContent.slice(0, 30)}` : null, viewport: [innerWidth, innerHeight], settings: b && [b.x, b.y, b.width, b.height], onTop: top ? `${top.tagName}.${top.className}` : null, modals: [...document.querySelectorAll(".modal-back .modal")].map((m) => m.className) });
        })
        .catch(() => "");
      errors.push(`${label} ${name}: ${e.message.split("\n")[0]} ${why}`);
    });
    await page.waitForTimeout(700);
    const broke = await page.$(".view-error");
    if (broke) errors.push(`${label} ${name}: ${await broke.innerText()}`);
    // A pulsing glow reaches 8px past its dot: no box around it may cut that off.
    const clipped = await page.evaluate(() => {
      const bad = [];
      for (const el of document.querySelectorAll("body *")) {
        const pseudo = /s2-pulse/.test(getComputedStyle(el, "::before").animationName);
        if (!pseudo && !/s2-pulse/.test(getComputedStyle(el).animationName)) continue;
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        const mid = r.top + r.height / 2;
        const pad = pseudo ? parseFloat(getComputedStyle(el).paddingLeft) || 0 : 0;
        const dot = pseudo ? { left: r.left + pad, right: r.left + pad + 7, top: mid - 3.5, bottom: mid + 3.5 } : r;
        for (let p = pseudo ? el : el.parentElement; p && p !== document.body; p = p.parentElement) {
          const cs = getComputedStyle(p);
          if (cs.overflow === "visible" && cs.overflowX === "visible" && cs.overflowY === "visible") continue;
          const b = p.getBoundingClientRect();
          if (dot.left - b.left < 8 || b.right - dot.right < 8 || dot.top - b.top < 8 || b.bottom - dot.bottom < 8) bad.push(`${el.className} cut by ${p.className}`);
          break;
        }
      }
      return bad;
    });
    for (const c of clipped) errors.push(`${label} ${name}: glow cut off: ${c}`);
    // Every open popup, menu or dropdown: inside the window, on a solid background, and
    // nothing else drawn over it.
    const popBad = await page.evaluate(() => {
      const bad = [];
      for (const el of document.querySelectorAll(".floating, .suggest, .timer-pop, .god-picker-list, .session-tip, .chart-tip, .note-pop")) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") continue;
        const tag = (el.className || el.tagName).toString().split(" ").slice(0, 2).join(".");
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(`${tag} goes outside the window`);
        let solid = false;
        for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
          const cs = getComputedStyle(n);
          const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
          const alpha = m ? (m[1].split(",")[3] === undefined ? 1 : parseFloat(m[1].split(",")[3])) : 0;
          if (alpha >= 0.95 || (cs.backgroundImage !== "none" && !/transparent/.test(cs.backgroundImage))) { solid = true; break; }
          if (n.classList.contains("card") || n === el) continue;
          break;
        }
        if (!solid) bad.push(`${tag} is see-through`);
        const pts = [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]];
        for (const [fx, fy] of pts) {
          const x = Math.min(innerWidth - 2, Math.max(1, r.left + r.width * fx));
          const y = Math.min(innerHeight - 2, Math.max(1, r.top + r.height * fy));
          const top = document.elementFromPoint(x, y);
          if (top && !el.contains(top)) {
            bad.push(`${tag} is covered by ${(top.className || top.tagName).toString().split(" ")[0]}`);
            break;
          }
        }
      }
      return bad;
    });
    for (const c of popBad) errors.push(`${label} ${name}: popup ${c}`);
    // Lobby text that matters is never cut off with "…" or split over two lines.
    if (name === "picks") {
      // A player's "locked god · rank · SR" line never runs into the roles beside it.
      const over = await page.evaluate(() => {
        const bad = [];
        for (const el of document.querySelectorAll(".pick-sub")) {
          const row = el.closest(".pick-row") || el.parentElement.parentElement.parentElement;
          const roles = row?.querySelector(".pick-roles")?.getBoundingClientRect();
          const right = Math.max(...[...el.querySelectorAll(".nowrap")].map((n) => n.getBoundingClientRect().right), el.getBoundingClientRect().right);
          if (roles && right > roles.left + 1) bad.push(`runs into the roles: "${el.textContent.trim()}"`);
        }
        return bad;
      });
      for (const c of over) errors.push(`${label} ${name}: ${c}`);
    }
    if (name === "scout" || name === "scout-final") {
      const cut = await page.evaluate(() => {
        const bad = [];
        for (const el of document.querySelectorAll(".scout-player .on-god, .scout-player .sp-now")) {
          if (!el.offsetParent) continue;
          if (el.scrollWidth > el.clientWidth + 1) bad.push(`cut off: "${el.textContent.trim()}"`);
          if (el.classList.contains("sp-now") && new Set([...el.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top))).size > 1) bad.push(`split over two lines: "${el.textContent.trim()}"`);
        }
        // Names are never cut off, and the god · role · K/D/A line stays on one line.
        for (const el of document.querySelectorAll(".scout-player .sp-name b, .scout-player .name-line .plink")) {
          if (el.scrollWidth > el.clientWidth + 1) bad.push(`name cut off: "${el.textContent.trim()}"`);
        }
        for (const el of document.querySelectorAll(".scout-player .god-role")) {
          if (new Set([...el.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top))).size > 1) bad.push(`god line wraps: "${el.textContent.trim()}"`);
          const box = el.closest(".sp-name").getBoundingClientRect();
          if (el.getBoundingClientRect().right > box.right + 1) bad.push(`god line runs out of its column: "${el.textContent.trim()}"`);
          const now = el.parentElement.querySelector(".sp-now");
          const rank = el.closest(".scout-player")?.querySelector(".sp-rank")?.getBoundingClientRect();
          if (now && (now.getBoundingClientRect().right > box.right + 1 || (rank && now.getBoundingClientRect().right > rank.left))) bad.push(`K/D/A runs out of its column: "${now.textContent.trim()}"`);
        }
        // The season "KDA · games" line never leaves "games" alone on a line.
        for (const el of document.querySelectorAll(".scout-player .sp-season .nowrap")) {
          if (new Set([...el.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top))).size > 1) bad.push(`season line splits: "${el.textContent.trim()}"`);
        }
        // Season and Roles text stays in its own column and inside its row.
        for (const row of document.querySelectorAll(".scout-player")) {
          const pairs = [[".sp-season", ".sp-roles"], [".sp-roles", ".sp-gods"], [".sp-rank", ".sp-season"]];
          for (const [a, nb] of pairs) {
            const col = row.querySelector(a);
            const next = row.querySelector(nb)?.getBoundingClientRect();
            if (!col || !next || !col.offsetParent) continue;
            const own = col.getBoundingClientRect();
            // Each piece of text (and each form dot) must sit inside the column, with a few pixels to spare
            // in Season: Windows draws the same text a little wider than here.
            const spare = a === ".sp-season" ? 6 : -1;
            const walk = document.createTreeWalker(col, NodeFilter.SHOW_TEXT);
            const pieces = [];
            for (let t = walk.nextNode(); t; t = walk.nextNode()) {
              if (!t.textContent.trim() || t.parentElement.closest(".lately")) continue;
              const range = document.createRange();
              range.selectNodeContents(t);
              pieces.push([range.getBoundingClientRect(), t.textContent.trim()]);
            }
            for (const dot of col.querySelectorAll(".form-dots i")) pieces.push([dot.getBoundingClientRect(), "form dot"]);
            const over = pieces.find(([r]) => r.width && (r.right > next.left + 1 || r.right > own.right - spare));
            if (over) bad.push(`${a} runs into ${nb}: "${over[1].slice(0, 40)}"`);
          }
          const rb = row.getBoundingClientRect();
          for (const el of row.querySelectorAll(".sp-season > *, .sp-roles > *")) {
            const r = el.getBoundingClientRect();
            if (r.height && r.bottom > rb.bottom + 1) { bad.push(`text runs out of the bottom of the row: "${el.textContent.trim().slice(0, 40)}"`); break; }
          }
        }
        // The hover buttons never cover the name.
        for (const row of document.querySelectorAll(".scout-player")) {
          const tray = row.querySelector(".sp-actions")?.getBoundingClientRect();
          const nm = row.querySelector(".name-line")?.getBoundingClientRect();
          if (tray && nm && tray.right > nm.left && tray.left < nm.right && tray.bottom > nm.top && tray.top < nm.bottom) bad.push("hover buttons cover the name");
        }
        return bad;
      });
      for (const c of cut) errors.push(`${label} ${name}: ${c}`);
    }
    await page.screenshot({ path: path.join(out, `${label}-${name}.png`) });
    if (name === "stats") {
      // The insights sit below the mastery table: a full-page shot, and the first god opened.
      await page.screenshot({ path: path.join(out, `${label}-stats-full.png`), fullPage: true });
      await page.click(".mastery-table tbody tr").catch(() => {});
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(out, `${label}-god.png`), fullPage: true });
    }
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
