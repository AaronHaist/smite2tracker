import { useEffect, useRef, useState } from "react";
import { nextLobby } from "./lobby.js";
import { RELEASE } from "../server/release.js";
import { godArt, rankArt, rankShield } from "./art.js";

const STORAGE_KEY = "s2scout.name";
const LOBBY_KEY = "s2scout.lobby";

function readHeld(name) {
  try {
    const held = JSON.parse(sessionStorage.getItem(LOBBY_KEY) || "null");
    if (held?.query && name && held.query.toLowerCase() === name.toLowerCase()) return held;
  } catch {
    /* the saved lobby was unreadable */
  }
  return null;
}

function formatSr(value) {
  if (!Number.isFinite(value)) return "—";
  return Math.round(value).toLocaleString("en-US");
}

function ageLabel(ageMs, cached) {
  const seconds = Math.max(0, Math.round((ageMs || 0) / 1000));
  const clock = seconds < 5 ? "just now" : seconds < 60 ? `${seconds}s ago` : `${Math.round(seconds / 60)}m ago`;
  return cached ? `Cached · ${clock}` : `Looked up ${clock}`;
}

function diffLabel(diff) {
  if (!Number.isFinite(diff)) return "";
  if (diff === 0) return "0 SR";
  const sign = diff > 0 ? "+" : "−";
  return `${sign}${Math.abs(diff).toLocaleString("en-US")} SR`;
}

async function postJson(url, body, ms) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: ms ? AbortSignal.timeout(ms) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!data) throw new Error("The lookup failed. No roster is shown.");
  return data;
}

