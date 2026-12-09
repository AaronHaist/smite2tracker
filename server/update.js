import { createHash } from "node:crypto";
import { closeSync, createReadStream, createWriteStream, openSync, readSync } from "node:fs";
import { copyFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { RELEASE } from "./release.js";

const REPO = "AaronHaist/smite2tracker";

export function compareSemver(left, right) {
  const a = String(left || "").replace(/^v/, "").split(".").map((part) => Number(part) || 0);
  const b = String(right || "").replace(/^v/, "").split(".").map((part) => Number(part) || 0);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] > b[i]) return 1;
    if (a[i] < b[i]) return -1;
  }
  return 0;
}

/** Set by the app when it runs from the installer's Programs folder. */
function isInstalled() {
  return process.env.SMITE2_INSTALLED === "1";
}

export function installedExe() {
  if (process.env.PORTABLE_EXECUTABLE_FILE) return process.env.PORTABLE_EXECUTABLE_FILE;
  // Smite2Lobby.exe is the name before the 1.17 rename.
  if (["smite2tracker.exe", "smite2lobby.exe"].includes(path.basename(process.execPath).toLowerCase())) return process.execPath;
  return null;
}

function appVersion() {
  return RELEASE;
}

export function chooseRelease(releases, current, { beta = false } = {}) {
  let best = null;
  for (const release of releases || []) {
    if (release.draft || (release.prerelease && !beta)) continue;
    const latest = String(release.tag_name || "").replace(/^v/, "");
    if (!/^\d+\.\d+(\.\d+)?$/.test(latest)) continue;
    const asset = (release.assets || []).find((item) => item.name === "Smite2Tracker.exe")
      || (release.assets || []).find((item) => item.name === "Smite2Lobby.exe")
      || (release.assets || []).find((item) => String(item.name || "").toLowerCase().endsWith(".exe"));
    if (!asset) continue;
    const published = Date.parse(release.published_at || "") || 0;
    const newer = !best || compareSemver(latest, best.latest) > 0;
    const sameButLater = best && compareSemver(latest, best.latest) === 0 && published > best.published;
    if (newer || sameButLater) {
      const digest = /^sha256:([0-9a-f]{64}|[0-9a-f]+)$/i.exec(String(asset.digest || ""));
      best = { latest, download: asset.browser_download_url, page: release.html_url, published, sha256: digest ? digest[1].toLowerCase() : null, notes: String(release.body || "").slice(0, 4000) };
    }
  }
  if (!best) return { latest: null, available: false, download: null, page: null };
  return { ...best, available: compareSemver(best.latest, current) > 0 };
}

let betaChannel = false;
/** Settings → "Get test versions early": pre-releases count as updates. */
export function setBetaChannel(on) {
  betaChannel = Boolean(on);
}

// GitHub allows 60 unsigned API calls an hour: one check a minute at most, whoever asks.
let lastCheck = null;

export async function checkForUpdate({ fresh = false } = {}) {
  if (!fresh && lastCheck && Date.now() - lastCheck.at < 60_000 && lastCheck.beta === betaChannel) return lastCheck.value;
  const value = await checkForUpdateNow();
  lastCheck = { at: Date.now(), beta: betaChannel, value };
  return value;
}

