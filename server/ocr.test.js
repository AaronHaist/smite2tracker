import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cellsFromWords, pairColumn, readScoreboard } from "./ocr.js";
import { matchGod } from "./gods.js";

test("god matcher keeps uncertain lines unmatched", () => {
  assert.equal(matchGod("Neith").name, "Neith");
  assert.equal(matchGod("Morddred").name, "Mordred");
  assert.equal(matchGod("Hou Yi").name, "Hou Yi");
  assert.equal(matchGod("Hotel"), null);
  assert.equal(matchGod("zzz"), null);
  assert.equal(matchGod("Ra").name, "Ra");
});

test("name column pairs a god line with the player under it", () => {
  const words = [
    word("Neith", 40, 40, 90),
    word("Alpha", 40, 78, 90),
    word("12/3/4", 280, 40, 95),
    word("2400", 280, 78, 95),
    word("Anubis", 520, 40, 92),
    word("Foxtrot", 520, 78, 88),
    word("Hou", 40, 130, 90),
    word("Yi", 100, 130, 90),
    word("Bravo", 40, 168, 40),
  ];
  const columns = cellsFromWords(words, 800);
  const paired = columns.map((column) => pairColumn(column.cells)).filter((pairs) => pairs.length);
  const flat = paired.flat();
  assert.ok(flat.find((pair) => pair.god === "Neith" && pair.name === "Alpha"));
  assert.ok(flat.find((pair) => pair.god === "Anubis" && pair.name === "Foxtrot"));
  assert.ok(flat.find((pair) => pair.god === "Hou Yi" && pair.name === "unknown"));
  assert.equal(flat.some((pair) => /2400|12/.test(pair.name)), false);
});

const hasPil = spawnSync("python3", ["-c", "import PIL"]).status === 0;

test("scoreboard image reads only the name columns", { skip: hasPil ? false : "Pillow is not installed here (only used to draw the test picture)" }, async () => {
  const script = `
from PIL import Image, ImageDraw, ImageFont
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 56)
small = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 44)
im = Image.new("RGB", (1800, 1280), (250, 250, 250))
draw = ImageDraw.Draw(im)
left = [("Neith","Alpha"),("Ymir","Bravo"),("Thor","Charlie"),("Geb","Delta"),("Scylla","Echo")]
right = [("Anubis","Foxtrot"),("Loki","Golf"),("Ra","Hotel"),("Athena","India"),("Hou Yi","Juliet")]
for i, (god, name) in enumerate(left):
    y = 72 + i * 220
    draw.text((72, y), god, font=font, fill=(10, 10, 10))
    draw.text((72, y + 80), name, font=small, fill=(40, 40, 40))
    draw.text((720, y), "12/4/3", font=small, fill=(60, 60, 60))
    draw.text((720, y + 72), "2,400", font=small, fill=(60, 60, 60))
for i, (god, name) in enumerate(right):
    y = 72 + i * 220
    draw.text((1240, y), god, font=font, fill=(10, 10, 10))
    draw.text((1240, y + 80), name, font=small, fill=(40, 40, 40))
im.save("/tmp/s2-board.png")
`;
  const made = spawnSync("python3", ["-c", script], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const { readFileSync } = await import("node:fs");
  const result = await readScoreboard(readFileSync("/tmp/s2-board.png"), { width: 1800 });
  assert.equal(result.ok, true, result.emptyReason);
  const names = result.columns.flat().map((pair) => `${pair.god}:${pair.name}`);
  assert.ok(names.some((pair) => pair.startsWith("Neith:")), names.join(" | "));
  assert.ok(names.some((pair) => pair.includes("Alpha")), names.join(" | "));
  assert.ok(names.some((pair) => pair.startsWith("Hou Yi:")), names.join(" | "));
  assert.equal(names.some((pair) => /2,400|12\/4/.test(pair)), false);
  assert.ok(result.columns.length >= 2, names.join(" | "));
});

function word(text, left, top, conf) {
  return { text, left, top, width: text.length * 14, height: 22, conf };
}
