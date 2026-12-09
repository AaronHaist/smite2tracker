import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chooseRelease, compareSemver, downloadStats, installerArgs, stageReplacement, swapScript } from "./update.js";
import { RELEASE } from "./release.js";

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

test("1.10 is newer than 1.09 and an older install is offered 1.05", () => {
  assert.equal(compareSemver("1.11", "1.10"), 1);
  assert.equal(compareSemver("1.10", "1.09"), 1);
  assert.equal(compareSemver("1.10", "1.5.0"), 1);
  assert.equal(compareSemver("1.09", "1.08"), 1);
  const chosen = chooseRelease([
    { tag_name: "v1.5.0", published_at: "2026-12-07T20:00:00Z", assets: [{ name: "Smite2Lobby.exe", browser_download_url: "https://example.test/150" }] },
    { tag_name: "v1.05", published_at: "2026-12-07T20:30:00Z", html_url: "https://example.test/page", assets: [{ name: "Smite2Lobby.exe", browser_download_url: "https://example.test/105" }] },
    { tag_name: "v1.4.0", published_at: "2026-12-07T19:00:00Z", assets: [{ name: "Smite2Lobby.exe", browser_download_url: "https://example.test/140" }] },
  ], "1.3.0");
  assert.equal(chosen.available, true);
  assert.equal(chosen.latest, "1.05");
  assert.equal(chosen.download, "https://example.test/105");
  assert.equal(compareSemver("1.05", "1.3.0"), 1);
  assert.equal(compareSemver("1.05", "1.4.0"), 1);
  assert.equal(compareSemver("1.06", "1.05"), 1);
  assert.equal(chooseRelease([
    { tag_name: "v1.05", published_at: "2026-12-07T20:30:00Z", assets: [{ name: "Smite2Lobby.exe", browser_download_url: "https://example.test/105" }] },
    { tag_name: "v1.06", published_at: "2026-12-07T21:00:00Z", assets: [{ name: "Smite2Lobby.exe", browser_download_url: "https://example.test/106" }] },
  ], "1.05").latest, "1.06");
  assert.equal(chooseRelease([{ tag_name: "v1.05", published_at: "2026-12-07T20:30:00Z", assets: [{ name: "Smite2Lobby.exe", browser_download_url: "https://example.test/105" }] }], "1.05").available, false);
});

test("the install script waits, then replaces the exe, with no console", () => {
  const script = swapScript("C:\\Temp\\Smite2Lobby-update.exe", "C:\\Users\\Aaron\\Desktop\\Smite2Lobby.exe");
  assert.match(script, /WScript\.Sleep 3000/);
  assert.match(script, /CopyFile "C:\\Temp\\Smite2Lobby-update.exe", "C:\\Users\\Aaron\\Desktop\\Smite2Lobby.exe", True/);
  assert.doesNotMatch(script, /ping|cmd\.exe|powershell|cscript/i);
});

test("replacement moves the old exe aside and writes the new one", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "s2-update-"));
  try {
    const target = path.join(dir, "Smite2Lobby.exe");
    const next = path.join(dir, "Smite2Lobby-update.exe");
    await writeFile(target, "MZold");
    await writeFile(next, "MZnew-exe");
    await stageReplacement(next, target);
    assert.equal(await readFile(target, "utf8"), "MZnew-exe");
    assert.equal(await readFile(`${target}.previous`, "utf8"), "MZold");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a newer release sorts above the installed one", () => {
  assert.equal(compareSemver("1.3.0", "1.2.0"), 1);
  assert.equal(compareSemver("v1.2.0", "1.2.0"), 0);
  assert.equal(compareSemver("1.2.0", "1.10.0"), -1);
});

test("an installed app updates by running the new installer silently and reopening", () => {
  assert.deepEqual(installerArgs(), ["/S", "--updated", "--force-run"]);
});

test("after the rename, Smite2Tracker.exe is preferred and old releases still count", () => {
  const both = chooseRelease([
    {
      tag_name: "v1.17",
      assets: [
        { name: "Smite2Lobby.exe", browser_download_url: "https://example.test/old-name" },
        { name: "Smite2Tracker.exe", browser_download_url: "https://example.test/new-name" },
      ],
    },
    { tag_name: "v1.16", assets: [{ name: "Smite2Lobby.exe", browser_download_url: "https://example.test/116" }] },
  ], "1.16");
  assert.equal(both.available, true);
  assert.equal(both.download, "https://example.test/new-name");
  const old = chooseRelease([{ tag_name: "v1.16", assets: [{ name: "Smite2Lobby.exe", browser_download_url: "https://example.test/116" }] }], "1.15");
  assert.equal(old.download, "https://example.test/116");
});

test("download stats add up every file of every release, newest first", () => {
  const stats = downloadStats([
    { tag_name: "v1.16", published_at: "2026-12-08T07:00:00Z", assets: [{ download_count: 2 }] },
    { tag_name: "v1.17", published_at: "2026-12-08T12:00:00Z", assets: [{ download_count: 3 }, { download_count: 4 }] },
    { tag_name: "v1.18", draft: true, assets: [{ download_count: 9 }] },
    { tag_name: "v1", published_at: "2026-12-07T18:00:00Z", assets: [] },
  ]);
  assert.equal(stats.total, 9);
  assert.deepEqual(stats.releases.map((r) => [r.tag, r.count]), [["1.17", 7], ["1.16", 2], ["1", 0]]);
});

test("the version shown in the app matches package.json, so updates are never offered in a loop", async () => {
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(RELEASE, pkg.shortVersion);
  const [major, minor] = pkg.shortVersion.split(".");
  assert.equal(pkg.version, `${major}.${minor[0]}.${minor.slice(1) || "0"}`);
  assert.equal(pkg.shortVersionWindows, `${pkg.version}.0`);
});

test("pre-releases are skipped unless the beta channel is on, and the sha256 digest is passed along", () => {
  const releases = [
    { tag_name: "v1.26", assets: [{ name: "Smite2Tracker.exe", browser_download_url: "https://example.test/126", digest: "sha256:abc" }] },
    { tag_name: "v1.27", prerelease: true, assets: [{ name: "Smite2Tracker.exe", browser_download_url: "https://example.test/127" }] },
  ];
  const stable = chooseRelease(releases, "1.25");
  assert.equal(stable.latest, "1.26");
  assert.equal(stable.sha256, "abc");
  assert.equal(chooseRelease(releases, "1.25", { beta: true }).latest, "1.27");
});