async function checkForUpdateNow() {
  const current = await appVersion();
  const canApply = isInstalled() || Boolean(installedExe());
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=20`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "Smite2Tracker" },
    });
    if (!response.ok) return { ok: true, current, available: false, canApply };
    const chosen = chooseRelease(await response.json(), current, { beta: betaChannel });
    return { ok: true, current, canApply, ...chosen };
  } catch {
    return { ok: true, current, available: false, canApply };
  }
}

let applying = false;

export function isWindowsExe(file) {
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(2);
    const n = readSync(fd, buf, 0, 2, 0);
    return n === 2 && buf.toString("ascii") === "MZ";
  } finally {
    closeSync(fd);
  }
}

export async function stageReplacement(next, target) {
  const previous = `${target}.previous`;
  await rm(previous, { force: true });
  await rename(target, previous);
  try {
    await copyFile(next, target);
    const [got, want] = await Promise.all([stat(target), stat(next)]);
    if (got.size !== want.size || !isWindowsExe(target)) {
      throw new Error("The new exe did not replace the old one.");
    }
  } catch (error) {
    await rm(target, { force: true }).catch(() => {});
    await rename(previous, target).catch(() => {});
    throw error;
  }
  return previous;
}

export function swapScript(next, target) {
  const from = String(next).replace(/"/g, '""');
  const to = String(target).replace(/"/g, '""');
  return [
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    'Set sh = CreateObject("WScript.Shell")',
    "WScript.Sleep 3000",
    "On Error Resume Next",
    "For i = 1 To 40",
    `  fso.CopyFile "${from}", "${to}", True`,
    `  If Err.Number = 0 And fso.FileExists("${to}") Then`,
    `    If fso.GetFile("${to}").Size = fso.GetFile("${from}").Size Then Exit For`,
    "  End If",
    "  Err.Clear",
    "  WScript.Sleep 500",
    "Next",
    `If fso.FileExists("${to}") And fso.FileExists("${from}") Then`,
    `  If fso.GetFile("${to}").Size = fso.GetFile("${from}").Size Then`,
    `    sh.Run """${to}""", 1, False`,
    "  End If",
    "End If",
    "",
  ].join("\r\n");
}

function launch(file) {
  const child = spawn(file, [], { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
}

export function installerArgs() {
  // One-click installer: silent, keep user data, start the app when done.
  return ["/S", "--updated", "--force-run"];
}

async function download(info, file) {
  const response = await fetch(info.download, { headers: { "user-agent": "Smite2Tracker" } });
  if (!response.ok || !response.body) return "The new release did not download.";
  await pipeline(response.body, createWriteStream(file));
  const downloaded = await stat(file);
  if (downloaded.size < 1_000_000 || !isWindowsExe(file)) return "The download was not the app.";
  // GitHub lists a sha256 for each release file: a download that does not match is never run.
  if (info.sha256 && (await sha256Of(file)) !== info.sha256) {
    await rm(file, { force: true }).catch(() => {});
    return "The download did not match the release (checksum). Try again later.";
  }
  return null;
}

export async function sha256Of(file) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}

/** One exact release (for going back to the last version that worked). */
export function releaseFor(releases, version) {
  const want = String(version || "");
  const release = (releases || []).find((r) => !r.draft && String(r.tag_name || "").replace(/^v/, "") === want);
  if (!release) return null;
  const asset = (release.assets || []).find((item) => item.name === "Smite2Tracker.exe") || (release.assets || []).find((item) => String(item.name || "").toLowerCase().endsWith(".exe"));
  if (!asset) return null;
  const digest = /^sha256:([0-9a-f]+)$/i.exec(String(asset.digest || ""));
  return { latest: want, download: asset.browser_download_url, page: release.html_url, sha256: digest ? digest[1].toLowerCase() : null };
}

/** Installs an earlier release over this one, then quits so the installer can run. */
export async function rollbackTo(version) {
  if (applying) return { ok: true };
  if (!isInstalled()) return { ok: false, reason: "Only the installed app can go back a version." };
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=50`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "Smite2Tracker" },
    });
    const info = response.ok ? releaseFor(await response.json(), version) : null;
    if (!info) return { ok: false, reason: `Release ${version} was not found.` };
    applying = true;
    const setup = path.join(tmpdir(), `Smite2Tracker-Setup-${version}.exe`);
    const problem = await download(info, setup);
    if (problem) {
      applying = false;
      return { ok: false, reason: problem };
    }
    const child = spawn(setup, installerArgs(), { detached: true, stdio: "ignore", windowsHide: true });
    child.unref();
    setTimeout(() => process.exit(0), 600);
    return { ok: true, version };
  } catch {
    applying = false;
    return { ok: false, reason: "Going back did not work. Download it from the releases page instead." };
  }
}

