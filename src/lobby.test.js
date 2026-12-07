import test from "node:test";
import assert from "node:assert/strict";
import { nextLobby } from "./lobby.js";

const live = {
  ok: true,
  query: "TheSexySeagull",
  profile: { name: "twitch.tv/Seagylll" },
  live: { matchId: "match-1", god: "Mordred" },
  match: { you: [{ name: "twitch.tv/Seagylll" }], them: [{ name: "Nika" }] },
  checkedAt: "2026-12-07T16:30:00.000Z",
};

test("a finished check keeps the last lobby until a new match id arrives", () => {
  const held = nextLobby(null, live);
  assert.equal(held.live, true);
  assert.equal(held.matchId, "match-1");

  const ended = nextLobby(held, { ...live, live: null, match: null, checkedAt: "2026-12-07T17:00:00.000Z" });
  assert.equal(ended.live, false);
  assert.equal(ended.matchId, "match-1");
  assert.equal(ended.match.you[0].name, "twitch.tv/Seagylll");

  const next = nextLobby(ended, {
    ...live,
    live: { matchId: "match-2", god: "Thor" },
    match: { you: [{ name: "twitch.tv/Seagylll", god: "Thor" }], them: [] },
  });
  assert.equal(next.matchId, "match-2");
  assert.equal(next.live, true);
});

test("a blocked check does not wipe the lobby", () => {
  const held = nextLobby(null, live);
  const kept = nextLobby(held, { ok: true, blocked: true, query: live.query });
  assert.equal(kept.matchId, "match-1");
});
