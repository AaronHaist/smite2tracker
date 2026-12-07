import { fetchPage, pickSuggestion, resolveListedMatch, suggestPlayers } from "./pages.js";
import { attachCards, isChallenge, parseMatch, parseProfile, parseRecentRow } from "./parse.js";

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

async function search(name) {
  const found = await suggestPlayers(name);
  if (found.blocked) return { blocked: true };
  const pick = pickSuggestion(found.suggestions || [], name);
  if (!pick) return { emptyReason: `No public profile matched “${name}”.` };
  const url = playerUrl(pick.id);
  if (!url) return { emptyReason: "The search result was not a public player page." };
  return { id: pick.id, url, matchedLabel: pick.name, approximate: Boolean(pick.approximate), detail: pick.also || pick.matched };
}

async function openProfile(url, id) {
  const page = await fetchPage(url);
  if (page.blocked || isChallenge(page.title, page.text)) return { blocked: true };
  if (page.failed || (!/SR/.test(page.text || "") && !page.text.includes("LIVE MATCH"))) {
    return { emptyReason: "The public profile did not load. No roster is shown." };
  }
  const profile = parseProfile(page.text, { h1: page.h1 || page.title });
  profile.id = id;
  profile.url = url;
  const liveId = profile.hasLivePanel ? page.viewId : null;
  return { profile, page, liveId: liveId && UUID.test(liveId) ? liveId : null };
}

async function openMatch(id, youId) {
  const url = matchUrl(id);
  if (!url) return { match: null, matchReason: "The live match link was not a public match page." };
  const page = await fetchPage(url);
  if (page.blocked || isChallenge(page.title, page.text)) {
    return { match: null, matchReason: "Cloudflare stopped the match page. The roster is not shown." };
  }
  if (page.failed) return { match: null, matchReason: "The public match page did not load. The roster is not shown." };
  const parsed = parseMatch(page.text, page.anchors, youId);
  if (!parsed.ok) return { match: null, matchReason: parsed.reason };
  const cards = page.cards || [];
  const match = {
    ...parsed,
    url,
    id,
    you: attachCards(parsed.you, cards),
    them: attachCards(parsed.them, cards),
    orderPlayers: attachCards(parsed.orderPlayers, cards),
    chaosPlayers: attachCards(parsed.chaosPlayers, cards),
  };
  return { match };
}

function godSlug(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function portraitFrom(images, god) {
  const slug = godSlug(god);
  if (!slug) return null;
  const hit = (images || []).find((img) => {
    const alt = godSlug(img.alt);
    const src = String(img.src || "").toLowerCase();
    return alt === slug || src.includes(`/${slug}.`) || src.includes(`/${slug}/`) || src.includes(slug);
  });
  return hit?.src || null;
}

function rowsFromPage(page) {
  const chunks = String(page.text || "").split(/(?=RANKED )/);
  const rows = [];
  chunks.forEach((chunk) => {
    const parsed = parseRecentRow(chunk, rows.length);
    if (!parsed) return;
    const at = String(page.html || "").toLowerCase().indexOf(parsed.god.toLowerCase());
    const slice = at >= 0 ? page.html.slice(Math.max(0, at - 400), at + 800) : "";
    const matchId = (slice.match(/\/match\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i) || [])[1] || null;
    rows.push({ ...parsed, text: chunk, matchId, portrait: portraitFrom(page.images, parsed.god) });
    if (rows.length >= 10) return;
  });
  const listed = rows.slice(0, 10);
  const ids = [];
  const re = /\/match\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;
  let found;
  const html = String(page.html || "");
  while ((found = re.exec(html))) {
    if (!ids.includes(found[1])) ids.push(found[1]);
  }
  if (ids.length === listed.length && listed.every((row) => !row.matchId)) {
    listed.forEach((row, index) => {
      row.matchId = ids[index];
    });
  }
  if (!listed.length && page.games?.length) {
    page.games.forEach((game) => {
      const parsed = parseRecentRow(game.text || "", listed.length);
      if (!parsed && !game.matchId) return;
      listed.push({
        ...(parsed || { index: listed.length, god: game.name || null, kda: null, result: null, role: null, delta: null }),
        matchId: game.matchId || parsed?.matchId || null,
        date: game.date || parsed?.date || null,
        portrait: (game.imgs || []).find((img) => img.src)?.src || null,
      });
    });
  }
  return listed.slice(0, 10);
}

async function readRecent(url) {
  const page = await fetchPage(`${url}?tab=matches`);
  if (page.blocked || isChallenge(page.title, page.text)) return { blocked: true };
  if (page.failed) return { rows: [] };
  return { rows: rowsFromPage(page) };
}

function matchIdsIn(html) {
  const ids = [];
  const re = /\/match\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;
  let found;
  while ((found = re.exec(String(html || "")))) {
    if (!ids.includes(found[1])) ids.push(found[1]);
  }
  return ids;
}

function publicGame(row) {
  if (!row) return null;
  const { text, ...rest } = row;
  return rest;
}

async function lookupUncached(query, { liveOnly = false, playerId = null } = {}) {
  const direct = query.match(PLAYER_URL);
  const remembered = knownIds.get(query.toLowerCase());
  let found;
  if (playerId && UUID.test(playerId)) {
    found = { id: playerId, url: playerUrl(playerId), matchedLabel: query, approximate: false };
  } else if (direct) {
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
    recent = rowsFromPage(opened.page).map(publicGame);
    if (!recent.length) {
      const listed = await readRecent(profile.url);
      if (listed.blocked) recentReason = "The match list was blocked.";
      else recent = (listed.rows || []).map(publicGame);
    }
    if (!recent.length && profile.form?.length) {
      const ids = matchIdsIn(opened.page?.html);
      recent = profile.form.map((game, index) => ({
        index,
        god: game.god,
        kda: game.kda,
        ratio: game.ratio || null,
        result: game.result === "W" ? "WIN" : "LOSS",
        role: game.role || null,
        delta: game.delta || null,
        date: game.date || null,
        ago: null,
        mode: null,
        matchId: ids[index] || null,
        portrait: null,
      }));
    }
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
    if (hint.matchId && UUID.test(hint.matchId)) {
      const opened = await openMatch(hint.matchId, known.id);
      if (opened.match) {
        return { game: { ...hint, matchId: hint.matchId }, roster: { ...opened.match, status: opened.match.status || "Final" } };
      }
    }
    const loaded = await readRecent(known.url);
    if (loaded.blocked) {
      return { blocked: true, emptyReason: "Cloudflare stopped this match. No roster is shown." };
    }
    const rows = loaded.rows || [];
    const game = rows.find((row) => row.god === hint.god && row.kda === hint.kda && (!hint.ago || row.ago === hint.ago))
      || rows[slot];
    if (!game) return { emptyReason: "That game is not on the public list." };
    if (!game.matchId) {
      const resolved = await resolveListedMatch(known.url, game.index);
      game.matchId = resolved?.id || null;
    }
    if (!game.matchId) return { emptyReason: "The public page did not include that match. No roster is shown.", game: publicGame(game) };
    const opened = await openMatch(game.matchId, known.id);
    if (!opened.match) return { emptyReason: opened.matchReason || "The match page did not list a roster.", game: publicGame(game) };
    return {
      game: publicGame(game),
      roster: { ...opened.match, status: opened.match.status || "Final" },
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

  const value = await exclusive(() => lookupUncached(query, { liveOnly, playerId: options.playerId || null }));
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
