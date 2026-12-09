/**
 * 1.19: ban ideas, SR estimates, god mastery, history filters and CSV export.
 * Everything here works on data the app already has on disk.
 */
import { steadyWinRate } from "./model.js";

const key = (name) => String(name || "").toLowerCase().replace(/[^a-z]/g, "");

/**
 * Gods worth banning: open gods that several enemies are comfortable on.
 * `enemies` are pickHelper rows (each with gods carrying status and comfort).
 * Each enemy who has the god in their top 5 adds weight by games and steadied
 * win rate, so a god three enemies play well ranks above one player's main.
 */
export function banIdeas(enemies, limit = 5) {
  const map = new Map();
  for (const e of enemies || []) {
    for (const g of e.gods || []) {
      if (!g?.name || g.status !== "open" || !(g.games > 0)) continue;
      const row = map.get(key(g.name)) || { name: g.name, icon: g.icon || null, players: [], games: 0, wins: 0, score: 0, comfort: 0 };
      const wins = Math.round((g.winRate || 0) * g.games);
      row.players.push({ name: e.name, games: g.games, winRate: g.winRate, comfort: Boolean(g.comfort) });
      row.games += g.games;
      row.wins += wins;
      if (g.comfort) row.comfort += 1;
      // Comfort counts double; a handful of games counts a little.
      const steady = steadyWinRate(wins, g.games) ?? 0.5;
      row.score += Math.min(1, g.games / 20) * (0.5 + steady) * (g.comfort ? 2 : 1);
      if (!row.icon && g.icon) row.icon = g.icon;
      map.set(key(g.name), row);
    }
  }
  return [...map.values()]
    .filter((r) => r.players.length >= 2 || r.comfort >= 1)
    .map((r) => ({ ...r, count: r.players.length, winRate: r.games ? r.wins / r.games : null }))
    .sort((a, b) => b.count - a.count || b.score - a.score || b.games - a.games)
    .slice(0, limit);
}

/** Your usual SR gain on a win and loss on a loss, from your recent games that list an SR change. */
export function srBase(rows, sample = 30) {
  const list = (rows || [])
    .filter((r) => r && Number.isFinite(r.delta) && typeof r.won === "boolean" && r.delta !== 0)
    .sort((a, b) => Date.parse(b.start || "") - Date.parse(a.start || ""))
    .slice(0, sample);
  const wins = list.filter((r) => r.won && r.delta > 0).map((r) => r.delta);
  const losses = list.filter((r) => !r.won && r.delta < 0).map((r) => -r.delta);
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  if (!wins.length && !losses.length) return null;
  return { games: list.length, wins: wins.length, losses: losses.length, avgWin: mean(wins), avgLoss: mean(losses) };
}

/**
 * Estimated SR change for this match. Starts from your usual gain and loss,
 * then leans on the win chance from average SR: favoured teams win a little
 * less and lose a little more, Elo-style. Only an estimate: Smitesource does
 * not publish how SR is calculated.
 */
export function srEstimate(base, chance) {
  if (!base) return null;
  const win = base.avgWin ?? base.avgLoss;
  const loss = base.avgLoss ?? base.avgWin;
  if (!Number.isFinite(win) || !Number.isFinite(loss)) return null;
  const clamp = (v) => Math.max(0.6, Math.min(1.4, v));
  const p = Number.isFinite(chance) ? chance : 0.5;
  return {
    win: Math.round(win * clamp((1 - p) / 0.5)),
    loss: Math.round(loss * clamp(p / 0.5)),
    chance: Number.isFinite(chance) ? chance : null,
    games: base.games,
  };
}

const DAY = 24 * 3600 * 1000;

/** Rows newest first, narrowed by role, god, queue and date range. */
export function filterHistory(rows, { role = "", god = "", mode = "", range = "all", from = "", to = "" } = {}, now = Date.now()) {
  const since = { today: startOfDay(now), "7d": now - 7 * DAY, "30d": now - 30 * DAY, "90d": now - 90 * DAY }[range] ?? null;
  const fromT = range === "custom" && from ? Date.parse(`${from}T00:00:00`) : null;
  const toT = range === "custom" && to ? Date.parse(`${to}T23:59:59.999`) : null;
  return (rows || [])
    .filter((r) => {
      if (!r) return false;
      if (role && r.role !== role) return false;
      if (god && key(r.god) !== key(god)) return false;
      if (mode && r.mode !== mode) return false;
      const t = Date.parse(r.start || "");
      if (since != null && !(t >= since)) return false;
      if (Number.isFinite(fromT) && !(t >= fromT)) return false;
      if (Number.isFinite(toT) && !(t <= toT)) return false;
      return true;
    })
    .sort((a, b) => Date.parse(b.start || "") - Date.parse(a.start || ""));
}

