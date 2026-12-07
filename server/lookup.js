import { evaluate, navigate } from "./chrome.js";
import { isChallenge, parseMatch, parseProfile, parseRecentRow } from "./parse.js";

const ORIGIN = "https://smitesource.com";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAYER_URL = /^https:\/\/smitesource\.com\/player\/([0-9a-f-]{36})\/?$/i;
const TTL_OK = 70_000;
const TTL_MISS = 30_000;
const TTL_BLOCK = 45_000;

const cache = new Map();
const knownIds = new Map();
const gameCache = new Map();
const GAME_TTL = 10 * 60_000;
let chain = Promise.resolve();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function exclusive(task) {
  const run = chain.then(task, task);
  chain = run.then(
    () => {},
    () => {},
  );
  return run;
}

export function cleanQuery(raw) {
  const name = String(raw || "").replace(/\s+/g, " ").trim();
  if (!name || name.length > 48) return null;
  if (/[\u0000-\u001f]/.test(name)) return null;
  return name;
}

function playerUrl(id) {
  if (!UUID.test(id)) return null;
  return `${ORIGIN}/player/${id}`;
}

function matchUrl(id) {
  if (!UUID.test(id)) return null;
  return `${ORIGIN}/match/${id}`;
}

async function readPage() {
  return evaluate(`(() => {
    const title = document.title || "";
    const text = (document.body && document.body.innerText) || "";
    const anchors = [...document.querySelectorAll('a[href*="/player/"]')].map((anchor) => {
      const href = anchor.getAttribute("href") || "";
      const id = (href.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0] || null;
      const name = (anchor.innerText || "").split("\\n")[0].trim();
      return { id, name };
    });
    const view = [...document.querySelectorAll("a")].find((anchor) => {
      const href = anchor.getAttribute("href") || "";
      return /view match/i.test(anchor.innerText || "") && /\\/match\\//.test(href);
    });
    const viewId = view
      ? ((view.getAttribute("href") || "").match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0] || null
      : null;
    return {
      title,
      href: location.href,
      h1: (document.querySelector("h1") && document.querySelector("h1").innerText) || "",
      text: text.slice(0, 80000),
      anchors,
      viewId,
    };
  })()`);
}

async function waitFor(predicate, timeoutMs) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    last = await readPage();
    if (isChallenge(last.title, last.text)) return { blocked: true, page: last };
    if (predicate(last)) return { blocked: false, page: last };
    await sleep(350);
  }
  return { blocked: false, page: last, timedOut: true };
}

async function search(name) {
  await navigate(`${ORIGIN}/tracker`);
  const ready = await waitFor(
    (page) => /player search/i.test(page.text) || Boolean(page.h1),
    15000,
  );
  if (ready.blocked) return { blocked: true };
  if (!ready.page || ready.timedOut) {
    return { emptyReason: "The public tracker did not finish loading. No roster is shown." };
  }

  const typed = await evaluate(`(() => {
    const input = document.querySelector('input[placeholder="Player search…"]')
      || document.querySelector('input[role="combobox"]');
    if (!input) return false;
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, ${JSON.stringify(name)});
    input.dispatchEvent(new InputEvent("input", { bubbles: true, data: ${JSON.stringify(name)}, inputType: "insertText" }));
    return true;
  })()`);
  if (!typed) {
    return { emptyReason: "The public search box was not on the page. No roster is shown." };
  }

  const start = Date.now();
  let pick = null;
  while (Date.now() - start < 7000) {
    pick = await evaluate(`(() => {
      const query = ${JSON.stringify(name)}.trim().toLowerCase();
      const box = document.querySelector('[role="listbox"]');
      if (!box) return null;
      const links = [...box.querySelectorAll('a[href*="/player/"]')];
      const rows = links.map((anchor) => {
        const href = anchor.getAttribute("href") || "";
        const id = (href.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0] || null;
        const lines = (anchor.innerText || "").split("\\n").map((line) => line.trim()).filter(Boolean);
        const first = (lines[0] || "").toLowerCase();
        let score = 0;
        if (first === query) score = 100;
        else if (lines.some((line) => line.toLowerCase() === query)) score = 90;
        return { id, score, label: lines[0] || "", detail: lines.slice(0, 3).join(" · ") };
      }).filter((row) => row.id);
      rows.sort((a, b) => b.score - a.score);
      const exact = rows.find((row) => row.score >= 90);
      if (exact) return { state: "ok", approximate: false, ...exact };
      if (rows.length === 1 && query.length >= 4 && (links[0].innerText || "").toLowerCase().includes(query)) {
        return { state: "ok", approximate: true, ...rows[0] };
      }
      if (rows.length) return { state: "nomatch" };
      return { state: "empty" };
    })()`);
    if (pick && (pick.state === "ok" || pick.state === "nomatch")) break;
    await sleep(300);
  }

  if (!pick || pick.state === "empty" || pick.state === "nomatch") {
    return { emptyReason: `No public profile matched “${name}”.` };
  }
  const url = playerUrl(pick.id);
  if (!url) return { emptyReason: "The search result was not a public player page." };
  return {
    id: pick.id,
    url,
    matchedLabel: pick.label,
    approximate: Boolean(pick.approximate),
    detail: pick.detail,
  };
}

