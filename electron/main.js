import { app, BrowserWindow, net, Notification, protocol, shell } from "electron";
import { existsSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApi } from "../server/api.js";
import { Scout } from "../server/scout.js";
import { Store } from "../server/store.js";
import { RELEASE } from "../server/release.js";
import { closeScout, readMatch, readProfile, searchPlayers } from "./scout.js";

const APP_ID = "com.smite2lobby.app";
const here = path.dirname(fileURLToPath(import.meta.url));
const icon = path.join(here, "../build/icon.ico");

// Nothing in this app should accept network connections. These switches turn
// off the Chromium features that can open listening sockets (local network
// discovery, casting, peer-to-peer media), which is what makes Windows ask
// about firewall access.
app.commandLine.appendSwitch(
  "disable-features",
  [
    "MediaRouter",
    "DialMediaRouteProvider",
    "CastMediaRouteProvider",
    "GlobalMediaControls",
    "WebRtcHideLocalIpsWithMdns",
    "AcceptCHFrame",
    "OptimizationHints",
  ].join(","),
);
app.commandLine.appendSwitch("force-webrtc-ip-handling-policy", "disable_non_proxied_udp");
app.commandLine.appendSwitch("webrtc-ip-handling-policy", "disable_non_proxied_udp");
app.commandLine.appendSwitch("disable-background-networking");

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

app.setAppUserModelId(APP_ID);

let mainWindow = null;
let miniWindow = null;
let splash = null;
let splashShownAt = 0;
const SPLASH_MIN_MS = 1400;
let scout = null;
let dispatchApi = null;
let lastLiveId = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", focusMain);
  app.whenReady().then(openApp);
}

app.on("window-all-closed", () => {
  scout?.stop();
  closeScout();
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
  if (app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE) process.env.SMITE2_INSTALLED = "1";
  process.env.SMITE2_APP_DIR = app.isPackaged ? path.join(process.resourcesPath, "app-ui") : path.join(here, "../dist");
  installAppProtocol();
  showSplash();

  const store = new Store(path.join(app.getPath("userData"), "scout-cache.json"));
  scout = new Scout({ transport: { readProfile, readMatch, searchPlayers }, store, onChange: watchForMatch });
  lastLiveId = scout.state.lobby?.kind === "live" ? scout.state.lobby.match?.id || null : null;
  dispatchApi = createApi(scout, {
    info: () => ({ mini: Boolean(miniWindow && !miniWindow.isDestroyed()), canShortcut: process.platform === "win32" && app.isPackaged }),
    toggleMini,
    addShortcut,
  });
  if (scout.state.player) scout.setPlayer(scout.state.player);

  const win = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: "#0a0d14",
    autoHideMenuBar: true,
    title: `Smite 2 Lobby ${RELEASE}`,
    icon: existsSync(icon) ? icon : undefined,
    webPreferences: { contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  mainWindow = win;
  // Keep the splash up briefly so it reads as a launch screen, not a flicker.
  win.once("ready-to-show", () => {
    const wait = Math.max(0, SPLASH_MIN_MS - (Date.now() - splashShownAt));
    setTimeout(() => {
      if (win.isDestroyed()) return;
      win.show();
      closeSplash();
    }, wait);
  });
  // If the page is slow to paint, do not leave the splash up forever.
  setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) win.show();
    closeSplash();
  }, 8000).unref?.();
  // Closing the window ends the app, including the mini window and hidden background pages.
  win.on("closed", () => {
    mainWindow = null;
    if (miniWindow && !miniWindow.isDestroyed()) miniWindow.destroy();
    closeSplash();
    scout?.stop();
    closeScout();
    app.quit();
  });
  // Check every 10-15 seconds while the window is up, once a minute while minimized.
  // The mini window counts as on screen.
  for (const event of ["minimize", "hide", "restore", "show"]) win.on(event, updateBackground);
  win.on("focus", () => win.flashFrame(false));
  // Links to Smitesource pages open in the person's own browser when they click one.
  lockDown(win);
  await win.loadURL("app://local/index.html");
}

function lockDown(win) {
  win.webContents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/smitesource\.com\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
}

