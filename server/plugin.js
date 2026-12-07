import { lookupPlayer, openRecentGame } from "./lookup.js";
import { suggestPlayers } from "./pages.js";
import { readScoreboard } from "./ocr.js";

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function send(res, status, body) {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(payload);
}

export function lookupPlugin() {
  return {
    name: "smite2-lookup",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        try {
          if (req.method === "GET" && req.url.startsWith("/api/suggest")) {
            const query = new URL(req.url, "http://127.0.0.1").searchParams.get("q") || "";
            const result = await suggestPlayers(query);
            send(res, 200, result.blocked
              ? { ok: true, blocked: true, suggestions: [], emptyReason: "Cloudflare stopped search suggestions." }
              : { ok: true, suggestions: result.suggestions || [] });
            return;
          }
          if (req.method === "POST" && req.url === "/api/game") {
            const raw = await readBody(req, 32_000);
            let body = {};
            try {
              body = JSON.parse(raw.toString("utf8") || "{}");
            } catch {
              send(res, 400, { ok: false, emptyReason: "That game could not be opened." });
              return;
            }
            const result = await openRecentGame(body.name, body.index, body);
            send(res, result.status || (result.ok ? 200 : 400), result);
            return;
          }
          if (req.method === "POST" && req.url === "/api/lookup") {
            const raw = await readBody(req, 32_000);
            let body = {};
            try {
              body = JSON.parse(raw.toString("utf8") || "{}");
            } catch {
              send(res, 400, { ok: false, emptyReason: "Enter an in-game name." });
              return;
            }
            const result = await lookupPlayer(body.name, { liveOnly: Boolean(body.liveOnly), playerId: body.playerId || null });
            send(res, result.status || 200, result);
            return;
          }
          if (req.method === "POST" && req.url === "/api/ocr") {
            const raw = await readBody(req, 9_000_000);
            let body = {};
            try {
              body = JSON.parse(raw.toString("utf8") || "{}");
            } catch {
              send(res, 400, { ok: false, emptyReason: "That image could not be read." });
              return;
            }
            const match = String(body.image || "").match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
            if (!match) {
              send(res, 400, { ok: false, emptyReason: "Drop a PNG, JPEG, or WebP scoreboard." });
              return;
            }
            const image = Buffer.from(match[1], "base64");
            const result = await readScoreboard(image);
            send(res, result.ok ? 200 : 400, result);
            return;
          }
        } catch (error) {
          const status = error.status || 500;
          console.error(error);
          send(res, status, {
            ok: false,
            emptyReason: status === 413 ? "That image is too large." : "The lookup failed. No roster is shown.",
          });
          return;
        }
        next();
      });
    },
  };
}
