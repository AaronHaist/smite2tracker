import { createWriteStream } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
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

export async function checkForUpdate() {
  const current = await appVersion();
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "Smite2Lobby" },
    });
    if (!response.ok) return { ok: true, current, available: false, canApply: Boolean(installedExe()) };
    const release = await response.json();
    const latest = String(release.tag_name || "").replace(/^v/, "");
    const asset = (release.assets || []).find((item) => item.name === "Smite2Lobby.exe")
      || (release.assets || []).find((item) => String(item.name || "").toLowerCase().endsWith(".exe"));
    const available = Boolean(asset) && compareSemver(latest, current) > 0;
    return {
      ok: true,
      current,
      latest,
      available,
      download: available ? asset.browser_download_url : null,
      page: release.html_url || `https://github.com/${REPO}/releases/latest`,
      canApply: Boolean(installedExe()),
    };
  } catch {
    return { ok: true, current, available: false, canApply: Boolean(installedExe()) };
  }
}

export async function applyUpdate() {
  const target = installedExe();
  if (!target) {
    return { ok: false, emptyReason: "Updates install from the downloaded Smite2Lobby.exe." };
  }
  const info = await checkForUpdate();
  if (!info.available || !info.download) return { ok: false, emptyReason: "This is the newest release." };
  const next = path.join(tmpdir(), "Smite2Lobby-update.exe");
  const response = await fetch(info.download, { headers: { "user-agent": "Smite2Lobby" } });
  if (!response.ok || !response.body) return { ok: false, emptyReason: "The new release did not download." };
  await pipeline(response.body, createWriteStream(next));
  const script = path.join(tmpdir(), "smite2lobby-update.cmd");
  const cmd = [
    "@echo off",
    "ping 127.0.0.1 -n 3 >nul",
    `copy /Y "${next}" "${target}"`,
    `start "" "${target}"`,
    `del "${next}"`,
    `del "%~f0"`,
    "",
  ].join("\r\n");
  await writeFile(script, cmd);
  const child = spawn("cmd.exe", ["/c", script], { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
  setTimeout(() => process.exit(0), 400);
  return { ok: true, latest: info.latest };
}
