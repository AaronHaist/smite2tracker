/**
 * Spawn rules (SMITE 2 wiki, checked 2026-12-09): Gold Fury first spawns at
 * 5:00 and respawns 4:00 after it dies. Fire Giant has no fixed time: it
 * spawns 1:00 after the Pyromancer dies, and at 19:00 at the latest.
 *
 * Smitesource's clock starts when the lobby is made, before picks and
 * loading, so it runs ahead of the in-game clock. One "sync" (type what the
 * in-game clock shows) measures that gap and later matches start with it.
 *
 * 1.19: a manual match timer. Smitesource does not show the in-game clock or
 * objective kills, so you start it when the game clock reads 0:00 (button or
 * hotkey) and press "taken" when Gold Fury or Fire Giant dies. Spawn times are
 * defaults you can change in Settings, since patches move them.
 */

export const OBJECTIVES = [
  { key: "fury", label: "Gold Fury", first: "furyFirst", respawn: "furyRespawn" },
  { key: "giant", label: "Fire Giant", first: "giantFirst", respawn: "giantRespawn" },
];

export const TIMER_DEFAULTS = { timerAuto: true, furyFirst: "300", furyRespawn: "240", giantFirst: "1140", giantRespawn: "300", timerLead: "30" };
/** Fire Giant comes this long after the Pyromancer dies. */
export const GIANT_AFTER_PYRO = 60;
/** Defaults before 1.25, replaced on upgrade when they were never changed. */
export const OLD_TIMER_DEFAULTS = { furyRespawn: "300", giantFirst: "600" };

export function emptyTimer() {
  return { startedAt: null, pausedAt: null, taken: { fury: null, giant: null }, pyro: null, matchId: null, auto: false, manual: false, lobbyAt: null };
}

/**
 * Keeps the timer on Smitesource's game clock for the live match: a new live
 * match starts it at the clock Smitesource lists (kills from the last game are
 * cleared), and the end of the match stops it. Once you start, pause or nudge
 * it yourself for this match, your clock wins.
 */
export function syncTimer(timer, live, now = Date.now(), offsetSec = null) {
  const t = { ...emptyTimer(), ...(timer || {}) };
  if (!live?.id) {
    // The live match ended: an auto-started timer stops with it.
    return t.matchId ? emptyTimer() : t;
  }
  const lobbyAt = Date.parse(live.clockStart || "");
  // In-game 0:00 is the lobby time plus picks and loading, measured by your syncs.
  const learned = Number.isFinite(offsetSec) && offsetSec >= 0;
  const at = Number.isFinite(lobbyAt) ? lobbyAt + (learned ? offsetSec * 1000 : 0) : NaN;
  if (t.matchId !== live.id) {
    if (!Number.isFinite(at)) return { ...emptyTimer(), matchId: live.id, lobbyAt: Number.isFinite(lobbyAt) ? lobbyAt : null };
    // Before 0:00 (still picking or loading) the clock waits at 0:00.
    return { ...emptyTimer(), startedAt: at, matchId: live.id, auto: true, estimated: !learned, lobbyAt };
  }
  if (Number.isFinite(lobbyAt)) t.lobbyAt = lobbyAt;
  if (t.manual || !Number.isFinite(at)) return t;
  // Same match: follow a corrected clock from a later read.
  if (!t.startedAt || Math.abs(t.startedAt - at) > 1500) return { ...t, startedAt: at, auto: true, estimated: !learned };
  return t;
}

/**
 * The gap between Smitesource's lobby clock and the in-game clock, in seconds,
 * from your recent syncs (median, so one odd match does not throw it off).
 */
export function learnedOffset(samples) {
  const list = (samples || []).filter((n) => Number.isFinite(n) && n >= 0 && n <= 900).slice(-7).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return Math.round(list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2);
}

/** Game clock in seconds, or null when the timer has not started. */
export function gameClock(timer, now = Date.now()) {
  if (!timer?.startedAt) return null;
  const end = timer.pausedAt ?? now;
  return Math.max(0, (end - timer.startedAt) / 1000);
}

/** Seconds until in-game 0:00 when the timer is set ahead of it (still in picks or loading). */
export function untilStart(timer, now = Date.now()) {
  if (!timer?.startedAt || timer.pausedAt) return 0;
  return Math.max(0, (timer.startedAt - now) / 1000);
}

