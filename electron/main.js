import { app, BrowserWindow, clipboard, ClipboardItem, desktopCapturer, dialog, globalShortcut, Menu, net, Notification, powerMonitor, protocol, screen, shell, Tray } from "electron";
import { appendFileSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApi } from "../server/api.js";
import { DEFAULT_HOTKEYS, Scout } from "../server/scout.js";
import { dueAlerts, gameClock, objectiveStatus } from "../server/timer.js";
import { Store } from "../server/store.js";
import { RELEASE } from "../server/release.js";
import { BOOT_OK_AFTER_MS, bootOk, bootStart, rollbackTarget } from "../server/boot.js";
import { rollbackTo } from "../server/update.js";
import { closeScout, readMatch, readProfile, searchPlayers } from "./scout.js";

// The app was called Smite 2 Lobby until 1.17. This id stays the same so Windows
// keeps treating it as the same app: one entry in Installed apps, the same
// taskbar pin, notifications and sign-in entry.
const APP_ID = "com.smite2lobby.app";
const NAME = "Smite 2 Tracker";
const OLD_NAME = "Smite 2 Lobby";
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
// The match-found sound plays without a click first.
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

app.setAppUserModelId(APP_ID);

// Settings, matches and notes from before the rename live in %APPDATA%\Smite2Lobby.
// Keep using that folder when it is there, so nothing is lost or doubled.
{
  const legacy = path.join(app.getPath("appData"), "Smite2Lobby");
  if (existsSync(legacy)) app.setPath("userData", legacy);
}

// CI's desktop smoke test: open once with empty data, check the window drew, and quit.
const smokeTest = process.argv.includes("--smoke-test");
if (smokeTest) app.setPath("userData", path.join(app.getPath("temp"), `smite2-smoke-${process.pid}`));

let mainWindow = null;
let miniWindow = null;
let splash = null;
let splashShownAt = 0;
const SPLASH_MIN_MS = 1400;
let scout = null;
let dispatchApi = null;
let lastLiveId = null;
let hotkey = null;
let uiScale = null;
let tray = null;
let trayMode = false;
let quitting = false;
let lastStreakId = null;
// The milestone already shown, so a restart does not show it again; a new peak shows at most once a day.
let lastMilestoneId;
let lastPeakDay = null;
let loginItem = null;
// Hotkeys for views and the timer: action -> accelerator that registered (null when another app holds it).
const actionKeys = new Map();
let lastAvoidId = null;
// Notifications are kept until they close, so a click on one still opens the app.
const shown = new Set();
function keepNote(note) {
  shown.add(note);
  const drop = () => shown.delete(note);
  note.on("close", drop);
  note.on("click", drop);
  note.on("failed", drop);
  setTimeout(drop, 10 * 60_000).unref?.();
  return note;
}
let lastClock = null;
// Started by Windows at sign-in: stay in the tray until opened.
const startHidden = process.argv.includes("--tray");

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", focusMain);
  app.whenReady().then(openApp);
}

app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("before-quit", () => {
  quitting = true;
});

app.on("window-all-closed", () => {
  scout?.stop();
  closeScout();
  app.quit();
});

function focusMain() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  closeSplash();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/* ---------- update rollback: count starts that never finished loading ---------- */

const BOOT_FILE = () => path.join(app.getPath("userData"), "boot.json");

function readBoot() {
  try {
    return JSON.parse(readFileSync(BOOT_FILE(), "utf8"));
  } catch {
    return null;
  }
}

function writeBoot(value) {
  try {
    writeFileSync(BOOT_FILE(), JSON.stringify(value));
  } catch {
    /* not worth stopping the start for */
  }
}

/** Returns true when the app is going back to an earlier version (and quitting). */
async function checkBoot() {
  if (smokeTest) return false;
  const boot = bootStart(readBoot(), RELEASE);
  writeBoot(boot);
  const target = app.isPackaged ? rollbackTarget(boot, RELEASE) : null;
  if (!target) return false;
  logLine(`${RELEASE} did not finish starting ${boot.attempts - 1} times; offering ${target}`);
  const { response } = await dialog.showMessageBox({
    type: "warning",
    title: NAME,
    message: `${NAME} ${RELEASE} did not open properly the last 2 times.`,
    detail: `Go back to ${target}, the last version that worked on this PC? Your notes, history and settings stay as they are.`,
    buttons: [`Go back to ${target}`, "Keep trying this version"],
    defaultId: 0,
    cancelId: 1,
  });
  if (response !== 0) {
    // Ask again only after two more failed starts.
    writeBoot({ ...boot, attempts: 1 });
    return false;
  }
  const result = await rollbackTo(target);
  if (result.ok) return true;
  dialog.showErrorBox(NAME, `${result.reason || "Going back did not work."} The releases page has every version.`);
  shell.openExternal(`https://github.com/AaronHaist/smite2tracker/releases/tag/v${target}`);
  return false;
}

