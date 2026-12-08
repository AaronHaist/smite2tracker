import { readScoreboard } from "./ocr.js";
import { applyUpdate, checkForUpdate, fetchDownloadStats } from "./update.js";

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
      if (method === "GET" && route === "/api/state") return ok(scout.snapshot());
      if (method === "POST" && route === "/api/player") {
        const body = jsonBody(raw);
        return ok(scout.setPlayer(body.player || null));
      }
      if (method === "POST" && route === "/api/refresh") {
        scout.refresh();
        return ok(scout.snapshot());
      }
      if (method === "GET" && route === "/api/suggest") return ok(await scout.search(parsed.searchParams.get("q") || ""));
      if (method === "GET" && route === "/api/match") {
        const result = await scout.match(parsed.searchParams.get("id") || "", { fresh: parsed.searchParams.get("fresh") === "1" });
        return ok(result.ok ? { ...result, met: scout.metFor(result.match) } : result);
      }
      if (method === "GET" && route === "/api/profile") {
        const result = await scout.profile(parsed.searchParams.get("id") || "", 10 * 60_000);
        return ok(result);
      }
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
      if (method === "GET" && route === "/api/update") return ok(await checkForUpdate());
      if (method === "POST" && route === "/api/update") return ok(await applyUpdate());
      if (method === "GET" && route === "/api/downloads") return ok(await fetchDownloadStats({ maxAgeMs: parsed.searchParams.get("fresh") === "1" ? 60_000 : 10 * 60_000 }));
      if (method === "POST" && route === "/api/ocr") {
        const body = jsonBody(raw);
        const match = String(body.image || "").match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
        if (!match) return { status: 400, body: { ok: false, emptyReason: "Drop a PNG, JPEG, or WebP scoreboard." } };
        const result = await readScoreboard(Buffer.from(match[1], "base64"));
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
