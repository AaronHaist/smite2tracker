/**
 * Opens public Smitesource pages in hidden windows and reads what those pages
 * already carry: the props embedded in the page and the JSON the page loads
 * for itself while it opens. It makes no request a person opening the same
 * page would not make, and it never touches Smite 2.
 */
import { BrowserWindow, session } from "electron";

const ORIGIN = "https://smitesource.com";
const POOL_SIZE = 3;
const PARTITION = "persist:smitesource";
const CAPTURE = /\/rpc\/matches\/(getPlayerMatches|getPlayerLiveState)\b/;
const ALLOWED_FRAMES = /^https:\/\/(smitesource\.com|challenges\.cloudflare\.com)\//;

const pool = [];
const waiters = [];
let sessionReady = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function prepareSession() {
  if (sessionReady) return session.fromPartition(PARTITION);
  sessionReady = true;
  const ses = session.fromPartition(PARTITION);
  // Background pages only need their HTML, scripts and data. Skipping pictures,
  // fonts, styles, video and ad frames makes each page open several times faster.
  ses.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (details, callback) => {
    const type = details.resourceType;
    if (type === "image" || type === "font" || type === "media" || type === "stylesheet") return callback({ cancel: true });
    if (type === "subFrame" && !ALLOWED_FRAMES.test(details.url)) return callback({ cancel: true });
    if (/googlesyndication|doubleclick|googletagmanager|google-analytics|twitch\.tv|youtube\.com|adservice/i.test(details.url)) {
      return callback({ cancel: true });
    }
    return callback({});
  });
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  return ses;
}

function makeWindow() {
  const win = new BrowserWindow({
    show: false,
    skipTaskbar: true,
    focusable: false,
    width: 1280,
    height: 900,
    webPreferences: {
      partition: PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      images: false,
      spellcheck: false,
    },
  });
  prepareSession();
  const contents = win.webContents;
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.setAudioMuted(true);
  // No peer-to-peer sockets from background pages: nothing here should ever listen.
  contents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
  const agent = contents.getUserAgent().replace(/\s*Electron\/[\d.]+\s*/g, " ").replace(/\s*smite2tracker\/[\d.]+\s*/gi, " ").replace(/\s+/g, " ").trim();
  contents.setUserAgent(agent);

  const slot = { win, busy: false, capture: null };
  try {
    contents.debugger.attach("1.3");
    contents.debugger.sendCommand("Network.enable").catch(() => {});
    const urls = new Map();
    contents.debugger.on("message", (_event, method, params) => {
      if (method === "Network.responseReceived" && CAPTURE.test(params.response?.url || "")) {
        urls.set(params.requestId, params.response.url);
      } else if (method === "Network.loadingFinished" && urls.has(params.requestId)) {
        const url = urls.get(params.requestId);
        urls.delete(params.requestId);
        const capture = slot.capture;
        if (!capture) return;
        contents.debugger
          .sendCommand("Network.getResponseBody", { requestId: params.requestId })
          .then(({ body, base64Encoded }) => {
            const text = base64Encoded ? Buffer.from(body, "base64").toString("utf8") : body;
            const name = url.match(CAPTURE)[1];
            try {
              capture[name] = JSON.parse(text).json ?? null;
            } catch {
              /* not JSON */
            }
          })
          .catch(() => {});
      }
    });
  } catch {
    /* debugger unavailable: pages still read their embedded props */
  }
  win.on("closed", () => {
    const at = pool.indexOf(slot);
    if (at >= 0) pool.splice(at, 1);
  });
  return slot;
}

async function acquire() {
  const free = pool.find((slot) => !slot.busy && !slot.win.isDestroyed());
  if (free) {
    free.busy = true;
    return free;
  }
  if (pool.length < POOL_SIZE) {
    const slot = makeWindow();
    slot.busy = true;
    pool.push(slot);
    return slot;
  }
  return new Promise((resolve) => waiters.push(resolve));
}

function release(slot) {
  slot.capture = null;
  const next = waiters.shift();
  if (next && !slot.win.isDestroyed()) {
    next(slot);
    return;
  }
  slot.busy = false;
}

export function closeScout() {
  for (const slot of pool.splice(0)) {
    if (!slot.win.isDestroyed()) slot.win.destroy();
  }
}

async function load(contents, url, ms) {
  let timer;
  const finished = new Promise((resolve) => {
    const done = () => resolve(true);
    contents.once("did-finish-load", done);
    contents.once("did-fail-load", done);
    timer = setTimeout(() => resolve(false), ms);
  });
  contents.loadURL(url).catch(() => {});
  const ok = await finished;
  clearTimeout(timer);
  return ok;
}

async function run(contents, script, ms = 8000) {
  return Promise.race([
    contents.executeJavaScript(script, true),
    sleep(ms).then(() => {
      throw new Error("timed out");
    }),
  ]);
}

const CHALLENGE = /just a moment|performing security verification|verify you are human|cf-browser-verification/i;

