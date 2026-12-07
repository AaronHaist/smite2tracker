import { BrowserWindow } from "electron";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let hidden = null;
let queue = Promise.resolve();

function exclusive(task) {
  const run = queue.then(task, task);
  queue = run.then(() => {}, () => {});
  return run;
}

function window() {
  if (hidden && !hidden.isDestroyed()) return hidden;
  hidden = new BrowserWindow({
    show: false,
    skipTaskbar: true,
    focusable: false,
    x: -32000,
    y: -32000,
    width: 1280,
    height: 900,
    paintWhenInitiallyHidden: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  hidden.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  const agent = hidden.webContents.getUserAgent().replace(/\s*Electron\/[\d.]+\s*/g, " ").replace(/\s+/g, " ").trim();
  hidden.webContents.setUserAgent(agent);
  return hidden;
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timed out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function run(script, ms = 12000) {
  return withTimeout(window().webContents.executeJavaScript(script, true), ms);
}

async function load(url, ms = 12000) {
  const contents = window().webContents;
  let timer;
  const finished = new Promise((resolve) => {
    const done = () => resolve(true);
    contents.once("did-finish-load", done);
    contents.once("did-fail-load", done);
    timer = setTimeout(() => {
      contents.stop();
      resolve(false);
    }, ms);
  });
  const started = contents.loadURL(url).catch(() => {});
  await finished;
  clearTimeout(timer);
  await started;
}

async function settled() {
  for (let i = 0; i < 16; i += 1) {
    let state;
    try {
      state = await run(`(() => ({
        title: document.title || "",
        text: (document.body && document.body.innerText || "").slice(0, 400),
      }))()`, 4000);
    } catch {
      return false;
    }
    const sample = `${state.title}\n${state.text}`;
    if (!/just a moment|performing security verification|cf-browser-verification/i.test(sample)) return true;
    await sleep(400);
  }
  return false;
}

const READ = `(() => {
  const title = document.title || "";
  const text = (document.body && document.body.innerText) || "";
  const html = document.documentElement ? document.documentElement.outerHTML : "";
  const anchors = [...document.querySelectorAll('a[href*="/player/"]')].slice(0, 30).map((anchor) => {
    const href = anchor.getAttribute("href") || "";
    const id = (href.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0] || null;
    return { id, name: (anchor.innerText || "").split("\\n")[0].trim() };
  }).filter((anchor) => anchor.id);
  const view = [...document.querySelectorAll("a")].find((anchor) => /view match/i.test(anchor.innerText || "") && /\\/match\\//.test(anchor.getAttribute("href") || ""));
  const viewId = view ? ((view.getAttribute("href") || "").match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0] || null : null;
  const images = [...document.querySelectorAll("img")].slice(0, 80).map((img) => ({
    alt: (img.alt || "").trim().slice(0, 80),
    src: img.currentSrc || img.src || "",
    w: img.naturalWidth || img.width || 0,
  })).filter((img) => img.src && img.src.startsWith("http"));
  const idFrom = (href) => ((href || "").match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0] || null;
  const blockFrom = (anchor) => {
    let node = anchor;
    for (let depth = 0; depth < 5 && node.parentElement; depth += 1) {
      const sample = node.parentElement.innerText || "";
      if (sample.length > 24 && sample.length < 700) node = node.parentElement;
      else break;
    }
    const imgs = [...node.querySelectorAll("img")].slice(0, 8).map((img) => ({
      alt: (img.alt || "").trim().slice(0, 40),
      src: img.currentSrc || img.src || "",
      w: img.naturalWidth || img.width || 0,
    })).filter((img) => img.src && img.src.startsWith("http"));
    const time = node.querySelector("time");
    return {
      name: (anchor.innerText || "").split("\\n")[0].trim().slice(0, 48),
      text: (node.innerText || "").slice(0, 500),
      imgs,
      date: time ? (time.getAttribute("datetime") || time.innerText || "") : "",
    };
  };
  const cards = [...document.querySelectorAll('a[href*="/player/"]')].slice(0, 12).map(blockFrom);
  const games = [...document.querySelectorAll('a[href*="/match/"]')].slice(0, 12).map((anchor) => {
    const block = blockFrom(anchor);
    return { ...block, matchId: idFrom(anchor.getAttribute("href") || "") };
  });
  return {
    title,
    href: location.href,
    h1: (document.querySelector("h1") && document.querySelector("h1").innerText) || "",
    text: text.slice(0, 80000),
    html: html.slice(0, 200000),
    anchors,
    viewId,
    images,
    cards,
    games,
  };
})()`;

export function closeTransport() {
  if (hidden && !hidden.isDestroyed()) hidden.destroy();
  hidden = null;
}

export function createTransport() {
  return {
    fetchPage(url) {
      return exclusive(() => fetchPage(url));
    },
    suggestPlayers(query) {
      return exclusive(() => suggestPlayers(query));
    },
    resolveListedMatch(url, index) {
      return exclusive(() => resolveListedMatch(url, index));
    },
  };
}

async function fetchPage(url) {
  try {
    await load(url);
  } catch {
    return { blocked: false, failed: true, title: "", h1: "", text: "", html: "", anchors: [], viewId: null, images: [] };
  }
  const ok = await settled();
  let read;
  try {
    read = await run(READ);
  } catch {
    return { blocked: !ok, failed: true, title: "", h1: "", text: "", html: "", anchors: [], viewId: null, images: [] };
  }
  if (!ok) return { ...read, blocked: true };
  return { ...read, blocked: false };
}

async function resolveListedMatch(url, index) {
  const slot = Number(index);
  if (!Number.isInteger(slot) || slot < 0 || slot > 20) return { id: null };
  const target = String(url || "").includes("tab=") ? url : `${url}?tab=matches`;
  try {
    await load(target);
  } catch {
    return { id: null };
  }
  if (!(await settled())) return { id: null };
  try {
    const text = await run(`(async () => {
      const ids = [...new Set([...document.querySelectorAll("a[href*='/match/']")].map((anchor) => ((anchor.getAttribute("href") || "").match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0]).filter(Boolean))];
      if (ids[${slot}]) return JSON.stringify({ id: ids[${slot}], count: ids.length });
      const buttons = [...document.querySelectorAll("button, a")].filter((el) => {
        const label = el.getAttribute("aria-label") || "";
        return /match/i.test(label) || /\\/match\\//.test(el.getAttribute("href") || "");
      });
      const el = buttons[${slot}] || null;
      if (!el) return JSON.stringify({ id: null, count: buttons.length });
      const href = el.getAttribute("href") || "";
      const direct = (href.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0];
      if (direct) return JSON.stringify({ id: direct, count: buttons.length });
      el.click();
      for (let i = 0; i < 15; i += 1) {
        const link = [...document.querySelectorAll("a[href*='/match/']")].map((anchor) => anchor.getAttribute("href") || "").find(Boolean);
        const id = link && (link.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0];
        if (id) return JSON.stringify({ id, count: buttons.length });
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      return JSON.stringify({ id: null, count: buttons.length });
    })()`, 10000);
    return JSON.parse(text);
  } catch {
    return { id: null };
  }
}

async function suggestPlayers(query) {
      const name = String(query || "").trim();
      if (name.length < 3) return { suggestions: [] };
      const page = window();
      if (!page.webContents.getURL().includes("smitesource.com")) {
        try {
          await load("https://smitesource.com/tracker");
        } catch {
          return { blocked: true, suggestions: [] };
        }
        const ok = await settled();
        if (!ok) return { blocked: true, suggestions: [] };
      }
      const payload = JSON.stringify(name);
      let text;
      try {
      text = await run(`(async () => {
        const headers = { "content-type": "application/json", "x-smitesource-client": "1" };
        const local = await fetch("/rpc/matches/lookupPlayerLocal", { method: "POST", headers, body: JSON.stringify({ json: { query: ${payload} } }), signal: AbortSignal.timeout(8000) });
        const localText = await local.text();
        if (!local.ok) return JSON.stringify({ status: local.status, text: localText.slice(0, 300) });
        let data = JSON.parse(localText);
        let rows = Array.isArray(data.json) ? data.json : [];
        const query = ${payload};
        const hit = rows.some((row) => [row.displayName, row.matchedDisplayName].concat((row.platforms || []).map((item) => item.portalDisplayName)).filter(Boolean).some((item) => item.toLowerCase() === query.toLowerCase()));
        if (!hit) {
          const wider = await fetch("/rpc/matches/lookupPlayer", { method: "POST", headers, body: JSON.stringify({ json: { query, includeLocal: false } }), signal: AbortSignal.timeout(8000) });
          if (wider.ok) {
            const more = JSON.parse(await wider.text());
            const extra = Array.isArray(more.json) ? more.json : [];
            const seen = new Set(rows.map((row) => row.playerUuid));
            rows = rows.concat(extra.filter((row) => !seen.has(row.playerUuid)));
          }
        }
        return JSON.stringify({ status: 200, rows: rows.slice(0, 8) });
      })()`);
      } catch {
        return { suggestions: [] };
      }
      const parsed = JSON.parse(text);
      if (parsed.status === 403 || /just a moment|cf-mitigated/i.test(parsed.text || "")) {
        return { blocked: true, suggestions: [] };
      }
      const suggestions = (parsed.rows || []).map((row) => {
        const also = (row.platforms || []).map((item) => item.portalDisplayName).find((item) => item && item !== row.displayName) || null;
        return {
          id: row.playerUuid,
          name: row.displayName,
          matched: row.matchedDisplayName || row.displayName,
          also,
          platform: row.platforms?.[0]?.portalName || null,
          rank: row.rankTier || null,
          sr: Number.isFinite(row.sr) ? row.sr : null,
        };
      }).filter((row) => row.id && row.name);
      return { suggestions };
}