/** The window loaded and stayed up: this version works here. */
function markBootOk(win) {
  setTimeout(() => {
    if (win.isDestroyed()) return;
    if (smokeTest) {
      win.webContents
        .executeJavaScript("Boolean(document.querySelector('#root') && document.querySelector('#root').children.length && !document.querySelector('.view-error'))")
        .then((drew) => {
          const line = drew ? "SMOKE OK" : "SMOKE FAIL: the window loaded but drew nothing";
          console.log(line);
          if (process.env.SMOKE_RESULT) writeFileSync(process.env.SMOKE_RESULT, line);
          app.exit(drew ? 0 : 1);
        })
        .catch(() => app.exit(1));
      return;
    }
    writeBoot(bootOk(RELEASE));
  }, smokeTest ? 3000 : BOOT_OK_AFTER_MS).unref?.();
}

async function openApp() {
  if (smokeTest) {
    setTimeout(() => {
      console.log("SMOKE FAIL: the window did not load in 90 seconds");
      app.exit(1);
    }, 90_000).unref?.();
  }
  if (process.env.PORTABLE_EXECUTABLE_FILE) {
    rm(`${process.env.PORTABLE_EXECUTABLE_FILE}.previous`, { force: true }).catch(() => {});
  }
  if (app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE) process.env.SMITE2_INSTALLED = "1";
  process.env.SMITE2_APP_DIR = app.isPackaged ? path.join(process.resourcesPath, "app-ui") : path.join(here, "../dist");
  installAppProtocol();
  startLog();
  if (await checkBoot()) return;
  if (!startHidden) showSplash();
  setTimeout(repairShortcut, 3000).unref?.();
  moveOldShots();

  const store = new Store(path.join(app.getPath("userData"), "scout-cache.json"));
  if (store.recovered) logLine("the saved data did not read; restored the backup copy");
  // Quitting, Windows signing out and the updater's exit all write pending changes first.
  process.on("exit", () => store.flush());
  app.on("before-quit", () => store.flush());
  scout = new Scout({
    transport: { readProfile, readMatch, searchPlayers },
    store,
    onChange: (state) => {
      watchForMatch(state);
      watchForStreak(state);
      watchForMilestone(state);
      applyStartup(state.settings);
      applyHotkey(state.settings?.hotkey);
      applyHotkeys(state.settings?.hotkeys);
      watchForAvoid(state);
      applyMiniLook(state.settings);
      if (state.settings?.uiScale !== uiScale) {
        uiScale = state.settings?.uiScale;
        fitZoom();
      }
    },
  });
  uiScale = scout.state.settings?.uiScale;
  lastLiveId = scout.state.lobby?.kind === "live" ? scout.state.lobby.match?.id || null : null;
  dispatchApi = createApi(scout, {
    info: () => ({
      mini: Boolean(miniWindow && !miniWindow.isDestroyed() && miniWindow.isVisible()),
      canShortcut: process.platform === "win32" && app.isPackaged,
      hotkey,
      hotkeys: Object.fromEntries([...actionKeys].map(([action, entry]) => [action, entry.ok ? entry.accel : null])),
      // Seconds since the last keyboard or mouse use, for automatic updates.
      idle: (() => {
        try {
          return powerMonitor.getSystemIdleTime();
        } catch {
          return 0;
        }
      })(),
      zoom: mainWindow && !mainWindow.isDestroyed() ? Math.round(mainWindow.webContents.getZoomFactor() * 100) / 100 : 1,
    }),
    toggleMini,
    addShortcut,
    capture,
    reveal,
    pickSound,
    pickBackground,
    captureScreen,
    saveFile,
    notify,
    openBackup,
    openDataFolder,
    systemInfo: () => ({
      Windows: process.getSystemVersion?.() || process.platform,
      Electron: process.versions.electron,
      Installed: app.isPackaged ? (process.env.PORTABLE_EXECUTABLE_FILE ? "portable" : "installer") : "from source",
      Zoom: mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents.getZoomFactor().toFixed(2) : "?",
      Screens: screen.getAllDisplays().map((d) => `${d.size.width}x${d.size.height}@${d.scaleFactor}`).join(", "),
    }),
  });
  // Friends you tagged: a notification when one of them goes into a live match.
  scout.startFriends((friend) => {
    if (!Notification.isSupported()) return;
    const streamer = Boolean(scout.state.settings?.streamer);
    const who = streamer ? "A friend" : friend.name || "A friend";
    notify({ title: `${who} is in a match`, body: friend.god && !streamer ? `Playing ${friend.god}. Open the app to scout their lobby.` : "Open the app to scout their lobby." });
  });
  // A losing run already on screen from last time does not alert again.
  lastStreakId = scout.snapshot().streak?.lastId || null;
  if (scout.state.player) scout.setPlayer(scout.state.player);
  applyHotkey(scout.state.settings?.hotkey);
  applyHotkeys(scout.state.settings?.hotkeys);
  applyStartup(scout.state.settings);
  lastAvoidId = scout.state.lobby?.match?.id || null;
  setInterval(tickTimer, 1000).unref?.();
  // A hotkey another program held at start gets another try once a minute.
  setInterval(retryHotkeys, 60_000).unref?.();
  setInterval(checkDailySummary, 60_000).unref?.();

  const placed = boundsFor("main");
  const win = new BrowserWindow({
    width: placed?.width || 1440,
    height: placed?.height || 940,
    ...(placed ? { x: placed.x, y: placed.y } : {}),
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: "#0a0d14",
    autoHideMenuBar: true,
    title: `${NAME} ${RELEASE}`,
    icon: existsSync(icon) ? icon : undefined,
    webPreferences: { contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  mainWindow = win;
  rememberBounds("main", win);
  if (placed?.maximized) win.once("show", () => win.maximize());
  if (placed?.fullScreen) win.once("show", () => win.setFullScreen(true));
  // Keep the splash up briefly so it reads as a launch screen, not a flicker.
  win.once("ready-to-show", () => {
    if (startHidden && trayMode) return;
    const wait = Math.max(0, SPLASH_MIN_MS - (Date.now() - splashShownAt));
    setTimeout(() => {
      if (win.isDestroyed()) return;
      win.show();
      closeSplash();
    }, wait);
  });
  // If the page is slow to paint, do not leave the splash up forever.
  setTimeout(() => {
    if (startHidden && trayMode) return;
    if (!win.isDestroyed() && !win.isVisible()) win.show();
    closeSplash();
  }, 8000).unref?.();
  // With the tray on, closing the window keeps the app watching for matches in the tray.
  win.on("close", (event) => {
    if (trayMode && !quitting) {
      event.preventDefault();
      win.hide();
      if (miniWindow && !miniWindow.isDestroyed()) miniWindow.hide();
      updateBackground();
    }
  });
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
  win.on("focus", () => {
    win.flashFrame(false);
    retryHotkeys();
  });
  win.on("resize", fitZoom);
  win.webContents.on("did-finish-load", fitZoom);
  win.webContents.once("did-finish-load", () => markBootOk(win));
  // Links to Smitesource pages open in the person's own browser when they click one.
  lockDown(win);
  await win.loadURL("app://local/index.html");
}

function lockDown(win) {
  win.webContents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/smitesource\.com\//.test(url) || /^https:\/\/github\.com\/AaronHaist\/smite2tracker\//.test(url)) shell.openExternal(url);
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
  splash.loadURL(`app://splash/splash.html?v=${encodeURIComponent(RELEASE)}`).catch(() => {});
}

function closeSplash() {
  if (splash && !splash.isDestroyed()) splash.destroy();
  splash = null;
}

/* ---------- window size and place, remembered between runs ---------- */

const BOUNDS_FILE = () => path.join(app.getPath("userData"), "windows.json");
let savedBounds = null;

function loadBounds() {
  if (savedBounds) return savedBounds;
  try {
    savedBounds = JSON.parse(readFileSync(BOUNDS_FILE(), "utf8")) || {};
  } catch {
    savedBounds = {};
  }
  return savedBounds;
}

/** A saved place, only if it is still on a connected screen (a monitor may be gone). */
function boundsFor(name) {
  const b = loadBounds()[name];
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return null;
  const onScreen = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return b.x + 80 > a.x && b.y + 40 > a.y && b.x + 80 < a.x + a.width && b.y + 40 < a.y + a.height;
  });
  return onScreen ? b : null;
}

function rememberBounds(name, win) {
  let timer = null;
  const write = () => {
    if (win.isDestroyed() || win.isMinimized()) return;
    const all = loadBounds();
    // A maximized window keeps the size and place it goes back to, which also says which
    // monitor it is on: moving a maximized window to another screen moves those too.
    const normal = win.getNormalBounds?.() || win.getBounds();
    all[name] = { ...normal, maximized: win.isMaximized(), fullScreen: win.isFullScreen() };
    try {
      writeFileSync(BOUNDS_FILE(), JSON.stringify(all));
    } catch {
      /* the next move tries again */
    }
  };
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(write, 600);
  };
  for (const event of ["resize", "move", "maximize", "unmaximize", "enter-full-screen", "leave-full-screen"]) win.on(event, save);
  // Closing, quitting and an update's restart write the place at once, not 600 ms later.
  const now = () => {
    clearTimeout(timer);
    write();
  };
  win.on("close", now);
  app.on("before-quit", now);
  process.on("exit", now);
  win.on("closed", () => {
    clearTimeout(timer);
    app.off("before-quit", now);
    process.off("exit", now);
  });
}

