import { app, BrowserWindow, net, protocol, shell } from "electron";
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
let scout = null;
let dispatchApi = null;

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
  const store = new Store(path.join(app.getPath("userData"), "scout-cache.json"));
  scout = new Scout({ transport: { readProfile, readMatch, searchPlayers }, store });
  dispatchApi = createApi(scout);
  if (scout.state.player) scout.setPlayer(scout.state.player);

  process.env.SMITE2_APP_DIR = app.isPackaged ? path.join(process.resourcesPath, "app-ui") : path.join(here, "../dist");
  installAppProtocol();
  pinShortcuts();
  const win = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: "#0a0d14",
    autoHideMenuBar: true,
    title: `Smite 2 Lobby ${RELEASE}`,
    icon: existsSync(icon) ? icon : undefined,
    webPreferences: { contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  mainWindow = win;
  win.on("closed", () => {
    mainWindow = null;
  });
  win.webContents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
  win.webContents.setWindowOpenHandler(({ url }) => {
    // Links to Smitesource pages open in the person's own browser when they click one.
    if (/^https:\/\/smitesource\.com\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  await win.loadURL("app://local/index.html");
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
    // "replace" refreshes the icon on shortcuts made by older builds.
    try {
      shell.writeShortcutLink(link, existsSync(link) ? "replace" : "create", details);
    } catch {
      /* shortcut folder not writable */
    }
  }
}
