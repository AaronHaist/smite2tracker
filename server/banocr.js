/**
 * 1.19: reads player names from a ban-phase screenshot, on this PC only.
 * Uses tesseract.js with the English model that ships inside the app, so no
 * image and no download ever leaves the machine.
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fold, matchGod } from "./gods.js";

const require = createRequire(import.meta.url);

/** Words on a ban screen that are never player names. */
const UI_WORDS = new Set(
  [
    "ban", "bans", "banned", "banning", "pick", "picks", "picking", "lock", "locked", "lockin", "in", "select", "selecting",
    "order", "chaos", "your", "team", "enemy", "enemies", "conquest", "ranked", "joust", "duel", "arena", "assault", "casual",
    "solo", "jungle", "mid", "middle", "carry", "adc", "support", "role", "roles", "god", "gods", "aspect", "skin", "skins",
    "level", "lvl", "mastery", "random", "ready", "waiting", "phase", "time", "remaining", "seconds", "vs", "the", "and",
    "you", "player", "players", "party", "chat", "all", "trade", "swap", "request", "accept", "decline", "cancel", "confirm",
    "loadout", "build", "items", "item", "relic", "recommended", "voice", "settings", "store", "back", "esc", "tab", "show",
    "hide", "first", "second", "third", "fourth", "fifth", "season", "division", "rank", "unranked", "bronze", "silver",
    "gold", "platinum", "diamond", "obsidian", "master", "masters", "grandmaster", "deity", "demigod", "pts", "sr", "mmr",
    "hovering", "hover", "favorite", "favorites", "owned", "free", "rotation", "trial", "unknown", "none",
  ].map((w) => w.toLowerCase()),
);

function isNameLike(text) {
  const value = text.trim();
  if (value.length < 3 || value.length > 24) return false;
  if (!/[a-z]/i.test(value)) return false;
  // Mostly letters, digits, spaces and the few symbols gamertags use.
  const odd = value.replace(/[\p{L}\p{N} _.\-'[\]]/gu, "");
  if (odd.length > 1) return false;
  if (/^\d+([:.]\d+)?\s*(s|sec|%)?$/i.test(value)) return false;
  const words = value.split(/\s+/);
  if (words.length > 3) return false;
  // A UI word or a god's name anywhere means a label line ("Solo · Anubis"), not a player.
  if (words.some((w) => UI_WORDS.has(fold(w)) || matchGod(w)?.distance === 0)) return false;
  const god = matchGod(value);
  if (god && god.distance === 0) return false;
  return true;
}

/** "[CLAN] Name" -> "Name"; trims stray edge symbols the reader adds. */
export function cleanName(text) {
  return String(text || "")
    .replace(/^\s*[[({<][^\])}>]{1,6}[\])}>]\s*/, "")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}_]+$/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Groups read words into names and splits them into the left and right half
 * of the screen. `words` are { text, conf, left, top, width, height }.
 */
export function namesFromWords(words, width) {
  const usable = (words || []).filter((w) => w?.text?.trim() && w.conf >= 50);
  const sorted = [...usable].sort((a, b) => a.top - b.top || a.left - b.left);
  const lines = [];
  for (const word of sorted) {
    const cy = word.top + word.height / 2;
    const line = lines.find((l) => Math.abs(l.cy - cy) <= Math.max(8, word.height * 0.5));
    if (line) line.words.push(word);
    else lines.push({ cy, words: [word] });
  }
  const cells = [];
  for (const line of lines) {
    const row = [...line.words].sort((a, b) => a.left - b.left);
    let group = [row[0]];
    const flush = () => {
      const text = cleanName(group.map((w) => w.text).join(" "));
      const left = Math.min(...group.map((w) => w.left));
      const right = Math.max(...group.map((w) => w.left + w.width));
      const conf = group.reduce((a, w) => a + w.conf, 0) / group.length;
      cells.push({ text, conf, left, right, top: Math.min(...group.map((w) => w.top)), cx: (left + right) / 2 });
    };
    for (let i = 1; i < row.length; i++) {
      const prev = group[group.length - 1];
      const gap = row[i].left - (prev.left + prev.width);
      if (gap > Math.max(14, prev.height * 0.9)) {
        flush();
        group = [row[i]];
      } else group.push(row[i]);
    }
    flush();
  }
  const mid = (width || Math.max(1, ...cells.map((c) => c.right))) / 2;
  const seen = new Set();
  const left = [];
  const right = [];
  for (const c of cells.sort((a, b) => a.top - b.top)) {
    if (!isNameLike(c.text) || c.conf < 60) continue;
    const id = c.text.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    (c.cx < mid ? left : right).push({ name: c.text, conf: Math.round(c.conf) });
  }
  return { left: left.slice(0, 8), right: right.slice(0, 8) };
}

