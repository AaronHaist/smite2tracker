import test from "node:test";
import assert from "node:assert/strict";
import { chooseRelease, compareSemver, swapScript } from "./update.js";

test("1.4.0 treats a later exe release as an install", () => {
  const chosen = chooseRelease([
    { tag_name: "v2", assets: [{ name: "Smite2Lobby.exe", browser_download_url: "https://example.test/old" }] },
    { tag_name: "v1.4.0", assets: [{ name: "Smite2Lobby.exe", browser_download_url: "https://example.test/140" }] },
    { tag_name: "v1.5.0", html_url: "https://example.test/page", assets: [{ name: "Smite2Lobby.exe", browser_download_url: "https://example.test/150" }] },
  ], "1.4.0");
  assert.equal(chosen.available, true);
  assert.equal(chosen.latest, "1.5.0");
  assert.equal(chosen.download, "https://example.test/150");
  assert.equal(chooseRelease([{ tag_name: "v1.4.0", assets: [{ name: "Smite2Lobby.exe", browser_download_url: "x" }] }], "1.4.0").available, false);
});

test("the install script waits, then replaces the exe, with no console", () => {
  const script = swapScript("C:\\Temp\\Smite2Lobby-update.exe", "C:\\Users\\Aaron\\Desktop\\Smite2Lobby.exe");
  assert.match(script, /WScript\.Sleep 2000/);
  assert.match(script, /CopyFile "C:\\Temp\\Smite2Lobby-update.exe", "C:\\Users\\Aaron\\Desktop\\Smite2Lobby.exe", True/);
  assert.doesNotMatch(script, /ping|cmd\.exe|powershell/i);
});

test("a newer release sorts above the installed one", () => {
  assert.equal(compareSemver("1.3.0", "1.2.0"), 1);
  assert.equal(compareSemver("v1.2.0", "1.2.0"), 0);
  assert.equal(compareSemver("1.2.0", "1.10.0"), -1);
});
