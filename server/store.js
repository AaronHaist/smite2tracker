import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

const PROFILE_KEEP_MS = 24 * 3600 * 1000;
const SEARCH_KEEP_MS = 3600 * 1000;

function readJson(file) {
  try {
    const loaded = JSON.parse(readFileSync(file, "utf8"));
    return loaded && typeof loaded === "object" ? loaded : null;
  } catch {
    return null;
  }
}

/**
 * Kept in memory and on disk: the last profile, match list and boards (so the
 * app opens with them on screen), and also your notes, settings and saved
 * games. Because those last ones matter, every good save also leaves a
 * `.bak` copy, and a file that does not read falls back to that copy instead
 * of starting empty.
 */
export class Store {
  constructor(file = null, { maxMatches = 300, maxOwnMatches = 1000, now = () => Date.now() } = {}) {
    this.file = file;
    this.maxMatches = maxMatches;
    this.maxOwnMatches = maxOwnMatches;
    this.now = now;
    this.data = { profiles: {}, matches: {}, searches: {}, state: null };
    this.saving = null;
    this.dirty = false;
    this.ownId = null;
    this.recovered = false;
    if (file) {
      let loaded = readJson(file);
      if (!loaded && existsSync(`${file}.bak`)) {
        loaded = readJson(`${file}.bak`);
        if (loaded) {
          this.recovered = true;
          // Keep the unreadable file for a look later, without letting it block saves.
          try {
            if (existsSync(file)) renameSync(file, `${file}.broken`);
          } catch {
            /* left in place */
          }
        }
      }
      if (loaded) this.data = { ...this.data, ...loaded };
      this.prune();
    }
  }

  get(bucket, key) {
    return this.data[bucket]?.[key] || null;
  }

  put(bucket, key, value, at = Date.now()) {
    if (!this.data[bucket]) this.data[bucket] = {};
    this.data[bucket][key] = { at, value };
    if (bucket === "matches") this.trim();
    this.save();
    return value;
  }

  setState(state) {
    this.data.state = state;
    this.save();
  }

  /** Whose boards to keep longest: boards you played in are trimmed separately. */
  setOwner(id) {
    this.ownId = id || null;
  }

  trim() {
    const entries = Object.entries(this.data.matches || {});
    if (entries.length <= this.maxMatches) return;
    const mine = (e) => {
      const v = e[1]?.value;
      return Boolean(this.ownId && v && [...(v.order || []), ...(v.chaos || [])].some((p) => p.profileId === this.ownId));
    };
    const byNewest = (a, b) => b[1].at - a[1].at;
    const own = entries.filter(mine).sort(byNewest).slice(0, this.maxOwnMatches);
    const others = entries.filter((e) => !mine(e)).sort(byNewest).slice(0, this.maxMatches);
    this.data.matches = Object.fromEntries([...own, ...others]);
  }

  /** Other players' profiles and searches are only a speed-up: drop old ones. */
  prune() {
    const now = this.now();
    for (const [bucket, keep] of [["profiles", PROFILE_KEEP_MS], ["searches", SEARCH_KEEP_MS]]) {
      const list = this.data[bucket];
      if (!list) continue;
      for (const [key, entry] of Object.entries(list)) {
        if (!entry || !(now - entry.at < keep)) delete list[key];
      }
    }
    if (this.data.matches) this.trim();
  }

  save() {
    if (!this.file) return;
    this.dirty = true;
    if (this.saving) return;
    this.saving = new Promise((resolve) => setTimeout(resolve, 1500)).then(async () => {
      this.saving = null;
      if (!this.dirty) return;
      this.dirty = false;
      try {
        await mkdir(path.dirname(this.file), { recursive: true });
        this.saves = (this.saves || 0) + 1;
        if (this.saves % 40 === 0) this.prune();
        const temp = `${this.file}.tmp`;
        const text = JSON.stringify(this.data);
        await writeFile(temp, text);
        await rename(temp, this.file);
        // A backup from a known-good copy: on the first save of a run, then every 20th.
        if (this.saves % 20 === 1) await writeFile(`${this.file}.bak`, text).catch(() => {});
      } catch {
        this.dirty = true;
      }
    });
  }

  /** Writes now, without waiting. Called when the app quits or updates. */
  flush() {
    if (!this.file || !this.dirty) return;
    this.dirty = false;
    try {
      const temp = `${this.file}.tmp`;
      writeFileSync(temp, JSON.stringify(this.data));
      renameSync(temp, this.file);
    } catch {
      /* nothing more to try while quitting */
    }
  }
}