/* ---------- mini window as an overlay ---------- */

let clickThrough = false;

/** See-through mini window (Settings), so it can sit over the game. */
function applyMiniLook(settings) {
  if (!miniWindow || miniWindow.isDestroyed()) return;
  const opacity = Math.max(0.3, Math.min(1, Number(settings?.miniOpacity || 100) / 100));
  if (Math.abs(miniWindow.getOpacity() - opacity) > 0.01) miniWindow.setOpacity(opacity);
}

/** Clicks pass through the mini window to the game, until the hotkey is pressed again. */
function toggleClickThrough(force) {
  if (!miniWindow || miniWindow.isDestroyed()) return { clickThrough: false };
  clickThrough = typeof force === "boolean" ? force : !clickThrough;
  miniWindow.setIgnoreMouseEvents(clickThrough, { forward: true });
  miniWindow.setFocusable(!clickThrough);
  miniWindow.webContents.executeJavaScript(`document.body.classList.toggle("click-through", ${clickThrough})`).catch(() => {});
  return { clickThrough };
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
    miniWindow.showInactive();
    return { mini: true };
  }
  await createMini();
  return { mini: true };
}

/**
 * The hotkey shows and hides the mini window without taking focus from the game,
 * so keyboard and mouse stay in the match.
 */
async function hotkeyMini() {
  const isOpen = Boolean(miniWindow && !miniWindow.isDestroyed());
  if (!isOpen) return createMini();
  if (miniWindow.isVisible() && !miniWindow.isMinimized()) miniWindow.hide();
  else miniWindow.showInactive();
  updateBackground();
}

