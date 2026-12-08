import { isUuid, metBefore, vsGods, normalizeListedMatch, normalizeLive, normalizeMatch, normalizeProfile, sessionOf } from "./model.js";

const PROFILE_TTL = 8_000;
const OTHER_PROFILE_TTL = 30 * 60_000;
const LIVE_MATCH_TTL = 8_000;
const SEARCH_TTL = 10 * 60_000;
export const IDLE_CHECK_MS = 15_000;
export const LIVE_CHECK_MS = 10_000;
export const BACKGROUND_CHECK_MS = 60_000;
const DUO_PROFILE_TTL = 25_000;
export const HOTKEYS = ["Ctrl+Shift+M", "Ctrl+Alt+M", "Alt+M", "Ctrl+Shift+L", "F9", "F10", ""];
export const UI_SCALES = ["auto", "1", "1.25", "1.5"];
export const NOTE_TAGS = ["good", "friend", "toxic", "troll", "smurf", "carry"];
export const DEFAULT_SETTINGS = { notify: true, hotkey: "Ctrl+Shift+M", uiScale: "auto", autoUpdate: false };
const ALLOWED = { hotkey: HOTKEYS, uiScale: UI_SCALES };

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
    this.timer = null;
    this.version = 0;
    const saved = store.data.state;
    this.state = saved?.player
      ? { ...saved, status: { checking: false, checkedAt: saved.status?.checkedAt || null, error: null, blocked: false } }
      : emptyState();
    this.state.settings = { ...DEFAULT_SETTINGS, ...(saved?.settings || {}) };
  }

  snapshot() {
    return { ...this.state, notes: this.notes(), vsGods: this.vsGodsCached(), version: this.version };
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
    const list = [...new Set((Array.isArray(tags) ? tags : []).filter((t) => NOTE_TAGS.includes(t)))];
    if (!this.store.data.notes) this.store.data.notes = {};
    if (!text && !list.length) {
      delete this.store.data.notes[id];
      this.store.save();
    } else {
      this.store.put("notes", id, { name: String(name || "").slice(0, 60) || null, note: text, tags: list }, this.now());
    }
    this.version += 1;
    this.onChange(this.snapshot());
    return { ok: true, notes: this.notes() };
  }

  changed(patch) {
    this.state = { ...this.state, ...patch };
    this.version += 1;
    const { status, ...rest } = this.state;
    this.store.setState({ ...rest, status: { checkedAt: status.checkedAt } });
    this.onChange(this.snapshot());
  }

  status(patch) {
    this.changed({ status: { ...this.state.status, ...patch } });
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

  async profile(id, ttl = PROFILE_TTL) {
    if (!isUuid(id)) return { ok: false, reason: "That is not a public player page." };
    const hit = this.store.get("profiles", id);
    if (hit && this.now() - hit.at < ttl) return { ok: true, cached: true, ...hit.value };
    return this.once(`p:${id}`, async () => {
      const page = await this.transport.readProfile(id);
      if (!page?.ok) {
        if (hit) return { ok: true, cached: true, stale: true, blocked: Boolean(page?.blocked), ...hit.value };
        return { ok: false, blocked: Boolean(page?.blocked), reason: page?.blocked ? "Cloudflare stopped the profile page." : "The profile page did not load." };
      }
      const profile = normalizeProfile(page, id);
      const listed = Array.isArray(page.matches) ? page.matches.map(normalizeListedMatch).filter(Boolean) : hit?.value?.matches || [];
      const live = normalizeLive(page.live, page.header?.initialLiveMatch);
      const value = { profile, matches: listed, live };
      this.store.put("profiles", id, value, this.now());
      return { ok: true, cached: false, ...value };
    });
  }

  async match(id, { fresh = false } = {}) {
    if (!isUuid(id)) return { ok: false, reason: "That is not a public match page." };
    const hit = this.store.get("matches", id);
    if (hit && (hit.value.complete || (!fresh && this.now() - hit.at < LIVE_MATCH_TTL))) {
      return { ok: true, cached: true, match: hit.value };
    }
    return this.once(`m:${id}`, async () => {
      const page = await this.transport.readMatch(id);
      if (!page?.ok) {
        if (hit) return { ok: true, cached: true, stale: true, match: hit.value };
        return { ok: false, blocked: Boolean(page?.blocked), reason: page?.blocked ? "Cloudflare stopped the match page." : "The match page did not load." };
      }
      const match = normalizeMatch(page, id);
      if (!match) return { ok: false, reason: "The match page did not list a roster yet." };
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
      const found = await this.transport.searchPlayers(q);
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
      this.changed({ ...emptyState(), settings: this.state.settings });
      return this.snapshot();
    }
    if (this.state.player?.id !== player.id) {
      const cached = this.store.get("profiles", player.id)?.value;
      this.changed({
        ...emptyState(),
        settings: this.state.settings,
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
      if (typeof patch?.[key] !== typeof DEFAULT_SETTINGS[key]) continue;
      if (ALLOWED[key] && !ALLOWED[key].includes(patch[key])) continue;
      next[key] = patch[key];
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
      const wait = this.background ? BACKGROUND_CHECK_MS : this.state.lobby?.kind === "live" ? LIVE_CHECK_MS : IDLE_CHECK_MS;
      this.timer = setTimeout(tick, wait);
      this.timer.unref?.();
    };
    this.timer = setTimeout(tick, IDLE_CHECK_MS);
    this.timer.unref?.();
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
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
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
    this.refreshing = this.doRefresh().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  async doRefresh() {
    const player = this.state.player;
    this.status({ checking: true, error: null, blocked: false });
    const duo = this.state.settings?.duo;
    const [read, duoRead] = await Promise.all([
      this.profile(player.id),
      duo?.id ? this.profile(duo.id, DUO_PROFILE_TTL).catch(() => null) : Promise.resolve(null),
    ]);
    if (duo?.id && this.state.settings?.duo?.id === duo.id) {
      this.changed({
        duo: duoRead?.ok
          ? { id: duo.id, name: duoRead.profile.name || duo.name, profile: duoRead.profile, session: sessionOf(duoRead.matches, this.now()), live: duoRead.live || null }
          : { id: duo.id, name: duo.name, failed: true },
      });
    }
    if (this.state.player?.id !== player.id) return this.snapshot();
    if (!read.ok) {
      this.status({ checking: false, error: read.reason, blocked: Boolean(read.blocked) });
      return this.snapshot();
    }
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
      error: read.stale ? "Showing saved data. The page did not load this time." : null,
      blocked: Boolean(read.blocked),
    });
    return this.snapshot();
  }

  /** Live match if there is one; otherwise the last match stays on screen. */
  async updateLobby(read, duoRead = null) {
    const held = this.state.lobby;
    // Your duo's profile often lists the match first; use it until yours catches up.
    const live = read.live?.id ? read.live : duoRead?.live?.id ? duoRead.live : null;
    const via = read.live?.id ? "you" : live ? "duo" : null;
    if (live?.id) {
      const opened = await this.match(live.id, { fresh: true });
      if (opened.ok) {
        const same = held?.match?.id === opened.match.id;
        this.changed({
          lobby: { kind: "live", via, match: opened.match, favorites: same ? held.favorites || {} : {}, met: this.metFor(opened.match), since: same ? held.since : this.now() },
        });
        this.loadFavorites(opened.match);
        return;
      }
      if (held?.kind === "live" && held.match?.id === live.id) return;
      this.changed({ lobby: { kind: "live", via, match: null, pending: live, favorites: {}, since: this.now(), reason: opened.reason } });
      return;
    }
    // No live match. A game that just ended stays up as the last match.
    const lastId = held?.kind === "live" && held.match?.id ? held.match.id : read.matches?.[0]?.id;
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
      const favorites = { ...(this.state.lobby?.favorites || {}), [self.id]: favoriteOf(self) };
      this.changed({ lobby: { ...this.state.lobby, favorites } });
    }
    const people = [...match.order, ...match.chaos].filter((p) => isUuid(p.profileId) && p.profileId !== this.state.player?.id);
    await Promise.all(
      people.map(async (p) => {
        const known = this.state.lobby?.favorites?.[p.profileId];
        if (known && (!known.failed || this.now() - known.at < FAILED_RETRY)) return;
        const read = await this.profile(p.profileId, OTHER_PROFILE_TTL).catch(() => null);
        if (this.state.lobby?.match?.id !== match.id) return;
        // A profile that did not load shows as unavailable instead of loading forever.
        const entry = read?.ok ? favoriteOf(read.profile) : { failed: true, at: this.now(), reason: read?.reason || "Profile did not load." };
        const favorites = { ...(this.state.lobby.favorites || {}), [p.profileId]: entry };
        this.changed({ lobby: { ...this.state.lobby, favorites } });
      }),
    );
  }
}

const FAILED_RETRY = 2 * 60 * 1000;

function favoriteOf(pr) {
  return {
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
    gods: (pr.topGods || []).slice(0, 5),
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
    status: { checking: false, checkedAt: null, error: null, blocked: false },
  };
}