export default function App() {
  const [saved, setSaved] = useState(() => localStorage.getItem(STORAGE_KEY) || "");
  const [draft, setDraft] = useState(() => localStorage.getItem(STORAGE_KEY) || "");
  const [data, setData] = useState(null);
  const [held, setHeld] = useState(() => readHeld(localStorage.getItem(STORAGE_KEY) || ""));
  const [shot, setShot] = useState(null);
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState(null);
  const [openingGame, setOpeningGame] = useState(null);
  const [tab, setTab] = useState("lobby");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const lookupRef = useRef(null);
  const liveRef = useRef(false);
  const bootRef = useRef(false);
  const flight = useRef(0);

  useEffect(() => {
    document.title = saved ? `${saved} · Lobby` : "Lobby · Smite 2";
  }, [saved]);

  function logOut() {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(LOBBY_KEY);
    setSaved("");
    setDraft("");
    setData(null);
    setHeld(null);
    setDetail(null);
    setError("");
    setTab("lobby");
    liveRef.current = false;
  }

  async function lookup(name, { quiet, liveOnly, playerId } = {}) {
    const next = name.replace(/\s+/g, " ").trim();
    if (!next) return;
    const mine = ++flight.current;
    bootRef.current = true;
    localStorage.setItem(STORAGE_KEY, next);
    setSaved(next);
    setDraft(next);
    if (quiet) setChecking(true);
    else {
      setPending(true);
      setDetail(null);
      setSuggestionsOpen(false);
    }
    setError("");
    const wasLive = liveRef.current;
    try {
      const result = await postJson("/api/lookup", { name: next, liveOnly: Boolean(liveOnly), playerId: playerId || null }, 22000);
      if (flight.current !== mine) return;
      if (!result.ok && !quiet) {
        setError(result.emptyReason || "The lookup failed. No roster is shown.");
        setData(null);
      } else if (result.blocked && quiet) {
        setError(result.emptyReason || "Cloudflare stopped the check. The lobby stayed up.");
      } else if (result.ok) {
        setData((prev) => {
          if (liveOnly && !result.recent?.length && prev?.recent?.length) {
            return { ...result, recent: prev.recent, recentReason: prev.recentReason };
          }
          return result;
        });
        if (result.emptyReason && !result.profile) setError(result.emptyReason);
        liveRef.current = Boolean(result.live);
      }
      setHeld((current) => {
        const lobby = nextLobby(current, result);
        if (lobby) sessionStorage.setItem(LOBBY_KEY, JSON.stringify(lobby));
        else if (!result.blocked) sessionStorage.removeItem(LOBBY_KEY);
        return lobby;
      });
      if (quiet && liveOnly && wasLive && result.ok && !result.live) {
        queueMicrotask(() => lookup(next, { quiet: true, liveOnly: false, follow: true }));
      }
    } catch (err) {
      if (flight.current !== mine) return;
      const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
      if (!quiet) {
        setError(timedOut ? "The lookup did not finish. No roster is shown." : err.message || "The lookup failed. No roster is shown.");
        setData(null);
      } else {
        setError(timedOut ? "The check did not finish. The lobby stayed up." : "The check did not finish. The lobby stayed up.");
      }
    } finally {
      if (flight.current === mine) {
        setPending(false);
        setChecking(false);
      }
    }
  }
  lookupRef.current = lookup;

  useEffect(() => {
    if (!saved) return undefined;
    let last = Date.now();
    const run = () => {
      if (document.hidden || Date.now() - last < 9_000) return;
      last = Date.now();
      lookupRef.current?.(saved, { quiet: true, liveOnly: true });
    };
    const timer = setInterval(run, 10_000);
    const kick = setTimeout(() => {
      if (!bootRef.current) lookupRef.current?.(saved, { quiet: true, liveOnly: false });
    }, 600);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(timer);
      clearTimeout(kick);
      document.removeEventListener("visibilitychange", run);
    };
  }, [saved]);

  async function openGame(game) {
    if (openingGame != null) return;
    setOpeningGame(game.index);
    setError("");
    try {
      const result = await postJson("/api/game", {
        name: saved,
        index: game.index,
        god: game.god,
        kda: game.kda,
        ago: game.ago,
        matchId: game.matchId || null,
      }, 22000);
      if (!result.ok || !result.roster) {
        setError(result.emptyReason || "That match did not open. No roster is shown.");
        return;
      }
      setDetail({ index: game.index, game: result.game || game, roster: result.roster });
    } catch (err) {
      setError(err.message || "That match did not open.");
    } finally {
      setOpeningGame(null);
    }
  }

  async function onFile(file) {
    if (!file || reading) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setShot({ ok: false, emptyReason: "Drop a PNG, JPEG, or WebP scoreboard." });
      return;
    }
    setReading(true);
    try {
      const image = await fileToDataUrl(file);
      const result = await postJson("/api/ocr", { image });
      setShot(result);
    } catch (err) {
      setShot({ ok: false, emptyReason: err.message || "The image could not be read." });
    } finally {
      setReading(false);
    }
  }

  if (!saved) {
    return (
      <Gate
        draft={draft}
        setDraft={setDraft}
        suggestionsOpen={suggestionsOpen}
        setSuggestionsOpen={setSuggestionsOpen}
        onContinue={(item) => lookup(item?.name || draft, { playerId: item?.id })}
        pending={pending}
      />
    );
  }

  return (
    <main className="shell">
      <Updater />
      <header className="top">
        <div className="mark">
          Smite 2 <b>Lobby</b> <span className="ver">{RELEASE}</span>
        </div>
        <form
          className="search"
          onSubmit={(event) => {
            event.preventDefault();
            lookup(draft);
          }}
        >
          <label className="sr-only" htmlFor="name">
            In-game name
          </label>
          <NameField
            id="name"
            value={draft}
            open={suggestionsOpen && !pending}
            onChange={(value) => {
              setSuggestionsOpen(true);
              setDraft(value);
            }}
            onPick={(item) => {
              setSuggestionsOpen(false);
              setDraft(item.name);
              lookup(item.name, { playerId: item.id });
            }}
          />
          <button type="submit" disabled={pending || !draft.trim()}>
            {pending ? "Looking up" : "Look up"}
          </button>
          <button type="button" className="ghost" onClick={logOut}>
            Log out
          </button>
        </form>
      </header>

      <nav className="tabs">
        <button type="button" className={tab === "lobby" ? "tab on" : "tab"} onClick={() => setTab("lobby")}>
          Lobby
        </button>
        <button type="button" className={tab === "matches" ? "tab on" : "tab"} onClick={() => setTab("matches")}>
          Matches
        </button>
      </nav>

      <Identity data={data} saved={saved} pending={pending} />
      {tab === "lobby" ? (
        <>
          <Status data={data} held={held} pending={pending} checking={checking} error={error} />
          <Board data={data} held={held} pending={pending} />
          <FormStrip cards={formCards(data)} profile={data?.profile} games={listedGames(data)} onOpen={openGame} />
          <Opened detail={detail} error={error} opening={openingGame} youName={data?.profile?.name} />
          <Screenshot reading={reading} shot={shot} onFile={onFile} />
        </>
      ) : (
        <>
          <FormStrip cards={formCards(data)} profile={data?.profile} games={listedGames(data)} onOpen={openGame} />
          <Opened detail={detail} error={error} opening={openingGame} youName={data?.profile?.name} />
          <History data={data} openingGame={openingGame} onOpen={openGame} pending={pending} />
        </>
      )}
      <footer className="foot">
        Public Smitesource pages only. This window fetches those pages itself. It does not open a browser and it does not attach to Smite. It checks for a live match about every 10 seconds, and the lobby stays up until the next match replaces it.
      </footer>
    </main>
  );
}

