/**
 * Turns the data that public Smitesource pages already carry (the page's own
 * embedded props and the JSON the page loads for itself) into the shapes the
 * app draws. Pure functions only, so they can be tested without a window.
 */

export const CDN = "https://cdn.smitesource.com";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Smitesource's own SR ladder (Season 0). */
const TIERS = [
  ["Clay", null, 0, 199],
  ["Amber", 3, 200, 399],
  ["Amber", 2, 400, 599],
  ["Amber", 1, 600, 899],
  ["Bronze", 3, 900, 999],
  ["Bronze", 2, 1000, 1199],
  ["Bronze", 1, 1200, 1399],
  ["Silver", 3, 1400, 1599],
  ["Silver", 2, 1600, 1799],
  ["Silver", 1, 1800, 1999],
  ["Gold", 3, 2000, 2199],
  ["Gold", 2, 2200, 2399],
  ["Gold", 1, 2400, 2599],
  ["Platinum", 3, 2600, 2799],
  ["Platinum", 2, 2800, 2999],
  ["Platinum", 1, 3000, 3199],
  ["Diamond", 3, 3200, 3399],
  ["Diamond", 2, 3400, 3599],
  ["Diamond", 1, 3600, 3799],
  ["Obsidian", 3, 3800, 3999],
  ["Obsidian", 2, 4000, 4199],
  ["Obsidian", 1, 4200, 4399],
  ["Master", 3, 4400, 4599],
  ["Master", 2, 4600, 4799],
  ["Master", 1, 4800, 4999],
  ["Demigod", null, 5000, 6682],
  ["Deity", null, 6683, Number.MAX_SAFE_INTEGER],
];

/** Tier names in order, with the SR each one starts at. */
export const TIER_GOALS = TIERS.slice(1).map(([base, division, min]) => ({ name: division ? `${base} ${division}` : base, sr: min }));

export function tierForSr(sr) {
  if (sr === null || sr === undefined || sr === "") return null;
  const value = Number(sr);
  if (!Number.isFinite(value) || value < 0) return null;
  const row = TIERS.find(([, , min, max]) => value >= min && value <= max);
  if (!row) return null;
  const [base, division] = row;
  return { name: division ? `${base} ${division}` : base, base, division };
}

/** "Silver 1" -> { base, division } */
export function tierFromName(name) {
  const match = String(name || "").trim().match(/^([A-Za-z]+)(?:\s+(\d))?$/);
  if (!match) return null;
  return { name: match[0], base: match[1][0].toUpperCase() + match[1].slice(1).toLowerCase(), division: match[2] ? Number(match[2]) : null };
}

export function rankArtUrl(tier, width = 64) {
  if (!tier?.base) return null;
  const file = tier.division ? `${tier.base}_${tier.division}` : tier.base;
  return cdnImage(`SeasonRankArt/t_FE_SeasonRank_${file}.png`, width);
}

export function cdnImage(pathOrUrl, width = 64) {
  if (!pathOrUrl) return null;
  let rest = String(pathOrUrl);
  if (/^https?:\/\//i.test(rest)) {
    if (!rest.startsWith(CDN)) return rest;
    rest = rest.slice(CDN.length).replace(/^\/cdn-cgi\/image\/[^/]+/, "");
  }
  rest = rest.replace(/^\/+/, "");
  return `${CDN}/cdn-cgi/image/width=${width}%2Cformat=auto%2Cquality=80/${rest}`;
}

const ROLE_ALIASES = { mid: "Mid", middle: "Mid", adc: "Carry", carry: "Carry", solo: "Solo", jungle: "Jungle", support: "Support", supp: "Support" };

export function roleName(role) {
  const key = String(role || "").replace(/^E/, "").trim().toLowerCase();
  return ROLE_ALIASES[key] || null;
}

const ROLE_FILES = {
  Solo: "T_GodRole_Solo_Small.png",
  Jungle: "T_GodRole_Jungle.png",
  Mid: "T_GodRole_Mid_Small.png",
  Carry: "T_GodRole_Carry_Small.png",
  Support: "T_GodRole_Support.png",
};

export function roleIcon(role) {
  const name = roleName(role);
  return name ? `${CDN}/Roles/${ROLE_FILES[name]}` : null;
}

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function clean(value) {
  if (typeof value !== "string") return value ?? null;
  if (value === "$undefined") return null;
  if (value.startsWith("$D")) return value.slice(2);
  return value;
}

export function isUuid(value) {
  return UUID.test(String(value || ""));
}

const QUEUES = {
  ranked_conquest: "Ranked Conquest",
  casual_conquest: "Conquest",
  casual_arena: "Arena",
  ranked_arena: "Ranked Arena",
  joust: "Joust",
  ranked_joust: "Ranked Joust",
  assault: "Assault",
};