function startOfDay(now) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function kdaOf(k, d, a) {
  return d ? (k + a) / d : k + a;
}

/**
 * Per-god record from saved games, oldest to newest inside each god, with the
 * trend of the last 10 games against the ones before.
 */
export function godMastery(rows) {
  const map = new Map();
  const ordered = [...(rows || [])]
    .filter((r) => r?.god && typeof r.won === "boolean")
    .sort((a, b) => Date.parse(a.start || "") - Date.parse(b.start || ""));
  for (const r of ordered) {
    const row = map.get(key(r.god)) || { god: r.god, icon: r.godIcon || null, games: [], roles: {} };
    row.games.push(r);
    if (r.role) row.roles[r.role] = (row.roles[r.role] || 0) + 1;
    if (r.godIcon) row.icon = r.godIcon;
    map.set(key(r.god), row);
  }
  return [...map.values()]
    .map((row) => {
      const g = row.games;
      const sum = (list, f) => list.reduce((a, x) => a + (f(x) || 0), 0);
      const record = (list) => {
        if (!list.length) return null;
        const wins = list.filter((x) => x.won).length;
        return {
          games: list.length,
          wins,
          winRate: wins / list.length,
          kda: kdaOf(sum(list, (x) => x.kills), sum(list, (x) => x.deaths), sum(list, (x) => x.assists)),
        };
      };
      const all = record(g);
      const recent = record(g.slice(-10));
      const before = g.length > 10 ? record(g.slice(0, -10)) : null;
      // Running win rate and per-game KDA, oldest first, for the trend lines.
      let wins = 0;
      const points = g.map((x, i) => {
        wins += x.won ? 1 : 0;
        return {
          id: x.id || null,
          start: x.start,
          won: x.won,
          winRate: wins / (i + 1),
          kda: kdaOf(x.kills || 0, x.deaths || 0, x.assists || 0),
          k: x.kills,
          d: x.deaths,
          a: x.assists,
          delta: Number.isFinite(x.delta) ? x.delta : null,
        };
      });
      const deltas = g.map((x) => x.delta).filter(Number.isFinite);
      const damage = g.map((x) => x.damage).filter(Number.isFinite);
      const role = Object.entries(row.roles).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
      return {
        god: row.god,
        icon: row.icon,
        role,
        ...all,
        losses: all.games - all.wins,
        sr: deltas.length ? deltas.reduce((a, b) => a + b, 0) : null,
        damage: damage.length ? damage.reduce((a, b) => a + b, 0) / damage.length : null,
        last: g[g.length - 1].start || null,
        recent,
        before,
        trend: before && recent ? { winRate: recent.winRate - before.winRate, kda: recent.kda - before.kda } : null,
        points,
      };
    })
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate);
}

const CSV_COLUMNS = [
  ["date", (r) => r.start || ""],
  ["mode", (r) => r.mode || ""],
  ["god", (r) => r.god || ""],
  ["aspect", (r) => r.aspect || ""],
  ["role", (r) => r.role || ""],
  ["result", (r) => (r.won === true ? "Win" : r.won === false ? "Loss" : "")],
  ["kills", (r) => r.kills],
  ["deaths", (r) => r.deaths],
  ["assists", (r) => r.assists],
  ["kda", (r) => (Number.isFinite(r.kda) ? r.kda.toFixed(2) : "")],
  ["damage", (r) => r.damage],
  ["mitigated", (r) => r.mitigated],
  ["gold", (r) => r.gold],
  ["wards", (r) => r.wards],
  ["duration_min", (r) => (Number.isFinite(r.duration) ? (r.duration / 60).toFixed(1) : "")],
  ["sr_change", (r) => r.delta],
  ["sr_after", (r) => r.srEnd],
  ["party", (r) => r.party || ""],
  ["patch", (r) => r.patch || ""],
  ["match_id", (r) => r.id || ""],
  ["note", (r) => r.note || ""],
];