/** Which side looks like the enemy team: the one without your (or your duo's) name. */
export function pickEnemySide(sides, ownNames = []) {
  const own = ownNames.map(fold).filter((n) => n.length >= 3);
  // Short names must match exactly: "Ace" should not claim the enemy "Spacecat".
  const same = (read, n) => {
    const r = fold(read);
    if (r === n) return true;
    if (r.length < 5 || n.length < 5) return false;
    return r.includes(n) || n.includes(r);
  };
  const has = (list) => list.some((p) => own.some((n) => same(p.name, n)));
  const inLeft = has(sides.left || []);
  const inRight = has(sides.right || []);
  if (inLeft && !inRight) return "right";
  if (inRight && !inLeft) return "left";
  return null;
}

let worker = null;
let workerReady = null;
let idleTimer = null;

function langPath() {
  const pkg = require.resolve("@tesseract.js-data/eng/package.json");
  return path.join(path.dirname(pkg), "4.0.0_best_int");
}

async function getWorker() {
  if (worker) return worker;
  if (!workerReady) {
    const { createWorker } = await import("tesseract.js");
    workerReady = createWorker("eng", 1, { langPath: langPath(), gzip: true, cacheMethod: "none" })
      .then((w) => {
        worker = w;
        return w;
      })
      .catch((e) => {
        workerReady = null;
        throw e;
      });
  }
  return workerReady;
}

/** The reader takes ~40 MB; let it go after two quiet minutes. */
function scheduleIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    const w = worker;
    worker = null;
    workerReady = null;
    w?.terminate().catch(() => {});
  }, 120_000);
  idleTimer.unref?.();
}

function wordsFrom(data) {
  const out = [];
  for (const block of data?.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        for (const w of line.words || []) {
          const b = w.bbox || {};
          out.push({ text: w.text, conf: w.confidence, left: b.x0, top: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 });
        }
      }
    }
  }
  return out;
}

/** Words on a prepared PNG, with the bundled reader. Used by the scoreboard backup too. */
export async function readWords(buffer) {
  const w = await getWorker();
  try {
    await w.setParameters({ tessedit_pageseg_mode: "11" });
    const { data } = await w.recognize(buffer, {}, { blocks: true, text: false });
    return wordsFrom(data);
  } finally {
    scheduleIdle();
  }
}

/**
 * Reads a prepared PNG (the window already made it grayscale, dark text on
 * light, and large enough). `width` is the image width for the left/right split.
 */
export async function readBanScreen(buffer, { width, ownNames = [] } = {}) {
  if (!buffer?.length) return { ok: false, reason: "No image was attached." };
  if (buffer.length > 20_000_000) return { ok: false, reason: "That image is too large." };
  try {
    const w = await getWorker();
    await w.setParameters({ tessedit_pageseg_mode: "11" });
    const { data } = await w.recognize(buffer, {}, { blocks: true, text: false });
    scheduleIdle();
    const sides = namesFromWords(wordsFrom(data), width);
    const enemy = pickEnemySide(sides, ownNames);
    const count = sides.left.length + sides.right.length;
    return { ok: true, ...sides, enemy, reason: count ? null : "No names could be read. Try a sharper screenshot of the ban screen." };
  } catch {
    scheduleIdle();
    return { ok: false, reason: "The screenshot could not be read." };
  }
}