function applyHotkey(next) {
  const want = next ?? "Ctrl+Shift+M";
  if (want === hotkey) return;
  const before = hotkey;
  if (hotkey) globalShortcut.unregister(hotkey);
  hotkey = null;
  // An action key that clashed with the old mini key (or now clashes with the new one) is set up again.
  for (const [action, entry] of [...actionKeys]) {
    if (entry.accel === want || entry.accel === before) {
      if (entry.ok) globalShortcut.unregister(entry.accel);
      actionKeys.delete(action);
    }
  }
  if (want) {
    try {
      if (globalShortcut.register(want, () => hotkeyMini().catch(() => {}))) hotkey = want;
    } catch {
      /* another app holds this key; the button still works */
    }
  }
  if (scout) applyHotkeys(scout.state.settings?.hotkeys);
}

/** Runs a hotkey's action. Views bring the main window up; the timer keys never take focus. */
function runAction(action) {
  switch (action) {
    case "show":
      return focusMain();
    case "lobby":
    case "matches":
    case "stats":
      focusMain();
      return command({ type: "tab", tab: action });
    case "scout":
    case "picks":
    case "board":
      focusMain();
      return command({ type: "view", view: action });
    case "banshot":
      return command({ type: "banshot" });
    case "timer":
      return scout?.timer({ type: "toggle" });
    case "fury":
    case "giant":
      return scout?.timer({ type: "taken", key: action });
    case "streamer":
      return scout?.setSettings({ streamer: !scout.state.settings?.streamer });
    case "overlay":
      return toggleClickThrough();
    default:
      return null;
  }
}

function applyHotkeys(map) {
  const want = { ...DEFAULT_HOTKEYS, ...(map || {}) };
  const actions = new Set([...Object.keys(want), ...actionKeys.keys()]);
  for (const action of actions) {
    const accel = want[action] || "";
    const had = actionKeys.get(action);
    if (had?.accel === accel) continue;
    if (had?.ok) globalShortcut.unregister(had.accel);
    actionKeys.delete(action);
    if (!accel) continue;
    let okay = false;
    try {
      // The mini window key wins if both use the same key.
      okay = accel !== hotkey && globalShortcut.register(accel, () => runAction(action));
    } catch {
      okay = false;
    }
    actionKeys.set(action, { accel, ok: okay });
  }
}

/** Registers again any hotkey that failed (another program held it), now that it may be free. */
function retryHotkeys() {
  const settings = scout?.state.settings;
  if (!settings) return;
  const want = settings.hotkey ?? "Ctrl+Shift+M";
  if (want && hotkey !== want) {
    // It did not register (hotkey stays null): try it again.
    hotkey = null;
    applyHotkey(want);
  }
  for (const [action, entry] of [...actionKeys]) if (!entry.ok) actionKeys.delete(action);
  applyHotkeys(settings.hotkeys);
}

/** Tells the main window to do something (switch tab, read the ban screen). */
function command(cmd) {
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  win?.webContents.executeJavaScript(`window.__command && window.__command(${JSON.stringify(cmd)})`).catch(() => {});
}

/** Timer alerts: a spoken line (or a chime) before and when Gold Fury or Fire Giant spawns. */
function tickTimer() {
  if (!scout) return;
  const settings = scout.state.settings || {};
  const timer = scout.state.timer;
  const clock = gameClock(timer);
  const due = dueAlerts(lastClock, clock, objectiveStatus(timer, settings), Number(settings.timerLead) || 0);
  lastClock = clock;
  if (!due.length || settings.timerVoice === "off") return;
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : miniWindow && !miniWindow.isDestroyed() ? miniWindow : null;
  for (const alert of due) {
    win?.webContents.executeJavaScript(`window.__timerAlert && window.__timerAlert(${JSON.stringify({ ...alert, voice: settings.timerVoice })})`).catch(() => {});
  }
}

/** A notification the window asks for (the ban reader waiting while the app is in the tray). */
function notify({ title, body } = {}) {
  if (!Notification.isSupported()) return { ok: false };
  const note = keepNote(new Notification({ title: String(title || NAME).slice(0, 80), body: String(body || "").slice(0, 200), icon: existsSync(icon) ? icon : undefined }));
  note.on("click", focusMain);
  note.show();
  return { ok: true };
}