function cell(value) {
  if (value == null || (typeof value === "number" && !Number.isFinite(value))) return "";
  let text = String(value);
  // Spreadsheet apps run cells that start with these as formulas.
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV with a header row, Excel-friendly (BOM, CRLF). */
export function historyCsv(rows) {
  const lines = [CSV_COLUMNS.map(([name]) => name).join(",")];
  for (const r of rows || []) lines.push(CSV_COLUMNS.map(([, f]) => cell(f(r))).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}

/* ---------- 1.29: insights from saved games ---------- */

const decided = (rows) => (rows || []).filter((r) => r && typeof r.won === "boolean" && Number.isFinite(Date.parse(r.start || "")));
const rate = (list) => (list.length ? list.filter((r) => r.won).length / list.length : null);

/** Win rate by weekday (0 = Monday) and 4-hour block of the day, in local time. */
export function playTimes(rows) {
  const cells = Array.from({ length: 7 }, () => Array.from({ length: 6 }, () => ({ games: 0, wins: 0 })));
  for (const r of decided(rows)) {
    const d = new Date(r.start);
    const day = (d.getDay() + 6) % 7;
    const block = Math.floor(d.getHours() / 4);
    cells[day][block].games += 1;
    cells[day][block].wins += r.won ? 1 : 0;
  }
  let best = null;
  for (let day = 0; day < 7; day++) {
    for (let block = 0; block < 6; block++) {
      const c = cells[day][block];
      c.winRate = c.games ? c.wins / c.games : null;
      const steady = steadyWinRate(c.wins, c.games);
      if (c.games >= 5 && (!best || steady > best.steady)) best = { day, block, steady, ...c };
    }
  }
  return { cells, best };
}

/** Win rate by game number inside a session (games less than 3 hours apart). */
export function tiltCurve(rows, cap = 8) {
  const list = decided(rows).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const buckets = Array.from({ length: cap }, (_, i) => ({ n: i + 1, games: 0, wins: 0 }));
  let index = 0;
  let last = null;
  for (const r of list) {
    const t = Date.parse(r.start);
    index = last != null && t - last < 3 * 3600 * 1000 ? index + 1 : 0;
    last = t;
    const b = buckets[Math.min(index, cap - 1)];
    b.games += 1;
    b.wins += r.won ? 1 : 0;
  }
  return buckets.map((b) => ({ ...b, winRate: b.games ? b.wins / b.games : null, last: b.n === cap }));
}

const SESSION_GAP_MS = 3 * 3600 * 1000;

/**
 * Your play sessions, newest first. A session is a run of games with less
 * than 3 hours between one game's start and the next.
 */
export function sessionsOf(rows) {
  const list = decided(rows).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const out = [];
  let cur = null;
  for (const r of list) {
    const t = Date.parse(r.start);
    if (!cur || t - cur.lastAt >= SESSION_GAP_MS) {
      cur = { start: r.start, end: r.start, lastAt: t, games: 0, wins: 0, srChange: null, rows: [] };
      out.push(cur);
    }
    cur.games += 1;
    cur.wins += r.won ? 1 : 0;
    if (Number.isFinite(r.delta)) cur.srChange = (cur.srChange || 0) + r.delta;
    cur.lastAt = t;
    const endAt = t + (Number.isFinite(r.duration) ? r.duration * 1000 : 0);
    cur.end = new Date(endAt).toISOString();
    cur.rows.push(r);
  }
  return out
    .reverse()
    .map(({ lastAt, rows: games, ...x }) => ({ ...x, losses: x.games - x.wins, winRate: x.wins / x.games, results: games.map((g) => g.won) }));
}

/** Win rate for the 1st game of a session, games 2 to 3, 4 to 5 and 6 or later. */
export function sessionBuckets(rows) {
  const buckets = [
    { key: "first", label: "1st game", from: 1, to: 1, games: 0, wins: 0 },
    { key: "early", label: "Games 2 to 3", from: 2, to: 3, games: 0, wins: 0 },
    { key: "mid", label: "Games 4 to 5", from: 4, to: 5, games: 0, wins: 0 },
    { key: "late", label: "Game 6 and later", from: 6, to: Infinity, games: 0, wins: 0 },
  ];
  for (const s of sessionsOf(rows)) {
    s.results.forEach((won, i) => {
      const b = buckets.find((x) => i + 1 >= x.from && i + 1 <= x.to);
      b.games += 1;
      b.wins += won ? 1 : 0;
    });
  }
  return buckets.map((b) => ({ ...b, winRate: b.games ? b.wins / b.games : null }));
}

/** Your SR after each saved game, oldest first, for the season graph. */
export function srSeries(rows) {
  return decided(rows)
    .filter((r) => Number.isFinite(r.srEnd))
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map((r) => ({ id: r.id || null, at: r.start, sr: r.srEnd, won: r.won, god: r.god || null }));
}

/** Short, normal and long games: under 20 minutes (often a surrender), 20 to 35, over 35. */
export function lengthBuckets(rows) {
  const out = [
    { key: "short", label: "Under 20 min", games: 0, wins: 0 },
    { key: "mid", label: "20 to 35 min", games: 0, wins: 0 },
    { key: "long", label: "Over 35 min", games: 0, wins: 0 },
  ];
  for (const r of decided(rows)) {
    if (!Number.isFinite(r.duration)) continue;
    const m = r.duration / 60;
    const b = out[m < 20 ? 0 : m <= 35 ? 1 : 2];
    b.games += 1;
    b.wins += r.won ? 1 : 0;
  }
  return out.map((b) => ({ ...b, winRate: b.games ? b.wins / b.games : null }));
}

/** Per aspect on one god (the base god counts as "Base"). */
export function aspectSplit(rows) {
  const map = new Map();
  for (const r of decided(rows)) {
    const name = r.aspect || "Base";
    const a = map.get(name) || { name, games: 0, wins: 0 };
    a.games += 1;
    a.wins += r.won ? 1 : 0;
    map.set(name, a);
  }
  return [...map.values()].map((a) => ({ ...a, winRate: a.wins / a.games })).sort((a, b) => b.games - a.games);
}

/** "Items/T3/Icon_T3_BookofThroth.png" -> "Book of Throth". */
export function itemName(icon) {
  const file = String(icon || "").split("/").pop().replace(/\.[a-z]+$/i, "");
  const base = file.replace(/^Icon_/i, "").replace(/^(T\d|Starter|Relic|Consumable)_/i, "").replace(/_/g, " ");
  return (
    base
      .replace(/([a-z])of([A-Z])/g, "$1 of $2")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/ (Of|The|And) /g, (w) => w.toLowerCase())
      .replace(/\s+/g, " ")
      .trim() || null
  );
}

/** Items you build on a god: how often, and your win rate with each one. */
export function itemStats(rows, limit = 12) {
  const games = decided(rows).filter((r) => Array.isArray(r.items) && r.items.length);
  const map = new Map();
  for (const r of games) {
    const seen = new Set();
    for (const icon of new Set(r.items.map((i) => i?.icon).filter(Boolean))) {
      const kind = r.items.find((i) => i.icon === icon)?.kind || null;
      if (/consumable/i.test(kind || "")) continue;
      const name = itemName(icon);
      if (seen.has(name)) continue;
      seen.add(name);
      const it = map.get(name) || { icon, name, kind, games: 0, wins: 0 };
      it.games += 1;
      it.wins += r.won ? 1 : 0;
      map.set(name, it);
    }
  }
  const base = rate(games);
  return {
    games: games.length,
    items: [...map.values()]
      .map((it) => {
        const without = games.length - it.games;
        const winsWithout = games.filter((r) => r.won).length - it.wins;
        return { ...it, share: it.games / games.length, winRate: it.wins / it.games, without: without >= 3 ? winsWithout / without : null, base };
      })
      .sort((a, b) => b.games - a.games)
      .slice(0, limit),
  };
}

/**
 * Teammates you share the most games with, from finished boards on disk:
 * games together, wins together. Only players on your side count.
 */
/** Your record with and against one player, from saved finished boards. */
export function togetherWith(youId, otherId, boards) {
  const out = { with: 0, withWins: 0, against: 0, againstWins: 0, last: null, lastMatch: null };
  if (!youId || !otherId) return out;
  for (const b of boards || []) {
    if (!b?.complete) continue;
    const everyone = [...(b.order || []), ...(b.chaos || [])];
    const you = everyone.find((p) => p.profileId === youId);
    const them = everyone.find((p) => p.profileId === otherId);
    if (!you || !them) continue;
    const won = b.winningTeam ? b.winningTeam === you.team : you.won === true;
    if (them.team === you.team) {
      out.with += 1;
      out.withWins += won ? 1 : 0;
    } else {
      out.against += 1;
      out.againstWins += won ? 1 : 0;
    }
    if (!out.last || Date.parse(b.start || "") > Date.parse(out.last)) {
      out.last = b.start || out.last;
      out.lastMatch = b.id || null;
    }
  }
  return out;
}

/** Your record with your duo on your team, and without them, from saved finished boards. */
export function duoRecord(youId, duoId, boards) {
  const out = { with: 0, withWins: 0, without: 0, withoutWins: 0 };
  if (!youId || !duoId) return out;
  for (const b of boards || []) {
    if (!b?.complete) continue;
    const everyone = [...(b.order || []), ...(b.chaos || [])];
    const you = everyone.find((p) => p.profileId === youId);
    if (!you) continue;
    const won = b.winningTeam ? b.winningTeam === you.team : you.won === true;
    const duo = everyone.find((p) => p.profileId === duoId && p.team === you.team);
    if (duo) {
      out.with += 1;
      out.withWins += won ? 1 : 0;
    } else {
      out.without += 1;
      out.withoutWins += won ? 1 : 0;
    }
  }
  return out;
}

export function teammates(youId, boards, limit = 15) {
  if (!youId) return [];
  const map = new Map();
  for (const b of boards || []) {
    if (!b?.complete) continue;
    const everyone = [...(b.order || []), ...(b.chaos || [])];
    const you = everyone.find((p) => p.profileId === youId);
    if (!you) continue;
    const won = b.winningTeam ? b.winningTeam === you.team : you.won === true;
    for (const p of everyone) {
      if (!p.profileId || p.profileId === youId || p.team !== you.team) continue;
      const t = map.get(p.profileId) || { id: p.profileId, name: p.name, games: 0, wins: 0, party: 0, last: null };
      t.games += 1;
      t.wins += won ? 1 : 0;
      if (p.party && p.party === you.party) t.party += 1;
      if (!t.last || Date.parse(b.start || "") > Date.parse(t.last)) {
        t.last = b.start || t.last;
        t.name = p.name || t.name;
      }
      map.set(p.profileId, t);
    }
  }
  return [...map.values()]
    .filter((t) => t.games >= 2)
    .map((t) => ({ ...t, winRate: t.wins / t.games }))
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate)
    .slice(0, limit);
}

