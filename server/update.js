import { createWriteStream } from "node:fs";
import { copyFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";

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

export function installedExe() {
  if (process.env.PORTABLE_EXECUTABLE_FILE) return process.env.PORTABLE_EXECUTABLE_FILE;
  if (path.basename(process.execPath).toLowerCase() === "smite2lobby.exe") return process.execPath;
  return null;
}

async function appVersion() {
  const pkg = path.join(path.dirname(fileURLToPath(import.meta.url)), "../package.json");
  const json = JSON.parse(await readFile(pkg, "utf8"));
  return json.version;
}

export function chooseRelease(releases, current) {
  let best = null;
  for (const release of releases || []) {
    const latest = String(release.tag_name || "").replace(/^v/, "");
    if (!/^\d+\.\d+\.\d+$/.test(latest)) continue;
    const asset = (release.assets || []).find((item) => item.name === "Smite2Lobby.exe")
      || (release.assets || []).find((item) => String(item.name || "").toLowerCase().endsWith(".exe"));
    if (!asset) continue;
    if (!best || compareSemver(latest, best.latest) > 0) {
      best = { latest, download: asset.browser_download_url, page: release.html_url };
    }
  }
  if (!best) return { latest: null, available: false, download: null, page: null };
  return { ...best, available: compareSemver(best.latest, current) > 0 };
}

export async function checkForUpdate() {
  const current = await appVersion();
  const canApply = Boolean(installedExe());
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=20`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "Smite2Lobby" },
    });
    if (!response.ok) return { ok: true, current, available: false, canApply };
    const chosen = chooseRelease(await response.json(), current);
    return { ok: true, current, canApply, ...chosen };
  } catch {
    return { ok: true, current, available: false, canApply };
  }
}

let applying = false;

export function swapScript(next, target) {
  const from = String(next).replace(/"/g, '""');
  const to = String(target).replace(/"/g, '""');
  return [
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    'Set sh = CreateObject("WScript.Shell")',
    "WScript.Sleep 2000",
    "On Error Resume Next",
    "For i = 1 To 30",
    `  fso.CopyFile "${from}", "${to}", True`,
    "  If Err.Number = 0 Then Exit For",
    "  Err.Clear",
    "  WScript.Sleep 500",
    "Next",
    `sh.Run """${to}""", 1, False`,
    "",
  ].join("\r\n");
}

export async function applyUpdate() {
  if (applying) return { ok: true };
  const target = installedExe();
  if (!target) {
    return { ok: false, emptyReason: "Updates install from the downloaded Smite2Lobby.exe." };
  }
  const info = await checkForUpdate();
  if (!info.available || !info.download) return { ok: false, emptyReason: "This is the newest release." };
  applying = true;
  const next = path.join(tmpdir(), "Smite2Lobby-update.exe");
  const response = await fetch(info.download, { headers: { "user-agent": "Smite2Lobby" } });
  if (!response.ok || !response.body) {
    applying = false;
    return { ok: false, emptyReason: "The new release did not download." };
  }
  await pipeline(response.body, createWriteStream(next));
  if (process.platform === "win32") {
    const script = path.join(tmpdir(), "smite2lobby-update.vbs");
    await writeFile(script, `\ufeff${swapScript(next, target)}`, "utf16le");
    const child = spawn("wscript.exe", ["//B", "//Nologo", script], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();
  } else {
    await copyFile(next, target);
    const child = spawn(target, [], { detached: true, stdio: "ignore" });
    child.unref();
  }
  setTimeout(() => process.exit(0), 400);
  return { ok: true, latest: info.latest };
}
