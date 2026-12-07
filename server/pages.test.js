import test from "node:test";
import assert from "node:assert/strict";
import { findPlayerId, pageFromHtml, pickSuggestion } from "./pages.js";

const html = `
<title>twitch.tv/Seagylll</title>
<h1>twitch.tv/Seagylll</h1>
<a href="/player/00dacb43-8b83-423e-b25c-c9d1e7047f0f">TheSexySeagull</a>
LIVE MATCH
<a href="/match/8620bd5d-7b70-4a83-9149-86041e0b77d7">View Match</a>
DEMIGOD
6,399 SR
`;

test("public html becomes a profile page", () => {
  const page = pageFromHtml(html, "https://smitesource.com/player/00dacb43-8b83-423e-b25c-c9d1e7047f0f");
  assert.equal(page.blocked, false);
  assert.match(page.text, /LIVE MATCH/);
  assert.equal(page.viewId, "8620bd5d-7b70-4a83-9149-86041e0b77d7");
  assert.equal(page.anchors[0].name, "TheSexySeagull");
  assert.equal(findPlayerId(html, "TheSexySeagull"), "00dacb43-8b83-423e-b25c-c9d1e7047f0f");
});

test("search keeps the site's spelling and still matches any case", () => {
  const suggestions = [
    { id: "1", name: "Aaron", matched: "Aaron", also: null },
    { id: "2", name: "AaronPlusOne", matched: "AaronPlusOne", also: "HasteLuck" },
  ];
  assert.equal(pickSuggestion(suggestions, "Aaron").id, "1");
  assert.equal(pickSuggestion(suggestions, "aaronplusone").name, "AaronPlusOne");
  assert.equal(pickSuggestion(suggestions, "HasteLuck").id, "2");
});

test("a cloudflare challenge is not a roster", () => {
  const page = pageFromHtml("<title>Just a moment...</title><p>Performing security verification</p>", "https://smitesource.com/tracker");
  assert.match(page.title, /Just a moment/);
});
