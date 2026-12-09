import test from "node:test";
import assert from "node:assert/strict";
import { LIVE_LINK, PENDING_LOBBY } from "../electron/pagescripts.js";

// A tiny stand-in for the page: links with text, inside rows.
function page(text, links) {
  const body = { innerText: text, parentElement: null };
  const anchors = links.map(([href, label, around]) => {
    const row = { innerText: around, parentElement: body };
    return { innerText: label, parentElement: row, getAttribute: () => href };
  });
  return { body, querySelectorAll: (sel) => anchors.filter((a) => a.getAttribute().includes(sel.includes("/player/") ? "/player/" : "/match/")) };
}
const run = (script, document) => new Function("document", `return ${script}`)(document);

test("the roster-pending script reads the ten names, ranks and clock", () => {
  const ids = Array.from({ length: 10 }, (_, i) => `3333333${i}-2222-4333-8444-555555555555`);
  const doc = page("ROSTER PENDING\n\n4m 18s\n\nLOBBY\n10 PLAYERS · TEAMS PENDING", ids.map((id, i) => [`/player/${id}`, `P${i}`, `P${i}\nSilver 1`]));
  const out = JSON.parse(run(PENDING_LOBBY, doc));
  assert.equal(out.pending, true);
  assert.equal(out.players.length, 10);
  assert.equal(out.players[0].profileId, ids[0]);
  assert.equal(out.players[0].rank, "Silver 1");
  assert.equal(out.elapsed, 258);
});

test("the LIVE link script finds the live match and skips history links", () => {
  const live = "00407852-e6b6-40b9-b4d5-ed901441d24e";
  const doc = page("", [
    ["/match/dcc5620c-0000-4000-8000-000000000000", "Pele PVE DMG Dec 2 Open match", "Pele PVE DMG Dec 2 Open match"],
    [`/match/${live}`, "LIVE", "LIVE\nReport Card"],
  ]);
  assert.equal(run(LIVE_LINK, doc), live);
  assert.equal(run(LIVE_LINK, page("", [])), null);
});
