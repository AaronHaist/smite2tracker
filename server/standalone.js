import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { lookupPlayer, openRecentGame } from "./lookup.js";
import { readScoreboard } from "./ocr.js";

const PORT = Number(process.env.PORT || 4173);

function appDir() {
  const beside = path.join(path.dirname(process.execPath), "app");
  if (existsSync(path.join(beside, "index.html"))) return beside;
  return path.join(path.dirname(fileURLToPath(import.meta.url)), "../dist");
}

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
  if (req.method === "POST" && req.url === "/api/lookup") {
    const body = JSON.parse((await readBody(req, 32_000)).toString("utf8") || "{}");
    const result = await lookupPlayer(body.name, { liveOnly: Boolean(body.liveOnly) });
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

function openWindow(url) {
  if (process.env.SMITE2_OPEN === "0") return;
  if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA || "";
    const chrome = [
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
      local && `${local}\\Google\\Chrome\\Application\\chrome.exe`,
    ].find((item) => item && existsSync(item));
    const profile = path.join(process.env.APPDATA || path.dirname(process.execPath), "Smite2Lobby", "window");
    if (!chrome) {
      spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
      return;
    }
    spawn(chrome, [`--app=${url}`, `--user-data-dir=${profile}`], { detached: true, stdio: "ignore" }).unref();
    return;
  }
  spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
}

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

server.listen(PORT, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${PORT}`;
  console.log(url);
  openWindow(url);
});