export function queueLabel(queue) {
  if (!queue) return null;
  return QUEUES[queue] || String(queue).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function idFromHref(href) {
  const match = String(href || "").match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  return match ? match[0] : null;
}

/* ---------- profile ---------- */

export function normalizeTopGod(god) {
  if (!god) return null;
  return {
    name: god.godName || god.name || null,
    icon: god.godIconPath || god.smallIconPath || null,
    games: num(god.gamesPlayed),
    wins: num(god.wins),
    winRate: num(god.winRate),
    kda: num(god.kdaRatio),
  };
}

/**
 * Smitesource lists a god once per aspect (Amaterasu and Amaterasu, Aspect of
 * Valor), so the same god could fill two of the top five. Fold them into one
 * row per god: games and wins summed, K/D/A weighted by games.
 */
export function mergeTopGods(list) {
  const byName = new Map();
  for (const god of list || []) {
    if (!god?.name) continue;
    const games = god.games || 0;
    const wins = god.wins ?? (god.winRate != null ? Math.round(god.winRate * games) : null);
    const row = byName.get(god.name);
    if (!row) {
      byName.set(god.name, { ...god, games, wins, kdaWeight: god.kda != null ? god.kda * games : null, kdaGames: god.kda != null ? games : 0 });
      continue;
    }
    row.games += games;
    row.wins = row.wins == null || wins == null ? row.wins ?? wins : row.wins + wins;
    if (god.kda != null) {
      row.kdaWeight = (row.kdaWeight || 0) + god.kda * games;
      row.kdaGames += games;
    }
    row.icon = row.icon || god.icon;
  }
  return [...byName.values()]
    .map(({ kdaWeight, kdaGames, ...god }) => ({
      ...god,
      winRate: god.games && god.wins != null ? god.wins / god.games : god.winRate ?? null,
      kda: kdaGames ? kdaWeight / kdaGames : god.kda ?? null,
    }))
    .sort((a, b) => b.games - a.games);
}

/**
 * @param {object} input  { header, stats, matches, live } as read from a player page
 */
export function normalizeProfile(input, id) {
  const header = input?.header || {};
  const stats = input?.stats || {};
  const current = stats.currentRank || {};
  const peak = stats.peakRank || {};
  const sr = num(current.sr);
  const tier = tierFromName(current.tier) || tierForSr(sr);
  const totals = stats.totals || {};
  return {
    id: header.playerUuid || stats.playerUuid || id || null,
    name: header.displayName || stats.displayName || null,
    also: header.secondaryName && header.secondaryName !== header.displayName ? header.secondaryName : null,
    avatar: header.steamAvatarUrl || null,
    sr,
    tier,
    peakSr: num(peak.sr),
    peakTier: tierFromName(peak.tier) || tierForSr(peak.sr),
    split: stats.splitLabel || null,
    games: num(totals.totalMatches),
    wins: num(totals.wins),
    losses: num(totals.losses),
    winRate: num(totals.winRate),
    kda: num(totals.kdaRatio),
    topGods: mergeTopGods((stats.topGods || []).map(normalizeTopGod)).slice(0, 5),
    topRoles: (stats.topRoles || [])
      .map((role) => ({ role: roleName(role.role || role.roleName || role.name), games: num(role.gamesPlayed ?? role.games), winRate: num(role.winRate) }))
      .filter((role) => role.role)
      .slice(0, 3),
    preferredRole: preferredRole(stats.roleProfile?.preferences),
    avg: perGame(totals),
    // The page sometimes hands over its header before its rank and season numbers.
    statsMissing: !input?.stats,
  };
}

/** Queue preferences rank roles 1..5; 1 is the first pick. */
function preferredRole(preferences) {
  if (!preferences || typeof preferences !== "object") return null;
  const first = Object.entries(preferences).find(([, rank]) => Number(rank) === 1);
  return first ? roleName(first[0]) : null;
}

function perGame(totals) {
  const games = num(totals?.totalMatches);
  if (!games) return null;
  const k = num(totals.totalKills);
  const d = num(totals.totalDeaths);
  const a = num(totals.totalAssists);
  if (k == null || d == null || a == null) return null;
  return { kills: k / games, deaths: d / games, assists: a / games };
}

/** One row of the page's own match list (getPlayerMatches). */
export function normalizeListedMatch(row) {
  if (!row) return null;
  const k = num(row.kills) ?? 0;
  const d = num(row.deaths) ?? 0;
  const a = num(row.assists) ?? 0;
  const start = num(row.startingSr ?? row.srContext?.start);
  const end = num(row.finishingSr ?? row.srContext?.end);
  const delta = num(row.srContext?.delta) ?? (start != null && end != null ? end - start : null);
  const items = (row.loadout || [])
    .filter((slot) => slot.itemIconPath)
    .sort((x, y) => slotOrder(x.slotCategory) - slotOrder(y.slotCategory) || (x.slotIndex || 0) - (y.slotIndex || 0))
    .map((slot) => ({ icon: slot.itemIconPath, kind: slot.slotCategory || null }));
  return {
    id: isUuid(row.hirezMatchId) ? row.hirezMatchId : null,
    start: clean(row.startTimestamp) || clean(row.playerJoinedAt) || null,
    queue: row.queueType || null,
    mode: queueLabel(row.queueType),
    patch: row.patchLabel || null,
    duration: num(row.durationSeconds),
    // In-game length; Smitesource marks it estimated when it only subtracted its usual pre-game time.
    gameSeconds: num(row.gameSeconds),
    gameSecondsEstimated: row.gameSecondsEstimated !== false,
    // A remake or an abandoned game can list no result: kept as null, never as a loss.
    won: typeof row.won === "boolean" ? row.won : null,
    god: row.godName || null,
    godIcon: row.godIconPath || null,
    aspect: row.aspectName || null,
    role: roleName(row.playedRole || row.assignedRole),
    kills: k,
    deaths: d,
    assists: a,
    kda: d ? (k + a) / d : k + a,
    damage: num(row.totalDamage),
    mitigated: num(row.totalDamageMitigated),
    gold: num(row.totalGoldEarned),
    wards: num(row.totalWardsPlaced),
    level: num(row.playerLevel),
    srStart: start,
    srEnd: end,
    delta,
    party: row.partyLabel || null,
    items,
  };
}

function slotOrder(kind) {
  return { Starter: 0, Items: 1, Item: 1, Relic: 2, Consumable: 3 }[kind] ?? 4;
}

/** Find a public match id inside whatever shape the live panel uses. */
export function liveMatchId(live) {
  if (!live) return null;
  const preferred = ["hirezMatchId", "matchUuid", "liveMatchId", "matchId", "id"];
  const seen = new Set();
  const walk = (node, depth) => {
    if (!node || typeof node !== "object" || depth > 4 || seen.has(node)) return null;
    seen.add(node);
    for (const key of preferred) {
      if (isUuid(node[key])) return node[key];
    }
    for (const value of Object.values(node)) {
      if (typeof value === "string" && /\/match\//.test(value)) {
        const id = idFromHref(value);
        if (id) return id;
      }
    }
    for (const value of Object.values(node)) {
      const found = walk(value, depth + 1);
      if (found) return found;
    }
    return null;
  };
  return walk(live, 0);
}

export function normalizeLive(state, headerLive) {
  const live = state?.liveMatch || headerLive || null;
  const touchState = state?.liveTouch?.state || null;
  const id = liveMatchId(live) || (isUuid(state?.liveTouch?.liveMatchId) ? state.liveTouch.liveMatchId : null);
  if (!live && !id) return null;
  const god = live?.godName || live?.god?.name || live?.god?.godName || null;
  return {
    id,
    god,
    godIcon: live?.godIconPath || live?.god?.smallIconPath || live?.god?.godIconPath || null,
    mode: queueLabel(live?.queueType) || null,
    startedAt: clean(live?.startTimestamp || live?.startedAt || live?.gameClockStart) || null,
    state: touchState,
  };
}

/* ---------- match board ---------- */

function itemsFromHover(items) {
  return (items || [])
    .filter((item) => item && item.imagePath)
    .map((item) => ({ icon: item.imagePath, name: item.name || null, kind: item.itemType || null }));
}

function mergePlayer(summary, full, teamId, index) {
  const s = summary || {};
  const f = full || {};
  const hover = s.hover || {};
  const k = num(f.kills ?? hover.kills) ?? 0;
  const d = num(f.deaths ?? hover.deaths) ?? 0;
  const a = num(f.assists ?? hover.assists) ?? 0;
  const srStart = num(f.startingSr ?? hover.sr?.start);
  const srEnd = num(f.finishingSr ?? hover.sr?.end);
  const sr = srEnd ?? srStart;
  const name = s.playerName || hover.displayName || f.smitePlayer?.displayName || f.smitePlayer?.person?.displayName || null;
  const profileId = idFromHref(s.profileHref || hover.profileHref) || f.smitePlayer?.person?.publicUuid || null;
  const god = s.god?.name || f.godMaster?.displayName || f.godMaster?.canonicalName || hover.god?.name || null;
  const godIcon = s.god?.smallIconPath || hover.god?.smallIconPath || (f.godRawName ? godPortraitPath(f.godRawName) : null);
  return {
    uuid: f.hirezPlayerUuid || s.playerUuid || null,
    profileId,
    name: name || (teamId === 1 ? `Order ${index + 1}` : `Chaos ${index + 1}`),
    named: Boolean(name),
    bot: Boolean(f.isBot),
    team: teamId,
    god,
    godIcon,
    aspect: s.god?.aspectName || f.aspectName || null,
    role: roleName(f.playedRole || f.assignedRole || hover.role),
    level: num(f.playerLevel),
    kills: k,
    deaths: d,
    assists: a,
    kda: d ? (k + a) / d : k + a,
    damage: num(f.totalDamage),
    mitigated: num(f.totalDamageMitigated),
    taken: num(f.totalDamageTaken),
    healing: num(f.totalAllyHealing),
    structure: num(f.totalStructureDamage),
    gold: num(f.totalGoldEarned),
    wards: num(f.totalWardsPlaced),
    towers: num(f.towerKills),
    phoenixes: num(f.phoenixKills),
    titans: num(f.titanKills),
    srStart,
    srEnd,
    sr,
    delta: srStart != null && srEnd != null ? srEnd - srStart : null,
    tierStart: tierForSr(srStart),
    tier: tierForSr(sr),
    won: f.won ?? hover.won ?? null,
    award: s.award ? String(s.award).toUpperCase() : null,
    items: itemsFromHover(hover.items),
    party: f.partySessionId || null,
    favorites: null,
  };
}

/** Players on one team who share a party id queued together: tag them A, B, … */
export function tagParties(players) {
  const groups = new Map();
  for (const p of players) {
    if (!p.party) continue;
    groups.set(p.party, (groups.get(p.party) || 0) + 1);
  }
  let next = 0;
  const tags = new Map();
  for (const [party, size] of groups) {
    if (size > 1) tags.set(party, { tag: String.fromCharCode(65 + next++), size });
  }
  return players.map((p) => {
    const t = p.party ? tags.get(p.party) : null;
    return { ...p, partyTag: t?.tag || null, partySize: t?.size || 1 };
  });
}

/**
 * Rough chance that Order wins, from the two teams' average SR (Elo-style curve).
 * Only an estimate: SR says nothing about picks, roles or form.
 */
export function winChance(orderSr, chaosSr, scale = 600) {
  if (!Number.isFinite(orderSr) || !Number.isFinite(chaosSr)) return null;
  return 1 / (1 + 10 ** ((chaosSr - orderSr) / scale));
}

/**
 * Team average SR going into the match: each player's SR when the match started,
 * then their profile SR, then whatever the board shows. Same number on every screen.
 */
export function teamAverage(players, favorites = {}) {
  const values = players.map((p) => p.srStart ?? favorites?.[p.profileId]?.sr ?? p.sr).filter((v) => Number.isFinite(v));
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
}

/** A player's record on one god, from their top gods list. */
export function recordOnGod(fav, god) {
  if (!fav || !god) return null;
  const key = String(god).toLowerCase().replace(/[^a-z]/g, "");
  const hit = (fav.gods || []).find((g) => String(g.name).toLowerCase().replace(/[^a-z]/g, "") === key);
  return hit ? { games: hit.games, winRate: hit.winRate, kda: hit.kda, found: true } : { found: false };
}

const SESSION_GAP_MS = 3 * 60 * 60 * 1000;

/**
 * Today's session from a match list ordered newest first: games played with
 * less than 3 hours between them, counting back from the newest one.
 */
export function sessionOf(rows, now = Date.now()) {
  const list = (rows || []).filter((r) => Number.isFinite(Date.parse(r?.start || "")));
  if (!list.length) return null;
  const games = [list[0]];
  for (let i = 1; i < list.length; i++) {
    const gap = Date.parse(list[i - 1].start) - Date.parse(list[i].start);
    if (gap > SESSION_GAP_MS) break;
    games.push(list[i]);
  }
  const ordered = games.reverse();
  const wins = ordered.filter((g) => g.won === true).length;
  const deltas = ordered.map((g) => g.delta).filter((d) => Number.isFinite(d));
  const first = ordered[0];
  const startSr = first.srStart ?? (Number.isFinite(first.srEnd) && Number.isFinite(first.delta) ? first.srEnd - first.delta : null);
  let running = startSr;
  const points = ordered.map((g) => {
    // SR after the game, or the running total when the page only lists the change.
    const sr = g.srEnd ?? (Number.isFinite(running) && Number.isFinite(g.delta) ? running + g.delta : null);
    running = sr;
    return { id: g.id, sr, delta: g.delta ?? null, won: g.won, god: g.god, godIcon: g.godIcon, start: g.start, kills: g.kills, deaths: g.deaths, assists: g.assists };
  });
  const lastAt = Date.parse(ordered[ordered.length - 1].start);
  return {
    games: ordered.length,
    wins,
    losses: ordered.filter((g) => g.won === false).length,
    delta: deltas.length ? deltas.reduce((a, b) => a + b, 0) : null,
    startSr,
    endSr: points[points.length - 1].sr,
    startedAt: first.start,
    current: now - lastAt < SESSION_GAP_MS + 60 * 60 * 1000,
    points,
  };
}

/**
 * Games you and each lobby player shared, from finished match pages the app
 * has already opened. Keyed by profile id.
 */
export function metBefore(match, youId, pastMatches) {
  if (!match || !youId) return {};
  const others = everyoneIn(match).filter((p) => p.profileId && p.profileId !== youId);
  const want = new Set(others.map((p) => p.profileId));
  const met = {};
  for (const past of pastMatches || []) {
    if (!past?.complete || past.id === match.id) continue;
    const everyone = [...(past.order || []), ...(past.chaos || [])];
    const you = everyone.find((p) => p.profileId === youId);
    if (!you) continue;
    for (const p of everyone) {
      if (!want.has(p.profileId)) continue;
      const entry = (met[p.profileId] ||= { games: 0, with: 0, withWins: 0, against: 0, againstWins: 0, last: null, lastMatch: null, lastWith: null });
      const youWon = past.winningTeam ? past.winningTeam === you.team : you.won === true;
      entry.games += 1;
      if (p.team === you.team) {
        entry.with += 1;
        if (youWon) entry.withWins += 1;
      } else {
        entry.against += 1;
        if (youWon) entry.againstWins += 1;
      }
      if (!entry.last || Date.parse(past.start || "") > Date.parse(entry.last || "")) {
        entry.last = past.start || entry.last;
        entry.lastMatch = past.id || null;
        entry.lastWith = p.team === you.team;
      }
    }
  }
  return met;
}

/**
 * Your record against each enemy god, from finished boards on disk that include you.
 * Sorted by how often you faced it.
 */
export function vsGods(youId, pastMatches) {
  if (!youId) return [];
  const map = new Map();
  for (const past of pastMatches || []) {
    if (!past?.complete) continue;
    const everyone = [...(past.order || []), ...(past.chaos || [])];
    const you = everyone.find((p) => p.profileId === youId);
    if (!you) continue;
    const youWon = past.winningTeam ? past.winningTeam === you.team : you.won === true;
    for (const enemy of everyone) {
      if (enemy.team === you.team || !enemy.god) continue;
      const row = map.get(enemy.god) || { god: enemy.god, icon: enemy.godIcon || null, games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, last: null };
      row.games += 1;
      if (youWon) row.wins += 1;
      row.kills += you.kills || 0;
      row.deaths += you.deaths || 0;
      row.assists += you.assists || 0;
      if (!row.last || Date.parse(past.start || "") > Date.parse(row.last || "")) row.last = past.start || row.last;
      if (!row.icon && enemy.godIcon) row.icon = enemy.godIcon;
      map.set(enemy.god, row);
    }
  }
  return [...map.values()]
    .map((r) => ({ ...r, winRate: r.games ? r.wins / r.games : null, kda: r.deaths ? (r.kills + r.assists) / r.deaths : r.kills + r.assists }))
    .sort((a, b) => b.games - a.games || a.god.localeCompare(b.god));
}

/** Win rate pulled toward 50% for small samples, for ranking picks fairly. */
export function steadyWinRate(wins, games, weight = 4) {
  if (!Number.isFinite(games) || games <= 0) return null;
  return (wins + weight / 2) / (games + weight);
}

/**
 * Pick-phase view: what each enemy usually plays, what is gone (banned or locked),
 * and your strongest open gods.
 */
export function pickHelper(match, youId, favorites = {}, yourGods = [], vs = []) {
  if (!match) return null;
  const everyone = [...match.order, ...match.chaos];
  const you = everyone.find((p) => p.profileId === youId);
  const yourTeam = you?.team ?? 1;
  const key = (name) => String(name || "").toLowerCase().replace(/[^a-z]/g, "");
  const banned = new Set([...(match.bans?.order || []), ...(match.bans?.chaos || [])].map((b) => key(b.name)));
  const locked = new Map(everyone.filter((p) => p.god).map((p) => [key(p.god), p]));
  const vsByGod = new Map((vs || []).map((r) => [key(r.god), r]));
  const status = (god) => (banned.has(key(god)) ? "banned" : locked.has(key(god)) ? "locked" : "open");
  const row = (p, enemy) => {
    const fav = favorites?.[p.profileId];
    const gods = (fav && !fav.failed ? fav.gods || [] : []).slice(0, 5).map((g) => ({
      ...g,
      status: status(g.name),
      lockedBy: locked.get(key(g.name))?.name || null,
      yourRecord: enemy ? vsByGod.get(key(g.name)) || null : null,
      comfort: g.games >= 8 && g.winRate >= 0.55,
    }));
    const ok = Boolean(fav && !fav.failed);
    return {
      name: p.name,
      profileId: p.profileId,
      team: p.team,
      role: p.role,
      god: p.god,
      godIcon: p.godIcon,
      gods,
      roles: ok ? fav.roles || [] : [],
      preferredRole: ok ? fav.preferredRole || null : null,
      tier: ok ? fav.tier ?? null : null,
      sr: ok ? fav.sr ?? null : null,
      loaded: ok,
      typed: p.typed || null,
      guess: Boolean(p.guess),
      missing: Boolean(p.missing),
    };
  };
  const enemies = everyone.filter((p) => p.team !== yourTeam).map((p) => row(p, true));
  // Teammates' usual gods, so you can see whose main you might take.
  const allies = everyone.filter((p) => p.team === yourTeam && p.profileId !== youId).map((p) => row(p, false));
  const best = (yourGods || [])
    .map((g) => ({ ...g, status: status(g.name), score: steadyWinRate(Math.round((g.winRate || 0) * g.games), g.games) }))
    .filter((g) => g.games > 0)
    // Gods with a few games behind them first, then by steadied win rate.
    .sort((a, b) => Number(b.games >= 3) - Number(a.games >= 3) || (b.score ?? 0) - (a.score ?? 0));
  return {
    yourTeam,
    status,
    picking: everyone.some((p) => !p.god),
    enemies,
    allies,
    yourPicks: best.filter((g) => g.status === "open").slice(0, 5),
    gone: best.filter((g) => g.status !== "open").slice(0, 5),
  };
}

function godPortraitPath(raw) {
  const name = String(raw).replace(/^Gods\./, "");
  return name ? `Gods/${name}/Default/t_GodPortrait_${name}.png` : null;
}

function bansFrom(list) {
  return (list || [])
    .map((ban) => (typeof ban === "string" ? { name: ban, icon: godPortraitPath(ban) } : { name: ban.godMasterCanonicalName || ban.godRawName, icon: ban.godSmallIconPath || null }))
    .filter((ban) => ban.name);
}

function totals(players) {
  const sum = (key) => players.reduce((acc, p) => acc + (p[key] || 0), 0);
  const kills = sum("kills");
  return {
    kills,
    deaths: sum("deaths"),
    assists: sum("assists"),
    gold: sum("gold"),
    damage: sum("damage"),
    mitigated: sum("mitigated"),
    towers: sum("towers"),
    phoenixes: sum("phoenixes"),
    titans: sum("titans"),
    wards: sum("wards"),
    avgSr: avg(players.map((p) => p.srStart ?? p.sr)),
  };
}

function avg(values) {
  const list = values.filter((v) => Number.isFinite(v));
  return list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null;
}

function scoreOf(value, fallback) {
  if (Number.isFinite(Number(value)) && value !== null) return Number(value);
  if (value && typeof value === "object") {
    const n = num(value.kills ?? value.score ?? value.value);
    if (n != null) return n;
  }
  return fallback;
}

/**
 * @param {object} input { summary, board } read from a match page
 * @param {string} id the public match id
 */
export function normalizeMatch(input, id) {
  const summary = input?.summary || null;
  const board = input?.board || null;
  if (!summary && !board && !input?.pending) return null;
  const sumByUuid = new Map();
  for (const p of [...(summary?.team1Players || []), ...(summary?.team2Players || [])]) {
    if (p?.playerUuid) sumByUuid.set(p.playerUuid, p);
  }
  const team = (teamId) => {
    const full = board?.[`team${teamId}Players`] || [];
    const brief = summary?.[`team${teamId}Players`] || [];
    const rows = full.length
      ? full.map((f, i) => mergePlayer(sumByUuid.get(f.hirezPlayerUuid) || brief[i], f, teamId, i))
      : brief.map((s, i) => mergePlayer(s, null, teamId, i));
    return rows;
  };
  const order = tagParties(team(1));
  const chaos = tagParties(team(2));
  const meta = summary?.match || {};
  if (!order.length && !chaos.length) return pendingMatch(input, id, meta);
  const complete = Boolean(board?.matchIsComplete ?? meta.isComplete ?? false);
  const winningTeam = !complete ? null : num(meta.winningTeam) ?? (/^(win|victory)$/i.test(board?.team1Result || "") ? 1 : /^(win|victory)$/i.test(board?.team2Result || "") ? 2 : null)
    ?? (order.some((p) => p.won === true) ? 1 : chaos.some((p) => p.won === true) ? 2 : null);
  const orderTotals = totals(order);
  const chaosTotals = totals(chaos);
  const award = (key) => {
    const raw = summary?.[key];
    const everyone = [...order, ...chaos];
    const p = everyone.find((x) => x.award === key.toUpperCase())
      || everyone.find((x) => raw && ((raw.playerUuid && x.uuid === raw.playerUuid) || (raw.playerName && x.name === raw.playerName)));
    return p ? { name: p.name, god: p.god, godIcon: p.godIcon, team: p.team, kda: p.kda, kills: p.kills, deaths: p.deaths, assists: p.assists, delta: p.delta } : null;
  };
  return {
    id: id || board?.matchId || null,
    complete,
    live: !complete,
    // False when the page gave only its summary (no damage, gold or items yet).
    hasBoard: Boolean(board),
    queue: meta.queueType || board?.queueType || null,
    mode: queueLabel(meta.queueType || board?.queueType),
    ranked: Boolean(summary?.isRanked ?? board?.isRanked),
    patch: meta.patchLabel || null,
    start: clean(meta.startTimestamp) || clean(board?.gameClockStartTimestamp) || clean(summary?.gameClockStart) || null,
    duration: num(meta.durationSeconds ?? board?.matchDurationSeconds ?? summary?.activeMatchDurationSeconds),
    // The match timer's anchor: when Smitesource's match started (lobby). The in-game
    // clock reads 0:00 a few minutes later, after picks and loading; see timer.js.
    clockStart: clean(meta.startTimestamp) || clean(summary?.gameClockStart) || clean(board?.gameClockStartTimestamp) || clean(meta.gameClockStart) || null,
    clockExact: false,
    // Gold Fury and Fire Giant kills per team, when Smitesource has them (after the first live data).
    objectives: objectivesFrom(summary?.control, meta),
    surrender: meta.surrender ?? null,
    // When Smitesource last pulled live stats from Hi-Rez (every few minutes during a match).
    liveUpdatedAt: clean(meta.liveUpdatedAt) || clean(summary?.liveUpdatedAt) || null,
    winningTeam,
    avgLobbySr: num(summary?.avgLobbySr),
    rosterUnresolved: Boolean(summary?.rosterUnresolved),
    score: {
      order: scoreOf(summary?.team1Score, orderTotals.kills),
      chaos: scoreOf(summary?.team2Score, chaosTotals.kills),
    },
    bans: { order: bansFrom(meta.team1Bans), chaos: bansFrom(meta.team2Bans) },
    totals: { order: orderTotals, chaos: chaosTotals },
    mvp: award("mvp"),
    svp: award("svp"),
    order,
    chaos,
  };
}

function objectivesFrom(control, meta) {
  const side = (c, team) => {
    const fury = num(c?.goldFury ?? meta?.[`team${team}GoldFuryKills`]);
    const giant = num(c?.fireGiant ?? meta?.[`team${team}FireGiantKills`]);
    return fury == null && giant == null ? null : { fury: fury ?? 0, giant: giant ?? 0 };
  };
  const order = side(control?.order, 1);
  const chaos = side(control?.chaos, 2);
  return order || chaos ? { order: order || { fury: 0, giant: 0 }, chaos: chaos || { fury: 0, giant: 0 } } : null;
}

/** Everyone listed in a match: both teams, or the lobby list while teams are pending. */
export function everyoneIn(match) {
  if (!match) return [];
  return [...(match.order || []), ...(match.chaos || []), ...(match.roster || [])];
}

/**
 * The first minutes of a live match, while Smitesource shows "ROSTER PENDING":
 * the ten names of the lobby without teams, and how long the page has been
 * counting. Teams fill in on a later read.
 */
function pendingMatch(input, id, meta) {
  const pending = input?.pending;
  const players = Array.isArray(pending?.players) ? pending.players : [];
  const roster = [];
  const seen = new Set();
  for (const p of players) {
    const profileId = isUuid(p?.profileId) ? String(p.profileId).toLowerCase() : null;
    const name = clean(p?.name);
    if (!name || (profileId && seen.has(profileId))) continue;
    if (profileId) seen.add(profileId);
    roster.push({ uuid: null, profileId, name, rank: clean(p?.rank) || null, team: null, god: null, godIcon: null, role: null });
  }
  if (roster.length < 2) return null;
  const summary = input?.summary || {};
  const readAt = Number(pending.readAt);
  const elapsed = Number(pending.elapsed);
  const counted = Number.isFinite(readAt) && Number.isFinite(elapsed) && elapsed >= 0 ? new Date(readAt - elapsed * 1000).toISOString() : null;
  const listed = clean(meta.startTimestamp) || clean(summary.gameClockStart) || clean(meta.gameClockStart) || null;
  return {
    id: id || null,
    complete: false,
    live: true,
    pendingRoster: true,
    queue: meta.queueType || null,
    mode: queueLabel(meta.queueType),
    ranked: Boolean(summary.isRanked),
    patch: meta.patchLabel || null,
    start: listed || counted,
    duration: null,
    clockStart: listed || counted,
    clockExact: Boolean(clean(summary.gameClockStart) || clean(meta.gameClockStart)),
    surrender: null,
    winningTeam: null,
    avgLobbySr: num(summary.avgLobbySr),
    rosterUnresolved: true,
    score: { order: 0, chaos: 0 },
    bans: { order: bansFrom(meta.team1Bans), chaos: bansFrom(meta.team2Bans) },
    totals: { order: totals([]), chaos: totals([]) },
    mvp: null,
    svp: null,
    order: [],
    chaos: [],
    roster,
  };
}

/** Win/loss run over a list ordered newest first. */
export function streakOf(all) {
  const rows = (all || []).filter((r) => typeof r?.won === "boolean");
  if (!rows.length) return null;
  const first = rows[0].won;
  let n = 0;
  for (const row of rows) {
    if (row.won !== first) break;
    n += 1;
  }
  return { won: first, count: n };
}

/** How quickly live matches showed up on Smitesource, from the app's own records. */
export function listingSummary(rows) {
  const list = (rows || []).filter(Boolean);
  const delays = list.map((r) => r.afterStart).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  const median = delays.length ? delays[Math.floor((delays.length - 1) / 2)] : null;
  return {
    count: list.length,
    duringPicks: list.filter((r) => r.duringPicks).length,
    medianAfterStart: median,
    fastest: delays.length ? delays[0] : null,
    slowest: delays.length ? delays[delays.length - 1] : null,
  };
}

/**
 * A lobby built from names you typed during ban phase, before Smitesource
 * lists the match. You on Order, the typed players on Chaos, nothing locked.
 */
export function manualMatch(you, found, at = Date.now()) {
  const seat = (p, team) => ({
    profileId: p.profileId || null,
    name: p.name,
    typed: p.typed || null,
    guess: Boolean(p.guess),
    missing: Boolean(p.missing),
    team,
    god: null,
    godIcon: null,
    role: null,
    level: null,
    kills: null,
    deaths: null,
    assists: null,
  });
  const order = [seat({ profileId: you?.id, name: you?.name || "You" }, 1)];
  const chaos = (found || []).map((p) => seat(p, 2));
  return {
    id: `manual-${at}`,
    manual: true,
    complete: false,
    live: false,
    queue: null,
    mode: "Typed names",
    ranked: true,
    patch: null,
    start: null,
    duration: null,
    winningTeam: null,
    score: { order: null, chaos: null },
    bans: { order: [], chaos: [] },
    totals: { order: totals(order), chaos: totals(chaos) },
    mvp: null,
    svp: null,
    order,
    chaos,
  };
}

/** "a, b; c" or one per line -> up to 5 distinct names. */
export function splitNames(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text || "").split(/[,;\n\t]+/)) {
    const name = raw.replace(/\s+/g, " ").trim();
    if (name.length < 3 || name.length > 48 || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
    if (out.length === 5) break;
  }
  return out;
}