/** A Windows notification when a player you tagged "avoid" is in your lobby, once per match. */
function watchForAvoid(state) {
  const match = state.lobby?.match;
  if (!match?.id || match.id === lastAvoidId) return;
  const notes = state.notes || {};
  // The pending roster counts too, so the alert comes minutes before teams are split.
  const everyone = [...(match.order || []), ...(match.chaos || []), ...(match.roster || [])].filter((p) => p.profileId && p.profileId !== state.player?.id);
  const tagged = (tags) => everyone.filter((p) => tags.some((t) => notes[p.profileId]?.tags?.includes(t)));
  const avoid = tagged(["avoid"]);
  const friends = tagged(["friend", "good"]).filter((p) => !avoid.includes(p));
  const full = match.order?.length + match.chaos?.length >= 10;
  if (!avoid.length && !friends.length) {
    // Only finished loading counts as checked; a lobby still filling in gets another look.
    if (state.lobby?.kind !== "live" || full) lastAvoidId = match.id;
    return;
  }
  // A pending roster alerts once; the split teams do not alert again.
  lastAvoidId = match.id;
  if (state.lobby?.kind === "last" || !Notification.isSupported()) return;
  const streamer = Boolean(state.settings?.streamer);
  const you = [...(match.order || []), ...(match.chaos || [])].find((p) => p.profileId === state.player?.id);
  const side = (p) => (you && p.team != null ? (p.team === you.team ? " (your team)" : " (enemy team)") : "");
  const list = (ps) => ps.map((p) => `${streamer ? "a player" : p.name || "a player"}${side(p)}`).join(", ");
  const send = (title, body) => {
    const note = keepNote(new Notification({ title, body, icon: existsSync(icon) ? icon : undefined }));
    note.on("click", focusMain);
    note.show();
  };
  if (avoid.length && state.settings?.avoidAlert !== false) {
    send("Player on your avoid list", `${list(avoid)} ${avoid.length > 1 ? "are" : "is"} in this lobby. Open the lobby for your note.`);
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isFocused()) mainWindow.flashFrame(true);
  }
  if (friends.length && state.settings?.friendAlert !== false) {
    send("Someone you tagged is in your lobby", `${list(friends)}: tagged friend or good.`);
  }
}

/**
 * Captures the screen the game is on, for reading names during ban phase.
 * That is the screen under the mouse; if the app itself covers it, the app
 * steps aside for a moment so the capture shows the game.
 */
async function captureScreen() {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const ours = [mainWindow, miniWindow].filter((w) => w && !w.isDestroyed() && w.isVisible() && !w.isMinimized());
  const covering = ours.filter((w) => screen.getDisplayMatching(w.getBounds()).id === display.id && w.isFocused());
  for (const w of covering) w.minimize();
  if (covering.length) await new Promise((r) => setTimeout(r, 450));
  try {
    const size = { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) };
    const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: size });
    const source = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
    if (!source || source.thumbnail.isEmpty()) return { ok: false, reason: "Windows did not return a screen picture." };
    return { ok: true, image: `data:image/png;base64,${source.thumbnail.toPNG().toString("base64")}` };
  } catch {
    return { ok: false, reason: "The screen could not be captured." };
  } finally {
    for (const w of covering) if (!w.isDestroyed()) w.restore();
  }
}

const BG_DIR = () => path.join(app.getPath("userData"), "backgrounds");

/** Your own background picture; a copy is kept with the app's data. */
async function pickBackground() {
  const owner = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const res = await dialog.showOpenDialog(owner, {
    title: "Choose a background picture",
    properties: ["openFile"],
    filters: [{ name: "Pictures", extensions: ["png", "jpg", "jpeg", "webp"] }],
  });
  if (res.canceled || !res.filePaths?.[0]) return { ok: false, canceled: true };
  const src = res.filePaths[0];
  if (statSync(src).size > 15 * 1024 * 1024) return { ok: false, reason: "Pick a picture under 15 MB." };
  const ext = path.extname(src).toLowerCase();
  await mkdir(BG_DIR(), { recursive: true });
  for (const old of readdirSync(BG_DIR())) await rm(path.join(BG_DIR(), old), { force: true });
  await copyFile(src, path.join(BG_DIR(), `background${ext}`));
  return { ok: true, name: path.basename(src).slice(0, 80) };
}

function backgroundFile() {
  try {
    const file = readdirSync(BG_DIR()).find((f) => f.startsWith("background."));
    return file ? path.join(BG_DIR(), file) : null;
  } catch {
    return null;
  }
}

/** Saves an export (match history CSV) where you choose. */
async function saveFile({ name, data, kind = "csv" }) {
  const owner = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const safe = String(name || "export.csv").replace(/[^a-z0-9._-]+/gi, "-").slice(0, 80);
  const res = await dialog.showSaveDialog(owner, {
    title: kind === "backup" ? "Save a backup" : "Export match history",
    defaultPath: path.join(app.getPath("documents"), safe),
    filters: kind === "backup" ? [{ name: "Smite 2 Tracker backup", extensions: ["json"] }] : [{ name: "CSV (Excel, Google Sheets)", extensions: ["csv"] }],
  });
  if (res.canceled || !res.filePath) return { ok: false, canceled: true };
  await writeFile(res.filePath, data, "utf8");
  return { ok: true, path: res.filePath };
}

