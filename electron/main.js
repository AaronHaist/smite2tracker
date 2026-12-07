import { app, BrowserWindow, net, protocol, shell } from "electron";
import { existsSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dispatchApi } from "../server/standalone.js";
import { setTransport } from "../server/pages.js";
import { closeTransport, createTransport } from "./session.js";
import { RELEASE } from "../server/release.js";

const APP_ID = "com.smite2lobby.app";
const here = path.dirname(fileURLToPath(import.meta.url));
const icon = path.join(here, "../build/icon.ico");

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

app.setAppUserModelId(APP_ID);

let mainWindow = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    focusMain();
  });
  app.whenReady().then(openApp);
}

app.on("window-all-closed", () => {
  closeTransport();
  app.quit();
});

function focusMain() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

async function openApp() {
  if (process.env.PORTABLE_EXECUTABLE_FILE) {
    rm(`${process.env.PORTABLE_EXECUTABLE_FILE}.previous`, { force: true }).catch(() => {});
  }
  setTransport(createTransport());
  process.env.SMITE2_APP_DIR = app.isPackaged
    ? path.join(process.resourcesPath, "app-ui")
    : path.join(here, "../dist");
  process.env.SMITE2_OPEN = "0";
  installAppProtocol();
  pinShortcuts();
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#07080a",
    autoHideMenuBar: true,
    title: `Smite 2 Lobby ${RELEASE}`,
    icon: existsSync(icon) ? icon : undefined,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  mainWindow = win;
  win.on("closed", () => {
    mainWindow = null;
    closeTransport();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  await win.loadURL("app://local/index.html");
}

function installAppProtocol() {
  if (installAppProtocol.done) return;
  installAppProtocol.done = true;
  protocol.handle("app", async (request) => {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname);
    if (pathname.startsWith("/api/")) {
      const raw = request.method === "GET" ? Buffer.alloc(0) : Buffer.from(await request.arrayBuffer());
      const api = await dispatchApi(request.method, `${pathname}${url.search}`, raw);
      return new Response(JSON.stringify(api?.body || { ok: false, emptyReason: "The lookup failed. No roster is shown." }), {
        status: api?.status || 404,
        headers: { "content-type": "application/json; charset=utf-8" },
      });
    }
    const root = process.env.SMITE2_APP_DIR || "";
    let file = path.normalize(path.join(root, pathname));
    if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(root, "index.html");
    if (!existsSync(file)) return new Response("The app files are missing.", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function pinShortcuts() {
  if (!app.isPackaged || process.platform !== "win32") return;
  const target = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  const details = {
    target,
    cwd: path.dirname(target),
    icon: target,
    iconIndex: 0,
    appUserModelId: APP_ID,
    description: "Smite 2 Lobby",
  };
  const links = [
    path.join(app.getPath("desktop"), "Smite 2 Lobby.lnk"),
    path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs", "Smite 2 Lobby.lnk"),
  ];
  for (const link of links) {
    if (!existsSync(link)) shell.writeShortcutLink(link, details);
  }
}
