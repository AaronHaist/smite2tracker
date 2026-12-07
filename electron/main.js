import { app, BrowserWindow, shell } from "electron";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { startServer } from "../server/standalone.js";
import { setTransport } from "../server/pages.js";
import { closeTransport, createTransport } from "./session.js";
import { RELEASE } from "../server/release.js";

const APP_ID = "com.smite2lobby.app";
const here = path.dirname(fileURLToPath(import.meta.url));
const icon = path.join(here, "../build/icon.ico");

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
  let url;
  try {
    url = await listenWhenFree(4173);
  } catch (error) {
    if (error.code === "EADDRINUSE") {
      await focusExisting("Smite 2 Lobby");
      app.quit();
      return;
    }
    throw error;
  }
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
  await win.loadURL(url);
}

async function listenWhenFree(port) {
  let last;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      return await startServer(port);
    } catch (error) {
      last = error;
      if (error.code !== "EADDRINUSE") throw error;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  throw last;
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

function focusExisting(title) {
  if (process.platform !== "win32") return Promise.resolve(false);
  const script = path.join(tmpdir(), "smite2lobby-focus.vbs");
  const safe = String(title).replace(/"/g, "");
  const body = [
    'Set sh = CreateObject("WScript.Shell")',
    `If sh.AppActivate("${safe}") Then`,
    "  WScript.Quit 0",
    "End If",
    "WScript.Quit 1",
    "",
  ].join("\r\n");
  return writeFile(script, body).then(() => new Promise((resolve) => {
    const child = spawn("wscript.exe", ["//B", "//Nologo", script], {
      windowsHide: true,
      stdio: "ignore",
    });
    child.on("exit", (code) => resolve(code === 0));
    child.on("error", () => resolve(false));
  })).catch(() => false);
}