const tierFloor = (sr) => {
  const row = TIERS.find(([, , min, max]) => sr >= min && sr <= max);
  return row ? { sr: row[2], name: row[1] ? `${row[0]} ${row[1]}` : row[0] } : null;
};

/**
 * Progress toward a rank goal, counted from the start of the tier you were in
 * when you set it (so the bar is not empty the moment you set a goal).
 */
export function goalProgress(goal, sr) {
  const target = TIER_GOALS.find((t) => t.name === goal?.name);
  if (!target || !Number.isFinite(sr)) return null;
  const start = Number.isFinite(goal.from) ? Math.min(goal.from, sr) : sr;
  const floor = tierFloor(start);
  const from = Math.min(floor ? floor.sr : start, target.sr);
  const span = Math.max(1, target.sr - from);
  const done = sr >= target.sr;
  return {
    name: target.name,
    target: target.sr,
    from,
    fromTier: floor && floor.sr === from ? floor.name : null,
    sr,
    left: Math.max(0, target.sr - sr),
    progress: done ? 1 : Math.max(0, Math.min(1, (sr - from) / span)),
    done,
  };
}

/** Trailing losses (or wins) in the current session, newest first. */
export function currentStreak(rows, now = Date.now()) {
  const list = (rows || []).filter((r) => r && typeof r.won === "boolean");
  if (!list.length) return null;
  const last = Date.parse(list[0].start || "");
  // Only a streak from the session you are in: the last game within 3 hours.
  if (!Number.isFinite(last) || now - last > SESSION_GAP_MS + 60 * 60 * 1000) return null;
  let count = 0;
  let prev = last;
  for (const row of list) {
    if (row.won !== list[0].won) break;
    // A break of more than 3 hours ends the session, and the streak with it.
    const at = Date.parse(row.start || "");
    if (count && Number.isFinite(at) && prev - at > SESSION_GAP_MS) break;
    if (Number.isFinite(at)) prev = at;
    count += 1;
  }
  return { won: list[0].won, count, lastId: list[0].id || null };
}