function formCount(text) {
  return (String(text || "").match(/Win as |Loss as /g) || []).length;
}

async function openProfile(url, id) {
  await navigate(url);
  const start = Date.now();
  let page = null;
  let liveSince = 0;
  let bodySince = 0;
  while (Date.now() - start < 16000) {
    page = await readPage();
    if (isChallenge(page?.title, page?.text)) return { blocked: true };
    const onPage = page?.href?.includes(`/player/${id}`) && page.h1;
    if (!onPage) {
      await sleep(350);
      continue;
    }
    const count = formCount(page.text);
    const hasLive = page.text.includes("LIVE MATCH");
    if (hasLive && !liveSince) liveSince = Date.now();
    if (page.text.includes("Playtime") && /SR/.test(page.text) && !bodySince) bodySince = Date.now();
    if (count > 0 || (hasLive && Date.now() - liveSince > 2000) || (bodySince && Date.now() - bodySince > 3500)) {
      break;
    }
    await sleep(350);
  }
  if (!page?.href?.includes(`/player/${id}`)) {
    return { emptyReason: "The public profile did not finish loading. No roster is shown." };
  }
  let lastCount = formCount(page.text);
  const settleStart = Date.now();
  while (Date.now() - settleStart < 2500) {
    await sleep(400);
    const settled = await readPage();
    if (isChallenge(settled?.title, settled?.text)) return { blocked: true };
    if (!settled?.href?.includes(`/player/${id}`)) break;
    const count = formCount(settled.text);
    page = settled;
    if (count > 0 && count === lastCount) break;
    lastCount = count;
  }
  if (!/SR/.test(page.text || "") && !page.text.includes("LIVE MATCH")) {
    return { emptyReason: "The public profile did not finish loading. No roster is shown." };
  }
  const profile = parseProfile(page.text, { h1: page.h1 });
  profile.id = id;
  profile.url = url;
  const liveId = profile.hasLivePanel ? page.viewId : null;
  return { profile, liveId: liveId && UUID.test(liveId) ? liveId : null };
}

async function openMatch(id, youId) {
  const url = matchUrl(id);
  if (!url) return { match: null, matchReason: "The live match link was not a public match page." };
  await navigate(url);
  const ready = await waitFor(
    (page) => page.href.includes("/match/") && page.text.includes("ORDER\nTEAM") && page.text.includes("CHAOS\nTEAM"),
    15000,
  );
  if (ready.blocked) {
    return { match: null, matchReason: "Cloudflare stopped the match page. The roster is not shown." };
  }
  if (!ready.page || ready.timedOut) {
    return { match: null, matchReason: "The public match page did not finish loading. The roster is not shown." };
  }
  const parsed = parseMatch(ready.page.text, ready.page.anchors, youId);
  if (!parsed.ok) return { match: null, matchReason: parsed.reason };
  return { match: { ...parsed, url, id } };
}

