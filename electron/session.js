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

async function run(script) {
  return window().webContents.executeJavaScript(script, true);
}

async function settled() {
  for (let i = 0; i < 40; i += 1) {
    const state = await run(`(() => ({
      title: document.title || "",
      text: (document.body && document.body.innerText || "").slice(0, 400),
    }))()`);
    const sample = `${state.title}\n${state.text}`;
    if (!/just a moment|performing security verification|cf-browser-verification/i.test(sample)) return true;
    await sleep(500);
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
  return {
    title,
    href: location.href,
    h1: (document.querySelector("h1") && document.querySelector("h1").innerText) || "",
    text: text.slice(0, 80000),
    html: html.slice(0, 200000),
    anchors,
    viewId,
  };
})()`;

export function createTransport() {
  return {
    fetchPage(url) {
      return exclusive(() => fetchPage(url));
    },
    suggestPlayers(query) {
      return exclusive(() => suggestPlayers(query));
    },
  };
}

async function fetchPage(url) {
  const page = window();
  await page.loadURL(url);
  const ok = await settled();
  const read = await run(READ);
  if (!ok) return { ...read, blocked: true };
  return { ...read, blocked: false };
}

async function suggestPlayers(query) {
      const name = String(query || "").trim();
      if (name.length < 3) return { suggestions: [] };
      const page = window();
      if (!page.webContents.getURL().includes("smitesource.com")) {
        await page.loadURL("https://smitesource.com/tracker");
        const ok = await settled();
        if (!ok) return { blocked: true, suggestions: [] };
      }
      const payload = JSON.stringify(name);
      const text = await run(`(async () => {
        const headers = { "content-type": "application/json", "x-smitesource-client": "1" };
        const local = await fetch("/rpc/matches/lookupPlayerLocal", { method: "POST", headers, body: JSON.stringify({ json: { query: ${payload} } }) });
        const localText = await local.text();
        if (!local.ok) return JSON.stringify({ status: local.status, text: localText.slice(0, 300) });
        let data = JSON.parse(localText);
        let rows = Array.isArray(data.json) ? data.json : [];
        const query = ${payload};
        const hit = rows.some((row) => [row.displayName, row.matchedDisplayName].concat((row.platforms || []).map((item) => item.portalDisplayName)).filter(Boolean).some((item) => item.toLowerCase() === query.toLowerCase()));
        if (!hit) {
          const wider = await fetch("/rpc/matches/lookupPlayer", { method: "POST", headers, body: JSON.stringify({ json: { query, includeLocal: false } }) });
          if (wider.ok) {
            const more = JSON.parse(await wider.text());
            const extra = Array.isArray(more.json) ? more.json : [];
            const seen = new Set(rows.map((row) => row.playerUuid));
            rows = rows.concat(extra.filter((row) => !seen.has(row.playerUuid)));
          }
        }
        return JSON.stringify({ status: 200, rows: rows.slice(0, 8) });
      })()`);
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