function useSuggestions(value, open) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (!open) {
      setItems([]);
      return undefined;
    }
    const query = value.trim();
    if (query.length < 3) {
      setItems([]);
      return undefined;
    }
    let cancelled = false;
    const handle = setTimeout(() => {
      fetch(`/api/suggest?q=${encodeURIComponent(query)}`)
        .then((response) => response.json())
        .then((data) => {
          if (!cancelled) setItems(data.suggestions || []);
        })
        .catch(() => {
          if (!cancelled) setItems([]);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [value, open]);
  return open ? items : [];
}

function NameField({ id, value, onChange, onPick, open = true, autoFocus, placeholder, ariaLabel }) {
  const items = useSuggestions(value, open);
  return (
    <div className="name-field">
      <input
        id={id}
        autoFocus={autoFocus}
        value={value}
        maxLength={48}
        autoComplete="off"
        spellCheck="false"
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.value)}
      />
      {items.length ? (
        <ul className="suggest">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onMouseDown={(event) => {
                  event.preventDefault();
                  onPick(item);
                }}
              >
                <strong>{item.name}</strong>
                {item.also && item.also !== item.name ? <span> {item.also}</span> : null}
                <span className="sub">
                  {[item.rank, item.sr != null ? `${item.sr} SR` : null, item.platform].filter(Boolean).join(" · ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Updater() {
  const [info, setInfo] = useState(null);
  const [note, setNote] = useState("");
  const started = useRef(false);
  const looking = useRef(false);

  useEffect(() => {
    let stopped = false;
    async function look() {
      if (looking.current || started.current) return;
      looking.current = true;
      try {
        const data = await fetch("/api/update").then((response) => response.json());
        if (stopped || !data?.available || !data.canApply) return;
        started.current = true;
        setInfo(data);
        setNote(`Installing ${data.latest}. This window will close and reopen.`);
        const result = await postJson("/api/update", {});
        if (!result.ok) {
          started.current = false;
          setNote(result.emptyReason || "The update did not install.");
        }
      } catch {
        /* try again on the next check */
      } finally {
        looking.current = false;
      }
    }
    look();
    const timer = setInterval(look, 120_000);
    window.addEventListener("focus", look);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("focus", look);
    };
  }, []);

  if (!info && !note) return null;
  return (
    <p className="status update-banner">
      <b>Update</b>
      <span>{note || `Version ${info?.latest} is ready.`}</span>
    </p>
  );
}

function Gate({ draft, setDraft, onContinue, pending, suggestionsOpen, setSuggestionsOpen }) {
  return (
    <main className="gate">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onContinue();
        }}
      >
        <p className="mark">
          Smite 2 <b>Lobby</b> <span className="ver">{RELEASE}</span>
        </p>
        <Updater />
        <h1>Your in-game name</h1>
        <p className="lede">
          Saved in this browser. One lookup opens the public profile when you continue.
        </p>
        <NameField
          autoFocus
          open={suggestionsOpen && !pending}
          value={draft}
          placeholder="Name"
          ariaLabel="In-game name"
          onChange={(value) => {
            setSuggestionsOpen(true);
            setDraft(value);
          }}
          onPick={(item) => {
            setSuggestionsOpen(false);
            setDraft(item.name);
            onContinue(item);
          }}
        />
        <button type="submit" disabled={pending || !draft.trim()}>
          {pending ? "Looking up" : "Continue"}
        </button>
      </form>
    </main>
  );
}

function Identity({ data, saved, pending }) {
  const profile = data?.profile;
  if (!profile) {
    return (
      <p className="quiet">
        {pending ? "Opening the public tracker." : `${saved} is saved on this computer.`}
      </p>
    );
  }
  const badge = rankArt(profile.rank, profile.rankImage);
  return (
    <section className="identity">
      <div>
        <h1>{profile.name || saved}</h1>
        {profile.legacy ? <p className="legacy">Also {profile.legacy}</p> : null}
        {profile.approximate ? (
          <p className="legacy">Closest public profile for that spelling.</p>
        ) : null}
      </div>
      <div className="rank-card">
        {badge ? <img src={badge} alt="" /> : null}
        <div>
          <strong>{profile.rank || "Unranked"}</strong>
          <span>{profile.sr != null ? `${formatSr(profile.sr)} SR` : ""}</span>
          {profile.peakSr != null ? <em>Peak {formatSr(profile.peakSr)}</em> : null}
        </div>
      </div>
    </section>
  );
}

function Status({ data, held, pending, checking, error }) {
  if (pending && !data && !held) {
    return <p className="status">Opening the public player page. This stays empty until it loads.</p>;
  }
  const liveNow = Boolean(data?.live && data?.match);
  const note = checking ? "Checking" : data ? ageLabel(data.ageMs, data.cached) : null;
  let body = null;
  if (!data && !held) body = <span>Press Look up to open the public profile.</span>;
  else if (data?.blocked && !held) {
    body = <span>{data.emptyReason || "Cloudflare stopped this lookup. No roster is shown."}</span>;
  } else if (data?.emptyReason && !data.profile && !held) body = <span>{data.emptyReason}</span>;
  else if (liveNow) {
    const mode = data.match.mode || data.live.mode;
    const elapsed = data.match.elapsed || data.live.elapsed;
    body = (
      <>
        <b>{data.match.status || "Live"}</b>
        {mode ? <span>{mode}</span> : null}
        {elapsed ? <span>{elapsed}</span> : null}
        {data.live.god ? <span>{data.live.god}{data.live.role ? ` · ${data.live.role}` : ""}</span> : null}
        {data.live.matchUrl ? (
          <a href={data.live.matchUrl} target="_blank" rel="noreferrer">
            View match
          </a>
        ) : null}
      </>
    );
  } else if (held?.match) {
    const summary = held.summary || {};
    body = (
      <>
        <b>Last lobby</b>
        <span>Kept until the next match</span>
        {summary.god ? <span>{summary.god}{summary.role ? ` · ${summary.role}` : ""}</span> : null}
        {summary.mode ? <span>{summary.mode}</span> : null}
      </>
    );
  } else {
    body = <span>No live match on the public profile.</span>;
  }
  return (
    <>
      <p className={liveNow ? "status live-flag" : "status"}>{body}{note ? <span>{note}</span> : null}</p>
      {error ? <p className="status warn">{error}</p> : null}
    </>
  );
}

function Board({ data, held, pending }) {
  if (pending && !held) return null;
  const liveNow = Boolean(data?.live && data?.match);
  const match = liveNow ? data.match : held?.match;
  if (!match && data?.live) {
    return (
      <section className="panel empty-board">
        <p>{data.matchReason || "The match page did not list a roster."}</p>
        {data.live?.kda ? <p className="legacy">Your line on the profile: {data.live.kda}</p> : null}
      </section>
    );
  }
  if (!match) return null;
  return <Roster match={match} label={liveNow ? "Live roster" : "Last lobby"} youName={data?.profile?.name} />;
}

function withPlayedRole(match, game) {
  if (!match || !game) return match;
  const stamp = (players) =>
    players.map((player) =>
      player.god === game.god
        ? { ...player, role: player.role || game.role, portrait: player.portrait || game.portrait }
        : player,
    );
  return { ...match, you: stamp(match.you || []), them: stamp(match.them || []) };
}

function meanSr(players) {
  const values = (players || []).map((player) => player.sr).filter((sr) => Number.isFinite(sr));
  if (!values.length) return null;
  return Math.round(values.reduce((sum, sr) => sum + sr, 0) / values.length);
}

function Roster({ match, label, youName }) {
  const order = match.orderPlayers?.length
    ? match.orderPlayers
    : match.yourLabel === "Chaos"
      ? match.them
      : match.you;
  const chaos = match.chaosPlayers?.length
    ? match.chaosPlayers
    : match.yourLabel === "Chaos"
      ? match.you
      : match.them;
  const finished = match.status === "Final";
  return (
    <section className="board" aria-label={label}>
      <header className="scoreline">
        <TeamHead name="Order" score={match.orderKills || match.orderScore || match.yourScore} sr={meanSr(order)} result={finished ? match.orderResult : null} />
        <TeamHead name="Chaos" score={match.chaosKills || match.chaosScore || match.theirScore} sr={meanSr(chaos)} result={finished ? match.chaosResult : match.status} />
      </header>
      <Side name="Order" players={order || []} youName={youName} />
      <Side name="Chaos" players={chaos || []} youName={youName} />
    </section>
  );
}

function TeamHead({ name, score, sr, result }) {
  return (
    <div className="team-head">
      <span>{name}</span>
      <strong>{score || "—"}</strong>
      <em>{sr != null ? `${formatSr(sr)} SR` : ""}</em>
      {result ? <b className={result === "Win" ? "win" : result === "Loss" ? "loss" : ""}>{result}</b> : null}
    </div>
  );
}

function listedGames(data) {
  if (data?.recent?.length) return data.recent;
  return (data?.profile?.form || []).map((game, index) => ({
    index,
    god: game.god,
    kda: game.kda,
    ratio: game.ratio || null,
    result: game.result === "W" || game.result === "WIN" ? "WIN" : "LOSS",
    role: game.role || null,
    delta: game.delta || null,
    date: game.date || null,
    ago: game.ago || null,
    matchId: game.matchId || null,
  }));
}

function formCards(data) {
  if (data?.profile?.form?.length) return data.profile.form;
  return (data?.recent || [])
    .slice(0, 10)
    .map((game) => ({
      result: game.result === "WIN" ? "W" : "L",
      god: game.god,
      kda: game.kda,
    }))
    .filter((game) => game.god);
}

function History({ data, openingGame, onOpen, pending }) {
  const recent = listedGames(data);
  if (!recent.length) {
    return (
      <p className="quiet">
        {pending ? "Loading the last 10 games." : "No matches yet. Look up a player to load them."}
      </p>
    );
  }
  const record = [data.profile?.record && `${data.profile.record} last 25`, data.profile?.streak && `streak ${data.profile.streak}`]
    .filter(Boolean)
    .join(" · ");
  return (
    <section className="history">
      <header>
        <span>Last 10 games</span>
        <span className="side-meta">{record || "Click a game for both teams"}</span>
      </header>
      <ol>
        {recent.map((game) => {
          const art = godArt(game.god, game.portrait);
          const shield = rankShield(data.profile?.rank);
          const head = [game.mit && `${game.mit} MIT`, game.structure && `${game.structure} STRUCT`, game.wards && `${game.wards} WRD`, game.duo ? "DUO" : null]
            .filter(Boolean)
            .join("  ");
          return (
            <li key={`${game.god}-${game.kda}-${game.ago}-${game.index}`}>
              <button
                type="button"
                className="row"
                onClick={() => onOpen(game)}
                disabled={openingGame === game.index}
              >
                <span className="portrait-wrap">
                  {game.level ? <i className="lvl">{game.level}</i> : null}
                  {art ? <img src={art} alt="" /> : <span className="portrait-fallback">{(game.god || "?").slice(0, 1)}</span>}
                </span>
                <span className="match-main">
                  <span className="match-mode">{whenLabel(game) || [game.mode, game.duration].filter(Boolean).join("  ·  ")}</span>
                  <span className="godline">{game.god}</span>
                  <span className="match-role">{game.role || "Role"}</span>
                </span>
                <span className="match-line">
                  <b>{game.kda || "—"}</b>
                  <span>{game.ratio ? `${game.ratio} KDA` : "KDA"}</span>
                </span>
                <span className="match-line">
                  <span>{game.damage ? `${game.damage} DMG` : ""}</span>
                  <span>{game.gpm ? `${game.gpm} GPM` : ""}</span>
                  <span>{game.xpm ? `${game.xpm} XPM` : ""}</span>
                </span>
                <span className="match-end">
                  <span className="match-mode">{head}</span>
                  <span className={game.result === "WIN" ? "win result" : "loss result"}>
                    {game.score ? <b>{game.score}</b> : null}
                    {shield ? <img src={shield} alt="" /> : null}
                    {game.result === "WIN" ? "WIN" : "LOSS"}
                  </span>
                  <span className="sr-delta">
                    {game.sr ? <b>{formatSr(game.sr)}</b> : null}
                    <em className={String(game.delta || "").startsWith("+") ? "win" : "loss"}>{game.delta}</em>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {openingGame != null ? <p className="status">Opening that public match.</p> : null}
    </section>
  );
}

function Opened({ detail, error, opening, youName }) {
  if (opening != null) return <p className="status">Opening that match.</p>;
  if (detail?.roster) {
    return <Roster match={withPlayedRole(detail.roster, detail.game)} label="Match roster" youName={youName} />;
  }
  if (error) return <p className="status warn">{error}</p>;
  return null;
}

function whenLabel(game) {
  if (game?.date) {
    const parsed = new Date(game.date);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    }
    return game.date;
  }
  return game?.ago || "";
}

function Side({ name, players, youName }) {
  const slots = (players || []).slice(0, 5);
  return (
    <div className="side">
      <header>
        <span>{name}</span>
      </header>
      <ol>
        {slots.map((player) => {
          const art = godArt(player.god, player.portrait);
          const shield = rankArt(player.rank, player.rankImage);
          const yours = youName && String(player.name || "").toLowerCase() === String(youName).toLowerCase();
          return (
            <li key={player.id || player.name} className={yours ? "you" : ""}>
              <span className="portrait-wrap">
                {art ? <img src={art} alt="" /> : <span className="portrait-fallback">{(player.god || "?").slice(0, 1)}</span>}
              </span>
              <div className="identity-cell">
                <div className="who">{player.name}</div>
                <div className="role">{player.role || "—"}</div>
                <div className="rank-line">
                  {shield ? <img className="mini-shield" src={shield} alt="" /> : null}
                  <span>{[player.rank, player.sr != null ? `${formatSr(player.sr)} SR` : null, player.kda].filter(Boolean).join(" · ")}</span>
                </div>
                <div className="sub">{[player.damage && `${player.damage} dmg`, player.gold && `${player.gold} gold`].filter(Boolean).join(" · ")}</div>
                {player.items?.length ? (
                  <div className="picks">
                    {player.items.map((item) => (
                      item.portrait ? <img key={item.portrait} src={item.portrait} alt="" title={item.name} /> : <span key={item.name}>{item.name}</span>
                    ))}
                  </div>
                ) : null}
                {player.picks?.length ? (
                  <div className="picks">
                    {player.picks.map((pick) => {
                      const pickArt = godArt(pick.god, pick.portrait);
                      return pickArt ? <img key={pick.god} src={pickArt} alt="" title={pick.god} /> : <span key={pick.god}>{pick.god}</span>;
                    })}
                  </div>
                ) : null}
              </div>
              <div className="god">{player.god}</div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function FormStrip({ cards, profile, games, onOpen }) {
  const shown = cards || profile?.form || [];
  if (!shown.length) return null;
  return (
    <section className="form-strip">
      <header>
        <span>Recent form</span>
        <span className="side-meta">
          {[
            profile?.record && `${profile.record} last 25`,
            profile?.streak && `streak ${profile.streak}`,
            "Oldest to newest",
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </header>
      <ol>
        {shown.map((game, index) => {
          const art = godArt(game.god);
          const row = (games || []).find((item) => item.god === game.god && item.kda === game.kda) || {
            index,
            god: game.god,
            kda: game.kda,
            result: game.result === "W" ? "WIN" : "LOSS",
          };
          return (
            <li key={`${game.god}-${game.kda}-${index}`}>
              <button type="button" className="form-open" onClick={() => onOpen?.(row)}>
              <span className="portrait-wrap">
                {art ? <img src={art} alt="" /> : <span className="portrait-fallback">{(game.god || "?").slice(0, 1)}</span>}
              </span>
              <b className={game.result === "W" || game.result === "WIN" ? "win" : "loss"}>{game.result === "WIN" ? "W" : game.result}</b>
              <span>{game.god}</span>
              <span className="sub">{game.kda}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Screenshot({ reading, shot, onFile }) {
  return (
    <section className="shot">
      <header>
        <span>Scoreboard backup</span>
        <span className="side-meta">Name column only. God, then the player under it.</span>
      </header>
      <label
        className="drop"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          onFile(event.dataTransfer.files?.[0]);
        }}
      >
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            onFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        {reading ? "Reading the name column" : "Drop a scoreboard screenshot, or choose a file"}
      </label>
      {shot?.emptyReason ? <p className="status warn">{shot.emptyReason}</p> : null}
      {shot?.columns?.length ? <ShotBoard columns={shot.columns} /> : null}
    </section>
  );
}

function ShotBoard({ columns }) {
  const [left, right] = columns.length >= 2 ? [columns[0], columns[1]] : [columns[0], null];
  return (
    <div className="board shot-board">
      <ShotSide title={right ? "Left column" : "Name column"} pairs={left} />
      {right ? <div className="verdict"><p className="verdict-note">screenshot</p></div> : null}
      {right ? <ShotSide title="Right column" pairs={right} /> : null}
    </div>
  );
}

function ShotSide({ title, pairs }) {
  return (
    <div className="side">
      <header>
        <span>{title}</span>
        <span className="side-meta">{pairs.length} read</span>
      </header>
      <ol>
        {pairs.map((pair, index) => (
          <li key={`${pair.god}-${pair.name}-${index}`}>
            <div className="role">{String(index + 1).padStart(2, "0")}</div>
            <div className="identity-cell">
              <div className={pair.god === "unknown" ? "god unknown" : "god"}>{pair.god}</div>
              <div className={pair.name === "unknown" ? "who unknown" : "who"}>{pair.name}</div>
            </div>
            <div className="stats" />
          </li>
        ))}
      </ol>
    </div>
  );
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("The image could not be read."));
    reader.readAsDataURL(file);
  });
}