/* ---------- 1.34 ---------- */

const ranked = (rows) => (rows || []).filter((r) => r && typeof r.won === "boolean" && Number.isFinite(Date.parse(r.start || "")));
const newestFirst = (rows) => [...rows].sort((a, b) => Date.parse(b.start) - Date.parse(a.start));

/**
 * "At your last 50 games' pace": the average SR change per game over the
 * newest games that list one, and how many games the SR still to go takes.
 */
export function goalForecast(rows, left, sample = 50) {
  if (!Number.isFinite(left) || left <= 0) return null;
  const deltas = newestFirst(ranked(rows))
    .map((r) => r.delta)
    .filter(Number.isFinite)
    .slice(0, sample);
  if (deltas.length < 10) return { games: null, perGame: null, sample: deltas.length, reason: "Needs 10 or more games with an SR change." };
  const perGame = deltas.reduce((a, b) => a + b, 0) / deltas.length;
  if (perGame <= 0) return { games: null, perGame, sample: deltas.length, reason: "At this pace your SR is not going up." };
  return { games: Math.ceil(left / perGame), perGame, sample: deltas.length };
}

/** Win rate and KDA for each role, month by month (newest month first, up to 6). */
export function roleTrends(rows, months = 6) {
  const byMonth = new Map();
  for (const r of ranked(rows)) {
    if (!r.role) continue;
    const d = new Date(r.start);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const m = byMonth.get(month) || new Map();
    const s = m.get(r.role) || { games: 0, wins: 0, k: 0, d: 0, a: 0 };
    s.games += 1;
    s.wins += r.won ? 1 : 0;
    s.k += r.kills || 0;
    s.d += r.deaths || 0;
    s.a += r.assists || 0;
    m.set(r.role, s);
    byMonth.set(month, m);
  }
  const list = [...byMonth.keys()].sort().reverse().slice(0, months);
  const roles = [...new Set(list.flatMap((m) => [...byMonth.get(m).keys()]))].sort();
  return {
    months: list,
    roles: roles.map((role) => ({
      role,
      cells: list.map((month) => {
        const s = byMonth.get(month).get(role);
        return s ? { month, games: s.games, winRate: s.wins / s.games, kda: s.d ? (s.k + s.a) / s.d : s.k + s.a } : { month, games: 0 };
      }),
    })),
  };
}