async function passChallenge(contents) {
  for (let i = 0; i < 30; i += 1) {
    let sample = "";
    try {
      sample = await run(contents, `(document.title || "") + "\\n" + ((document.body && document.body.innerText) || "").slice(0, 300)`, 3000);
    } catch {
      return false;
    }
    if (!CHALLENGE.test(sample)) return true;
    await sleep(500);
  }
  return false;
}

/** Runs inside the page: pulls named props objects out of the page's embedded data. */
const EXTRACT = (keys) => `(() => {
  let flight = "";
  const pushes = Array.isArray(self.__next_f) ? self.__next_f : null;
  if (pushes) {
    for (const entry of pushes) if (entry && typeof entry[1] === "string") flight += entry[1];
  }
  if (!flight) {
    for (const script of document.scripts) {
      const m = (script.textContent || "").match(/^self\\.__next_f\\.push\\((\\[[\\s\\S]*\\])\\)\\s*;?\\s*$/);
      if (!m) continue;
      try { const a = JSON.parse(m[1]); if (typeof a[1] === "string") flight += a[1]; } catch {}
    }
  }
  const scanTo = (k) => {
    const stack = []; let inS = false, esc = false;
    for (let p = 0; p < k; p++) {
      const c = flight[p];
      if (inS) { if (esc) esc = false; else if (c === "\\\\") esc = true; else if (c === '"') inS = false; continue; }
      if (c === '"') inS = true; else if (c === "{") stack.push(p); else if (c === "}") stack.pop(); else if (c === "\\n") stack.length = 0;
    }
    return stack[stack.length - 1];
  };
  const objectAt = (i) => {
    let depth = 0, inS = false, esc = false;
    for (let p = i; p < flight.length; p++) {
      const c = flight[p];
      if (inS) { if (esc) esc = false; else if (c === "\\\\") esc = true; else if (c === '"') inS = false; continue; }
      if (c === '"') inS = true; else if (c === "{") depth++; else if (c === "}") { depth--; if (depth === 0) return flight.slice(i, p + 1); }
    }
    return null;
  };
  const found = {};
  for (const [name, marker, need] of ${JSON.stringify(keys)}) {
    let from = 0;
    while (true) {
      const k = flight.indexOf('"' + marker + '":', from);
      if (k < 0) break;
      from = k + marker.length;
      const start = scanTo(k);
      if (start == null) continue;
      let obj = null;
      try { obj = JSON.parse(objectAt(start)); } catch { continue; }
      if (need && !(need in obj)) continue;
      found[name] = obj;
      break;
    }
  }
  return JSON.stringify({ found, title: document.title || "", hasFlight: flight.length > 0 });
})()`;

const PROFILE_KEYS = [
  ["header", "secondaryName", "playerUuid"],
  ["stats", "currentRank", "peakRank"],
];

const MATCH_KEYS = [
  ["summary", "team1Players", "rosterUnresolved"],
  ["board", "team1Players", "matchIsComplete"],
];

function trimBoard(board) {
  if (!board) return board;
  const {
    godCatalogBySlug,
    godCatalogByNormalizedKey,
    godAbilityLookupBySlug,
    itemCatalogByMasterId,
    itemCatalogByNormalizedName,
    ...rest
  } = board;
  const slim = (p) => {
    const { abilityDamage, itemDamage, ...keep } = p || {};
    return keep;
  };
  rest.team1Players = (rest.team1Players || []).map(slim);
  rest.team2Players = (rest.team2Players || []).map(slim);
  return rest;
}

/**
 * Runs inside a match page: what the page shows while Hi-Rez has not sent the
 * first game data yet ("ROSTER PENDING"): the lobby list of player links with
 * their rank, and the running clock. Read from the page text, so it keeps
 * working if the data behind it is renamed.
 */
const PENDING_LOBBY = `(() => {
  const text = (document.body && document.body.innerText) || "";
  const pending = /roster pending|teams pending/i.test(text);
  const players = [];
  const seen = new Set();
  for (const a of document.querySelectorAll('a[href*="/player/"]')) {
    const m = (a.getAttribute("href") || "").match(/\/player\/([0-9a-f-]{36})/i);
    if (!m || seen.has(m[1].toLowerCase())) continue;
    const name = (a.innerText || "").split("\n").map((s) => s.trim()).filter(Boolean)[0] || "";
    if (!name || name.length > 40) continue;
    // The row around the link carries the rank ("Silver 1").
    let row = a;
    for (let i = 0; i < 4 && row.parentElement && (row.innerText || "").length < 30; i++) row = row.parentElement;
    const rank = ((row.innerText || "").match(/\b(Bronze|Silver|Gold|Platinum|Diamond|Obsidian|Amber|Master|Grandmaster|Demigod|Deity)\s*([1-5]|I{1,3}|IV|V)?\b/i) || [])[0] || null;
    seen.add(m[1].toLowerCase());
    players.push({ profileId: m[1].toLowerCase(), name, rank });
  }
  // The page's running clock reads like "4m 18s".
  const clock = text.match(/\b(\d{1,3})\s*m\s+(\d{1,2})\s*s\b/i);
  const elapsed = clock ? Number(clock[1] || 0) * 60 + Number(clock[2]) : null;
  return JSON.stringify({ pending, players: players.slice(0, 12), elapsed });
})()`;

