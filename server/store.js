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

/** The big buckets each get their own file, so a change to the lobby or a note does not rewrite them. */
export const SPLIT_BUCKETS = ["matches", "history", "profiles"];
const MAIN = "main";
const groupOf = (bucket) => (SPLIT_BUCKETS.includes(bucket) ? bucket : MAIN);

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
    this.dirty = new Set();
    this.saves = {};
    this.ownId = null;
    this.recovered = false;
    if (file) {
      const main = this.readGroup(MAIN);
      if (main) this.data = { ...this.data, ...main };
      // Before 1.32 everything lived in the main file. Its big buckets move to their own files on the next save.
      const migrating = SPLIT_BUCKETS.some((b) => main && b in main && !existsSync(this.fileFor(b)));
      for (const bucket of SPLIT_BUCKETS) {
        const part = this.readGroup(bucket);
        if (part) this.data[bucket] = part;
      }
      if (migrating) for (const g of [MAIN, ...SPLIT_BUCKETS]) this.dirty.add(g);
      this.prune();
    }
  }

  fileFor(group) {
    return group === MAIN ? this.file : this.file.replace(/\.json$/i, "") + `.${group}.json`;
  }

  /** One file, falling back to its .bak copy when it does not read. */
  readGroup(group) {
    const file = this.fileFor(group);
    let loaded = existsSync(file) ? readJson(file) : null;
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
    return loaded;
  }

  /** What one file holds: the main file has everything but the big buckets. */
  payloadFor(group) {
    if (group !== MAIN) return this.data[group] || {};
    const out = {};
    for (const [key, value] of Object.entries(this.data)) if (!SPLIT_BUCKETS.includes(key)) out[key] = value;
    return out;
  }

  get(bucket, key) {
    return this.data[bucket]?.[key] || null;
  }

  put(bucket, key, value, at = Date.now()) {
    if (!this.data[bucket]) this.data[bucket] = {};
    this.data[bucket][key] = { at, value };
    if (bucket === "matches") this.trim();
    this.save(bucket);
    return value;
  }

  setState(state) {
    this.data.state = state;
    this.save("state");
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

  /**
   * Saves soon. `bucket` says what changed, so only its file is written; with
   * no bucket (a change made straight to `data`) every file is.
   */
  save(bucket = null) {
    if (!this.file) return;
    if (bucket) this.dirty.add(groupOf(bucket));
    else for (const g of [MAIN, ...SPLIT_BUCKETS]) this.dirty.add(g);
    if (this.saving) return;
    this.saving = new Promise((resolve) => setTimeout(resolve, 1500)).then(async () => {
      this.saving = null;
      const groups = [...this.dirty];
      this.dirty.clear();
      try {
        await mkdir(path.dirname(this.file), { recursive: true });
        this.count = (this.count || 0) + 1;
        if (this.count % 40 === 0) {
          this.prune();
          if (!groups.includes("profiles")) groups.push("profiles");
        }
        for (const group of groups) await this.writeGroup(group);
      } catch {
        for (const g of groups) this.dirty.add(g);
      }
    });
  }

  async writeGroup(group) {
    const file = this.fileFor(group);
    const temp = `${file}.tmp`;
    const text = JSON.stringify(this.payloadFor(group));
    await writeFile(temp, text);
    await rename(temp, file);
    // A backup from a known-good copy: on the first save of a run, then every 20th.
    this.saves[group] = (this.saves[group] || 0) + 1;
    if (this.saves[group] % 20 === 1) await writeFile(`${file}.bak`, text).catch(() => {});
  }

  /** Writes now, without waiting. Called when the app quits or updates. */
  flush() {
    if (!this.file || !this.dirty.size) return;
    const groups = [...this.dirty];
    this.dirty.clear();
    for (const group of groups) {
      try {
        const file = this.fileFor(group);
        const temp = `${file}.tmp`;
        writeFileSync(temp, JSON.stringify(this.payloadFor(group)));
        renameSync(temp, file);
      } catch {
        /* nothing more to try while quitting */
      }
    }
  }
}