/**
 * Gods worth a look: ones you won a lot on in few games ("hidden gems"),
 * and gods you play most that are going worse lately ("slipping").
 */
export function godsToTry(rows) {
  const list = newestFirst(ranked(rows));
  const by = new Map();
  list.forEach((r) => {
    if (!r.god) return;
    const g = by.get(key(r.god)) || { name: r.god, icon: r.godIcon || null, games: [], wins: 0 };
    g.games.push(r);
    g.wins += r.won ? 1 : 0;
    by.set(key(r.god), g);
  });
  const all = [...by.values()];
  const gems = all
    .filter((g) => g.games.length >= 3 && g.games.length <= 8 && g.wins / g.games.length >= 0.6)
    .map((g) => ({ name: g.name, icon: g.icon, games: g.games.length, wins: g.wins, winRate: g.wins / g.games.length }))
    .sort((a, b) => b.winRate - a.winRate || b.games - a.games)
    .slice(0, 5);
  const slipping = all
    .filter((g) => g.games.length >= 12)
    .map((g) => {
      const recent = g.games.slice(0, 6);
      const before = g.games.slice(6);
      const rw = recent.filter((r) => r.won).length / recent.length;
      const bw = before.filter((r) => r.won).length / before.length;
      return { name: g.name, icon: g.icon, games: g.games.length, recent: rw, before: bw, drop: bw - rw };
    })
    .filter((g) => g.drop >= 0.15)
    .sort((a, b) => b.drop - a.drop)
    .slice(0, 5);
  return { gems, slipping };
}