const RECENT_SCRIPT = `(() => {
  const buttons = [...document.querySelectorAll('button[aria-label$="match details"]')].filter((button) => button.getClientRects().length);
  const seen = new Set();
  const rows = [];
  for (const button of buttons) {
    const row = button.closest("div.group") || button.parentElement;
    const text = row ? row.innerText : "";
    if (!text || seen.has(text)) continue;
    seen.add(text);
    rows.push({ text });
    if (rows.length >= 10) break;
  }
  return rows;
})()`;

async function loadRecentRows() {
  const start = Date.now();
  let rows = [];
  while (Date.now() - start < 12000) {
    const page = await readPage();
    if (isChallenge(page?.title, page?.text)) return { blocked: true };
    rows = (await evaluate(RECENT_SCRIPT)) || [];
    if (rows.length) {
      await sleep(450);
      const again = (await evaluate(RECENT_SCRIPT)) || [];
      if (again.length >= rows.length) rows = again;
      break;
    }
    await sleep(400);
  }
  return {
    rows: rows
      .map((row, index) => {
        const parsed = parseRecentRow(row.text, index);
        return parsed ? { ...parsed, text: row.text } : null;
      })
      .filter(Boolean),
  };
}

async function readRecent(url) {
  await navigate(`${url}?tab=matches`);
  return loadRecentRows();
}

function publicGame(row) {
  if (!row) return null;
  const { text, ...rest } = row;
  return rest;
}

async function lookupUncached(query, { liveOnly = false } = {}) {
  const direct = query.match(PLAYER_URL);
  const remembered = knownIds.get(query.toLowerCase());
  let found;
  if (direct) {
    found = { id: direct[1], url: playerUrl(direct[1]), matchedLabel: null, approximate: false };
  } else if (remembered && Date.now() - remembered.at < 6 * 60 * 60 * 1000) {
    found = { id: remembered.id, url: remembered.url, matchedLabel: null, approximate: false, remembered: true };
  } else {
    found = await search(query);
    if (found.blocked || found.emptyReason) return found;
  }

  let opened = await openProfile(found.url, found.id);
  if (opened.emptyReason && found.remembered) {
    found = await search(query);
    if (found.blocked || found.emptyReason) return found;
    opened = await openProfile(found.url, found.id);
  }
  if (opened.blocked || opened.emptyReason) return opened;
  const profile = opened.profile;
  if (found.matchedLabel) profile.matchedLabel = found.matchedLabel;
  profile.approximate = Boolean(found.approximate);

  let match = null;
  let matchReason = null;
  if (profile.hasLivePanel && opened.liveId) {
    const loaded = await openMatch(opened.liveId, profile.id);
    match = loaded.match;
    matchReason = loaded.matchReason || null;
    if (match && profile.live) {
      match.mode = match.mode || profile.live.mode;
      match.elapsed = match.elapsed || profile.live.elapsed;
    }
  }

  if (match?.you) {
    match.you = match.you.map((player) =>
      player.id === profile.id ? { ...player, rank: profile.rank || player.rank, form: profile.form } : player,
    );
  }

  const names = [profile.name, profile.legacy, query, found.matchedLabel].filter(Boolean);
  knownIds.set(query.toLowerCase(), { id: profile.id, url: profile.url, names, at: Date.now() });

  let recent = null;
  let recentReason = null;
  if (!liveOnly) {
    recent = [];
    const listed = await readRecent(profile.url);
    if (listed.blocked) recentReason = "The match list was blocked.";
    else recent = (listed.rows || []).map(publicGame);
  }

  return {
    query,
    profile,
    live: profile.hasLivePanel
      ? {
          ...(profile.live || {}),
          matchId: opened.liveId,
          matchUrl: opened.liveId ? matchUrl(opened.liveId) : null,
        }
      : null,
    match,
    matchReason,
    recent,
    recentReason,
    blocked: false,
    emptyReason: null,
  };
}