function seconds(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : Number(fallback);
}

/** When each objective is next up, in game-clock seconds. */
export function objectiveStatus(timer, settings = {}, now = Date.now()) {
  const clock = gameClock(timer, now);
  return OBJECTIVES.map((o) => {
    const first = seconds(settings[o.first], TIMER_DEFAULTS[o.first]);
    const respawn = seconds(settings[o.respawn], TIMER_DEFAULTS[o.respawn]);
    const taken = timer?.taken?.[o.key];
    // Fire Giant: 1:00 after the Pyromancer dies, or the latest spawn time.
    const pyro = o.key === "giant" && Number.isFinite(timer?.pyro) ? timer.pyro : null;
    const at = Number.isFinite(taken) ? taken + respawn : pyro != null ? Math.min(first, pyro + GIANT_AFTER_PYRO) : first;
    return {
      key: o.key,
      label: o.label,
      at,
      latest: o.key === "giant" && !Number.isFinite(taken) && pyro == null,
      pyro,
      taken: Number.isFinite(taken) ? taken : null,
      in: clock == null ? null : at - clock,
      up: clock != null && clock >= at,
    };
  });
}

/**
 * Alerts that came due between two clock readings: one `lead` seconds before
 * a spawn and one at the spawn. Pass the previous reading so each fires once.
 */
export function dueAlerts(prevClock, clock, status, lead = 30) {
  if (prevClock == null || clock == null || clock < prevClock || clock - prevClock > 5) return [];
  const out = [];
  for (const s of status || []) {
    const soon = s.at - lead;
    if (lead > 0 && soon > 0 && prevClock < soon && clock >= soon) out.push({ key: s.key, kind: "soon", text: `${s.label} in ${lead} seconds` });
    if (prevClock < s.at && clock >= s.at) out.push({ key: s.key, kind: "up", text: `${s.label} is up` });
  }
  return out;
}

/** Applies a button or hotkey press to the timer. */
export function timerAction(timer, action, now = Date.now()) {
  const t = { ...emptyTimer(), ...(timer || {}), taken: { ...emptyTimer().taken, ...(timer?.taken || {}) } };
  const clock = gameClock(t, now);
  switch (action?.type) {
    case "start":
      return { ...emptyTimer(), matchId: t.matchId, lobbyAt: t.lobbyAt, manual: true, startedAt: now - Math.max(0, Number(action.at) || 0) * 1000 };
    case "set": {
      // "The in-game clock shows m:ss right now": keeps kills already marked.
      const at = Math.max(0, Math.min(7200, Number(action.at) || 0));
      return { ...t, manual: true, estimated: false, pausedAt: null, startedAt: now - at * 1000 };
    }
    case "pyro": {
      const base = t.startedAt ? t : { ...t, startedAt: now };
      return { ...base, pyro: Math.round(gameClock(base, now) ?? 0) };
    }
    case "unpyro":
      return { ...t, pyro: null };
    case "toggle":
      if (!t.startedAt) return { ...emptyTimer(), matchId: t.matchId, lobbyAt: t.lobbyAt, manual: true, startedAt: now };
      if (t.pausedAt) return { ...t, manual: true, startedAt: t.startedAt + (now - t.pausedAt), pausedAt: null };
      return { ...t, manual: true, pausedAt: now };
    case "reset":
      // Back to the game clock if Smitesource lists one; the next check re-syncs.
      return { ...emptyTimer(), matchId: null };
    case "nudge": {
      if (!t.startedAt) return t;
      const by = Math.max(-600, Math.min(600, Number(action.by) || 0));
      // Moving the clock forward means it started earlier.
      return { ...t, manual: true, startedAt: Math.min(t.pausedAt ?? now, t.startedAt - by * 1000) };
    }
    case "taken": {
      if (!["fury", "giant"].includes(action.key)) return t;
      const base = t.startedAt ? t : { ...t, startedAt: now };
      return { ...base, taken: { ...base.taken, [action.key]: Math.round(gameClock(base, now) ?? 0) } };
    }
    case "untake":
      if (!["fury", "giant"].includes(action.key)) return t;
      return { ...t, taken: { ...t.taken, [action.key]: null } };
    default:
      return clock == null ? emptyTimer() : t;
  }
}