/** Your last 7 days from saved match rows: record, SR, roles, gods, best game. */
export function weekOf(rows, now = Date.now()) {
  const since = now - 7 * 24 * 3600 * 1000;
  const games = (rows || [])
    .filter((r) => r && typeof r.won === "boolean" && Date.parse(r.start || "") >= since)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  if (!games.length) return null;
  const wins = games.filter((g) => g.won).length;
  const tally = (key) => {
    const map = new Map();
    for (const g of games) {
      const name = g[key];
      if (!name) continue;
      const row = map.get(name) || { name, icon: key === "god" ? g.godIcon || null : null, games: 0, wins: 0 };
      row.games += 1;
      row.wins += g.won ? 1 : 0;
      map.set(name, row);
    }
    return [...map.values()].map((r) => ({ ...r, winRate: r.wins / r.games })).sort((a, b) => b.games - a.games || b.winRate - a.winRate);
  };
  const deltas = games.map((g) => g.delta).filter(Number.isFinite);
  const firstSr = games.find((g) => Number.isFinite(g.srStart))?.srStart ?? null;
  const lastSr = [...games].reverse().find((g) => Number.isFinite(g.srEnd))?.srEnd ?? null;
  let best = null;
  for (const g of games) {
    const kda = g.deaths ? (g.kills + g.assists) / g.deaths : g.kills + g.assists;
    if (!best || kda > best.kda) best = { ...g, kda };
  }
  let run = 0;
  let longestWin = 0;
  for (const g of games) {
    run = g.won ? run + 1 : 0;
    longestWin = Math.max(longestWin, run);
  }
  const days = new Set(games.map((g) => new Date(g.start).toDateString())).size;
  return {
    from: new Date(since).toISOString(),
    to: new Date(now).toISOString(),
    games: games.length,
    wins,
    losses: games.length - wins,
    winRate: wins / games.length,
    delta: deltas.length ? deltas.reduce((a, b) => a + b, 0) : null,
    startSr: firstSr,
    endSr: lastSr,
    days,
    longestWin,
    kills: games.reduce((a, g) => a + (g.kills || 0), 0),
    deaths: games.reduce((a, g) => a + (g.deaths || 0), 0),
    assists: games.reduce((a, g) => a + (g.assists || 0), 0),
    roles: tally("role"),
    gods: tally("god").slice(0, 5),
    best: best ? { god: best.god, godIcon: best.godIcon, kills: best.kills, deaths: best.deaths, assists: best.assists, won: best.won, start: best.start } : null,
  };
}

