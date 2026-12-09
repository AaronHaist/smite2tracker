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