/** Your best games and runs. */
export function personalRecords(rows) {
  const list = ranked(rows);
  if (!list.length) return [];
  const best = (label, value, unit, pick = (r) => r) => {
    let top = null;
    for (const r of list) {
      const v = value(r);
      if (Number.isFinite(v) && (!top || v > top.value)) top = { value: v, row: pick(r) };
    }
    return top ? { label, value: top.value, unit, id: top.row.id || null, god: top.row.god || null, start: top.row.start } : null;
  };
  const out = [
    best("Most kills", (r) => r.kills, "kills"),
    best("Most assists", (r) => r.assists, "assists"),
    best("Most damage", (r) => r.damage, "damage"),
    best("Most mitigated", (r) => r.mitigated, "mitigated"),
    best("Best KDA (5 or more kills and assists)", (r) => ((r.kills || 0) + (r.assists || 0) >= 5 ? ((r.kills || 0) + (r.assists || 0)) / Math.max(1, r.deaths || 0) : NaN), "KDA"),
    best("Biggest SR gain in one game", (r) => r.delta, "SR"),
  ];
  // Longest win streak, oldest to newest.
  let run = 0;
  let longest = null;
  for (const r of [...list].sort((a, b) => Date.parse(a.start) - Date.parse(b.start))) {
    run = r.won ? run + 1 : 0;
    if (run && (!longest || run > longest.value)) longest = { label: "Longest win streak", value: run, unit: "wins", id: r.id || null, god: null, start: r.start };
  }
  out.push(longest);
  // Biggest SR gain in a day.
  const days = new Map();
  for (const r of list) {
    if (!Number.isFinite(r.delta)) continue;
    const d = new Date(r.start);
    const day = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    const e = days.get(day) || { value: 0, start: r.start, games: 0 };
    e.value += r.delta;
    e.games += 1;
    days.set(day, e);
  }
  const bestDay = [...days.values()].sort((a, b) => b.value - a.value)[0];
  if (bestDay && bestDay.value > 0) out.push({ label: "Biggest SR gain in a day", value: bestDay.value, unit: "SR", id: null, god: null, start: bestDay.start, games: bestDay.games });
  return out.filter(Boolean);
}
