/**
 * 1.19: a manual match timer. Smitesource does not show the in-game clock or
 * objective kills, so you start it when the game clock reads 0:00 (button or
 * hotkey) and press "taken" when Gold Fury or Fire Giant dies. Spawn times are
 * defaults you can change in Settings, since patches move them.
 */

export const OBJECTIVES = [
  { key: "fury", label: "Gold Fury", first: "furyFirst", respawn: "furyRespawn" },
  { key: "giant", label: "Fire Giant", first: "giantFirst", respawn: "giantRespawn" },
];

export const TIMER_DEFAULTS = { timerAuto: true,  furyFirst: "300", furyRespawn: "300", giantFirst: "600", giantRespawn: "300", timerLead: "30" };

export function emptyTimer() {
  return { startedAt: null, pausedAt: null, taken: { fury: null, giant: null }, matchId: null, auto: false, manual: false };
}

/**
 * Keeps the timer on Smitesource's game clock for the live match: a new live
 * match starts it at the clock Smitesource lists (kills from the last game are
 * cleared), and the end of the match stops it. Once you start, pause or nudge
 * it yourself for this match, your clock wins.
 */
export function syncTimer(timer, live, now = Date.now()) {
  const t = { ...emptyTimer(), ...(timer || {}) };
  if (!live?.id) {
    // The live match ended: an auto-started timer stops with it.
    return t.matchId ? emptyTimer() : t;
  }
  const at = Date.parse(live.clockStart || "");
  if (t.matchId !== live.id) {
    if (!Number.isFinite(at) || at > now + 60_000) return { ...emptyTimer(), matchId: live.id };
    return { ...emptyTimer(), startedAt: Math.min(at, now), matchId: live.id, auto: true, exact: Boolean(live.exact) };
  }
  if (t.manual || !Number.isFinite(at)) return t;
  // Same match: follow a corrected clock from a later read.
  if (!t.startedAt || Math.abs(t.startedAt - at) > 1500) return { ...t, startedAt: Math.min(at, now), auto: true, exact: Boolean(live.exact) };
  return t;
}

/** Game clock in seconds, or null when the timer has not started. */
export function gameClock(timer, now = Date.now()) {
  if (!timer?.startedAt) return null;
  const end = timer.pausedAt ?? now;
  return Math.max(0, (end - timer.startedAt) / 1000);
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
    const at = Number.isFinite(taken) ? taken + respawn : first;
    return {
      key: o.key,
      label: o.label,
      at,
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
      return { ...emptyTimer(), matchId: t.matchId, manual: true, startedAt: now - Math.max(0, Number(action.at) || 0) * 1000 };
    case "toggle":
      if (!t.startedAt) return { ...emptyTimer(), matchId: t.matchId, manual: true, startedAt: now };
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