export async function openRecentGame(raw, index, hint = {}) {
  const query = cleanQuery(raw);
  if (!query) return { ok: false, status: 400, emptyReason: "Enter an in-game name." };
  const slot = Number(index);
  if (!Number.isInteger(slot) || slot < 0 || slot > 9) {
    return { ok: false, status: 400, emptyReason: "That game is not on the list." };
  }
  const known = knownIds.get(query.toLowerCase());
  if (!known) return { ok: false, status: 400, emptyReason: "Look up the player first." };
  const cacheKey = [known.id, hint.god || "", hint.kda || "", hint.ago || "", slot].join("|");
  const hit = gameCache.get(cacheKey);
  if (hit && hit.expires > Date.now()) return { ...hit.value, cached: true, ok: true };

  const value = await exclusive(async () => {
    await navigate(`${known.url}?tab=matches`);
    const loaded = await loadRecentRows();
    if (loaded.blocked) {
      return { blocked: true, emptyReason: "Cloudflare stopped this match. No roster is shown." };
    }
    const rows = loaded.rows || [];
    const game = rows.find((row) => row.god === hint.god && row.kda === hint.kda && (!hint.ago || row.ago === hint.ago))
      || rows[slot];
    if (!game?.text) return { emptyReason: "That game is not on the public list." };
    const clicked = await evaluate(
      "(() => { const wanted = " +
        JSON.stringify(game.text) +
        "; const buttons = [...document.querySelectorAll('button[aria-label$=\"match details\"]')].filter((button) => button.getClientRects().length); const button = buttons.find((item) => { const row = item.closest('div.group') || item.parentElement; return row && row.innerText === wanted; }); if (!button) return false; button.click(); return true; })()",
    );
    if (!clicked) return { emptyReason: "The public match list did not open that game." };
    const start = Date.now();
    let dialog = null;
    while (Date.now() - start < 8000) {
      dialog = await evaluate(`(() => {
        const node = document.querySelector("[role='dialog']");
        if (!node || !node.innerText.includes("Match roster")) return null;
        const link = [...node.querySelectorAll("a")].find((anchor) => /full match/i.test(anchor.innerText || ""));
        const id = link ? ((link.getAttribute("href") || "").match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0] : null;
        return { text: node.innerText.slice(0, 30000), id };
      })()`);
      if (dialog) break;
      await sleep(300);
    }
    if (!dialog) return { emptyReason: "The match details did not open. No roster is shown." };
    const roster = parseMatch(dialog.text, [], known.id, known.names);
    if (!roster.ok) return { emptyReason: roster.reason, game: publicGame(game) };
    return {
      game: publicGame(game),
      roster: {
        ...roster,
        status: roster.status || "Final",
        id: dialog.id || null,
        url: dialog.id ? matchUrl(dialog.id) : null,
      },
    };
  });

  if (!value.emptyReason && !value.blocked && value.roster) {
    gameCache.set(cacheKey, { expires: Date.now() + GAME_TTL, value });
  }
  return { ...value, ok: !value.emptyReason && !value.blocked, cached: false };
}

export async function lookupPlayer(raw, options = {}) {
  const liveOnly = Boolean(options.liveOnly);
  const query = cleanQuery(raw);
  if (!query) {
    return { ok: false, status: 400, emptyReason: "Enter an in-game name." };
  }
  const key = query.toLowerCase();
  const hit = cache.get(key);
  const freshFor = liveOnly ? 8_000 : TTL_OK;
  if (hit && Date.now() - hit.at < freshFor) {
    return { ...hit.value, cached: true, ageMs: Date.now() - hit.at, ok: true };
  }

  const value = await exclusive(() => lookupUncached(query, { liveOnly }));
  const previous = cache.get(key)?.value;
  if (liveOnly && value?.profile && !value.recent && previous?.recent?.length) {
    value.recent = previous.recent;
    value.recentReason = previous.recentReason || null;
  }
  const ttl = value.blocked ? TTL_BLOCK : value.emptyReason && !value.profile ? TTL_MISS : liveOnly ? 8_000 : TTL_OK;
  const stored = {
    ...value,
    checkedAt: new Date().toISOString(),
    emptyReason: value.blocked
      ? value.emptyReason || "Cloudflare stopped this lookup. No roster is shown."
      : value.emptyReason || null,
  };
  cache.set(key, { at: Date.now(), expires: Date.now() + ttl, value: stored });
  return { ...stored, cached: false, ageMs: 0, ok: true };
}