/**
 * Runs inside a profile page: a link to a live match the page shows, for when
 * the live data the page loads has another shape.
 */
const LIVE_LINK = `(() => {
  for (const a of document.querySelectorAll('a[href*="/match/"]')) {
    const m = (a.getAttribute("href") || "").match(/\/match\/([0-9a-f-]{36})/i);
    if (!m) continue;
    let box = a;
    for (let i = 0; i < 3 && box.parentElement && (box.innerText || "").length < 12; i++) box = box.parentElement;
    if (/\blive\b|in (a )?match|in game|roster pending/i.test(box.innerText || "")) return m[1].toLowerCase();
  }
  return null;
})()`;

/**
 * Opens a page, waits for Cloudflare and for the data the page loads itself.
 * @returns {Promise<{ ok, blocked, found, captured }>}
 */
async function readPage(url, { keys, waitFor = [], timeout = 15000, extra = null, settle = null }) {
  const slot = await acquire();
  const contents = slot.win.webContents;
  const captured = {};
  slot.capture = captured;
  try {
    await load(contents, url, timeout);
    if (!(await passChallenge(contents))) return { ok: false, blocked: true };
    let parsed = null;
    for (let i = 0; i < 24; i += 1) {
      try {
        parsed = JSON.parse(await run(contents, EXTRACT(keys)));
      } catch {
        parsed = null;
      }
      const haveProps = parsed && keys.every(([name]) => parsed.found[name]);
      const haveData = waitFor.every((name) => name in captured);
      if (haveProps && haveData) break;
      if (parsed?.hasFlight && i >= 12 && waitFor.every((name) => name in captured)) break;
      await sleep(250);
    }
    // Some data loads seconds after the page is usable (the live state on a
    // profile comes ~3s in): wait for it, up to a limit, before reading.
    if (settle) {
      const until = Date.now() + settle.ms;
      while (Date.now() < until && !settle.names.every((name) => name in captured)) await sleep(250);
      // The badge renders right after the data arrives.
      await sleep(400);
    }
    let more = null;
    if (extra) {
      try {
        more = JSON.parse(await run(contents, `JSON.stringify(${extra})`));
      } catch {
        more = null;
      }
    }
    return { ok: Boolean(parsed?.hasFlight), blocked: false, found: parsed?.found || {}, captured: { ...captured }, extra: more };
  } catch {
    return { ok: false, blocked: false, found: {}, captured: { ...captured } };
  } finally {
    release(slot);
  }
}

export async function readProfile(id, { live = true } = {}) {
  const page = await readPage(`${ORIGIN}/player/${id}`, {
    keys: PROFILE_KEYS,
    waitFor: ["getPlayerMatches"],
    // Only your own and your duo's profile need the live state; lobby profiles skip the wait.
    settle: live ? { names: ["getPlayerLiveState"], ms: 8000 } : null,
    extra: LIVE_LINK,
  });
  if (!page.ok) return page;
  return {
    ok: true,
    header: page.found.header || null,
    stats: page.found.stats || null,
    matches: page.captured.getPlayerMatches?.matches || null,
    live: page.captured.getPlayerLiveState || null,
    liveLink: typeof page.extra === "string" ? page.extra : null,
  };
}

export async function readMatch(id) {
  const page = await readPage(`${ORIGIN}/match/${id}`, { keys: MATCH_KEYS, extra: PENDING_LOBBY });
  if (!page.ok) return page;
  // PENDING_LOBBY returns a JSON string; readPage parsed the outer stringify.
  let pending = page.extra;
  if (typeof pending === "string") {
    try {
      pending = JSON.parse(pending);
    } catch {
      pending = null;
    }
  }
  return { ok: true, summary: page.found.summary || null, board: trimBoard(page.found.board || null), pending };
}

/** Same lookup the search box on smitesource.com runs while you type. */
export async function searchPlayers(query) {
  const slot = await acquire();
  const contents = slot.win.webContents;
  try {
    if (!contents.getURL().startsWith(ORIGIN)) {
      await load(contents, `${ORIGIN}/tracker`, 15000);
      if (!(await passChallenge(contents))) return { blocked: true, rows: [] };
    }
    const text = await run(
      contents,
      `(async () => {
        const headers = { "content-type": "application/json", "x-smitesource-client": "1" };
        const res = await fetch("/rpc/matches/lookupPlayerLocal", { method: "POST", headers, body: JSON.stringify({ json: { query: ${JSON.stringify(query)} } }), signal: AbortSignal.timeout(8000) });
        const body = await res.text();
        return JSON.stringify({ status: res.status, body: body.slice(0, 200000) });
      })()`,
      10000,
    );
    const parsed = JSON.parse(text);
    if (parsed.status === 403 || CHALLENGE.test(parsed.body.slice(0, 400))) return { blocked: true, rows: [] };
    const data = JSON.parse(parsed.body);
    return { rows: Array.isArray(data.json) ? data.json : [] };
  } catch {
    return { rows: [] };
  } finally {
    release(slot);
  }
}
