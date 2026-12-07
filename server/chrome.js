import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { access, readFile, rm } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { tmpdir } from "node:os";

const PORT = 9344;
const DISPLAY = ":99";
const PROFILE = path.join(tmpdir(), "smite2tracker-chrome");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

let starting = null;
let socket = null;
let tabId = null;
let seq = 0;
const pending = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" }, () => {
      socket.end();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
  });
}

async function displayUp() {
  try {
    await access(`/tmp/.X11-unix/X${DISPLAY.slice(1)}`);
    return true;
  } catch {
    return false;
  }
}

async function ensureDisplay() {
  if (await displayUp()) return;
  try {
    const lock = await readFile("/tmp/.X99-lock", "utf8");
    const pid = Number(lock.trim());
    if (pid) {
      try {
        process.kill(pid, 0);
      } catch {
        await rm("/tmp/.X99-lock", { force: true });
      }
    }
  } catch {
    /* no lock */
  }
  const child = spawn(
    "Xvfb",
    [DISPLAY, "-screen", "0", "1280x900x24", "-ac", "-nolisten", "tcp"],
    { stdio: "ignore" },
  );
  child.on("error", () => {});
  for (let i = 0; i < 30; i++) {
    if (await displayUp()) return;
    await sleep(100);
  }
  throw new Error("The local display did not start.");
}

async function ensureChrome() {
  if (starting) return starting;
  starting = (async () => {
    if (await portOpen(PORT)) return;
    if (process.platform !== "win32") await ensureDisplay();
    const child = spawn(
      chromePath(),
      [
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--disable-extensions",
        "--no-first-run",
        "--no-default-browser-check",
        "--window-size=1280,900",
        "--window-position=-2400,-2400",
        `--remote-debugging-port=${PORT}`,
        "--remote-debugging-address=127.0.0.1",
        `--user-data-dir=${PROFILE}`,
        "about:blank",
      ],
      { stdio: "ignore", env: process.platform === "win32" ? process.env : { ...process.env, DISPLAY } },
    );
    child.on("error", () => {});
    for (let i = 0; i < 40; i++) {
      if (await portOpen(PORT)) return;
      await sleep(150);
    }
    throw new Error("Chrome did not start.");
  })().finally(() => {
    starting = null;
  });
  return starting;
}

function rejectAll(error) {
  for (const [id, item] of pending) {
    clearTimeout(item.timer);
    item.reject(error);
    pending.delete(id);
  }
}

async function connect() {
  await ensureChrome();
  if (socket && socket.readyState === WebSocket.OPEN) return socket;
  const list = await fetch(`http://127.0.0.1:${PORT}/json`).then((res) => res.json());
  let tab = list.find((item) => item.type === "page" && item.webSocketDebuggerUrl);
  if (!tab) {
    tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((res) =>
      res.json(),
    );
  }
  tabId = tab.id;
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const item = pending.get(message.id);
    pending.delete(message.id);
    clearTimeout(item.timer);
    if (message.error) item.reject(new Error(message.error.message || "Chrome error"));
    else item.resolve(message.result);
  });
  socket.addEventListener("close", () => {
    socket = null;
    rejectAll(new Error("Chrome closed the page."));
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", () => reject(new Error("Chrome socket failed.")), { once: true });
  });
  await call("Page.enable");
  await call("Runtime.enable");
  return socket;
}

function call(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`${method} timed out`));
    }, 20000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

let backend = null;

export function setBrowserBackend(impl) {
  backend = impl;
}

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = process.platform === "win32"
    ? [
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
        process.env.LOCALAPPDATA && `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
      ].filter(Boolean)
    : [CHROME];
  return candidates.find((item) => existsSync(item)) || candidates[0];
}

export async function navigate(url) {
  if (backend) return backend.navigate(url);
  await connect();
  await call("Page.navigate", { url });
}

export async function evaluate(expression) {
  if (backend) return backend.evaluate(expression);
  await connect();
  const result = await call("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    const text = result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Page error";
    throw new Error(text);
  }
  return result.result?.value;
}
