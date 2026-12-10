import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { RELEASE } from "../server/release.js";
import { CHANGELOG, changesSince } from "../server/changelog.js";
import {
  cdnImage,
  pickHelper,
  rankArtUrl,
  laneOpponent,
  recordOnGod,
  roleIcon,
  sessionOf,
  streakOf,
  lobbyText,
  teamAverage,
  teamSummary,
  tierForSr,
  TIER_GOALS,
  youVsLobby,
  winChance,
} from "../server/model.js";
import { GODS } from "../server/gods.js";
import { aspectSplit, banIdeas, filterHistory, goalForecast, godMastery, godsToTry, itemStats, lengthBuckets, personalRecords, playTimes, roleTrends, sessionBuckets, sessionsOf, srEstimate, srSeries } from "../server/stats.js";
import { prepareShot } from "./banprep.js";
import { scheduleRankSound } from "./rankSound.js";

/* ---------- helpers ---------- */

async function api(path, { method = "GET", body, timeout = 30000 } = {}) {
  const response = await fetch(path, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
  });
  return response.json();
}

const fmt = (n) =>
  Number.isFinite(n) ? Math.round(n).toLocaleString("en-US") : "—";
const short = (n) => {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}K`;
  return String(Math.round(n));
};
const pct = (n) => (Number.isFinite(n) ? `${Math.round(n * 100)}%` : "—");
const ratio = (n) => (Number.isFinite(n) ? n.toFixed(2) : "—");
const signed = (n) =>
  Number.isFinite(n)
    ? `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n))}`
    : "";

/** 75 -> "1m 15s", 40 -> "40s". */
function secs(n) {
  const v = Math.max(0, Math.round(n || 0));
  return v >= 60
    ? `${Math.floor(v / 60)}m ${String(v % 60).padStart(2, "0")}s`
    : `${v}s`;
}

function ago(iso, now = Date.now()) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return `${s} sec ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  return `${Math.round(h / 24)} days ago`;
}

function clock(seconds) {
  if (!Number.isFinite(seconds)) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

function when(iso) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** A running match clock that redraws itself, so the board around it does not redraw every second. */
function LiveClock({ start, running = true, fallback = null }) {
  const now = useNow(running && start ? 1000 : 60_000);
  if (!start) return fallback != null ? clock(fallback) : "";
  return running ? clock(Math.max(0, (now - Date.parse(start)) / 1000)) : clock(fallback);
}

/** "3 minutes ago" that keeps itself current. */
function Ago({ at, every = 15_000 }) {
  const now = useNow(every);
  return ago(at, now);
}

/** A game's result: true win, false loss, null when the page lists none (remakes, abandoned games). */
/** "1 game", "9 games": spelled out, since "9g" reads like gold. */
const gamesLabel = (n) => `${Number.isFinite(n) ? n : 0} ${n === 1 ? "game" : "games"}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const resultClass = (won) => (won === true ? "w" : won === false ? "l" : "n");
const resultWord = (won) => (won === true ? "Win" : won === false ? "Loss" : "No result");

/* ---------- pictures ---------- */

function Img({ src, alt, size = 40, className = "", fallback, round }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  const style = { width: size, height: size };
  if (!src || broken) {
    return (
      <span
        className={`img-fallback ${round ? "round" : ""} ${className}`}
        style={style}
        title={alt}
      >
        {fallback ??
          String(alt || "?")
            .slice(0, 2)
            .toUpperCase()}
      </span>
    );
  }
  return (
    <img
      className={`${round ? "round" : ""} ${className}`}
      style={style}
      src={src}
      alt={alt || ""}
      title={alt}
      loading="lazy"
      draggable="false"
      onError={() => setBroken(true)}
    />
  );
}

function God({ icon, name, size = 40, className = "" }) {
  return (
    <Img
      src={cdnImage(icon, Math.min(256, Math.round(size * 3)))}
      alt={name}
      size={size}
      className={`god ${className}`}
    />
  );
}

/** A class that colors a tier name (gold for Gold, and so on). */
const tierClass = (t) => (t?.base ? `tier-${String(t.base).toLowerCase()}` : "");

function Rank({ tier, sr, size = 28 }) {
  const t = tier || tierForSr(sr);
  if (!t)
    return <span className="rank-none" style={{ width: size, height: size }} />;
  return (
    <Img
      src={rankArtUrl(t, Math.min(256, Math.max(96, Math.round(size * 4))))}
      alt={t.name}
      size={size}
      className="rank"
      fallback={t.base.slice(0, 1)}
    />
  );
}

function Role({ role, size = 18 }) {
  if (!role)
    return <span className="role-none" style={{ width: size, height: size }} />;
  return (
    <Img
      src={roleIcon(role)}
      alt={role}
      size={size}
      className="role-icon"
      fallback={role.slice(0, 1)}
    />
  );
}

function Items({ items, size = 24 }) {
  const list = (items || []).slice(0, 8);
  return (
    <div className="items">
      {list.map((item, i) => (
        <Img
          key={`${item.icon}-${i}`}
          src={cdnImage(item.icon, size * 2)}
          alt={item.name || item.kind || "item"}
          size={size}
          className={`item ${item.kind === "Starter" || item.kind === "Relic" ? "special" : ""}`}
          fallback=""
        />
      ))}
    </div>
  );
}

/** Small letter badge for players who queued together. */
function Party({ p }) {
  if (!p?.partyTag) return null;
  return (
    <span
      className={`party party-${p.partyTag}`}
      title={`Queued together: party ${p.partyTag} (${p.partySize} players)`}
    >
      {p.partyTag}
    </span>
  );
}

/** "on Thor: 34 games · 56%" from the player's top gods. */
function OnGod({ fav, god, compact }) {
  if (!god || !fav || fav.failed) return null;
  const r = recordOnGod(fav, god);
  if (!r) return null;
  if (!r.found) {
    return (
      <small
        className="on-god off"
        title={`${god} is not one of their 5 most played gods this season`}
      >
        {compact ? (
          " · not in their top 5"
        ) : (
          <>
            <span className="og-long">{god}: not in their top 5</span>
            <span className="og-short">not a top-5 god</span>
          </>
        )}
      </small>
    );
  }
  return (
    <small
      className="on-god"
      title={`Their record on ${god} this season: ${r.games} games, ${pct(r.winRate)} win rate${Number.isFinite(r.kda) ? `, ${ratio(r.kda)} KDA` : ""}`}
    >
      {compact ? (
        " · "
      ) : (
        <>
          <span className="og-long">on {god}: </span>
          <span className="og-short">on it: </span>
        </>
      )}
      <b>{gamesLabel(r.games)}</b> ·{" "}
      <i className={r.winRate >= 0.5 ? "win" : "loss"} title="win rate">{pct(r.winRate)}</i>
      {compact ? " on it" : ""}
    </small>
  );
}

/** Rough win chance from each team's average SR. */
function Odds({ match, favorites, compact }) {
  const orderSr = teamAverage(match.order, favorites);
  const chaosSr = teamAverage(match.chaos, favorites);
  const chance = winChance(orderSr, chaosSr);
  if (chance == null) return null;
  const o = Math.round(chance * 100);
  return (
    <div
      className={`odds ${compact ? "compact" : ""}`}
      title="Rough estimate from each team's average SR (current profile SR where it is known). It does not know picks, roles or form."
    >
      <div className="odds-line">
        <span className="order">
          {o}% <small>{fmt(orderSr)} avg</small>
        </span>
        <small className="muted">
          {match.complete ? "pre-game odds" : "win chance"}
        </small>
        <span className="chaos">
          <small>{fmt(chaosSr)} avg</small> {100 - o}%
        </span>
      </div>
      <div className="odds-bar">
        <i className="order" style={{ width: `${o}%` }} />
        <i className="chaos" style={{ width: `${100 - o}%` }} />
      </div>
    </div>
  );
}

/** Name that opens the player's profile inside the app. */
function PlayerLink({ p, onPlayer, children, className = "" }) {
  const nameOf = useName();
  if (!p?.profileId || !onPlayer)
    return <span className={className}>{children}</span>;
  return (
    <button
      type="button"
      className={`plink ${className}`}
      title={`Open ${nameOf(p) || "this player"}'s profile`}
      onClick={() => onPlayer({ id: p.profileId, name: p.name, masked: nameOf(p) })}
    >
      {children}
    </button>
  );
}

/* ---------- your notes, and who you have played with ---------- */

// Notes you keep on players and "played with you before" counts, shared by every screen.
const Extras = createContext({ notes: {}, met: {}, streamer: false, youId: null });

/** Streamer-safe stand-in for another player's name: their side and role. */
function maskName(p) {
  const side = p?.team === 1 ? "Order" : p?.team === 2 ? "Chaos" : "Player";
  return p?.role ? `${side} ${p.role}` : `${side} player`;
}

/** A player's name, or a stand-in while streamer mode is on (your own name always shows). */
function useName() {
  const { streamer, youId } = useContext(Extras);
  return (p) => (!streamer || (p?.profileId && p.profileId === youId) ? p?.name : maskName(p));
}

function PName({ p }) {
  return useName()(p) ?? "";
}

const TAGS = {
  good: { icon: "👍", label: "Good teammate" },
  friend: { icon: "🤝", label: "Friend" },
  carry: { icon: "⭐", label: "Carries" },
  smurf: { icon: "🎭", label: "Smurf" },
  troll: { icon: "🤡", label: "Troll" },
  trash: { icon: "🗑️", label: "Trash" },
  toxic: { icon: "☠️", label: "Toxic" },
  avoid: { icon: "⛔", label: "Avoid" },
};

/** The built-in tags plus the ones you made in Settings. */
function useTagList() {
  const { customTags } = useContext(Extras);
  return useMemo(
    () => ({
      ...TAGS,
      ...Object.fromEntries((customTags || []).map((t) => [t.id, { icon: t.icon || "🏷️", label: t.label, custom: true }])),
    }),
    [customTags],
  );
}

/** A short message at the bottom of the window, with an optional button (Undo). */
function showToast(text, action = null) {
  window.dispatchEvent(new CustomEvent("s2-toast", { detail: { text, action, at: Date.now() } }));
}

function Toast() {
  const [toast, setToast] = useState(null);
  useEffect(() => {
    const on = (e) => setToast(e.detail);
    window.addEventListener("s2-toast", on);
    return () => window.removeEventListener("s2-toast", on);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.action ? 8000 : 4000);
    return () => clearTimeout(id);
  }, [toast]);
  if (!toast) return null;
  return (
    <div className="toast" role="status">
      <span>{toast.text}</span>
      {toast.action && (
        <button
          type="button"
          className="btn ghost small-btn"
          onClick={() => {
            toast.action.run();
            setToast(null);
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" className="toast-close" aria-label="Close" onClick={() => setToast(null)}>
        ×
      </button>
    </div>
  );
}

async function saveNote(id, value) {
  return api("/api/note", { method: "POST", body: { id, ...value } });
}

/** Tag icons and a note marker for a player you have written about. */
function Tags({ id }) {
  const { notes, streamer } = useContext(Extras);
  const TAGS = useTagList();
  const n = id ? notes?.[id] : null;
  if (!n || streamer) return null;
  return (
    <span
      className="tags"
      title={[...(n.tags || []).map((t) => TAGS[t]?.label), n.note]
        .filter(Boolean)
        .join(" · ")}
    >
      {(n.tags || []).filter((t) => TAGS[t]).map((t) => (
        <i key={t} className={`tag-icon ${t}`}>
          {TAGS[t]?.icon}
        </i>
      ))}
      {n.note && <i className="tag-icon note">✎</i>}
    </span>
  );
}

/** "met 3×" when this player was in one of your earlier matches. */
function Met({ id }) {
  const { met, onOpenMatch } = useContext(Extras);
  const m = id ? met?.[id] : null;
  if (!m?.games) return null;
  const parts = [];
  if (m.with)
    parts.push(`on your team in ${gamesLabel(m.with)} (you won ${m.withWins}, lost ${m.with - m.withWins})`);
  if (m.against)
    parts.push(`against you in ${gamesLabel(m.against)} (you won ${m.againstWins})`);
  const title = `Played before: ${parts.join(", ")}${m.last ? ` · last ${when(m.last)}` : ""}`;
  if (m.lastMatch && onOpenMatch) {
    return (
      <button type="button" className="met met-btn" title={`${title}. Click to open the last match you played ${m.lastWith ? "together" : "against them"}.`} onClick={() => onOpenMatch(m.lastMatch)}>
        met {m.games}×
      </button>
    );
  }
  return (
    <span className="met" title={title}>
      met {m.games}×
    </span>
  );
}

function NoteEditor({ id, name, onDone, autoFocus }) {
  const { notes } = useContext(Extras);
  const TAGS = useTagList();
  const saved = notes?.[id] || null;
  const [tags, setTags] = useState(saved?.tags || []);
  const [note, setNote] = useState(saved?.note || "");
  const [busy, setBusy] = useState(false);
  const dirty =
    note !== (saved?.note || "") || tags.join() !== (saved?.tags || []).join();
  const toggle = (t) =>
    setTags((cur) =>
      cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t],
    );
  return (
    <div className="note-editor">
      <div className="note-tags">
        {Object.entries(TAGS).map(([key, t]) => (
          <button
            type="button"
            key={key}
            className={`note-tag ${key} ${tags.includes(key) ? "on" : ""}`}
            onClick={() => toggle(key)}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>
      <textarea
        value={note}
        maxLength={500}
        autoFocus={autoFocus}
        placeholder={`Your private note on ${name || "this player"}…`}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="note-actions">
        <small className="muted">Saved only on this PC.</small>
        <span className="grow" />
        {saved && (
          <button
            type="button"
            className="btn ghost"
            onClick={async () => {
              setBusy(true);
              const before = saved;
              await saveNote(id, { name, note: "", tags: [] }).catch(() => {});
              setBusy(false);
              setNote("");
              setTags([]);
              onDone?.();
              showToast(`Note on ${name || "this player"} cleared.`, {
                label: "Undo",
                run: () => saveNote(id, { name: before.name || name, note: before.note || "", tags: before.tags || [] }).catch(() => {}),
              });
            }}
          >
            Clear
          </button>
        )}
        <button
          type="button"
          className="btn accent"
          disabled={busy || !dirty}
          onClick={async () => {
            setBusy(true);
            await saveNote(id, { name, note, tags }).catch(() => {});
            setBusy(false);
            onDone?.();
          }}
        >
          Save
        </button>
      </div>
    </div>
  );
}

/** A screen showing a different match counts "played before" for that match. */
function OwnMet({ met, children }) {
  const outer = useContext(Extras);
  return (
    <Extras.Provider value={{ ...outer, met: met || {} }}>
      {children}
    </Extras.Provider>
  );
}

/** Small pencil that opens the note editor in place. */
/**
 * A popup drawn on top of the whole window (not inside the row or card that opened it),
 * on a solid background, placed under its button and kept inside the window.
 */
function Floating({ anchor, children, className = "", width = 340, onClose }) {
  const pop = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      if (!a) return;
      const h = pop.current?.offsetHeight || 0;
      const w = Math.min(width, window.innerWidth - 16);
      const left = Math.max(8, Math.min(a.left - 8, window.innerWidth - w - 8));
      const below = a.bottom + 6;
      const top = below + h > window.innerHeight - 8 && a.top - 6 - h > 8 ? a.top - 6 - h : Math.max(8, Math.min(below, window.innerHeight - h - 8));
      setPos({ left, top, width: w });
    };
    place();
    const raf = requestAnimationFrame(place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor, width]);
  useEffect(() => {
    if (!onClose) return undefined;
    const close = (e) => {
      if (pop.current?.contains(e.target) || anchor.current?.contains(e.target)) return;
      onClose();
    };
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [anchor, onClose]);
  return createPortal(
    <div ref={pop} className={`floating ${className}`} style={pos ? { left: pos.left, top: pos.top, width: pos.width } : { visibility: "hidden", left: 0, top: 0, width }}>
      {children}
    </div>,
    document.body,
  );
}

function NoteButton({ p }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const closePop = useCallback(() => setOpen(false), []);
  const { streamer } = useContext(Extras);
  if (!p?.profileId || streamer) return null;
  return (
    <span className={`note-btn-wrap ${open ? "open" : ""}`} ref={box}>
      <button
        type="button"
        className="note-btn"
        title="Tag this player or add a note"
        onClick={() => setOpen((o) => !o)}
      >
        ✎
      </button>
      {open && (
        <Floating anchor={box} className="note-pop card" onClose={closePop}>
          <b>{p.name}</b>
          <NoteEditor
            id={p.profileId}
            name={p.name}
            onDone={() => setOpen(false)}
            autoFocus
          />
        </Floating>
      )}
    </span>
  );
}

/** Opens you and this player side by side. */
function CompareButton({ p, label }) {
  const { onCompare, youId } = useContext(Extras);
  if (!onCompare || !p?.profileId || p.profileId === youId) return null;
  return (
    <button
      type="button"
      className={label ? "link-btn" : "note-btn"}
      title="Compare this player with you"
      onClick={(e) => {
        e.stopPropagation();
        onCompare({ id: p.profileId, name: p.name, masked: p.masked });
      }}
    >
      {label || "⇄"}
    </button>
  );
}

/* ---------- today's session ---------- */

function Sparkline({ session, width = 90, height = 22 }) {
  const pts = (session?.points || []).filter((p) => Number.isFinite(p.sr));
  if (pts.length < 2 && !(pts.length === 1 && Number.isFinite(session.startSr)))
    return null;
  const values = [session.startSr, ...pts.map((p) => p.sr)].filter((v) =>
    Number.isFinite(v),
  );
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const x = (i) => 2 + (i * (width - 4)) / Math.max(1, values.length - 1);
  const y = (v) => height - 3 - ((v - min) * (height - 6)) / span;
  const d = values
    .map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
    .join(" ");
  return (
    <svg className="spark" width={width} height={height} aria-hidden="true">
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle
        cx={x(values.length - 1)}
        cy={y(values[values.length - 1])}
        r="2.5"
        fill="currentColor"
      />
    </svg>
  );
}

function SessionChip({ session, label = "Today", onClick }) {
  if (!session?.games || !session.current) return null;
  const up = (session.delta || 0) >= 0;
  return (
    <button
      type="button"
      className={`session-chip ${up ? "up" : "down"}`}
      onClick={onClick}
      title="Games played with less than 3 hours between them. Click for the full graph."
    >
      <small>{label}</small>
      <b>
        {session.wins}W {session.losses}L
      </b>
      <span className={up ? "win" : "loss"}>
        {Number.isFinite(session.delta) ? `${signed(session.delta)} SR` : ""}
      </span>
      <Sparkline session={session} />
    </button>
  );
}

/** SR after each game of the session, with a point per game you can hover. */
function useWidth(fallback = 900) {
  const [width, setWidth] = useState(fallback);
  const observer = useRef(null);
  // A callback ref, so the plot is measured whenever it appears.
  const ref = useCallback((node) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!node) return;
    observer.current = new ResizeObserver(([entry]) =>
      setWidth(Math.max(320, Math.round(entry.contentRect.width))),
    );
    observer.current.observe(node);
  }, []);
  return [ref, width];
}

function SessionChart({ session, title, onOpen, onShare }) {
  const [hover, setHover] = useState(null);
  const [plotRef, W] = useWidth();
  if (!session?.games) return null;
  const pts = session.points;
  const values = [session.startSr, ...pts.map((p) => p.sr)].filter((v) =>
    Number.isFinite(v),
  );
  if (!values.length) return null;
  const H = 170;
  const pad = { l: 46, r: 16, t: 14, b: 26 };
  const min = Math.floor((Math.min(...values) - 20) / 50) * 50;
  const max = Math.ceil((Math.max(...values) + 20) / 50) * 50;
  const n = pts.length;
  const x = (i) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(1, n);
  const y = (v) =>
    pad.t + ((max - v) * (H - pad.t - pad.b)) / Math.max(1, max - min);
  const series = [
    { i: 0, sr: session.startSr },
    ...pts.map((p, i) => ({ ...p, i: i + 1 })),
  ].filter((p) => Number.isFinite(p.sr));
  const d = series
    .map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.sr).toFixed(1)}`)
    .join(" ");
  const step = Math.max(50, Math.ceil((max - min) / 4 / 50) * 50);
  const ticks = [];
  for (let v = min; v <= max; v += step) ticks.push(v);
  const h = hover != null ? pts[hover] : null;
  const started = when(session.startedAt);
  return (
    <section className="card session-card">
      <div className="card-head">
        <span>{title || (session.current ? "TODAY'S SESSION" : "LAST SESSION")}</span>
        <span className="muted">
          {session.current ? "" : `last session · `}started {started} ·{" "}
          {session.wins}W {session.losses}L ·{" "}
          <b className={(session.delta || 0) >= 0 ? "win" : "loss"}>
            {Number.isFinite(session.delta)
              ? `${signed(session.delta)} SR`
              : "—"}
          </b>
          {Number.isFinite(session.startSr) && Number.isFinite(session.endSr)
            ? ` · ${fmt(session.startSr)} → ${fmt(session.endSr)}`
            : ""}
          {onShare && (
            <button className="btn ghost share-btn" onClick={onShare}>
              Session card
            </button>
          )}
        </span>
      </div>
      <div
        className="session-plot"
        ref={plotRef}
        onMouseLeave={() => setHover(null)}
      >
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`SR from ${fmt(session.startSr)} to ${fmt(session.endSr)} over ${n} games`}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line
                x1={pad.l}
                x2={W - pad.r}
                y1={y(v)}
                y2={y(v)}
                className="grid"
              />
              <text
                x={pad.l - 8}
                y={y(v) + 4}
                textAnchor="end"
                className="axis"
              >
                {fmt(v)}
              </text>
            </g>
          ))}
          <path d={d} className="sr-line" />
          {series.map((p) =>
            p.i === 0 ? (
              <circle
                key="start"
                cx={x(0)}
                cy={y(p.sr)}
                r="4"
                className="dot start"
              />
            ) : (
              <circle
                key={p.id || p.i}
                cx={x(p.i)}
                cy={y(p.sr)}
                r={hover === p.i - 1 ? 6 : 4.5}
                className={`dot ${resultClass(p.won)}`}
              />
            ),
          )}
          {pts.map((p, i) => (
            <rect
              key={`hit-${i}`}
              x={x(i + 1) - (W - pad.l - pad.r) / Math.max(1, n) / 2}
              y={0}
              width={(W - pad.l - pad.r) / Math.max(1, n)}
              height={H}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onClick={() => onOpen?.(p.id, p)}
              style={{ cursor: onOpen ? "pointer" : "default" }}
            />
          ))}
          <text x={x(0)} y={H - 8} textAnchor="start" className="axis">
            start
          </text>
          <text x={x(n)} y={H - 8} textAnchor="end" className="axis">
            game {n}
          </text>
        </svg>
        {h && (
          <div
            className="session-tip"
            style={{ left: `${(x(hover + 1) / W) * 100}%` }}
          >
            <God icon={h.godIcon} name={h.god} size={26} />
            <span>
              <b>
                Game {hover + 1} ·{" "}
                <i className={h.won === true ? "win" : h.won === false ? "loss" : "muted"}>
                  {resultWord(h.won)}
                </i>
              </b>
              <small>
                {h.god} · {h.kills}/{h.deaths}/{h.assists} ·{" "}
                {Number.isFinite(h.delta) ? `${signed(h.delta)} SR` : ""} →{" "}
                {fmt(h.sr)}
              </small>
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- one screen, any monitor ---------- */

/**
 * Scales its content to the space below the header: smaller on a 1080p screen so
 * nothing scrolls, larger on a 1440p screen so text and icons use the room. When
 * the width runs out first, rows stretch to fill the height that is left.
 */
const FIT_WATCH =
  ".scout-row, .scout-top, .pick-row, .pick-list, .team-head, .scoreboard, .board-score, .objectives, .pick-gods";

function FitScreen({
  children,
  minWidth = 1200,
  min = 0.5,
  max = 2.2,
  contentKey = "",
}) {
  const outer = useRef(null);
  const inner = useRef(null);
  const cap = useRef({ key: "", z: Infinity });
  const fit = useCallback(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const availW = o.clientWidth;
    const availH = o.clientHeight;
    if (!availW || !availH) return;
    // A new size or new content (profiles loading in) gets a fresh overflow cap.
    const key = `${availW}x${availH}:${contentKey}`;
    if (cap.current.key !== key) cap.current = { key, z: Infinity };
    let z = Number(i.style.zoom) || 1;
    // Measure the natural height (no stretching) at the current width.
    const minH = i.style.minHeight;
    i.style.minHeight = "0px";
    const naturalH = i.offsetHeight;
    // Content wider than its box means this zoom is too large for the layout.
    let worst = i.scrollWidth / Math.max(1, i.clientWidth);
    for (const el of i.querySelectorAll(FIT_WATCH)) {
      if (el.clientWidth > 0)
        worst = Math.max(worst, el.scrollWidth / el.clientWidth);
    }
    if (worst > 1.01)
      cap.current.z = Math.min(cap.current.z, (z / worst) * 0.98);
    i.style.minHeight = minH;
    if (!naturalH) return;
    let next = Math.min(
      (availH / naturalH) * 0.995,
      max,
      cap.current.z,
      availW / minWidth,
    );
    next = Math.max(min, Math.floor(next * 100) / 100);
    if (Math.abs(next - z) >= 0.01) z = next;
    const width = `${Math.floor(availW / z)}px`;
    const height = `${Math.floor(availH / z)}px`;
    if (i.style.zoom !== String(z)) i.style.zoom = String(z);
    if (i.style.width !== width) i.style.width = width;
    if (i.style.minHeight !== height) i.style.minHeight = height;
  }, [min, max, contentKey]);
  useLayoutEffect(() => {
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    };
    const ro = new ResizeObserver(schedule);
    if (outer.current) ro.observe(outer.current);
    if (inner.current?.firstElementChild)
      ro.observe(inner.current.firstElementChild);
    fit();
    // A second pass after the width settles.
    frame = requestAnimationFrame(fit);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [fit]);
  return (
    <div className="fit-outer" ref={outer}>
      <div className="fit-inner" ref={inner}>
        {children}
      </div>
    </div>
  );
}

/* ---------- app ---------- */

export default function App() {
  if (typeof window !== "undefined" && window.location.hash === "#mini")
    return (
      <ViewGuard resetKey="mini">
        <Mini />
      </ViewGuard>
    );
  return <Main />;
}

function usePolledState(ms = 1500) {
  const [state, setState] = useState(null);
  const versionRef = useRef(-1);
  const pull = useCallback(async () => {
    try {
      const next = await api(`/api/state?since=${versionRef.current}`, { timeout: 5000 });
      if (!next.same && next.version !== versionRef.current) {
        versionRef.current = next.version;
        setState(next);
      }
    } catch {
      /* next poll */
    }
  }, []);
  useEffect(() => {
    pull();
    const id = setInterval(pull, ms);
    return () => clearInterval(id);
  }, [pull, ms]);
  return { state, setState, pull, versionRef };
}



/** Copies a card on screen to the clipboard and saves it as a PNG (desktop app only). */
async function captureCard(el, name) {
  const r = el?.getBoundingClientRect();
  if (!r) return { note: "Nothing to copy." };
  const res = await api("/api/window/capture", {
    method: "POST",
    body: { x: r.left, y: r.top, width: r.width, height: r.height, name },
  }).catch(() => null);
  if (!res?.ok) return { note: res?.reason || "Copying needs the desktop app." };
  return {
    path: res.path,
    note:
      res.copied === false
        ? "Saved to Pictures › Smite 2 Tracker. The clipboard was busy, so it was not copied."
        : "Copied. Paste it into Discord, or find the PNG in Pictures › Smite 2 Tracker.",
  };
}

/* ---------- 1.16: your play ---------- */

/** A nudge after a losing run in the current session. */
function StreakBanner({ streak, limit }) {
  const [hidden, setHidden] = useState(null);
  const n = Number(limit);
  if (!n || !streak || streak.won || streak.count < n || hidden === streak.lastId) return null;
  return (
    <div className="streak-banner card">
      <b>{streak.count} losses in a row.</b>
      <span>Good moment for a short break: stretch, grab some water, and queue again fresh.</span>
      <span className="grow" />
      <button className="btn ghost small-btn" onClick={() => setHidden(streak.lastId)}>
        Dismiss
      </button>
    </div>
  );
}

function GoalBar({ goal, small }) {
  if (!goal) return null;
  return (
    <span className={`goal-bar ${small ? "small" : ""} ${goal.done ? "done" : ""}`}>
      <i style={{ width: `${Math.round(goal.progress * 100)}%` }} />
    </span>
  );
}

/** Lobby header: how far to your rank goal. */
function GoalChip({ goal, onClick }) {
  if (!goal) return null;
  return (
    <button className="goal-chip" onClick={onClick} title={`Goal: ${goal.name} at ${fmt(goal.target)} SR`}>
      <small>{goal.done ? "Reached" : "Goal"}</small>
      <b>{goal.name}</b>
      <GoalBar goal={goal} small />
      <small>{goal.done ? "✓" : `${fmt(goal.left)} to go`}</small>
    </button>
  );
}

function GoalCard({ goal, tiers, sr, state }) {
  const rows = useHistory(state);
  const forecast = useMemo(() => (goal && !goal.done ? goalForecast(rows || [], goal.left) : null), [rows, goal?.left, goal?.done]);
  const set = (name) => api("/api/settings", { method: "POST", body: { goal: name || null } }).catch(() => {});
  const next = (tiers || []).find((t) => Number.isFinite(sr) && t.sr > sr);
  return (
    <section className="card goal-card">
      <div className="card-head">
        <span>RANK GOAL</span>
        <span className="muted">
          <select value={goal?.name || ""} onChange={(e) => set(e.target.value)}>
            <option value="">No goal</option>
            {(tiers || []).map((t) => (
              <option key={t.name} value={t.name}>
                {t.name} ({fmt(t.sr)} SR)
              </option>
            ))}
          </select>
        </span>
      </div>
      {goal ? (
        <div className="goal-body">
          <Rank tier={tierForSr(goal.target)} sr={goal.target} size={46} />
          <div className="goal-main">
            <div className="goal-line">
              <b>{goal.done ? `${goal.name} reached` : `${goal.name}`}</b>
              <span className="muted">
                {fmt(goal.sr)} / {fmt(goal.target)} SR
              </span>
              <span className="grow" />
              <b className={goal.done ? "win" : ""}>{goal.done ? "Done!" : `${fmt(goal.left)} SR to go`}</b>
            </div>
            <GoalBar goal={goal} />
            <small className="muted">
              {goal.done
                ? next
                  ? `Next up: ${next.name} at ${fmt(next.sr)} SR.`
                  : "Top of the ladder."
                : `${pct(goal.progress)} of the way from ${goal.fromTier ? `the start of ${goal.fromTier}` : ''} (${fmt(goal.from)} SR). About ${Math.max(1, Math.ceil(goal.left / 60))} more wins than losses, at roughly 60 SR a win.`}
            </small>
            {forecast && (
              <small className="goal-forecast" title={`Average SR change over your last ${forecast.sample} games that list one`}>
                {forecast.games
                  ? `At your last ${forecast.sample} games' pace (${signed(Math.round(forecast.perGame * 10) / 10)} SR a game), ${goal.name} in about ${plural(forecast.games, "game")}.`
                  : forecast.reason}
              </small>
            )}
          </div>
          {goal.done && next && (
            <button className="btn accent small-btn" onClick={() => set(next.name)}>
              Set {next.name}
            </button>
          )}
        </div>
      ) : (
        <div className="goal-body empty-goal">
          <span className="muted">Pick a rank to aim for and track your progress here and in the lobby.</span>
          {next && (
            <button className="btn accent small-btn" onClick={() => set(next.name)}>
              Aim for {next.name}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function RoleRows({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.games));
  return (
    <div className="role-rows">
      {rows.map((r) => (
        <div key={r.name} className="role-row" title={`${r.name}: ${r.games} games, ${pct(r.winRate)} win rate`}>
          <Role role={r.name} size={18} />
          <span className="role-name">{r.name}</span>
          <span className="role-bar">
            <i style={{ width: `${(r.games / max) * 100}%` }} />
          </span>
          <small className="muted">{gamesLabel(r.games)}</small>
          <b className={r.winRate >= 0.5 ? "win" : "loss"}>{pct(r.winRate)}</b>
        </div>
      ))}
    </div>
  );
}

/** Season per-role win rates from the profile, and this week's from saved games. */
function RolesCard({ profile, week }) {
  const season = (profile?.topRoles || []).map((r) => ({ name: r.role, games: r.games || 0, winRate: r.winRate ?? 0 }));
  if (!season.length && !week?.roles?.length) return null;
  return (
    <section className="card roles-card">
      <div className="card-head">
        <span>ROLES</span>
        <span className="muted">Win rate by role</span>
      </div>
      <div className="roles-cols">
        {season.length > 0 && (
          <div>
            <h4>This season</h4>
            <RoleRows rows={season} />
          </div>
        )}
        {week?.roles?.length > 0 && (
          <div>
            <h4>Last 7 days</h4>
            <RoleRows rows={week.roles} />
          </div>
        )}
      </div>
    </section>
  );
}

function WeekCard({ week, onShare }) {
  if (!week) return null;
  return (
    <section className="card week-card">
      <div className="card-head">
        <span>LAST 7 DAYS</span>
        <span className="muted">
          From games the app has seen on your profile{" "}
          <button className="btn ghost small-btn" onClick={onShare}>
            Weekly card
          </button>
        </span>
      </div>
      <div className="week-stats">
        <span>
          <b>
            <i className="win">{week.wins}W</i> <i className="loss">{week.losses}L</i>
          </b>
          <small>{pct(week.winRate)} win rate</small>
        </span>
        <span>
          <b className={(week.delta || 0) >= 0 ? "win" : "loss"}>{Number.isFinite(week.delta) ? `${signed(week.delta)} SR` : "—"}</b>
          <small>
            {Number.isFinite(week.startSr) && Number.isFinite(week.endSr) ? `${fmt(week.startSr)} → ${fmt(week.endSr)}` : "SR change"}
          </small>
        </span>
        <span>
          <b>{week.games}</b>
          <small>games over {week.days} {week.days === 1 ? "day" : "days"}</small>
        </span>
        <span>
          <b>{week.longestWin}</b>
          <small>longest win streak</small>
        </span>
      </div>
      <div className="week-gods">
        {week.gods.slice(0, 5).map((g) => (
          <span key={g.name} className="god-chip">
            <God icon={g.icon} name={g.name} size={36} />
            <small>
              <b>{g.name}</b>
              <span>
                {gamesLabel(g.games)} · <i className={g.winRate >= 0.5 ? "win" : "loss"}>{pct(g.winRate)}</i>
              </span>
            </small>
          </span>
        ))}
      </div>
    </section>
  );
}

function WeekSummary({ week, profile, onClose }) {
  const card = useRef(null);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(null);
  const startTier = tierForSr(week.startSr);
  const endTier = tierForSr(week.endSr);
  async function copy() {
    setNote("Copying…");
    const res = await captureCard(card.current, `week-${week.to.slice(0, 10)}`);
    if (res.path) setSaved(res.path);
    setNote(res.note);
  }
  const range = `${new Date(week.from).toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${new Date(week.to).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal session-modal">
        <div className="share-card" ref={card}>
          <div className="share-top">
            <img src="./icon.png" alt="" />
            <span>
              <b>{profile?.name || "My week"}</b>
              <small>
                Week recap · {range} · {week.games} games
              </small>
            </span>
            <span className="grow" />
            <span className={`share-delta ${(week.delta || 0) >= 0 ? "win" : "loss"}`}>
              {Number.isFinite(week.delta) ? `${signed(week.delta)} SR` : ""}
            </span>
          </div>
          <div className="share-mid">
            <div className="share-rank">
              <Rank tier={startTier} sr={week.startSr} size={52} />
              <span>
                <small>START</small>
                <b>{fmt(week.startSr)}</b>
                <small>{startTier?.name || ""}</small>
              </span>
              <span className="arrow">→</span>
              <Rank tier={endTier} sr={week.endSr} size={52} />
              <span>
                <small>NOW</small>
                <b>{fmt(week.endSr)}</b>
                <small>{endTier?.name || ""}</small>
              </span>
            </div>
            <div className="share-stats">
              <span>
                <b>
                  <i className="win">{week.wins}W</i> <i className="loss">{week.losses}L</i>
                </b>
                <small>{pct(week.winRate)} win rate</small>
              </span>
              <span>
                <b>
                  {week.kills}/{week.deaths}/{week.assists}
                </b>
                <small>{ratio(week.deaths ? (week.kills + week.assists) / week.deaths : week.kills + week.assists)} KDA</small>
              </span>
            </div>
          </div>
          <div className="share-games">
            {week.gods.map((g) => (
              <span key={g.name} className={`share-game ${g.winRate >= 0.5 ? "w" : "l"}`}>
                <God icon={g.icon} name={g.name} size={34} />
                <small>
                  {g.wins}-{g.games - g.wins}
                </small>
              </span>
            ))}
          </div>
          <div className="share-foot">
            {week.roles[0] && (
              <span>
                Main role: <b>{week.roles[0].name}</b> ({pct(week.roles[0].winRate)})
              </span>
            )}
            {week.best && (
              <span>
                Best game: <b>{week.best.god}</b> {week.best.kills}/{week.best.deaths}/{week.best.assists}
              </span>
            )}
            <span className="grow" />
            <small>SMITE 2 TRACKER</small>
          </div>
        </div>
        <div className="modal-actions">
          {note && <small className="muted">{note}</small>}
          <span className="grow" />
          {saved && (
            <button className="btn ghost" onClick={() => api("/api/window/reveal", { method: "POST", body: { path: saved } }).catch(() => {})}>
              Show file
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
          <button className="btn accent" onClick={copy}>
            Copy image
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- 1.16: look, sounds ---------- */

const SCOUT_COLUMN_WIDTHS = {
  rank: "124px",
  season: "108px",
  roles: "70px",
  gods: "240px",
};

/** Accent colour, layout density and Scout columns live on the root element. */
function useLook(settings) {
  const accent = settings?.accent || "teal";
  const density = settings?.density || "comfy";
  const hide = settings?.scoutHide || "";
  const font = settings?.font || "default";
  const text = settings?.textSize || "1";
  const bg = settings?.background && settings.background !== "none";
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.font = font;
    root.style.setProperty("--text", text);
    root.dataset.backdrop = bg ? "on" : "off";
  }, [font, text, bg]);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.accent = accent;
    root.dataset.density = density;
    const hidden = hide.split(",").filter(Boolean);
    if (hidden.length) {
      root.dataset.scoutHide = hidden.join(" ");
      const cols = ["minmax(200px, 1fr)", ...["rank", "season", "roles", "gods"].filter((c) => !hidden.includes(c)).map((c) => SCOUT_COLUMN_WIDTHS[c])];
      root.style.setProperty("--scout-cols", cols.join(" "));
    } else {
      delete root.dataset.scoutHide;
      root.style.removeProperty("--scout-cols");
    }
  }, [accent, density, hide]);
}

let audio = null;
/** Short synthesized sounds, so no sound files ship with the app. */
function playMatchSound(name) {
  if (name === "custom") {
    const el = new Audio(`/sounds/match?${Date.now()}`);
    el.volume = 0.9;
    el.play().catch(() => {});
    return;
  }
  const notes = {
    chime: [
      ["sine", 880, 0, 0.35],
      ["sine", 1320, 0.18, 0.5],
    ],
    horn: [
      ["sawtooth", 196, 0, 0.7],
      ["sawtooth", 247, 0, 0.7],
      ["sawtooth", 294, 0, 0.7],
    ],
    ping: [
      ["triangle", 1568, 0, 0.16],
      ["triangle", 1568, 0.2, 0.16],
      ["triangle", 2093, 0.4, 0.3],
    ],
  }[name];
  if (!notes) return;
  try {
    audio = audio || new AudioContext();
    if (audio.state === "suspended") audio.resume();
    const t0 = audio.currentTime + 0.02;
    const out = audio.createGain();
    out.gain.value = name === "horn" ? 0.12 : 0.25;
    if (name === "horn") {
      const lp = audio.createBiquadFilter();
      lp.frequency.value = 1400;
      out.connect(lp).connect(audio.destination);
    } else out.connect(audio.destination);
    for (const [type, freq, start, len] of notes) {
      const osc = audio.createOscillator();
      const env = audio.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      env.gain.setValueAtTime(0.0001, t0 + start);
      env.gain.exponentialRampToValueAtTime(1, t0 + start + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + start + len);
      osc.connect(env).connect(out);
      osc.start(t0 + start);
      osc.stop(t0 + start + len + 0.05);
    }
  } catch {
    /* no audio device */
  }
}
window.__playMatchSound = playMatchSound;

/**
 * The Friends page: everyone you tagged Friend, who is in a match right now,
 * and how they are doing. Reads only what the app already saved; "Check now"
 * opens their profiles again.
 */
function Friends({ state, onPlayer, onOpen }) {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const streamer = Boolean(state.settings?.streamer);
  const watch = Boolean(state.settings?.friendWatch);
  const { onCompare } = useContext(Extras);
  const notesKey = Object.entries(state.notes || {})
    .filter(([, n]) => n?.tags?.includes("friend"))
    .map(([id]) => id)
    .join(",");
  const liveKey = (state.friendsLive || []).map((f) => `${f.id}:${f.matchId}`).join(",");
  const mutedKey = (state.settings?.friendMuted || []).join(",");
  useEffect(() => {
    let alive = true;
    api("/api/friends")
      .then((r) => alive && setRows(r.friends || []))
      .catch(() => alive && setRows([]));
    return () => {
      alive = false;
    };
  }, [notesKey, liveKey, mutedKey]);
  const post = async (path, body) => {
    const r = await api(path, { method: "POST", body, timeout: 120000 }).catch((e) => ({ ok: false, reason: String(e.message || e) }));
    if (r.friends) setRows(r.friends);
    setMessage(r.ok ? "" : r.reason || "That did not work.");
    return r;
  };
  const youId = state.profile?.id || state.player?.id;
  const live = (rows || []).filter((f) => f.live).length;
  const name = (f) => (streamer ? "Friend" : f.name || "Friend");
  return (
    <section className="friends-page">
      <div className="friends-head card">
        <div>
          <h2>FRIENDS</h2>
          <p className="muted">
            {rows == null
              ? "Loading…"
              : !rows.length
                ? "No friends yet. Add one below, or tag a player Friend with the ✎ note button."
                : live
                  ? `${plural(live, "friend is", "friends are")} in a match right now.`
                  : "Nobody is in a match right now."}
          </p>
        </div>
        <div className="grow" />
        <label className="switch-row" title="Checks each friend's public profile about every 3 minutes (once a minute in turn with more than 3 friends). Same as Settings › Friends watch list.">
          <input type="checkbox" checked={watch} onChange={(e) => api("/api/settings", { method: "POST", body: { friendWatch: e.target.checked } }).catch(() => {})} />
          Watch for matches
        </label>
        <label className="switch-row" title="A Windows notification when a friend goes into a match. Off: they still show here, without the pop-up.">
          <input type="checkbox" checked={state.settings?.friendLiveAlert !== false} disabled={!watch} onChange={(e) => api("/api/settings", { method: "POST", body: { friendLiveAlert: e.target.checked } }).catch(() => {})} />
          Notifications
        </label>
        <button
          type="button"
          className="btn ghost"
          disabled={busy || !rows?.length}
          onClick={async () => {
            setBusy(true);
            await post("/api/friends/check", {});
            setBusy(false);
          }}
        >
          {busy ? "Checking…" : "Check now"}
        </button>
      </div>
      <div className="friends-add">
        <span className="muted">Add a friend:</span>
        <Search
          onPick={(p) => {
            if (p.id === youId) return setMessage("That is you.");
            post("/api/friends", { id: p.id, name: p.name, friend: true }).then((r) => r.ok && showToast(`${streamer ? "Player" : p.name || "Player"} added to friends.`));
          }}
        />
        {!watch && rows?.length > 0 && <span className="muted">Turn on Watch for matches to hear when a friend starts one.</span>}
      </div>
      {message && <div className="empty card">{message}</div>}
      <div className="friends-list">
        {(rows || []).map((f) => {
          const t = f.together || {};
          return (
            <div key={f.id} className={`friend-row card ${f.live ? "live" : ""}`}>
              <Rank tier={f.tier} sr={f.sr} size={36} />
              <div className="friend-main">
                <button type="button" className="friend-name" onClick={() => onPlayer({ id: f.id, name: f.name })} title="Open profile">
                  {name(f)}
                </button>
                <div className="friend-sub muted">
                  <span className={tierClass(f.tier)}>{f.tier?.name || "Unranked"}</span>
                  {Number.isFinite(f.sr) ? ` · ${fmt(f.sr)} SR` : ""}
                  {f.lastPlayed && (
                    <>
                      {" · last played "}
                      <Ago at={f.lastPlayed} every={60_000} />
                    </>
                  )}
                  {!f.checkedAt && " · not checked yet"}
                </div>
              </div>
              <div className="friend-status">
                {f.live ? (
                  <button type="button" className="btn small-btn live-btn" onClick={() => onOpen(f.live.matchId)} title="Open their match board and scout their lobby">
                    <span className="dot" /> {f.live.withYou ? "In your match" : "In a match"}{f.live.god && !streamer ? ` · ${f.live.god}` : ""} · <Ago at={f.live.since} every={30_000} />
                  </button>
                ) : (
                  <span className="muted">Not in a match</span>
                )}
              </div>
              <div className="friend-form" title="Last 5 games, newest first">
                {f.form?.length ? f.form.map((m, i) => <i key={m.id || i} className={m.won === true ? "w" : m.won === false ? "l" : "n"} />) : <small className="muted">No games seen</small>}
              </div>
              <div className="friend-today">
                {f.today ? (
                  <>
                    <b>
                      Today {f.today.wins}–{f.today.losses}
                    </b>
                    {Number.isFinite(f.today.delta) && <small className={f.today.delta >= 0 ? "win" : "loss"}> {signed(f.today.delta)} SR</small>}
                  </>
                ) : (
                  <small className="muted">No games today</small>
                )}
              </div>
              <div className="friend-together" title="From the finished match boards the app saved">
                {t.with ? `With you: ${plural(t.with, "game")}, ${plural(t.withWins, "win")}` : !t.against ? <span className="muted">No saved games together</span> : null}
                {t.against ? (
                  <small className={t.with ? "muted" : ""}>
                    {t.with ? " · " : ""}Against you: {plural(t.against, "game")}, you won {t.againstWins}
                  </small>
                ) : null}
              </div>
              <div className="friend-actions">
                <button
                  type="button"
                  className={`btn ghost small-btn bell ${f.muted ? "off" : ""}`}
                  title={f.muted ? "Alerts for this friend are off. Click to turn them on." : "You get an alert when this friend starts a match. Click to turn it off."}
                  aria-label={f.muted ? "Turn alerts on" : "Turn alerts off"}
                  onClick={() => post("/api/friends/mute", { id: f.id, muted: !f.muted })}
                >
                  {f.muted ? "🔕" : "🔔"}
                </button>
                <button type="button" className="btn ghost small-btn" onClick={() => onCompare({ id: f.id, name: f.name })}>
                  Compare
                </button>
                <button
                  type="button"
                  className="btn ghost small-btn"
                  title="Remove the Friend tag. The rest of your note stays."
                  onClick={() =>
                    post("/api/friends", { id: f.id, friend: false }).then(
                      (r) => r.ok && showToast(`${name(f)} removed from friends.`, { label: "Undo", run: () => post("/api/friends", { id: f.id, name: f.name, friend: true }) }),
                    )
                  }
                >
                  Remove
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Friends you tagged who are in a match right now (Settings › Friends watch list). */
function FriendsLive({ friends, streamer, onOpen }) {
  if (!friends?.length) return null;
  return (
    <div className="friends-live card">
      <span className="dot" />
      <b>{friends.length === 1 ? "A friend is in a match" : `${friends.length} friends are in a match`}</b>
      {friends.map((f) => (
        <button key={f.id} type="button" className="btn ghost small-btn" onClick={() => onOpen(f.matchId)} title="Open their match board">
          {streamer ? "Friend" : f.name || "Friend"}
          {f.god && !streamer ? ` · ${f.god}` : ""} · <Ago at={f.since} every={30_000} />
        </button>
      ))}
    </div>
  );
}

/** When Smitesource stops the app or a page looks different, say so where it is seen, with a retry. */
function StatusBanner({ status, onRetry }) {
  const [busy, setBusy] = useState(false);
  if (!status?.error) return null;
  return (
    <div className={`status-banner card ${status.blocked ? "blocked" : ""}`} role="alert">
      <span>
        <b>
          {status.hardBlock
            ? "Smitesource has blocked your connection for now."
            : status.blocked
              ? "Smitesource paused the app for a moment."
              : "The last check did not work."}
        </b>{" "}
        <span className="muted">
          {status.hardBlock
            ? `Cloudflare (Smitesource's firewall) is blocking your internet connection, so the site won't open in your browser either. It usually lifts by itself within a few hours. Until then the app shows your saved data and only tries again every 30 minutes${status.retryAt ? ` (next try ${new Date(status.retryAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })})` : ""}, so it doesn't make the block last longer. Restarting your router can clear it sooner if it gives you a new address.`
            : status.blocked
              ? "This is Cloudflare's bot check. It usually clears by itself within a few minutes; the app keeps trying."
              : status.error}
        </span>
      </span>
      <button
        type="button"
        className="btn ghost small-btn"
        disabled={busy || status.checking}
        onClick={async () => {
          setBusy(true);
          await onRetry().catch(() => {});
          setBusy(false);
        }}
      >
        {busy || status.checking ? "Checking…" : "Try again"}
      </button>
    </div>
  );
}

const APP_KEYS = [
  ["?", "Show this list"],
  ["Ctrl+K", "Jump to any player, god, tab or setting"],
  ["Esc", "Go back from a player or an opened match, or close a window"],
  ["Ctrl+V", "Paste a ban-screen screenshot to read the enemy names"],
  ["Enter", "Pick the highlighted player in search"],
  ["↑ ↓", "Move through search results"],
];

/**
 * Ctrl+K: one box to jump anywhere. Tabs, settings pages, players you know
 * (recent, friends, duo, tagged), any player by search, and gods (opens
 * your games on that god).
 */
function CommandSearch({ state, onClose, onTab, onPlayer }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const { rows: found } = useSuggestions(q.trim().length >= 3 ? q : "");
  const streamer = Boolean(state.settings?.streamer);
  const items = useMemo(() => {
    const out = [];
    for (const [k, label] of Object.entries(TAB_LABELS)) out.push({ kind: "Tab", label, run: () => onTab(k) });
    for (const [k, label] of SETTINGS_PAGES) out.push({ kind: "Settings", label, run: () => window.dispatchEvent(new CustomEvent("s2-open-settings", { detail: k })) });
    out.push({ kind: "App", label: "Check for updates", run: () => window.dispatchEvent(new Event("s2-check-update")) });
    const people = new Map();
    const add = (id, name, why) => id && !people.has(id) && people.set(id, { id, name, why });
    if (state.duo?.id) add(state.duo.id, state.duo.name, "duo");
    for (const [id, n] of Object.entries(state.notes || {})) add(id, n?.name, n?.tags?.includes("friend") ? "friend" : "tagged");
    for (const r of state.recent || []) add(r.id, r.name, "recent");
    for (const p of people.values()) {
      if (!p.name) continue;
      out.push({ kind: `Player · ${p.why}`, label: streamer ? "Player" : p.name, search: p.name, run: () => onPlayer({ id: p.id, name: p.name }) });
    }
    for (const g of GODS) out.push({ kind: "God", label: g.name, hint: "your games on it", run: () => {
      window.__pendingGodFilter = g.name;
      onTab("matches");
      setTimeout(() => window.dispatchEvent(new CustomEvent("s2-filter-god", { detail: g.name })), 50);
    } });
    return out;
  }, [state.duo?.id, state.notes, state.recent, streamer]);
  const text = q.trim().toLowerCase();
  const shown = useMemo(() => {
    const match = (it) => !text || `${it.search || it.label} ${it.kind}`.toLowerCase().includes(text);
    const list = items.filter(match);
    // Starts-with first, then the rest.
    list.sort((a, b) => Number(!(a.search || a.label).toLowerCase().startsWith(text)) - Number(!(b.search || b.label).toLowerCase().startsWith(text)));
    const known = new Set(list.map((it) => it.search || it.label));
    const searched = (found || [])
      .filter((r) => r.id && !known.has(r.name))
      .map((r) => ({ kind: "Player · search", label: streamer ? "Player" : r.name, run: () => onPlayer({ id: r.id, name: r.name }) }));
    return [...list.slice(0, 12), ...searched.slice(0, 6)];
  }, [items, text, found, streamer]);
  useEffect(() => setActive(0), [text]);
  const pick = (it) => {
    onClose();
    it?.run();
  };
  return createPortal(
    <div className="modal-back command-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card command-modal" role="dialog" aria-label="Jump to">
        <input
          autoFocus
          value={q}
          placeholder="Jump to a player, god, tab or setting…"
          spellCheck={false}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              onClose();
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => Math.min(shown.length - 1, i + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              pick(shown[active]);
            }
          }}
        />
        <ul className="command-list">
          {shown.map((it, i) => (
            <li key={`${it.kind}:${it.label}:${i}`}>
              <button type="button" className={i === active ? "on" : ""} onMouseEnter={() => setActive(i)} onClick={() => pick(it)}>
                <span>{it.label}</span>
                <small className="muted">
                  {it.kind}
                  {it.hint ? ` · ${it.hint}` : ""}
                </small>
              </button>
            </li>
          ))}
          {!shown.length && <li className="muted empty-cmd">{text.length < 3 ? "Nothing yet. Type 3 letters to search players too." : "Nothing found."}</li>}
        </ul>
      </div>
    </div>,
    document.body,
  );
}

