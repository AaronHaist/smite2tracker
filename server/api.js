import { readBanScreen } from "./banocr.js";
import { readScoreboard } from "./ocr.js";
import { filterHistory, historyCsv } from "./stats.js";
import { applyUpdate, checkForUpdate, fetchDownloadStats, setBetaChannel } from "./update.js";

function jsonBody(raw) {
  const text = Buffer.isBuffer(raw) ? raw.toString("utf8") : String(raw || "");
  return JSON.parse(text || "{}");
}

/** Handles the window's /api calls in-process. Nothing here opens a port. */
export function createApi(scout, desktop = {}) {
  return async function dispatchApi(method, url, raw = Buffer.alloc(0)) {
    const parsed = new URL(url, "app://local");
    const route = parsed.pathname;
    try {
      if (method === "GET" && route === "/api/state") {
        // Windows poll every second or two: when nothing changed, skip building the whole state.
        const since = parsed.searchParams.get("since");
        if (since != null && Number(since) === scout.version) return ok({ version: scout.version, same: true });
        return ok(scout.snapshot());
      }
      if (method === "POST" && route === "/api/player") {
        const body = jsonBody(raw);
        return ok(scout.setPlayer(body.player || null));
      }
      if (method === "POST" && route === "/api/refresh") {
        scout.tryAgain();
        return ok(scout.snapshot());
      }
      if (method === "GET" && route === "/api/suggest") return ok(await scout.search(parsed.searchParams.get("q") || ""));
      if (method === "GET" && route === "/api/match") {
        const result = await scout.match(parsed.searchParams.get("id") || "", { fresh: parsed.searchParams.get("fresh") === "1" });
        return ok(result.ok ? { ...result, met: scout.metFor(result.match) } : result);
      }
      if (method === "GET" && route === "/api/profile") {
        // Opening a player's page needs no live state: skip the page's 8-second wait for it.
        const result = await scout.profile(parsed.searchParams.get("id") || "", 10 * 60_000, { live: false });
        return ok(result);
      }
      if (method === "POST" && route === "/api/matchnote") {
        const body = jsonBody(raw);
        return ok(scout.setMatchNote(body.id, body.note));
      }
      if (method === "GET" && route === "/api/friends") return ok({ ok: true, friends: scout.friendsPage() });
      if (method === "POST" && route === "/api/friends") {
        const body = jsonBody(raw);
        return ok(scout.setFriend(String(body.id || ""), { name: body.name, friend: body.friend !== false }));
      }
      if (method === "POST" && route === "/api/friends/mute") {
        const body = jsonBody(raw);
        return ok(scout.muteFriend(String(body.id || ""), Boolean(body.muted)));
      }
      if (method === "POST" && route === "/api/matchtags") {
        const body = jsonBody(raw);
        return ok(scout.setMatchTags(body.id, body.tags));
      }
      if (method === "GET" && route === "/api/history/search") return ok(scout.searchHistory(parsed.searchParams.get("q") || ""));
      if (method === "POST" && route === "/api/rate") {
        const body = jsonBody(raw);
        return ok(scout.rateTeammate(String(body.id || ""), { name: body.name, rating: body.rating === "up" || body.rating === "down" ? body.rating : null }));
      }
      if (method === "POST" && route === "/api/friends/check") return ok(await scout.checkAllFriends());
      if (method === "GET" && route === "/api/teammates") return ok({ ok: true, rows: scout.teammates(), olderLeft: scout.olderLeft() });
      if (method === "POST" && route === "/api/older") return ok(scout.loadOlder(jsonBody(raw).count));
      if (method === "GET" && route === "/api/compare") return ok(await scout.compare(parsed.searchParams.get("id") || ""));
      if (method === "POST" && route === "/api/settings") return ok(scout.setSettings(jsonBody(raw)));
      if (method === "POST" && route === "/api/manual") return ok(await scout.scoutNames(jsonBody(raw).names ?? ""));
      if (method === "POST" && route === "/api/duo") return ok(scout.setDuo(jsonBody(raw).duo || null));
      if (method === "POST" && route === "/api/note") {
        const body = jsonBody(raw);
        return ok(scout.setNote(String(body.id || ""), body));
      }
      if (method === "GET" && route === "/api/window") return ok(desktop.info?.() || { mini: false, canShortcut: false });
      if (method === "POST" && route === "/api/window/mini") {
        if (!desktop.toggleMini) return { status: 404, body: { ok: false, reason: "Only the desktop app has a mini window." } };
        return ok(await desktop.toggleMini(jsonBody(raw).open));
      }
      if (method === "POST" && route === "/api/window/shortcut") {
        if (!desktop.addShortcut) return { status: 404, body: { ok: false, reason: "Only the installed app can add a shortcut." } };
        return ok(await desktop.addShortcut());
      }
      if (method === "POST" && route === "/api/window/capture") {
        if (!desktop.capture) return { status: 404, body: { ok: false, reason: "Only the desktop app can copy the card." } };
        return ok(await desktop.capture(jsonBody(raw)));
      }
      if (method === "POST" && route === "/api/window/reveal") {
        if (!desktop.reveal) return { status: 404, body: { ok: false } };
        return ok(await desktop.reveal(jsonBody(raw).path));
      }
      if (method === "POST" && route === "/api/window/sound") {
        if (!desktop.pickSound) return { status: 404, body: { ok: false, reason: "Only the desktop app can pick a sound file." } };
        const picked = await desktop.pickSound();
        if (picked.ok) scout.setSettings({ sound: "custom", soundName: picked.name });
        return ok({ ...picked, state: scout.snapshot() });
      }
      if (method === "POST" && route === "/api/window/notify") {
        if (!desktop.notify) return { status: 404, body: { ok: false } };
        return ok(desktop.notify(jsonBody(raw)));
      }
      if (method === "GET" && route === "/api/history") return ok({ ok: true, rows: scout.history() });
      if (method === "POST" && route === "/api/timer") return ok(scout.timer(jsonBody(raw)));
      if (method === "POST" && route === "/api/export") {
        const body = jsonBody(raw);
        const rows = filterHistory(scout.history(), body.filters || {});
        if (!rows.length) return ok({ ok: false, reason: "No games match these filters." });
        if (!desktop.saveFile) return ok({ ok: true, csv: historyCsv(rows), count: rows.length });
        const saved = await desktop.saveFile({ name: String(body.name || "smite2-matches.csv"), data: historyCsv(rows) });
        return ok({ ...saved, count: rows.length });
      }
      if (method === "POST" && route === "/api/banocr") {
        const body = jsonBody(raw);
        const match = String(body.image || "").match(/^data:image\/png;base64,(.+)$/);
        if (!match) return { status: 400, body: { ok: false, reason: "Drop or paste a PNG or JPEG screenshot." } };
        const state = scout.state;
        const ownNames = [state.profile?.name, state.player?.name, state.settings?.duo?.name].filter(Boolean);
        return ok(await readBanScreen(Buffer.from(match[1], "base64"), { width: Number(body.width) || 0, ownNames }));
      }
      if (method === "POST" && route === "/api/window/screen") {
        if (!desktop.captureScreen) return { status: 404, body: { ok: false, reason: "Only the desktop app can capture the screen." } };
        return ok(await desktop.captureScreen());
      }
      if (method === "POST" && route === "/api/window/background") {
        if (!desktop.pickBackground) return { status: 404, body: { ok: false, reason: "Only the desktop app can pick a background." } };
        const picked = await desktop.pickBackground();
        if (picked.ok) scout.setSettings({ background: "custom", backgroundName: picked.name });
        return ok({ ...picked, state: scout.snapshot() });
      }
      if (method === "GET" && route === "/api/backup") {
        const data = scout.backup();
        const name = `smite2-tracker-backup-${data.at.slice(0, 10)}.json`;
        if (!desktop.saveFile) return ok({ ok: true, data });
        return ok(await desktop.saveFile({ name, data: JSON.stringify(data), kind: "backup" }));
      }
      if (method === "POST" && route === "/api/restore") {
        const body = jsonBody(raw);
        let data = body.data;
        if (!data && desktop.openBackup) {
          const picked = await desktop.openBackup();
          if (!picked.ok) return ok(picked);
          data = picked.data;
        }
        const result = scout.restore(data);
        return ok(result);
      }
      if (method === "POST" && route === "/api/cache/clear") return ok(scout.clearCache());
      if (method === "GET" && route === "/api/debug") return ok(scout.debugInfo(desktop.systemInfo?.() || {}));
      if (method === "POST" && route === "/api/datafolder") return ok(desktop.openDataFolder?.(jsonBody(raw).which) || { ok: false });
      if (method === "POST" && route === "/api/recent") {
        const body = jsonBody(raw);
        return ok(scout.addRecent({ id: String(body.id || ""), name: body.name }));
      }
      if (method === "GET" && route === "/api/update") {
        setBetaChannel(Boolean(scout.state.settings?.beta));
        return ok(await checkForUpdate({ fresh: parsed.searchParams.get("fresh") === "1" }));
      }
      if (method === "POST" && route === "/api/update") return ok(await applyUpdate());
      if (method === "GET" && route === "/api/downloads") return ok(await fetchDownloadStats({ maxAgeMs: parsed.searchParams.get("fresh") === "1" ? 60_000 : 10 * 60_000 }));
      if (method === "POST" && route === "/api/ocr") {
        const body = jsonBody(raw);
        const match = String(body.image || "").match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
        if (!match) return { status: 400, body: { ok: false, emptyReason: "Drop a PNG, JPEG, or WebP scoreboard." } };
        const result = await readScoreboard(Buffer.from(match[1], "base64"), { width: Number(body.width) || 0 });
        return { status: result.ok ? 200 : 400, body: result };
      }
      return { status: 404, body: { ok: false, reason: "Unknown call." } };
    } catch (e) {
      if (process.env.S2L_DEBUG) console.error(e);
      return { status: 500, body: { ok: false, reason: "The lookup failed." } };
    }
  };
}

function ok(body) {
  return { status: 200, body };
}
