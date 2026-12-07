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

function jsonBody(raw) {
  const text = Buffer.isBuffer(raw) ? raw.toString("utf8") : String(raw || "");
  return JSON.parse(text || "{}");
}

export async function dispatchApi(method, url, raw = Buffer.alloc(0)) {
  try {
    if (method === "GET" && String(url).startsWith("/api/suggest")) {
      const query = new URL(url, "http://127.0.0.1").searchParams.get("q") || "";
      const result = await suggestPlayers(query);
      return {
        status: 200,
        body: result.blocked
          ? { ok: true, blocked: true, suggestions: [], emptyReason: "Cloudflare stopped search suggestions." }
          : { ok: true, suggestions: result.suggestions || [] },
      };
    }
    if (method === "GET" && url === "/api/update") return { status: 200, body: await checkForUpdate() };
    if (method === "POST" && url === "/api/update") return { status: 200, body: await applyUpdate() };
    if (method === "POST" && url === "/api/lookup") {
      const body = jsonBody(raw);
      const result = await lookupPlayer(body.name, { liveOnly: Boolean(body.liveOnly), playerId: body.playerId || null });
      return { status: result.status || 200, body: result };
    }
    if (method === "POST" && url === "/api/game") {
      const body = jsonBody(raw);
      const result = await openRecentGame(body.name, body.index, body);
      return { status: result.status || (result.ok ? 200 : 400), body: result };
    }
    if (method === "POST" && url === "/api/ocr") {
      const body = jsonBody(raw);
      const match = String(body.image || "").match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
      if (!match) return { status: 400, body: { ok: false, emptyReason: "Drop a PNG, JPEG, or WebP scoreboard." } };
      const result = await readScoreboard(Buffer.from(match[1], "base64"));
      return { status: result.ok ? 200 : 400, body: result };
    }
    return null;
  } catch (error) {
    const status = error.status || 500;
    return {
      status,
      body: { ok: false, emptyReason: status === 413 ? "That image is too large." : "The lookup failed. No roster is shown." },
    };
  }
}

async function handleApi(req, res) {
  let raw = Buffer.alloc(0);
  if (req.method === "POST") raw = await readBody(req, req.url === "/api/ocr" ? 9_000_000 : 32_000);
  const api = await dispatchApi(req.method, req.url, raw);
  if (!api) return false;
  send(res, api.status, api.body);
  return true;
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
