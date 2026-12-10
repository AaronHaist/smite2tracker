import { currentStreak, goalProgress, TIER_GOALS, weekOf } from "./model.js";
import { GODS } from "./gods.js";
import { duoRecord, srBase, teammates, togetherWith } from "./stats.js";
import { RELEASE } from "./release.js";
import { autoTaken, emptyTimer, learnedOffset, OLD_TIMER_DEFAULTS, pregameSamples, syncTimer, TIMER_DEFAULTS, timerAction } from "./timer.js";
import { compareProfiles, everyoneIn, formOf, freshRank, isUuid, listingSummary, manualMatch, mergeTopGods, splitNames, metBefore, vsGods, normalizeListedMatch, normalizeLive, normalizeMatch, normalizeProfile, sessionOf, srMilestone } from "./model.js";

const PROFILE_TTL = 8_000;
const OTHER_PROFILE_TTL = 30 * 60_000;
const LIVE_MATCH_TTL = 8_000;
const SEARCH_TTL = 10 * 60_000;
// Between matches: 30 seconds (every check opens your whole profile page; fewer reads keep Cloudflare happy).
export const IDLE_CHECK_MS = 30_000;
export const LIVE_CHECK_MS = 10_000;
export const BACKGROUND_CHECK_MS = 60_000;
export const BLOCKED_BACKOFF_MS = [30_000, 60_000, 120_000, 240_000];
// Cloudflare's hard block on your connection: wait this long between tries.
export const HARD_BLOCK_MS = 30 * 60_000;
export const MANUAL_RETRY_MS = 5 * 60_000;
const DUO_PROFILE_TTL = 25_000;
/** Friends you tagged are checked one at a time, each about every 3 minutes. */
export const FRIEND_CHECK_MS = 3 * 60_000;
const FRIEND_LIMIT = 20;
const RECENT_LIMIT = 8;
const ERROR_LIMIT = 30;
export const BACKUP_KIND = "smite2tracker-backup";
/** What a backup holds: your settings and player, your game history, notes and your own boards. */
const BACKUP_BUCKETS = ["history", "notes", "matchNotes", "matchTags", "splits", "listings", "recent", "perPlayer"];
/** Tags you can put on your own matches (Matches tab). */
export const MATCH_TAGS = ["tilted", "build", "duo", "learning", "great", "throw"];
export const HOTKEYS = ["Ctrl+Shift+M", "Ctrl+Alt+M", "Alt+M", "Ctrl+Shift+L", "F9", "F10", ""];
export const UI_SCALES = ["auto", "1", "1.25", "1.5"];
export const NOTE_TAGS = ["good", "friend", "toxic", "troll", "trash", "smurf", "carry", "avoid"];
export const ACCENTS = ["teal", "blue", "purple", "pink", "red", "gold", "green"];
export const SOUNDS = ["windows", "chime", "horn", "ping", "custom", "none"];
export const SCOUT_COLUMNS = ["ongod", "rank", "season", "roles", "gods"];
export const TABS = ["lobby", "matches", "stats", "friends"];
export const VIEWS = ["scout", "picks", "board"];
/** Things a hotkey can do, besides the mini window (which keeps its own `hotkey` setting). */
export const HOTKEY_ACTIONS = ["show", "lobby", "scout", "picks", "board", "matches", "stats", "banshot", "timer", "fury", "giant", "streamer", "overlay"];
export const DEFAULT_HOTKEYS = { banshot: "Ctrl+Shift+B" };
const ACCEL = /^((Ctrl|Alt|Shift|Super)\+){0,3}([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Num[0-9]|Space|Tab|Insert|Home|End|PageUp|PageDown|Up|Down|Left|Right|Delete|Backspace|Plus|-|=|\[|\]|;|'|,|\.|\/|`|\\)$/;
export function validAccelerator(v) {
  if (v === "") return true;
  if (typeof v !== "string" || !ACCEL.test(v)) return false;
  // A bare letter or digit would fire while you type in chat.
  return /^(Ctrl|Alt|Super)\+/.test(v) || /^(Shift\+)?F\d+$/.test(v) || /\+.*\+/.test(v);
}
const permutation = (all) => (v) => {
  const list = v.split(",");
  return list.length === all.length && all.every((x) => list.includes(x));
};
const secondsSetting = (v) => /^\d{1,4}$/.test(v) && Number(v) >= 30 && Number(v) <= 1800;
export const DEFAULT_SETTINGS = {
  notify: true,
  hotkey: "Ctrl+Shift+M",
  uiScale: "auto",
  autoUpdate: false,
  beta: false,
  streakAlert: "3",
  accent: "teal",
  density: "comfy",
  scoutHide: "",
  sound: "windows",
  soundName: "",
  startWithWindows: false,
  avoidAlert: true,
  friendAlert: true,
  // A notification when a friend on the watch list goes into a match (the Friends page still shows it when off).
  friendLiveAlert: true,
  miniOpacity: "100",
  recap: true,
  // A notification for a new rank tier or a new season peak.
  srAlert: true,
  // The full-screen rank up / rank down sound, and its volume (0 to 100, low by default).
  rankSound: true,
  rankVolume: "25",
  // An evening notification with the day's record, from this hour on ("off" for none).
  dailySummary: "off",
  rankedOnly: false,
  friendWatch: false,
  // Friends whose "in a match" alert is off (the bell on the Friends page).
  friendMuted: [],
  // Pinned players (like tags: on that player in every match, until unpinned).
  pins: [],
  customTags: [],
  seenVersion: "",
  streamer: false,
  timerVoice: "voice",
  ...TIMER_DEFAULTS,
  background: "none",
  backgroundGod: "",
  backgroundName: "",
  backgroundDim: "75",
  favGods: "",
  startTab: "lobby",
  tabOrder: TABS.join(","),
  startView: "auto",
  viewOrder: VIEWS.join(","),
  font: "default",
  textSize: "1",
  hotkeys: { ...DEFAULT_HOTKEYS },
};
const ALLOWED = {
  hotkey: HOTKEYS,
  uiScale: UI_SCALES,
  streakAlert: ["off", "2", "3", "4", "5"],
  dailySummary: ["off", "18", "19", "20", "21", "22", "23"],
  accent: ACCENTS,
  density: ["comfy", "compact"],
  sound: SOUNDS,
  timerVoice: ["voice", "sound", "off"],
  timerLead: ["0", "15", "30", "45", "60"],
  background: ["none", "custom", "god"],
  backgroundDim: ["40", "50", "60", "70", "75", "80", "85", "90"],
  startTab: TABS,
  startView: ["auto", ...VIEWS],
  font: ["default", "inter", "readable", "system"],
  textSize: ["0.9", "1", "1.1", "1.2", "1.3"],
  miniOpacity: ["100", "90", "80", "70", "60", "50"],
};
const GOD_NAMES = new Set(GODS.map((g) => g.name));
/** Values that are free text but still checked. */
const CHECK = {
  rankVolume: (v) => /^\d{1,3}$/.test(v) && Number(v) <= 100,
  scoutHide: (v) => v === "" || v.split(",").every((c) => SCOUT_COLUMNS.includes(c)),
  soundName: (v) => v.length <= 80,
  backgroundName: (v) => v.length <= 80,
  backgroundGod: (v) => v === "" || GOD_NAMES.has(v),
  favGods: (v) => v === "" || (v.split(",").length <= 30 && v.split(",").every((g) => GOD_NAMES.has(g))),
  tabOrder: permutation(TABS),
  viewOrder: permutation(VIEWS),
  furyFirst: secondsSetting,
  furyRespawn: secondsSetting,
  giantFirst: secondsSetting,
  giantRespawn: secondsSetting,
  seenVersion: (v) => v.length <= 12,
  customTags: (v) => validCustomTags(v),
  friendMuted: (v) => Array.isArray(v) && v.length <= 50 && v.every((id) => isUuid(id)),
  pins: (v) => Array.isArray(v) && v.length <= 200 && v.every((id) => isUuid(id)),
  hotkeys: (v) => v && !Array.isArray(v) && Object.entries(v).every(([k, a]) => HOTKEY_ACTIONS.includes(k) && validAccelerator(a)),
};

/** Your own tags: up to 8, each a short label with an optional emoji. */
export function validCustomTags(v) {
  if (!Array.isArray(v) || v.length > 8) return false;
  const ids = new Set();
  for (const t of v) {
    if (!t || typeof t !== "object") return false;
    if (typeof t.id !== "string" || !/^c[a-z0-9]{1,12}$/.test(t.id) || ids.has(t.id)) return false;
    if (typeof t.label !== "string" || !t.label.trim() || t.label.length > 20) return false;
    if (t.icon != null && (typeof t.icon !== "string" || [...t.icon].length > 4)) return false;
    ids.add(t.id);
  }
  return true;
}

/**
 * Keeps one player's lobby up to date. `transport` opens public pages:
 *   readProfile(id) -> { ok, blocked, header, stats, matches, live }
 *   readMatch(id)   -> { ok, blocked, summary, board }
 *   searchPlayers(q)-> { blocked, rows }
 */
export class Scout {
  constructor({ transport, store, now = () => Date.now(), onChange = () => {} }) {
    this.transport = transport;
    this.store = store;
    this.now = now;
    this.onChange = onChange;
    this.inflight = new Map();
    this.refreshing = null;
    this.checkTimer = null;
    this.version = 0;
    this.errors = [];
    this.friendTimer = null;
    this.friendIndex = 0;
    this.loadState();
  }

  /** Reads the saved state (at start, and after a backup is restored). */
  loadState() {
    const store = this.store;
    const saved = store.data.state;
    this.state = saved?.player
      ? { ...saved, status: { checking: false, checkedAt: saved.status?.checkedAt || null, error: null, blocked: false } }
      : emptyState();
    const savedSettings = { ...(saved?.settings || {}) };
    // 1.25 corrected the spawn times; values still at the old defaults move to the new ones.
    for (const [key, old] of Object.entries(OLD_TIMER_DEFAULTS)) if (savedSettings[key] === old) delete savedSettings[key];
    this.state.settings = { ...DEFAULT_SETTINGS, ...savedSettings };
    this.state.settings.hotkeys = { ...DEFAULT_HOTKEYS, ...(this.state.settings.hotkeys || {}) };
    // 1.32 added the Friends tab: a tab order saved before then gets it at the end.
    const order = String(this.state.settings.tabOrder || "").split(",").filter((t) => TABS.includes(t));
    for (const t of TABS) if (!order.includes(t)) order.push(t);
    this.state.settings.tabOrder = [...new Set(order)].join(",");
    if (!this.state.timer) this.state.timer = emptyTimer();
    // Who was in a match last time the app ran is old news: the watch list checks again.
    this.state.friendsLive = [];
    // A "load older games" run that the app closed in the middle of is over.
    if (this.state.older?.running) this.state.older = { ...this.state.older, running: false, finished: true };
    store.setOwner?.(this.state.player?.id);
    this.weekStamp = null;
    this.vsStamp = null;
  }

  snapshot() {
    return {
      ...this.state,
      notes: this.notes(),
      matchNotes: this.matchNotes(),
      matchTags: this.matchTags(),
      splits: this.splits(),
      vsGods: this.vsGodsCached(),
      listings: this.listingStats(),
      pregame: { seconds: this.pregameOffset(), source: learnedOffset(this.state.timerSamples) != null ? "sync" : learnedOffset(pregameSamples(this.state.matches)) != null ? "matches" : "default" },
      week: this.weekCached(),
      yourGods: this.yourGodsCached(),
      srBase: this.srBaseValue,
      streak: currentStreak(this.scoped(this.state.matches), this.now()),
      session: this.state.settings?.rankedOnly ? sessionOf(this.scoped(this.state.matches), this.now()) : this.state.session,
      goal: goalProgress(this.state.settings?.goal, this.state.profile?.sr),
      tiers: TIER_GOALS,
      recent: this.recent(),
      version: this.version,
    };
  }

  /** Every listed game seen on your profile, kept so a week can be summed up. */
  keepHistory(rows) {
    let added = false;
    for (const row of rows || []) {
      if (!row?.id || typeof row.won !== "boolean") continue;
      const had = this.store.get("history", row.id);
      if (had) {
        // Smitesource often adds the SR change minutes after the game: fill in what was missing.
        const old = had.value || {};
        const fill = {};
        for (const key of ["delta", "srStart", "srEnd", "duration", "damage", "mitigated", "gold", "wards", "role", "aspect", "patch"]) {
          if ((old[key] == null || old[key] === "") && row[key] != null && row[key] !== "") fill[key] = row[key];
        }
        if (!Object.keys(fill).length) continue;
        this.store.put("history", row.id, { ...old, ...fill }, had.at);
      } else {
        this.store.put("history", row.id, row, Date.parse(row.start || "") || this.now());
      }
      added = true;
    }
    const all = Object.entries(this.store.data.history || {});
    if (all.length > 800) {
      all.sort((a, b) => b[1].at - a[1].at);
      this.store.data.history = Object.fromEntries(all.slice(0, 800));
    }
    if (added) this.weekStamp = null;
  }

  weekCached() {
    const day = Math.floor(this.now() / 3_600_000);
    const stamp = `${this.state.player?.id}:${Object.keys(this.store.data.history || {}).length}:${day}:${Boolean(this.state.settings?.rankedOnly)}`;
    if (this.weekStamp !== stamp) {
      this.weekStamp = stamp;
      const mine = Object.values(this.store.data.history || {})
        .map((e) => e.value)
        .filter((r) => !r.player || r.player === this.state.player?.id);
      this.weekValue = weekOf(this.scoped(mine), this.now());
      this.srBaseValue = srBase(mine);
    }
    return this.weekValue;
  }

  /**
   * Every god you have saved games on (not just the profile's top 5), for
   * Picks. The profile's season numbers win where they list more games.
   */
  yourGodsCached() {
    const stamp = `${this.state.player?.id}:${Object.keys(this.store.data.history || {}).length}:${this.version >> 6}`;
    if (this.godsStamp === stamp) return this.godsValue;
    this.godsStamp = stamp;
    const byName = new Map();
    const key = (n) => String(n || "").toLowerCase().replace(/[^a-z]/g, "");
    for (const r of this.history()) {
      if (!r?.god || typeof r.won !== "boolean") continue;
      const row = byName.get(key(r.god)) || { name: r.god, icon: r.godIcon || null, games: 0, wins: 0, k: 0, d: 0, a: 0 };
      row.games += 1;
      row.wins += r.won ? 1 : 0;
      row.k += r.kills || 0;
      row.d += r.deaths || 0;
      row.a += r.assists || 0;
      if (!row.icon && r.godIcon) row.icon = r.godIcon;
      byName.set(key(r.god), row);
    }
    for (const g of this.state.profile?.topGods || []) {
      const had = byName.get(key(g.name));
      if (!had || (g.games || 0) > had.games) byName.set(key(g.name), { name: g.name, icon: g.icon || had?.icon || null, games: g.games || 0, wins: g.wins ?? Math.round((g.winRate || 0) * (g.games || 0)), kda: g.kda });
    }
    this.godsValue = [...byName.values()]
      .map(({ k, d, a, ...g }) => ({ ...g, winRate: g.games ? g.wins / g.games : null, kda: g.kda ?? (k == null ? null : d ? (k + a) / d : k + a) }))
      .sort((a, b) => b.games - a.games);
    return this.godsValue;
  }

  /** Settings › "Ranked games only": the session, week and streak leave out casual modes. */
  scoped(rows) {
    if (!this.state.settings?.rankedOnly) return rows || [];
    return (rows || []).filter((r) => /ranked/i.test(`${r?.mode || ""} ${r?.queue || ""}`));
  }

  /** Teammates you share the most saved games with. */
  teammates() {
    return teammates(this.state.player?.id, Object.values(this.store.data.matches || {}).map((e) => e.value));
  }

  olderLeft() {
    return this.history().filter((x) => isUuid(x.id) && !this.store.get("matches", x.id) && !this.failedBackfill?.has(x.id)).length;
  }

  /**
   * Opens boards for older saved games (one at a time), so "played before",
   * your record against gods and best teammates reach further back.
   */
  loadOlder(count = 10) {
    if (this.olderRunning) return { ok: true, running: true, ...this.state.older };
    const todo = this.history()
      .filter((r) => isUuid(r.id) && !this.store.get("matches", r.id) && !this.failedBackfill?.has(r.id))
      .slice(0, Math.max(1, Math.min(50, Number(count) || 10)));
    if (!todo.length) {
      this.changed({ older: { done: 0, total: 0, left: 0, finished: true } });
      return { ok: true, total: 0 };
    }
    this.olderRunning = true;
    let done = 0;
    this.changed({ older: { done, total: todo.length, running: true } });
    (async () => {
      let blocked = false;
      for (const r of todo) {
        const res = await this.match(r.id).catch(() => null);
        // Cloudflare stopping the page says nothing about the game: stop, and leave the rest to try again later.
        if (res?.blocked) {
          blocked = true;
          break;
        }
        if (!res?.ok) (this.failedBackfill ||= new Set()).add(r.id);
        done += 1;
        this.changed({ older: { done, total: todo.length, running: done < todo.length } });
      }
      this.olderRunning = false;
      this.changed({ older: { done, total: todo.length, running: false, finished: true, blocked, left: this.olderLeft() } });
    })();
    return { ok: true, total: todo.length };
  }

  /** Every saved game of yours, newest first (up to 800), for filters, mastery and CSV. */
  history() {
    const id = this.state.player?.id;
    const byId = new Map();
    for (const e of Object.values(this.store.data.history || {})) {
      const r = e.value;
      if (!r?.id || (r.player && r.player !== id)) continue;
      byId.set(r.id, r);
    }
    // The profile's current list wins: it can carry an SR change added later.
    for (const r of this.state.matches || []) if (r?.id) byId.set(r.id, { ...r, player: id });
    const notes = this.store.data.matchNotes || {};
    return [...byId.values()]
      .map((r) => (notes[r.id] ? { ...r, note: notes[r.id].value } : r))
      .sort((a, b) => Date.parse(b.start || "") - Date.parse(a.start || ""));
  }

  /** Match timer buttons and hotkeys. */
  timer(action) {
    const before = this.state.timer;
    const next = timerAction(before, action, this.now());
    const patch = { timer: next };
    // A sync during a live match measures how far Smitesource's clock runs ahead of the game's.
    if (action?.type === "set" && Number.isFinite(before?.lobbyAt) && before?.matchId) {
      const gap = (this.now() - before.lobbyAt) / 1000 - Math.max(0, Number(action.at) || 0);
      if (gap >= 0 && gap <= 900) patch.timerSamples = [...(this.state.timerSamples || []), Math.round(gap)].slice(-7);
    }
    this.changed(patch);
    return this.snapshot();
  }

  /** Your record against enemy gods, recomputed only when the boards on disk change. */
  vsGodsCached() {
    const matches = this.store.data.matches || {};
    const stamp = `${this.state.player?.id}:${Object.keys(matches).length}`;
    if (this.vsStamp !== stamp) {
      this.vsStamp = stamp;
      this.vsValue = vsGods(this.state.player?.id, Object.values(matches).map((e) => e.value));
    }
    return this.vsValue;
  }

  /* ---------- your notes on other players ---------- */

  notes() {
    const out = {};
    for (const [id, entry] of Object.entries(this.store.data.notes || {})) out[id] = entry.value;
    return out;
  }

  setNote(id, { name, note, tags } = {}) {
    if (!isUuid(id)) return { ok: false, reason: "That is not a public player page." };
    const text = String(note || "").slice(0, 500).trim();
    const custom = new Set((this.state.settings?.customTags || []).map((t) => t.id));
    const list = [...new Set((Array.isArray(tags) ? tags : []).filter((t) => NOTE_TAGS.includes(t) || custom.has(t)))];
    if (!this.store.data.notes) this.store.data.notes = {};
    if (!text && !list.length) {
      delete this.store.data.notes[id];
      this.store.save("notes");
    } else {
      this.store.put("notes", id, { name: String(name || "").slice(0, 60) || null, note: text, tags: list }, this.now());
    }
    this.version += 1;
    this.onChange(this.snapshot());
    return { ok: true, notes: this.notes() };
  }

  /** Your tags on your matches ("tilted", "new build"). */
  matchTags() {
    const out = {};
    for (const [id, entry] of Object.entries(this.store.data.matchTags || {})) if (entry?.value?.length) out[id] = entry.value;
    return out;
  }

  setMatchTags(id, tags) {
    const key = String(id || "");
    if (!isUuid(key)) return { ok: false, reason: "That is not a public match page." };
    const list = [...new Set((Array.isArray(tags) ? tags : []).filter((t) => MATCH_TAGS.includes(t)))];
    if (!this.store.data.matchTags) this.store.data.matchTags = {};
    if (!list.length) {
      delete this.store.data.matchTags[key];
      this.store.save("matchTags");
    } else {
      this.store.put("matchTags", key, list, this.now());
    }
    this.version += 1;
    this.onChange(this.snapshot());
    return { ok: true, matchTags: this.matchTags() };
  }

  /**
   * Your saved games whose god, note, tags or (from saved boards) any
   * player's name matches the text.
   */
  searchHistory(q) {
    const text = String(q || "").trim().toLowerCase();
    if (text.length < 2) return { ok: true, ids: null };
    const notes = this.store.data.matchNotes || {};
    const tags = this.store.data.matchTags || {};
    const boards = this.store.data.matches || {};
    const ids = [];
    for (const r of this.history()) {
      if (!r?.id) continue;
      const board = boards[r.id]?.value;
      const names = board ? [...(board.order || []), ...(board.chaos || [])].map((p) => p.name || "") : [];
      const hay = [r.god, r.mode, r.role, notes[r.id]?.value, ...(tags[r.id]?.value || []), ...names].join("\n").toLowerCase();
      if (hay.includes(text)) ids.push(r.id);
    }
    return { ok: true, ids };
  }

  /** Each season split you were seen in, newest first: rank, peak, record and top gods. */
  splits() {
    const id = this.state.player?.id;
    return Object.entries(this.store.data.splits || {})
      .filter(([k]) => k.startsWith(`${id}:`))
      .map(([, e]) => ({ ...e.value, at: e.at }))
      .sort((a, b) => b.at - a.at);
  }

  /** Remembers this split's numbers, so they are still here after the split ends. */
  keepSplit(profile) {
    const id = this.state.player?.id;
    if (!id || !profile?.split) return;
    const value = {
      split: profile.split,
      sr: profile.sr ?? null,
      tier: profile.tier || null,
      peakSr: profile.peakSr ?? null,
      peakTier: profile.peakTier || null,
      games: profile.games ?? null,
      wins: profile.wins ?? null,
      losses: profile.losses ?? null,
      winRate: profile.winRate ?? null,
      kda: profile.kda ?? null,
      topGods: (profile.topGods || []).slice(0, 3).map((g) => ({ name: g.name, games: g.games, winRate: g.winRate })),
    };
    const k = `${id}:${profile.split}`;
    const old = this.store.get("splits", k)?.value;
    if (old && JSON.stringify(old) === JSON.stringify(value)) return;
    this.store.put("splits", k, value, this.now());
  }

  /** Your own notes on your matches ("bad jungle", "threw at Fire Giant"). */
  matchNotes() {
    const out = {};
    for (const [id, entry] of Object.entries(this.store.data.matchNotes || {})) out[id] = entry.value;
    return out;
  }

  setMatchNote(id, text) {
    const key = String(id || "");
    if (!isUuid(key)) return { ok: false, reason: "That is not a public match page." };
    const note = String(text || "").slice(0, 300).trim();
    if (!this.store.data.matchNotes) this.store.data.matchNotes = {};
    if (!note) {
      delete this.store.data.matchNotes[key];
      this.store.save("matchNotes");
    } else {
      this.store.put("matchNotes", key, note, this.now());
    }
    this.version += 1;
    this.onChange(this.snapshot());
    return { ok: true, matchNotes: this.matchNotes() };
  }

  changed(patch) {
    this.state = { ...this.state, ...patch };
    this.version += 1;
    const { status, ...rest } = this.state;
    this.store.setState({ ...rest, status: { checkedAt: status.checkedAt } });
    this.onChange(this.snapshot());
  }

  status(patch) {
    if (patch?.error && patch.error !== this.state.status?.error) {
      this.errors.push({ at: new Date(this.now()).toISOString(), error: String(patch.error).slice(0, 300), blocked: Boolean(patch.blocked) });
      if (this.errors.length > ERROR_LIMIT) this.errors.shift();
    }
    this.changed({ status: { ...this.state.status, ...patch } });
  }

  /* ---------- your data: backup, restore, cache, debug ---------- */

  /** Everything worth keeping, as one JSON object you can save to a file. */
  backup() {
    const data = this.store.data;
    const { status, lobby, live, ...state } = this.state;
    const own = {};
    for (const [id, entry] of Object.entries(data.matches || {})) {
      const v = entry?.value;
      if (v?.complete && this.state.player?.id && [...(v.order || []), ...(v.chaos || [])].some((p) => p.profileId === this.state.player.id)) own[id] = entry;
    }
    const out = { kind: BACKUP_KIND, release: RELEASE, at: new Date(this.now()).toISOString(), state, matches: own };
    for (const bucket of BACKUP_BUCKETS) out[bucket] = data[bucket] || {};
    return out;
  }

  /** Puts a backup back. Notes, history and boards merge with what is here; settings and player come from the backup. */
  restore(input) {
    if (!input || typeof input !== "object" || input.kind !== BACKUP_KIND || !input.state || typeof input.state !== "object") {
      return { ok: false, reason: "That file is not a Smite 2 Tracker backup." };
    }
    const data = this.store.data;
    let count = 0;
    for (const bucket of [...BACKUP_BUCKETS, "matches"]) {
      const incoming = input[bucket];
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) continue;
      if (!data[bucket]) data[bucket] = {};
      for (const [key, entry] of Object.entries(incoming)) {
        if (!entry || typeof entry !== "object" || !("value" in entry)) continue;
        const here = data[bucket][key];
        // Your newer copy wins; anything missing comes from the backup.
        if (!here || !(here.at >= entry.at)) {
          data[bucket][key] = { at: Number(entry.at) || this.now(), value: entry.value };
          count += 1;
        }
      }
    }
    const { settings, ...rest } = input.state;
    data.state = { ...(data.state || {}), ...rest, settings: { ...(data.state?.settings || {}), ...(settings || {}) }, lobby: null, live: null };
    this.store.trim?.();
    this.store.save();
    this.loadState();
    // Settings from the backup still go through the same checks as any other change.
    this.setSettings(settings || {});
    this.version += 1;
    this.onChange(this.snapshot());
    if (this.state.player) this.refresh().catch(() => {});
    return { ok: true, restored: count, snapshot: this.snapshot() };
  }

  /** Drops other players' saved pages (profiles, searches, boards you were not in). Your own data stays. */
  clearCache() {
    const data = this.store.data;
    const you = this.state.player?.id;
    let removed = Object.keys(data.profiles || {}).length + Object.keys(data.searches || {}).length;
    data.profiles = {};
    data.searches = {};
    for (const [id, entry] of Object.entries(data.matches || {})) {
      const v = entry?.value;
      const mine = you && v && [...(v.order || []), ...(v.chaos || [])].some((p) => p.profileId === you);
      if (!mine) {
        delete data.matches[id];
        removed += 1;
      }
    }
    this.store.save();
    this.version += 1;
    this.onChange(this.snapshot());
    return { ok: true, removed };
  }

  /** A short text to paste into a bug report. Player names are left out. */
  debugInfo(extra = {}) {
    const data = this.store.data;
    const count = (b) => Object.keys(data[b] || {}).length;
    const { duo, goal, backgroundName, soundName, customTags, ...settings } = this.state.settings || {};
    const lines = [
      `Smite 2 Tracker ${RELEASE}`,
      ...Object.entries(extra).map(([k, v]) => `${k}: ${v}`),
      `Watching a player: ${this.state.player ? "yes" : "no"} · duo: ${duo ? "yes" : "no"}`,
      `Lobby: ${this.state.lobby?.kind || "none"}${this.state.lobby?.match ? (this.state.lobby.match.live ? " (live)" : "") : ""}`,
      `Last check: ${this.state.status?.checkedAt || "never"}${this.state.status?.blocked ? " · blocked by Cloudflare" : ""}`,
      `Saved: ${count("history")} games, ${count("matches")} boards, ${count("profiles")} profiles, ${count("notes")} notes, ${count("matchNotes")} match notes`,
      `Store recovered from backup this run: ${this.store.recovered ? "yes" : "no"}`,
      `Settings: ${JSON.stringify({ ...settings, customTags: (customTags || []).length })}`,
      "Recent problems:",
      ...(this.errors.length ? this.errors.slice(-10).map((e) => `  ${e.at} ${e.blocked ? "[blocked] " : ""}${e.error}`) : ["  none"]),
    ];
    return { ok: true, text: lines.join("\n") };
  }

  /* ---------- players you opened lately (shown under the search box) ---------- */

  recent() {
    return Object.entries(this.store.data.recent || {})
      .map(([id, e]) => ({ id, name: e.value?.name || null, at: e.at }))
      .sort((a, b) => b.at - a.at)
      .slice(0, RECENT_LIMIT);
  }

  addRecent({ id, name } = {}) {
    if (!isUuid(id) || id === this.state.player?.id) return { ok: false };
    this.store.put("recent", id, { name: String(name || "").slice(0, 60) || null }, this.now());
    const all = Object.entries(this.store.data.recent || {}).sort((a, b) => b[1].at - a[1].at);
    if (all.length > RECENT_LIMIT) this.store.data.recent = Object.fromEntries(all.slice(0, RECENT_LIMIT));
    this.version += 1;
    this.onChange(this.snapshot());
    return { ok: true, recent: this.recent() };
  }

  /* ---------- friends watch list: players you tagged Friend ---------- */

  friends() {
    return Object.entries(this.store.data.notes || {})
      .filter(([id, e]) => id !== this.state.player?.id && e?.value?.tags?.includes("friend"))
      .map(([id, e]) => ({ id, name: e.value.name || null }))
      .slice(0, FRIEND_LIMIT);
  }

  /** Checks the next friend's public profile. Returns the friend if they just went into a live match. */
  async checkFriend() {
    if (!this.state.settings?.friendWatch || this.hardBlocked()) return null;
    // Your own live match comes first: its lobby uses the same page windows.
    // Friends in that match show as in a match from its roster, without an alert (you are with them).
    if (this.state.lobby?.kind === "live") {
      this.syncLobbyFriends();
      return null;
    }
    const list = this.friends();
    if (!list.length) {
      if (this.state.friendsLive.length) this.changed({ friendsLive: [] });
      return null;
    }
    const friend = list[this.friendIndex % list.length];
    this.friendIndex += 1;
    const read = await this.profile(friend.id, 60_000, { live: true }).catch(() => null);
    const found = this.applyFriendRead(friend, read);
    // A friend whose bell is off still shows on the page, without the alert.
    return found && !(this.state.settings?.friendMuted || []).includes(found.id) ? found : null;
  }

  /** Friends listed in your own live match, as "in a match" entries. */
  lobbyFriends() {
    const lobby = this.state.lobby;
    const match = lobby?.kind === "live" ? lobby.match : null;
    if (!match?.id) return [];
    // everyoneIn includes the roster-pending list (ten names, no teams yet).
    const players = everyoneIn(match);
    const was = this.state.friendsLive || [];
    return this.friends()
      .map((f) => {
        const p = players.find((x) => x.profileId === f.id);
        if (!p) return null;
        const old = was.find((x) => x.id === f.id && x.matchId === match.id);
        return { id: f.id, name: p.name || f.name, matchId: match.id, god: p.god || null, since: old?.since || match.start || new Date(this.now()).toISOString(), withYou: true };
      })
      .filter(Boolean);
  }

  /** Puts the friends in your live match into "who is in a match". */
  syncLobbyFriends() {
    if (!this.state.settings?.friendWatch) return;
    const mine = this.lobbyFriends();
    // A friend shown from your match drops off once that match is over (their own profile read takes over).
    const rest = (this.state.friendsLive || []).filter((f) => !mine.some((m) => m.id === f.id) && !f.withYou);
    const next = [...rest, ...mine];
    if (JSON.stringify(next) !== JSON.stringify(this.state.friendsLive)) this.changed({ friendsLive: next });
  }

  /** Puts one friend's profile read into "who is in a match". Returns them if their match is new. */
  applyFriendRead(friend, read) {
    if (!read?.ok) return null;
    const list = this.friends();
    const was = this.state.friendsLive.find((f) => f.id === friend.id) || null;
    const others = this.state.friendsLive.filter((f) => f.id !== friend.id && list.some((x) => x.id === f.id));
    // A LIVE state that started long ago is a badge left over from a finished game (no match runs past ~70 minutes).
    const started = Date.parse(read.live?.startedAt || "");
    const leftOver = Number.isFinite(started) && this.now() - started > FRIEND_LIVE_MAX_MS;
    if (read.live?.id && !leftOver) {
      const entry = { id: friend.id, name: read.profile?.name || friend.name, matchId: read.live.id, god: read.live.god || null, since: was?.matchId === read.live.id ? was.since : new Date(this.now()).toISOString() };
      this.changed({ friendsLive: [...others, entry] });
      return was?.matchId === read.live.id ? null : entry;
    }
    if (was) this.changed({ friendsLive: others });
    return null;
  }

  /** The Friends page "Check now": every friend, three at a time (the page windows' limit). */
  async checkAllFriends() {
    if (this.state.lobby?.kind === "live") return { ok: false, reason: "Friends are checked after your own match, so its lobby loads first." };
    const list = this.friends();
    let next = 0;
    const work = async () => {
      while (next < list.length) {
        const friend = list[next++];
        const read = await this.profile(friend.id, 30_000, { live: true }).catch(() => null);
        // A match found by Check now alerts too (otherwise the regular check sees it as old news).
        const found = this.applyFriendRead(friend, read);
        if (found && !(this.state.settings?.friendMuted || []).includes(found.id)) this.onFriendLive?.(found);
      }
    };
    await Promise.all([work(), work(), work()]);
    return { ok: true, friends: this.friendsPage() };
  }

  /** Everything the Friends page shows, from saved pages only (no new reads). */
  friendsPage() {
    const you = this.state.player?.id;
    const muted = new Set(this.state.settings?.friendMuted || []);
    const boards = Object.values(this.store.data.matches || {}).map((e) => e?.value);
    const mine = this.lobbyFriends();
    return this.friends()
      .map((f) => {
        const hit = this.store.get("profiles", f.id);
        const p = hit?.value?.profile || null;
        const games = (hit?.value?.matches || []).filter((m) => Number.isFinite(Date.parse(m?.start || "")));
        const session = sessionOf(games, this.now());
        const live = mine.find((x) => x.id === f.id) || this.state.friendsLive.find((x) => x.id === f.id) || null;
        return {
          id: f.id,
          name: p?.name || f.name,
          avatar: p?.avatar || null,
          tier: p?.tier || null,
          sr: p?.sr ?? null,
          winRate: p?.winRate ?? null,
          today: session?.current ? { games: session.games, wins: session.wins, losses: session.losses, delta: session.delta } : null,
          form: games.slice(0, 5).map((m) => ({ id: m.id, won: m.won, god: m.god })),
          lastPlayed: live?.since || games[0]?.start || null,
          checkedAt: hit ? new Date(hit.at).toISOString() : null,
          live,
          muted: muted.has(f.id),
          together: togetherWith(you, f.id, boards),
        };
      })
      .sort((a, b) => Boolean(b.live) - Boolean(a.live) || (Date.parse(b.lastPlayed || "") || 0) - (Date.parse(a.lastPlayed || "") || 0));
  }

  /** Adds or removes the Friend tag, keeping the rest of the note. */
  setFriend(id, { name, friend = true } = {}) {
    if (!isUuid(id)) return { ok: false, reason: "That is not a public player page." };
    if (id === this.state.player?.id) return { ok: false, reason: "That is you." };
    const old = this.store.get("notes", id)?.value || {};
    const tags = new Set(old.tags || []);
    if (friend) tags.add("friend");
    else tags.delete("friend");
    if (friend && !old.tags?.includes("friend") && this.friends().length >= FRIEND_LIMIT) {
      return { ok: false, reason: `The watch list holds ${FRIEND_LIMIT} friends. Remove one first.` };
    }
    this.setNote(id, { name: old.name || name, note: old.note || "", tags: [...tags] });
    if (!friend) {
      const muted = this.state.settings?.friendMuted || [];
      if (muted.includes(id)) this.setSettings({ friendMuted: muted.filter((x) => x !== id) });
      if (this.state.friendsLive.some((f) => f.id === id)) this.changed({ friendsLive: this.state.friendsLive.filter((f) => f.id !== id) });
    }
    return { ok: true, friends: this.friendsPage() };
  }

  /**
   * After a match: thumbs up tags a player Good teammate, thumbs down tags
   * them Avoid, and no rating takes both off. The rest of the note stays.
   */
  rateTeammate(id, { name, rating = null } = {}) {
    if (!isUuid(id)) return { ok: false, reason: "That is not a public player page." };
    if (id === this.state.player?.id) return { ok: false, reason: "That is you." };
    const old = this.store.get("notes", id)?.value || {};
    const tags = new Set(old.tags || []);
    tags.delete("good");
    tags.delete("avoid");
    if (rating === "up") tags.add("good");
    if (rating === "down") tags.add("avoid");
    return this.setNote(id, { name: old.name || name, note: old.note || "", tags: [...tags] });
  }

  /**
   * The evening summary: once a day, from the hour set in Settings, if you
   * played today. Returns the text to show, or null.
   */
  dailySummary(now = this.now()) {
    const hour = Number(this.state.settings?.dailySummary);
    if (!Number.isFinite(hour)) return null;
    const at = new Date(now);
    if (at.getHours() < hour) return null;
    const day = `${at.getFullYear()}-${at.getMonth() + 1}-${at.getDate()}`;
    if (this.state.dailySent === day) return null;
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const today = this.history().filter((r) => Date.parse(r.start || "") >= start.getTime() && typeof r.won === "boolean");
    if (!today.length) return null;
    this.changed({ dailySent: day });
    const wins = today.filter((r) => r.won).length;
    const deltas = today.map((r) => r.delta).filter(Number.isFinite);
    const delta = deltas.length ? deltas.reduce((a, b) => a + b, 0) : null;
    const sign = (n) => (n > 0 ? `+${n}` : `${n}`);
    return {
      title: `Today: ${wins} ${wins === 1 ? "win" : "wins"}, ${today.length - wins} ${today.length - wins === 1 ? "loss" : "losses"}${delta != null ? `, ${sign(delta)} SR` : ""}`,
      body: `${today.length} ${today.length === 1 ? "game" : "games"} played. Open the app for your session.`,
      games: today.length,
      wins,
      delta,
    };
  }

  /** The bell: turns one friend's "in a match" alert off or on. */
  muteFriend(id, muted) {
    if (!isUuid(id)) return { ok: false, reason: "That is not a public player page." };
    const list = new Set(this.state.settings?.friendMuted || []);
    if (muted) list.add(id);
    else list.delete(id);
    this.setSettings({ friendMuted: [...list] });
    return { ok: true, friends: this.friendsPage() };
  }

  /** Spreads the friend checks out: with N friends, one every 3 minutes / N (at least 20 seconds). */
  startFriends(onLive = () => {}) {
    this.stopFriends();
    this.onFriendLive = onLive;
    const tick = async () => {
      const found = await this.checkFriend().catch(() => null);
      if (found) onLive(found);
      const n = Math.max(1, this.friends().length);
      this.friendTimer = setTimeout(tick, Math.max(60_000, FRIEND_CHECK_MS / n));
      this.friendTimer.unref?.();
    };
    this.friendTimer = setTimeout(tick, 30_000);
    this.friendTimer.unref?.();
  }

  stopFriends() {
    if (this.friendTimer) clearTimeout(this.friendTimer);
    this.friendTimer = null;
  }

  once(key, task) {
    if (this.inflight.has(key)) return this.inflight.get(key);
    const run = Promise.resolve()
      .then(task)
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, run);
    return run;
  }

  /* ---------- reads with caching ---------- */

  async profile(id, ttl = PROFILE_TTL, { live: withLive = true } = {}) {
    if (!isUuid(id)) return { ok: false, reason: "That is not a public player page." };
    const hit = this.store.get("profiles", id);
    // A lobby read skips the live state, so it does not count for your own or your duo's check.
    const usable = hit && (!withLive || hit.value.liveRead !== false);
    if (usable && this.now() - hit.at < ttl) return { ok: true, cached: true, ...hit.value };
    return this.once(`p:${id}:${withLive ? "live" : "lobby"}`, async () => {
      const page = await this.siteRead(() => this.transport.readProfile(id, { live: withLive }), { ok: false });
      if (!page?.ok) {
        if (hit) return { ok: true, cached: true, stale: true, blocked: Boolean(page?.blocked), hardBlock: Boolean(page?.hardBlock), ...hit.value };
        return { ok: false, blocked: Boolean(page?.blocked), hardBlock: Boolean(page?.hardBlock), reason: page?.hardBlock ? "Smitesource has blocked this connection for now." : page?.blocked ? "Cloudflare stopped the profile page." : "The profile page did not load." };
      }
      let profile = normalizeProfile(page, id);
      // A read that came back without the rank and season numbers keeps the last good
      // ones, and is not kept as fresh, so the next look reads the page again.
      const old = hit?.value?.profile;
      if (profile.statsMissing && old && !old.statsMissing) profile = { ...old, name: profile.name || old.name, avatar: profile.avatar || old.avatar, also: profile.also ?? old.also };
      const listed = Array.isArray(page.matches) ? page.matches.map(normalizeListedMatch).filter(Boolean) : hit?.value?.matches || [];
      profile = freshRank(profile, listed, this.now());
      // The live state loads a few seconds after the page; the LIVE link on the page is the fallback.
      const live = normalizeLive(page.live, page.header?.initialLiveMatch) || liveFromLink(page.liveLink);
      const value = { profile, matches: listed, live, liveRead: withLive };
      this.store.put("profiles", id, value, normalizeProfile(page, id).statsMissing ? 0 : this.now());
      return { ok: true, cached: false, ...value };
    });
  }

  async match(id, { fresh = false } = {}) {
    if (!isUuid(id)) return { ok: false, reason: "That is not a public match page." };
    const hit = this.store.get("matches", id);
    // A finished board is final, unless the page only gave its summary that time.
    if (hit && ((hit.value.complete && hit.value.hasBoard !== false) || (!fresh && this.now() - hit.at < LIVE_MATCH_TTL))) {
      return { ok: true, cached: true, match: hit.value };
    }
    return this.once(`m:${id}`, async () => {
      const page = await this.siteRead(() => this.transport.readMatch(id), { ok: false });
      if (!page?.ok) {
        if (hit) return { ok: true, cached: true, stale: true, match: hit.value };
        return { ok: false, blocked: Boolean(page?.blocked), reason: page?.blocked ? "Cloudflare stopped the match page." : "The match page did not load." };
      }
      if (page.pending && typeof page.pending === "object") page.pending.readAt = this.now();
      const match = normalizeMatch(page, id);
      if (!match) return { ok: false, reason: "The match page did not list a roster yet." };
      // A read without the full board never replaces a saved one that has it.
      if (match.hasBoard === false && hit?.value?.hasBoard !== false && hit?.value?.order?.length && (hit.value.complete || !match.complete)) return { ok: true, cached: true, match: hit.value };
      this.store.put("matches", id, match, this.now());
      return { ok: true, cached: false, match };
    });
  }

  async search(query) {
    const q = String(query || "").replace(/\s+/g, " ").trim();
    if (q.length < 3 || q.length > 48) return { ok: true, suggestions: [] };
    const key = q.toLowerCase();
    const hit = this.store.get("searches", key);
    if (hit && this.now() - hit.at < SEARCH_TTL) return { ok: true, suggestions: hit.value };
    return this.once(`s:${key}`, async () => {
      const found = await this.siteRead(() => this.transport.searchPlayers(q), { rows: [] });
      if (found?.blocked) return { ok: true, blocked: true, suggestions: [] };
      const suggestions = (found?.rows || [])
        .map((row) => ({
          id: row.playerUuid,
          name: row.displayName,
          also: (row.platforms || []).map((p) => p.portalDisplayName).find((n) => n && n !== row.displayName) || null,
          platform: row.platforms?.[0]?.portalName || null,
          rank: row.rankTier || null,
          sr: Number.isFinite(row.sr) ? row.sr : null,
        }))
        .filter((row) => isUuid(row.id) && row.name)
        .slice(0, 8);
      this.store.put("searches", key, suggestions, this.now());
      return { ok: true, suggestions };
    });
  }

  /* ---------- the watched player ---------- */

  setPlayer(player) {
    if (!player || !isUuid(player.id)) {
      this.stop();
      // Logging out keeps that profile's duo and rank goal for when it comes back, and takes them off screen.
      if (this.state.player?.id) this.store.put("perPlayer", this.state.player.id, { duo: this.state.settings?.duo || null, goal: this.state.settings?.goal || null }, this.now());
      this.changed({ ...emptyState(), settings: { ...this.state.settings, duo: null, goal: null } });
      return this.snapshot();
    }
    this.store.setOwner?.(player.id);
    if (this.state.player?.id !== player.id) {
      const cached = this.store.get("profiles", player.id)?.value;
      // The duo and rank goal belong to a profile: keep the old one's, bring back the new one's.
      const switching = Boolean(this.state.player?.id);
      if (switching) this.store.put("perPlayer", this.state.player.id, { duo: this.state.settings?.duo || null, goal: this.state.settings?.goal || null }, this.now());
      const saved = this.store.get("perPlayer", player.id)?.value;
      const theirs = saved || {};
      this.recentLive = null;
      this.objectivesSeen = null;
      this.failedBackfill = null;
      this.changed({
        ...emptyState(),
        settings: saved || switching ? { ...this.state.settings, duo: theirs.duo || null, goal: theirs.goal || null } : this.state.settings,
        player: { id: player.id, name: player.name || cached?.profile?.name || null },
        profile: cached?.profile || null,
        matches: cached?.matches || [],
      });
    }
    this.start();
    this.refresh();
    return this.snapshot();
  }

  setSettings(patch) {
    const next = { ...this.state.settings };
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (typeof patch?.[key] !== typeof DEFAULT_SETTINGS[key] || patch[key] === null) continue;
      if (ALLOWED[key] && !ALLOWED[key].includes(patch[key])) continue;
      if (CHECK[key] && !CHECK[key](patch[key])) continue;
      next[key] = key === "hotkeys" ? { ...next.hotkeys, ...patch.hotkeys } : patch[key];
    }
    // A rank goal: the tier name, and the SR you had when you set it.
    if ("goal" in (patch || {})) {
      const name = typeof patch.goal === "string" ? patch.goal : patch.goal?.name;
      const tier = TIER_GOALS.find((t) => t.name === name);
      next.goal = tier ? { name: tier.name, from: this.state.profile?.sr ?? null, at: new Date(this.now()).toISOString() } : null;
    }
    this.changed({ settings: next });
    return this.snapshot();
  }

  /** A duo partner whose profile is checked alongside yours. */
  setDuo(duo) {
    if (!duo || !isUuid(duo.id) || duo.id === this.state.player?.id) {
      this.changed({ settings: { ...this.state.settings, duo: null }, duo: null });
    } else {
      this.changed({ settings: { ...this.state.settings, duo: { id: duo.id, name: String(duo.name || "").slice(0, 60) || null } }, duo: null });
      this.refresh();
    }
    return this.snapshot();
  }

  start() {
    this.stop();
    const tick = async () => {
      await this.refresh().catch(() => {});
      const wait = this.nextWait();
      this.checkTimer = setTimeout(tick, wait);
      this.checkTimer.unref?.();
    };
    this.checkTimer = setTimeout(tick, IDLE_CHECK_MS);
    this.checkTimer.unref?.();
  }

  /**
   * Every read of Smitesource goes through here. Cloudflare's hard block ("Sorry, you have
   * been blocked") is a firewall ban on your connection, not a check that clears in seconds:
   * more reads only keep it going. So while it lasts, the app makes no reads at all for
   * HARD_BLOCK_MS, then tries once; Try again can try sooner, at most every few minutes.
   */
  async siteRead(read, empty) {
    if (this.hardBlocked()) return { ...empty, blocked: true, hardBlock: true };
    const res = await read();
    if (res?.hardBlock) {
      const first = !this.hardBlockUntil;
      this.hardBlockUntil = this.now() + HARD_BLOCK_MS;
      if (first) this.blockedSince = this.now();
      this.status({ hardBlock: true, blocked: true, retryAt: new Date(this.hardBlockUntil).toISOString() });
    } else if (res && (res.ok || Array.isArray(res.rows)) && !res.blocked && this.hardBlockUntil) {
      this.hardBlockUntil = 0;
      this.blockedSince = null;
      this.status({ hardBlock: false, retryAt: null });
    }
    return res;
  }

  hardBlocked() {
    return Boolean(this.hardBlockUntil && this.now() < this.hardBlockUntil);
  }

  /** Try again while blocked: one read now, at most every MANUAL_RETRY_MS. */
  tryAgain() {
    if (this.hardBlockUntil && this.now() - (this.lastManualTry || 0) >= MANUAL_RETRY_MS) {
      this.lastManualTry = this.now();
      this.hardBlockUntil = this.now() - 1;
    }
    return this.refresh();
  }

  /**
   * How long until the next check. While Cloudflare is blocking, each blocked
   * check waits longer (30 seconds, then 1, 2 and 4 minutes), so the block can
   * clear; the first good check goes back to normal.
   */
  nextWait() {
    const normal = this.background ? BACKGROUND_CHECK_MS : this.state.lobby?.kind === "live" ? LIVE_CHECK_MS : IDLE_CHECK_MS;
    // Hard block: nothing until it is time to try again.
    if (this.hardBlockUntil) return Math.max(normal, this.hardBlockUntil - this.now() + 1000);
    if (this.state.status?.blocked) {
      this.blockedChecks = (this.blockedChecks || 0) + 1;
      return Math.max(normal, BLOCKED_BACKOFF_MS[Math.min(this.blockedChecks, BLOCKED_BACKOFF_MS.length) - 1]);
    }
    this.blockedChecks = 0;
    return normal;
  }

  /** Minimized or hidden: check once a minute. Back on screen: check now. */
  setBackground(background) {
    const was = this.background;
    this.background = Boolean(background);
    if (was && !this.background && this.state.player) {
      this.start();
      this.refresh();
    }
  }

  stop() {
    if (this.checkTimer) clearTimeout(this.checkTimer);
    this.checkTimer = null;
  }

  refresh() {
    if (!this.state.player) return Promise.resolve(this.snapshot());
    // A change made mid-check (new duo, focus) gets one more check right after.
    if (this.refreshing) {
      this.queued ||= this.refreshing.then(() => {
        this.queued = null;
        return this.refresh();
      });
      return this.queued;
    }
    this.refreshing = this.doRefresh()
      .catch(() => {
        // An unexpected page shape must not leave the app stuck on "Checking…".
        this.status({ checking: false, error: "Smitesource's page looked different and could not be read. Showing saved data.", blocked: false });
        return this.snapshot();
      })
      .finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  async doRefresh() {
    this.checks = (this.checks || 0) + 1;
    const player = this.state.player;
    // The last problem stays on screen while checking again, so its banner does not blink every 15 seconds.
    this.status({ checking: true });
    const duo = this.state.settings?.duo;
    const [read, duoRead] = await Promise.all([
      this.profile(player.id),
      duo?.id ? this.profile(duo.id, DUO_PROFILE_TTL).catch(() => null) : Promise.resolve(null),
    ]);
    if (duo?.id && this.state.settings?.duo?.id === duo.id) {
      this.changed({
        duo: duoRead?.ok
          ? {
              id: duo.id,
              name: duoRead.profile.name || duo.name,
              profile: duoRead.profile,
              session: sessionOf(duoRead.matches, this.now()),
              live: duoRead.live || null,
              record: duoRecord(player.id, duo.id, Object.values(this.store.data.matches || {}).map((e) => e?.value)),
            }
          : this.state.duo?.id === duo.id && this.state.duo.profile
            ? // One missed read keeps the last good numbers on screen instead of flickering to "not loading".
              { ...this.state.duo, stale: true }
            : { id: duo.id, name: duo.name, failed: true },
      });
    }
    if (this.state.player?.id !== player.id) return this.snapshot();
    if (!read.ok) {
      this.status({ checking: false, error: read.reason, blocked: Boolean(read.blocked), hardBlock: Boolean(read.hardBlock) });
      return this.snapshot();
    }
    this.keepHistory((read.matches || []).map((row) => ({ ...row, player: player.id })));
    this.keepSplit(read.profile);
    const before = this.state.profile;
    const milestone = !read.cached && before?.id && before.id === read.profile.id ? srMilestone(before, read.profile) : null;
    if (milestone) this.changed({ milestone: { ...milestone, at: new Date(this.now()).toISOString() } });
    this.changed({
      player: { id: player.id, name: read.profile.name || player.name },
      profile: read.profile,
      matches: read.matches,
      live: read.live,
      session: sessionOf(read.matches, this.now()),
    });
    await this.updateLobby(read, duoRead?.ok ? duoRead : null);
    this.backfill(read.matches);
    this.status({
      checking: false,
      checkedAt: new Date(this.now()).toISOString(),
      error: read.stale ? (read.hardBlock ? "Smitesource has blocked this connection for now. Showing saved data." : "Showing saved data. The page did not load this time.") : null,
      blocked: Boolean(read.blocked),
      hardBlock: Boolean(read.hardBlock),
    });
    return this.snapshot();
  }

  /** Live match if there is one; otherwise the last match stays on screen. */
  async updateLobby(read, duoRead = null) {
    await this.updateLobbyNow(read, duoRead);
    this.syncLobbyFriends();
  }

  /** Starts and follows the match timer from Smitesource's game clock (Settings can turn it off). */
  syncClock() {
    if (this.state.settings?.timerAuto === false) return;
    const lobby = this.state.lobby;
    const live =
      lobby?.kind === "live"
        ? { id: lobby.match?.id || lobby.pending?.id || null, clockStart: lobby.match?.clockStart || lobby.pending?.startedAt || null, exact: Boolean(lobby.match?.clockExact) }
        : null;
    let next = syncTimer(this.state.timer, live, this.now(), this.pregameOffset());
    // Fury and Giant kills from Smitesource's live data drive the timer when you did not press Taken.
    const match = lobby?.kind === "live" ? lobby.match : null;
    if (match?.objectives && next.matchId === match.id) {
      const seen = this.objectivesSeen?.id === match.id ? this.objectivesSeen : null;
      const at = Date.parse(match.liveUpdatedAt || "");
      if (seen) next = autoTaken(next, seen.counts, match.objectives, seen.at, Number.isFinite(at) ? at : this.now(), this.now());
      this.objectivesSeen = { id: match.id, counts: match.objectives, at: Number.isFinite(at) ? at : this.now() };
    }
    if (JSON.stringify(next) !== JSON.stringify(this.state.timer)) this.changed({ timer: next });
  }

  /**
   * Seconds from Smitesource's match start to in-game 0:00: from your syncs if
   * you made any, else measured from your finished matches, else the default.
   */
  pregameOffset() {
    return learnedOffset(this.state.timerSamples) ?? learnedOffset(pregameSamples(this.state.matches));
  }

  async updateLobbyNow(read, duoRead = null) {
    const held = this.state.lobby;
    // Your duo's profile often lists the match first; use it until yours catches up.
    const live = read.live?.id ? read.live : duoRead?.live?.id ? duoRead.live : null;
    const via = read.live?.id ? "you" : live ? "duo" : null;
    if (live?.id) {
      const opened = await this.match(live.id, { fresh: true });
      // Your duo's match is only yours once its roster is known and lists you: a game they
      // play without you never takes over your Lobby (or becomes your "last match").
      // Before its page lists a roster there is no telling, so it waits for the roster (or your own profile).
      // A missed read of a duo match already shown (so already checked) keeps it up.
      if (via === "duo" && !opened.ok && held?.kind === "live" && held.match?.id === live.id) return;
      if (via === "duo" && (!opened.ok || !this.youAreIn(opened.match))) {
        if (held?.match?.id === live.id) {
          this.recentLive = null;
          return this.showLast(read, { ...held, kind: "duo-gone", match: null });
        }
        if (held?.kind === "manual") return;
        return this.showLast(read, held);
      }
      this.noteLive(live, read);
      // A LIVE badge (or the profile's live panel) can outlast the match, sometimes by hours:
      // a finished board always goes to "last match", so no live timer runs on it.
      if (opened.ok && opened.match.complete) return this.showLast(read, held, live.id);
      if (opened.ok) {
        const same = held?.match?.id === opened.match.id;
        const listing = same ? held.listing || null : this.noteListing(opened.match, via);
        this.changed({
          lobby: {
            kind: "live",
            via,
            match: opened.match,
            favorites: same ? held.favorites || {} : {},
            met: this.metFor(opened.match),
            since: same ? held.since : this.now(),
            listing,
          },
        });
        this.loadFavorites(opened.match);
        return;
      }
      if (held?.kind === "live" && held.match?.id === live.id) return;
      this.changed({ lobby: { kind: "live", via, match: null, pending: live, favorites: {}, since: this.now(), reason: opened.reason } });
      return;
    }
    // Names you typed for ban phase stay up until the real match is listed or you clear them.
    if (held?.kind === "manual") return;
    return this.showLast(read, held);
  }

  /** True unless the match's roster is known and does not list you. */
  youAreIn(match) {
    const you = this.state.player?.id;
    const ids = everyoneIn(match).map((p) => p.profileId).filter(isUuid);
    if (!you || ids.length < 2) return true;
    return ids.includes(you);
  }

  /** Remembers the live match, so it stays up after it ends even before your match list shows it. */
  noteLive(live, read) {
    if (this.recentLive?.id === live.id) return;
    this.recentLive = { id: live.id, listedThen: read.matches?.[0]?.id || null };
  }

  /**
   * The match the lobby should fall back to: the live match that just ended,
   * until Smitesource's list on the profile changes (it catches up minutes
   * after the match), otherwise the newest listed game.
   */
  lastMatchId(read, held) {
    const listed = read.matches?.[0] || null;
    const recent = this.recentLive;
    if (recent) {
      if ((listed?.id || null) === recent.listedThen) return recent.id;
      this.recentLive = null;
    }
    if (held?.kind === "live" && held.match?.id) return held.match.id;
    return listed?.id || null;
  }

  /** No live match. A game that just ended stays up as the last match. */
  async showLast(read, held, endedId = null) {
    const lastId = endedId || this.lastMatchId(read, held);
    if (!lastId) {
      if (!held?.match) this.changed({ lobby: null });
      return;
    }
    if (held?.kind === "last" && held.match?.id === lastId && held.match.complete) {
      if (!held.met) this.changed({ lobby: { ...held, met: this.metFor(held.match) } });
      this.loadFavorites(held.match);
      return;
    }
    const opened = await this.match(lastId, { fresh: held?.kind === "live" });
    if (opened.ok) {
      this.changed({
        lobby: {
          kind: "last",
          match: opened.match,
          favorites: held?.match?.id === lastId ? held.favorites || {} : {},
          met: this.metFor(opened.match),
          since: held?.match?.id === lastId ? held.since : this.now(),
        },
      });
      this.loadFavorites(opened.match);
    } else if (!held?.match) {
      this.changed({ lobby: { kind: "last", match: null, listed: read.matches?.[0] || null, reason: opened.reason, favorites: {} } });
    }
  }

  /**
   * When a live match first shows up: how long after its start time, and
   * whether anyone was still picking. Only counted when the app was already
   * running before the match (not when it opens on a match in progress).
   */
  noteListing(match, via) {
    const startedAt = Date.parse(match.start || "");
    const everyone = everyoneIn(match);
    const row = {
      id: match.id,
      seenAt: new Date(this.now()).toISOString(),
      afterStart: Number.isFinite(startedAt) ? Math.max(0, Math.round((this.now() - startedAt) / 1000)) : null,
      duringPicks: everyone.some((p) => !p.god),
      via,
    };
    if ((this.checks || 0) > 1 && !this.store.get("listings", match.id)) {
      this.store.put("listings", match.id, row, this.now());
      // Only the last few are ever shown: keep 50.
      const all = Object.entries(this.store.data.listings || {});
      if (all.length > 50) this.store.data.listings = Object.fromEntries(all.sort((a, b) => b[1].at - a[1].at).slice(0, 50));
    }
    return row;
  }

  /** The last few listings, for "Smitesource usually shows your match N seconds in". */
  listingStats() {
    const rows = Object.values(this.store.data.listings || {})
      .map((e) => e.value)
      .sort((a, b) => String(b.seenAt).localeCompare(String(a.seenAt)))
      .slice(0, 10);
    return listingSummary(rows);
  }

  /**
   * Ban-phase scouting from typed names: each name goes through the public
   * player search once (cached), then the lobby shows those players the same
   * way as a live match. An empty list goes back to the normal lobby.
   */
  async scoutNames(text) {
    if (!this.state.player) return { ok: false, reason: "Pick your profile first." };
    const names = Array.isArray(text) ? splitNames(text.join(",")) : splitNames(text);
    if (!names.length) {
      if (this.state.lobby?.kind === "manual") {
        this.changed({ lobby: this.beforeManual || null });
        this.beforeManual = null;
        this.refresh();
      }
      return { ok: true, players: [] };
    }
    const found = [];
    // One search at a time keeps it to a handful of page loads.
    for (const name of names) {
      const res = await this.search(name).catch(() => null);
      const list = res?.suggestions || [];
      const exact = list.find((s) => s.name.toLowerCase() === name.toLowerCase());
      const pick = exact || list[0] || null;
      found.push({ profileId: pick?.id || null, name: pick?.name || name, typed: name, guess: Boolean(pick && !exact), missing: !pick });
    }
    const you = { id: this.state.player.id, name: this.state.profile?.name || this.state.player.name };
    const match = manualMatch(you, found, this.now());
    if (this.state.lobby?.kind !== "manual") this.beforeManual = this.state.lobby;
    this.changed({ lobby: { kind: "manual", match, favorites: {}, met: this.metFor(match), since: this.now() } });
    this.loadFavorites(match);
    return { ok: true, players: found };
  }

  /** You next to another player (your duo, an enemy, anyone you looked up). */
  async compare(id) {
    if (!isUuid(id)) return { ok: false, reason: "That is not a public player page." };
    if (!this.state.profile) return { ok: false, reason: "Your profile has not loaded yet." };
    // Compare needs no live state, so it skips the page's 8-second wait for it (and reuses a lobby read).
    const read = await this.profile(id, 10 * 60_000, { live: false });
    if (!read?.ok) return { ok: false, reason: read?.reason || "Their profile did not load." };
    const youId = this.state.player?.id;
    const past = Object.values(this.store.data.matches || {}).map((e) => e.value);
    const met = metBefore({ id: "compare", order: [{ profileId: id }], chaos: [] }, youId, past)[id] || null;
    // Their page came back without rank and season numbers: use the ones the lobby already has.
    let them = read.profile;
    const fav = this.state.lobby?.favorites?.[id];
    if (them?.statsMissing && fav && !fav.failed && (Number.isFinite(fav.sr) || Number.isFinite(fav.games))) {
      them = { ...them, statsMissing: false, tier: fav.tier, sr: fav.sr, peakSr: fav.peakSr, games: fav.games, wins: fav.wins, losses: fav.losses, winRate: fav.winRate, kda: fav.kda, avg: fav.avg, topRoles: fav.roles || [], preferredRole: fav.preferredRole, topGods: them.topGods?.length ? them.topGods : fav.gods || [] };
    }
    return {
      ok: true,
      ...compareProfiles(this.state.profile, them, { met, aMatches: this.history().slice(0, 60), bMatches: read.matches || [], now: this.now() }),
    };
  }

  /** Who in this match you have played with or against, from finished boards already on disk. */
  metFor(match) {
    const past = Object.values(this.store.data.matches || {}).map((entry) => entry.value);
    return metBefore(match, this.state.player?.id, past);
  }

  /**
   * Opens one of your recent finished matches that is not on disk yet, at most one
   * per check, so "played with you before" has history to look through.
   */
  backfill(listed) {
    if (this.backfilling || !listed?.length) return;
    const next = listed.find((m) => isUuid(m.id) && !this.store.get("matches", m.id) && !this.failedBackfill?.has(m.id));
    if (!next) return;
    this.backfilling = this.match(next.id)
      .then((res) => {
        if (!res.ok) (this.failedBackfill ||= new Set()).add(next.id);
        const lobby = this.state.lobby;
        if (res.ok && lobby?.match) this.changed({ lobby: { ...lobby, met: this.metFor(lobby.match) } });
      })
      .catch(() => {})
      .finally(() => {
        this.backfilling = null;
      });
  }

  /** Rank and usual gods for everyone in a live lobby, from their public profiles. */
  async loadFavorites(match) {
    if (this.loadingFavoritesFor === match.id) return;
    this.loadingFavoritesFor = match.id;
    try {
      await this.loadFavoritesNow(match);
    } finally {
      if (this.loadingFavoritesFor === match.id) this.loadingFavoritesFor = null;
    }
  }

  async loadFavoritesNow(match) {
    const self = this.state.profile;
    if (self?.id && !this.state.lobby?.favorites?.[self.id]) {
      const favorites = { ...(this.state.lobby?.favorites || {}), [self.id]: favoriteOf(self, this.state.matches, this.now()) };
      this.changed({ lobby: { ...this.state.lobby, favorites } });
    }
    const people = everyoneIn(match).filter((p) => isUuid(p.profileId) && p.profileId !== this.state.player?.id);
    await Promise.all(
      people.map(async (p) => {
        const known = this.state.lobby?.favorites?.[p.profileId];
        // A failed read, or one that came without rank and season numbers, is tried again after a bit.
        if (known && ((!known.failed && !known.statsMissing) || this.now() - known.at < FAILED_RETRY)) return;
        const read = await this.profile(p.profileId, OTHER_PROFILE_TTL, { live: false }).catch(() => null);
        if (this.state.lobby?.match?.id !== match.id) return;
        // A profile that did not load shows as unavailable instead of loading forever.
        const entry = read?.ok ? favoriteOf(read.profile, read.matches, this.now()) : { failed: true, at: this.now(), reason: read?.reason || "Profile did not load." };
        const favorites = { ...(this.state.lobby.favorites || {}), [p.profileId]: entry };
        this.changed({ lobby: { ...this.state.lobby, favorites } });
      }),
    );
  }
}

