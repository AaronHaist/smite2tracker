import { readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Small cache kept in memory and on disk, so the app opens with the last
 * profile, match list and boards already on screen while fresh data loads.
 */
export class Store {
  constructor(file = null, { maxMatches = 300 } = {}) {
    this.file = file;
    this.maxMatches = maxMatches;
    this.data = { profiles: {}, matches: {}, searches: {}, state: null };
    this.saving = null;
    this.dirty = false;
    if (file) {
      try {
        const loaded = JSON.parse(readFileSync(file, "utf8"));
        if (loaded && typeof loaded === "object") this.data = { ...this.data, ...loaded };
      } catch {
        /* first run, or the cache was unreadable */
      }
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

  trim() {
    const entries = Object.entries(this.data.matches);
    if (entries.length <= this.maxMatches) return;
    entries.sort((a, b) => b[1].at - a[1].at);
    this.data.matches = Object.fromEntries(entries.slice(0, this.maxMatches));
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
        const temp = `${this.file}.tmp`;
        await writeFile(temp, JSON.stringify(this.data));
        await rename(temp, this.file);
      } catch {
        /* the cache is only a speed-up */
      }
    });
  }
}
