/**
 * Turn public Smitesource page text into a roster.
 * Numbers and names come only from that text. Missing fields stay null.
 */

const TIERS = [
  "Clay",
  "Amber",
  "Bronze",
  "Silver",
  "Gold",
  "Platinum",
  "Diamond",
  "Obsidian",
  "Master",
  "Demigod",
  "Deity",
];

const ROLE_ORDER = ["Solo", "Jungle", "Mid", "Support", "Carry"];

/** Published tracker bands. 6,459 SR is Demigod on the public profile, below the moving Deity floor. */
export function tierForSr(sr) {
  if (!Number.isFinite(sr)) return null;
  if (sr >= 6677) return "Deity";
  if (sr >= 5000) return "Demigod";
  if (sr >= 4400) return "Master";
  if (sr >= 3800) return "Obsidian";
  if (sr >= 3200) return "Diamond";
  if (sr >= 2600) return "Platinum";
  if (sr >= 2000) return "Gold";
  if (sr >= 1400) return "Silver";
  if (sr >= 900) return "Bronze";
  if (sr >= 200) return "Amber";
  if (sr >= 0) return "Clay";
  return null;
}

export function normName(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function num(value) {
  if (value == null) return null;
  const n = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function titleRole(role) {
  if (!role) return null;
  const found = ROLE_ORDER.find((item) => item.toLowerCase() === role.toLowerCase());
  return found || null;
}

function sliceBetween(text, startMark, endMark) {
  const start = text.indexOf(startMark);
  if (start < 0) return "";
  const from = start + startMark.length;
  const end = endMark ? text.indexOf(endMark, from) : -1;
  return text.slice(from, end < 0 ? undefined : end);
}

const LIVE_PLAYER_RE =
  /#(\d+)\s+(\d{1,2})\s+([^\n]+)\s+([^\n]+)\s+(\d{3,5})\s+(\d+\s*\/\s*\d+\s*\/\s*\d+)\s+([\d.]+)\s+KDA/g;
const DETAIL_PLAYER_RE =
  /#(\d+)\s+(\d{1,2})\s+([^\n]+)\s+(?:(?:MVP|SVP)\s+)?([^\n]+)\s+\d{1,4}\s+[›>]\s+(\d{3,5})\s+[+\-]\d+\s+(\d+\s*\/\s*\d+\s*\/\s*\d+)\s+([\d.]+)\s+KDA/g;

function playerFrom(match) {
  const sr = num(match[5]);
  return {
    name: match[3].trim(),
    god: match[4].trim(),
    sr,
    rank: tierForSr(sr),
    kda: match[6].replace(/\s+/g, ""),
    kdaRatio: match[7],
    role: null,
    id: null,
    form: null,
  };
}

function parseTeam(section) {
  const detailed = [...section.matchAll(DETAIL_PLAYER_RE)].map(playerFrom);
  const live = [...section.matchAll(LIVE_PLAYER_RE)].map(playerFrom);
  const players = [];
  players.push(...(detailed.length >= live.length ? detailed : live));
  const scoreMatch = section.match(/(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)/);
  const firstPlayerAt = section.search(/#\d+\s+\d{1,2}\s+/);
  const scoreAt = scoreMatch ? section.indexOf(scoreMatch[0]) : -1;
  const score = scoreMatch && scoreAt >= 0 && (firstPlayerAt < 0 || scoreAt < firstPlayerAt)
    ? `${scoreMatch[1]}/${scoreMatch[2]}/${scoreMatch[3]}`
    : null;
  return {
    score,
    players: dedupe(players),
  };
}

function dedupe(players) {
  const seen = new Set();
  const out = [];
  for (const player of players) {
    const key = normName(player.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(player);
  }
  return out;
}

function applyRoles(players, rankingText) {
  const roles = new Map();
  const roleRe = /([^\n]+)\n+([^\n]+?)\s+·\s*(Carry|Jungle|Mid|Support|Solo)\b/gi;
  for (const match of rankingText.matchAll(roleRe)) {
    const name = normName(match[1]);
    const role = titleRole(match[3]);
    if (name && role && !roles.has(name)) roles.set(name, role);
  }
  return players.map((player) => ({
    ...player,
    role: roles.get(normName(player.name)) || null,
  }));
}

function byRole(players) {
  return [...players].sort((a, b) => {
    const ai = ROLE_ORDER.indexOf(a.role);
    const bi = ROLE_ORDER.indexOf(b.role);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
}

export function attachIds(players, anchors) {
  const ids = new Map();
  for (const anchor of anchors || []) {
    const name = normName(String(anchor.name || "").replace(/\s+\d+\s*\/\s*\d+\s*\/\s*\d+.*$/, ""));
    if (!name || !anchor.id || ids.has(name)) continue;
    ids.set(name, anchor.id);
  }
  return players.map((player) => ({
    ...player,
    id: ids.get(normName(player.name)) || player.id || null,
  }));
}

export function averageSr(players) {
  const values = players.map((player) => player.sr).filter((sr) => Number.isFinite(sr));
  if (values.length < 3) return null;
  return values.reduce((sum, sr) => sum + sr, 0) / values.length;
}

/** Within 100 SR is even. Favored means your side's average SR is higher. */
export function verdictFor(yourAvg, theirAvg) {
  if (!Number.isFinite(yourAvg) || !Number.isFinite(theirAvg)) return null;
  const diff = Math.round(yourAvg) - Math.round(theirAvg);
  let label = "EVEN";
  if (diff >= 100) label = "FAVORED";
  else if (diff <= -100) label = "UNDERDOG";
  return {
    label,
    diff,
    yourAvg: Math.round(yourAvg),
    theirAvg: Math.round(theirAvg),
    basis: "average SR",
  };
}

function teamSections(text) {
  if (text.includes("ORDER\nTEAM") && text.includes("CHAOS\nTEAM")) {
    return {
      order: sliceBetween(text, "ORDER\nTEAM", "CHAOS\nTEAM"),
      chaos: sliceBetween(text, "CHAOS\nTEAM", "Match analysis"),
      ranking: sliceBetween(text, "LOBBY RANKING", "SMITE"),
    };
  }
  const rosterAt = text.indexOf("Match roster");
  const body = rosterAt >= 0 ? text.slice(rosterAt) : text;
  const orderAt = body.search(/\nORDER\n/);
  const chaosAt = body.search(/\nCHAOS\n/);
  if (orderAt >= 0 && chaosAt > orderAt) {
    return { order: body.slice(orderAt, chaosAt), chaos: body.slice(chaosAt), ranking: "" };
  }
  return null;
}

export function parseMatch(text, anchors = [], youId = null, youNames = []) {
  const sections = teamSections(text);
  if (!sections) {
    return { ok: false, reason: "The match page did not list both teams." };
  }
  const { order: orderSection, chaos: chaosSection, ranking } = sections;

  let order = withLine(applyRoles(parseTeam(orderSection).players, ranking), orderSection);
  let chaos = withLine(applyRoles(parseTeam(chaosSection).players, ranking), chaosSection);
  order = attachIds(order, anchors);
  chaos = attachIds(chaos, anchors);

  if (order.length < 4 || chaos.length < 4) {
    return { ok: false, reason: "The match page did not list a full roster." };
  }

  const names = youNames.map(normName).filter(Boolean);
  const isYou = (player) =>
    (youId && player.id === youId) || names.includes(normName(player.name));
  const onOrder = order.some(isYou);
  const onChaos = !onOrder && chaos.some(isYou);
  const yourSide = onOrder ? "order" : onChaos ? "chaos" : null;
  const you = byRole(yourSide === "chaos" ? chaos : order);
  const them = byRole(yourSide === "chaos" ? order : chaos);
  const yourLabel = yourSide === "chaos" ? "Chaos" : "Order";
  const theirLabel = yourSide === "chaos" ? "Order" : "Chaos";

  const status = /IN PROGRESS/.test(orderSection) || /\bLIVE\b/.test(text.slice(0, 800))
    ? "Live"
    : /\bFinal\b|\bVictory\b|\bDefeat\b/.test(text)
      ? "Final"
      : null;
  const clock = text.match(/\b(\d+)\s*M\s+(\d+)\s*S\b/i);
  const heading = text.match(/\b(Ranked Conquest|Ranked Duel|Conquest|Arena|Assault|Joust|Slash)\b/);
  const kills = text.match(/(\d{1,3})\s*:\s*(\d{1,3})/);

  return {
    ok: true,
    status,
    mode: heading ? heading[1] : null,
    elapsed: clock ? `${clock[1]}m ${clock[2]}s` : null,
    yourSide,
    yourLabel,
    theirLabel,
    you,
    them,
    yourScore: parseTeam(yourSide === "chaos" ? chaosSection : orderSection).score,
    theirScore: parseTeam(yourSide === "chaos" ? orderSection : chaosSection).score,
    orderPlayers: byRole(order),
    chaosPlayers: byRole(chaos),
    orderScore: parseTeam(orderSection).score,
    chaosScore: parseTeam(chaosSection).score,
    orderResult: teamOutcome(orderSection),
    chaosResult: teamOutcome(chaosSection),
    orderKills: kills ? kills[1] : null,
    chaosKills: kills ? kills[2] : null,
    verdict: verdictFor(averageSr(you), averageSr(them)),
  };
}

function withLine(players, section) {
  return players.map((player) => {
    const escaped = String(player.name || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const found = escaped ? section.search(new RegExp(escaped, "i")) : -1;
    const slice = found >= 0 ? section.slice(found, found + 700) : "";
    return {
      ...player,
      damage: (slice.match(/([\d,]+)\s+dmg/i) || [])[1] || null,
      gold: (slice.match(/([\d,]+)\s+gld/i) || [])[1] || null,
      items: player.items || [],
    };
  });
}

function teamOutcome(section) {
  const head = String(section || "").slice(0, 280);
  if (/\bVictory\b/.test(head) || /\bWIN\b/.test(head)) return "Win";
  if (/\bDefeat\b/.test(head) || /\bLOSS\b/.test(head)) return "Loss";
  return null;
}

const RANKISH = /silver|gold|bronze|platinum|diamond|obsidian|master|demigod|deity|clay|amber|rank/i;

export function usualPicks(images, god) {
  const played = normName(god).replace(/[^a-z0-9]/g, "");
  return (images || [])
    .filter((img) => {
      const alt = String(img.alt || "").trim();
      if (!alt || RANKISH.test(alt)) return false;
      const slug = normName(alt).replace(/[^a-z0-9]/g, "");
      if (!slug || slug === played) return false;
      const width = Number(img.w) || 0;
      return width === 0 || width <= 96;
    })
    .slice(0, 4)
    .map((img) => ({ god: img.alt.trim(), portrait: img.src || null }));
}

export function attachCards(players, cards) {
  return (players || []).map((player) => {
    const card = (cards || []).find((item) => normName(item.name) === normName(player.name));
    if (!card) return { ...player, picks: player.picks || [] };
    const imgs = card.imgs || [];
    const portrait = imgs.find((img) => normName(img.alt) === normName(player.god)) || imgs.find((img) => !RANKISH.test(img.alt || ""));
    const rankImage = imgs.find((img) => RANKISH.test(img.alt || ""));
    const fromAlt = rankImage ? rankLabel(rankImage.alt) : null;
    return {
      ...player,
      portrait: portrait?.src || player.portrait || null,
      rankImage: rankImage?.src || player.rankImage || null,
      rank: fromAlt || player.rank || tierForSr(player.sr),
      picks: usualPicks(imgs, player.god),
      items: imgs
        .filter((img) => img.src && img.src !== portrait?.src && img.src !== rankImage?.src && !usualPicks(imgs, player.god).some((pick) => pick.portrait === img.src))
        .slice(0, 6)
        .map((img) => ({ name: img.alt || "Item", portrait: img.src })),
    };
  });
}

const RANK_LINE = /^(Clay|Amber|Bronze|Silver|Gold|Platinum|Diamond|Obsidian|Master|Demigod|Deity)(?:\s+([1-5]))?$/i;

function rankLabel(line) {
  const match = String(line || "").match(RANK_LINE);
  if (!match) return null;
  const tier = TIERS.find((item) => item.toLowerCase() === match[1].toLowerCase());
  if (!tier) return null;
  return match[2] ? `${tier} ${match[2]}` : tier;
}

export function rankBesideSr(lines) {
  for (let i = 0; i < lines.length; i += 1) {
    const same = String(lines[i] || "").match(/^([\d,]+)\s+SR$/i);
    if (same) return { sr: num(same[1]), rank: i > 0 ? rankLabel(lines[i - 1]) : null };
    if (/^SR$/i.test(lines[i] || "") && i > 0 && /^[\d,]+$/.test(lines[i - 1])) {
      return { sr: num(lines[i - 1]), rank: i > 1 ? rankLabel(lines[i - 2]) : null };
    }
  }
  return { sr: null, rank: null };
}

const LIVE_RE =
  /LIVE MATCH\s+ELAPSED\s+(\d+:\d+)\s+([^\n]+)\s+([^\n]+)\s+\/\s+([^\n]+)\s+(\d+\s*\/\s*\d+\s*\/\s*\d+)\s+KDA\s+([\d,]+)\s+SR/i;

const FORM_RE = /^(Win|Loss) as ([^,]+), (\d+\s*\/\s*\d+\s*\/\s*\d+), ([\d.]+) KDA$/gim;

export function parseProfile(text, meta = {}) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const beside = rankBesideSr(lines);
  const sr = beside.sr != null ? beside.sr : num((text.match(/([\d,]{3,7})\s+SR/) || [])[1]);
  const rank = beside.rank || tierForSr(sr);
  const peakMatch = text.match(/PEAK\s+([\d,]+)/i);
  const platformMatch = text.match(/Current platform:\s*([^\n]+)/i);
  const legacyIndex = lines.findIndex((line) => line.toUpperCase() === "LEGACY");
  const streakMatch = text.match(/Current (?:win|loss) streak:\s*([WL]\d+)/i);
  const recordMatch = text.match(/(\d+)\s*W\s*·\s*(\d+)\s*L/i);
  const liveMatch = text.match(LIVE_RE);

  const form = [];
  for (const match of text.matchAll(FORM_RE)) {
    form.push({
      result: match[1].toLowerCase() === "win" ? "W" : "L",
      god: match[2].trim(),
      kda: match[3].replace(/\s+/g, ""),
      ratio: match[4],
    });
    if (form.length >= 10) break;
  }

  const live = liveMatch
    ? {
        elapsed: liveMatch[1],
        god: liveMatch[2].trim(),
        role: titleRole(liveMatch[3].trim()),
        mode: liveMatch[4].trim(),
        kda: liveMatch[5].replace(/\s+/g, ""),
        sr: num(liveMatch[6]),
      }
    : null;

  return {
    name: meta.h1?.trim() || null,
    legacy: legacyIndex >= 0 ? lines[legacyIndex + 1] : null,
    rank,
    sr,
    peakSr: num(peakMatch?.[1]),
    platform: platformMatch ? platformMatch[1].trim() : null,
    streak: streakMatch ? streakMatch[1].toUpperCase() : null,
    record: recordMatch ? `${recordMatch[1]}W · ${recordMatch[2]}L` : null,
    form,
    live,
    hasLivePanel: /LIVE MATCH/.test(text),
  };
}

const ROW_ROLES = new Set(["JUNGLE", "SOLO", "MID", "SUPPORT", "CARRY"]);

export function parseRecentRow(text, index = 0) {
  const lines = String(text || "")
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const roleIndex = lines.findIndex((line) => ROW_ROLES.has(line));
  if (roleIndex < 1) return null;
  const rest = lines.slice(roleIndex + 1);
  const resultAt = rest.findIndex((line) => line === "WIN" || line === "LOSS");
  if (resultAt < 0) return null;
  const labeled = (label) => {
    const at = rest.indexOf(label);
    return at > 0 ? rest[at - 1] : null;
  };
  const beforeGod = lines[roleIndex - 2];
  const maybeScore = rest[resultAt - 2];
  return {
    index,
    mode: lines[0] || null,
    duration: (lines[1] || "").replace(/^~/, "") || null,
    ago: lines[2] || null,
    level: /^\d{1,2}$/.test(beforeGod || "") ? Number(beforeGod) : null,
    god: lines[roleIndex - 1],
    role: titleRole(lines[roleIndex]),
    kda: /^\d+\//.test(rest[0] || "") ? rest[0] : null,
    ratio: labeled("KDA"),
    damage: labeled("DMG"),
    dpm: labeled("DPM"),
    gpm: labeled("GPM"),
    score: /^\d+$/.test(maybeScore || "") ? Number(maybeScore) : null,
    sr: num(rest[resultAt - 1]),
    result: rest[resultAt],
    delta: rest[resultAt + 1] || null,
    duo: lines.includes("DUO"),
    date: (String(text || "").match(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:,\s+\d{4})?(?:,\s+\d{1,2}:\d{2}\s*[AP]M)?/i) || [])[0] || null,
    mit: beforeLabel(lines, "MIT"),
    wards: beforeLabel(lines, "WRD"),
    structure: beforeLabel(lines, "STRUCT"),
    xpm: beforeLabel(lines, "XPM"),
  };
}

function beforeLabel(lines, label) {
  const at = lines.findIndex((line) => line === label);
  if (at > 0) return lines[at - 1];
  const combined = lines.find((line) => line.endsWith(` ${label}`));
  return combined ? combined.slice(0, -(` ${label}`).length) : null;
}

export function isChallenge(title, text) {
  const sample = `${title || ""}\n${String(text || "").slice(0, 500)}`;
  return /just a moment/i.test(sample) || /performing security verification/i.test(sample) || /cf-browser-verification/i.test(sample);
}