const FAILED_RETRY = 2 * 60 * 1000;
const FRIEND_LIVE_MAX_MS = 80 * 60 * 1000;

function liveFromLink(id) {
  if (!isUuid(id)) return null;
  return { id: String(id).toLowerCase(), god: null, godIcon: null, mode: null, startedAt: null, state: null, fromLink: true };
}

function favoriteOf(pr, matches = null, now = Date.now()) {
  const gods = mergeTopGods(pr.topGods || []).slice(0, 5);
  return {
    form: matches ? formOf(matches, gods, { games: pr.games, winRate: pr.winRate, kda: pr.kda }, now) : null,
    tier: pr.tier,
    sr: pr.sr,
    peakSr: pr.peakSr,
    games: pr.games,
    wins: pr.wins,
    losses: pr.losses,
    winRate: pr.winRate,
    kda: pr.kda,
    avg: pr.avg || null,
    roles: pr.topRoles || [],
    preferredRole: pr.preferredRole || null,
    gods,
    statsMissing: Boolean(pr.statsMissing),
    at: now,
  };
}

function emptyState() {
  return {
    player: null,
    profile: null,
    matches: [],
    live: null,
    lobby: null,
    settings: { ...DEFAULT_SETTINGS },
    duo: null,
    session: null,
    timer: emptyTimer(),
    friendsLive: [],
    status: { checking: false, checkedAt: null, error: null, blocked: false },
  };
}
