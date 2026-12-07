import { isChallenge } from "./parse.js";

const ORIGIN = "https://smitesource.com";

const headers = {
  accept: "text/html,application/xhtml+xml",
  "accept-language": "en-US,en;q=0.9",
  "user-agent": "Smite2Lobby/1.0",
};

export async function fetchPage(url) {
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
  };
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
