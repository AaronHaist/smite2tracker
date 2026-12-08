import {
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
import {
  cdnImage,
  pickHelper,
  rankArtUrl,
  recordOnGod,
  roleIcon,
  sessionOf,
  streakOf,
  teamAverage,
  tierForSr,
  winChance,
} from "../server/model.js";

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
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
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
      src={cdnImage(icon, size * 2)}
      alt={name}
      size={size}
      className={`god ${className}`}
    />
  );
}

function Rank({ tier, sr, size = 28 }) {
  const t = tier || tierForSr(sr);
  if (!t)
    return <span className="rank-none" style={{ width: size, height: size }} />;
  return (
    <Img
      src={rankArtUrl(t, size * 2)}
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
      <b>{r.games}g</b> ·{" "}
      <i className={r.winRate >= 0.5 ? "win" : "loss"}>{pct(r.winRate)}</i>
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
  if (!p?.profileId || !onPlayer)
    return <span className={className}>{children}</span>;
  return (
    <button
      type="button"
      className={`plink ${className}`}
      title={`Open ${p.name || "this player"}'s profile`}
      onClick={() => onPlayer({ id: p.profileId, name: p.name })}
    >
      {children}
    </button>
  );
}

/* ---------- your notes, and who you have played with ---------- */

// Notes you keep on players and "played with you before" counts, shared by every screen.
const Extras = createContext({ notes: {}, met: {} });

const TAGS = {
  good: { icon: "👍", label: "Good teammate" },
  friend: { icon: "🤝", label: "Friend" },
  carry: { icon: "⭐", label: "Carries" },
  smurf: { icon: "🎭", label: "Smurf" },
  troll: { icon: "🤡", label: "Troll" },
  toxic: { icon: "☠️", label: "Toxic" },
};

async function saveNote(id, value) {
  return api("/api/note", { method: "POST", body: { id, ...value } });
}

/** Tag icons and a note marker for a player you have written about. */
function Tags({ id }) {
  const { notes } = useContext(Extras);
  const n = id ? notes?.[id] : null;
  if (!n) return null;
  return (
    <span
      className="tags"
      title={[...(n.tags || []).map((t) => TAGS[t]?.label), n.note]
        .filter(Boolean)
        .join(" · ")}
    >
      {(n.tags || []).map((t) => (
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
  const { met } = useContext(Extras);
  const m = id ? met?.[id] : null;
  if (!m?.games) return null;
  const parts = [];
  if (m.with)
    parts.push(`with you ${m.with}× (${m.withWins}W ${m.with - m.withWins}L)`);
  if (m.against)
    parts.push(`against you ${m.against}× (you won ${m.againstWins})`);
  return (
    <span
      className="met"
      title={`Played before: ${parts.join(", ")}${m.last ? ` · last ${when(m.last)}` : ""}`}
    >
      met {m.games}×
    </span>
  );
}

function NoteEditor({ id, name, onDone, autoFocus }) {
  const { notes } = useContext(Extras);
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
              await saveNote(id, { name, note: "", tags: [] }).catch(() => {});
              setBusy(false);
              setNote("");
              setTags([]);
              onDone?.();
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
function NoteButton({ p }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) =>
      box.current && !box.current.contains(e.target) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  if (!p?.profileId) return null;
  return (
    <span className="note-btn-wrap" ref={box}>
      <button
        type="button"
        className="note-btn"
        title="Tag this player or add a note"
        onClick={() => setOpen((o) => !o)}
      >
        ✎
      </button>
      {open && (
        <div className="note-pop card">
          <b>{p.name}</b>
          <NoteEditor
            id={p.profileId}
            name={p.name}
            onDone={() => setOpen(false)}
            autoFocus
          />
        </div>
      )}
    </span>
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

function SessionChart({ session, title = "TODAY'S SESSION", onOpen, onShare }) {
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
        <span>{title}</span>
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
                className={`dot ${p.won ? "w" : "l"}`}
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
                <i className={h.won ? "win" : "loss"}>
                  {h.won ? "Win" : "Loss"}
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
    return <Mini />;
  return <Main />;
}

function usePolledState(ms = 1500) {
  const [state, setState] = useState(null);
  const versionRef = useRef(-1);
  const pull = useCallback(async () => {
    try {
      const next = await api("/api/state", { timeout: 5000 });
      if (next.version !== versionRef.current) {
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

function GoalCard({ goal, tiers, sr }) {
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
                : `${pct(goal.progress)} of the way from ${fmt(goal.from)} SR, where you set it. About ${Math.max(1, Math.ceil(goal.left / 60))} net wins at ~60 SR a game.`}
            </small>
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
          <small className="muted">{r.games}g</small>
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
                {g.games}g · <i className={g.winRate >= 0.5 ? "win" : "loss"}>{pct(g.winRate)}</i>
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
  rank: "128px",
  season: "112px",
  roles: "74px",
  gods: "minmax(210px, 1.4fr)",
};

/** Accent colour, layout density and Scout columns live on the root element. */
function useLook(settings) {
  const accent = settings?.accent || "teal";
  const density = settings?.density || "comfy";
  const hide = settings?.scoutHide || "";
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.accent = accent;
    root.dataset.density = density;
    const hidden = hide.split(",").filter(Boolean);
    if (hidden.length) {
      root.dataset.scoutHide = hidden.join(" ");
      const cols = ["minmax(170px, 1.6fr)", ...["rank", "season", "roles", "gods"].filter((c) => !hidden.includes(c)).map((c) => SCOUT_COLUMN_WIDTHS[c])];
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

function Main() {
  const { state, setState, pull, versionRef } = usePolledState(1500);
  useLook(state?.settings);
  const [tab, setTab] = useState("lobby");
  const [opened, setOpened] = useState(null); // { id, listed, match, loading, reason }
  const [views, setViews] = useState({}); // match id -> "scout" | "board"
  const [person, setPerson] = useState(null); // { id, name } of a player opened from the lobby
  const [sharing, setSharing] = useState(false);
  const [sharingWeek, setSharingWeek] = useState(false);

  useEffect(() => {
    const focus = () =>
      api("/api/refresh", { method: "POST" })
        .then(pull)
        .catch(() => {});
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, [pull]);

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
  const view =
    lobby?.kind === "manual"
      ? "picks"
      : (lobbyId && views[lobbyId]) || (picking ? "picks" : "scout");
  const setView = (next) =>
    lobbyId && setViews((v) => ({ ...v, [lobbyId]: next }));
  // The lobby tab is the match alone, sized to one screen. Your own profile lives on the Matches tab.
  const lobbyScreen =
    tab === "lobby" && !opened && !person && Boolean(lobby?.match);
  // A match opened from Matches gets the same one-screen board.
  const matchScreen = Boolean(opened) && !person;
  const extras = { notes: state.notes || {}, met: lobby?.met || {} };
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
    setPerson(who);
  };

  return (
    <Extras.Provider value={extras}>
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
          onPick={choose}
          onLogout={() => choose(null)}
          onPlayer={onPlayer}
        />
        <main className={`page ${lobbyScreen || matchScreen ? "wide" : ""}`}>
          {!lobbyScreen && !matchScreen && !person && (
            <Header
              profile={state.profile}
              matches={state.matches}
              fallbackName={state.player.name}
            />
          )}
          {person ? (
            <Person
              who={person}
              onBack={() => setPerson(null)}
              onOpen={(id, listed) => {
                setPerson(null);
                openMatch(id, listed);
              }}
            />
          ) : opened ? (
            <Opened
              opened={opened}
              youId={state.profile?.id}
              onBack={() => setOpened(null)}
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
            />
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
                <GoalCard goal={state.goal} tiers={state.tiers} sr={state.profile?.sr} />
                <WeekCard week={state.week} onShare={() => setSharingWeek(true)} />
                <RolesCard profile={state.profile} week={state.week} />
              </div>
              <VsGodsCard rows={state.vsGods} />
              <Matches state={state} onOpen={openMatch} />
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
        </main>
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

function Search({ onPick, autoFocus, big }) {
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

function Updater({ autoUpdate, inMatch }) {
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [prompt, setPrompt] = useState(false);
  useEffect(() => {
    let live = true;
    const look = () =>
      api("/api/update", { timeout: 15000 })
        .then((d) => live && setInfo(d))
        .catch(() => {});
    look();
    const id = setInterval(look, 10 * 60_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);
  const apply = useCallback(async () => {
    if (!info?.canApply) {
      setNote("Download the new exe from the GitHub release.");
      return;
    }
    setBusy(true);
    setPrompt(false);
    const res = await api("/api/update", {
      method: "POST",
      timeout: 180000,
    }).catch(() => null);
    if (!res?.ok) {
      setBusy(false);
      setNote(res?.emptyReason || "The update did not install.");
    }
  }, [info]);
  useEffect(() => {
    if (!info?.available || busy) return;
    // Automatic updates wait until you are not in a live match.
    if (autoUpdate && info.canApply && !inMatch) {
      apply();
      return;
    }
    if (!autoUpdate && !promptedThisRun) {
      promptedThisRun = true;
      setPrompt(true);
    }
  }, [info, autoUpdate, inMatch, busy, apply]);
  if (!info?.available) return null;
  return (
    <>
      <button
        className="btn accent"
        disabled={busy}
        title={note || `Version ${info.latest} is out`}
        onClick={apply}
      >
        {busy
          ? "Updating…"
          : autoUpdate && inMatch
            ? `Updates to ${info.latest} after this match`
            : `Update to ${info.latest}`}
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
                      .then(apply)
                      .catch(() => {})
                  }
                />
                <span>Always update automatically from now on</span>
              </label>
              <div className="modal-actions">
                <button className="btn ghost" onClick={() => setPrompt(false)}>
                  Later
                </button>
                <button className="btn accent" onClick={apply}>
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
function ScoutNames({ manual }) {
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
  if (manual) {
    return (
      <button
        className="btn ghost small-btn"
        disabled={busy}
        onClick={() => run("")}
      >
        Clear names
      </button>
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
      {note && <small className="loss">{note}</small>}
    </form>
  );
}

function DuoChip({ duo, onPlayer }) {
  if (!duo?.id) return null;
  const p = duo.profile;
  const live = Boolean(duo.live?.id);
  return (
    <button
      type="button"
      className="duo-chip"
      onClick={() => onPlayer({ id: duo.id, name: duo.name })}
      title="Your duo partner. Click for their profile."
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
      {duo.failed && <span className="muted">not loading</span>}
    </button>
  );
}

function TopBar({ state, tab, setTab, onPick, onLogout }) {
  const now = useNow(5000);
  const st = state.status || {};
  return (
    <header className="topbar">
      <div className="brand">
        <img src="./icon.png" alt="" />
        <span>
          SMITE 2 <b>TRACKER</b>
        </span>
        <small>{RELEASE}</small>
      </div>
      <nav className="tabs">
        <button
          className={tab === "lobby" ? "on" : ""}
          onClick={() => setTab("lobby")}
        >
          Lobby
        </button>
        <button
          className={tab === "matches" ? "on" : ""}
          onClick={() => setTab("matches")}
        >
          Matches
        </button>
      </nav>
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
        inMatch={state.lobby?.kind === "live"}
      />
      <MiniButton />
      <Search onPick={onPick} />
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

function Settings({ state, onLogout }) {
  const [open, setOpen] = useState(false);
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
            <div className="modal card settings-modal">
              <div className="settings-top">
                <h2>Settings</h2>
                <button className="btn ghost" onClick={() => setOpen(false)}>
                  Done
                </button>
              </div>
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
                  <h3>Scout columns</h3>
                  {COLUMN_CHOICES.map(([col, label]) => (
                    <label key={col} className="menu-row tight">
                      <input type="checkbox" checked={!hidden.includes(col)} onChange={(e) => toggleColumn(col, e.target.checked)} />
                      <span>{label}</span>
                    </label>
                  ))}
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
                      <small>Installs new versions by itself, never during a live match</small>
                    </span>
                  </label>
                  <label className="menu-row static">
                    <span>
                      Mini window hotkey
                      <small>Shows or hides the mini window without taking focus from the game</small>
                      <select value={st.hotkey ?? "Ctrl+Shift+M"} onChange={(e) => set({ hotkey: e.target.value })}>
                        {HOTKEY_CHOICES.map((k) => (
                          <option key={k || "off"} value={k}>
                            {k || "Off"}
                          </option>
                        ))}
                      </select>
                      {info && "hotkey" in info && st.hotkey && info.hotkey !== st.hotkey && (
                        <small className="loss">Another app is using that key. Pick a different one.</small>
                      )}
                    </span>
                  </label>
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
                    <button
                      className="menu-row"
                      onClick={async () => {
                        const res = await api("/api/window/shortcut", { method: "POST" }).catch(() => null);
                        setNote(res?.ok ? "Shortcut added to your desktop." : res?.reason || "The shortcut was not added.");
                      }}
                    >
                      <span>
                        Add desktop shortcut
                        <small>{note || "Puts a Smite 2 Tracker shortcut on your desktop"}</small>
                      </span>
                    </button>
                  )}
                  <DownloadStats />
                  <button className="menu-row" onClick={onLogout}>
                    <span>
                      Log out
                      <small>Pick a different profile</small>
                    </span>
                  </button>
                </section>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

function Header({ profile, matches: list, fallbackName, extra }) {
  const p = profile;
  const matches = list || [];
  const streak = streakOf(matches);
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
              <b className="win">{p.wins}W</b> ·{" "}
              <b className="loss">{p.losses}L</b> · {pct(p.winRate)}
            </span>
          )}
          {Number.isFinite(p.kda) && (
            <span>
              <b>{ratio(p.kda)}</b> KDA
            </span>
          )}
          {streak && streak.count > 1 && (
            <span
              className={streak.won ? "win" : "loss"}
            >{`${streak.won ? "W" : "L"}${streak.count} streak`}</span>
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
              <small>
                {g.games}g ·{" "}
                <i className={g.winRate >= 0.5 ? "win" : "loss"}>
                  {pct(g.winRate)}
                </i>
              </small>
            </span>
          </div>
        ))}
      </div>
      <div className="hero-rank">
        <Rank tier={p.tier} sr={p.sr} size={64} />
        <div>
          <div className="tier">{p.tier?.name || "Unranked"}</div>
          <div className="sr">{fmt(p.sr)} SR</div>
          {Number.isFinite(p.peakSr) && (
            <div className="muted small">Peak {fmt(p.peakSr)}</div>
          )}
        </div>
      </div>
    </section>
  );
}

/* ---------- lobby ---------- */

function Lobby({ state, view, setView, onPlayer, onSession, picking }) {
  const lobby = state.lobby;
  const now = useNow(1000);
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
                <ScoutNames manual />
              </>
            ) : (
              <>
                LAST MATCH
                <span className="muted">
                  ·{" "}
                  {lobby.match.start
                    ? `played ${ago(lobby.match.start, now)}`
                    : ""}{" "}
                  · stays here until your next match starts
                </span>
                {state.listings?.count > 0 && (
                  <span
                    className="muted"
                    title="Measured by this app on your recent live matches"
                  >
                    · Smitesource showed your last{" "}
                    {state.listings.count === 1
                      ? "live match"
                      : `${state.listings.count} live matches`}
                    {state.listings.medianAfterStart != null
                      ? ` about ${secs(state.listings.medianAfterStart)} after start`
                      : ""}
                    {` (${state.listings.duringPicks} during picks)`}
                  </span>
                )}
                <ScoutNames />
              </>
            )}
            <span className="grow" />
            {state.streak && !state.streak.won && Number(state.settings?.streakAlert) && state.streak.count >= Number(state.settings.streakAlert) ? (
              <span className="streak-chip" title="Losses in a row this session">
                {state.streak.count}L in a row · break?
              </span>
            ) : null}
            <GoalChip goal={state.goal} onClick={onSession} />
            <SessionChip session={state.session} onClick={onSession} />
            <DuoChip duo={state.duo} onPlayer={onPlayer} />
            {lobby.kind !== "manual" && (
              <div className="switch">
                <button
                  className={view === "scout" ? "on" : ""}
                  onClick={() => setView("scout")}
                  title="Everyone's rank, season stats and top gods on one screen"
                >
                  Scout
                </button>
                <button
                  className={`${view === "picks" ? "on" : ""} ${picking ? "hot" : ""}`}
                  onClick={() => setView("picks")}
                  title="Pick helper: what each enemy usually plays and your strongest open gods"
                >
                  Picks
                </button>
                <button
                  className={view === "board" ? "on" : ""}
                  onClick={() => setView("board")}
                  title="Full scoreboard for this match: damage, gold, items"
                >
                  Scoreboard
                </button>
              </div>
            )}
          </div>
        )}
        {lobby?.match ? (
          <FitScreen
            key={view}
            minWidth={view === "scout" ? 1480 : view === "picks" ? 1300 : 1360}
            contentKey={`${lobby.match.id}:${Object.keys(lobby.favorites || {}).length}`}
          >
            {view === "scout" ? (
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
                yourGods={state.profile?.topGods || []}
                vs={state.vsGods || []}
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

/* ---------- one-screen scout view ---------- */

function ScoutBoard({ match, youId, favorites, onPlayer }) {
  const now = useNow(1000);
  const elapsed =
    match.live && match.start
      ? Math.max(0, (now - Date.parse(match.start)) / 1000)
      : match.duration;
  const orderWon = match.winningTeam === 1;
  const chaosWon = match.winningTeam === 2;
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
          <small>{clock(elapsed)}</small>
          <Odds match={match} favorites={favorites} compact />
        </div>
        <ScoutTeamHead
          side="chaos"
          label="CHAOS"
          totals={match.totals.chaos}
          bans={match.bans.chaos}
          won={chaosWon}
          lost={orderWon}
          right
        />
      </div>
      <div className="scout-cols">
        <ScoutTeam
          side="order"
          players={match.order}
          favorites={favorites}
          youId={youId}
          live={match.live}
          onPlayer={onPlayer}
        />
        <ScoutTeam
          side="chaos"
          players={match.chaos}
          favorites={favorites}
          youId={youId}
          live={match.live}
          onPlayer={onPlayer}
        />
      </div>
    </div>
  );
}

function ScoutTeamHead({ side, label, totals, bans, won, lost, right }) {
  return (
    <div className={`scout-team-head ${side} ${right ? "right" : ""}`}>
      <b className={side}>{label}</b>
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

function ScoutTeam({ side, players, favorites, youId, live, onPlayer }) {
  return (
    <section className={`scout-team card ${side}`}>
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
        <span className="sp-roles" title="Roles they play most, with games played">Usual roles</span>
        <span className="sp-gods" title="Their 5 most played gods this season: games played and win rate">
          Top 5 gods · games · win%
        </span>
      </div>
      {players.map((p) => (
        <ScoutPlayer
          key={p.uuid || p.name}
          p={p}
          fav={favorites?.[p.profileId] || null}
          you={p.profileId && p.profileId === youId}
          live={live}
          onPlayer={onPlayer}
        />
      ))}
    </section>
  );
}

function ScoutPlayer({ p, fav: raw, you, live, onPlayer }) {
  const fav = raw?.failed ? null : raw;
  const sr = fav?.sr ?? p.sr;
  const tier = fav?.tier || p.tier || tierForSr(sr);
  const avg = fav?.avg;
  return (
    <div className={`scout-row scout-player ${you ? "you" : ""}`}>
      <div className="sp-id">
        <span className="portrait">
          <God icon={p.godIcon} name={p.god} size={56} />
          {p.role && (
            <span className="role-badge">
              <Role role={p.role} size={16} />
            </span>
          )}
        </span>
        <span className="sp-name">
          <span className="name-line">
            <PlayerLink p={p} onPlayer={onPlayer}>
              <b title={p.name}>{p.name}</b>
            </PlayerLink>
            <Party p={p} />
            <Tags id={p.profileId} />
          </span>
          <small className="muted">
            {p.god || "Picking…"}
            {p.role ? ` · ${p.role}` : ""}
            <span className="sp-now">
              {" · "}
              {live ? "now " : ""}
              {p.kills}/{p.deaths}/{p.assists}
              {!live && Number.isFinite(p.delta) && (
                <i className={p.delta >= 0 ? "win" : "loss"}>
                  {" "}
                  {signed(p.delta)}
                </i>
              )}
            </span>
          </small>
          <span className="sp-extra">
            <OnGod fav={fav} god={p.god} />
            <Met id={p.profileId} />
            {!you && <NoteButton p={p} />}
          </span>
        </span>
      </div>
      <div className="sp-rank">
        <Rank tier={tier} sr={sr} size={46} />
        <span>
          <b>{tier?.name || "Unranked"}</b>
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
              {Number.isFinite(fav.kda)
                ? `${ratio(fav.kda)} KDA · ${fav.games} games`
                : ""}
            </small>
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
  const rows = (matches || []).slice(0, 10).reverse();
  if (!rows.length) return null;
  const wins = rows.filter((r) => r.won).length;
  return (
    <section className="form card">
      <div className="card-head">
        <span>RECENT FORM</span>
        <span className="muted">
          {wins}W · {rows.length - wins}L last {rows.length} · oldest to newest
        </span>
      </div>
      <div className="form-row">
        {rows.map((r, i) => (
          <button
            key={r.id || i}
            className={`form-tile ${r.won ? "w" : "l"}`}
            onClick={() => onOpen(r.id, r)}
            title={`${r.god} · ${r.mode || ""} · ${when(r.start)}`}
          >
            <God icon={r.godIcon} name={r.god} size={44} />
            <span className="form-res">{r.won ? "W" : "L"}</span>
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

function Matches({ state, onOpen }) {
  const rows = state.matches || [];
  const now = useNow(30000);
  if (!rows.length) {
    return (
      <div className="empty card">
        {state.status?.checking
          ? "Loading match history…"
          : "No match history on the public profile yet."}
      </div>
    );
  }
  return (
    <section className="card table-card">
      <div className="card-head">
        <span>MATCH HISTORY</span>
        <span className="muted">
          Last {rows.length} games from the public profile · click a game for
          the full board
        </span>
      </div>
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
              className={r.won ? "w" : "l"}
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
                  </span>
                </div>
              </td>
              <td>
                <span className="role-cell">
                  <Role role={r.role} /> {r.role || "—"}
                </span>
              </td>
              <td>
                <span className={`pill ${r.won ? "win" : "loss"}`}>
                  {r.won ? "WIN" : "LOSS"}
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
    </section>
  );
}

function Opened({ opened, youId, onBack, onPlayer }) {
  return (
    <section className="opened">
      <button className="btn ghost back" onClick={onBack}>
        ← Back
      </button>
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
  const youUuid = useMemo(
    () =>
      [...match.order, ...match.chaos].find(
        (p) => p.profileId && p.profileId === youId,
      )?.uuid,
    [match, youId],
  );
  const now = useNow(1000);
  const orderWon = match.winningTeam === 1;
  const chaosWon = match.winningTeam === 2;
  const elapsed =
    match.live && match.start
      ? Math.max(0, (now - Date.parse(match.start)) / 1000)
      : match.duration;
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
            <small>{clock(elapsed)}</small>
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
        {totals.kills}/{totals.deaths}/{totals.assists} · {fmt(totals.gold)}g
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
            <span className="face-name">{p.name}</span>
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
}) {
  const showFav = Boolean(favorites);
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
          <i className="dmg">{short(totals.damage)} dmg</i> ·{" "}
          <i className="gold">{fmt(totals.gold)}g</i>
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
            <th>Dmg / Mit</th>
            <th>Gold / Wards</th>
            <th>Items</th>
            {showFav && <th>Usual gods</th>}
          </tr>
        </thead>
        <tbody>
          {players.map((p) => {
            const raw = favorites?.[p.profileId] || null;
            const fav = raw?.failed ? null : raw;
            const tier = p.tier || fav?.tier || tierForSr(fav?.sr);
            const sr = p.sr ?? fav?.sr;
            return (
              <tr
                key={p.uuid || p.name}
                className={p.uuid && p.uuid === youUuid ? "you" : ""}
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
                    </span>
                    <span>
                      <b>
                        <PlayerLink p={p} onPlayer={onPlayer}>
                          {p.name}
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
                    {Number.isFinite(p.damage) ? `${fmt(p.damage)} dmg` : "—"}
                  </div>
                  <div className="mit small">
                    {Number.isFinite(p.mitigated)
                      ? `${fmt(p.mitigated)} mit`
                      : ""}
                  </div>
                </td>
                <td>
                  <div className="gold">
                    {Number.isFinite(p.gold) ? `${fmt(p.gold)} gld` : "—"}
                  </div>
                  <div className="muted small">
                    {Number.isFinite(p.wards) ? `${p.wards} wrd` : ""}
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
      const image = await fileToDataUrl(file);
      setShot(
        await api("/api/ocr", {
          method: "POST",
          body: { image },
          timeout: 60000,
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

function Person({ who, onBack, onOpen }) {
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
  const p = read.profile;
  return (
    <section className="person">
      <button className="btn ghost back" onClick={onBack}>
        ← Back to the lobby
      </button>
      {read.loading ? (
        <div className="empty card">
          Opening {who.name || "this player"}'s public profile…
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
                        <Role role={r.role} size={16} /> {r.games}g ·{" "}
                        {pct(r.winRate)}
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
              </div>
            }
          />
          <section className="card notes-card">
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
          </section>
          <SessionChart
            session={sessionOf(read.matches)}
            title="THEIR LATEST SESSION"
          />
          <FormStrip matches={read.matches} onOpen={onOpen} />
          <Matches
            state={{ matches: read.matches, status: {} }}
            onOpen={onOpen}
          />
        </>
      )}
    </section>
  );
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
  const extras = { notes: state.notes || {}, met: lobby?.met || {} };
  const favorites = lobby?.favorites || {};
  const youId = state.profile?.id;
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
          {match.live ? <span className="dot" /> : null}
          <b>{match.live ? "LIVE" : "LAST MATCH"}</b>
          <span className="muted">
            {match.mode || ""} · {clock(elapsed)}
          </span>
          <span className="grow" />
          <b className="order">{match.score.order}</b>
          <span className="muted">:</span>
          <b className="chaos">{match.score.chaos}</b>
        </div>
        <Odds match={match} favorites={favorites} compact />
        {[
          ["ORDER", "order", match.order],
          ["CHAOS", "chaos", match.chaos],
        ].map(([label, side, players]) => (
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
                      <b title={p.name}>{p.name}</b>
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

function GodChip({ g, size = 40, showStatus = true, extra }) {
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
          {g.games}g ·{" "}
          <i className={g.winRate >= 0.5 ? "win" : "loss"}>{pct(g.winRate)}</i>
        </span>
        {extra}
      </small>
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
                p={{ profileId: e.profileId, name: e.name }}
                onPlayer={onPlayer}
              >
                <b>{e.name}</b>
              </PlayerLink>
              <Tags id={e.profileId} />
              <small className="muted">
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
                  e.tier?.name || null,
                  e.sr != null ? `${e.sr.toLocaleString()} SR` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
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

function Picks({ match, youId, favorites, yourGods, vs, onPlayer }) {
  const h = useMemo(
    () => pickHelper(match, youId, favorites, yourGods, vs),
    [match, youId, favorites, yourGods, vs],
  );
  if (!h) return null;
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
              Your season record, not banned or taken
            </span>
          </div>
          <div className="pick-list">
            {h.yourPicks.length ? (
              h.yourPicks.map((g) => <GodChip key={g.name} g={g} />)
            ) : (
              <small className="muted pad">
                No season games on open gods yet.
              </small>
            )}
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
                className={`share-game ${p.won ? "w" : "l"}`}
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