/** Every key the app listens to, in one list (press ?). */
function Shortcuts({ state, onClose }) {
  const [info] = useWindowInfo();
  const st = state.settings || {};
  const keyOf = (action) => (action === "mini" ? st.hotkey || "" : st.hotkeys?.[action] || "");
  const rows = HOTKEY_ROWS.filter(([a]) => keyOf(a));
  const failed = (action) => (action === "mini" ? info && "hotkey" in info && info.hotkey !== keyOf(action) : info?.hotkeys && action in info.hotkeys && info.hotkeys[action] !== keyOf(action));
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card shortcuts-modal">
        <div className="settings-top">
          <h2>Keyboard shortcuts</h2>
          <button className="btn ghost" onClick={onClose}>
            Done
          </button>
        </div>
        <div className="settings-grid two">
          <section>
            <h3>Anywhere in Windows</h3>
            <p className="muted small">These work while Smite 2 has focus too. Change them in Settings › Hotkeys.</p>
            {rows.length ? (
              rows.map(([action, label]) => (
                <div key={action} className="shortcut-row">
                  <kbd className={failed(action) ? "failed" : ""} title={failed(action) ? "Another app is using this key" : ""}>
                    {keyOf(action)}
                  </kbd>
                  <span>{label}</span>
                </div>
              ))
            ) : (
              <p className="muted small">No hotkeys set.</p>
            )}
          </section>
          <section>
            <h3>In this window</h3>
            {APP_KEYS.map(([key, label]) => (
              <div key={key} className="shortcut-row">
                <kbd>{key}</kbd>
                <span>{label}</span>
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Once after an update: what changed, in plain words. */
function WhatsNew({ seen, onClose }) {
  const entries = changesSince(seen, RELEASE).slice(0, 3);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  if (!entries.length) return null;
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card whatsnew-modal">
        <img src="./icon.png" alt="" />
        <h2>What's new in {RELEASE}</h2>
        {entries.map((e, i) => (
          <section key={e.version}>
            {(i > 0 || entries.length > 1) && <h3>{e.version}</h3>}
            <ul>
              {e.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
        <div className="modal-actions">
          <button className="btn accent" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Main() {
  const { state, setState, pull, versionRef } = usePolledState(1500);
  useLook(state?.settings);
  const [chosenTab, setTab] = useState(null);
  const tab = chosenTab || state?.settings?.startTab || "lobby";
  const [ban, setBan] = useState(null); // ban-screen reader panel
  const [opened, setOpened] = useState(null); // { id, listed, match, loading, reason }
  const [views, setViews] = useState({}); // match id -> "scout" | "board"
  const [person, setPerson] = useState(null); // { id, name } of a player opened from the lobby
  // Where Back goes: the player pages and matches opened before this one, newest last.
  const [trail, setTrail] = useState([]);
  useEffect(() => {
    if (!person && !opened) setTrail([]);
  }, [person, opened]);
  const [compare, setCompare] = useState(null); // { id, name } of a player next to you
  const [sharing, setSharing] = useState(false);
  const [sharingWeek, setSharingWeek] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [command, setCommand] = useState(false);
  const [whatsNew, setWhatsNew] = useState(null); // the version you had before this update

  // "?" lists every shortcut.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === "k" || e.key === "K")) {
        if (document.querySelector(".ban-modal")) return;
        e.preventDefault();
        setCommand((v) => !v);
        return;
      }
      if (e.key !== "?" || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      // Not while recording a hotkey or reading another window.
      if (document.querySelector(".settings-modal, .ban-modal, .compare-modal")) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "")) return;
      setShortcuts((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // After an update, "What's new" opens once. A fresh install only records the version.
  const seenVersion = state?.settings?.seenVersion;
  const hasPlayer = Boolean(state?.player);
  // Where you were (tab, player page, match board), so an update's restart can come back to it.
  useEffect(() => {
    try {
      localStorage.setItem(
        PLACE_KEY,
        JSON.stringify({ tab, person: person?.id ? { id: person.id, name: person.name || null } : null, match: opened?.id || null, at: Date.now() }),
      );
    } catch {
      /* private storage off: start on the usual tab */
    }
  }, [tab, person?.id, opened?.id]);
  const placeRead = useRef(null);
  if (placeRead.current == null) {
    try {
      placeRead.current = JSON.parse(localStorage.getItem(PLACE_KEY) || "null") || false;
    } catch {
      placeRead.current = false;
    }
  }

  useEffect(() => {
    if (seenVersion == null || seenVersion === RELEASE || !state) return;
    // Just updated: go back to where you were, if that was in the last half hour.
    const place = placeRead.current;
    if (place && Date.now() - place.at < 30 * 60_000) {
      if (TAB_LABELS[place.tab]) setTab(place.tab);
      if (place.person?.id) setPerson(place.person);
      else if (place.match) openMatch(place.match, null);
    }
    if (hasPlayer && changesSince(seenVersion, RELEASE).length) setWhatsNew(seenVersion);
    api("/api/settings", { method: "POST", body: { seenVersion: RELEASE } }).catch(() => {});
  }, [seenVersion, hasPlayer]);

  useEffect(() => {
    const focus = () =>
      api("/api/refresh", { method: "POST" })
        .then(pull)
        .catch(() => {});
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, [pull]);

  // A newly found live match brings you to the lobby (Scout, or Picks while
  // people are still picking), from any tab or profile, once per match.
  const liveId = state?.lobby?.kind === "live" ? state.lobby.match?.id || state.lobby.pending?.id || null : null;
  const jumpedRef = useRef(null);
  useEffect(() => {
    if (!liveId || jumpedRef.current === liveId) return;
    jumpedRef.current = liveId;
    setOpened(null);
    setPerson(null);
    setTab("lobby");
  }, [liveId]);

  // When a match you watched live ends, a short recap pops up once.
  const [recap, setRecap] = useState(null);
  const seenLiveRef = useRef(new Set());
  const recappedRef = useRef(new Set());
  if (liveId) seenLiveRef.current.add(liveId);
  const endedMatch = state?.lobby?.kind === "last" && state.lobby.match?.complete ? state.lobby.match : null;
  useEffect(() => {
    if (!endedMatch || !seenLiveRef.current.has(endedMatch.id) || recappedRef.current.has(endedMatch.id)) return;
    recappedRef.current.add(endedMatch.id);
    if (state?.settings?.recap === false) return;
    const youIn = [...endedMatch.order, ...endedMatch.chaos].some((p) => p.profileId === (state.profile?.id || state.player?.id));
    if (youIn) setRecap(endedMatch);
  }, [endedMatch?.id]);

  // Hotkeys and the ban-screen key arrive from the desktop app as commands.
  const commandRef = useRef(null);
  commandRef.current = (cmd) => {
    if (cmd?.type === "tab") {
      setOpened(null);
      setPerson(null);
      setTab(cmd.tab);
    } else if (cmd?.type === "view") {
      setOpened(null);
      setPerson(null);
      setTab("lobby");
      const id = state?.lobby?.match?.id;
      if (id) setViews((v) => ({ ...v, [id]: cmd.view }));
    } else if (cmd?.type === "banshot") {
      setBan({ auto: true, at: Date.now() });
    }
  };
  // Pasting a screenshot anywhere (outside a text box) opens the ban-screen reader.
  useEffect(() => {
    const paste = (e) => {
      if (document.querySelector(".ban-modal")) return;
      if (/^(INPUT|TEXTAREA)$/.test(e.target?.tagName || "")) return;
      const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
      if (file) fileToDataUrl(file).then((image) => setBan({ image, at: Date.now() }));
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);
  useEffect(() => {
    window.__command = (cmd) => commandRef.current?.(cmd);
    return () => {
      delete window.__command;
    };
  }, []);

  useEffect(() => {
    const name = state?.profile?.name || state?.player?.name;
    document.title = name ? `${name} · Smite 2 Tracker` : "Smite 2 Tracker";
  }, [state?.profile?.name, state?.player?.name]);

  async function choose(player) {
    setOpened(null);
    setPerson(null);
    setTab("lobby");
    const next = await api("/api/player", { method: "POST", body: { player } });
    versionRef.current = next.version;
    setState(next);
  }

  async function openMatch(id, listed) {
    if (!id) {
      setOpened({
        id: null,
        listed,
        reason: "Smitesource did not list a match page for this game.",
      });
      return;
    }
    setOpened({ id, listed, loading: true });
    try {
      const result = await api(`/api/match?id=${encodeURIComponent(id)}`);
      setOpened((cur) =>
        cur?.id === id
          ? {
              id,
              listed,
              match: result.match || null,
              met: result.met || {},
              reason: result.ok ? null : result.reason,
            }
          : cur,
      );
    } catch {
      setOpened((cur) =>
        cur?.id === id
          ? { id, listed, reason: "The match page did not load in time." }
          : cur,
      );
    }
  }

  // Opening a player or a match from another one remembers the page you were on.
  function remember() {
    if (person || opened) setTrail((t) => [...t.slice(-30), { person, opened }]);
  }
  // Back (and Esc) goes exactly one page back.
  function goBack() {
    const prev = trail[trail.length - 1];
    if (!prev) {
      setPerson(null);
      setOpened(null);
      return;
    }
    setTrail((t) => t.slice(0, -1));
    setPerson(prev.person || null);
    if (prev.opened && prev.opened.id && !prev.opened.match && !prev.opened.reason) openMatch(prev.opened.id, prev.opened.listed);
    else setOpened(prev.opened || null);
  }
  function openFrom(id, listed) {
    remember();
    setPerson(null);
    openMatch(id, listed);
  }

  // Esc goes back from a player or an opened match.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "")) return;
      if (person || opened) goBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (!state) return <div className="boot">Opening…</div>;
  if (!state.player) return <Gate onPick={choose} />;

  const lobby = state.lobby;
  const lobbyId = lobby?.match?.id || null;
  const picking =
    lobby?.kind === "manual" ||
    (lobby?.kind === "live" &&
      lobby.match &&
      [...lobby.match.order, ...lobby.match.chaos].some((p) => !p.god));
  // Typed names only have what Picks needs, so they always show there.
  const startView = state.settings?.startView || "auto";
  const view =
    lobby?.kind === "manual"
      ? "picks"
      : (lobbyId && views[lobbyId]) ||
        (startView !== "auto" ? startView : picking ? "picks" : "scout");
  const setView = (next) =>
    lobbyId && setViews((v) => ({ ...v, [lobbyId]: next }));
  // The lobby tab is the match alone, sized to one screen. Your own profile lives on the Matches tab.
  const lobbyScreen =
    tab === "lobby" && !opened && !person && Boolean(lobby?.match);
  // A match opened from Matches gets the same one-screen board.
  const matchScreen = Boolean(opened) && !person;
  const extras = {
    notes: state.notes || {},
    met: lobby?.met || {},
    streamer: Boolean(state.settings?.streamer),
    youId: state.profile?.id || state.player?.id || null,
    onCompare: (who) => setCompare(who),
    onOpenMatch: (id) => openFrom(id, null),
    matchNotes: state.matchNotes || {},
    matchTags: state.matchTags || {},
    customTags: state.settings?.customTags || [],
  };
  const toMatches = () => {
    setPerson(null);
    setOpened(null);
    setTab("matches");
  };
  const onPlayer = (who) => {
    if (who.id === state.profile?.id) {
      setPerson(null);
      setOpened(null);
      setTab("matches");
      return;
    }
    if (who?.id) api("/api/recent", { method: "POST", body: { id: who.id, name: who.name } }).catch(() => {});
    if (person?.id === who?.id) return;
    remember();
    setPerson(who);
  };

  return (
    <Extras.Provider value={extras}>
      <Backdrop settings={state.settings} profile={state.profile} />
      <div
        className={`shell ${lobbyScreen || (matchScreen && opened?.match) ? "fit" : ""}`}
      >
        <TopBar
          state={state}
          tab={tab}
          setTab={(t) => {
            setTab(t);
            setOpened(null);
            setPerson(null);
          }}
          onLogout={() => choose(null)}
          onPlayer={onPlayer}
        />
        <main key={tab} className={`page tab-fade ${lobbyScreen || matchScreen ? "wide" : ""}`}>
          <StatusBanner
            status={state.status}
            onRetry={() => api("/api/refresh", { method: "POST", timeout: 60000 }).then(pull)}
          />
          <PinSync pins={state.settings?.pins} />
          <RankChangeWatcher profile={state.profile} sound={state.settings?.rankSound !== false} volume={Number(state.settings?.rankVolume ?? 25)} />
          <FriendsLive
            friends={state.settings?.friendWatch && !(tab === "friends" && !person && !opened) ? (state.friendsLive || []).filter((f) => !f.withYou) : []}
            streamer={Boolean(state.settings?.streamer)}
            onOpen={(id) => openFrom(id, null)}
          />
          {!lobbyScreen && !matchScreen && !person && (
            <Header
              profile={state.profile}
              matches={state.matches}
              fallbackName={state.player.name}
            />
          )}
          <ViewGuard
            resetKey={`${tab}:${person?.id || ""}:${opened ? "open" : ""}`}
            onBack={() => {
              setPerson(null);
              setOpened(null);
              setTab("lobby");
            }}
          >
          {person ? (
            <Person
              who={person}
              onTrack={() => choose({ id: person.id, name: person.name })}
              onBack={goBack}
              onOpen={(id, listed) => openFrom(id, listed)}
            />
          ) : opened ? (
            <Opened
              opened={opened}
              onRecap={(m) => setRecap(m)}
              youId={state.profile?.id}
              onBack={goBack}
              onPlayer={onPlayer}
            />
          ) : tab === "lobby" ? (
            <Lobby
              state={state}
              view={view}
              setView={setView}
              onPlayer={onPlayer}
              onSession={toMatches}
              picking={picking}
              onBanShot={() => setBan({ auto: false, at: Date.now() })}
            />
          ) : tab === "stats" ? (
            <GodMastery state={state} onOpen={openMatch} onPlayer={onPlayer} />
          ) : tab === "friends" ? (
            <Friends state={state} onPlayer={onPlayer} onOpen={(id) => openMatch(id, null)} />
          ) : (
            <>
              <StreakBanner streak={state.streak} limit={state.settings?.streakAlert} />
              <SessionChart
                session={state.session}
                onOpen={openMatch}
                onShare={() => setSharing(true)}
              />
              {state.duo?.session?.games > 0 && (
                <SessionChart
                  session={state.duo.session}
                  title={`${(state.duo.name || "DUO").toUpperCase()}'S SESSION`}
                />
              )}
              <FormStrip matches={state.matches} onOpen={openMatch} />
              <div className="play-grid">
                <GoalCard goal={state.goal} tiers={state.tiers} sr={state.profile?.sr} state={state} />
                <WeekCard week={state.week} onShare={() => setSharingWeek(true)} />
                <RolesCard profile={state.profile} week={state.week} />
              </div>
              <VsGodsCard rows={state.vsGods} />
              <MatchHistory state={state} onOpen={openMatch} />
              <Screenshot />
            </>
          )}
          {!lobbyScreen && !matchScreen && (
            <footer className="foot">
              Public Smitesource pages only. This app opens those pages itself,
              the same way your browser would. It never reads or touches Smite
              2.
            </footer>
          )}
          </ViewGuard>
        </main>
        {ban && (
          <BanReader
            key={ban.at}
            auto={ban.auto}
            image={ban.image}
            state={state}
            onClose={() => setBan(null)}
            onScouted={() => {
              setOpened(null);
              setPerson(null);
              setTab("lobby");
            }}
          />
        )}
        {compare && <Compare who={compare} state={state} onClose={() => setCompare(null)} />}
        {shortcuts && <Shortcuts state={state} onClose={() => setShortcuts(false)} />}
        {command && (
          <CommandSearch
            state={state}
            onClose={() => setCommand(false)}
            onTab={(t) => {
              setTab(t);
              setOpened(null);
              setPerson(null);
            }}
            onPlayer={onPlayer}
          />
        )}
        {whatsNew != null && <WhatsNew seen={whatsNew} onClose={() => setWhatsNew(null)} />}
        <Toast />
        {recap && (
          <Recap
            match={recap}
            state={state}
            onClose={() => setRecap(null)}
            onOpen={() => {
              setRecap(null);
              openMatch(recap.id, null);
            }}
          />
        )}
        {sharingWeek && state.week && (
          <WeekSummary week={state.week} profile={state.profile} onClose={() => setSharingWeek(false)} />
        )}
        {sharing && state.session?.games > 0 && (
          <SessionSummary
            session={state.session}
            profile={state.profile}
            onClose={() => setSharing(false)}
          />
        )}
      </div>
    </Extras.Provider>
  );
}

/* ---------- search ---------- */

function useSuggestions(query) {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setRows([]);
      return undefined;
    }
    let live = true;
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const res = await api(`/api/suggest?q=${encodeURIComponent(q)}`, {
          timeout: 15000,
        });
        if (!live) return;
        setRows(res.suggestions || []);
        setBlocked(Boolean(res.blocked));
      } catch {
        if (live) setRows([]);
      } finally {
        if (live) setBusy(false);
      }
    }, 280);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);
  return { rows, busy, blocked };
}

function Search({ onPick, autoFocus, big, recent = [] }) {
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const { rows, busy, blocked } = useSuggestions(value);
  const pick = (row) => {
    setOpen(false);
    setValue("");
    onPick({ id: row.id, name: row.name });
  };
  return (
    <div className={`search ${big ? "big" : ""}`}>
      <input
        value={value}
        autoFocus={autoFocus}
        placeholder="Player search…"
        spellCheck={false}
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown")
            setActive((a) => Math.min(a + 1, rows.length - 1));
          else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
          else if (e.key === "Enter" && rows[active]) pick(rows[active]);
          else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && value.trim().length < 3 && recent.length > 0 && (
        <div className="suggest">
          <div className="suggest-head">Opened lately</div>
          {recent.map((row) => (
            <button key={row.id} className="suggest-row" onMouseDown={() => pick(row)}>
              <span className="suggest-name">
                <b>{row.name || "Player"}</b>
              </span>
              <span className="suggest-meta">
                <small>{ago(new Date(row.at).toISOString(), Date.now())}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      {open && value.trim().length >= 3 && (
        <div className="suggest">
          {rows.map((row, i) => (
            <button
              key={row.id}
              className={`suggest-row ${i === active ? "on" : ""}`}
              onMouseDown={() => pick(row)}
              onMouseEnter={() => setActive(i)}
            >
              <Rank sr={row.sr} tier={null} size={26} />
              <span className="suggest-name">
                <b>{row.name}</b>
                {row.also && <small>also {row.also}</small>}
              </span>
              <span className="suggest-meta">
                {row.rank || ""}{" "}
                {Number.isFinite(row.sr) ? `· ${fmt(row.sr)} SR` : ""}
                {row.platform && <small>{row.platform}</small>}
              </span>
            </button>
          ))}
          {!rows.length && (
            <div className="suggest-empty">
              {busy
                ? "Searching…"
                : blocked
                  ? "Cloudflare stopped the search. Try again in a moment."
                  : "No public profile matched."}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Gate({ onPick }) {
  return (
    <div className="gate">
      <img className="gate-logo" src="./icon.png" alt="" />
      <h1>
        SMITE 2 <span>TRACKER</span>
      </h1>
      <p>
        Find your profile once. The app remembers it and keeps your lobby up to
        date.
      </p>
      <Search onPick={onPick} autoFocus big />
    </div>
  );
}

/* ---------- top bar & header ---------- */

// The launch prompt shows once per run of the app.
let promptedThisRun = false;
// Automatic updates: at most 3 tries per run, an hour apart after a failure,
// so a broken download or a GitHub limit never turns into a loop.
const autoTries = { count: 0, failedAt: 0 };
const AUTO_RETRY_MS = 60 * 60_000;
const startedAt = Date.now();

function Updater({ autoUpdate, inMatch }) {
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [prompt, setPrompt] = useState(false);
  const [checked, setChecked] = useState(null);
  useEffect(() => {
    let live = true;
    let last = 0;
    const look = (manual = false) => {
      // Focus can fire often; at most one check every 2 minutes unless asked
      // (GitHub allows 60 unsigned checks an hour).
      if (!manual && Date.now() - last < 2 * 60_000) return;
      last = Date.now();
      if (manual) setChecked({ busy: true });
      api(`/api/update${manual ? "?fresh=1" : ""}`, { timeout: 15000 })
        .then((d) => {
          if (!live) return;
          setInfo(d);
          if (manual) setChecked({ at: Date.now(), newest: !d?.available, latest: d?.latest || null });
        })
        .catch(() => live && manual && setChecked({ at: Date.now(), failed: true }));
    };
    look();
    // New releases show up within 3 minutes, when the window comes back into focus,
    // or right away from "Check for updates".
    const id = setInterval(() => look(), 3 * 60_000);
    const onFocus = () => look();
    const onAsk = () => look(true);
    window.addEventListener("focus", onFocus);
    window.addEventListener("s2-check-update", onAsk);
    return () => {
      live = false;
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("s2-check-update", onAsk);
    };
  }, []);
  useEffect(() => {
    if (!checked?.at) return;
    const t = setTimeout(() => setChecked(null), 6000);
    return () => clearTimeout(t);
  }, [checked]);
  const apply = useCallback(async (auto = false) => {
    if (!info?.canApply) {
      setNote("Download the new exe from the GitHub release.");
      return;
    }
    if (auto) autoTries.count += 1;
    setBusy(true);
    setPrompt(false);
    const res = await api("/api/update", {
      method: "POST",
      timeout: 180000,
    }).catch(() => null);
    if (!res?.ok) {
      if (auto) autoTries.failedAt = Date.now();
      setBusy(false);
      setNote(res?.emptyReason || "The update did not install.");
    }
  }, [info]);
  // Automatic updates only install when they cannot cut into a game: right
  // after the app opens, or after 10 minutes with no keyboard or mouse use
  // (ban phase and picks never look like that). Never in a live or typed lobby.
  const [idle, setIdle] = useState(0);
  useEffect(() => {
    if (!autoUpdate || !info?.available) return undefined;
    const look = () =>
      api("/api/window", { timeout: 5000 })
        .then((w) => setIdle(Number(w?.idle) || 0))
        .catch(() => {});
    look();
    const id = setInterval(look, 60_000);
    return () => clearInterval(id);
  }, [autoUpdate, info?.available]);
  const quiet = Date.now() - startedAt < 2 * 60_000 || idle >= 600;
  useEffect(() => {
    if (!info?.available || busy) return;
    if (autoUpdate && info.canApply) {
      const canTry = autoTries.count < 3 && Date.now() - autoTries.failedAt > AUTO_RETRY_MS;
      if (!inMatch && quiet && canTry) apply(true);
      return;
    }
    if (!autoUpdate && !promptedThisRun) {
      promptedThisRun = true;
      setPrompt(true);
    }
  }, [info, autoUpdate, inMatch, busy, apply, quiet]);
  if (!info?.available) {
    if (!checked) return null;
    return (
      <span className="update-note muted">
        {checked.busy
          ? "Checking for updates…"
          : checked.failed
            ? "Could not reach GitHub to check for updates."
            : `You have the newest version (${RELEASE}).`}
      </span>
    );
  }
  return (
    <>
      <button
        className="btn accent"
        disabled={busy}
        title={
          note ||
          (autoUpdate && (inMatch || !quiet)
            ? `Version ${info.latest} is out. It installs by itself when you are away from the PC, or click to install it now.`
            : `Version ${info.latest} is out. Click to install it now.`)
        }
        onClick={() => apply(false)}
      >
        {busy
          ? "Updating…"
          : `Update to ${info.latest} now`}
      </button>
      {prompt &&
        createPortal(
          <div
            className="modal-back"
            onMouseDown={(e) =>
              e.target === e.currentTarget && setPrompt(false)
            }
          >
            <div className="modal card update-modal">
              <img src="./icon.png" alt="" />
              <h2>Version {info.latest} is available</h2>
              <p className="muted">
                You have {RELEASE}. Updating takes a few seconds and reopens the
                app.
              </p>
              {inMatch && (
                <p className="small loss">
                  You are in a live match. The app reopens on the same lobby.
                </p>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  checked={false}
                  onChange={() =>
                    api("/api/settings", {
                      method: "POST",
                      body: { autoUpdate: true },
                    })
                      .then(() => apply(false))
                      .catch(() => {})
                  }
                />
                <span>Always update automatically from now on</span>
              </label>
              <div className="modal-actions">
                <button className="btn ghost" onClick={() => setPrompt(false)}>
                  Later
                </button>
                <button className="btn accent" onClick={() => apply(false)}>
                  Update now
                </button>
              </div>
              {info.page && (
                <a
                  className="small"
                  href={info.page}
                  target="_blank"
                  rel="noreferrer"
                >
                  What's new on GitHub ↗
                </a>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/**
 * Ban phase comes before Smitesource lists the match, so the names can be typed
 * in: each one is looked up once on the public player search.
 */
function ScoutNames({ manual, onBanShot }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function run(names) {
    setBusy(true);
    setNote("");
    const res = await api("/api/manual", {
      method: "POST",
      body: { names },
      timeout: 120000,
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) setNote(res?.reason || "The lookup failed.");
    else if (names) setText("");
  }
  const shotButton = onBanShot && (
    <button
      type="button"
      className="btn ghost small-btn"
      onClick={onBanShot}
      title="Read enemy names from a ban-screen screenshot, on this PC. Paste one with Ctrl+V or capture your screen."
    >
      📷 Read screenshot
    </button>
  );
  if (manual) {
    return (
      <>
        {shotButton}
        <button
          className="btn ghost small-btn"
          disabled={busy}
          onClick={() => run("")}
        >
          Clear names
        </button>
      </>
    );
  }
  return (
    <form
      className="scout-names"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) run(text);
      }}
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Ban phase? Type enemy names, comma separated"
        title="Up to 5 names. Each is looked up once on Smitesource's public player search."
        disabled={busy}
      />
      <button className="btn accent small-btn" disabled={busy || !text.trim()}>
        {busy ? "Looking up…" : "Scout"}
      </button>
      {shotButton}
      {note && <small className="loss">{note}</small>}
    </form>
  );
}

/** For your role, the enemy in the same role: their record on their god and their form, next to yours. */
function LaneChip({ match, youId, favorites, onPlayer }) {
  const { streamer } = useContext(Extras);
  const them = laneOpponent(match, youId);
  if (!them) return null;
  const you = [...(match.order || []), ...(match.chaos || [])].find((p) => p.profileId === youId);
  const fav = favorites?.[them.profileId];
  const mine = favorites?.[youId];
  const theirs = fav && !fav.failed && them.god ? recordOnGod(fav, them.god) : null;
  const yours = mine && !mine.failed && you?.god ? recordOnGod(mine, you.god) : null;
  const line = (r, god) => (!god ? "picking" : !r ? "no record" : !r.found ? `${god} not in their top 5` : `${r.games} games on ${god}, ${pct(r.winRate)} won${Number.isFinite(r.kda) ? `, ${ratio(r.kda)} KDA` : ""}`);
  const name = streamer ? "Your lane opponent" : them.name || "Your lane opponent";
  const run = fav?.form?.run;
  return (
    <button
      type="button"
      className="lane-chip"
      onClick={() => them.profileId && onPlayer({ id: them.profileId, name: them.name })}
      title={`Your lane (${you.role}). ${name}: ${line(theirs, them.god)}${fav?.form?.today ? `, today ${fav.form.today.wins}–${fav.form.today.losses}` : ""}${run && run.count >= 3 ? `, ${run.count} ${run.won ? "wins" : "losses"} in a row` : ""}. You: ${line(yours, you.god)}. Click for their profile.`}
    >
      <small>LANE</small>
      <span>vs</span>
      {them.god && <God icon={them.godIcon} name={them.god} size={20} />}
      <b>{them.god || "picking"}</b>
      {theirs?.found ? (
        <span>
          {pct(theirs.winRate)} won on it · {theirs.games} games
        </span>
      ) : theirs ? (
        <span className="muted">not a main</span>
      ) : null}
      {fav?.form?.last?.length > 0 && (
        <span className="form-dots">
          {fav.form.last.map((w, i) => (
            <i key={i} className={w ? "w" : "l"} />
          ))}
        </span>
      )}
    </button>
  );
}

function DuoChip({ duo, onPlayer }) {
  if (!duo?.id) return null;
  const p = duo.profile;
  const live = Boolean(duo.live?.id);
  return (
    <>
    <button
      type="button"
      className="duo-chip"
      onClick={() => onPlayer({ id: duo.id, name: duo.name })}
      title={`Your duo partner. Click for their profile.${duo.record?.with ? ` In your saved games: ${pct(duo.record.withWins / duo.record.with)} wins with them (${duo.record.withWins} of ${duo.record.with}), ${duo.record.without ? `${pct(duo.record.withoutWins / duo.record.without)} without them (${duo.record.withoutWins} of ${duo.record.without})` : "no games without them"}.` : ""}`}
    >
      <small>DUO</small>
      {live && <span className="dot" title="In a live match" />}
      {p ? <Rank tier={p.tier} sr={p.sr} size={20} /> : null}
      <b>{duo.name || p?.name || "Duo"}</b>
      {p && <span className="muted">{fmt(p.sr)}</span>}
      {duo.session?.current && Number.isFinite(duo.session.delta) && (
        <span className={duo.session.delta >= 0 ? "win" : "loss"}>
          {signed(duo.session.delta)}
        </span>
      )}
      {duo.record?.with > 0 && (
        <span className={duo.record.withWins / duo.record.with >= 0.5 ? "win" : "loss"} title="Your win rate with them on your team">
          together {pct(duo.record.withWins / duo.record.with)}
        </span>
      )}
      {duo.failed && <span className="muted">not loading</span>}
      {duo.stale && <span className="muted" title="The last check did not load; showing the numbers from before">·</span>}
    </button>
    <CompareButton p={{ profileId: duo.id, name: duo.name }} />
    </>
  );
}

function TopBar({ state, tab, setTab, onPlayer, onLogout }) {
  const now = useNow(5000);
  const st = state.status || {};
  return (
    <header className="topbar">
      <div className="brand">
        <img src="./icon.png" alt="" />
        <span>
          SMITE 2 <b>TRACKER</b>
        </span>
        <small
          className="version-link"
          role="button"
          tabIndex={0}
          title="Click to check for updates"
          onClick={() => window.dispatchEvent(new Event("s2-check-update"))}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && window.dispatchEvent(new Event("s2-check-update"))}
        >
          {RELEASE} <span className="version-refresh" aria-hidden="true">⟳</span>
        </small>
      </div>
      <nav className="tabs">
        {(state.settings?.tabOrder || "lobby,matches,stats,friends").split(",").filter((t) => TAB_LABELS[t]).map((t) => (
          <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {TAB_LABELS[t]}
            {t === "friends" && state.friendsLive?.length > 0 && (
              <span className="tab-count" title={`${plural(state.friendsLive.length, "friend")} in a match`}>{state.friendsLive.length}</span>
            )}
          </button>
        ))}
      </nav>
      {state.settings?.streamer && (
        <button
          className="streamer-badge"
          title="Streamer-safe mode: other players' names, notes and tags are hidden. Click to turn it off."
          onClick={() => api("/api/settings", { method: "POST", body: { streamer: false } }).catch(() => {})}
        >
          ● STREAMER MODE
        </button>
      )}
      <div className="grow" />
      <span
        className={`pulse ${st.checking ? "busy" : st.error ? "warn" : "ok"}`}
        title={st.error || ""}
      >
        {st.checking
          ? "Checking…"
          : st.error
            ? st.error
            : st.checkedAt
              ? `Updated ${ago(st.checkedAt, now)}`
              : "Waiting"}
      </span>
      <Updater
        autoUpdate={Boolean(state.settings?.autoUpdate)}
        inMatch={state.lobby?.kind === "live" || state.lobby?.kind === "manual"}
      />
      <MiniButton />
      {/* Looks a player up; it does not change whose profile the app follows. */}
      <Search onPick={(p) => onPlayer({ id: p.id, name: p.name })} recent={state.settings?.streamer ? [] : state.recent || []} />
      <Settings state={state} onLogout={onLogout} />
    </header>
  );
}

function useWindowInfo() {
  const [info, setInfo] = useState(null);
  const look = useCallback(
    () =>
      api("/api/window", { timeout: 5000 })
        .then(setInfo)
        .catch(() => {}),
    [],
  );
  useEffect(() => {
    look();
    const id = setInterval(look, 3000);
    return () => clearInterval(id);
  }, [look]);
  return [info, look];
}

function MiniButton() {
  const [info, look] = useWindowInfo();
  if (!info) return null;
  return (
    <button
      className={`btn ghost ${info.mini ? "on" : ""}`}
      title="A small always-on-top lobby window for a second monitor"
      onClick={() =>
        api("/api/window/mini", { method: "POST", body: { open: !info.mini } })
          .then(look)
          .catch(() => {})
      }
    >
      {info.mini ? "Close mini" : "Mini window"}
    </button>
  );
}

const HOTKEY_CHOICES = [
  "Ctrl+Shift+M",
  "Ctrl+Alt+M",
  "Alt+M",
  "Ctrl+Shift+L",
  "F9",
  "F10",
  "",
];
const SCALE_CHOICES = [
  ["auto", "Auto (bigger on large screens)"],
  ["1", "100%"],
  ["1.25", "125%"],
  ["1.5", "150%"],
];

const ACCENT_CHOICES = [
  ["teal", "#16c8d4"],
  ["blue", "#3b9cff"],
  ["purple", "#a78bfa"],
  ["pink", "#f472b6"],
  ["red", "#f87171"],
  ["gold", "#f5c14e"],
  ["green", "#34d399"],
];
const SOUND_CHOICES = [
  ["windows", "Windows notification sound"],
  ["chime", "Chime"],
  ["ping", "Ping"],
  ["horn", "Horn"],
  ["custom", "Your own sound file"],
  ["none", "No sound"],
];
const COLUMN_CHOICES = [
  ["ongod", "Their record on the god they locked"],
  ["rank", "Rank and SR"],
  ["season", "Season record and K/D/A"],
  ["roles", "Usual roles"],
  ["gods", "Top 5 gods"],
];

/** Release download counts from GitHub. Auto-updates count too, so these are downloads, not people. */
function DownloadStats() {
  const [stats, setStats] = useState(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const load = useCallback((fresh) => {
    setBusy(true);
    api(`/api/downloads${fresh ? "?fresh=1" : ""}`, { timeout: 20000 })
      .then((d) => setStats(d))
      .catch(() => setStats({ ok: false, emptyReason: "Download counts did not load." }))
      .finally(() => setBusy(false));
  }, []);
  useEffect(() => load(false), [load]);
  const releases = stats?.releases || [];
  const shown = all ? releases : releases.slice(0, 5);
  return (
    <div className="menu-row static downloads">
      <span>
        Downloads
        {!stats ? (
          <small>Loading from GitHub…</small>
        ) : !stats.ok ? (
          <small>{stats.emptyReason}</small>
        ) : (
          <>
            <b className="downloads-total">{fmt(stats.total)}</b>
            <small>All releases on GitHub. Auto-updates count as downloads too.</small>
            <ul className="downloads-list">
              {shown.map((r) => (
                <li key={r.tag}>
                  <span>v{r.tag}</span>
                  <span>{fmt(r.count)}</span>
                </li>
              ))}
            </ul>
            <span className="downloads-actions">
              {releases.length > 5 && (
                <button type="button" className="btn ghost small-btn" onClick={() => setAll((a) => !a)}>
                  {all ? "Show fewer" : `Show all ${releases.length}`}
                </button>
              )}
              <button type="button" className="btn ghost small-btn" disabled={busy} onClick={() => load(true)}>
                {busy ? "Checking…" : "Refresh"}
              </button>
            </span>
          </>
        )}
      </span>
    </div>
  );
}

const SETTINGS_PAGES = [
  ["general", "Alerts and app"],
  ["look", "Look"],
  ["match", "Lobby"],
  ["keys", "Hotkeys"],
  ["data", "Your data"],
  ["changes", "What's new"],
];

/** Every version's changes, newest first (Settings › What's new). */
function ChangeHistory() {
  return (
    <div className="change-history">
      {CHANGELOG.map((e) => (
        <section key={e.version}>
          <h3>
            {e.version}
            {e.version === RELEASE ? <small className="muted"> · this version</small> : null}
          </h3>
          <ul>
            {e.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * Settings search: hides rows that do not match, and each heading whose
 * group (everything up to the next heading) has nothing left to show.
 */
function useSettingsFilter(box, query) {
  useEffect(() => {
    const root = box.current;
    if (!root) return;
    const q = query.trim().toLowerCase();
    const ROW = ".menu-row";
    root.querySelectorAll(ROW).forEach((el) => {
      el.style.display = !q || el.textContent.toLowerCase().includes(q) ? "" : "none";
    });
    root.querySelectorAll("h3").forEach((h) => {
      if (h.closest(".settings-top")) return;
      const group = [];
      for (let el = h.nextElementSibling; el && el.tagName !== "H3"; el = el.nextElementSibling) group.push(el);
      const rows = group.flatMap((el) => (el.matches(ROW) ? [el] : [...el.querySelectorAll(ROW)]));
      const other = group.filter((el) => !el.matches(ROW) && !el.querySelector(ROW));
      const show = !q || rows.some((el) => el.style.display !== "none") || (!rows.length && (h.textContent + group.map((el) => el.textContent).join(" ")).toLowerCase().includes(q));
      h.style.display = show ? "" : "none";
      other.forEach((el) => {
        el.style.display = show ? "" : "none";
      });
    });
  });
}

function Settings({ state, onLogout }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState("general");
  const [query, setQuery] = useState("");
  const box = useRef(null);
  useSettingsFilter(box, query);
  // Ctrl+K can open a settings page.
  useEffect(() => {
    const go = (e) => {
      setOpen(true);
      setQuery("");
      if (SETTINGS_PAGES.some(([k]) => k === e.detail)) setPage(e.detail);
    };
    window.addEventListener("s2-open-settings", go);
    return () => window.removeEventListener("s2-open-settings", go);
  }, []);
  const searching = query.trim().length > 0;
  const showPage = (k) => (searching ? k !== "changes" : page === k);
  const [note, setNote] = useState("");
  const [soundNote, setSoundNote] = useState("");
  const [info] = useWindowInfo();
  const st = state.settings || {};
  const notify = st.notify !== false;
  const set = (patch) =>
    api("/api/settings", { method: "POST", body: patch }).catch(() => {});
  const duo = st.duo;
  const hidden = (st.scoutHide || "").split(",").filter(Boolean);
  const toggleColumn = (col, show) => {
    const next = show ? hidden.filter((c) => c !== col) : [...new Set([...hidden, col])];
    set({ scoutHide: next.join(",") });
  };
  async function chooseSound() {
    setSoundNote("");
    const res = await api("/api/window/sound", { method: "POST", timeout: 300000 }).catch(() => null);
    if (res?.ok) {
      setSoundNote(`Using ${res.name}`);
      playMatchSound("custom");
    } else if (!res?.canceled) setSoundNote(res?.reason || "That file did not load.");
  }
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  return (
    <div className="settings">
      <button
        className="btn ghost icon"
        title="Settings"
        onClick={() => setOpen((o) => !o)}
      >
        ⚙
      </button>
      {open &&
        createPortal(
          <div
            className="modal-back"
            onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
          >
            <div className="modal card settings-modal" ref={box}>
              <div className="settings-top">
                <h2>Settings</h2>
                <span className="account-box" title="The public Smitesource profile this app follows">
                  <small>Following</small>
                  <b>{state.profile?.name || state.player?.name || "your profile"}</b>
                  <button
                    type="button"
                    className="btn logout-btn"
                    onClick={() => window.confirm("Log out and pick a different profile? Your notes and saved games stay.") && onLogout()}
                  >
                    ⎋ Log out
                  </button>
                </span>
                <input
                  type="search"
                  className="settings-search"
                  placeholder="Search settings…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search settings"
                />
                <button className="btn ghost" onClick={() => setOpen(false)}>
                  Done
                </button>
              </div>
              <nav className="settings-nav switch">
                {SETTINGS_PAGES.map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    className={page === k && !searching ? "on" : ""}
                    onClick={() => {
                      setQuery("");
                      setPage(k);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </nav>
              {showPage("look") && <LookSettings state={state} set={set} />}
              {showPage("match") && <MatchSettings state={state} set={set} hidden={hidden} toggleColumn={toggleColumn} />}
              {showPage("keys") && <HotkeySettings state={state} set={set} info={info} />}
              {showPage("data") && <DataSettings state={state} set={set} />}
              {showPage("changes") && <ChangeHistory />}
              {showPage("general") && (
              <div className="settings-grid">
                <section>
                  <h3>Alerts</h3>
                  <label className="menu-row">
                    <input type="checkbox" checked={notify} onChange={(e) => set({ notify: e.target.checked })} />
                    <span>
                      Match found alert
                      <small>A Windows notification and a flashing taskbar button when your next match shows up on your profile</small>
                    </span>
                  </label>
                  <label className="menu-row static">
                    <span>
                      Match found sound
                      <span className="row-controls">
                        <select value={st.sound || "windows"} onChange={(e) => (e.target.value === "custom" && !st.soundName ? chooseSound() : set({ sound: e.target.value }))}>
                          {SOUND_CHOICES.map(([v, label]) => (
                            <option key={v} value={v}>
                              {label}
                            </option>
                          ))}
                        </select>
                        {["chime", "ping", "horn", "custom"].includes(st.sound) && (
                          <button type="button" className="btn ghost small-btn" onClick={() => playMatchSound(st.sound)}>
                            Test
                          </button>
                        )}
                      </span>
                      {st.sound === "custom" && (
                        <small>
                          {soundNote || (st.soundName ? `Using ${st.soundName}` : "No file chosen yet")}{" "}
                          <button type="button" className="link-btn" onClick={chooseSound}>
                            Choose file…
                          </button>
                        </small>
                      )}
                      {st.sound !== "custom" && soundNote && <small>{soundNote}</small>}
                    </span>
                  </label>
                  <label className="menu-row static">
                    <span>
                      Losing streak alert
                      <small>A gentle nudge to take a break after this many losses in a row in one session</small>
                      <select value={st.streakAlert || "3"} onChange={(e) => set({ streakAlert: e.target.value })}>
                        <option value="off">Off</option>
                        {["2", "3", "4", "5"].map((n) => (
                          <option key={n} value={n}>
                            After {n} losses
                          </option>
                        ))}
                      </select>
                    </span>
                  </label>
                  <label className="menu-row">
                    <input type="checkbox" checked={st.srAlert !== false} onChange={(e) => set({ srAlert: e.target.checked })} />
                    <span>
                      Rank milestones
                      <small>A notification when you reach a new rank, or a new season peak SR (at most once a day)</small>
                    </span>
                  </label>
                  <label className="menu-row">
                    <input type="checkbox" checked={st.rankSound !== false} onChange={(e) => set({ rankSound: e.target.checked })} />
                    <span>
                      Rank change sound
                      <small>A short sound with the full-screen rank up and rank down animation</small>
                    </span>
                  </label>
                  <label className="menu-row static">
                    <span>
                      Rank change volume
                      <small>How loud the rank up and rank down sound is. It starts quiet; the Rank up and Rank down buttons below let you hear it.</small>
                      <VolumeSlider value={Number(st.rankVolume ?? 25)} off={st.rankSound === false} onChange={(v) => set({ rankVolume: String(v) })} />
                    </span>
                  </label>
                  <div className="menu-row static rank-preview-row">
                    <span>
                      See the rank change animation
                      <small>Plays it now with your rank, so you know what it looks like</small>
                      <span className="rank-preview-buttons">
                        <button type="button" className="ghost" onClick={() => previewRankChange(state.profile, true)}>Rank up</button>
                        <button type="button" className="ghost" onClick={() => previewRankChange(state.profile, false)}>Rank down</button>
                      </span>
                    </span>
                  </div>
                  <label className="menu-row static">
                    <span>
                      Daily summary
                      <small>An evening notification with the day's record and SR change, if you played that day</small>
                      <select value={st.dailySummary || "off"} onChange={(e) => set({ dailySummary: e.target.value })}>
                        <option value="off">Off</option>
                        {["18", "19", "20", "21", "22", "23"].map((h) => (
                          <option key={h} value={h}>
                            At {Number(h) - 12} PM
                          </option>
                        ))}
                      </select>
                    </span>
                  </label>
                  <h3>Your goal</h3>
                  <label className="menu-row static">
                    <span>
                      Rank goal
                      <small>Shows a progress bar on the Matches tab and in the lobby</small>
                      <select value={st.goal?.name || ""} onChange={(e) => set({ goal: e.target.value || null })}>
                        <option value="">No goal</option>
                        {(state.tiers || []).map((t) => (
                          <option key={t.name} value={t.name}>
                            {t.name} ({fmt(t.sr)} SR)
                          </option>
                        ))}
                      </select>
                    </span>
                  </label>
                </section>
                <section>
                  <h3>App</h3>
                  <label className="menu-row">
                    <input type="checkbox" checked={Boolean(st.startWithWindows)} onChange={(e) => set({ startWithWindows: e.target.checked })} />
                    <span>
                      Start with Windows, in the tray
                      <small>Opens quietly at sign-in and waits in the tray to alert you when a match is found. Closing the window keeps it in the tray; Quit is in the tray menu.</small>
                    </span>
                  </label>
                  <label className="menu-row">
                    <input type="checkbox" checked={Boolean(st.autoUpdate)} onChange={(e) => set({ autoUpdate: e.target.checked })} />
                    <span>
                      Update automatically
                      <small>Installs new versions by itself when the app opens or after 10 minutes away from the PC, never during ban phase or a live match</small>
                    </span>
                  </label>
                  <label className="menu-row">
                    <input type="checkbox" checked={Boolean(st.beta)} onChange={(e) => set({ beta: e.target.checked })} />
                    <span>
                      Get test versions early
                      <small>Also offers pre-release versions from GitHub. They can have rough edges.</small>
                    </span>
                  </label>
                  <div className="menu-row">
                    <button type="button" className="btn ghost" onClick={() => window.dispatchEvent(new Event("s2-check-update"))}>
                      Check for updates now
                    </button>
                    <span>
                      <small>The app also checks every 3 minutes and whenever you switch back to it. You have {RELEASE}.</small>
                    </span>
                  </div>
                  <div className="menu-row static">
                    <span>
                      Duo partner
                      <small>
                        {duo
                          ? `Tracking ${duo.name || "your duo"}: their rank and session show in the lobby.`
                          : "Track a friend's account alongside yours."}
                      </small>
                      {duo ? (
                        <button type="button" className="btn ghost small-btn" onClick={() => api("/api/duo", { method: "POST", body: { duo: null } }).catch(() => {})}>
                          Stop tracking {duo.name || "duo"}
                        </button>
                      ) : (
                        <Search onPick={(p) => api("/api/duo", { method: "POST", body: { duo: p } }).catch(() => {})} />
                      )}
                    </span>
                  </div>
                  {info?.canShortcut && (
                    <div className="menu-row shortcut-row">
                      <span>
                        Desktop shortcut
                        <small>{note || "Puts a Smite 2 Tracker shortcut on your desktop"}</small>
                        <button
                          type="button"
                          className="btn ghost small-btn"
                          onClick={async () => {
                            const res = await api("/api/window/shortcut", { method: "POST" }).catch(() => null);
                            setNote(res?.ok ? "Shortcut added to your desktop." : res?.reason || "The shortcut was not added.");
                          }}
                        >
                          Add desktop shortcut
                        </button>
                      </span>
                    </div>
                  )}
                  <DownloadStats />
                </section>
              </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

const TIER_ORDER = ["clay", "amber", "bronze", "silver", "gold", "platinum", "diamond", "obsidian", "master", "demigod", "deity"];
const glowClass = (t) => (t?.base ? `glow-${String(t.base).toLowerCase()}` : "");
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** A number that counts up from 0 the first time it shows, and glides to each new value. */
function CountUp({ value, format = (n) => String(Math.round(n)), ms = 700 }) {
  const [shown, setShown] = useState(() => (Number.isFinite(value) && !reducedMotion() ? 0 : value));
  const from = useRef(Number.isFinite(value) && !reducedMotion() ? 0 : value);
  useEffect(() => {
    if (!Number.isFinite(value)) {
      setShown(value);
      return undefined;
    }
    const start = Number.isFinite(from.current) ? from.current : value;
    from.current = value;
    if (start === value || reducedMotion()) {
      setShown(value);
      return undefined;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(start + (value - start) * eased);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  if (!Number.isFinite(value)) return format(value);
  // Whole numbers stay whole while counting; a rate (0 to 1) keeps its decimals.
  return format(Number.isInteger(value) ? Math.round(shown) : shown);
}

/**
 * SR changes and new ranks seen while the app is open: a floating "+14" for a few
 * seconds, and a short celebration on a new tier or a new season peak.
 */
function useRankMoments(p) {
  const last = useRef(null);
  const [flash, setFlash] = useState(null);
  const [celebrate, setCelebrate] = useState(null);
  const sr = p?.sr;
  const id = p?.id || p?.name;
  const peak = p?.peakSr;
  const tierName = (p?.tier || tierForSr(sr))?.base;
  useEffect(() => {
    if (!Number.isFinite(sr)) return undefined;
    const before = last.current;
    last.current = { id, sr, peak, tier: tierName };
    if (!before || before.id !== id || before.sr === sr) return undefined;
    const at = Date.now();
    setFlash({ delta: sr - before.sr, at });
    const up = TIER_ORDER.indexOf(String(tierName || "").toLowerCase()) > TIER_ORDER.indexOf(String(before.tier || "").toLowerCase());
    const newPeak = Number.isFinite(before.peak) && sr > before.peak;
    if (sr > before.sr && (up || newPeak)) setCelebrate({ at });
    const t = setTimeout(() => setFlash(null), 3500);
    const c = setTimeout(() => setCelebrate(null), 4500);
    return () => {
      clearTimeout(t);
      clearTimeout(c);
    };
  }, [id, sr, peak, tierName]);
  return { flash, celebrate };
}

const CONFETTI_COLORS = ["#f2c14e", "#34d399", "#7cc4ff", "#ff7ad1", "#b18cff", "#ffd76a"];
function Confetti() {
  if (reducedMotion()) return null;
  return (
    <span className="confetti" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => (
        <i
          key={i}
          style={{
            "--x": `${Math.round(Math.cos((i / 18) * Math.PI * 2) * (40 + (i % 3) * 18))}px`,
            "--y": `${Math.round(Math.sin((i / 18) * Math.PI * 2) * (34 + (i % 4) * 12))}px`,
            "--r": `${(i * 47) % 360}deg`,
            background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            animationDelay: `${(i % 4) * 0.03}s`,
          }}
        />
      ))}
    </span>
  );
}

const TIER_COLORS = {
  clay: "#b8957a", amber: "#e8a54b", bronze: "#d29a6a", silver: "#c9d3de", gold: "#f2c14e", platinum: "#5fd6c4",
  diamond: "#7cc4ff", obsidian: "#b18cff", master: "#ff7ad1", demigod: "#ffd76a", deity: "#ff9f5a",
};
const tierColor = (t) => TIER_COLORS[String(t?.base || "").toLowerCase()] || "#f2c14e";

/** The rank change sound (a fanfare up, a sad trombone down). */
function playRankSound(up, volume = 25) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const master = ctx.createGain();
    // 100 is about as loud as a game sound; the default 25 is quiet.
    master.gain.value = 0.5 * Math.max(0, Math.min(100, volume)) / 100;
    master.connect(ctx.destination);
    scheduleRankSound(ctx, master, up, ctx.currentTime + 0.05);
    setTimeout(() => ctx.close().catch(() => {}), 6000);
  } catch {
    /* no sound is fine */
  }
}

/** A volume slider that moves at once and saves when you let go. */
function VolumeSlider({ value, off, onChange }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <span className="volume-row">
      <input
        type="range"
        min="0"
        max="100"
        step="5"
        value={v}
        disabled={off}
        onChange={(e) => setV(Number(e.target.value))}
        onPointerUp={() => v !== value && onChange(v)}
        onKeyUp={() => v !== value && onChange(v)}
        onBlur={() => v !== value && onChange(v)}
        aria-label="Rank change volume"
      />
      <b>{off ? "Off" : `${v}%`}</b>
    </span>
  );
}

/** Plays the rank change moment with your rank: one tier up, or one tier down. */
function previewRankChange(profile, up) {
  const sr = Number.isFinite(profile?.sr) ? profile.sr : 2051;
  const now = tierForSr(sr) || profile?.tier;
  const step = previewStep(sr, up);
  if (!now || !step) return;
  // Starts from the rank you are now: Rank up goes one step higher, Rank down one step lower.
  window.dispatchEvent(new CustomEvent("rank-preview", { detail: { from: now, to: step.tier, fromSr: sr, sr: step.sr, up } }));
}

/** The next rank up or down from this SR (Gold 3 down is Silver 1), and an SR inside it. */
function previewStep(sr, up) {
  const now = tierForSr(sr);
  const i = TIER_GOALS.findIndex((g) => g.name === now?.name);
  if (up) {
    const next = TIER_GOALS[i + 1];
    return next ? { tier: tierForSr(next.sr + 20), sr: next.sr + 20 } : null;
  }
  // Rank down lands just under your rank's floor (Clay has no floor: nothing below it).
  const floor = i >= 0 ? TIER_GOALS[i].sr : null;
  if (floor == null || floor - 30 < 0) return null;
  return { tier: tierForSr(floor - 30), sr: floor - 30 };
}

/**
 * Watches your own rank. When the tier changes (while the app is open, or since you last
 * had it open), a full-screen moment plays: the old rank charges up and the new one slams
 * in for a rank up, or the old one cracks and falls for a rank down.
 */
function RankChangeWatcher({ profile, sound = true, volume = 25 }) {
  const last = useRef(null);
  const [show, setShow] = useState(null);
  const id = profile?.id;
  const sr = profile?.sr;
  const tier = profile?.tier || tierForSr(sr);
  const name = tier?.name;
  useEffect(() => {
    if (!id || !Number.isFinite(sr) || !name) return;
    const key = `rankSeen:${id}`;
    let before = last.current?.id === id ? last.current : null;
    if (!before) {
      try {
        before = JSON.parse(localStorage.getItem(key) || "null");
      } catch {
        before = null;
      }
    }
    const now = { id, sr, split: profile?.split || null, tier: { name: tier.name, base: tier.base, division: tier.division ?? null } };
    last.current = now;
    try {
      localStorage.setItem(key, JSON.stringify(now));
    } catch {
      /* not saved is fine */
    }
    if (!before?.tier?.name || before.tier.name === name || !Number.isFinite(before.sr) || before.sr === sr) return;
    // A new season or split resets SR: that is not a rank down.
    if (before.split && now.split && before.split !== now.split) return;
    setShow({ from: before.tier, to: now.tier, fromSr: before.sr, sr, up: sr > before.sr, at: Date.now() });
  }, [id, sr, name, profile?.split]);
  useEffect(() => {
    // Settings can play it on demand, so you can see what it looks like.
    const onPreview = (e) => setShow({ ...e.detail, at: Date.now() });
    window.addEventListener("rank-preview", onPreview);
    return () => window.removeEventListener("rank-preview", onPreview);
  }, []);
  // In the tray (window hidden), it waits and plays when you open the window, so you see it.
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState !== "hidden");
  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  if (!show || !visible) return null;
  return <RankChange key={show.at} {...show} sound={sound} volume={volume} onClose={() => setShow(null)} />;
}

function RankChange({ from, to, fromSr, sr, up, sound, volume, onClose }) {
  const still = reducedMotion();
  useEffect(() => {
    if (sound && volume > 0) playRankSound(up, volume);
    const t = setTimeout(onClose, up ? 8000 : 7000);
    // Escape closes only this, not Settings or a popup under it.
    const esc = (e) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", esc, true);
    };
  }, []);
  const delta = Number.isFinite(fromSr) && Number.isFinite(sr) ? sr - fromSr : null;
  const style = { "--tc": tierColor(to), "--fc": tierColor(from) };
  return createPortal(
    <div className={`rc-overlay ${up ? "rc-up" : "rc-down"} ${still ? "rc-still" : ""}`} style={style} onClick={onClose} role="dialog" aria-label={up ? "Rank up" : "Rank down"}>
      <div className="rc-backdrop" />
      {up && <div className="rc-rays" />}
      <div className="rc-flash" />
      <div className="rc-stage">
        <div className="rc-kicker">{up ? "Rank up" : "Rank down"}</div>
        <div className="rc-icons">
          <div className="rc-old">
            <Rank tier={from} size={190} />
          </div>
          <div className="rc-new">
            <span className="rc-ring" />
            <span className="rc-ring r2" />
            <span className="rc-ring r3" />
            <Rank tier={to} size={220} />
          </div>
          {up && !still && (
            <span className="rc-sparks" aria-hidden="true">
              {Array.from({ length: 28 }, (_, i) => {
                const a = (i / 28) * Math.PI * 2;
                const d = 170 + (i % 4) * 45;
                return (
                  <i
                    key={i}
                    style={{
                      "--x": `${Math.round(Math.cos(a) * d)}px`,
                      "--y": `${Math.round(Math.sin(a) * d)}px`,
                      "--r": `${(i * 53) % 360}deg`,
                      background: i % 3 === 0 ? "#fff" : i % 3 === 1 ? "var(--tc)" : CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                      animationDelay: `${1.75 + (i % 5) * 0.025}s`,
                    }}
                  />
                );
              })}
            </span>
          )}
        </div>
        <div className="rc-names">
          <span className="rc-from">{from?.name}</span>
          <span className="rc-arrow">{up ? "▲" : "▼"}</span>
          <span className="rc-to">{to?.name}</span>
        </div>
        <div className="rc-sr">
          {fmt(sr)} SR
          {Number.isFinite(delta) && delta !== 0 && <small className={delta > 0 ? "win" : "loss"}>{delta > 0 ? `+${fmt(delta)}` : `−${fmt(-delta)}`} SR</small>}
        </div>
        <div className="rc-line">{up ? `Welcome to ${to?.name}. You earned it.` : "Shake it off. You'll be back next game."}</div>
        <div className="rc-hint">Click anywhere to close</div>
      </div>
    </div>,
    document.body,
  );
}

function Header({ profile, matches: list, fallbackName, extra }) {
  const p = profile;
  const matches = list || [];
  const streak = streakOf(matches);
  const { flash, celebrate } = useRankMoments(p);
  if (!p) {
    return (
      <section className="hero card">
        <div className="hero-id">
          <h1>{fallbackName || "Loading profile…"}</h1>
          <p className="muted">Opening the public profile…</p>
        </div>
      </section>
    );
  }
  return (
    <section className="hero card">
      <Img src={p.avatar} alt={p.name} size={72} className="avatar" />
      <div className="hero-id">
        <h1>{p.name}</h1>
        {p.also && (
          <div className="muted small">
            ALSO <b>{p.also}</b>
          </div>
        )}
        <div className="hero-line">
          {Number.isFinite(p.games) && (
            <span>
              <b>{p.games}</b> matches
            </span>
          )}
          {Number.isFinite(p.wins) && (
            <span>
              <b className="win"><CountUp value={p.wins} />W</b> ·{" "}
              <b className="loss"><CountUp value={p.losses} />L</b> · <CountUp value={p.winRate} format={pct} />
            </span>
          )}
          {Number.isFinite(p.kda) && (
            <span>
              <b>{ratio(p.kda)}</b> KDA
            </span>
          )}
          {streak && streak.count > 1 && (
            <span
              className={`${streak.won ? "win" : "loss"} ${streak.count >= 3 ? (streak.won ? "streak-hot" : "streak-cold") : ""}`}
              title={streak.count >= 3 ? `${streak.count} ${streak.won ? "wins" : "losses"} in a row` : undefined}
            >
              {streak.count >= 3 && <i className="streak-icon">{streak.won ? "🔥" : "❄"}</i>}
              {`${streak.won ? "W" : "L"}${streak.count} streak`}
            </span>
          )}
          {p.split && <span className="muted">{p.split}</span>}
        </div>
        {extra}
      </div>
      <div className="hero-gods">
        <span className="hero-label">
          TOP GODS
          <small>games · win rate this season</small>
        </span>
        {p.topGods.slice(0, 5).map((g) => (
          <div
            className="fav"
            key={g.name}
            title={`${g.name}: ${g.games} games, ${pct(g.winRate)} win rate`}
          >
            <God icon={g.icon} name={g.name} size={40} />
            <span>
              <b>{g.name}</b>
              <small className="nowrap">
                {gamesLabel(g.games)} ·{" "}
                <i className={g.winRate >= 0.5 ? "win" : "loss"}>
                  {pct(g.winRate)}
                </i>
              </small>
            </span>
          </div>
        ))}
      </div>
      <div className={`hero-rank ${glowClass(p.tier || tierForSr(p.sr))} ${celebrate ? "celebrate" : ""}`}>
        {celebrate && <Confetti key={celebrate.at} />}
        {flash && (
          <span key={flash.at} className={`sr-float ${flash.delta > 0 ? "win" : "loss"}`}>
            {flash.delta > 0 ? "+" : "−"}
            {fmt(Math.abs(flash.delta))} SR
          </span>
        )}
        <span className="rank-glow">
          <Rank tier={p.tier} sr={p.sr} size={64} />
        </span>
        <div>
          <div className={`tier ${tierClass(p.tier)}`}>{p.tier?.name || "Unranked"}</div>
          <div className={`sr ${flash ? (flash.delta > 0 ? "sr-up" : "sr-down") : ""}`}>
            <CountUp value={p.sr} format={fmt} /> SR
          </div>
          {Number.isFinite(p.peakSr) && (
            <div className="muted small">Peak {fmt(p.peakSr)}</div>
          )}
        </div>
      </div>
    </section>
  );
}

/* ---------- lobby ---------- */

const VIEW_TITLES = {
  scout: "Everyone's rank, season stats and top gods on one screen",
  picks: "Pick helper: what each enemy usually plays and your strongest open gods",
  board: "Full scoreboard for this match: damage, gold, items",
};

function Lobby({ state, view, setView, onPlayer, onSession, picking, onBanShot }) {
  const lobby = state.lobby;
  const now = useNow(15_000);
  const youId = state.profile?.id;
  return (
    <>
      <section className="lobby">
        {lobby?.match && (
          <div className={`lobby-head ${lobby.kind === "live" ? "live" : ""}`}>
            {lobby.kind === "live" ? (
              <>
                <span className="dot" /> LIVE MATCH
                {lobby.match.start && (
                  <span className="muted">
                    · started {ago(lobby.match.start, now)}
                  </span>
                )}
                {lobby.via === "duo" && (
                  <span className="muted">
                    · found on your duo's profile first
                  </span>
                )}
                {lobby.match.pendingRoster && (
                  <span className="muted" title="Smitesource lists the lobby a few minutes before it splits the teams">
                    · roster pending, teams not split yet
                  </span>
                )}
                {lobby.listing?.afterStart != null && (
                  <span
                    className="muted"
                    title="How long after the match's start time Smitesource listed it on the profile"
                  >
                    · showed up {secs(lobby.listing.afterStart)} after start
                    {lobby.listing.duringPicks ? ", during picks" : ""}
                  </span>
                )}
              </>
            ) : lobby.kind === "manual" ? (
              <>
                <span className="dot gold" /> TYPED NAMES
                <span className="muted">
                  · switches to the real lobby as soon as Smitesource lists your
                  match
                </span>
                <ScoutNames manual onBanShot={onBanShot} />
              </>
            ) : (
              <>
                <span className="nowrap">LAST MATCH</span>
                <span
                  className="muted nowrap"
                  title={[
                    lobby.match.start ? `Started ${when(lobby.match.start)}` : "",
                    "Stays here until your next match starts",
                    state.listings?.count > 0
                      ? `Smitesource showed your last ${state.listings.count === 1 ? "live match" : `${state.listings.count} live matches`}${state.listings.medianAfterStart != null ? ` about ${secs(state.listings.medianAfterStart)} after start` : ""} (${state.listings.duringPicks} during picks)`
                      : "",
                  ].filter(Boolean).join(" · ")}
                >
                  · {endedLabel(lobby.match, now)}
                </span>
                <ScoutNames onBanShot={onBanShot} />
              </>
            )}
            <span className="grow" />
            {state.streak && !state.streak.won && Number(state.settings?.streakAlert) && state.streak.count >= Number(state.settings.streakAlert) ? (
              <span className="streak-chip" title="Losses in a row this session">
                {state.streak.count}L in a row · break?
              </span>
            ) : null}
            {lobby.kind !== "last" && !lobby.match.pendingRoster && (
              <SrChip state={state} match={lobby.match} favorites={lobby.favorites || {}} />
            )}
            <GoalChip goal={state.goal} onClick={onSession} />
            <SessionChip session={state.session} onClick={onSession} />
            {lobby.kind !== "last" && <LaneChip match={lobby.match} youId={youId} favorites={lobby.favorites || {}} onPlayer={onPlayer} />}
            <DuoChip duo={state.duo} onPlayer={onPlayer} />
            <RoleClash match={lobby.match} youId={youId} favorites={lobby.favorites || {}} live={lobby.kind !== "last"} />
            <CopyLobby match={lobby.match} favorites={lobby.favorites || {}} youId={youId} streamer={Boolean(state.settings?.streamer)} />
            {lobby.kind !== "manual" && !lobby.match.pendingRoster && (
              <div className="switch">
                {(state.settings?.viewOrder || "scout,picks,board").split(",").map((v) => (
                  <button
                    key={v}
                    className={`${view === v ? "on" : ""} ${v === "picks" && picking ? "hot" : ""}`}
                    onClick={() => setView(v)}
                    title={VIEW_TITLES[v]}
                  >
                    {VIEW_LABELS[v]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {lobby?.match && lobby.kind !== "last" && <AvoidBanner match={lobby.match} youId={youId} />}
        {lobby?.match ? (
          <FitScreen
            key={view}
            minWidth={view === "scout" ? 1480 : view === "picks" ? 1300 : 1360}
            contentKey={`${lobby.match.id}:${Object.keys(lobby.favorites || {}).length}`}
          >
            {lobby.match.pendingRoster ? (
              <PendingLobby
                match={lobby.match}
                youId={youId}
                duoId={state.duo?.id || null}
                favorites={lobby.favorites || {}}
                onPlayer={onPlayer}
              />
            ) : view === "scout" ? (
              <ScoutBoard
                match={lobby.match}
                youId={youId}
                favorites={lobby.favorites || {}}
                onPlayer={onPlayer}
              />
            ) : view === "picks" ? (
              <Picks
                match={lobby.match}
                youId={youId}
                favorites={lobby.favorites || {}}
                yourGods={state.yourGods?.length ? state.yourGods : state.profile?.topGods || []}
                vs={state.vsGods || []}
                settings={state.settings}
                onPlayer={onPlayer}
              />
            ) : (
              <Board
                match={lobby.match}
                youId={youId}
                favorites={lobby.favorites || null}
                onPlayer={onPlayer}
                compact
              />
            )}
          </FitScreen>
        ) : lobby?.kind === "live" ? (
          <div className="empty card">
            Your profile shows a live match
            {lobby.pending?.god ? ` on ${lobby.pending.god}` : ""}.{" "}
            {lobby.reason || "Waiting for the match page to list the roster…"}
          </div>
        ) : (
          <div className="empty card">
            {state.status?.checking && !state.matches?.length
              ? "Loading your profile…"
              : state.matches?.length
                ? "Opening your last match…"
                : "No live match and no match history on the public profile yet."}
          </div>
        )}
      </section>
    </>
  );
}

/** Two teammates who both main the same role, before picks settle it. */
function RoleClash({ match, youId, favorites, live }) {
  const nameOf = useName();
  if (!live || !match?.order?.length) return null;
  const you = [...match.order, ...match.chaos].find((p) => p.profileId === youId);
  if (!you) return null;
  const team = you.team === 1 ? match.order : match.chaos;
  const clashes = teamSummary(team, favorites).clashes;
  if (!clashes.length) return null;
  const text = clashes
    .map((c) => `${c.names.map((n) => nameOf(team.find((p) => p.name === n) || { name: n })).join(" and ")} both main ${c.role}`)
    .join("; ");
  return (
    <span className="chip-mini warn role-clash" title={`${text}. Worth sorting out roles early.`}>
      ⚠ role clash: {clashes.map((c) => c.role).join(", ")}
    </span>
  );
}

/** Copies the lobby as text for Discord: names, rank, win rate, main role and top gods. */
function CopyLobby({ match, favorites, youId, streamer }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn ghost small-btn"
      title="Copy this lobby as text to paste into Discord"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(lobbyText(match, favorites, youId, { hideNames: streamer }));
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        } catch {
          /* clipboard busy */
        }
      }}
    >
      {done ? "Copied ✓" : "Copy lobby"}
    </button>
  );
}

/** "ended 6m ago" for a finished match (start plus length), else "started 48m ago". */
function endedLabel(match, now) {
  const start = Date.parse(match?.start || "");
  if (!Number.isFinite(start)) return "";
  if (match.complete && Number.isFinite(match.duration)) return `ended ${ago(new Date(start + match.duration * 1000).toISOString(), now)}`;
  return `started ${ago(match.start, now)}`;
}

/* ---------- one-screen scout view ---------- */

/**
 * The first minutes of a live match: Smitesource lists the ten players before
 * it splits them into teams. Shows everyone's profile so scouting can start;
 * the normal board takes over once the teams are listed.
 */
function PendingLobby({ match, youId, duoId, favorites, onPlayer }) {
  // Not teams yet: Smitesource lists ten names without sides. You can see your own team in
  // the game, so clicking "+ My team" on a player moves them to your side; the rest are the
  // enemy. Kept for this match only, and gone once Smitesource splits the teams.
  const [mine, toggleMine] = useMyTeam(match.id);
  const rank = (p) => (p.profileId === youId ? 0 : duoId && p.profileId === duoId ? 1 : 2);
  const srOf = (p) => favorites?.[p.profileId]?.sr ?? -1;
  const roster = [...(match.roster || [])]
    .sort((a, b) => rank(a) - rank(b) || srOf(b) - srOf(a) || String(a.name).localeCompare(String(b.name)))
    .map((p) => (duoId && p.profileId === duoId ? { ...p, duo: true } : p));
  const fixed = (p) => Boolean(p.profileId && (p.profileId === youId || (duoId && p.profileId === duoId)));
  // A player with a private profile has no id: their name stands in, so they can be marked too.
  const markId = (p) => p.profileId || (p.name ? `name:${p.name}` : null);
  const ours = roster.filter((p) => fixed(p) || (markId(p) && mine.has(markId(p))));
  const others = roster.filter((p) => !ours.includes(p));
  const marked = ours.some((p) => !fixed(p));
  const size = Math.min(5, Math.ceil(roster.length / 2));
  const full = ours.length >= size;
  const teamPick = {
    on: (p) => Boolean(markId(p) && mine.has(markId(p))),
    fixed,
    full,
    can: (p) => Boolean(markId(p)),
    toggle: (p) => markId(p) && toggleMine(markId(p)),
  };
  const half = Math.ceil(roster.length / 2);
  const cols = marked
    ? [
        [ours, `YOUR TEAM · ${ours.length} of ${size}`, "order"],
        [others, full ? "ENEMY TEAM" : `NOT ON YOUR TEAM · ${others.length}`, full ? "chaos" : "pending"],
      ]
    : [
        [roster.slice(0, half), `LOBBY · 1–${half}`, "pending"],
        [roster.slice(half), `LOBBY · ${half + 1}–${roster.length}`, "pending"],
      ];
  return (
    <div className="scout">
      <div className="scout-top card pending-top">
        <div className="pending-note">
          <b>ROSTER PENDING</b>
          <span className="muted">
            {marked
              ? "Sorted by you: the players you marked are on your team, everyone else is the other side. It switches to Smitesource's teams on its own once they are listed."
              : `Smitesource lists the ten players a few minutes before it splits the teams and shows gods. This is one list, not teams: you${duoId && roster.some((p) => p.profileId === duoId) ? " and your duo" : ""} first, then everyone else by SR. Know your team from the game? Click + My team on each teammate.`}
          </span>
        </div>
        <div className="scout-mid">
          <small>{match.mode || "Match"} · LIVE</small>
          <small>{match.clockStart ? <LiveClock start={match.clockStart} /> : ""}</small>
        </div>
      </div>
      <div className="scout-cols">
        {cols.map(([players, title, side], i) => (
          <ScoutTeam
            key={i}
            title={title}
            titleNote={marked ? (i === 0 ? "marked by you" : full ? "everyone you did not mark" : "mark the rest of your team") : "not a team"}
            side={side}
            players={players}
            favorites={favorites}
            youId={youId}
            live
            onPlayer={onPlayer}
            teamPick={teamPick}
          />
        ))}
      </div>
    </div>
  );
}

/** The players you marked as your team in this pending lobby (kept for the last few matches). */
function useMyTeam(matchId) {
  const key = `s2-team:${matchId || ""}`;
  const read = () => {
    try {
      const list = JSON.parse(localStorage.getItem(key) || "[]");
      return new Set(Array.isArray(list) ? list : []);
    } catch {
      return new Set();
    }
  };
  const [mine, setMine] = useState(read);
  useEffect(() => setMine(read()), [key]);
  const toggle = (id) => {
    const next = new Set(mine);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setMine(next);
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
      const old = Object.keys(localStorage).filter((k) => k.startsWith("s2-team:") && k !== key);
      for (const k of old.slice(0, Math.max(0, old.length - 4))) localStorage.removeItem(k);
    } catch {
      /* storage off: lasts until the app closes */
    }
  };
  return [mine, toggle];
}

/**
 * Pinned players, like tags: a pin stays on that player in every match (Lobby and
 * scoreboards) until you take it off. Kept on this PC; every board updates together.
 */
let pinsNow = new Set();
/** Called with the saved settings: the pins come from there (and are in backups). */
function syncPins(list) {
  const next = new Set(Array.isArray(list) ? list : []);
  if (next.size === pinsNow.size && [...next].every((id) => pinsNow.has(id))) return;
  pinsNow = next;
  window.dispatchEvent(new Event("s2-pins"));
}
/** 1.51 and before kept one pin for each match on this PC: those players stay pinned. */
function oldPins() {
  try {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith("s2-pin:"));
    const ids = keys.map((k) => localStorage.getItem(k)).filter((id) => /^[0-9a-f-]{36}$/i.test(id || ""));
    for (const k of keys) localStorage.removeItem(k);
    return [...new Set(ids)];
  } catch {
    return [];
  }
}
function savePins(next) {
  pinsNow = next;
  window.dispatchEvent(new Event("s2-pins"));
  api("/api/settings", { method: "POST", body: { pins: [...next] } }).catch(() => {});
}
function usePins() {
  const [pins, setPins] = useState(pinsNow);
  useEffect(() => {
    const sync = () => setPins(pinsNow);
    sync();
    window.addEventListener("s2-pins", sync);
    return () => window.removeEventListener("s2-pins", sync);
  }, []);
  const toggle = (id) => {
    if (!id) return;
    const next = new Set(pinsNow);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    savePins(next);
  };
  return [pins, toggle];
}
/** Keeps the pins in step with the saved settings, and brings over pins from 1.51. */
function PinSync({ pins }) {
  const key = Array.isArray(pins) ? pins.join(",") : "";
  useEffect(() => {
    if (!Array.isArray(pins)) return;
    const moved = oldPins().filter((id) => !pins.includes(id));
    if (moved.length) savePins(new Set([...pins, ...moved]));
    else syncPins(pins);
  }, [key]);
  return null;
}
/** Pinned players first, in their usual order otherwise. */
const pinnedFirst = (players, pins) => (pins?.size ? [...players.filter((p) => pins.has(p.profileId)), ...players.filter((p) => !pins.has(p.profileId))] : players);

function ScoutBoard({ match, youId, favorites, onPlayer }) {
  const [pin, setPin] = usePins();
  const orderWon = match.winningTeam === 1;
  const chaosWon = match.winningTeam === 2;
  const youSide = match.order.some((p) => p.profileId && p.profileId === youId) ? "order" : match.chaos.some((p) => p.profileId && p.profileId === youId) ? "chaos" : null;
  return (
    <div className="scout">
      <div className="scout-top card">
        <ScoutTeamHead
          side="order"
          label="ORDER"
          totals={match.totals.order}
          bans={match.bans.order}
          won={orderWon}
          lost={chaosWon}
          summary={teamSummary(match.order, favorites)}
        />
        <div className="scout-mid">
          <small>
            {match.mode || "Match"} · {match.live ? "LIVE" : "FINAL"}
          </small>
          <div className="score small-score">
            <span className={orderWon ? "win" : ""}>{match.score.order}</span>
            <i>:</i>
            <span className={chaosWon ? "loss-c" : ""}>
              {match.score.chaos}
            </span>
          </div>
          <small>
            <LiveClock start={match.start} running={Boolean(match.live && match.start)} fallback={match.duration} />
          </small>
          {match.live && match.liveUpdatedAt && (
            <small className="muted" title="Kills, deaths and assists come from Smitesource, which pulls them from Hi-Rez every few minutes during a match. The app re-reads the page every 10 seconds.">
              K/D/A as of <Ago at={match.liveUpdatedAt} every={5000} />
            </small>
          )}
          <Odds match={match} favorites={favorites} compact />
        </div>
        <ScoutTeamHead
          side="chaos"
          label="CHAOS"
          totals={match.totals.chaos}
          bans={match.bans.chaos}
          won={chaosWon}
          lost={orderWon}
          summary={teamSummary(match.chaos, favorites)}
          right
        />
      </div>
      <div className="scout-cols">
        <ScoutTeam
          side="order"
          enemy={youSide === "chaos"}
          players={match.order}
          favorites={favorites}
          youId={youId}
          live={match.live}
          onPlayer={onPlayer}
          pin={pin}
          onPin={setPin}
        />
        <ScoutTeam
          side="chaos"
          enemy={youSide === "order"}
          players={match.chaos}
          favorites={favorites}
          youId={youId}
          live={match.live}
          onPlayer={onPlayer}
          pin={pin}
          onPin={setPin}
        />
      </div>
    </div>
  );
}

function TeamGlance({ summary }) {
  if (!summary?.loaded) return null;
  return (
    <span className="team-glance" title="From the players' public profiles this season">
      <span>
        <b>{pct(summary.winRate)}</b> <small>avg win rate</small>
      </span>
      <span>
        <b>{fmt(summary.games)}</b> <small>games</small>
      </span>
      <span title="Gods with 8+ games and 55%+ wins in someone's top 5">
        <b>{summary.comfort}</b> <small>comfort picks</small>
      </span>
      {summary.hot > 0 && <span className="win" title="Players on 3+ wins in a row">🔥{summary.hot}</span>}
      {summary.cold > 0 && <span className="loss" title="Players on 3+ losses in a row">❄{summary.cold}</span>}
    </span>
  );
}

function ScoutTeamHead({ side, label, totals, bans, won, lost, right, summary }) {
  return (
    <div className={`scout-team-head ${side} ${right ? "right" : ""}`}>
      <b className={side}>{label}</b>
      <TeamGlance summary={summary} />
      {won && <span className="pill win">VICTORY</span>}
      {lost && <span className="pill loss">DEFEAT</span>}
      {Number.isFinite(totals.avgSr) && (
        <span className="avg" title="Average SR of this team">
          <Rank sr={totals.avgSr} size={22} /> {fmt(totals.avgSr)}{" "}
          <small>AVG SR</small>
        </span>
      )}
      {bans?.length > 0 && (
        <span className="bans" title="Bans">
          <small>BANS</small>
          {bans.map((b, i) => (
            <God
              key={`${b.name}-${i}`}
              icon={b.icon}
              name={b.name}
              size={22}
              className="banned"
            />
          ))}
        </span>
      )}
    </div>
  );
}

function ScoutTeam({ side, enemy, players, favorites, youId, live, onPlayer, title, titleNote = "not a team", pin, onPin, teamPick }) {
  // A pinned player moves to the top of their team.
  const list = pinnedFirst(players, pin);
  return (
    <section className={`scout-team card ${side}`}>
      {title && <div className="scout-team-title">{title} {titleNote && <span className="muted">· {titleNote}</span>}</div>}
      <div className="scout-row scout-labels">
        <span title="Click a name to open their profile. A letter badge marks players who queued together.">
          Player · god · their record on it
        </span>
        <span className="sp-rank" title="Current rank and SR from their public profile">
          Rank · SR
        </span>
        <span className="sp-season" title="This season in this mode: wins-losses, win rate, average kills/deaths/assists per game">
          Season
        </span>
        <span className="sp-roles" title="Roles they play most, with games played">Roles</span>
        <span className="sp-gods" title="Their 5 most played gods this season: games played and win rate">
          Top 5 gods · games · win%
        </span>
      </div>
      {list.map((p) => (
        <ScoutPlayer
          key={p.uuid || p.name}
          p={p}
          fav={favorites?.[p.profileId] || null}
          you={p.profileId && p.profileId === youId}
          live={live}
          onPlayer={onPlayer}
          pinned={Boolean(pin?.has(p.profileId))}
          onPin={onPin}
          enemy={enemy}
          teamPick={teamPick}
        />
      ))}
    </section>
  );
}

/** Last 5 results as dots (newest first), plus today's record when they played today. */
function FormDots({ form }) {
  if (!form?.last?.length) return null;
  const run = form.run;
  const runText = run && run.count >= 3 ? `${run.count} ${run.won ? "wins" : "losses"} in a row` : "";
  return (
    <span
      className="form-dots"
      title={`Last ${form.last.length} games, newest first${form.today ? ` · today ${plural(form.today.wins, "win")}, ${plural(form.today.losses, "loss", "losses")}` : ""}${runText ? ` · ${runText}` : ""}`}
    >
      {form.last.map((w, i) => (
        <i key={i} className={w ? "w" : "l"} />
      ))}
      {run && run.count >= 3 && <b className={run.won ? "win" : "loss"}>{run.won ? "🔥" : "❄"}{run.count}</b>}
      {form.today && (
        <small className="muted">
          today {form.today.wins}–{form.today.losses}
        </small>
      )}
    </span>
  );
}

function ScoutPlayer({ p, fav: raw, you, live, onPlayer, pinned, onPin, enemy, teamPick }) {
  const fav = raw?.failed ? null : raw;
  const sr = fav?.sr ?? p.sr;
  const tier = fav?.tier || p.tier || tierForSr(sr);
  const avg = fav?.avg;
  const onIt = enemy && fav && p.god ? recordOnGod(fav, p.god) : null;
  const danger = Boolean(onIt?.found && onIt.games >= 10 && onIt.winRate >= 0.6);
  return (
    <div
      className={`scout-row scout-player ${you ? "you" : ""} ${pinned ? "pinned" : ""} ${danger ? "danger" : ""}`}
      title={danger ? `Dangerous: ${pct(onIt.winRate)} win rate over ${onIt.games} games on ${p.god}` : undefined}
    >
      <div className="sp-id">
        <span className="portrait">
          {p.team == null && !p.god ? (
            <span className="god-wait" title="Gods show once Smitesource gets the first game data, about 5 minutes in">
              ⏳
            </span>
          ) : (
            <God icon={p.godIcon} name={p.god} size={56} />
          )}
          {p.role && (
            <span className="role-badge">
              <Role role={p.role} size={16} />
            </span>
          )}
        </span>
        <span className="sp-name">
          <span className="name-line">
            <PlayerLink p={p} onPlayer={onPlayer}>
              <b><PName p={p} /></b>
            </PlayerLink>
            <Party p={p} />
            <Tags id={p.profileId} />
          </span>
          {p.team == null ? (
            <small className="muted">
              {p.duo ? "your duo · " : ""}team pending
              {p.rank && !fav ? ` · ${p.rank}` : ""}
              {teamPick && teamPick.can(p) && !teamPick.fixed(p) && (
                <button
                  type="button"
                  className={`team-pick ${teamPick.on(p) ? "on" : ""}`}
                  disabled={!teamPick.on(p) && teamPick.full}
                  title={teamPick.on(p) ? "On your team: click to move them back" : teamPick.full ? "Your team is full: take someone off first" : "On your team in the game? Click to put them on your side"}
                  onClick={() => teamPick.toggle(p)}
                >
                  {teamPick.on(p) ? "✓ My team" : "+ My team"}
                </button>
              )}
            </small>
          ) : (
          <small className="muted">
            <span className="god-role">
              {p.god || "Picking…"}
              {p.role ? ` · ${p.role}` : ""}
            </span>{" "}
            <span className="sp-now">
              <span className={`kda-chip ${live ? "live" : ""}`} title={`${live ? "Right now: " : ""}${p.kills} kills, ${p.deaths} deaths, ${p.assists} assists`}>
                <b className="k">{p.kills}</b>/<b className="d">{p.deaths}</b>/<b className="a">{p.assists}</b>
              </span>
              {!live && Number.isFinite(p.delta) && (
                <i className={p.delta >= 0 ? "win" : "loss"}>
                  {" "}
                  {signed(p.delta)}
                </i>
              )}
            </span>
          </small>
          )}
          <span className="sp-extra">
            <OnGod fav={fav} god={p.god} />
            <Met id={p.profileId} />
            {!you && fav?.form?.tilt >= 3 && (
              <span className="chip-mini tilt" title={`${fav.form.tilt} losses in a row today. They may be tilted.`}>
                ❄ {fav.form.tilt} losses today
              </span>
            )}
            {!you && fav?.form?.smurf && (
              <span className="chip-mini warn" title="Few games this season with a very high win rate or KDA: maybe a new or second account">
                new account?
              </span>
            )}
            {!you && p.profileId && (
            <span className="sp-actions">
            <NoteButton p={p} />
            <CompareButton p={p} />
            {onPin && p.profileId && (
              <button
                type="button"
                className={`pin-btn ${pinned ? "on" : ""}`}
                title={pinned ? "Unpin" : "Pin: keep this player at the top of their team in every match, until you unpin them"}
                aria-label={pinned ? "Unpin player" : "Pin player"}
                onClick={() => onPin(p.profileId)}
              >
                📌
              </button>
            )}
            </span>
            )}
          </span>
        </span>
      </div>
      <div className="sp-rank">
        <Rank tier={tier} sr={sr} size={46} />
        <span>
          <b className={tierClass(tier)}>{tier?.name || "Unranked"}</b>
          <small>{Number.isFinite(sr) ? `${fmt(sr)} SR` : "—"}</small>
          {Number.isFinite(fav?.peakSr) && (
            <small className="muted">peak {fmt(fav.peakSr)}</small>
          )}
        </span>
      </div>
      <div className="sp-season">
        {fav ? (
          <>
            <b>
              <i className="win">{fav.wins ?? "—"}W</i>{" "}
              <i className="loss">{fav.losses ?? "—"}L</i>{" "}
              <span className="muted">{pct(fav.winRate)}</span>
            </b>
            <small>
              {avg
                ? `${avg.kills.toFixed(1)} / ${avg.deaths.toFixed(1)} / ${avg.assists.toFixed(1)}`
                : "—"}
            </small>
            <small className="muted">
              {Number.isFinite(fav.kda) ? (
                <>
                  <span className="kda-games">
                    <span className="nowrap">{ratio(fav.kda)} KDA</span>
                    <span className="nowrap">{fav.games} games</span>
                  </span>
                </>
              ) : (
                ""
              )}
            </small>
            <FormDots form={fav.form} />
            {fav.form?.lately?.length > 0 && (
              <small
                className="muted lately"
                title={`Played lately but not in their season top 5: ${fav.form.lately.map((g) => `${g.name} (${gamesLabel(g.games)}, ${g.wins} won)`).join(", ")}`}
              >
                lately {fav.form.lately.map((g) => g.name).join(", ")}
              </small>
            )}
          </>
        ) : (
          <small className="muted">
            {raw?.failed
              ? "profile did not load"
              : p.profileId
                ? "loading…"
                : "profile hidden"}
          </small>
        )}
      </div>
      <div className="sp-roles">
        {fav?.roles?.length ? (
          fav.roles.map((r) => (
            <span
              key={r.role}
              title={`${r.role}: ${r.games} games, ${pct(r.winRate)} win rate`}
            >
              <Role role={r.role} size={16} />
              <small>{r.games}</small>
            </span>
          ))
        ) : (
          <small className="muted">—</small>
        )}
        {fav?.preferredRole && (
          <small className="muted pref" title="First pick in role queue">
            1st pick {fav.preferredRole}
          </small>
        )}
      </div>
      <div className="sp-gods">
        {fav?.gods?.length ? (
          fav.gods.map((g) => (
            <span
              key={g.name}
              className={g.name === p.god ? "on-pick" : ""}
              title={`${g.name}: ${g.games} games, ${pct(g.winRate)} win rate${Number.isFinite(g.kda) ? `, ${ratio(g.kda)} KDA` : ""}`}
            >
              <God icon={g.icon} name={g.name} size={42} />
              <small>
                {g.games} ·{" "}
                <i className={g.winRate >= 0.5 ? "win" : "loss"}>
                  {pct(g.winRate)}
                </i>
              </small>
            </span>
          ))
        ) : (
          <small className="muted">{fav ? "no games this season" : ""}</small>
        )}
      </div>
    </div>
  );
}

function FormStrip({ matches, onOpen }) {
  // Newest first, like the match list below it.
  const rows = (matches || []).slice(0, 10);
  if (!rows.length) return null;
  const wins = rows.filter((r) => r.won === true).length;
  const losses = rows.filter((r) => r.won === false).length;
  return (
    <section className="form card">
      <div className="card-head">
        <span>RECENT FORM</span>
        <span className="muted">
          {plural(wins, "win")} · {plural(losses, "loss", "losses")} in the last {gamesLabel(rows.length)} · newest first
        </span>
      </div>
      <div className="form-row">
        {rows.map((r, i) => (
          <button
            key={r.id || i}
            className={`form-tile ${resultClass(r.won)}`}
            onClick={() => onOpen(r.id, r)}
            title={`${r.god} · ${r.mode || ""} · ${when(r.start)}`}
          >
            <God icon={r.godIcon} name={r.god} size={44} />
            <span className="form-res" title={resultWord(r.won)}>{r.won === true ? "W" : r.won === false ? "L" : "–"}</span>
            <span className="form-kda">
              {r.kills}/{r.deaths}/{r.assists}
            </span>
            {Number.isFinite(r.delta) && (
              <span className={`form-sr ${r.delta >= 0 ? "win" : "loss"}`}>
                {signed(r.delta)}
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

/* ---------- matches tab ---------- */

function HistoryTable({ rows, onOpen, now }) {
  const { matchNotes, matchTags } = useContext(Extras);
  return (
      <table className="history">
        <thead>
          <tr>
            <th>When</th>
            <th>God</th>
            <th>Role</th>
            <th>Result</th>
            <th>K / D / A</th>
            <th>Damage</th>
            <th>Mitigated</th>
            <th>Gold</th>
            <th>Wards</th>
            <th>Items</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr
              key={r.id || i}
              className={resultClass(r.won)}
              onClick={() => onOpen(r.id, r)}
            >
              <td>
                <div className="strong">{ago(r.start, now)}</div>
                <div className="muted small">
                  {r.mode || ""}{" "}
                  {r.duration ? `· ${Math.round(r.duration / 60)}m` : ""}
                </div>
              </td>
              <td>
                <div className="god-cell">
                  <God icon={r.godIcon} name={r.god} size={36} />
                  <span>
                    <b>{r.god}</b>
                    {r.aspect && <small className="muted">{r.aspect}</small>}
                    {r.party && <small className="muted">{r.party}</small>}
                    {matchTags?.[r.id]?.length > 0 && (
                      <small className="history-tags">{matchTags[r.id].map((t) => MATCH_TAG_LABELS[t] || t).join(" · ")}</small>
                    )}
                    {(matchNotes?.[r.id] || r.note) && (
                      <small className="history-note" title={matchNotes?.[r.id] || r.note}>
                        ✎ {matchNotes?.[r.id] || r.note}
                      </small>
                    )}
                  </span>
                </div>
              </td>
              <td>
                <span className="role-cell">
                  <Role role={r.role} /> {r.role || "—"}
                </span>
              </td>
              <td>
                <span className={`pill ${r.won === true ? "win" : r.won === false ? "loss" : ""}`}>
                  {resultWord(r.won).toUpperCase()}
                </span>
              </td>
              <td>
                <div className="strong">
                  {r.kills}/{r.deaths}/{r.assists}
                </div>
                <div className="muted small">{ratio(r.kda)} KDA</div>
              </td>
              <td className="num dmg">{fmt(r.damage)}</td>
              <td className="num mit">{fmt(r.mitigated)}</td>
              <td className="num gold">{fmt(r.gold)}</td>
              <td className="num">{fmt(r.wards)}</td>
              <td>
                <Items items={r.items} size={22} />
              </td>
              <td>
                <div className={`strong ${r.delta >= 0 ? "win" : "loss"}`}>
                  {Number.isFinite(r.delta) ? `${signed(r.delta)} SR` : "—"}
                </div>
                <div className="muted small">
                  {Number.isFinite(r.srEnd) ? `${fmt(r.srEnd)} SR` : ""}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
  );
}

/** Your one-line note on one of your matches; saves when you leave the box. */
function MatchNote({ id, notes, big }) {
  const saved = notes?.[id] || "";
  const [text, setText] = useState(saved);
  const [state, setState] = useState("");
  useEffect(() => setText(saved), [saved]);
  if (!id || String(id).startsWith("manual-")) return null;
  const save = () => {
    if (text.trim() === saved) return;
    setState("saving");
    api("/api/matchnote", { method: "POST", body: { id, note: text } })
      .then(() => setState("saved"))
      .catch(() => setState("failed"));
  };
  return (
    <label className={`match-note ${big ? "big" : ""}`}>
      <span>✎ Your note</span>
      <input
        value={text}
        maxLength={300}
        placeholder="What happened? (only on this PC)"
        onChange={(e) => {
          setText(e.target.value);
          setState("");
        }}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      {state === "saved" && <small className="win">saved</small>}
      {state === "failed" && <small className="loss">not saved</small>}
    </label>
  );
}

const ORDINAL = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

/** Where you ranked in the lobby on each stat, with the team and lobby averages. */
function YouVsLobby({ match, youId, compact }) {
  const data = useMemo(() => youVsLobby(match, youId), [match, youId]);
  if (!data?.rows?.length) return null;
  const show = (key, v) => (key === "kda" ? ratio(v) : key === "kills" || key === "assists" || key === "wards" ? String(Math.round(v)) : short(v));
  if (compact) {
    return (
      <span className="vs-lobby-chips" title="Where you ranked among the 10 players">
        {data.rows
          .filter((r) => ["kda", "damage", "gold", "mitigated"].includes(r.key))
          .map((r) => (
            <span key={r.key} className={r.rank <= 3 ? "win" : r.rank >= r.of - 2 ? "loss" : ""}>
              {r.label} <b>{ORDINAL(r.rank)}</b>
            </span>
          ))}
      </span>
    );
  }
  return (
    <table className="vs-lobby">
      <thead>
        <tr>
          <th />
          <th>You</th>
          <th>Your team avg</th>
          <th>Lobby avg</th>
          <th>Rank of {data.rows[0].of}</th>
        </tr>
      </thead>
      <tbody>
        {data.rows.map((r) => (
          <tr key={r.key}>
            <th>{r.label}</th>
            <td>
              <b>{show(r.key, r.you)}</b>
            </td>
            <td>{show(r.key, r.team)}</td>
            <td>{show(r.key, r.lobby)}</td>
            <td className={r.rank <= 3 ? "win" : r.rank >= r.of - 2 ? "loss" : ""}>{ORDINAL(r.rank)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Opened({ opened, youId, onBack, onPlayer, onRecap }) {
  const { matchNotes } = useContext(Extras);
  const inIt = opened.match && [...(opened.match.order || []), ...(opened.match.chaos || [])].some((p) => p.profileId === youId);
  return (
    <section className="opened">
      <div className="opened-bar">
        <button className="btn ghost back" onClick={onBack}>
          ← Back
        </button>
        {inIt && opened.match.complete && (
          <>
            <YouVsLobby match={opened.match} youId={youId} compact />
            <MatchNote id={opened.match.id} notes={matchNotes} />
            <MatchTagPicker id={opened.match.id} />
            {onRecap && (
              <button type="button" className="btn ghost small-btn" onClick={() => onRecap(opened.match)}>
                Recap
              </button>
            )}
          </>
        )}
      </div>
      {opened.loading ? (
        <div className="empty card">Opening the match page…</div>
      ) : opened.match ? (
        <OwnMet met={opened.met}>
          <FitScreen minWidth={1360}>
            <Board
              match={opened.match}
              youId={youId}
              onPlayer={onPlayer}
              compact
            />
          </FitScreen>
        </OwnMet>
      ) : (
        <div className="empty card">
          {opened.reason || "The match page did not list a roster."}
        </div>
      )}
    </section>
  );
}

/* ---------- the board ---------- */

function Board({ match, youId, favorites, onPlayer, compact }) {
  // Pins are kept on the player, the same in the Lobby and on every scoreboard.
  const [pin, setPin] = usePins();
  const youUuid = useMemo(
    () =>
      [...match.order, ...match.chaos].find(
        (p) => p.profileId && p.profileId === youId,
      )?.uuid,
    [match, youId],
  );
  const orderWon = match.winningTeam === 1;
  const chaosWon = match.winningTeam === 2;
  const t = match.totals;
  return (
    <div className={`board ${compact ? "compact" : ""}`}>
      <div className="board-top card">
        <div className="board-title">
          <span className="bar" />
          <h2>{match.mode || "Match"}</h2>
          <span className={`tag ${match.live ? "live" : ""}`}>
            {match.live ? "LIVE" : "FINAL"}
          </span>
          <span className="muted small">
            {match.patch ? `${match.patch} · ` : ""}
            {when(match.start)}
          </span>
        </div>
        <div className="board-score">
          <TeamCard
            side="order"
            label="ORDER"
            won={orderWon}
            lost={chaosWon}
            totals={t.order}
            bans={match.bans.order}
            players={match.order}
            live={match.live}
            onPlayer={onPlayer}
          />
          <div className="score-mid">
            {!compact && <small>{match.live ? "IN PROGRESS" : "FINAL"}</small>}
            <div className="score">
              <span className={orderWon ? "win" : ""}>{match.score.order}</span>
              <i>:</i>
              <span className={chaosWon ? "loss-c" : ""}>
                {match.score.chaos}
              </span>
            </div>
            <small>
              <LiveClock start={match.start} running={Boolean(match.live && match.start)} fallback={match.duration} />
            </small>
            {match.winningTeam && (
              <div className={`verdict ${orderWon ? "order" : "chaos"}`}>
                {orderWon ? "ORDER VICTORY" : "CHAOS VICTORY"}
              </div>
            )}
            {!compact && Number.isFinite(match.avgLobbySr) && (
              <div className="muted small">
                <Rank sr={match.avgLobbySr} size={18} /> {fmt(match.avgLobbySr)}{" "}
                lobby SR
              </div>
            )}
            <Odds match={match} favorites={favorites || {}} compact />
          </div>
          <TeamCard
            side="chaos"
            label="CHAOS"
            won={chaosWon}
            lost={orderWon}
            totals={t.chaos}
            bans={match.bans.chaos}
            players={match.chaos}
            live={match.live}
            onPlayer={onPlayer}
          />
        </div>
        <div className="objectives">
          <Obj label="KILLS" a={t.order.kills} b={t.chaos.kills} />
          <Obj label="GOLD" a={t.order.gold} b={t.chaos.gold} fmt={short} />
          <Obj
            label="DAMAGE"
            a={t.order.damage}
            b={t.chaos.damage}
            fmt={short}
          />
          <Obj
            label="MITIGATED"
            a={t.order.mitigated}
            b={t.chaos.mitigated}
            fmt={short}
          />
          <Obj label="TOWERS" a={t.order.towers} b={t.chaos.towers} />
          <Obj label="PHOENIX" a={t.order.phoenixes} b={t.chaos.phoenixes} />
          <Obj label="TITAN" a={t.order.titans} b={t.chaos.titans} />
          {match.objectives && (
            <>
              <Obj label="FURY" a={match.objectives.order.fury} b={match.objectives.chaos.fury} />
              <Obj label="GIANT" a={match.objectives.order.giant} b={match.objectives.chaos.giant} />
            </>
          )}
          <Obj label="WARDS" a={t.order.wards} b={t.chaos.wards} />
        </div>
        {(match.mvp || match.svp) && (
          <div className="awards">
            {match.mvp && <Award kind="MVP" p={match.mvp} />}
            {match.svp && <Award kind="SVP" p={match.svp} />}
          </div>
        )}
      </div>
      <TeamTable
        label="ORDER"
        side="order"
        players={match.order}
        pin={pin}
        onPin={setPin}
        won={orderWon}
        lost={chaosWon}
        totals={t.order}
        youUuid={youUuid}
        favorites={favorites}
        live={match.live}
        onPlayer={onPlayer}
      />
      <TeamTable
        label="CHAOS"
        side="chaos"
        players={match.chaos}
        pin={pin}
        onPin={setPin}
        won={chaosWon}
        lost={orderWon}
        totals={t.chaos}
        youUuid={youUuid}
        favorites={favorites}
        live={match.live}
        onPlayer={onPlayer}
      />
      {match.rosterUnresolved && (
        <p className="muted small">
          Some names are not on the match page yet. They fill in as Smitesource
          resolves them.
        </p>
      )}
    </div>
  );
}

function TeamCard({ side, label, won, lost, totals, bans, players, onPlayer }) {
  return (
    <div className={`team-card ${side} ${won ? "won" : ""}`}>
      <div className="team-card-head">
        <b className={side}>{label}</b>
        {won && <span className="pill win">VICTORY</span>}
        {lost && <span className="pill loss">DEFEAT</span>}
        <span className="grow" />
        {Number.isFinite(totals.avgSr) && (
          <span className="avg">
            <Rank sr={totals.avgSr} size={20} /> {fmt(totals.avgSr)}{" "}
            <small>AVG SR</small>
          </span>
        )}
      </div>
      <div className="muted small">
        {totals.kills}/{totals.deaths}/{totals.assists} · {fmt(totals.gold)} gold
      </div>
      <div className="team-faces">
        {players.map((p) => (
          <PlayerLink
            key={p.uuid || p.name}
            p={p}
            onPlayer={onPlayer}
            className="face"
          >
            <God icon={p.godIcon} name={p.god} size={44} />
            {p.award && (
              <span className={`award-badge ${p.award.toLowerCase()}`}>
                {p.award}
              </span>
            )}
            {p.partyTag && (
              <span className="face-party">
                <Party p={p} />
              </span>
            )}
            <span className="face-name"><PName p={p} /></span>
            <small>
              {p.kills}/{p.deaths}/{p.assists}
            </small>
          </PlayerLink>
        ))}
      </div>
      {bans?.length > 0 && (
        <div className="bans">
          <small>BANS</small>
          {bans.map((b, i) => (
            <God
              key={`${b.name}-${i}`}
              icon={b.icon}
              name={b.name}
              size={24}
              className="banned"
            />
          ))}
        </div>
      )}
    </div>
  );
}

function Obj({ label, a, b, fmt: f = fmt }) {
  return (
    <div className="obj">
      <small>{label}</small>
      <div>
        <span className={`order ${a > b ? "lead" : ""}`}>{f(a)}</span>
        <span className={`chaos ${b > a ? "lead" : ""}`}>{f(b)}</span>
      </div>
    </div>
  );
}

function Award({ kind, p }) {
  return (
    <div className={`award ${kind.toLowerCase()}`}>
      <God icon={p.godIcon} name={p.god} size={36} />
      <div>
        <small>
          <b>{kind}</b> · {p.team === 1 ? "ORDER" : "CHAOS"}
        </small>
        <div className="strong">
          {p.name} <span className="muted">{p.god}</span>
        </div>
        <small>
          {p.kills}/{p.deaths}/{p.assists} · {ratio(p.kda)} KDA{" "}
          {Number.isFinite(p.delta) && (
            <i className={p.delta >= 0 ? "win" : "loss"}>{signed(p.delta)}</i>
          )}
        </small>
      </div>
    </div>
  );
}

function TeamTable({
  label,
  side,
  players,
  won,
  lost,
  totals,
  youUuid,
  favorites,
  live,
  onPlayer,
  pin,
  onPin,
}) {
  const showFav = Boolean(favorites);
  // A pinned player moves to the top of their team, as in the Lobby.
  const rows = pinnedFirst(players, pin);
  return (
    <section className={`team card ${side}`}>
      <div className="team-head">
        <b className={side}>{label} TEAM</b>
        {won && <span className="pill win">VICTORY</span>}
        {lost && <span className="pill loss">DEFEAT</span>}
        {live && <span className="pill live">IN GAME</span>}
        <span className="grow" />
        <span className="muted small">
          {totals.kills}/{totals.deaths}/{totals.assists} ·{" "}
          <i className="dmg">{short(totals.damage)} damage</i> ·{" "}
          <i className="gold">{fmt(totals.gold)} gold</i>
        </span>
      </div>
      <table className="scoreboard">
        <thead>
          <tr>
            <th>Role</th>
            <th>Player / God</th>
            <th>Rank</th>
            <th>SR</th>
            <th>K / D / A</th>
            <th>Damage / mitigated</th>
            <th>Gold / Wards</th>
            <th>Items</th>
            {showFav && <th>Usual gods</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const raw = favorites?.[p.profileId] || null;
            const fav = raw?.failed ? null : raw;
            const tier = p.tier || fav?.tier || tierForSr(fav?.sr);
            const sr = p.sr ?? fav?.sr;
            return (
              <tr
                key={p.uuid || p.name}
                className={`${p.uuid && p.uuid === youUuid ? "you" : ""} ${pin?.has(p.profileId) ? "pinned" : ""}`}
              >
                <td>
                  <Role role={p.role} size={22} />
                </td>
                <td>
                  <div className="god-cell">
                    <span className="portrait">
                      <God icon={p.godIcon} name={p.god} size={40} />
                      {Number.isFinite(p.level) && (
                        <i className="lvl">{p.level}</i>
                      )}
                      {/* The same note and tags as the Lobby (saved by player), and Compare,
                          over the god picture so they take no room from the name. */}
                      {!(p.uuid && p.uuid === youUuid) && p.profileId && (
                        <span className="board-actions sp-actions">
                          <NoteButton p={p} />
                          <CompareButton p={p} />
                          {onPin && p.profileId && (
                            <button
                              type="button"
                              className={`pin-btn ${pin?.has(p.profileId) ? "on" : ""}`}
                              title={pin?.has(p.profileId) ? "Unpin" : "Pin: keep this player at the top of their team in every match, until you unpin them"}
                              aria-label={pin?.has(p.profileId) ? "Unpin player" : "Pin player"}
                              onClick={() => onPin(p.profileId)}
                            >
                              📌
                            </button>
                          )}
                        </span>
                      )}
                    </span>
                    <span>
                      <b>
                        <PlayerLink p={p} onPlayer={onPlayer}>
                          <PName p={p} />
                        </PlayerLink>
                        <Party p={p} />
                        <Tags id={p.profileId} />
                        <Met id={p.profileId} />
                        {p.award && (
                          <em className={`award-tag ${p.award.toLowerCase()}`}>
                            {p.award}
                          </em>
                        )}
                      </b>
                      <small className="muted">
                        {p.god || "Picking…"}
                        {p.aspect ? ` · ${p.aspect}` : ""}
                        {showFav && <OnGod fav={fav} god={p.god} compact />}
                      </small>
                    </span>
                  </div>
                </td>
                <td>
                  <div className="rank-cell">
                    {p.tierStart &&
                      p.tier &&
                      p.tierStart.name !== p.tier.name && (
                        <>
                          <Rank tier={p.tierStart} size={24} />
                          <span className="muted">›</span>
                        </>
                      )}
                    <Rank tier={tier} sr={sr} size={30} />
                    <small className="muted">{tier?.name || ""}</small>
                  </div>
                </td>
                <td>
                  <div className="strong">{fmt(sr)}</div>
                  {Number.isFinite(p.delta) && (
                    <div className={`small ${p.delta >= 0 ? "win" : "loss"}`}>
                      {signed(p.delta)}
                    </div>
                  )}
                  {!Number.isFinite(p.delta) &&
                    Number.isFinite(fav?.peakSr) && (
                      <div className="muted small">peak {fmt(fav.peakSr)}</div>
                    )}
                </td>
                <td>
                  <div className="strong">
                    {p.kills}/{p.deaths}/{p.assists}
                  </div>
                  <div className="muted small">{ratio(p.kda)} KDA</div>
                </td>
                <td>
                  <div className="dmg">
                    {Number.isFinite(p.damage) ? `${fmt(p.damage)} damage` : "—"}
                  </div>
                  <div className="mit small">
                    {Number.isFinite(p.mitigated)
                      ? `${fmt(p.mitigated)} mitigated`
                      : ""}
                  </div>
                </td>
                <td>
                  <div className="gold">
                    {Number.isFinite(p.gold) ? `${fmt(p.gold)} gold` : "—"}
                  </div>
                  <div className="muted small">
                    {Number.isFinite(p.wards) ? `${plural(p.wards, "ward")}` : ""}
                  </div>
                </td>
                <td>
                  <Items items={p.items} size={24} />
                </td>
                {showFav && (
                  <td>
                    {fav ? (
                      <div className="usual">
                        {fav.gods.slice(0, 3).map((g) => (
                          <span
                            key={g.name}
                            title={`${g.name}: ${g.games} games, ${pct(g.winRate)}`}
                          >
                            <God icon={g.icon} name={g.name} size={26} />
                            <small>{g.games}</small>
                          </span>
                        ))}
                        <small className="muted">
                          {Number.isFinite(fav.winRate)
                            ? `${pct(fav.winRate)} WR`
                            : ""}
                        </small>
                      </div>
                    ) : raw?.failed ? (
                      <small className="muted" title={raw.reason}>
                        did not load
                      </small>
                    ) : p.profileId ? (
                      <small className="muted">loading…</small>
                    ) : (
                      <small className="muted">hidden</small>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/* ---------- screenshot backup ---------- */

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function Screenshot() {
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [shot, setShot] = useState(null);
  const input = useRef(null);
  async function onFile(file) {
    if (!file) return;
    setReading(true);
    try {
      // Prepared here (grayscale, upscaled) the same way as ban-screen shots.
      const prepared = await prepareShot(await fileToDataUrl(file));
      setShot(
        await api("/api/ocr", {
          method: "POST",
          body: prepared,
          timeout: 90000,
        }),
      );
    } catch {
      setShot({ ok: false, emptyReason: "The screenshot could not be read." });
    } finally {
      setReading(false);
    }
  }
  return (
    <section className="card shot">
      <button
        className="card-head as-button"
        onClick={() => setOpen((o) => !o)}
      >
        <span>SCOREBOARD BACKUP</span>
        <span className="muted">
          {open ? "Hide" : "For when the live panel has not updated yet"}
        </span>
      </button>
      {open && (
        <div
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            onFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => input.current?.click()}
        >
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          {reading
            ? "Reading the name column…"
            : "Drop a scoreboard screenshot, or click to choose a file. Only the name column is read."}
          {shot && !shot.ok && (
            <div className="loss small">{shot.emptyReason}</div>
          )}
          {shot?.ok && shot.emptyReason && (
            <div className="muted small">{shot.emptyReason}</div>
          )}
          {shot?.ok && (
            <div className="shot-cols">
              {(shot.columns || []).map((pairs, i) => (
                <div key={i}>
                  <b>{i === 0 ? "ORDER" : "CHAOS"}</b>
                  {(pairs || []).map((pair, j) => (
                    <div key={j} className="small">
                      {pair.god || "?"} · <b>{pair.name || "unknown"}</b>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* ---------- another player's profile ---------- */

function Person({ who, onBack, onOpen, onTrack }) {
  const [read, setRead] = useState({ loading: true });
  useEffect(() => {
    let live = true;
    setRead({ loading: true });
    api(`/api/profile?id=${encodeURIComponent(who.id)}`, { timeout: 45000 })
      .then(
        (res) =>
          live &&
          setRead(
            res.ok
              ? { profile: res.profile, matches: res.matches || [] }
              : { reason: res.reason || "The profile page did not load." },
          ),
      )
      .catch(
        () =>
          live && setRead({ reason: "The profile page did not load in time." }),
      );
    return () => {
      live = false;
    };
  }, [who.id]);
  const { streamer } = useContext(Extras);
  const p = read.profile && streamer ? { ...read.profile, name: who.masked || "Player", also: null, avatar: null } : read.profile;
  return (
    <section className="person">
      <button className="btn ghost back" onClick={onBack}>
        ← Back <small className="muted">(Esc)</small>
      </button>
      {read.loading ? (
        <div className="empty card">
          Opening {(streamer ? who.masked : who.name) || "this player"}'s public profile…
        </div>
      ) : !p ? (
        <div className="empty card">{read.reason}</div>
      ) : (
        <>
          <Header
            profile={p}
            matches={read.matches}
            extra={
              <div className="person-links">
                {p.topRoles?.length > 0 && (
                  <span className="person-roles">
                    {p.topRoles.map((r) => (
                      <span
                        key={r.role}
                        title={`${r.role}: ${r.games} games, ${pct(r.winRate)} win rate`}
                      >
                        <Role role={r.role} size={16} /> <span className="nowrap">{gamesLabel(r.games)} · {pct(r.winRate)}</span>
                      </span>
                    ))}
                  </span>
                )}
                <a
                  href={`https://smitesource.com/player/${p.id || who.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open on Smitesource ↗
                </a>
                <CompareButton p={{ profileId: p.id || who.id, name: p.name, masked: who.masked }} label="Compare with me" />
                {onTrack && (
                  <button
                    type="button"
                    className="link-btn"
                    title="Follow this profile as yours instead: the lobby, alerts and stats switch to it"
                    onClick={() => window.confirm(`Track ${p.name || "this player"} as your profile instead?`) && onTrack()}
                  >
                    Track this profile instead
                  </button>
                )}
              </div>
            }
          />
          {!streamer && <section className="card notes-card">
            <div className="card-head">
              <span>YOUR NOTES</span>
              <span className="muted">
                Private, saved on this PC. Tags show next to their name in every
                lobby.
              </span>
            </div>
            <NoteEditor
              key={p.id || who.id}
              id={p.id || who.id}
              name={p.name}
            />
          </section>}
          <SessionChart
            session={sessionOf(read.matches)}
            title="THEIR LATEST SESSION"
          />
          <FormStrip matches={read.matches} onOpen={onOpen} />
          <PersonMatches matches={read.matches} onOpen={onOpen} />
        </>
      )}
    </section>
  );
}

/** Another player's recent games, from their public profile. */
function PersonMatches({ matches, onOpen }) {
  const now = useNow(30000);
  const rows = matches || [];
  if (!rows.length) return <div className="empty card">No match history on the public profile yet.</div>;
  return (
    <section className="card table-card">
      <div className="card-head">
        <span>MATCH HISTORY</span>
        <span className="muted">Last {rows.length} games from the public profile · click a game for the full board</span>
      </div>
      <HistoryTable rows={rows} onOpen={onOpen} now={now} />
    </section>
  );
}

/** After a match you watched live: result, SR, your game against your usual, and you vs the lobby. */
function Recap({ match, state, onClose, onOpen }) {
  const youId = state.profile?.id || state.player?.id;
  const you = [...match.order, ...match.chaos].find((p) => p.profileId === youId);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  if (!you) return null;
  const won = match.winningTeam ? match.winningTeam === you.team : you.won === true;
  const key = (n) => String(n || "").toLowerCase().replace(/[^a-z]/g, "");
  const usual = (state.yourGods || []).find((g) => key(g.name) === key(you.god));
  const award = match.mvp?.name === you.name ? "MVP" : match.svp?.name === you.name ? "SVP" : null;
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card recap-modal">
        <div className="settings-top">
          <h2>Match recap</h2>
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="recap-head">
          <God icon={you.godIcon} name={you.god} size={64} />
          <div>
            <div className={`big-result ${won ? "win" : "loss"}`}>{won ? "VICTORY" : "DEFEAT"}</div>
            <div className="muted">
              {match.mode || "Match"} · {you.god || "?"}
              {you.role ? ` · ${you.role}` : ""}
              {Number.isFinite(match.duration) ? ` · ${clock(match.duration)}` : ""}
              {award ? ` · ${award}` : ""}
            </div>
          </div>
          <span className="grow" />
          {Number.isFinite(you.delta) ? (
            <div className={`big-result ${you.delta >= 0 ? "win" : "loss"}`}>{signed(you.delta)} SR</div>
          ) : (
            <small className="muted">SR change not listed yet</small>
          )}
        </div>
        <p className="recap-line">
          <b>
            {you.kills}/{you.deaths}/{you.assists}
          </b>{" "}
          ({ratio(you.kda)} KDA)
          {usual && Number.isFinite(usual.kda) ? (
            <span className={you.kda >= usual.kda ? "win" : "loss"}>
              {" "}
              · your usual on {you.god} is {ratio(usual.kda)} KDA over {gamesLabel(usual.games)} ({pct(usual.winRate)} wins)
            </span>
          ) : (
            <span className="muted"> · first saved games on {you.god || "this god"}</span>
          )}
        </p>
        <YouVsLobby match={match} youId={youId} />
        <RateTeammates match={match} you={you} />
        <MatchNote id={match.id} notes={state.matchNotes} big />
        <div className="modal-actions">
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
          <button className="btn accent" onClick={onOpen}>
            Open the full board
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** After a match: a thumbs up or down for each teammate, which sets their Good teammate or Avoid tag. */
function RateTeammates({ match, you }) {
  const { notes, streamer } = useContext(Extras);
  const mates = [...(match.order || []), ...(match.chaos || [])].filter((p) => p.team === you.team && p.profileId && p.profileId !== you.profileId);
  if (!mates.length) return null;
  const rate = (p, rating) => api("/api/rate", { method: "POST", body: { id: p.profileId, name: p.name, rating } }).catch(() => {});
  return (
    <div className="rate-mates">
      <div className="card-head">
        <span>RATE YOUR TEAMMATES</span>
        <span className="muted">👍 tags them Good teammate, 👎 tags them Avoid. Click again to undo.</span>
      </div>
      {mates.map((p) => {
        const tags = notes?.[p.profileId]?.tags || [];
        const up = tags.includes("good");
        const down = tags.includes("avoid");
        return (
          <div key={p.profileId} className="rate-row">
            <God icon={p.godIcon} name={p.god} size={28} />
            <span className="rate-name">
              <b>{streamer ? "Teammate" : p.name || "Teammate"}</b>
              <small className="muted">
                {p.god || "?"} · {p.kills}/{p.deaths}/{p.assists}
              </small>
            </span>
            <button type="button" className={`btn ghost small-btn ${up ? "on-up" : ""}`} aria-pressed={up} title="Good teammate" onClick={() => rate(p, up ? null : "up")}>
              👍
            </button>
            <button type="button" className={`btn ghost small-btn ${down ? "on-down" : ""}`} aria-pressed={down} title="Avoid" onClick={() => rate(p, down ? null : "down")}>
              👎
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** You and another player side by side. */
function Compare({ who, state, onClose }) {
  const [data, setData] = useState({ loading: true });
  const { streamer } = useContext(Extras);
  useEffect(() => {
    let live = true;
    setData({ loading: true });
    api(`/api/compare?id=${encodeURIComponent(who.id)}`, { timeout: 45000 })
      .then((res) => live && setData(res.ok ? res : { reason: res.reason || "Their profile did not load." }))
      .catch(() => live && setData({ reason: "Their profile did not load in time." }));
    return () => {
      live = false;
    };
  }, [who.id]);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const them = streamer ? who.masked || "Player" : data.b?.name || who.name || "Player";
  const you = state.profile?.name || "You";
  const Row = ({ label, a, b, edge, hint }) => (
    <tr title={hint || ""}>
      <td className={`cmp-a ${edge === "a" ? "edge" : ""}`}>{a}</td>
      <th>{label}</th>
      <td className={`cmp-b ${edge === "b" ? "edge" : ""}`}>{b}</td>
    </tr>
  );
  const side = (x) => x || {};
  const A = side(data.a);
  const B = side(data.b);
  const roles = (x) => (x.roles?.length ? x.roles.map((r) => `${r.role} ${pct(r.winRate)}`).join(" · ") : "—");
  const formText = (f) =>
    f?.last?.length ? (
      <FormDots form={f} />
    ) : (
      "—"
    );
  const m = data.met;
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card compare-modal">
        <div className="settings-top">
          <h2>
            {you} <span className="muted">vs</span> {them}
          </h2>
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {data.loading ? (
          <div className="empty">Opening {them}'s public profile…</div>
        ) : data.reason ? (
          <div className="empty loss">{data.reason}</div>
        ) : (
          <>
            <table className="cmp-table">
              <thead>
                <tr>
                  <td className="cmp-a">
                    <span className="cmp-who">
                      <b>{you}</b>
                      <Rank tier={A.tier} sr={A.sr} size={44} />
                    </span>
                  </td>
                  <th className="cmp-vs">vs</th>
                  <td className="cmp-b">
                    <span className="cmp-who">
                      <Rank tier={B.tier} sr={B.sr} size={44} />
                      <b>{them}</b>
                    </span>
                  </td>
                </tr>
              </thead>
              <tbody>
                <Row label="Rank" a={A.statsMissing ? "did not load, try again" : `${A.tier?.name || "Unranked"} · ${fmt(A.sr)} SR`} b={B.statsMissing ? "did not load, try again" : `${B.tier?.name || "Unranked"} · ${fmt(B.sr)} SR`} edge={data.edge?.sr} hint={B.statsMissing ? "Smitesource sent their page without the rank and season numbers this time. Close and open Compare again in a moment." : ""} />
                <Row label="Peak" a={fmt(A.peakSr)} b={fmt(B.peakSr)} edge={data.edge?.peak} />
                <Row
                  label="SR gap"
                  a={Number.isFinite(A.sr) && Number.isFinite(B.sr) ? (A.sr === B.sr ? "even" : A.sr > B.sr ? `${fmt(A.sr - B.sr)} above` : `${fmt(B.sr - A.sr)} below`) : "—"}
                  b={Number.isFinite(A.sr) && Number.isFinite(B.sr) ? (A.sr === B.sr ? "even" : B.sr > A.sr ? `${fmt(B.sr - A.sr)} above` : `${fmt(A.sr - B.sr)} below`) : "—"}
                />
                <Row label="Season" a={A.statsMissing ? "—" : `${plural(A.wins ?? 0, "win")}, ${plural(A.losses ?? 0, "loss", "losses")}`} b={B.statsMissing ? "—" : `${plural(B.wins ?? 0, "win")}, ${plural(B.losses ?? 0, "loss", "losses")}`} edge={data.edge?.games} hint="Highlighted: more games played" />
                <Row label="Win rate" a={pct(A.winRate)} b={pct(B.winRate)} edge={data.edge?.winRate} />
                <Row label="KDA" a={ratio(A.kda)} b={ratio(B.kda)} edge={data.edge?.kda} hint="Kills plus assists, divided by deaths" />
                <Row
                  label="Per game"
                  a={A.avg ? `${A.avg.kills.toFixed(1)} / ${A.avg.deaths.toFixed(1)} / ${A.avg.assists.toFixed(1)}` : "—"}
                  b={B.avg ? `${B.avg.kills.toFixed(1)} / ${B.avg.deaths.toFixed(1)} / ${B.avg.assists.toFixed(1)}` : "—"}
                  hint="Kills / deaths / assists per game this season"
                />
                <Row label="Roles" a={roles(A)} b={roles(B)} />
                <Row label="Last 5" a={formText(A.form)} b={formText(B.form)} />
                <Row
                  label="Today"
                  a={A.session?.current ? `${plural(A.session.wins, "win")}, ${plural(A.session.losses, "loss", "losses")}${Number.isFinite(A.session.delta) ? ` · ${signed(A.session.delta)} SR` : ""}` : "not playing"}
                  b={B.session?.current ? `${plural(B.session.wins, "win")}, ${plural(B.session.losses, "loss", "losses")}${Number.isFinite(B.session.delta) ? ` · ${signed(B.session.delta)} SR` : ""}` : "not playing"}
                />
              </tbody>
            </table>
            {(A.recent || B.recent) && (
              <>
                <div className="card-head">
                  <span>RECENT GAMES</span>
                  <span className="muted">
                    Your last {A.recent ? gamesLabel(A.recent.games) : "0 games"} and {them}'s last {B.recent ? gamesLabel(B.recent.games) : "0 games"} from their public match list
                  </span>
                </div>
                <table className="cmp-table">
                  <tbody>
                    {(() => {
                      const ra = A.recent || {};
                      const rb = B.recent || {};
                      const edge = (x, y, lowerWins = false) =>
                        Number.isFinite(x) && Number.isFinite(y) && x !== y ? ((lowerWins ? x < y : x > y) ? "a" : "b") : null;
                      const num = (v, f = fmt) => (Number.isFinite(v) ? f(v) : "—");
                      const one = (v) => (Number.isFinite(v) ? v.toFixed(1) : "—");
                      const mins = (v) => (Number.isFinite(v) ? `${Math.round(v / 60)} min` : "—");
                      const gods = (r) =>
                        r.gods?.length ? (
                          <span className="cmp-recent-gods">
                            {r.gods.map((g) => (
                              <span key={g.name} title={`${g.name}: ${gamesLabel(g.games)}, ${pct(g.winRate)} wins`}>
                                <God icon={g.icon} name={g.name} size={24} /> {gamesLabel(g.games)}
                              </span>
                            ))}
                          </span>
                        ) : (
                          "—"
                        );
                      return (
                        <>
                          <Row label="Win rate" a={ra.games ? `${pct(ra.winRate)} (${ra.wins} of ${ra.games})` : "—"} b={rb.games ? `${pct(rb.winRate)} (${rb.wins} of ${rb.games})` : "—"} edge={edge(ra.winRate, rb.winRate)} />
                          <Row label="Ranked SR change" a={Number.isFinite(ra.srChange) ? `${signed(ra.srChange)} SR · ${gamesLabel(ra.srGames)}` : "—"} b={Number.isFinite(rb.srChange) ? `${signed(rb.srChange)} SR · ${gamesLabel(rb.srGames)}` : "—"} edge={edge(ra.srChange, rb.srChange)} hint="Added up over the ranked games among these. A first placement game (from 0 SR) is left out." />
                          <Row label="KDA" a={num(ra.kda, ratio)} b={num(rb.kda, ratio)} edge={edge(ra.kda, rb.kda)} hint="Kills plus assists, divided by deaths" />
                          <Row label="Kills" a={one(ra.kills)} b={one(rb.kills)} edge={edge(ra.kills, rb.kills)} hint="Per game" />
                          <Row label="Deaths" a={one(ra.deaths)} b={one(rb.deaths)} edge={edge(ra.deaths, rb.deaths, true)} hint="Per game. Fewer is better." />
                          <Row label="Assists" a={one(ra.assists)} b={one(rb.assists)} edge={edge(ra.assists, rb.assists)} hint="Per game" />
                          <Row label="Damage" a={num(ra.damage && Math.round(ra.damage))} b={num(rb.damage && Math.round(rb.damage))} edge={edge(ra.damage, rb.damage)} hint="Per game" />
                          <Row label="Mitigated" a={num(ra.mitigated && Math.round(ra.mitigated))} b={num(rb.mitigated && Math.round(rb.mitigated))} edge={edge(ra.mitigated, rb.mitigated)} hint="Damage mitigated per game" />
                          <Row label="Gold" a={num(ra.gold && Math.round(ra.gold))} b={num(rb.gold && Math.round(rb.gold))} edge={edge(ra.gold, rb.gold)} hint="Per game" />
                          <Row label="Wards" a={one(ra.wards)} b={one(rb.wards)} edge={edge(ra.wards, rb.wards)} hint="Placed per game" />
                          <Row label="Game length" a={mins(ra.duration)} b={mins(rb.duration)} hint="Average" />
                          <Row label="Main role" a={ra.role ? `${ra.role} (${pct(ra.roleShare)} of games)` : "—"} b={rb.role ? `${rb.role} (${pct(rb.roleShare)} of games)` : "—"} />
                          <Row label="Ranked" a={ra.games ? `${ra.ranked} of ${ra.games}` : "—"} b={rb.games ? `${rb.ranked} of ${rb.games}` : "—"} />
                          <Row label="Played most" a={gods(ra)} b={gods(rb)} />
                        </>
                      );
                    })()}
                  </tbody>
                </table>
              </>
            )}
            <div className="cmp-met">
              <b>Head to head</b>{" "}
              {m?.games ? (
                <span>
                  {m.with ? `On the same team ${plural(m.with, "time")} (won ${m.withWins}). ` : ""}
                  {m.against ? `Against each other ${plural(m.against, "time")} (you won ${m.againstWins}). ` : ""}
                  {m.last ? `Last ${when(m.last)}.` : ""}
                </span>
              ) : (
                <span className="muted">No shared games in the matches the app has saved yet.</span>
              )}
            </div>
            <div className="card-head">
              <span>TOP GODS</span>
              <span className="muted">
                Each player's season top 5 · {data.shared ? `${plural(data.shared, "god")} you both play` : "no gods in common"}
              </span>
            </div>
            <table className="cmp-gods">
              <tbody>
                {(data.gods || []).map((g) => (
                  <tr key={g.name} className={g.a && g.b ? "both" : ""}>
                    <td className="cmp-a">{g.a ? `${gamesLabel(g.a.games)} · ${pct(g.a.winRate)} · ${ratio(g.a.kda)} KDA` : "—"}</td>
                    <th>
                      <God icon={g.icon} name={g.name} size={30} /> {g.name}
                    </th>
                    <td className="cmp-b">{g.b ? `${gamesLabel(g.b.games)} · ${pct(g.b.winRate)} · ${ratio(g.b.kda)} KDA` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Keeps one broken view from blanking the whole window: shows what failed and
 * a way back instead.
 */
class ViewGuard extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidUpdate(prev) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="empty card view-error">
        <b>This view hit an error.</b>
        <span className="muted">{String(this.state.error?.message || this.state.error).slice(0, 200)}</span>
        {this.props.onBack && (
          <button type="button" className="btn" onClick={this.props.onBack}>
            ← Back
          </button>
        )}
      </div>
    );
  }
}

/* ---------- always-on-top mini window ---------- */

function Mini() {
  const { state } = usePolledState(2000);
  useLook(state?.settings);
  const now = useNow(1000);
  useEffect(() => {
    document.title = "Smite 2 Tracker · Mini";
    document.body.classList.add("mini-body");
  }, []);
  if (!state) return <div className="boot">Opening…</div>;
  const lobby = state.lobby;
  const match = lobby?.match;
  const youId = state.profile?.id;
  const extras = {
    notes: state.notes || {},
    met: lobby?.met || {},
    streamer: Boolean(state.settings?.streamer),
    youId: youId || state.player?.id || null,
    customTags: state.settings?.customTags || [],
  };
  const favorites = lobby?.favorites || {};
  if (!state.player)
    return (
      <div className="mini-empty">Pick your profile in the main window.</div>
    );
  if (!match) {
    return (
      <div className="mini-empty">
        {lobby?.kind === "live"
          ? "Live match found. Waiting for the roster…"
          : "No match yet. This fills in when your next match shows up."}
      </div>
    );
  }
  const elapsed =
    match.live && match.start
      ? Math.max(0, (now - Date.parse(match.start)) / 1000)
      : match.duration;
  return (
    <Extras.Provider value={extras}>
      <div className="mini">
        <div className={`mini-head ${match.live ? "live" : ""}`}>
          {match.live ? <span className="dot" /> : match.manual ? <span className="dot gold" /> : null}
          <b>{match.manual ? "TYPED NAMES" : match.live ? "LIVE" : "LAST MATCH"}</b>
          <span className="muted">
            {match.manual ? "ban phase" : `${match.mode || ""} · ${clock(elapsed)}`}
          </span>
          <span className="grow" />
          {!match.manual && (
            <>
              <b className="order">{match.score.order}</b>
              <span className="muted">:</span>
              <b className="chaos">{match.score.chaos}</b>
            </>
          )}
        </div>
        {match.live && match.liveUpdatedAt && (
          <small className="muted mini-stamp" title="Smitesource pulls kills and deaths from Hi-Rez every few minutes during a match">
            K/D/A as of {ago(match.liveUpdatedAt, now)}
          </small>
        )}
        <Odds match={match} favorites={favorites} compact />
        {lobby.kind !== "last" && !match.pendingRoster && <SrChip state={state} match={match} favorites={favorites} />}
        {lobby.kind !== "last" && <AvoidBanner match={match} youId={youId} />}
        {match.pendingRoster && (
          <div className="muted mini-pending">Roster pending: teams are not split yet.</div>
        )}
        {(match.pendingRoster
          ? [["LOBBY", "pending", match.roster || []]]
          : [
              ["ORDER", "order", match.order],
              ["CHAOS", "chaos", match.chaos],
            ]
        ).map(([label, side, players]) => (
          <section key={side} className={`mini-team ${side}`}>
            <div className="mini-team-head">
              <b className={side}>{label}</b>
              {match.winningTeam === (side === "order" ? 1 : 2) && (
                <span className="pill win">WON</span>
              )}
            </div>
            {players.map((p) => {
              const raw = favorites[p.profileId];
              const fav = raw?.failed ? null : raw;
              const sr = fav?.sr ?? p.sr;
              const tier = fav?.tier || p.tier || tierForSr(sr);
              return (
                <div
                  key={p.uuid || p.name}
                  className={`mini-row ${p.profileId && p.profileId === youId ? "you" : ""}`}
                >
                  <span className="portrait">
                    <God icon={p.godIcon} name={p.god} size={34} />
                    {p.role && (
                      <span className="role-badge">
                        <Role role={p.role} size={12} />
                      </span>
                    )}
                  </span>
                  <span className="mini-name">
                    <span className="name-line">
                      <b><PName p={p} /></b>
                      <Party p={p} />
                      <Tags id={p.profileId} />
                      <Met id={p.profileId} />
                    </span>
                    <OnGod fav={fav} god={p.god} />
                    {!fav && (
                      <small className="muted">
                        {raw?.failed
                          ? "profile did not load"
                          : p.profileId
                            ? "loading…"
                            : "hidden"}
                      </small>
                    )}
                  </span>
                  <span className="mini-rank">
                    <Rank tier={tier} sr={sr} size={26} />
                    <span>
                      <b>{Number.isFinite(sr) ? fmt(sr) : "—"}</b>
                      <small className={fav?.winRate >= 0.5 ? "win" : "loss"}>
                        {fav ? pct(fav.winRate) : ""}
                      </small>
                    </span>
                  </span>
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </Extras.Provider>
  );
}

/* ---------- pick-phase helper ---------- */

function GodChip({ g, size = 40, showStatus = true, extra, star, onStar }) {
  const status = showStatus ? g.status : "open";
  return (
    <span
      className={`god-chip ${status} ${g.comfort ? "comfort" : ""}`}
      title={`${g.name}: ${g.games} games, ${pct(g.winRate)} win rate${g.lockedBy ? ` · locked by ${g.lockedBy}` : ""}${status === "banned" ? " · banned" : ""}`}
    >
      <God icon={g.icon} name={g.name} size={size} />
      <small>
        <b>{g.name}</b>
        <span>
          {g.games ? (
            <>
              {gamesLabel(g.games)} ·{" "}
              <i className={g.winRate >= 0.5 ? "win" : "loss"}>{pct(g.winRate)}</i>
            </>
          ) : (
            "no games yet"
          )}
        </span>
        {extra}
      </small>
      {onStar && (
        <button
          type="button"
          className={`star-btn ${star ? "on" : ""}`}
          title={star ? "Remove from favourites" : "Add to favourites"}
          onClick={onStar}
        >
          {star ? "★" : "☆"}
        </button>
      )}
      {status !== "open" && (
        <em className="chip-status">
          {status === "banned" ? "BANNED" : "TAKEN"}
        </em>
      )}
    </span>
  );
}

/** Usual roles: games per role and the first pick in role queue. */
function PickRoles({ e }) {
  return (
    <span className="pick-roles">
      <span className="pick-role-list">
        {e.roles?.length ? (
          e.roles.map((r) => (
            <span
              key={r.role}
              title={`${r.role}: ${r.games} games, ${pct(r.winRate)} win rate`}
            >
              <Role role={r.role} size={16} />
              <small>{r.games}</small>
            </span>
          ))
        ) : (
          <small className="muted">{e.loaded ? "—" : ""}</small>
        )}
      </span>
      {e.preferredRole && (
        <small className="muted">1st pick {e.preferredRole}</small>
      )}
    </span>
  );
}

function PickTeam({ side, title, note, rows, onPlayer, ally, manual }) {
  return (
    <section className={`card picks-team ${side}${ally ? " ally" : ""}`}>
      <div className="card-head">
        <span>{title}</span>
        <span className="muted">{note}</span>
      </div>
      {rows.map((e) => (
        <div className="pick-row" key={e.profileId || e.name}>
          <span className="pick-who">
            <span className="portrait">
              <God icon={e.godIcon} name={e.god || "Picking"} size={44} />
              {e.role && (
                <span className="role-badge">
                  <Role role={e.role} size={14} />
                </span>
              )}
            </span>
            <span>
              <PlayerLink
                p={{ profileId: e.profileId, name: e.name, team: e.team, role: e.role }}
                onPlayer={onPlayer}
              >
                <b><PName p={{ profileId: e.profileId, name: e.name, team: e.team, role: e.role }} /></b>
              </PlayerLink>
              <Tags id={e.profileId} />
              <small className="muted pick-sub">
                {[
                  e.missing
                    ? "not found on Smitesource"
                    : e.guess
                      ? `closest match for “${e.typed}”`
                      : e.god
                        ? `locked ${e.god}`
                        : manual
                          ? null
                          : "picking…",
                  [e.tier?.name, e.sr != null ? `${e.sr.toLocaleString()} SR` : null].filter(Boolean).join(" · ") || null,
                ]
                  .filter(Boolean)
                  .map((t, i) => (
                    <React.Fragment key={i}>
                      {i ? " · " : null}
                      <span className="nowrap">{t}</span>
                    </React.Fragment>
                  ))}
              </small>
            </span>
          </span>
          <PickRoles e={e} />
          <span className="pick-gods">
            {e.gods.length ? (
              e.gods.map((g) => (
                <GodChip
                  key={g.name}
                  g={g}
                  extra={
                    g.yourRecord ? (
                      <span
                        className="vs-line"
                        title={`Your record when an enemy played ${g.name}`}
                      >
                        you vs: {g.yourRecord.wins}W{" "}
                        {g.yourRecord.games - g.yourRecord.wins}L
                      </span>
                    ) : null
                  }
                />
              ))
            ) : (
              <small className="muted">
                {e.loaded
                  ? "no games this season"
                  : e.profileId
                    ? "loading their profile…"
                    : e.missing
                      ? "no player by that name, check the spelling"
                      : "profile hidden"}
              </small>
            )}
          </span>
        </div>
      ))}
    </section>
  );
}

function Picks({ match, youId, favorites, yourGods, vs, settings, onPlayer }) {
  const h = useMemo(
    () => pickHelper(match, youId, favorites, yourGods, vs),
    [match, youId, favorites, yourGods, vs],
  );
  if (!h) return null;
  const favs = favList(settings);
  const enemyLabel = h.yourTeam === 1 ? "CHAOS" : "ORDER";
  const enemySide = h.yourTeam === 1 ? "chaos" : "order";
  const allySide = h.yourTeam === 1 ? "order" : "chaos";
  const threats = h.enemies
    .flatMap((e) =>
      e.gods
        .filter((g) => g.status === "open" && g.comfort)
        .map((g) => ({ ...g, who: e.name })),
    )
    .sort((a, b) => b.games - a.games)
    .slice(0, 5);
  return (
    <div className="picks">
      <div className="picks-main">
        <PickTeam
          side={enemySide}
          title={
            <>
              <b className={enemySide}>{enemyLabel}</b> · WHAT THEY USUALLY PLAY
            </>
          }
          note="Usual roles and top 5 gods this season · gold ring = comfort pick (8+ games, 55%+) · your record against it underneath"
          rows={h.enemies}
          onPlayer={onPlayer}
          manual={match.manual}
        />
        {h.allies.length > 0 && (
          <PickTeam
            side={allySide}
            title={
              <>
                <b className={allySide}>YOUR TEAM</b> · THEIR MAINS
              </>
            }
            note="So you can see whose main you would take"
            rows={h.allies}
            onPlayer={onPlayer}
            ally
          />
        )}
      </div>
      <div className="picks-side">
        <BanIdeas enemies={h.enemies} />
        <section className="card">
          <div className="card-head">
            <span>WATCH FOR</span>
            <span className="muted">Open comfort picks on their side</span>
          </div>
          <div className="pick-list">
            {threats.length ? (
              threats.map((g) => (
                <GodChip
                  key={`${g.who}-${g.name}`}
                  g={g}
                  extra={<span className="muted">{g.who}</span>}
                />
              ))
            ) : (
              <small className="muted pad">
                No open comfort picks right now.
              </small>
            )}
          </div>
        </section>
        <section className="card">
          <div className="card-head">
            <span>YOUR BEST OPEN GODS</span>
            <span className="muted">
              Your record on saved games and this season, not banned or taken
            </span>
          </div>
          <div className="pick-list">
            {h.yourPicks.length ? (
              h.yourPicks.map((g) => (
                <GodChip key={g.name} g={g} star={favs.includes(g.name)} onStar={() => toggleFav(settings, g.name)} />
              ))
            ) : (
              <small className="muted pad">
                No season games on open gods yet.
              </small>
            )}
            <FavGods settings={settings} yourGods={yourGods} status={h.status} />
            {h.gone.length > 0 && (
              <div className="gone">
                <small className="muted">Gone:</small>
                {h.gone.map((g) => (
                  <GodChip key={g.name} g={g} size={28} />
                ))}
              </div>
            )}
          </div>
        </section>
        <p className="muted small picks-note">
          Smitesource does not publish god-vs-god counter data, so this uses
          each player's own record and yours. Your record against a god fills in
          as more of your matches are saved.
        </p>
      </div>
    </div>
  );
}

/* ---------- your record against enemy gods ---------- */

function VsGodsCard({ rows }) {
  const [sort, setSort] = useState("games");
  if (!rows?.length) return null;
  const list = [...rows].filter((r) =>
    sort === "games" ? true : r.games >= 3,
  );
  if (sort === "worst")
    list.sort((a, b) => a.winRate - b.winRate || b.games - a.games);
  if (sort === "best")
    list.sort((a, b) => b.winRate - a.winRate || b.games - a.games);
  const total = rows.reduce((a, r) => a + r.games, 0);
  return (
    <section className="card vs-card">
      <div className="card-head">
        <span>YOU VS ENEMY GODS</span>
        <span className="muted">
          From {Math.round(total / 5)} saved matches · grows as you play ·{" "}
          {[
            ["games", "most faced"],
            ["worst", "toughest"],
            ["best", "easiest"],
          ].map(([k, label]) => (
            <button
              key={k}
              className={`link ${sort === k ? "on" : ""}`}
              onClick={() => setSort(k)}
            >
              {label}
            </button>
          ))}
        </span>
      </div>
      <div className="vs-grid">
        {list.slice(0, 16).map((r) => (
          <div
            key={r.god}
            className="vs-cell"
            title={`Against ${r.god}: ${r.wins}W ${r.games - r.wins}L, your KDA ${ratio(r.kda)}${r.last ? ` · last ${when(r.last)}` : ""}`}
          >
            <God icon={r.icon} name={r.god} size={38} />
            <span>
              <b>{r.god}</b>
              <small>
                {r.games}× ·{" "}
                <i className={r.winRate >= 0.5 ? "win" : "loss"}>
                  {pct(r.winRate)}
                </i>{" "}
                · {ratio(r.kda)} KDA
              </small>
            </span>
          </div>
        ))}
        {!list.length && (
          <small className="muted pad">
            Needs at least 3 games against a god.
          </small>
        )}
      </div>
    </section>
  );
}

/* ---------- shareable session card ---------- */

function SessionSummary({ session, profile, onClose }) {
  const card = useRef(null);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(null);
  const pts = session.points || [];
  const best = [...pts].sort(
    (a, b) =>
      (b.kills + b.assists) / Math.max(1, b.deaths) -
      (a.kills + a.assists) / Math.max(1, a.deaths),
  )[0];
  const gods = Object.values(
    pts.reduce((acc, p) => {
      const k = p.god || "?";
      acc[k] = acc[k] || { name: k, icon: p.godIcon, games: 0, wins: 0 };
      acc[k].games += 1;
      if (p.won) acc[k].wins += 1;
      return acc;
    }, {}),
  ).sort((a, b) => b.games - a.games);
  const k = pts.reduce((a, p) => a + (p.kills || 0), 0);
  const d = pts.reduce((a, p) => a + (p.deaths || 0), 0);
  const as = pts.reduce((a, p) => a + (p.assists || 0), 0);
  const startTier = tierForSr(session.startSr);
  const endTier = tierForSr(session.endSr);
  const up = (session.delta || 0) >= 0;
  async function copy() {
    setNote("Copying…");
    const day = new Date(Date.parse(session.startedAt) || Date.now())
      .toISOString()
      .slice(0, 10);
    const res = await captureCard(card.current, `session-${day}`);
    if (res.path) setSaved(res.path);
    setNote(res.note);
  }
  return createPortal(
    <div
      className="modal-back"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal session-modal">
        <div className="share-card" ref={card}>
          <div className="share-top">
            <img src="./icon.png" alt="" />
            <span>
              <b>{profile?.name || "Session"}</b>
              <small>
                {when(session.startedAt)} · {session.games} games
              </small>
            </span>
            <span className="grow" />
            <span className={`share-delta ${up ? "win" : "loss"}`}>
              {Number.isFinite(session.delta)
                ? `${signed(session.delta)} SR`
                : ""}
            </span>
          </div>
          <div className="share-mid">
            <div className="share-rank">
              <Rank tier={startTier} sr={session.startSr} size={52} />
              <span>
                <small>START</small>
                <b>{fmt(session.startSr)}</b>
                <small>{startTier?.name || ""}</small>
              </span>
              <span className="arrow">→</span>
              <Rank tier={endTier} sr={session.endSr} size={52} />
              <span>
                <small>END</small>
                <b>{fmt(session.endSr)}</b>
                <small>{endTier?.name || ""}</small>
              </span>
            </div>
            <div className="share-stats">
              <span>
                <b>
                  <i className="win">{session.wins}W</i>{" "}
                  <i className="loss">{session.losses}L</i>
                </b>
                <small>
                  {pct(session.games ? session.wins / session.games : null)} win
                  rate
                </small>
              </span>
              <span>
                <b>
                  {k}/{d}/{as}
                </b>
                <small>{ratio(d ? (k + as) / d : k + as)} KDA</small>
              </span>
            </div>
          </div>
          <div className="share-games">
            {pts.map((p, i) => (
              <span
                key={p.id || i}
                className={`share-game ${resultClass(p.won)}`}
              >
                <God icon={p.godIcon} name={p.god} size={34} />
                <small>
                  {Number.isFinite(p.delta)
                    ? signed(p.delta)
                    : p.won
                      ? "W"
                      : "L"}
                </small>
              </span>
            ))}
          </div>
          <div className="share-foot">
            {best && (
              <span>
                Best game: <b>{best.god}</b> {best.kills}/{best.deaths}/
                {best.assists}
              </span>
            )}
            {gods[0] && (
              <span>
                Most played: <b>{gods[0].name}</b> ({gods[0].wins}-
                {gods[0].games - gods[0].wins})
              </span>
            )}
            <span className="grow" />
            <small>SMITE 2 TRACKER</small>
          </div>
        </div>
        <div className="modal-actions">
          <small className="muted">{note}</small>
          <span className="grow" />
          {saved && (
            <button
              className="btn ghost"
              onClick={() =>
                api("/api/window/reveal", {
                  method: "POST",
                  body: { path: saved },
                }).catch(() => {})
              }
            >
              Show file
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
          <button className="btn accent" onClick={copy}>
            Copy image
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- 1.19: settings pages ---------- */

const FONT_CHOICES = [
  ["default", "Outfit and Barlow (default)"],
  ["inter", "Inter, clean"],
  ["readable", "Atkinson Hyperlegible, easiest to read"],
  ["system", "Windows system font"],
];
const TEXT_CHOICES = [
  ["0.9", "Small"],
  ["1", "Normal"],
  ["1.1", "Large"],
  ["1.2", "Larger"],
  ["1.3", "Largest"],
];
const PLACE_KEY = "s2-last-place";
const TAB_LABELS = { lobby: "Lobby", matches: "Matches", stats: "Stats", friends: "Friends" };
const VIEW_LABELS = { scout: "Scout", picks: "Picks", board: "Scoreboard" };

/** A short list you can reorder with arrows. */
function OrderList({ value, labels, onChange }) {
  const list = value.split(",");
  const move = (i, by) => {
    const next = [...list];
    const [item] = next.splice(i, 1);
    next.splice(i + by, 0, item);
    onChange(next.join(","));
  };
  return (
    <span className="order-list">
      {list.map((k, i) => (
        <span key={k} className="order-item">
          <b>{labels[k]}</b>
          <button type="button" className="btn ghost small-btn" disabled={i === 0} onClick={() => move(i, -1)} title="Move left">
            ←
          </button>
          <button type="button" className="btn ghost small-btn" disabled={i === list.length - 1} onClick={() => move(i, 1)} title="Move right">
            →
          </button>
        </span>
      ))}
    </span>
  );
}

/** Type to add a god from the full list. */
function GodPicker({ onPick, placeholder = "Add a god…", exclude = [] }) {
  const [q, setQ] = useState("");
  const hits = q.trim().length
    ? GODS.filter((g) => g.name.toLowerCase().includes(q.trim().toLowerCase()) && !exclude.includes(g.name)).slice(0, 6)
    : [];
  return (
    <span className="god-picker">
      <input
        value={q}
        placeholder={placeholder}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && hits[0]) {
            e.preventDefault();
            onPick(hits[0].name);
            setQ("");
          }
        }}
      />
      {hits.length > 0 && (
        <span className="god-picker-list card">
          {hits.map((g) => (
            <button
              key={g.name}
              type="button"
              onClick={() => {
                onPick(g.name);
                setQ("");
              }}
            >
              {g.name}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

function favList(settings) {
  return (settings?.favGods || "").split(",").filter(Boolean);
}

function toggleFav(settings, name) {
  const list = favList(settings);
  const next = list.includes(name) ? list.filter((g) => g !== name) : [...list, name].slice(0, 30);
  return api("/api/settings", { method: "POST", body: { favGods: next.join(",") } }).catch(() => {});
}

function LookSettings({ state, set }) {
  const st = state.settings || {};
  const [bgNote, setBgNote] = useState("");
  const favs = favList(st);
  async function chooseBackground() {
    setBgNote("");
    const res = await api("/api/window/background", { method: "POST", timeout: 300000 }).catch(() => null);
    if (res?.ok) setBgNote(`Using ${res.name}`);
    else if (!res?.canceled) setBgNote(res?.reason || "That picture did not load.");
  }
  return (
    <div className="settings-grid">
      <section>
                  <h3>Look</h3>
                  <div className="menu-row static">
                    <span>
                      Accent colour
                      <span className="swatches">
                        {ACCENT_CHOICES.map(([name, color]) => (
                          <button
                            key={name}
                            type="button"
                            className={`swatch ${(st.accent || "teal") === name ? "on" : ""}`}
                            style={{ background: color }}
                            title={name[0].toUpperCase() + name.slice(1)}
                            onClick={() => set({ accent: name })}
                          />
                        ))}
                      </span>
                    </span>
                  </div>
                  <div className="menu-row static">
                    <span>
                      Layout
                      <small>Compact drops the small second lines so the key numbers get bigger</small>
                      <span className="switch inline">
                        {[
                          ["comfy", "Comfy"],
                          ["compact", "Compact"],
                        ].map(([v, label]) => (
                          <button key={v} type="button" className={(st.density || "comfy") === v ? "on" : ""} onClick={() => set({ density: v })}>
                            {label}
                          </button>
                        ))}
                      </span>
                    </span>
                  </div>
                  <label className="menu-row static">
                    <span>
                      Interface size
                      <small>Auto scales the app up on large screens.</small>
                      <select value={st.uiScale || "auto"} onChange={(e) => set({ uiScale: e.target.value })}>
                        {SCALE_CHOICES.map(([v, label]) => (
                          <option key={v} value={v}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </span>
                  </label>
      </section>
      <section>
        <h3>Background</h3>
        <label className="menu-row static">
          <span>
            Picture behind the app
            <small>Your own picture (a god splash you saved, a wallpaper) or a god's portrait art, faded so text stays readable</small>
            <select value={st.background || "none"} onChange={(e) => (e.target.value === "custom" && !st.backgroundName ? chooseBackground() : set({ background: e.target.value }))}>
              <option value="none">None</option>
              <option value="custom">Your own picture</option>
              <option value="god">A god's art</option>
            </select>
            {st.background === "custom" && (
              <small>
                {bgNote || (st.backgroundName ? `Using ${st.backgroundName}` : "No picture chosen yet")}{" "}
                <button type="button" className="link-btn" onClick={chooseBackground}>
                  Choose picture…
                </button>
              </small>
            )}
            {st.background !== "custom" && bgNote && <small>{bgNote}</small>}
            {st.background === "god" && (
              <span className="row-controls">
                <select value={st.backgroundGod || ""} onChange={(e) => set({ backgroundGod: e.target.value })}>
                  <option value="">Your most played god</option>
                  {GODS.map((g) => (
                    <option key={g.name} value={g.name}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </span>
            )}
          </span>
        </label>
        {st.background && st.background !== "none" && (
          <label className="menu-row static">
            <span>
              Fade
              <small>More fade keeps numbers easier to read</small>
              <select value={st.backgroundDim || "75"} onChange={(e) => set({ backgroundDim: e.target.value })}>
                {["40", "50", "60", "70", "75", "80", "85", "90"].map((v) => (
                  <option key={v} value={v}>
                    {v}%
                  </option>
                ))}
              </select>
            </span>
          </label>
        )}
        <h3>Text</h3>
        <label className="menu-row static">
          <span>
            Font
            <select value={st.font || "default"} onChange={(e) => set({ font: e.target.value })}>
              {FONT_CHOICES.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </span>
        </label>
        <label className="menu-row static">
          <span>
            Text size
            <small>Only text grows; the lobby still fits one screen</small>
            <span className="switch inline">
              {TEXT_CHOICES.map(([v, label]) => (
                <button key={v} type="button" className={(st.textSize || "1") === v ? "on" : ""} onClick={() => set({ textSize: v })}>
                  {label}
                </button>
              ))}
            </span>
          </span>
        </label>
        <label className="menu-row static">
          <span>
            Mini window see-through
            <small>Lower it to lay the mini window over the game. The click-through hotkey (Hotkeys page) lets clicks reach the game.</small>
            <span className="switch inline">
              {["100", "90", "80", "70", "60", "50"].map((v) => (
                <button key={v} type="button" className={(st.miniOpacity || "100") === v ? "on" : ""} onClick={() => set({ miniOpacity: v })}>
                  {v === "100" ? "Solid" : `${v}%`}
                </button>
              ))}
            </span>
          </span>
        </label>
      </section>
      <section>
        <h3>Tabs</h3>
        <label className="menu-row static">
          <span>
            Open on
            <select value={st.startTab || "lobby"} onChange={(e) => set({ startTab: e.target.value })}>
              {Object.entries(TAB_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </span>
        </label>
        <div className="menu-row static">
          <span>
            Tab order
            <OrderList value={st.tabOrder || "lobby,matches,stats,friends"} labels={TAB_LABELS} onChange={(v) => set({ tabOrder: v })} />
          </span>
        </div>
        <label className="menu-row static">
          <span>
            Lobby opens on
            <small>Auto shows Picks while anyone is picking, Scout otherwise</small>
            <select value={st.startView || "auto"} onChange={(e) => set({ startView: e.target.value })}>
              <option value="auto">Auto</option>
              {Object.entries(VIEW_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </span>
        </label>
        <div className="menu-row static">
          <span>
            Lobby view order
            <OrderList value={st.viewOrder || "scout,picks,board"} labels={VIEW_LABELS} onChange={(v) => set({ viewOrder: v })} />
          </span>
        </div>
        <h3>Favourite gods</h3>
        <div className="menu-row static">
          <span>
            Highlighted in Picks
            <small>Starred with your record and whether they are still open. You can also star gods on the Picks screen.</small>
            <span className="fav-list">
              {favs.map((g) => (
                <button key={g} type="button" className="fav-tag" onClick={() => toggleFav(st, g)} title="Remove">
                  ★ {g} ×
                </button>
              ))}
            </span>
            {favs.length < 30 && <GodPicker exclude={favs} onPick={(g) => toggleFav(st, g)} />}
          </span>
        </div>
      </section>
    </div>
  );
}

function MatchSettings({ state, set, hidden, toggleColumn }) {
  const st = state.settings || {};
  return (
    <div className="settings-grid">
      <section>
        <h3>Privacy</h3>
        <label className="menu-row">
          <input type="checkbox" checked={Boolean(st.streamer)} onChange={(e) => set({ streamer: e.target.checked })} />
          <span>
            Streamer-safe mode
            <small>Hides other players' names (shown as side and role, like "Chaos Jungle"), your notes and tags. Your own name still shows.</small>
          </span>
        </label>
        <label className="menu-row">
          <input type="checkbox" checked={st.avoidAlert !== false} onChange={(e) => set({ avoidAlert: e.target.checked })} />
          <span>
            Avoid-list alert
            <small>A warning in the lobby and a Windows notification when a player you tagged ⛔ Avoid is in your match</small>
          </span>
        </label>
        <label className="menu-row">
          <input type="checkbox" checked={st.friendAlert !== false} onChange={(e) => set({ friendAlert: e.target.checked })} />
          <span>
            Friend in your lobby notification
            <small>A Windows notification when a player you tagged Friend or Good is in your own match</small>
          </span>
        </label>
        <label className="menu-row">
          <input type="checkbox" checked={Boolean(st.friendWatch)} onChange={(e) => set({ friendWatch: e.target.checked })} />
          <span>
            Friends watch list
            <small>Checks the public profile of each player you tagged 🤝 Friend (up to 20; each one about every 3 minutes, or once a minute in turn with more than 3 friends) and tells you when one of them goes into a match</small>
          </span>
        </label>
        <label className="menu-row">
          <input type="checkbox" checked={st.friendLiveAlert !== false} disabled={!st.friendWatch} onChange={(e) => set({ friendLiveAlert: e.target.checked })} />
          <span>
            Friend in a match notification
            <small>A Windows notification when a friend on your watch list goes into a match. Turn it off to still see them on the Friends page without the pop-up. The bell on each friend turns it off for just that friend.</small>
          </span>
        </label>
        <label className="menu-row">
          <input type="checkbox" checked={Boolean(st.rankedOnly)} onChange={(e) => set({ rankedOnly: e.target.checked })} />
          <span>
            Ranked games only
            <small>Today's session, the last 7 days and the losing-streak alert leave out casual modes. Stats has its own mode filter.</small>
          </span>
        </label>
        <label className="menu-row">
          <input type="checkbox" checked={st.recap !== false} onChange={(e) => set({ recap: e.target.checked })} />
          <span>
            Match recap
            <small>When a match you watched live ends: result, SR, your game against your usual on that god, and you against the lobby</small>
          </span>
        </label>
        <h3>Scout columns</h3>
        {COLUMN_CHOICES.map(([col, label]) => (
          <label key={col} className="menu-row tight">
            <input type="checkbox" checked={!hidden.includes(col)} onChange={(e) => toggleColumn(col, e.target.checked)} />
            <span>{label}</span>
          </label>
        ))}
      </section>
    </div>
  );
}

const HOTKEY_ROWS = [
  ["mini", "Show or hide the mini window", "Works in game without taking focus"],
  ["banshot", "Read the ban screen", "Captures the screen under your mouse, reads the enemy names and scouts them"],
  ["streamer", "Streamer-safe mode on or off", ""],
  ["overlay", "Mini window: click-through on or off", "Clicks pass through the mini window to the game; press again to use it"],
  ["show", "Bring the app to the front", ""],
  ["lobby", "Open Lobby", ""],
  ["scout", "Open Scout", ""],
  ["picks", "Open Picks", ""],
  ["board", "Open Scoreboard", ""],
  ["matches", "Open Matches", ""],
  ["stats", "Open Stats", ""],
];

/** Turns a key press into an Electron accelerator ("Ctrl+Shift+B"). */
function acceleratorOf(e) {
  const k = e.key;
  if (["Control", "Shift", "Alt", "Meta"].includes(k)) return null;
  let key = null;
  if (/^[a-z0-9]$/i.test(k)) key = k.toUpperCase();
  else if (/^F\d{1,2}$/.test(k)) key = k;
  else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Numpad\d$/.test(e.code)) key = `Num${e.code.slice(6)}`;
  else key = { " ": "Space", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Insert: "Insert", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown", Delete: "Delete" }[k] || null;
  if (!key) return null;
  const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift"].filter(Boolean);
  return [...mods, key].join("+");
}

function KeyRecorder({ value, onChange, failed }) {
  const [recording, setRecording] = useState(false);
  const [note, setNote] = useState("");
  return (
    <span className="key-rec">
      <button
        type="button"
        className={`btn ghost small-btn key-btn ${recording ? "on" : ""} ${failed ? "bad" : ""}`}
        onClick={() => {
          setNote("");
          setRecording(true);
        }}
        onBlur={() => setRecording(false)}
        onKeyDown={(e) => {
          if (!recording) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.key === "Escape") return setRecording(false);
          if (e.key === "Backspace" || e.key === "Delete") {
            setRecording(false);
            return onChange("");
          }
          const accel = acceleratorOf(e);
          if (!accel) return;
          const needsMod = !/^(Shift\+)?F\d+$/.test(accel) && !/^(Ctrl|Alt)\+/.test(accel) && !/\+.*\+/.test(accel);
          if (needsMod) {
            setNote("Add Ctrl or Alt, so it does not fire while you type");
            return;
          }
          setRecording(false);
          onChange(accel);
        }}
      >
        {recording ? "Press keys…" : value || "Not set"}
      </button>
      {value && !recording && (
        <button type="button" className="link-btn" onClick={() => onChange("")}>
          clear
        </button>
      )}
      {note && <small className="loss">{note}</small>}
      {failed && !note && <small className="loss">Another app is using this key</small>}
    </span>
  );
}

const TAG_EMOJI = ["🏷️", "🔥", "💀", "🧠", "🛡️", "🎯", "🐢", "💬", "👑", "❄️", "🍀", "⚠️"];

/** Your own player tags: a name and an emoji. */
function CustomTags({ tags, set }) {
  const [label, setLabel] = useState("");
  const [icon, setIcon] = useState(TAG_EMOJI[0]);
  const save = (next) => set({ customTags: next });
  const add = () => {
    const text = label.trim().slice(0, 20);
    if (!text || tags.length >= 8) return;
    const id = `c${Date.now().toString(36).slice(-8)}`;
    save([...tags, { id, label: text, icon }]);
    setLabel("");
  };
  return (
    <div className="custom-tags">
      {tags.length > 0 && (
        <div className="note-tags">
          {tags.map((t) => (
            <span key={t.id} className="note-tag on custom">
              {t.icon} {t.label}
              <button type="button" className="tag-remove" title={`Remove the ${t.label} tag`} onClick={() => save(tags.filter((x) => x.id !== t.id))}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {tags.length < 8 ? (
        <div className="row-controls">
          <select value={icon} onChange={(e) => setIcon(e.target.value)} aria-label="Emoji">
            {TAG_EMOJI.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
          <input
            value={label}
            maxLength={20}
            placeholder="Tag name, like Good jungler"
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          <button type="button" className="btn ghost small-btn" disabled={!label.trim()} onClick={add}>
            Add tag
          </button>
        </div>
      ) : (
        <small className="muted">That is the most (8). Remove one to add another.</small>
      )}
    </div>
  );
}

/** Backup, restore, debug info, the log and the cache. */
function DataSettings({ state, set }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [sure, setSure] = useState(false);
  const run = async (key, task) => {
    setBusy(key);
    setNote("");
    try {
      setNote((await task()) || "");
    } catch {
      setNote("That did not work. Try again.");
    } finally {
      setBusy("");
    }
  };
  const st = state.settings || {};
  return (
    <div className="settings-grid two">
      <section>
        <h3>Backup</h3>
        <div className="menu-row static">
          <span>
            Save a backup
            <small>Your settings, game history, notes, tags and the boards of your own matches, in one file. Use it to move to a new PC or keep a copy.</small>
            <span className="row-controls">
              <button
                type="button"
                className="btn ghost small-btn"
                disabled={Boolean(busy)}
                onClick={() =>
                  run("backup", async () => {
                    const res = await api("/api/backup", { timeout: 300000 });
                    if (res.canceled) return "";
                    if (res.data) {
                      const blob = new Blob([JSON.stringify(res.data)], { type: "application/json" });
                      const a = document.createElement("a");
                      a.href = URL.createObjectURL(blob);
                      a.download = `smite2-tracker-backup-${res.data.at.slice(0, 10)}.json`;
                      a.click();
                      return "Backup saved to your downloads.";
                    }
                    return res.ok ? `Saved to ${res.path}` : res.reason || "The backup was not saved.";
                  })
                }
              >
                {busy === "backup" ? "Saving…" : "Save a backup…"}
              </button>
              <button
                type="button"
                className="btn ghost small-btn"
                disabled={Boolean(busy)}
                onClick={() =>
                  run("restore", async () => {
                    const res = await api("/api/restore", { method: "POST", timeout: 300000 });
                    if (res.canceled) return "";
                    return res.ok ? `Restored. ${res.restored} saved items came back from the backup.` : res.reason || "That backup did not load.";
                  })
                }
              >
                {busy === "restore" ? "Restoring…" : "Restore from a backup…"}
              </button>
            </span>
            <small>Restoring keeps what is already here and adds what the backup has. Settings and the tracked player come from the backup.</small>
          </span>
        </div>
        <h3>Your tags</h3>
        <div className="menu-row static">
          <span>
            Make your own tags
            <small>They show next to the built-in ones when you write a note on a player. Up to 8.</small>
            <CustomTags tags={st.customTags || []} set={set} />
          </span>
        </div>
      </section>
      <section>
        <h3>Problems</h3>
        <div className="menu-row static">
          <span>
            Report a problem
            <small>Copies the app version, Windows version, what the app has saved and its recent errors. Player names are left out.</small>
            <span className="row-controls">
              <button
                type="button"
                className="btn ghost small-btn"
                disabled={Boolean(busy)}
                onClick={() =>
                  run("debug", async () => {
                    const res = await api("/api/debug");
                    await navigator.clipboard.writeText(res.text || "");
                    return "Copied. Paste it into your message.";
                  })
                }
              >
                Copy debug info
              </button>
              <button type="button" className="btn ghost small-btn" onClick={() => api("/api/datafolder", { method: "POST", body: { which: "log" } }).catch(() => {})}>
                Show the log file
              </button>
              <button type="button" className="btn ghost small-btn" onClick={() => api("/api/datafolder", { method: "POST", body: { which: "folder" } }).catch(() => {})}>
                Open the data folder
              </button>
            </span>
          </span>
        </div>
        <div className="menu-row static">
          <span>
            Clear saved pages
            <small>Removes other players' saved profiles, searches and boards from matches you were not in. Your history, notes and own matches stay. The app reads those pages again when it needs them.</small>
            <span className="row-controls">
              {sure ? (
                <>
                  <button
                    type="button"
                    className="btn ghost small-btn loss"
                    onClick={() => {
                      setSure(false);
                      run("clear", async () => {
                        const res = await api("/api/cache/clear", { method: "POST" });
                        return `Cleared ${plural(res.removed || 0, "saved page")}.`;
                      });
                    }}
                  >
                    Yes, clear them
                  </button>
                  <button type="button" className="btn ghost small-btn" onClick={() => setSure(false)}>
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" className="btn ghost small-btn" disabled={Boolean(busy)} onClick={() => setSure(true)}>
                  Clear saved pages…
                </button>
              )}
            </span>
          </span>
        </div>
        {note && <p className="small accent-text data-note">{note}</p>}
      </section>
    </div>
  );
}

function HotkeySettings({ state, set, info }) {
  const st = state.settings || {};
  const keys = st.hotkeys || {};
  const value = (action) => (action === "mini" ? st.hotkey ?? "Ctrl+Shift+M" : keys[action] || "");
  const used = (accel, action) => accel && HOTKEY_ROWS.some(([a]) => a !== action && value(a) === accel);
  const failed = (action) => {
    const v = value(action);
    if (!v || !info) return false;
    if (action === "mini") return "hotkey" in info && info.hotkey !== v;
    return info.hotkeys && action in info.hotkeys && info.hotkeys[action] !== v;
  };
  const change = (action, accel) => {
    if (accel && used(accel, action)) {
      // One key, one job: the other action loses it.
      const patch = {};
      for (const [a] of HOTKEY_ROWS) if (a !== action && value(a) === accel) (a === "mini" ? (patch.hotkey = "") : ((patch.hotkeys ||= {})[a] = ""));
      set(patch);
    }
    if (action === "mini") set({ hotkey: accel });
    else set({ hotkeys: { [action]: accel } });
  };
  const half = Math.ceil(HOTKEY_ROWS.length / 2);
  return (
    <div className="settings-grid two">
      {[HOTKEY_ROWS.slice(0, half), HOTKEY_ROWS.slice(half)].map((rows, i) => (
        <section key={i}>
          {i === 0 && <p className="muted small settings-help">These work anywhere in Windows, also while Smite 2 has focus (borderless or windowed). Click a key, then press the new combination. Backspace clears it.</p>}
          {rows.map(([action, label, help]) => (
            <div key={action} className="menu-row static hotkey-row">
              <span>
                {label}
                {help && <small>{help}</small>}
              </span>
              <KeyRecorder value={value(action)} failed={failed(action)} onChange={(accel) => change(action, accel)} />
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

/* ---------- 1.19: background ---------- */

function godArtPath(name) {
  const file = String(name || "").replace(/[^A-Za-z]/g, "");
  return file ? `Gods/${file}/Default/t_GodPortrait_${file}.png` : null;
}

function Backdrop({ settings, profile }) {
  const kind = settings?.background || "none";
  if (kind === "none") return null;
  let url = null;
  if (kind === "custom" && settings.backgroundName) url = `/bg/custom?v=${encodeURIComponent(settings.backgroundName)}`;
  if (kind === "god") {
    const name = settings.backgroundGod || profile?.topGods?.[0]?.name;
    const known = (profile?.topGods || []).find((g) => g.name === name)?.icon;
    const path = known || godArtPath(name);
    url = path ? cdnImage(path, 1024) : null;
  }
  if (!url) return null;
  const dim = Number(settings.backgroundDim || 75) / 100;
  return (
    <div className={`backdrop ${kind}`} aria-hidden="true">
      <div className="backdrop-img" style={{ backgroundImage: `url("${url}")` }} />
      <div className="backdrop-dim" style={{ opacity: dim }} />
    </div>
  );
}

/* ---------- 1.19: ban phase ---------- */

/**
 * Reads enemy names from a ban-screen screenshot on this PC, then scouts them.
 * From the hotkey it captures the screen and scouts straight away when it can
 * tell which side is the enemy; otherwise you tick the names first.
 */
function BanReader({ auto, image: given, state, onClose, onScouted }) {
  const [step, setStep] = useState(given || auto ? "reading" : "choose");
  const [result, setResult] = useState(null);
  const [picked, setPicked] = useState([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const started = useRef(false);

  const scout = useCallback(
    async (names) => {
      setBusy(true);
      setNote("");
      const res = await api("/api/manual", { method: "POST", body: { names: names.join(", ") }, timeout: 120000 }).catch(() => null);
      setBusy(false);
      if (!res?.ok) return setNote(res?.reason || "The lookup failed.");
      onScouted?.();
      onClose();
    },
    [onClose, onScouted],
  );

  const read = useCallback(
    async (source) => {
      setStep("reading");
      setNote("");
      try {
        let img = source;
        if (!img) {
          const shot = await api("/api/window/screen", { method: "POST", timeout: 20000 });
          if (!shot?.ok) throw new Error(shot?.reason || "The screen could not be captured.");
          img = shot.image;
        }
        const prepared = await prepareShot(img);
        const res = await api("/api/banocr", { method: "POST", body: prepared, timeout: 90000 });
        if (!res?.ok) throw new Error(res?.reason || "The screenshot could not be read.");
        setResult(res);
        const side = res.enemy || (res.right.length ? "right" : "left");
        const names = (res[side] || []).slice(0, 5).map((p) => p.name);
        setPicked(names);
        setStep("pick");
        if (auto && res.enemy && names.length >= 3) {
          playMatchSound("ping");
          scout(names);
        } else if (!document.hasFocus()) {
          // The hotkey works from the tray too: say the names are waiting instead of sitting hidden.
          api("/api/window/notify", {
            method: "POST",
            body: { title: "Ban screen read", body: "Open Smite 2 Tracker to tick the enemy names." },
          }).catch(() => {});
        }
      } catch (e) {
        setNote(e.message || "The screenshot could not be read.");
        setStep("choose");
      }
    },
    [auto, scout],
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (given) read(given);
    else if (auto) read(null);
  }, [given, auto, read]);

  useEffect(() => {
    const paste = (e) => {
      const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
      if (file) fileToDataUrl(file).then(read);
    };
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("paste", paste);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("paste", paste);
      window.removeEventListener("keydown", esc);
    };
  }, [read, onClose]);

  const toggle = (name) => setPicked((cur) => (cur.includes(name) ? cur.filter((n) => n !== name) : cur.length >= 5 ? cur : [...cur, name]));
  const yourName = state.profile?.name;

  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card ban-modal">
        <div className="settings-top">
          <h2>Read the ban screen</h2>
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {step === "choose" && (
          <>
            <p className="muted">The names are read on this PC. Nothing is uploaded.</p>
            <div
              className="drop ban-drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) fileToDataUrl(f).then(read);
              }}
              onClick={() => input.current?.click()}
            >
              <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => e.target.files?.[0] && fileToDataUrl(e.target.files[0]).then(read)} />
              <b>Paste a screenshot (Ctrl+V), drop one here, or click to choose a file</b>
              <small className="muted">Win+Shift+S takes one. The ban screen with both teams' names works best.</small>
            </div>
            <div className="modal-actions">
              <button className="btn accent" onClick={() => read(null)}>
                Capture my screen now
              </button>
              <small className="muted">
                Captures the screen under your mouse. Faster in game: press {state.settings?.hotkeys?.banshot || "the ban-screen hotkey"} during ban phase.
              </small>
            </div>
          </>
        )}
        {step === "reading" && <div className="empty">Reading names…</div>}
        {step === "pick" && result && (
          <>
            <p className="muted">
              {result.enemy
                ? `Found ${yourName || "you"} on the ${result.enemy === "right" ? "left" : "right"}, so the ${result.enemy} side is ticked as the enemy team.`
                : "Tick the enemy names (up to 5). Names can be misread, so check the spelling."}
            </p>
            <div className="ban-cols">
              {["left", "right"].map((side) => (
                <div key={side} className={`ban-col ${result.enemy === side ? "enemy" : ""}`}>
                  <b>{side === "left" ? "LEFT SIDE" : "RIGHT SIDE"}{result.enemy === side ? " · ENEMIES" : result.enemy ? " · YOUR TEAM" : ""}</b>
                  {(result[side] || []).length ? (
                    result[side].map((p) => (
                      <label key={p.name} className="menu-row tight">
                        <input type="checkbox" checked={picked.includes(p.name)} onChange={() => toggle(p.name)} />
                        <span>
                          {p.name}
                          {p.conf < 75 && <small>unsure read</small>}
                        </span>
                      </label>
                    ))
                  ) : (
                    <small className="muted">No names read here.</small>
                  )}
                </div>
              ))}
            </div>
            {result.reason && <small className="loss">{result.reason}</small>}
            <div className="modal-actions">
              <button className="btn accent" disabled={busy || !picked.length} onClick={() => scout(picked)}>
                {busy ? "Looking up…" : `Scout ${picked.length} name${picked.length === 1 ? "" : "s"}`}
              </button>
              <button className="btn ghost" onClick={() => setStep("choose")}>
                Try another screenshot
              </button>
            </div>
          </>
        )}
        {note && <small className="loss">{note}</small>}
      </div>
    </div>,
    document.body,
  );
}

/** Players you tagged "avoid" in this lobby. */
function AvoidBanner({ match, youId }) {
  const { notes, streamer } = useContext(Extras);
  const nameOf = useName();
  if (!match) return null;
  const everyone = [...(match.order || []), ...(match.chaos || []), ...(match.roster || [])];
  const you = everyone.find((p) => p.profileId === youId);
  const flagged = everyone.filter((p) => p.profileId && p.profileId !== youId && notes?.[p.profileId]?.tags?.includes("avoid"));
  if (!flagged.length) return null;
  return (
    <div className="avoid-banner">
      <b>⛔ On your avoid list:</b>
      {flagged.map((p) => (
        <span key={p.profileId}>
          <b>{nameOf(p)}</b> {you && p.team != null && you.team != null ? (p.team === you.team ? "(your team)" : "(enemy team)") : ""}
          {!streamer && notes[p.profileId]?.note ? <i className="muted"> “{notes[p.profileId].note.slice(0, 90)}”</i> : null}
        </span>
      ))}
    </div>
  );
}

/** Estimated SR for a win and a loss in this match. */
function srPreview(state, match, favorites) {
  if (!match || !state.srBase) return null;
  const youId = state.profile?.id;
  const everyone = [...(match.order || []), ...(match.chaos || [])];
  const you = everyone.find((p) => p.profileId === youId);
  const team = you?.team ?? 1;
  const ours = teamAverage(team === 1 ? match.order : match.chaos, favorites);
  const theirs = teamAverage(team === 1 ? match.chaos : match.order, favorites);
  const full = match.order.length >= 3 && match.chaos.length >= 3;
  return srEstimate(state.srBase, full ? winChance(ours, theirs) : null);
}

function SrChip({ state, match, favorites }) {
  const est = srPreview(state, match, favorites);
  if (!est) return null;
  return (
    <span
      className="sr-chip"
      title={`Estimate from your last ${est.games} games that listed an SR change${est.chance != null ? `, adjusted for a ${Math.round(est.chance * 100)}% win chance from average SR` : ""}. Smitesource does not publish the real formula.`}
    >
      <small>IF YOU WIN</small> <b className="win">+{est.win}</b>
      <small>LOSE</small> <b className="loss">−{est.loss}</b>
      <small>SR est.</small>
    </span>
  );
}

/* ---------- 1.19: ban ideas and favourites in Picks ---------- */

function BanIdeas({ enemies }) {
  const nameOf = useName();
  const ideas = banIdeas(enemies, 4);
  return (
    <section className="card">
      <div className="card-head">
        <span>BAN IDEAS</span>
        <span className="muted">Open gods several enemies are good on</span>
      </div>
      <div className="pick-list">
        {ideas.length ? (
          ideas.map((g) => (
            <GodChip
              key={g.name}
              g={{ ...g, status: "open", comfort: g.comfort > 0 }}
              extra={
                <span className="muted" title={g.players.map((p) => `${nameOf(p)}: ${gamesLabel(p.games)}, ${pct(p.winRate)} win rate`).join(" · ")}>
                  {g.count > 1 ? `${g.count} enemies` : nameOf(g.players[0])}
                </span>
              }
            />
          ))
        ) : (
          <small className="muted pad">{enemies.some((e) => e.loaded) ? "No god stands out across their top 5s." : "Fills in as their profiles load."}</small>
        )}
      </div>
    </section>
  );
}

function FavGods({ settings, yourGods, status }) {
  const favs = favList(settings);
  if (!favs.length) return null;
  const key = (n) => String(n || "").toLowerCase().replace(/[^a-z]/g, "");
  return (
    <div className="fav-row">
      <small className="muted">★ Favourites:</small>
      {favs.map((name) => {
        const mine = (yourGods || []).find((g) => key(g.name) === key(name));
        const g = { name, icon: mine?.icon || godArtPath(name), games: mine?.games || 0, winRate: mine?.winRate ?? null, status: status(name) };
        return <GodChip key={name} g={g} size={30} />;
      })}
    </div>
  );
}

/* ---------- 1.19: match history with filters and CSV ---------- */

const RANGE_CHOICES = [
  ["all", "All saved"],
  ["today", "Today"],
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
  ["90d", "Last 90 days"],
  ["custom", "Pick dates"],
];

function useHistory(state) {
  const [rows, setRows] = useState(null);
  const stamp = `${state.player?.id}:${state.matches?.[0]?.id || ""}:${state.matches?.length || 0}`;
  useEffect(() => {
    let live = true;
    api("/api/history", { timeout: 15000 })
      .then((res) => live && setRows(res.rows || []))
      .catch(() => live && setRows((r) => r || []));
    return () => {
      live = false;
    };
  }, [stamp]);
  return rows;
}

function HistoryFilters({ rows, filters, setFilters, extra }) {
  const roles = [...new Set(rows.map((r) => r.role).filter(Boolean))].sort();
  const gods = [...new Set(rows.map((r) => r.god).filter(Boolean))].sort();
  const modes = [...new Set(rows.map((r) => r.mode).filter(Boolean))].sort();
  const f = (patch) => setFilters((cur) => ({ ...cur, ...patch }));
  return (
    <div className="filters">
      <select value={filters.range} onChange={(e) => f({ range: e.target.value })} aria-label="Date range">
        {RANGE_CHOICES.map(([v, label]) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>
      {filters.range === "custom" && (
        <>
          <input type="date" value={filters.from} onChange={(e) => f({ from: e.target.value })} aria-label="From" />
          <input type="date" value={filters.to} onChange={(e) => f({ to: e.target.value })} aria-label="To" />
        </>
      )}
      <select value={filters.role} onChange={(e) => f({ role: e.target.value })} aria-label="Role">
        <option value="">All roles</option>
        {roles.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
      <select value={filters.god} onChange={(e) => f({ god: e.target.value })} aria-label="God">
        <option value="">All gods</option>
        {gods.map((g) => (
          <option key={g} value={g}>
            {g}
          </option>
        ))}
      </select>
      {modes.length > 1 && (
        <select value={filters.mode} onChange={(e) => f({ mode: e.target.value })} aria-label="Mode">
          <option value="">All modes</option>
          {modes.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      )}
      {(filters.role || filters.god || filters.mode || filters.range !== "all") && (
        <button type="button" className="link-btn" onClick={() => setFilters(EMPTY_FILTERS)}>
          Clear filters
        </button>
      )}
      <span className="grow" />
      {extra}
    </div>
  );
}

const MATCH_TAG_LABELS = { tilted: "😤 Tilted", build: "🛠 New build", duo: "👥 Duo", learning: "📚 Learning a god", great: "⭐ Great game", throw: "💀 Throw" };

/** Your tags on one of your matches, shown next to its note. */
function MatchTagPicker({ id }) {
  const { matchTags } = useContext(Extras);
  if (!id || String(id).startsWith("manual-")) return null;
  const on = matchTags?.[id] || [];
  const toggle = (t) =>
    api("/api/matchtags", { method: "POST", body: { id, tags: on.includes(t) ? on.filter((x) => x !== t) : [...on, t] } }).catch(() => {});
  return (
    <span className="match-tags" aria-label="Tags on this match">
      {Object.entries(MATCH_TAG_LABELS).map(([k, label]) => (
        <button key={k} type="button" className={`tag-toggle ${on.includes(k) ? "on" : ""}`} aria-pressed={on.includes(k)} onClick={() => toggle(k)} title={on.includes(k) ? "Remove this tag" : "Tag this match"}>
          {label}
        </button>
      ))}
    </span>
  );
}

const EMPTY_FILTERS = { range: "all", from: "", to: "", role: "", god: "", mode: "" };

function ExportButton({ filters, count }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    setNote("");
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await api("/api/export", { method: "POST", body: { filters, name: `smite2-matches-${stamp}.csv` }, timeout: 300000 }).catch(() => null);
    setBusy(false);
    if (res?.ok && res.csv) {
      // Outside the desktop app: a normal browser download.
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([res.csv], { type: "text/csv" }));
      a.download = `smite2-matches-${stamp}.csv`;
      a.click();
      setNote(`Exported ${res.count} games`);
    } else if (res?.ok) setNote(`Saved ${res.count} games to ${res.path}`);
    else if (!res?.canceled) setNote(res?.reason || "The export failed.");
  }
  return (
    <span className="export">
      {note && <small className="muted">{note}</small>}
      <button type="button" className="btn ghost small-btn" disabled={busy || !count} onClick={run} title="Spreadsheet file for Excel or Google Sheets, with the filters above">
        {busy ? "Exporting…" : `Export ${count} to CSV`}
      </button>
    </span>
  );
}

const PAGE = 50;

function MatchHistory({ state, onOpen }) {
  const all = useHistory(state);
  const [filters, setFilters] = useState(() => {
    const god = window.__pendingGodFilter || "";
    window.__pendingGodFilter = null;
    return god ? { ...EMPTY_FILTERS, god } : EMPTY_FILTERS;
  });
  const [shown, setShown] = useState(PAGE);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState(null);
  const [tag, setTag] = useState("");
  const now = useNow(30000);
  // Search names, gods, notes and tags across saved games (on the app's side, where the boards are).
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return setFound(null);
    let live = true;
    const t = setTimeout(() => {
      api(`/api/history/search?q=${encodeURIComponent(q)}`)
        .then((res) => live && setFound(res.ids ? new Set(res.ids) : null))
        .catch(() => {});
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);
  // Ctrl+K can open Matches with a god picked.
  useEffect(() => {
    const pick = (e) => {
      window.__pendingGodFilter = null;
      setFilters({ ...EMPTY_FILTERS, god: e.detail || "" });
    };
    window.addEventListener("s2-filter-god", pick);
    return () => window.removeEventListener("s2-filter-god", pick);
  }, []);
  const tags = state.matchTags || {};
  const rows = useMemo(
    () => filterHistory(all || [], filters, now).filter((r) => (!found || found.has(r.id)) && (!tag || (tags[r.id] || []).includes(tag))),
    [all, filters, now, found, tag, tags],
  );
  useEffect(() => setShown(PAGE), [filters, found, tag]);
  if (!all) return <div className="empty card">Loading match history…</div>;
  if (!all.length) {
    return (
      <div className="empty card">
        {state.status?.checking ? "Loading match history…" : "No match history on the public profile yet."}
      </div>
    );
  }
  const wins = rows.filter((r) => r.won === true).length;
  const losses = rows.filter((r) => r.won === false).length;
  const deltas = rows.map((r) => r.delta).filter(Number.isFinite);
  return (
    <section className="card table-card">
      <div className="card-head">
        <span>MATCH HISTORY</span>
        <span className="muted">
          {rows.length} of {all.length} saved games
          {wins + losses ? ` · ${plural(wins, "win")}, ${plural(losses, "loss", "losses")} (${pct(wins / (wins + losses))})` : ""}
          {deltas.length ? ` · ${signed(deltas.reduce((a, b) => a + b, 0))} SR` : ""} · click a game for the full board
        </span>
      </div>
      <div className="filters history-search">
        <input
          type="search"
          value={query}
          placeholder="Search players, gods and notes…"
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search your games"
        />
        <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Tag">
          <option value="">All tags</option>
          {Object.entries(MATCH_TAG_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        {query.trim().length >= 2 && found && <small className="muted">{plural(found.size, "game")} found</small>}
      </div>
      <HistoryFilters rows={all} filters={filters} setFilters={setFilters} extra={<ExportButton filters={filters} count={rows.length} />} />
      {rows.length ? (
        <HistoryTable rows={rows.slice(0, shown)} onOpen={onOpen} now={now} />
      ) : (
        <div className="empty">No games match these filters.</div>
      )}
      {rows.length > shown && (
        <button type="button" className="btn ghost more-btn" onClick={() => setShown((n) => n + PAGE)}>
          Show {Math.min(PAGE, rows.length - shown)} more
        </button>
      )}
    </section>
  );
}

/* ---------- 1.19: god mastery ---------- */

const MASTERY_SORTS = [
  ["games", "Most played"],
  ["winRate", "Best win rate"],
  ["kda", "Best KDA"],
  ["trend", "Most improved"],
  ["last", "Recently played"],
];

function TrendLine({ points, field, width = 120, height = 30, domain }) {
  if (!points?.length || points.length < 2) return <small className="muted">—</small>;
  const vals = points.map((p) => p[field]);
  const lo = domain ? domain[0] : Math.min(...vals);
  const hi = domain ? domain[1] : Math.max(...vals);
  const span = hi - lo || 1;
  const x = (i) => 2 + (i / (points.length - 1)) * (width - 4);
  const y = (v) => height - 3 - ((Math.max(lo, Math.min(hi, v)) - lo) / span) * (height - 6);
  const d = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  return (
    <svg className="trend" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {field === "winRate" && <line x1="0" x2={width} y1={y(0.5)} y2={y(0.5)} className="trend-mid" />}
      <path d={d} />
      <circle cx={x(vals.length - 1)} cy={y(vals[vals.length - 1])} r="2.5" />
    </svg>
  );
}

function Arrow({ value, digits = 0, unit = "" }) {
  if (!Number.isFinite(value) || Math.abs(value) < (digits ? 0.05 : 0.005)) return <small className="muted">steady</small>;
  const up = value > 0;
  const text = digits ? Math.abs(value).toFixed(digits) : `${Math.round(Math.abs(value) * 100)}`;
  return (
    <small className={up ? "win" : "loss"}>
      {up ? "▲" : "▼"} {text}
      {unit}
    </small>
  );
}

/** One god's games as a chart: per-game KDA dots (won/lost) and the running win rate. */
function GodDetail({ row, games = [], onOpen, onClose }) {
  const [hover, setHover] = useState(null);
  const [ref, width] = useWidth(800);
  const pts = row.points;
  const W = Math.max(320, width);
  // Two panels on one time axis: KDA per game on top, running win rate below (no shared y scale).
  const H = 250;
  const KH = 140;
  const WT = KH + 24;
  const pad = { l: 40, r: 12, t: 12, b: 22 };
  const maxK = Math.max(4, ...pts.map((p) => Math.min(p.kda, 15)));
  const x = (i) => pad.l + (pts.length < 2 ? (W - pad.l - pad.r) / 2 : (i / (pts.length - 1)) * (W - pad.l - pad.r));
  const yK = (v) => pad.t + (1 - Math.min(v, 15) / maxK) * (KH - pad.t);
  const yW = (v) => WT + (1 - v) * (H - pad.b - WT);
  const wr = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${yW(p.winRate).toFixed(1)}`).join("");
  const h = hover != null ? pts[hover] : null;
  return (
    <section className="card god-detail">
      <div className="card-head">
        <span className="god-detail-title">
          <God icon={row.icon} name={row.god} size={32} /> {row.god.toUpperCase()} · {row.games} GAMES
        </span>
        <span className="muted">
          <i className="key-dot won" /> win <i className="key-dot lost" /> loss · hover a game for details, click to open its board
          <button className="link-btn" onClick={onClose}>
            close
          </button>
        </span>
      </div>
      <div className="god-chart" ref={ref} onMouseLeave={() => setHover(null)}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          {[0, maxK / 2, maxK].map((v) => (
            <g key={v} className="axis">
              <line x1={pad.l} x2={W - pad.r} y1={yK(v)} y2={yK(v)} />
              <text x={pad.l - 6} y={yK(v) + 4} textAnchor="end">
                {v.toFixed(v % 1 ? 1 : 0)}
              </text>
            </g>
          ))}
          <text className="panel-label" x={pad.l} y={pad.t - 2}>KDA PER GAME</text>
          <text className="panel-label" x={pad.l} y={WT - 6}>WIN RATE SO FAR</text>
          {[0, 0.5, 1].map((v) => (
            <g key={`w${v}`} className="axis">
              <line x1={pad.l} x2={W - pad.r} y1={yW(v)} y2={yW(v)} className={v === 0.5 ? "trend-mid" : ""} />
              <text x={pad.l - 6} y={yW(v) + 4} textAnchor="end">
                {v * 100}%
              </text>
            </g>
          ))}
          <path className="wr-line" d={wr} />
          {pts.map((p, i) => (
            <g key={i} onMouseEnter={() => setHover(i)} onClick={() => p.id && onOpen(p.id, null)} className="hit">
              <rect x={x(i) - Math.max(4, (W - pad.l - pad.r) / pts.length / 2)} y={pad.t} width={Math.max(8, (W - pad.l - pad.r) / pts.length)} height={H - pad.t - pad.b} fill="transparent" />
              {hover === i && <circle cx={x(i)} cy={yW(p.winRate)} r={4} className="wr-dot" />}
              <circle cx={x(i)} cy={yK(p.kda)} r={hover === i ? 6 : 4.5} className={p.won ? "won" : "lost"} />
            </g>
          ))}
          {h && <line className="crosshair" x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} />}
          <text className="axis-note" x={pad.l} y={H - 6}>
            {when(pts[0].start)}
          </text>
          <text className="axis-note" x={W - pad.r} y={H - 6} textAnchor="end">
            {when(pts[pts.length - 1].start)}
          </text>
        </svg>
        {h && (
          <div className="chart-tip" style={{ left: Math.min(W - 190, Math.max(0, x(hover) - 90)) }}>
            <b className={h.won ? "win" : "loss"}>{h.won ? "Win" : "Loss"}</b> · {when(h.start)}
            <br />
            {h.k}/{h.d}/{h.a} · {ratio(h.kda)} KDA{Number.isFinite(h.delta) ? ` · ${signed(h.delta)} SR` : ""}
            <br />
            Win rate after this game: {pct(h.winRate)}
          </div>
        )}
      </div>
      <GodExtras games={games} />
    </section>
  );
}

/** Aspects and builds on one god, from your saved games. */
function GodExtras({ games }) {
  const aspects = useMemo(() => aspectSplit(games), [games]);
  const build = useMemo(() => itemStats(games), [games]);
  if (!games?.length) return null;
  return (
    <div className="god-extras">
      {aspects.length > 1 && (
        <div>
          <b className="mini-title">ASPECTS</b>
          {aspects.map((a) => (
            <div key={a.name} className="extra-row">
              <span className="extra-name">{a.name}</span>
              <span className="muted">{gamesLabel(a.games)}</span>
              <b className={a.winRate >= 0.5 ? "win" : "loss"}>{pct(a.winRate)}</b>
            </div>
          ))}
        </div>
      )}
      {build.items.length > 0 && (
        <div className="build-list">
          <b className="mini-title" title="From the final items on your saved games. 'Without' is your win rate in games where you did not build it.">
            YOUR BUILDS · {gamesLabel(build.games)}
          </b>
          {build.items.map((it) => (
            <div key={it.icon} className="extra-row" title={`${it.name}: in ${pct(it.share)} of your games on this god`}>
              <Img src={cdnImage(it.icon, 48)} alt={it.name} size={26} fallback={(it.name || "?").slice(0, 2)} />
              <span className="extra-name">{it.name}</span>
              <span className="muted">{pct(it.share)} of games</span>
              <b className={it.winRate >= 0.5 ? "win" : "loss"}>{pct(it.winRate)} wins</b>
              <small className="muted">{it.without != null ? `${pct(it.without)} without` : ""}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const BLOCKS = ["12–4 AM", "4–8 AM", "8 AM–12", "12–4 PM", "4–8 PM", "8 PM–12"];

/** When you play best, the tilt curve, your season SR, game length and best teammates. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (m) => {
  const [y, mo] = m.split("-").map(Number);
  return `${MONTHS[mo - 1]} ${y}`;
};

/** 1.34: role trends, gods to try, personal records and season splits. */
function StatsExtras({ rows, state, onOpen }) {
  const trends = useMemo(() => roleTrends(rows), [rows]);
  const tryGods = useMemo(() => godsToTry(rows), [rows]);
  const records = useMemo(() => personalRecords(rows), [rows]);
  const splits = state.splits || [];
  const showValue = (r) => (r.unit === "KDA" ? ratio(r.value) : r.unit === "damage" || r.unit === "mitigated" ? short(r.value) : r.unit === "SR" ? signed(r.value) : fmt(r.value));
  return (
    <>
      <section className="card records">
        <div className="card-head">
          <span>YOUR RECORDS</span>
          <span className="muted">Best games and runs in your saved games · click one to open it</span>
        </div>
        <div className="record-grid">
          {records.map((r) => (
            <button key={r.label} type="button" className="record-tile" disabled={!r.id} onClick={() => r.id && onOpen(r.id)} title={r.id ? "Open this match" : ""}>
              <small>{r.label}</small>
              <b>
                <CountUp value={r.value} format={(v) => showValue({ ...r, value: v })} /> {r.unit === "SR" || r.unit === "KDA" ? r.unit : r.unit === "damage" || r.unit === "mitigated" ? "" : r.unit}
              </b>
              <span className="muted">
                {r.god ? `${r.god} · ` : ""}
                {r.games ? `${plural(r.games, "game")} · ` : ""}
                {when(r.start)}
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="card role-trends">
        <div className="card-head">
          <span>ROLE TRENDS</span>
          <span className="muted">Win rate and KDA in each role, month by month</span>
        </div>
        {trends.roles.length ? (
          <table className="history trend-table">
            <thead>
              <tr>
                <th>Role</th>
                {trends.months.map((m) => (
                  <th key={m}>{monthLabel(m)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {trends.roles.map((r) => (
                <tr key={r.role}>
                  <th>
                    <span className="trend-role">
                      <Role role={r.role} size={18} /> {r.role}
                    </span>
                  </th>
                  {r.cells.map((c) =>
                    c.games ? (
                      <td key={c.month} title={`${plural(c.games, "game")}`}>
                        <b className={c.winRate >= 0.5 ? "win" : "loss"}>{pct(c.winRate)}</b> <small className="muted">{ratio(c.kda)} KDA · {c.games}</small>
                      </td>
                    ) : (
                      <td key={c.month} className="muted">
                        —
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty">No roles listed on your saved games yet.</div>
        )}
      </section>
      <section className="card gods-to-try">
        <div className="card-head">
          <span>GODS TO TRY</span>
          <span className="muted">From your saved games</span>
        </div>
        <div className="try-cols">
          <div>
            <h4>💎 Worth playing more</h4>
            <small className="muted">Gods you have only played 3 to 8 times but won at least 60% of those games</small>
            {tryGods.gems.length ? (
              tryGods.gems.map((g) => (
                <div key={g.name} className="try-row">
                  <God icon={g.icon} name={g.name} size={26} />
                  <b>{g.name}</b>
                  <span className="win">{pct(g.winRate)}</span>
                  <small className="muted">
                    {g.wins} of {g.games} won
                  </small>
                </div>
              ))
            ) : (
              <p className="muted">None yet. Play a god a few times and win most of them to see it here.</p>
            )}
          </div>
          <div>
            <h4>📉 Going worse lately</h4>
            <small className="muted">Gods you have played 12 or more times whose last 6 games went worse than the ones before</small>
            {tryGods.slipping.length ? (
              tryGods.slipping.map((g) => (
                <div key={g.name} className="try-row">
                  <God icon={g.icon} name={g.name} size={26} />
                  <b>{g.name}</b>
                  <span className="loss">{pct(g.recent)}</span>
                  <small className="muted">lately, {pct(g.before)} before</small>
                </div>
              ))
            ) : (
              <p className="muted">Nothing here: none of your most played gods are going worse.</p>
            )}
          </div>
        </div>
      </section>
      <section className="card splits">
        <div className="card-head">
          <span>SEASON SPLITS</span>
          <span className="muted">Kept from your profile as you play, so a finished split stays here</span>
        </div>
        {splits.length ? (
          <table className="history">
            <thead>
              <tr>
                <th>Split</th>
                <th>Rank</th>
                <th>Peak</th>
                <th>Record</th>
                <th>KDA</th>
                <th>Top gods</th>
              </tr>
            </thead>
            <tbody>
              {splits.map((sp) => (
                <tr key={sp.split}>
                  <th>{sp.split}</th>
                  <td>
                    {sp.tier?.name || "Unranked"} {Number.isFinite(sp.sr) ? <small className="muted">{fmt(sp.sr)} SR</small> : null}
                  </td>
                  <td>{Number.isFinite(sp.peakSr) ? <>{sp.peakTier?.name || ""} <small className="muted">{fmt(sp.peakSr)} SR</small></> : "—"}</td>
                  <td>
                    {sp.wins ?? "—"}W {sp.losses ?? "—"}L {Number.isFinite(sp.winRate) ? <small className="muted">{pct(sp.winRate)}</small> : null}
                  </td>
                  <td>{Number.isFinite(sp.kda) ? ratio(sp.kda) : "—"}</td>
                  <td>{(sp.topGods || []).map((g) => g.name).join(", ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty">The current split shows here after the next check.</div>
        )}
      </section>
    </>
  );
}

function Insights({ rows, state, onOpen, onPlayer }) {
  const times = useMemo(() => playTimes(rows), [rows]);
  const sessions = useMemo(() => sessionsOf(rows), [rows]);
  const buckets = useMemo(() => sessionBuckets(rows), [rows]);
  const [allSessions, setAllSessions] = useState(false);
  const series = useMemo(() => srSeries(rows), [rows]);
  const lengths = useMemo(() => lengthBuckets(rows), [rows]);
  const [mates, setMates] = useState(null);
  const older = state.older;
  useEffect(() => {
    let live = true;
    api("/api/teammates", { timeout: 15000 })
      .then((res) => live && setMates(res))
      .catch(() => live && setMates({ rows: [] }));
    return () => {
      live = false;
    };
  }, [state.version >> 3, older?.done]);
  if (!rows?.length) return null;
  const shade = (c) => {
    if (!c.games) return "transparent";
    const hue = c.winRate >= 0.5 ? "52, 211, 153" : "248, 113, 113";
    const strength = Math.min(1, Math.abs(c.winRate - 0.5) * 3) * Math.min(1, c.games / 6);
    return `rgba(${hue}, ${0.12 + strength * 0.6})`;
  };
  return (
    <section className="insights">
      <section className="card">
        <div className="card-head">
          <span>WHEN YOU PLAY BEST</span>
          <span className="muted">
            {times.best ? `Best: ${DAYS[times.best.day]} ${BLOCKS[times.best.block]}, ${pct(times.best.winRate)} over ${gamesLabel(times.best.games)}` : "Win rate by day and time, your local time"}
          </span>
        </div>
        <table className="heat">
          <thead>
            <tr>
              <th />
              {BLOCKS.map((b) => (
                <th key={b}>{b}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {times.cells.map((row, d) => (
              <tr key={d}>
                <th>{DAYS[d]}</th>
                {row.map((c, b) => (
                  <td key={b} style={{ background: shade(c) }} title={c.games ? `${DAYS[d]} ${BLOCKS[b]}: ${plural(c.wins, "win")} of ${gamesLabel(c.games)} (${pct(c.winRate)})` : "No games"}>
                    {c.games ? pct(c.winRate) : ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card sessions-card">
        <div className="card-head">
          <span>YOUR SESSIONS</span>
          <span className="muted" title="A session is a run of games with less than 3 hours between one game and the next. A longer break starts a new session.">
            A session is games with less than 3 hours between them
          </span>
        </div>
        <div className="session-buckets">
          {buckets.map((b) => (
            <div key={b.key} className="session-bucket" title={b.games ? `${b.label} of a session: ${plural(b.wins, "win")} of ${gamesLabel(b.games)}` : "No games"}>
              <small>{b.label}</small>
              <b className={b.games ? (b.winRate >= 0.5 ? "win" : "loss") : "muted"}>{b.games ? pct(b.winRate) : "—"}</b>
              <small className="muted">{b.games ? gamesLabel(b.games) : "no games"}</small>
            </div>
          ))}
        </div>
        <div className="session-list">
          {(allSessions ? sessions.slice(0, 30) : sessions.slice(0, 6)).map((x) => (
            <div key={x.start} className="session-line">
              <span className="session-when" title={`${when(x.start)} to ${when(x.end)}`}>
                {new Date(x.start).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                <small className="muted">
                  {" "}
                  {new Date(x.start).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} to{" "}
                  {new Date(x.end).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                </small>
              </span>
              <span className="session-dots">
                {x.results.map((w, i) => (
                  <i key={i} className={w ? "w" : "l"} />
                ))}
              </span>
              <span className="muted">{gamesLabel(x.games)}</span>
              <b className={x.winRate >= 0.5 ? "win" : "loss"}>
                {x.wins}–{x.losses}
              </b>
              <span className={`session-sr ${Number.isFinite(x.srChange) ? (x.srChange >= 0 ? "win" : "loss") : "muted"}`}>
                {Number.isFinite(x.srChange) ? `${signed(x.srChange)} SR` : ""}
              </span>
            </div>
          ))}
        </div>
        {sessions.length > 6 && (
          <button type="button" className="link-btn session-more" onClick={() => setAllSessions((v) => !v)}>
            {allSessions ? "Show fewer" : `Show more (${plural(sessions.length, "session")} saved)`}
          </button>
        )}
      </section>
      <section className="card">
        <div className="card-head">
          <span>SR OVER TIME</span>
          <span className="muted">
            {series.length ? `${fmt(series[0].sr)} → ${fmt(series[series.length - 1].sr)} over ${gamesLabel(series.length)}` : "Needs games that list your SR"}
          </span>
        </div>
        <SrLine points={series} onOpen={onOpen} />
      </section>
      <section className="card">
        <div className="card-head">
          <span>GAME LENGTH</span>
          <span className="muted">Short games are often surrenders</span>
        </div>
        <div className="length-rows">
          {lengths.map((b) => (
            <div key={b.key} className="extra-row">
              <span className="extra-name">{b.label}</span>
              <span className="muted">{gamesLabel(b.games)}</span>
              <b className={b.winRate >= 0.5 ? "win" : "loss"}>{b.games ? `${pct(b.winRate)} wins` : "—"}</b>
            </div>
          ))}
        </div>
      </section>
      <StatsExtras rows={rows} state={state} onOpen={onOpen} />
      <section className="card mates">
        <div className="card-head">
          <span>BEST TEAMMATES</span>
          <span className="muted">From saved boards: players on your side in 2 or more games · click one to open their profile</span>
        </div>
        {state.duo?.record?.with > 0 && (
          <p className="duo-record">
            <b>With {state.settings?.streamer ? "your duo" : state.duo.name || "your duo"}:</b>{" "}
            <span className={state.duo.record.withWins / state.duo.record.with >= 0.5 ? "win" : "loss"}>
              {pct(state.duo.record.withWins / state.duo.record.with)}
            </span>{" "}
            wins in {plural(state.duo.record.with, "game")}
            {state.duo.record.without > 0 && (
              <>
                {" · without them: "}
                <span className={state.duo.record.withoutWins / state.duo.record.without >= 0.5 ? "win" : "loss"}>
                  {pct(state.duo.record.withoutWins / state.duo.record.without)}
                </span>{" "}
                in {plural(state.duo.record.without, "game")}
              </>
            )}
          </p>
        )}
        {mates?.rows?.length ? (
          <table className="history">
            <thead>
              <tr>
                <th>Player</th>
                <th>Games together</th>
                <th>Win rate</th>
                <th>Queued with you</th>
                <th>Last</th>
              </tr>
            </thead>
            <tbody>
              {mates.rows.map((m) => (
                <tr
                  key={m.id}
                  className={onPlayer ? "click" : ""}
                  title={onPlayer ? "Open their profile" : ""}
                  onClick={() => onPlayer?.({ id: m.id, name: m.name })}
                >
                  <td>
                    <b>
                      <PName p={{ name: m.name, profileId: m.id }} />
                    </b>{" "}
                    <Tags id={m.id} />
                  </td>
                  <td className="num">{m.games}</td>
                  <td className={`num strong ${m.winRate >= 0.5 ? "win" : "loss"}`}>{pct(m.winRate)}</td>
                  <td className="num">{m.party ? gamesLabel(m.party) : "—"}</td>
                  <td className="muted small">{ago(m.last)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty">{mates ? "No teammate shows up in 2 or more of your saved boards yet." : "Loading…"}</div>
        )}
        <div className="older-row">
          {older?.running ? (
            <span className="muted">
              Opening older games: {older.done} of {older.total}…
            </span>
          ) : (
            <>
              <button
                type="button"
                className="btn ghost small-btn"
                disabled={!mates?.olderLeft}
                onClick={() => api("/api/older", { method: "POST", body: { count: 20 } }).catch(() => {})}
              >
                Load 20 older games
              </button>
              <small className="muted">
                {older?.blocked && !older?.running
                  ? "Smitesource paused the app partway through. Try again in a few minutes. "
                  : ""}
                {mates?.olderLeft
                  ? `${gamesLabel(mates.olderLeft)} in your history have no saved board yet. Loading them fills in teammates, "played before" and your record against gods.`
                  : "Every saved game has its board."}
              </small>
            </>
          )}
        </div>
      </section>
    </section>
  );
}

/** Your SR after each game as a line; click a point to open that match. */
function SrLine({ points, onOpen }) {
  const [ref, width] = useWidth(600);
  const [hover, setHover] = useState(null);
  if (points.length < 2) return <div className="empty">Play a few more games that list your SR.</div>;
  const W = Math.max(280, width);
  const H = 160;
  const pad = { l: 44, r: 10, t: 10, b: 18 };
  const lo = Math.min(...points.map((p) => p.sr));
  const hi = Math.max(...points.map((p) => p.sr));
  const span = Math.max(50, hi - lo);
  const x = (i) => pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - (v - lo) / span) * (H - pad.t - pad.b);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.sr).toFixed(1)}`).join("");
  const h = hover != null ? points[hover] : null;
  return (
    <div className="sr-line" ref={ref}>
      <svg width={W} height={H} onMouseLeave={() => setHover(null)}>
        {[lo, lo + span / 2, lo + span].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="grid" />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="axis">
              {fmt(v)}
            </text>
          </g>
        ))}
        <path d={d} className="line" />
        {points.map((p, i) => (
          <circle
            key={p.id || i}
            cx={x(i)}
            cy={y(p.sr)}
            r={hover === i ? 5 : points.length > 120 ? 0 : 2.5}
            className={p.won ? "won" : "lost"}
            onMouseEnter={() => setHover(i)}
            onClick={() => p.id && onOpen?.(p.id, null)}
          />
        ))}
        <rect
          x={pad.l}
          y={0}
          width={W - pad.l - pad.r}
          height={H}
          fill="transparent"
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const i = Math.round(((e.clientX - r.left) / r.width) * (points.length - 1));
            setHover(Math.max(0, Math.min(points.length - 1, i)));
          }}
          onClick={() => hover != null && points[hover].id && onOpen?.(points[hover].id, null)}
        />
      </svg>
      {h && (
        <div className="chart-tip" style={{ left: Math.min(W - 180, Math.max(0, x(hover) - 80)) }}>
          <b>{fmt(h.sr)} SR</b> · <span className={h.won ? "win" : "loss"}>{h.won ? "Win" : "Loss"}</span>
          <br />
          {h.god || ""} · {when(h.at)}
        </div>
      )}
    </div>
  );
}

function GodMastery({ state, onOpen, onPlayer }) {
  const all = useHistory(state);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [sort, setSort] = useState("games");
  const [open, setOpen] = useState(null);
  const [minGames, setMinGames] = useState(1);
  const now = useNow(60000);
  const filtered = useMemo(() => filterHistory(all || [], { ...filters, god: "" }, now), [all, filters, now]);
  const rows = useMemo(() => godMastery(filtered), [filtered]);
  const favs = favList(state.settings);
  if (!all) return <div className="empty card">Loading your saved games…</div>;
  const list = rows.filter((r) => r.games >= minGames);
  const sorted = [...list].sort((a, b) => {
    if (sort === "winRate") return b.winRate - a.winRate || b.games - a.games;
    if (sort === "kda") return b.kda - a.kda;
    if (sort === "trend") return (b.trend?.winRate ?? -9) - (a.trend?.winRate ?? -9);
    if (sort === "last") return Date.parse(b.last || "") - Date.parse(a.last || "");
    return b.games - a.games;
  });
  const detail = open && rows.find((r) => r.god === open);
  const total = rows.reduce((a, r) => a + r.games, 0);
  return (
    <>
      <section className="card table-card mastery">
        <div className="card-head">
          <span>GOD MASTERY</span>
          <span className="muted">
            {rows.length} gods from {total} saved games. The app keeps every game it sees on your profile (up to 800), so this grows as you play. Trend compares your last 10 games on a god with the ones before.
          </span>
        </div>
        <HistoryFilters
          rows={all}
          filters={filters}
          setFilters={setFilters}
          extra={
            <span className="row-controls">
              <select value={minGames} onChange={(e) => setMinGames(Number(e.target.value))} aria-label="Minimum games">
                {[1, 3, 5, 10, 20].map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "Any games" : `${n}+ games`}
                  </option>
                ))}
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
                {MASTERY_SORTS.map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </span>
          }
        />
        {detail && (
          <GodDetail
            row={detail}
            games={filtered.filter((g) => String(g.god).toLowerCase() === String(detail.god).toLowerCase())}
            onOpen={onOpen}
            onClose={() => setOpen(null)}
          />
        )}
        {sorted.length ? (
          <table className="history mastery-table">
            <thead>
              <tr>
                <th>God</th>
                <th>Games</th>
                <th>Win rate</th>
                <th>Win rate over time</th>
                <th>KDA</th>
                <th>KDA per game</th>
                <th title="Your last 10 games on this god compared with the games before them">Last 10 vs before</th>
                <th>Avg damage</th>
                <th>SR</th>
                <th>Last played</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.god} className={open === r.god ? "on" : ""} onClick={() => setOpen((o) => (o === r.god ? null : r.god))}>
                  <td>
                    <div className="god-cell">
                      <God icon={r.icon} name={r.god} size={36} />
                      <span>
                        <b>
                          {favs.includes(r.god) ? "★ " : ""}
                          {r.god}
                        </b>
                        {r.role && <small className="muted">{r.role}</small>}
                      </span>
                    </div>
                  </td>
                  <td className="num">
                    <div className="strong">{r.games}</div>
                    <div className="muted small">
                      {r.wins}W {r.losses}L
                    </div>
                  </td>
                  <td className={`num strong ${r.winRate >= 0.5 ? "win" : "loss"}`}>{pct(r.winRate)}</td>
                  <td>
                    <TrendLine points={r.points} field="winRate" domain={[0, 1]} />
                  </td>
                  <td className="num strong">{ratio(r.kda)}</td>
                  <td>
                    <TrendLine points={r.points} field="kda" domain={[0, Math.max(4, ...r.points.map((p) => Math.min(15, p.kda)))]} />
                  </td>
                  <td>
                    {r.trend ? (
                      <span className="trend-cell">
                        <Arrow value={r.trend.winRate} unit=" pts" />
                        <Arrow value={r.trend.kda} digits={1} unit=" KDA" />
                      </span>
                    ) : (
                      <small className="muted" title="This compares your last 10 games on a god with the ones before them, so it needs at least 11 games on that god.">
                        {Math.max(1, 11 - r.games)} more {11 - r.games === 1 ? "game" : "games"} to show
                      </small>
                    )}
                  </td>
                  <td className="num dmg">{fmt(r.damage)}</td>
                  <td className={`num strong ${r.sr >= 0 ? "win" : "loss"}`}>{Number.isFinite(r.sr) ? signed(r.sr) : "—"}</td>
                  <td className="muted small">{ago(r.last, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty">No games match these filters.</div>
        )}
      </section>
      <Insights rows={filtered} state={state} onOpen={onOpen} onPlayer={onPlayer} />
    </>
  );
}
