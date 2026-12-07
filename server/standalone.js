import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lookupPlayer, openRecentGame } from "./lookup.js";
import { suggestPlayers } from "./pages.js";
import { readScoreboard } from "./ocr.js";
import { applyUpdate, checkForUpdate } from "./update.js";

const PORT = Number(process.env.PORT || 4173);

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
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

function mime(file) {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".svg")) return "image/svg+xml";
  if (file.endsWith(".woff2")) return "font/woff2";
  if (file.endsWith(".woff")) return "font/woff";
  if (file.endsWith(".png")) return "image/png";
  return "application/octet-stream";
}

async function handleApi(req, res) {
  if (req.method === "GET" && req.url.startsWith("/api/suggest")) {
    const query = new URL(req.url, "http://127.0.0.1").searchParams.get("q") || "";
    const result = await suggestPlayers(query);
    send(res, result.blocked ? 200 : 200, result.blocked
      ? { ok: true, blocked: true, suggestions: [], emptyReason: "Cloudflare stopped search suggestions." }
      : { ok: true, suggestions: result.suggestions || [] });
    return true;
  }
  if (req.method === "GET" && req.url === "/api/update") {
    send(res, 200, await checkForUpdate());
    return true;
  }
  if (req.method === "POST" && req.url === "/api/update") {
    send(res, 200, await applyUpdate());
    return true;
  }
  if (req.method === "POST" && req.url === "/api/lookup") {
    const body = JSON.parse((await readBody(req, 32_000)).toString("utf8") || "{}");
    const result = await lookupPlayer(body.name, { liveOnly: Boolean(body.liveOnly), playerId: body.playerId || null });
    send(res, result.status || 200, result);
    return true;
  }
  if (req.method === "POST" && req.url === "/api/game") {
    const body = JSON.parse((await readBody(req, 32_000)).toString("utf8") || "{}");
    const result = await openRecentGame(body.name, body.index, body);
    send(res, result.status || (result.ok ? 200 : 400), result);
    return true;
  }
  if (req.method === "POST" && req.url === "/api/ocr") {
    const body = JSON.parse((await readBody(req, 9_000_000)).toString("utf8") || "{}");
    const match = String(body.image || "").match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
    if (!match) {
      send(res, 400, { ok: false, emptyReason: "Drop a PNG, JPEG, or WebP scoreboard." });
      return true;
    }
    const result = await readScoreboard(Buffer.from(match[1], "base64"));
    send(res, result.ok ? 200 : 400, result);
    return true;
  }
  return false;
}

function appDir() {
  if (process.env.SMITE2_APP_DIR && existsSync(path.join(process.env.SMITE2_APP_DIR, "index.html"))) {
    return process.env.SMITE2_APP_DIR;
  }
  const beside = path.join(path.dirname(process.execPath), "app");
  if (existsSync(path.join(beside, "index.html"))) return beside;
  return path.join(path.dirname(fileURLToPath(import.meta.url)), "../dist");
}

export function startServer(port = PORT) {
  const root = appDir();
  const server = http.createServer(async (req, res) => {
  try {
    if (await handleApi(req, res)) return;
    const requestUrl = new URL(req.url || "/", "http://127.0.0.1");
    let file = path.normalize(path.join(root, decodeURIComponent(requestUrl.pathname)));
    if (!file.startsWith(root)) {
      res.statusCode = 403;
      res.end();
      return;
    }
    if (!existsSync(file) || statSync(file).isDirectory()) file = path.join(root, "index.html");
    if (!existsSync(file)) {
      res.statusCode = 404;
      res.end("The app files are missing next to the program.");
      return;
    }
    res.setHeader("content-type", mime(file));
    createReadStream(file).pipe(res);
  } catch (error) {
    const status = error.status || 500;
    send(res, status, {
      ok: false,
      emptyReason: status === 413 ? "That image is too large." : "The lookup failed. No roster is shown.",
    });
  }
});

return new Promise((resolve, reject) => {
    const fail = (error) => reject(error);
    server.once("error", fail);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", fail);
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer();
}