/** Opens a backup file you pick. */
async function openBackup() {
  const owner = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const res = await dialog.showOpenDialog(owner, {
    title: "Restore from a backup",
    defaultPath: app.getPath("documents"),
    filters: [{ name: "Smite 2 Tracker backup", extensions: ["json"] }],
    properties: ["openFile"],
  });
  if (res.canceled || !res.filePaths?.[0]) return { ok: false, canceled: true };
  try {
    if (statSync(res.filePaths[0]).size > 50 * 1024 * 1024) return { ok: false, reason: "That file is too large to be a backup." };
    return { ok: true, data: JSON.parse(readFileSync(res.filePaths[0], "utf8")) };
  } catch {
    return { ok: false, reason: "That file could not be read as a backup." };
  }
}

/* ---------- a small log file for bug reports ---------- */

const LOG_FILE = () => path.join(app.getPath("userData"), "log.txt");
function logLine(...parts) {
  try {
    const file = LOG_FILE();
    if (existsSync(file) && statSync(file).size > 512 * 1024) renameSync(file, `${file}.old`);
    const text = parts.map((p) => (p instanceof Error ? p.stack || p.message : typeof p === "string" ? p : JSON.stringify(p))).join(" ");
    appendFileSync(file, `${new Date().toISOString()} ${text.slice(0, 2000)}\n`);
  } catch {
    /* logging never breaks the app */
  }
}
function startLog() {
  logLine(`started ${NAME} ${RELEASE} on ${process.platform} ${process.getSystemVersion?.() || ""}, Electron ${process.versions.electron}`);
  for (const level of ["error", "warn"]) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      logLine(`[${level}]`, ...args);
      original(...args);
    };
  }
  process.on("uncaughtException", (e) => logLine("[crash]", e));
  process.on("unhandledRejection", (e) => logLine("[unhandled]", e instanceof Error ? e : String(e)));
}

function openDataFolder(which = "folder") {
  const dir = app.getPath("userData");
  if (which === "log" && existsSync(LOG_FILE())) shell.showItemInFolder(LOG_FILE());
  else shell.openPath(dir);
  return { ok: true };
}

/** Larger screens get a larger interface, so the one-screen lobby is not mostly empty space. */
function fitZoom() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const [w, h] = mainWindow.getContentSize();
  let factor = Number(uiScale);
  if (!Number.isFinite(factor) || factor <= 0) {
    factor = Math.min(w / 1600, h / 900);
    factor = Math.max(1, Math.min(1.75, Math.floor(factor * 20) / 20));
  }
  if (Math.abs(mainWindow.webContents.getZoomFactor() - factor) > 0.01) mainWindow.webContents.setZoomFactor(factor);
}

