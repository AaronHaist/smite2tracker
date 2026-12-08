import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RELEASE } from "../server/release.js";
import { cdnImage, rankArtUrl, roleIcon, streakOf, tierForSr } from "../server/model.js";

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

const fmt = (n) => (Number.isFinite(n) ? Math.round(n).toLocaleString("en-US") : "—");
const short = (n) => {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}K`;
  return String(Math.round(n));
};
const pct = (n) => (Number.isFinite(n) ? `${Math.round(n * 100)}%` : "—");
const ratio = (n) => (Number.isFinite(n) ? n.toFixed(2) : "—");
const signed = (n) => (Number.isFinite(n) ? `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n))}` : "");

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
  return new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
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
      <span className={`img-fallback ${round ? "round" : ""} ${className}`} style={style} title={alt}>
        {fallback ?? String(alt || "?").slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return <img className={`${round ? "round" : ""} ${className}`} style={style} src={src} alt={alt || ""} title={alt} loading="lazy" draggable="false" onError={() => setBroken(true)} />;
}

function God({ icon, name, size = 40, className = "" }) {
  return <Img src={cdnImage(icon, size * 2)} alt={name} size={size} className={`god ${className}`} />;
}

function Rank({ tier, sr, size = 28 }) {
  const t = tier || tierForSr(sr);
  if (!t) return <span className="rank-none" style={{ width: size, height: size }} />;
  return <Img src={rankArtUrl(t, size * 2)} alt={t.name} size={size} className="rank" fallback={t.base.slice(0, 1)} />;
}

function Role({ role, size = 18 }) {
  if (!role) return <span className="role-none" style={{ width: size, height: size }} />;
  return <Img src={roleIcon(role)} alt={role} size={size} className="role-icon" fallback={role.slice(0, 1)} />;
}

function Items({ items, size = 24 }) {
  const list = (items || []).slice(0, 8);
  return (
    <div className="items">
      {list.map((item, i) => (
        <Img key={`${item.icon}-${i}`} src={cdnImage(item.icon, size * 2)} alt={item.name || item.kind || "item"} size={size} className={`item ${item.kind === "Starter" || item.kind === "Relic" ? "special" : ""}`} fallback="" />
      ))}
    </div>
  );
}

/* ---------- app ---------- */

export default function App() {
  const [state, setState] = useState(null);
  const [tab, setTab] = useState("lobby");
  const [opened, setOpened] = useState(null); // { id, listed, match, loading, reason }
  const [views, setViews] = useState({}); // match id -> "scout" | "board"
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
    const id = setInterval(pull, 1500);
    const focus = () => api("/api/refresh", { method: "POST" }).then(pull).catch(() => {});
    window.addEventListener("focus", focus);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", focus);
    };
  }, [pull]);

  useEffect(() => {
    const name = state?.profile?.name || state?.player?.name;
    document.title = name ? `${name} · Smite 2 Lobby` : "Smite 2 Lobby";
  }, [state?.profile?.name, state?.player?.name]);

  async function choose(player) {
    setOpened(null);
    setTab("lobby");
    const next = await api("/api/player", { method: "POST", body: { player } });
    versionRef.current = next.version;
    setState(next);
  }

  async function openMatch(id, listed) {
    if (!id) {
      setOpened({ id: null, listed, reason: "Smitesource did not list a match page for this game." });
      return;
    }
    setOpened({ id, listed, loading: true });
    try {
      const result = await api(`/api/match?id=${encodeURIComponent(id)}`);
      setOpened((cur) => (cur?.id === id ? { id, listed, match: result.match || null, reason: result.ok ? null : result.reason } : cur));
    } catch {
      setOpened((cur) => (cur?.id === id ? { id, listed, reason: "The match page did not load in time." } : cur));
    }
  }

  if (!state) return <div className="boot">Opening…</div>;
  if (!state.player) return <Gate onPick={choose} />;

  const lobby = state.lobby;
  const lobbyId = lobby?.match?.id || null;
  const view = (lobbyId && views[lobbyId]) || (lobby?.kind === "live" ? "scout" : "board");
  const setView = (next) => lobbyId && setViews((v) => ({ ...v, [lobbyId]: next }));
  const scoutScreen = tab === "lobby" && !opened && lobby?.match && view === "scout";

  return (
    <div className="shell">
      <TopBar state={state} tab={tab} setTab={(t) => { setTab(t); setOpened(null); }} onPick={choose} onLogout={() => choose(null)} />
      <main className={`page ${scoutScreen ? "wide" : ""}`}>
        {!scoutScreen && <Header state={state} />}
        {opened ? (
          <Opened opened={opened} youId={state.profile?.id} onBack={() => setOpened(null)} />
        ) : tab === "lobby" ? (
          <Lobby state={state} onOpen={openMatch} view={view} setView={setView} />
        ) : (
          <Matches state={state} onOpen={openMatch} />
        )}
        {!scoutScreen && <footer className="foot">
          Public Smitesource pages only. This app opens those pages itself, the same way your browser would. It never reads or touches Smite 2.
        </footer>}
      </main>
    </div>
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
        const res = await api(`/api/suggest?q=${encodeURIComponent(q)}`, { timeout: 15000 });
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
          if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, rows.length - 1));
          else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
          else if (e.key === "Enter" && rows[active]) pick(rows[active]);
          else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && value.trim().length >= 3 && (
        <div className="suggest">
          {rows.map((row, i) => (
            <button key={row.id} className={`suggest-row ${i === active ? "on" : ""}`} onMouseDown={() => pick(row)} onMouseEnter={() => setActive(i)}>
              <Rank sr={row.sr} tier={null} size={26} />
              <span className="suggest-name">
                <b>{row.name}</b>
                {row.also && <small>also {row.also}</small>}
              </span>
              <span className="suggest-meta">
                {row.rank || ""} {Number.isFinite(row.sr) ? `· ${fmt(row.sr)} SR` : ""}
                {row.platform && <small>{row.platform}</small>}
              </span>
            </button>
          ))}
          {!rows.length && <div className="suggest-empty">{busy ? "Searching…" : blocked ? "Cloudflare stopped the search. Try again in a moment." : "No public profile matched."}</div>}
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
        SMITE 2 <span>LOBBY</span>
      </h1>
      <p>Find your profile once. The app remembers it and keeps your lobby up to date.</p>
      <Search onPick={onPick} autoFocus big />
    </div>
  );
}

/* ---------- top bar & header ---------- */

function Updater() {
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    let live = true;
    const look = () => api("/api/update", { timeout: 15000 }).then((d) => live && setInfo(d)).catch(() => {});
    look();
    const id = setInterval(look, 10 * 60_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);
  if (!info?.available) return null;
  return (
    <button
      className="btn accent"
      disabled={busy}
      title={note || `Version ${info.latest} is out`}
      onClick={async () => {
        if (!info.canApply) {
          setNote("Download the new exe from the GitHub release.");
          return;
        }
        setBusy(true);
        const res = await api("/api/update", { method: "POST", timeout: 180000 }).catch(() => null);
        if (!res?.ok) {
          setBusy(false);
          setNote(res?.emptyReason || "The update did not install.");
        }
      }}
    >
      {busy ? "Updating…" : `Update to ${info.latest}`}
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
          SMITE 2 <b>LOBBY</b>
        </span>
        <small>{RELEASE}</small>
      </div>
      <nav className="tabs">
        <button className={tab === "lobby" ? "on" : ""} onClick={() => setTab("lobby")}>
          Lobby
        </button>
        <button className={tab === "matches" ? "on" : ""} onClick={() => setTab("matches")}>
          Matches
        </button>
      </nav>
      <div className="grow" />
      <span className={`pulse ${st.checking ? "busy" : st.error ? "warn" : "ok"}`} title={st.error || ""}>
        {st.checking ? "Checking…" : st.error ? st.error : st.checkedAt ? `Updated ${ago(st.checkedAt, now)}` : "Waiting"}
      </span>
      <Updater />
      <Search onPick={onPick} />
      <button className="btn ghost" onClick={onLogout}>
        Log out
      </button>
    </header>
  );
}

function Header({ state }) {
  const p = state.profile;
  const matches = state.matches || [];
  const streak = streakOf(matches);
  if (!p) {
    return (
      <section className="hero card">
        <div className="hero-id">
          <h1>{state.player.name || "Loading profile…"}</h1>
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
              <b className="win">{p.wins}W</b> · <b className="loss">{p.losses}L</b> · {pct(p.winRate)}
            </span>
          )}
          {Number.isFinite(p.kda) && (
            <span>
              <b>{ratio(p.kda)}</b> KDA
            </span>
          )}
          {streak && streak.count > 1 && <span className={streak.won ? "win" : "loss"}>{`${streak.won ? "W" : "L"}${streak.count} streak`}</span>}
          {p.split && <span className="muted">{p.split}</span>}
        </div>
      </div>
      <div className="hero-gods">
        <span className="hero-label">
          TOP GODS
          <small>games · win rate this season</small>
        </span>
        {p.topGods.slice(0, 4).map((g) => (
          <div className="fav" key={g.name} title={`${g.name}: ${g.games} games, ${pct(g.winRate)} win rate`}>
            <God icon={g.icon} name={g.name} size={40} />
            <span>
              <b>{g.name}</b>
              <small>
                {g.games}g · <i className={g.winRate >= 0.5 ? "win" : "loss"}>{pct(g.winRate)}</i>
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
          {Number.isFinite(p.peakSr) && <div className="muted small">Peak {fmt(p.peakSr)}</div>}
        </div>
      </div>
    </section>
  );
}

/* ---------- lobby ---------- */

function Lobby({ state, onOpen, view, setView }) {
  const lobby = state.lobby;
  const now = useNow(1000);
  const youId = state.profile?.id;
  const scout = view === "scout" && lobby?.match;
  return (
    <>
      {!scout && <FormStrip matches={state.matches} onOpen={onOpen} />}
      <section className="lobby">
        {lobby?.match && (
          <div className={`lobby-head ${lobby.kind === "live" ? "live" : ""}`}>
            {lobby.kind === "live" ? (
              <>
                <span className="dot" /> LIVE MATCH
                {lobby.match.start && <span className="muted">· started {ago(lobby.match.start, now)}</span>}
              </>
            ) : (
              <>
                LAST MATCH
                <span className="muted">· {lobby.match.start ? `played ${ago(lobby.match.start, now)}` : ""} · stays here until your next match starts</span>
              </>
            )}
            <span className="grow" />
            <div className="switch">
              <button className={view === "scout" ? "on" : ""} onClick={() => setView("scout")} title="Everyone's rank, season stats and top gods on one screen">
                Scout
              </button>
              <button className={view === "board" ? "on" : ""} onClick={() => setView("board")} title="Full scoreboard for this match">
                Scoreboard
              </button>
            </div>
          </div>
        )}
        {lobby?.match ? (
          scout ? (
            <ScoutBoard match={lobby.match} youId={youId} favorites={lobby.favorites || {}} />
          ) : (
            <Board match={lobby.match} youId={youId} favorites={lobby.favorites || null} />
          )
        ) : lobby?.kind === "live" ? (
          <div className="empty card">
            Your profile shows a live match{lobby.pending?.god ? ` on ${lobby.pending.god}` : ""}. {lobby.reason || "Waiting for the match page to list the roster…"}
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
      {!scout && <Screenshot />}
    </>
  );
}

/* ---------- one-screen scout view ---------- */

function ScoutBoard({ match, youId, favorites }) {
  const now = useNow(1000);
  const elapsed = match.live && match.start ? Math.max(0, (now - Date.parse(match.start)) / 1000) : match.duration;
  const orderWon = match.winningTeam === 1;
  const chaosWon = match.winningTeam === 2;
  return (
    <div className="scout">
      <div className="scout-top card">
        <ScoutTeamHead side="order" label="ORDER" totals={match.totals.order} bans={match.bans.order} won={orderWon} lost={chaosWon} />
        <div className="scout-mid">
          <small>
            {match.mode || "Match"} · {match.live ? "LIVE" : "FINAL"}
          </small>
          <div className="score small-score">
            <span className={orderWon ? "win" : ""}>{match.score.order}</span>
            <i>:</i>
            <span className={chaosWon ? "loss-c" : ""}>{match.score.chaos}</span>
          </div>
          <small>{clock(elapsed)}</small>
        </div>
        <ScoutTeamHead side="chaos" label="CHAOS" totals={match.totals.chaos} bans={match.bans.chaos} won={chaosWon} lost={orderWon} right />
      </div>
      <div className="scout-cols">
        <ScoutTeam side="order" players={match.order} favorites={favorites} youId={youId} live={match.live} />
        <ScoutTeam side="chaos" players={match.chaos} favorites={favorites} youId={youId} live={match.live} />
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
          <Rank sr={totals.avgSr} size={22} /> {fmt(totals.avgSr)} <small>AVG SR</small>
        </span>
      )}
      {bans?.length > 0 && (
        <span className="bans" title="Bans">
          <small>BANS</small>
          {bans.map((b, i) => (
            <God key={`${b.name}-${i}`} icon={b.icon} name={b.name} size={22} className="banned" />
          ))}
        </span>
      )}
    </div>
  );
}

function ScoutTeam({ side, players, favorites, youId, live }) {
  return (
    <section className={`scout-team card ${side}`}>
      <div className="scout-row scout-labels">
        <span>Player · god this match</span>
        <span title="Current rank and SR from their public profile">Rank · SR</span>
        <span title="This season in this mode: wins-losses, win rate, average kills/deaths/assists per game">Season</span>
        <span title="Roles they play most, with games played">Usual roles</span>
        <span title="Their 5 most played gods this season: games played and win rate">Top 5 gods · games · win%</span>
      </div>
      {players.map((p) => (
        <ScoutPlayer key={p.uuid || p.name} p={p} fav={favorites?.[p.profileId] || null} you={p.profileId && p.profileId === youId} live={live} />
      ))}
    </section>
  );
}

function ScoutPlayer({ p, fav, you, live }) {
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
          <b title={p.name}>{p.name}</b>
          <small className="muted">
            {p.god || "Picking…"}
            {p.role ? ` · ${p.role}` : ""}
          </small>
          <small className="sp-now">
            {live ? "now " : ""}
            {p.kills}/{p.deaths}/{p.assists}
            {!live && Number.isFinite(p.delta) && <i className={p.delta >= 0 ? "win" : "loss"}> {signed(p.delta)}</i>}
          </small>
        </span>
      </div>
      <div className="sp-rank">
        <Rank tier={tier} sr={sr} size={46} />
        <span>
          <b>{tier?.name || "Unranked"}</b>
          <small>{Number.isFinite(sr) ? `${fmt(sr)} SR` : "—"}</small>
          {Number.isFinite(fav?.peakSr) && <small className="muted">peak {fmt(fav.peakSr)}</small>}
        </span>
      </div>
      <div className="sp-season">
        {fav ? (
          <>
            <b>
              <i className="win">{fav.wins ?? "—"}W</i> <i className="loss">{fav.losses ?? "—"}L</i> <span className="muted">{pct(fav.winRate)}</span>
            </b>
            <small>{avg ? `${avg.kills.toFixed(1)} / ${avg.deaths.toFixed(1)} / ${avg.assists.toFixed(1)}` : "—"}</small>
            <small className="muted">{Number.isFinite(fav.kda) ? `${ratio(fav.kda)} KDA · ${fav.games} games` : ""}</small>
          </>
        ) : (
          <small className="muted">{p.profileId ? "loading…" : "profile hidden"}</small>
        )}
      </div>
      <div className="sp-roles">
        {fav?.roles?.length
          ? fav.roles.map((r) => (
              <span key={r.role} title={`${r.role}: ${r.games} games, ${pct(r.winRate)} win rate`}>
                <Role role={r.role} size={16} />
                <small>{r.games}</small>
              </span>
            ))
          : <small className="muted">—</small>}
        {fav?.preferredRole && <small className="muted pref" title="First pick in role queue">1st pick {fav.preferredRole}</small>}
      </div>
      <div className="sp-gods">
        {fav?.gods?.length
          ? fav.gods.map((g) => (
              <span key={g.name} className={g.name === p.god ? "on-pick" : ""} title={`${g.name}: ${g.games} games, ${pct(g.winRate)} win rate${Number.isFinite(g.kda) ? `, ${ratio(g.kda)} KDA` : ""}`}>
                <God icon={g.icon} name={g.name} size={42} />
                <small>
                  {g.games} · <i className={g.winRate >= 0.5 ? "win" : "loss"}>{pct(g.winRate)}</i>
                </small>
              </span>
            ))
          : <small className="muted">{fav ? "no games this season" : ""}</small>}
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
          <button key={r.id || i} className={`form-tile ${r.won ? "w" : "l"}`} onClick={() => onOpen(r.id, r)} title={`${r.god} · ${r.mode || ""} · ${when(r.start)}`}>
            <God icon={r.godIcon} name={r.god} size={44} />
            <span className="form-res">{r.won ? "W" : "L"}</span>
            <span className="form-kda">
              {r.kills}/{r.deaths}/{r.assists}
            </span>
            {Number.isFinite(r.delta) && <span className={`form-sr ${r.delta >= 0 ? "win" : "loss"}`}>{signed(r.delta)}</span>}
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
    return <div className="empty card">{state.status?.checking ? "Loading match history…" : "No match history on the public profile yet."}</div>;
  }
  return (
    <section className="card table-card">
      <div className="card-head">
        <span>MATCH HISTORY</span>
        <span className="muted">Last {rows.length} games from the public profile · click a game for the full board</span>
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
            <tr key={r.id || i} className={r.won ? "w" : "l"} onClick={() => onOpen(r.id, r)}>
              <td>
                <div className="strong">{ago(r.start, now)}</div>
                <div className="muted small">
                  {r.mode || ""} {r.duration ? `· ${Math.round(r.duration / 60)}m` : ""}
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
                <span className={`pill ${r.won ? "win" : "loss"}`}>{r.won ? "WIN" : "LOSS"}</span>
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
                <div className={`strong ${r.delta >= 0 ? "win" : "loss"}`}>{Number.isFinite(r.delta) ? `${signed(r.delta)} SR` : "—"}</div>
                <div className="muted small">{Number.isFinite(r.srEnd) ? `${fmt(r.srEnd)} SR` : ""}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Opened({ opened, youId, onBack }) {
  return (
    <section className="opened">
      <button className="btn ghost back" onClick={onBack}>
        ← Back
      </button>
      {opened.loading ? (
        <div className="empty card">Opening the match page…</div>
      ) : opened.match ? (
        <Board match={opened.match} youId={youId} />
      ) : (
        <div className="empty card">{opened.reason || "The match page did not list a roster."}</div>
      )}
    </section>
  );
}

/* ---------- the board ---------- */

function Board({ match, youId, favorites }) {
  const youUuid = useMemo(() => [...match.order, ...match.chaos].find((p) => p.profileId && p.profileId === youId)?.uuid, [match, youId]);
  const now = useNow(1000);
  const orderWon = match.winningTeam === 1;
  const chaosWon = match.winningTeam === 2;
  const elapsed = match.live && match.start ? Math.max(0, (now - Date.parse(match.start)) / 1000) : match.duration;
  const t = match.totals;
  return (
    <div className="board">
      <div className="board-top card">
        <div className="board-title">
          <span className="bar" />
          <h2>{match.mode || "Match"}</h2>
          <span className={`tag ${match.live ? "live" : ""}`}>{match.live ? "LIVE" : "FINAL"}</span>
          <span className="muted small">
            {match.patch ? `${match.patch} · ` : ""}
            {when(match.start)}
          </span>
        </div>
        <div className="board-score">
          <TeamCard side="order" label="ORDER" won={orderWon} lost={chaosWon} totals={t.order} bans={match.bans.order} players={match.order} live={match.live} />
          <div className="score-mid">
            <small>{match.live ? "IN PROGRESS" : "FINAL"}</small>
            <div className="score">
              <span className={orderWon ? "win" : ""}>{match.score.order}</span>
              <i>:</i>
              <span className={chaosWon ? "loss-c" : ""}>{match.score.chaos}</span>
            </div>
            <small>{clock(elapsed)}</small>
            {match.winningTeam && <div className={`verdict ${orderWon ? "order" : "chaos"}`}>{orderWon ? "ORDER VICTORY" : "CHAOS VICTORY"}</div>}
            {Number.isFinite(match.avgLobbySr) && (
              <div className="muted small">
                <Rank sr={match.avgLobbySr} size={18} /> {fmt(match.avgLobbySr)} lobby SR
              </div>
            )}
          </div>
          <TeamCard side="chaos" label="CHAOS" won={chaosWon} lost={orderWon} totals={t.chaos} bans={match.bans.chaos} players={match.chaos} live={match.live} />
        </div>
        <div className="objectives">
          <Obj label="KILLS" a={t.order.kills} b={t.chaos.kills} />
          <Obj label="GOLD" a={t.order.gold} b={t.chaos.gold} fmt={short} />
          <Obj label="DAMAGE" a={t.order.damage} b={t.chaos.damage} fmt={short} />
          <Obj label="MITIGATED" a={t.order.mitigated} b={t.chaos.mitigated} fmt={short} />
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
      <TeamTable label="ORDER" side="order" players={match.order} won={orderWon} lost={chaosWon} totals={t.order} youUuid={youUuid} favorites={favorites} live={match.live} />
      <TeamTable label="CHAOS" side="chaos" players={match.chaos} won={chaosWon} lost={orderWon} totals={t.chaos} youUuid={youUuid} favorites={favorites} live={match.live} />
      {match.rosterUnresolved && <p className="muted small">Some names are not on the match page yet. They fill in as Smitesource resolves them.</p>}
    </div>
  );
}

function TeamCard({ side, label, won, lost, totals, bans, players }) {
  return (
    <div className={`team-card ${side} ${won ? "won" : ""}`}>
      <div className="team-card-head">
        <b className={side}>{label}</b>
        {won && <span className="pill win">VICTORY</span>}
        {lost && <span className="pill loss">DEFEAT</span>}
        <span className="grow" />
        {Number.isFinite(totals.avgSr) && (
          <span className="avg">
            <Rank sr={totals.avgSr} size={20} /> {fmt(totals.avgSr)} <small>AVG SR</small>
          </span>
        )}
      </div>
      <div className="muted small">
        {totals.kills}/{totals.deaths}/{totals.assists} · {fmt(totals.gold)}g
      </div>
      <div className="team-faces">
        {players.map((p) => (
          <div key={p.uuid || p.name} className="face" title={`${p.name} · ${p.god || ""}`}>
            <God icon={p.godIcon} name={p.god} size={44} />
            {p.award && <span className={`award-badge ${p.award.toLowerCase()}`}>{p.award}</span>}
            <span className="face-name">{p.name}</span>
            <small>
              {p.kills}/{p.deaths}/{p.assists}
            </small>
          </div>
        ))}
      </div>
      {bans?.length > 0 && (
        <div className="bans">
          <small>BANS</small>
          {bans.map((b, i) => (
            <God key={`${b.name}-${i}`} icon={b.icon} name={b.name} size={24} className="banned" />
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
          {p.kills}/{p.deaths}/{p.assists} · {ratio(p.kda)} KDA {Number.isFinite(p.delta) && <i className={p.delta >= 0 ? "win" : "loss"}>{signed(p.delta)}</i>}
        </small>
      </div>
    </div>
  );
}

function TeamTable({ label, side, players, won, lost, totals, youUuid, favorites, live }) {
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
          {totals.kills}/{totals.deaths}/{totals.assists} · <i className="dmg">{short(totals.damage)} dmg</i> · <i className="gold">{fmt(totals.gold)}g</i>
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
            const fav = favorites?.[p.profileId] || null;
            const tier = p.tier || fav?.tier || tierForSr(fav?.sr);
            const sr = p.sr ?? fav?.sr;
            return (
              <tr key={p.uuid || p.name} className={p.uuid && p.uuid === youUuid ? "you" : ""}>
                <td>
                  <Role role={p.role} size={22} />
                </td>
                <td>
                  <div className="god-cell">
                    <span className="portrait">
                      <God icon={p.godIcon} name={p.god} size={40} />
                      {Number.isFinite(p.level) && <i className="lvl">{p.level}</i>}
                    </span>
                    <span>
                      <b>
                        {p.name}
                        {p.award && <em className={`award-tag ${p.award.toLowerCase()}`}>{p.award}</em>}
                      </b>
                      <small className="muted">
                        {p.god || "Picking…"}
                        {p.aspect ? ` · ${p.aspect}` : ""}
                      </small>
                    </span>
                  </div>
                </td>
                <td>
                  <div className="rank-cell">
                    {p.tierStart && p.tier && p.tierStart.name !== p.tier.name && (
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
                  {Number.isFinite(p.delta) && <div className={`small ${p.delta >= 0 ? "win" : "loss"}`}>{signed(p.delta)}</div>}
                  {!Number.isFinite(p.delta) && Number.isFinite(fav?.peakSr) && <div className="muted small">peak {fmt(fav.peakSr)}</div>}
                </td>
                <td>
                  <div className="strong">
                    {p.kills}/{p.deaths}/{p.assists}
                  </div>
                  <div className="muted small">{ratio(p.kda)} KDA</div>
                </td>
                <td>
                  <div className="dmg">{Number.isFinite(p.damage) ? `${fmt(p.damage)} dmg` : "—"}</div>
                  <div className="mit small">{Number.isFinite(p.mitigated) ? `${fmt(p.mitigated)} mit` : ""}</div>
                </td>
                <td>
                  <div className="gold">{Number.isFinite(p.gold) ? `${fmt(p.gold)} gld` : "—"}</div>
                  <div className="muted small">{Number.isFinite(p.wards) ? `${p.wards} wrd` : ""}</div>
                </td>
                <td>
                  <Items items={p.items} size={24} />
                </td>
                {showFav && (
                  <td>
                    {fav ? (
                      <div className="usual">
                        {fav.gods.slice(0, 3).map((g) => (
                          <span key={g.name} title={`${g.name}: ${g.games} games, ${pct(g.winRate)}`}>
                            <God icon={g.icon} name={g.name} size={26} />
                            <small>{g.games}</small>
                          </span>
                        ))}
                        <small className="muted">{Number.isFinite(fav.winRate) ? `${pct(fav.winRate)} WR` : ""}</small>
                      </div>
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
      setShot(await api("/api/ocr", { method: "POST", body: { image }, timeout: 60000 }));
    } catch {
      setShot({ ok: false, emptyReason: "The screenshot could not be read." });
    } finally {
      setReading(false);
    }
  }
  return (
    <section className="card shot">
      <button className="card-head as-button" onClick={() => setOpen((o) => !o)}>
        <span>SCOREBOARD BACKUP</span>
        <span className="muted">{open ? "Hide" : "For when the live panel has not updated yet"}</span>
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
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          {reading ? "Reading the name column…" : "Drop a scoreboard screenshot, or click to choose a file. Only the name column is read."}
          {shot && !shot.ok && <div className="loss small">{shot.emptyReason}</div>}
          {shot?.ok && shot.emptyReason && <div className="muted small">{shot.emptyReason}</div>}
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
