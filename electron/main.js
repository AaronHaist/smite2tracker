import { app, BrowserWindow } from "electron";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../server/standalone.js";
import { setTransport } from "../server/pages.js";
import { createTransport } from "./session.js";
import { RELEASE } from "../server/release.js";

const here = path.dirname(fileURLToPath(import.meta.url));

app.whenReady().then(async () => {
  if (process.env.PORTABLE_EXECUTABLE_FILE) {
    rm(`${process.env.PORTABLE_EXECUTABLE_FILE}.previous`, { force: true }).catch(() => {});
  }
  setTransport(createTransport());
  process.env.SMITE2_APP_DIR = app.isPackaged
    ? path.join(process.resourcesPath, "app-ui")
    : path.join(here, "../dist");
  process.env.SMITE2_OPEN = "0";
  const url = await startServer(4173);
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#07080a",
    autoHideMenuBar: true,
    title: `Smite 2 Lobby ${RELEASE}`,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  await win.loadURL(url);
});

app.on("window-all-closed", () => {
  app.quit();
});