/* ---------- 1.28: lobby extras ---------- */

/**
 * A player's recent form from their public match list (newest first): the
 * last 5 results, today's record, the current run, the gods they played
 * lately that are not in their season top 5, and a new-account hint.
 */
export function formOf(matches, topGods = [], season = {}, now = Date.now()) {
  const rows = (matches || []).filter((r) => r && typeof r.won === "boolean");
  const key = (n) => String(n || "").toLowerCase().replace(/[^a-z]/g, "");
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const today = rows.filter((r) => Date.parse(r.start || "") >= dayStart.getTime());
  let run = 0;
  for (const r of rows) {
    if (r.won !== rows[0].won) break;
    run += 1;
  }
  const top = new Set((topGods || []).map((g) => key(g.name)));
  const lately = new Map();
  for (const r of rows.slice(0, 10)) {
    if (!r.god || top.has(key(r.god))) continue;
    const g = lately.get(key(r.god)) || { name: r.god, icon: r.godIcon || null, games: 0, wins: 0 };
    g.games += 1;
    g.wins += r.won ? 1 : 0;
    lately.set(key(r.god), g);
  }
  const games = Number(season.games) || 0;
  const smurf = games > 0 && games < 40 && ((season.winRate ?? 0) >= 0.68 || (season.kda ?? 0) >= 4.5);
  return {
    last: rows.slice(0, 5).map((r) => r.won),
    today: today.length ? { wins: today.filter((r) => r.won).length, losses: today.filter((r) => !r.won).length } : null,
    run: rows.length ? { won: rows[0].won, count: run } : null,
    // 3 or more losses in a row, all of them today: maybe tilted.
    tilt: run >= 3 && rows[0].won === false && rows.slice(0, run).filter((r) => Date.parse(r.start || "") >= dayStart.getTime()).length >= 3 ? run : 0,
    lately: [...lately.values()].sort((a, b) => b.games - a.games).slice(0, 3),
    smurf,
  };
}