export async function applyUpdate() {
  if (applying) return { ok: true };
  if (isInstalled()) {
    const info = await checkForUpdate({ fresh: true });
    if (!info.available || !info.download) return { ok: false, emptyReason: "This is the newest release." };
    applying = true;
    const setup = path.join(tmpdir(), `Smite2Tracker-Setup-${info.latest}.exe`);
    try {
      const problem = await download(info, setup);
      if (problem) {
        applying = false;
        return { ok: false, emptyReason: problem };
      }
      const child = spawn(setup, installerArgs(), { detached: true, stdio: "ignore", windowsHide: true });
      child.unref();
      setTimeout(() => process.exit(0), 600);
      return { ok: true, latest: info.latest };
    } catch {
      applying = false;
      return { ok: false, emptyReason: "The update did not install." };
    }
  }
  const target = installedExe();
  if (!target) {
    return { ok: false, emptyReason: "Updates install from the downloaded Smite2Tracker.exe." };
  }
  const info = await checkForUpdate({ fresh: true });
  if (!info.available || !info.download) return { ok: false, emptyReason: "This is the newest release." };
  applying = true;
  const next = path.join(tmpdir(), "Smite2Tracker-update.exe");
  try {
    const problem = await download(info, next);
    if (problem) {
      applying = false;
      return { ok: false, emptyReason: problem };
    }
    if (process.platform === "win32") {
      try {
        await stageReplacement(next, target);
        launch(target);
      } catch {
        const script = path.join(tmpdir(), "smite2tracker-update.vbs");
        await writeFile(script, `\ufeff${swapScript(next, target)}`, "utf16le");
        const helper = spawn("wscript.exe", ["//B", "//Nologo", script], {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
        });
        helper.unref();
      }
    } else {
      await stageReplacement(next, target);
      launch(target);
    }
    setTimeout(() => process.exit(0), 800);
    return { ok: true, latest: info.latest };
  } catch {
    applying = false;
    return { ok: false, emptyReason: "The update did not install." };
  }
}

/**
 * Sums release download counts. Every fetch of a release file counts,
 * including the app's own auto-updates, so this is downloads, not people.
 */
export function downloadStats(releases) {
  const list = [];
  for (const release of releases || []) {
    if (release.draft) continue;
    const count = (release.assets || []).reduce((sum, asset) => sum + (Number(asset.download_count) || 0), 0);
    list.push({
      tag: String(release.tag_name || "").replace(/^v/, ""),
      count,
      published: release.published_at || null,
    });
  }
  list.sort((a, b) => (Date.parse(b.published || "") || 0) - (Date.parse(a.published || "") || 0));
  const total = list.reduce((sum, item) => sum + item.count, 0);
  return { total, releases: list };
}

let statsCache = null;

export async function fetchDownloadStats({ maxAgeMs = 10 * 60_000 } = {}) {
  if (statsCache && Date.now() - statsCache.at < maxAgeMs) return statsCache.value;
  try {
    const all = [];
    for (let page = 1; page <= 5; page += 1) {
      const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100&page=${page}`, {
        headers: { accept: "application/vnd.github+json", "user-agent": "Smite2Tracker" },
      });
      if (!response.ok) {
        if (statsCache) return statsCache.value;
        return { ok: false, emptyReason: "GitHub did not answer. Try again in a few minutes." };
      }
      const batch = await response.json();
      all.push(...batch);
      if (batch.length < 100) break;
    }
    const value = { ok: true, checkedAt: new Date().toISOString(), ...downloadStats(all) };
    statsCache = { at: Date.now(), value };
    return value;
  } catch {
    if (statsCache) return statsCache.value;
    return { ok: false, emptyReason: "Download counts need an internet connection." };
  }
}
