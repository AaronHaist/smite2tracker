import { isChallenge } from "./parse.js";

const ORIGIN = "https://smitesource.com";

let transport = null;

export function setTransport(next) {
  transport = next;
}

const headers = {
  accept: "text/html,application/xhtml+xml",
  "accept-language": "en-US,en;q=0.9",
  "user-agent": "Smite2Lobby/1.0",
};

export async function fetchPage(url) {
  if (transport?.fetchPage) return transport.fetchPage(url);
  const target = new URL(url);
  if (target.origin !== ORIGIN) {
    return { blocked: false, href: url, title: "", h1: "", text: "", html: "", anchors: [], viewId: null };
  }
  let response;
  try {
    response = await fetch(target, { headers, redirect: "follow" });
  } catch {
    return { blocked: false, href: url, title: "", h1: "", text: "", html: "", anchors: [], viewId: null, failed: true };
  }
  const html = await response.text();
  const page = pageFromHtml(html, response.url || url);
  if (response.status === 403 || isChallenge(page.title, page.text) || /cf-mitigated|just a moment|performing security verification/i.test(html.slice(0, 1500))) {
    return { ...page, blocked: true };
  }
  return page;
}

export function pageFromHtml(html, href) {
  const source = unescapeSource(html);
  const text = htmlToText(source).slice(0, 80000);
  const title = (source.match(/<title>([^<]*)<\/title>/i) || [])[1] || "";
  const h1 = (text.match(/^#?\s*(.+)$/m) || [])[1] || (source.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || "";
  return {
    blocked: false,
    href,
    title: decodeEntities(title).trim(),
    h1: decodeEntities(String(h1).replace(/<[^>]+>/g, "")).trim(),
    text,
    html: source,
    anchors: anchorsFrom(source),
    viewId: nearestMatchId(source),
    images: [],
    cards: [],
    games: [],
  };
}

const SEARCH_HEADERS = {
  accept: "application/json",
  "content-type": "application/json",
  "x-smitesource-client": "1",
  "user-agent": "Smite2Lobby/1.0",
};

function mapSuggestion(row) {
  const also = (row.platforms || [])
    .map((platform) => platform.portalDisplayName)
    .find((name) => name && name !== row.displayName) || null;
  return {
    id: row.playerUuid,
    name: row.displayName,
    matched: row.matchedDisplayName || row.displayName,
    also,
    platform: row.platforms?.[0]?.portalName || null,
    rank: row.rankTier || null,
    sr: Number.isFinite(row.sr) ? row.sr : null,
  };
}

async function searchRpc(method, input) {
  let response;
  try {
  response = await fetch(`${ORIGIN}/rpc/matches/${method}`, {
    method: "POST",
    headers: SEARCH_HEADERS,
    body: JSON.stringify({ json: input }),
    signal: AbortSignal.timeout(8000),
  });
  } catch {
    return { suggestions: [] };
  }
  const text = await response.text();
  if (response.status === 403 || /just a moment|cf-mitigated|performing security verification/i.test(text.slice(0, 400))) {
    return { blocked: true, suggestions: [] };
  }
  if (!response.ok) return { suggestions: [] };
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { suggestions: [] };
  }
  const rows = Array.isArray(data.json) ? data.json : [];
  return { suggestions: rows.map(mapSuggestion).filter((row) => row.id && row.name) };
}

export async function resolveListedMatch(url, index) {
  if (transport?.resolveListedMatch) return transport.resolveListedMatch(url, index);
  return { id: null };
}

export async function suggestPlayers(query) {
  if (transport?.suggestPlayers) return transport.suggestPlayers(query);
  const name = String(query || "").trim();
  if (name.length < 3) return { suggestions: [] };
  const local = await searchRpc("lookupPlayerLocal", { query: name });
  if (local.blocked) return { blocked: true, suggestions: [] };
  let suggestions = local.suggestions;
  const exact = suggestions.some((row) => samePlayer(row, name));
  if (!exact) {
    const wider = await searchRpc("lookupPlayer", { query: name, includeLocal: false });
    if (wider.blocked) return { blocked: true, suggestions };
    const seen = new Set(suggestions.map((row) => row.id));
    suggestions = suggestions.concat(wider.suggestions.filter((row) => !seen.has(row.id)));
  }
  return { suggestions: suggestions.slice(0, 8) };
}

function samePlayer(row, query) {
  const names = [row.name, row.matched, row.also].filter(Boolean);
  return names.some((item) => item === query || item.toLowerCase() === query.toLowerCase());
}

export function pickSuggestion(suggestions, query) {
  const name = String(query || "").trim();
  const names = (row) => [row.name, row.matched, row.also].filter(Boolean);
  const exactCase = suggestions.find((row) => names(row).some((item) => item === name));
  if (exactCase) return { ...exactCase, approximate: false };
  const anyCase = suggestions.find((row) => names(row).some((item) => item.toLowerCase() === name.toLowerCase()));
  if (anyCase) return { ...anyCase, approximate: false };
  if (suggestions.length === 1 && name.length >= 4) return { ...suggestions[0], approximate: true };
  return null;
}

export function findPlayerId(html, name) {
  const query = String(name || "").trim().toLowerCase();
  if (!query) return null;
  const source = unescapeSource(html);
  const re = /\/player\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;
  let match;
  while ((match = re.exec(source))) {
    const around = source.slice(Math.max(0, match.index - 240), match.index + 240).toLowerCase();
    if (around.includes(query)) return match[1];
  }
  return null;
}

function nearestMatchId(html) {
  const at = html.search(/LIVE MATCH|View Match/i);
  if (at < 0) return null;
  const slice = html.slice(Math.max(0, at - 800), at + 1800);
  return (slice.match(/\/match\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i) || [])[1] || null;
}

function anchorsFrom(html) {
  const anchors = [];
  const re = /href=["']([^"']*\/player\/[0-9a-f-]{36}[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = re.exec(html))) {
    const id = (match[1].match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0] || null;
    const name = decodeEntities(match[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (id) anchors.push({ id, name });
  }
  return anchors;
}

function unescapeSource(html) {
  return String(html || "")
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, "\t")
    .replace(/\\u0026/g, "&")
    .replace(/\\u003c/gi, "<")
    .replace(/\\u003e/gi, ">")
    .replace(/\\"/g, '"');
}

function htmlToText(html) {
  const visible = String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "\n")
    .replace(/<style[\s\S]*?<\/style>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h1|h2|h3|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, "\n");
  return decodeEntities(visible)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function decodeEntities(value) {
  return String(value || "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)));
}