/** A small logo card while the main window loads. */
function showSplash() {
  splash = new BrowserWindow({
    width: 420,
    height: 300,
    frame: false,
    resizable: false,
    movable: true,
    skipTaskbar: true,
    alwaysOnTop: true,
    center: true,
    backgroundColor: "#0a0d14",
    show: false,
    icon: existsSync(icon) ? icon : undefined,
    webPreferences: { contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  lockDown(splash);
  splashShownAt = Date.now();
  const reveal = () => splash && !splash.isDestroyed() && !splash.isVisible() && splash.show();
  splash.once("ready-to-show", reveal);
  setTimeout(reveal, 400).unref?.();
  splash.on("closed", () => (splash = null));
  splash.loadURL(`app://local/splash.html?v=${encodeURIComponent(RELEASE)}`).catch(() => {});
}

function closeSplash() {
  if (splash && !splash.isDestroyed()) splash.destroy();
  splash = null;
}

/** Always-on-top compact lobby for a second monitor. */
async function toggleMini(open) {
  const isOpen = Boolean(miniWindow && !miniWindow.isDestroyed());
  const want = typeof open === "boolean" ? open : !isOpen;
  if (!want) {
    if (isOpen) miniWindow.destroy();
    miniWindow = null;
    return { mini: false };
  }
  if (isOpen) {
    miniWindow.show();
    miniWindow.focus();
    return { mini: true };
  }
  miniWindow = new BrowserWindow({
    width: 440,
    height: 640,
    minWidth: 340,
    minHeight: 360,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    backgroundColor: "#0a0d14",
    title: "Smite 2 Lobby · Mini",
    icon: existsSync(icon) ? icon : undefined,
    webPreferences: { contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  // Stays above full-screen-windowed games too.
  miniWindow.setAlwaysOnTop(true, "screen-saver");
  lockDown(miniWindow);
  miniWindow.on("closed", () => {
    miniWindow = null;
    updateBackground();
  });
  for (const event of ["minimize", "restore"]) miniWindow.on(event, updateBackground);
  await miniWindow.loadURL("app://local/index.html#mini");
  return { mini: true };
}

function updateBackground() {
  const mainUp = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized();
  const miniUp = miniWindow && !miniWindow.isDestroyed() && miniWindow.isVisible() && !miniWindow.isMinimized();
  scout?.setBackground(!mainUp && !miniUp);
}

/** Desktop shortcut for people who skipped it in the installer. */
async function addShortcut() {
  if (process.platform !== "win32" || !app.isPackaged) return { ok: false, reason: "Only the installed Windows app can add a shortcut." };
  const link = path.join(app.getPath("desktop"), "Smite 2 Lobby.lnk");
  const made = shell.writeShortcutLink(link, existsSync(link) ? "replace" : "create", {
    target: process.execPath,
    icon: process.execPath,
    iconIndex: 0,
    appUserModelId: APP_ID,
    description: "Smite 2 Lobby",
  });
  return made ? { ok: true } : { ok: false, reason: "Windows did not create the shortcut." };
}

/** A new live match: Windows notification and a flashing taskbar button. */
function watchForMatch(state) {
  const lobby = state.lobby;
  const liveId = lobby?.kind === "live" ? lobby.match?.id || lobby.pending?.id || null : null;
  if (!liveId || liveId === lastLiveId) {
    if (!liveId) lastLiveId = null;
    return;
  }
  lastLiveId = liveId;
  if (state.settings?.notify === false) return;
  const you = [...(lobby.match?.order || []), ...(lobby.match?.chaos || [])].find((p) => p.profileId === state.player?.id);
  const god = you?.god || lobby.pending?.god;
  if (Notification.isSupported()) {
    const note = new Notification({
      title: "Match found",
      body: `${lobby.match?.mode || "Your match"} is live${god ? ` · you are on ${god}` : ""}. Open the lobby to scout it.`,
      icon: existsSync(icon) ? icon : undefined,
      silent: false,
    });
    note.on("click", focusMain);
    note.show();
  }
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isFocused()) mainWindow.flashFrame(true);
}

function installAppProtocol() {
  protocol.handle("app", async (request) => {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname);
    if (pathname.startsWith("/api/")) {
      const raw = request.method === "GET" ? Buffer.alloc(0) : Buffer.from(await request.arrayBuffer());
      const api = await dispatchApi(request.method, `${pathname}${url.search}`, raw);
      return new Response(JSON.stringify(api.body), {
        status: api.status,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }
    const root = process.env.SMITE2_APP_DIR || "";
    let file = path.normalize(path.join(root, pathname));
    if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(root, "index.html");
    if (!existsSync(file)) return new Response("The app files are missing.", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}