/**
 * One team at a glance, from the profiles loaded for the lobby: average
 * season win rate, total season games, open comfort picks, and teammates
 * whose main roles collide.
 */
export function teamSummary(players, favorites = {}) {
  const favs = (players || []).map((p) => ({ p, f: favorites?.[p.profileId] })).filter((x) => x.f && !x.f.failed);
  const rates = favs.map((x) => x.f.winRate).filter(Number.isFinite);
  const mainRole = (f) => f.preferredRole || f.roles?.[0]?.role || null;
  const byRole = new Map();
  for (const { p, f } of favs) {
    const role = mainRole(f);
    if (!role) continue;
    byRole.set(role, [...(byRole.get(role) || []), p.name]);
  }
  return {
    loaded: favs.length,
    winRate: rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null,
    games: favs.reduce((a, x) => a + (Number(x.f.games) || 0), 0),
    comfort: favs.reduce((a, x) => a + (x.f.gods || []).filter((g) => g.games >= 8 && g.winRate >= 0.55).length, 0),
    hot: favs.filter((x) => x.f.form?.run?.won && x.f.form.run.count >= 3).length,
    cold: favs.filter((x) => x.f.form?.run && !x.f.form.run.won && x.f.form.run.count >= 3).length,
    clashes: [...byRole].filter(([, names]) => names.length > 1).map(([role, names]) => ({ role, names })),
  };
}