async function createMini() {
  const placed = boundsFor("mini");
  miniWindow = new BrowserWindow({
    width: placed?.width || 440,
    height: placed?.height || 640,
    ...(placed ? { x: placed.x, y: placed.y } : {}),
    minWidth: 340,
    minHeight: 360,
    alwaysOnTop: true,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#0a0d14",
    title: `${NAME} · Mini`,
    icon: existsSync(icon) ? icon : undefined,
    webPreferences: { contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  rememberBounds("mini", miniWindow);
  // Stays above full-screen-windowed games too.
  miniWindow.setAlwaysOnTop(true, "screen-saver");
  lockDown(miniWindow);
  miniWindow.on("closed", () => {
    miniWindow = null;
    updateBackground();
  });
  for (const event of ["minimize", "restore", "show", "hide"]) miniWindow.on(event, updateBackground);
  miniWindow.once("ready-to-show", () => {
    if (!miniWindow || miniWindow.isDestroyed()) return;
    applyMiniLook(scout?.state.settings);
    miniWindow.showInactive();
  });
  clickThrough = false;
  await miniWindow.loadURL("app://mini/index.html#mini");
}

function updateBackground() {
  const mainUp = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized();
  const miniUp = miniWindow && !miniWindow.isDestroyed() && miniWindow.isVisible() && !miniWindow.isMinimized();
  // In the tray the app is there to catch the next match, so it keeps the normal pace.
  const inTray = trayMode && mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible();
  scout?.setBackground(!mainUp && !miniUp && !inTray);
}

const SHOTS_DIR = () => path.join(app.getPath("pictures"), NAME);

/** Saved cards from before the rename move to Pictures › Smite 2 Tracker. */
function moveOldShots() {
  try {
    const old = path.join(app.getPath("pictures"), OLD_NAME);
    if (existsSync(old) && !existsSync(SHOTS_DIR())) renameSync(old, SHOTS_DIR());
  } catch {
    // Left where it is if Windows will not move it.
  }
}

/** Copies a part of the window (the session card) to the clipboard and saves it as a PNG. */
async function capture({ x, y, width, height, name } = {}) {
  if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, reason: "The window is closed." };
  const nums = [x, y, width, height].map(Number);
  if (nums.some((n) => !Number.isFinite(n)) || nums[2] < 10 || nums[3] < 10) return { ok: false, reason: "Nothing to capture." };
  const z = mainWindow.webContents.getZoomFactor();
  const rect = { x: Math.max(0, Math.round(nums[0] * z)), y: Math.max(0, Math.round(nums[1] * z)), width: Math.round(nums[2] * z), height: Math.round(nums[3] * z) };
  const image = await mainWindow.webContents.capturePage(rect);
  if (image.isEmpty()) return { ok: false, reason: "The capture came back empty." };
  const png = image.toPNG();
  const copied = await copyImage(png);
  const safe = String(name || "session").replace(/[^a-z0-9-]+/gi, "-").slice(0, 60) || "session";
  const dir = SHOTS_DIR();
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${safe}.png`);
  await writeFile(file, png);
  return { ok: true, copied, path: file };
}

/** Electron 45 moved the clipboard to the async ClipboardItem API; older builds had writeImage. */
async function copyImage(png) {
  try {
    if (typeof clipboard.write === "function" && typeof ClipboardItem === "function") {
      await clipboard.write([new ClipboardItem({ "image/png": new Blob([png], { type: "image/png" }) })]);
      return true;
    }
    if (typeof clipboard.writeImage === "function") {
      const { nativeImage } = await import("electron");
      clipboard.writeImage(nativeImage.createFromBuffer(png));
      return true;
    }
  } catch {
    // Saving the file still works without the clipboard.
  }
  return false;
}

/** Opens Explorer on a saved card. Only files the app saved itself. */
async function reveal(file) {
  const dir = SHOTS_DIR();
  const target = path.resolve(String(file || ""));
  if (!target.startsWith(dir + path.sep) || !existsSync(target)) return { ok: false };
  shell.showItemInFolder(target);
  return { ok: true };
}

/** Desktop shortcut for people who skipped it in the installer. */
const DESKTOP_LINK = () => path.join(app.getPath("desktop"), `${NAME}.lnk`);
const OLD_DESKTOP_LINK = () => path.join(app.getPath("desktop"), `${OLD_NAME}.lnk`);
const shortcutIcon = () => (existsSync(icon) ? icon : process.execPath);

function shortcutDetails() {
  return {
    target: process.execPath,
    cwd: path.dirname(process.execPath),
    icon: shortcutIcon(),
    iconIndex: 0,
    appUserModelId: APP_ID,
    description: NAME,
  };
}

async function addShortcut() {
  if (process.platform !== "win32" || !app.isPackaged) return { ok: false, reason: "Only the installed Windows app can add a shortcut." };
  const link = DESKTOP_LINK();
  const made = shell.writeShortcutLink(link, existsSync(link) ? "replace" : "create", shortcutDetails());
  return made ? { ok: true } : { ok: false, reason: "Windows did not create the shortcut." };
}

/**
 * Shortcuts made by the 1.12 to 1.14 installers could show a blank icon.
 * On start, rewrite our own desktop shortcut if its icon or target is off.
 * Only the desktop shortcut this app made is touched. A "Smite 2 Lobby"
 * shortcut from before the rename becomes "Smite 2 Tracker".
 */
function repairShortcut() {
  if (process.platform !== "win32" || !app.isPackaged) return;
  try {
    const link = DESKTOP_LINK();
    const old = OLD_DESKTOP_LINK();
    if (existsSync(old)) {
      if (!existsSync(link)) shell.writeShortcutLink(link, "create", shortcutDetails());
      rmSync(old, { force: true });
    }
    if (!existsSync(link)) return;
    const now = shell.readShortcutLink(link);
    const want = shortcutDetails();
    const same = (a, b) => path.resolve(String(a || "")).toLowerCase() === path.resolve(String(b || "")).toLowerCase();
    if (same(now.target, want.target) && same(now.icon, want.icon) && now.cwd) return;
    shell.writeShortcutLink(link, "replace", want);
  } catch {
    // A shortcut we cannot read is left alone.
  }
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
      // Windows plays its own sound unless the app plays one of its sounds instead.
      silent: (state.settings?.sound || "windows") !== "windows",
    });
    keepNote(note);
  note.on("click", focusMain);
    note.show();
  }
  playSound(state.settings?.sound);
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isFocused()) mainWindow.flashFrame(true);
}

/** Plays the chosen match-found sound in the main window (it keeps running while hidden). */
function playSound(name) {
  const sound = name || "windows";
  if (sound === "windows" || sound === "none") return { ok: true };
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : miniWindow && !miniWindow.isDestroyed() ? miniWindow : null;
  if (!win) return { ok: false };
  win.webContents.executeJavaScript(`window.__playMatchSound && window.__playMatchSound(${JSON.stringify(sound)})`).catch(() => {});
  return { ok: true };
}

const SOUND_DIR = () => path.join(app.getPath("userData"), "sounds");

/** Lets you pick your own sound file; a copy is kept with the app's data. */
async function pickSound() {
  const owner = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const res = await dialog.showOpenDialog(owner, {
    title: "Choose a match-found sound",
    properties: ["openFile"],
    filters: [{ name: "Sounds", extensions: ["mp3", "wav", "ogg", "m4a"] }],
  });
  if (res.canceled || !res.filePaths?.[0]) return { ok: false, canceled: true };
  const src = res.filePaths[0];
  if (statSync(src).size > 5 * 1024 * 1024) return { ok: false, reason: "Pick a sound under 5 MB." };
  const ext = path.extname(src).toLowerCase();
  await mkdir(SOUND_DIR(), { recursive: true });
  for (const old of readdirSync(SOUND_DIR())) await rm(path.join(SOUND_DIR(), old), { force: true });
  await copyFile(src, path.join(SOUND_DIR(), `match${ext}`));
  return { ok: true, name: path.basename(src).slice(0, 80) };
}

function customSoundFile() {
  try {
    const file = readdirSync(SOUND_DIR()).find((f) => f.startsWith("match."));
    return file ? path.join(SOUND_DIR(), file) : null;
  } catch {
    return null;
  }
}

/** A Windows notification once per losing run, if the setting is on. */
function watchForStreak(state) {
  const limit = Number(state.settings?.streakAlert);
  const streak = state.streak;
  if (!limit || !streak || streak.won || streak.count < limit || !streak.lastId || streak.lastId === lastStreakId) return;
  lastStreakId = streak.lastId;
  if (!Notification.isSupported()) return;
  const note = new Notification({
    title: `${streak.count} losses in a row`,
    body: "Good moment for a short break. Stretch, grab some water, and queue again fresh.",
    icon: existsSync(icon) ? icon : undefined,
    silent: true,
  });
  keepNote(note);
  note.on("click", focusMain);
  note.show();
}

/** A new rank tier or a new season peak (Settings › Notifications). */
function watchForMilestone(state) {
  const m = state.milestone;
  if (lastMilestoneId === undefined) {
    // What was saved from before this start is old news.
    lastMilestoneId = m?.id || null;
    return;
  }
  if (!m?.id || m.id === lastMilestoneId) return;
  lastMilestoneId = m.id;
  if (state.settings?.srAlert === false || !Notification.isSupported()) return;
  if (m.kind === "peak") {
    const day = new Date().toDateString();
    if (lastPeakDay === day) return;
    lastPeakDay = day;
  }
  const note = keepNote(new Notification({ title: m.title, body: m.body, icon: existsSync(icon) ? icon : undefined }));
  note.on("click", focusMain);
  note.show();
}

/** The evening summary (Settings › Notifications): checked once a minute. */
function checkDailySummary() {
  const summary = scout?.dailySummary();
  if (!summary || !Notification.isSupported()) return;
  const note = keepNote(new Notification({ title: summary.title, body: summary.body, icon: existsSync(icon) ? icon : undefined }));
  note.on("click", () => {
    focusMain();
    command({ tab: "matches" });
  });
  note.show();
}

/** Start with Windows (in the tray) and the tray icon itself. */
function applyStartup(settings) {
  const on = Boolean(settings?.startWithWindows);
  if (process.platform === "win32" && app.isPackaged) {
    // Written once per start, so the entry always points at this exe
    // (the exe was renamed in 1.17), and again whenever the setting changes.
    if (loginItem !== on) app.setLoginItemSettings({ openAtLogin: on, args: ["--tray"] });
    loginItem = on;
  }
  if (on && !tray) {
    try {
      // Windows takes the .ico; other systems need a PNG.
      const png = path.join(here, "../build/icon.png");
      tray = new Tray(process.platform === "win32" || !existsSync(png) ? icon : png);
    } catch {
      // No tray on this system: keep the normal window behaviour.
      trayMode = false;
      return;
    }
    tray.setToolTip(NAME);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: `Open ${NAME}`, click: focusMain },
        { label: "Mini window", click: () => toggleMini() },
        { type: "separator" },
        {
          label: "Quit",
          click: () => {
            quitting = true;
            app.quit();
          },
        },
      ]),
    );
    tray.on("click", focusMain);
  }
  trayMode = on && Boolean(tray);
  if (!on && tray) {
    tray.destroy();
    tray = null;
    // Without the tray a hidden window would be unreachable.
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) focusMain();
  }
}

function installAppProtocol() {
  protocol.handle("app", async (request) => {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname);
    if (pathname === "/bg/custom") {
      const file = backgroundFile();
      if (!file) return new Response("No background chosen.", { status: 404 });
      return net.fetch(pathToFileURL(file).toString());
    }
    if (pathname === "/sounds/match") {
      const file = customSoundFile();
      if (!file) return new Response("No sound chosen.", { status: 404 });
      return net.fetch(pathToFileURL(file).toString());
    }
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
    if (!file.startsWith(root + path.sep) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(root, "index.html");
    if (!existsSync(file)) return new Response("The app files are missing.", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}
