import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { matchGod } from "./gods.js";

const JUNK =
  /^(gold|damage|kda|wards|ward|level|order|chaos|victory|defeat|items|item|build|score|minions|assists|kills|deaths|xp|gpm|dpm|structure|healing|mitigated|fire|giant|phoenix|titan|tower)$/i;

function run(cmd, args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    const out = [];
    const err = [];
    child.stdout.on("data", (chunk) => out.push(chunk));
    child.stderr.on("data", (chunk) => err.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(Buffer.concat(err).toString() || `${cmd} failed`));
        return;
      }
      resolve(Buffer.concat(out));
    });
    if (input) child.stdin.end(input);
    else child.stdin.end();
  });
}

function isJunk(text) {
  const value = text.trim();
  if (!value || value.length < 2) return true;
  if (JUNK.test(value)) return true;
  if (/^[\d\s.,:/+\-–%|#]+$/.test(value)) return true;
  if (/^\d+\s*\/\s*\d+/.test(value)) return true;
  if (/^\d+(\.\d+)?\s*k$/i.test(value)) return true;
  return false;
}

function cleanPlayer(text) {
  const value = text.replace(/[|¦]/g, "").replace(/\s+/g, " ").trim();
  if (!value || value.length < 2 || value.length > 32) return "unknown";
  if (isJunk(value)) return "unknown";
  if (!/[a-z]/i.test(value)) return "unknown";
  return value;
}

export function cellsFromWords(words, width) {
  const usable = words.filter((word) => word.text && word.text.trim() && word.conf >= 45);
  const sorted = [...usable].sort((a, b) => a.top - b.top || a.left - b.left);
  const lines = [];
  for (const word of sorted) {
    const cy = word.top + word.height / 2;
    const last = lines[lines.length - 1];
    const limit = Math.max(12, word.height * 0.55);
    if (last && Math.abs(last.cy - cy) <= limit) {
      last.words.push(word);
      last.cy = last.words.reduce((sum, item) => sum + item.top + item.height / 2, 0) / last.words.length;
    } else {
      lines.push({ cy, words: [word] });
    }
  }

  const cells = [];
  for (const line of lines) {
    const row = [...line.words].sort((a, b) => a.left - b.left);
    let group = [row[0]];
    const flush = () => {
      const text = group.map((word) => word.text).join(" ").trim();
      const conf = group.reduce((sum, word) => sum + word.conf, 0) / group.length;
      const left = Math.min(...group.map((word) => word.left));
      const right = Math.max(...group.map((word) => word.left + word.width));
      const top = Math.min(...group.map((word) => word.top));
      cells.push({ text, conf, left, right, top, cx: (left + right) / 2 });
    };
    for (let i = 1; i < row.length; i++) {
      const prev = group[group.length - 1];
      const gap = row[i].left - (prev.left + prev.width);
      if (gap > Math.max(28, prev.height * 1.3)) {
        flush();
        group = [row[i]];
      } else {
        group.push(row[i]);
      }
    }
    flush();
  }

  const gap = Math.max(48, (width || 1000) * 0.055);
  const columns = [];
  for (const cell of [...cells].sort((a, b) => a.left - b.left)) {
    const column = [...columns].reverse().find((item) => cell.left <= item.right + gap);
    if (!column || cell.left > column.right + gap) {
      columns.push({ left: cell.left, right: cell.right, cells: [cell] });
    } else {
      column.cells.push(cell);
      column.left = Math.min(column.left, cell.left);
      column.right = Math.max(column.right, cell.right);
    }
  }
  columns.sort((a, b) => a.left - b.left);
  return columns;
}

export function pairColumn(cells) {
  const rows = cells.filter((cell) => !isJunk(cell.text)).sort((a, b) => a.top - b.top);
  const pairs = [];
  for (let i = 0; i < rows.length; i++) {
    const god = matchGod(rows[i].text);
    if (god && god.distance === 0 || (god && rows[i].conf >= 50)) {
      const next = rows[i + 1];
      const nextGod = next ? matchGod(next.text) : null;
      if (next && !nextGod) {
        const name = next.conf >= 60 ? cleanPlayer(next.text) : "unknown";
        pairs.push({ god: god.name, name });
        i += 1;
      } else if (god.distance === 0 || rows[i].conf >= 70) {
        pairs.push({ god: god.name, name: "unknown" });
      }
      continue;
    }
    if (rows[i].conf >= 72) {
      const name = cleanPlayer(rows[i].text);
      if (name !== "unknown") pairs.push({ god: "unknown", name });
    }
  }
  return pairs;
}

function parseTsv(tsv) {
  const words = [];
  const lines = tsv.split(/\r?\n/);
  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    const parts = line.split("\t");
    if (parts.length < 12) continue;
    if (parts[0] !== "5") continue;
    const text = parts.slice(11).join("\t").trim();
    const conf = Number(parts[10]);
    if (!text || text === "-1" || !Number.isFinite(conf) || conf < 0) continue;
    words.push({
      left: Number(parts[6]),
      top: Number(parts[7]),
      width: Number(parts[8]),
      height: Number(parts[9]),
      conf,
      text,
    });
  }
  return words;
}

async function preprocess(buffer, dir) {
  const source = path.join(dir, "source");
  const output = path.join(dir, "ready.png");
  await writeFile(source, buffer);
  const script = `
from PIL import Image, ImageOps, ImageEnhance
im = Image.open(${JSON.stringify(source)}).convert("RGB")
im = ImageOps.exif_transpose(im)
im = ImageOps.grayscale(im)
im = ImageOps.autocontrast(im)
pixels = list(im.getdata())
mean = sum(pixels) / max(1, len(pixels))
if mean < 140:
    im = ImageOps.invert(im)
    im = ImageOps.autocontrast(im)
long_edge = max(im.size)
if long_edge < 1600:
    im = im.resize((im.width * 2, im.height * 2), Image.Resampling.LANCZOS)
if max(im.size) > 2400:
    im.thumbnail((2400, 2400), Image.Resampling.LANCZOS)
im = ImageEnhance.Contrast(im).enhance(1.45)
im.save(${JSON.stringify(output)}, "PNG")
print(im.size[0], im.size[1])
`;
  const size = (await run("python3", ["-c", script])).toString().trim().split(/\s+/);
  return { path: output, width: Number(size[0]) || 0, height: Number(size[1]) || 0 };
}

export async function readScoreboard(buffer) {
  if (!buffer?.length) {
    return { ok: false, emptyReason: "No image was attached." };
  }
  if (buffer.length > 8_000_000) {
    return { ok: false, emptyReason: "That image is too large." };
  }
  const dir = await mkdtemp(path.join(tmpdir(), "s2-ocr-"));
  try {
    const image = await preprocess(buffer, dir);
    const tsv = (await run("tesseract", [image.path, "stdout", "--psm", "11", "--oem", "1", "tsv"])).toString();
    const words = parseTsv(tsv);
    const columns = columnsFromWords(words, image.width);
    const sides = columns
      .map((column) => pairColumn(column.cells))
      .filter((pairs) => pairs.length);
    if (!sides.length) {
      return {
        ok: true,
        emptyReason: "No names could be read from that image.",
        columns: [],
      };
    }
    return { ok: true, emptyReason: null, columns: sides };
  } catch (error) {
    console.error(error);
    return { ok: false, emptyReason: "The image could not be read." };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function columnsFromWords(words, width) {
  return cellsFromWords(words, width);
}