/** The lobby as plain text, for pasting into Discord. */
export function lobbyText(match, favorites = {}, youId = null, { hideNames = false } = {}) {
  if (!match) return "";
  const pct = (n) => (Number.isFinite(n) ? `${Math.round(n * 100)}%` : "?");
  const line = (label) => (p, i) => {
    const f = favorites?.[p.profileId];
    const ok = f && !f.failed;
    const name = hideNames && p.profileId !== youId ? `${label} ${i + 1}` : p.name;
    const bits = [
      `${p.profileId && p.profileId === youId ? "▶ " : ""}${name}${p.god ? ` on ${p.god}` : ""}`,
      ok && f.tier?.name ? `${f.tier.name}${Number.isFinite(f.sr) ? ` ${f.sr} SR` : ""}` : null,
      ok && Number.isFinite(f.winRate) ? `${pct(f.winRate)} wins in ${f.games} games` : null,
      ok && f.roles?.[0]?.role ? `mains ${f.roles[0].role}` : null,
      ok && f.gods?.length ? `top: ${f.gods.slice(0, 3).map((g) => g.name).join(", ")}` : null,
    ].filter(Boolean);
    return `• ${bits.join(" · ")}`;
  };
  const team = (label, list) => [`**${label}**`, ...(list || []).map(line(label))].join("\n");
  const head = `${match.mode || "Match"}${match.live ? " (live)" : ""}`;
  if (match.roster?.length && !match.order?.length) return [head, team("Lobby", match.roster)].join("\n");
  return [head, team("Order", match.order), team("Chaos", match.chaos)].join("\n\n");
}

/**
 * Two players side by side: season numbers, roles, each one's top gods with
 * the other's record on the same god, and recent form. `met` is the shared
 * history from saved boards (games together and against each other).
 */
/** Averages over a player's recent listed games (their public match list), for Compare. */
export function recentOf(matches, limit = 20) {
  const rows = (matches || []).filter((r) => r && typeof r.won === "boolean").slice(0, limit);
  if (!rows.length) return null;
  const mean = (key) => {
    const v = rows.map((r) => r[key]).filter(Number.isFinite);
    return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null;
  };
  const wins = rows.filter((r) => r.won).length;
  // SR change counts ranked games only, and skips a placement jump from 0 (a first
  // ranked game can list +1,400), which is not a real gain.
  const deltas = rows
    .filter((r) => /ranked/i.test(r.queue || r.mode || "") && Number.isFinite(r.delta) && Math.abs(r.delta) <= 200 && !(r.srStart === 0))
    .map((r) => r.delta);
  const count = (key) => {
    const map = new Map();
    for (const r of rows) if (r[key]) map.set(r[key], (map.get(r[key]) || 0) + 1);
    return [...map.entries()].sort((x, y) => y[1] - x[1]);
  };
  const godMap = new Map();
  for (const r of rows) {
    if (!r.god) continue;
    const g = godMap.get(r.god) || { name: r.god, icon: r.godIcon || null, games: 0, wins: 0 };
    g.games += 1;
    g.wins += r.won ? 1 : 0;
    godMap.set(r.god, g);
  }
  const k = rows.reduce((x, r) => x + (r.kills || 0), 0);
  const d = rows.reduce((x, r) => x + (r.deaths || 0), 0);
  const a = rows.reduce((x, r) => x + (r.assists || 0), 0);
  return {
    games: rows.length,
    wins,
    winRate: wins / rows.length,
    kda: d ? (k + a) / d : k + a,
    kills: k / rows.length,
    deaths: d / rows.length,
    assists: a / rows.length,
    damage: mean("damage"),
    mitigated: mean("mitigated"),
    gold: mean("gold"),
    wards: mean("wards"),
    duration: mean("duration"),
    srChange: deltas.length ? deltas.reduce((x, y) => x + y, 0) : null,
    srGames: deltas.length,
    role: count("role")[0]?.[0] || null,
    roleShare: count("role")[0] ? count("role")[0][1] / rows.length : null,
    ranked: rows.filter((r) => /ranked/i.test(r.mode || r.queue || "")).length,
    gods: [...godMap.values()].sort((x, y) => y.games - x.games).slice(0, 3).map((g) => ({ ...g, winRate: g.wins / g.games })),
    since: rows[rows.length - 1]?.start || null,
  };
}

export function compareProfiles(a, b, { met = null, aMatches = [], bMatches = [], now = Date.now() } = {}) {
  if (!a || !b) return null;
  const key = (n) => String(n || "").toLowerCase().replace(/[^a-z]/g, "");
  const side = (p, matches) => ({
    id: p.id,
    name: p.name,
    tier: p.tier,
    sr: p.sr,
    peakSr: p.peakSr,
    games: p.games,
    wins: p.wins,
    losses: p.losses,
    winRate: p.winRate,
    kda: p.kda,
    avg: p.avg,
    roles: p.topRoles || [],
    preferredRole: p.preferredRole || null,
    statsMissing: Boolean(p.statsMissing),
    form: formOf(matches, p.topGods, { games: p.games, winRate: p.winRate, kda: p.kda }, now),
    session: sessionOf(matches, now),
    recent: recentOf(matches),
  });
  const aGods = new Map((a.topGods || []).map((g) => [key(g.name), g]));
  const bGods = new Map((b.topGods || []).map((g) => [key(g.name), g]));
  const names = [...new Set([...aGods.keys(), ...bGods.keys()])];
  const gods = names
    .map((k) => ({ name: (aGods.get(k) || bGods.get(k)).name, icon: aGods.get(k)?.icon || bGods.get(k)?.icon || null, a: aGods.get(k) || null, b: bGods.get(k) || null }))
    .sort((x, y) => Number(Boolean(y.a && y.b)) - Number(Boolean(x.a && x.b)) || (y.a?.games || 0) + (y.b?.games || 0) - ((x.a?.games || 0) + (x.b?.games || 0)));
  const better = (x, y) => (Number.isFinite(x) && Number.isFinite(y) ? (x > y ? "a" : y > x ? "b" : null) : null);
  return {
    a: side(a, aMatches),
    b: side(b, bMatches),
    gods,
    shared: gods.filter((g) => g.a && g.b).length,
    edge: { sr: better(a.sr, b.sr), peak: better(a.peakSr, b.peakSr), winRate: better(a.winRate, b.winRate), kda: better(a.kda, b.kda), games: better(a.games, b.games) },
    met,
  };
}

/**
 * Your numbers next to the lobby's: per stat, yours, your team's average and
 * the whole lobby's average, with your rank among the ten.
 */
export function youVsLobby(match, youId) {
  const everyone = [...(match?.order || []), ...(match?.chaos || [])];
  const you = everyone.find((p) => p.profileId === youId);
  if (!you) return null;
  const team = everyone.filter((p) => p.team === you.team);
  const stats = [
    ["kda", "KDA"],
    ["damage", "Damage"],
    ["mitigated", "Mitigated"],
    ["gold", "Gold"],
    ["wards", "Wards"],
    ["kills", "Kills"],
    ["assists", "Assists"],
  ];
  const mean = (list, key) => {
    const v = list.map((p) => p[key]).filter(Number.isFinite);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const rows = stats
    .filter(([key]) => Number.isFinite(you[key]))
    .map(([key, label]) => {
      const values = everyone.map((p) => p[key]).filter(Number.isFinite).sort((a, b) => b - a);
      return { key, label, you: you[key], team: mean(team, key), lobby: mean(everyone, key), rank: values.indexOf(you[key]) + 1, of: values.length };
    });
  return { you: { name: you.name, god: you.god, godIcon: you.godIcon, won: you.won, delta: you.delta, team: you.team }, rows };
}

const tierIndex = (t) => (t?.name ? TIERS.findIndex(([base, division]) => (division ? `${base} ${division}` : base) === t.name) : -1);

/**
 * A rank milestone between two reads of your profile: a higher tier, or SR
 * above your season peak. Null when nothing new was reached.
 */
export function srMilestone(before, after) {
  if (!before || !after || (before.id && after.id && before.id !== after.id)) return null;
  if (!Number.isFinite(before.sr) || !Number.isFinite(after.sr) || after.sr <= before.sr) return null;
  const from = tierIndex(before.tier || tierForSr(before.sr));
  const to = tierIndex(after.tier || tierForSr(after.sr));
  if (from >= 0 && to > from) {
    const name = (after.tier || tierForSr(after.sr)).name;
    return { kind: "tier", id: `tier:${name}`, title: `You reached ${name}`, body: `Now ${after.sr} SR. Nice climb!` };
  }
  if (Number.isFinite(before.peakSr) && after.sr > before.peakSr) {
    return { kind: "peak", id: `peak:${after.sr}`, title: `New season peak: ${after.sr} SR`, body: `Your best this season, up from ${before.peakSr}.` };
  }
  return null;
}

/** For your role, the enemy in the same role. Null when roles are not known yet. */
export function laneOpponent(match, youId) {
  const everyone = [...(match?.order || []), ...(match?.chaos || [])];
  const you = everyone.find((p) => p.profileId === youId);
  if (!you?.role || you.team == null) return null;
  return everyone.find((p) => p.team != null && p.team !== you.team && p.role === you.role) || null;
}

/**
 * Smitesource's rank box can lag a game or two behind its own match list. When the newest
 * ranked Conquest game lists the SR it finished on and that differs, the header uses it
 * (and raises the season peak to match), so a new rank shows as soon as the game does.
 */
export function freshRank(profile, listed, now = Date.now()) {
  if (!profile || !Array.isArray(listed)) return profile;
  const games = listed
    .filter((r) => r && r.queue === "ranked_conquest" && Number.isFinite(r.srEnd) && r.srEnd > 0 && r.start)
    .sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
  const newest = games[0];
  if (!newest || newest.srEnd === profile.sr) return profile;
  // Only a recent game: an old one (say, from before a season reset) never overrides the box.
  if (!(now - Date.parse(newest.start) < 24 * 3600 * 1000)) return profile;
  // Only when the box is behind: its SR is one you had before a listed game. When the box
  // shows an SR the list has not reached yet (the box is ahead), the box is kept, so a
  // late match list never shows a false drop.
  const before = new Set(games.slice(0, 10).flatMap((g, i) => [g.srStart, i > 0 ? g.srEnd : null]).filter(Number.isFinite));
  if (Number.isFinite(profile.sr) && !before.has(profile.sr)) return profile;
  const sr = newest.srEnd;
  const out = { ...profile, sr, tier: tierForSr(sr) || profile.tier, rankFromMatch: true };
  if (!Number.isFinite(profile.peakSr) || sr > profile.peakSr) {
    out.peakSr = sr;
    out.peakTier = tierForSr(sr) || profile.peakTier;
  }
  return out;
}
