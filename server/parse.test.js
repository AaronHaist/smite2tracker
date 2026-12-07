import test from "node:test";
import assert from "node:assert/strict";
import { parseMatch, parseProfile, parseRecentRow, tierForSr, usualPicks, verdictFor } from "./parse.js";

const MATCH = `
Ranked Conquest
LIVE
21M 17S
ORDER
TEAM
IN PROGRESS
5/14/5
28.2K dmg
#2
12
TheSexySeagull

Mordred

6459

2/3/1

0.83 KDA

#4
15
øØøØøØøØøØøØøØø

Loki

6956

1/1/1

1.50 KDA

#1
14
Adapting

Vulcan

7591

1/2/1

0.75 KDA

#1
11
Olllly

Geb

6743

1/4/1

0.38 KDA

#1
12
King Kong

Cupid

5982

0/4/1

0.13 KDA

CHAOS
TEAM
IN PROGRESS
14/5/23
#2
14
Nika

Hou Yi

6875

5/1/3

6.50 KDA

#2
14
BeroTheBeast

Athena

5974

4/1/8

8.00 KDA

#1
13
Dardez

Mercury

7384

3/2/7

3.25 KDA

#1
15
GunTTeRR

Sol

7301

1/1/3

2.50 KDA

#1
14
SirYeTo

Nike

6299

1/0/2

2.00 KDA

LOBBY RANKING
Nika
HOU YI · CARRY
Dardez
MERCURY · SUPPORT
SirYeTo
NIKE · SOLO
BeroTheBeast
ATHENA · JUNGLE
King Kong
CUPID · CARRY
TheSexySeagull
MORDRED · JUNGLE
øØøØøØøØøØøØøØø
LOKI · SOLO
Olllly
GEB · SUPPORT
Adapting
VULCAN · MID
GunTTeRR
SOL · MID
`;

test("match page builds your side against theirs from SR", () => {
  const youId = "00dacb43-8b83-423e-b25c-c9d1e7047f0f";
  const anchors = [
    { name: "TheSexySeagull", id: youId },
    { name: "Nika", id: "40035724-9936-4973-9e92-33e6889fa9ec" },
    { name: "TheSexySeagull 2/3/1", id: youId },
  ];
  const match = parseMatch(MATCH, anchors, youId);
  assert.equal(match.ok, true);
  assert.equal(match.status, "Live");
  assert.equal(match.elapsed, "21m 17s");
  assert.equal(match.yourSide, "order");
  assert.equal(match.you.length, 5);
  assert.equal(match.them.length, 5);
  assert.equal(match.you[0].role, "Solo");
  assert.equal(match.you[0].god, "Loki");
  assert.equal(match.you.find((player) => player.name === "TheSexySeagull").role, "Jungle");
  assert.equal(match.you.find((player) => player.name === "TheSexySeagull").id, youId);
  assert.equal(match.them.find((player) => player.god === "Hou Yi").role, "Carry");
  assert.equal(match.verdict.label, "EVEN");
  assert.equal(match.verdict.yourAvg, 6746);
  assert.equal(match.verdict.theirAvg, 6767);
  assert.equal(match.yourScore, "5/14/5");
});

test("profile live panel and recent form", () => {
  const text = `
Current platform: Steam
twitch.tv/Seagylll
LEGACY
TheSexySeagull
DEMIGOD
6,459 SR
PEAK 7,098
Form
14W · 11L
LAST 25
Current loss streak:
L2
RECENT SEQUENCE
Win as Hou Yi, 9/7/9, 1.93 KDA
Loss as Cu Chulainn, 9/5/9, 2.70 KDA
LIVE MATCH
ELAPSED
20:44
Mordred
Jungle
/
Conquest Ranked
2/3/1
KDA
6,459
SR
View Match
`;
  const profile = parseProfile(text, { h1: "twitch.tv/Seagylll" });
  assert.equal(profile.name, "twitch.tv/Seagylll");
  assert.equal(profile.legacy, "TheSexySeagull");
  assert.equal(profile.rank, "Demigod");
  assert.equal(profile.sr, 6459);
  assert.equal(profile.peakSr, 7098);
  assert.equal(profile.platform, "Steam");
  assert.equal(profile.streak, "L2");
  assert.equal(profile.record, "14W · 11L");
  assert.equal(profile.form.length, 2);
  assert.equal(profile.form[1].result, "L");
  assert.equal(profile.form[1].god, "Cu Chulainn");
  assert.equal(profile.live.god, "Mordred");
  assert.equal(profile.live.role, "Jungle");
  assert.equal(profile.live.mode, "Conquest Ranked");
  assert.equal(profile.live.elapsed, "20:44");
  assert.equal(profile.hasLivePanel, true);
});

test("usual picks are the other gods on the player card", () => {
  const picks = usualPicks([
    { alt: "Sobek", src: "https://example.test/sobek.png", w: 96 },
    { alt: "Silver 1", src: "https://example.test/silver.png", w: 32 },
    { alt: "Fenrir", src: "https://example.test/fenrir.png", w: 32 },
    { alt: "Pele", src: "https://example.test/pele.png", w: 32 },
  ], "Sobek");
  assert.deepEqual(picks.map((pick) => pick.god), ["Fenrir", "Pele"]);
});

test("the rank next to SR wins over a later gold heading", () => {
  const profile = parseProfile(`
AaronPlusOne
ALSO
HasteLuck
SILVER 1
1,809 SR
PEAK 1,936
Gold
167.8K total
`, { h1: "AaronPlusOne" });
  assert.equal(profile.rank, "Silver 1");
  assert.equal(profile.sr, 1809);
  assert.equal(profile.peakSr, 1936);
});

test("no live panel does not invent a match", () => {
  const profile = parseProfile("DEMIGOD\n5,100 SR\nWin as Neith, 4/2/1, 2.50 KDA\n", { h1: "Ada" });
  assert.equal(profile.live, null);
  assert.equal(profile.hasLivePanel, false);
  assert.equal(profile.form.length, 1);
});

const ROW = `RANKED CONQUEST
20:39
1H AGO
10.4K MIT
5 WRD
F6
15

Mordred

JUNGLE

3/6/3

0.75
KDA

12.1K
DMG
587
DPM
480
GPM
490
XPM
112
6,399
LOSS
-60`;

test("recent row keeps the player's line from the match list", () => {
  const row = parseRecentRow(ROW, 0);
  assert.equal(row.god, "Mordred");
  assert.equal(row.role, "Jungle");
  assert.equal(row.kda, "3/6/3");
  assert.equal(row.damage, "12.1K");
  assert.equal(row.gpm, "480");
  assert.equal(row.sr, 6399);
  assert.equal(row.result, "LOSS");
  assert.equal(row.delta, "-60");
  assert.equal(row.score, 112);
  assert.equal(row.level, 15);
  assert.equal(row.mit, "10.4K");
  assert.equal(row.wards, "5");
  assert.equal(row.xpm, "490");
});

test("match detail dialog lists both teams", () => {
  const text = `
Match roster
ORDER
YOUR TEAM
#2
15
twitch.tv/Seagylll
Mordred
112
›
6399
-60
3/6/3
0.75 KDA
#1
18
Adapting
SVP
Vulcan
361
›
7528
-63
3/3/2
1.33 KDA
#1
14
Olllly
Geb
491
›
6683
-60
1/6/4
0.50 KDA
#1
17
King Kong
Cupid
101
›
5920
-62
1/6/2
0.33 KDA
CHAOS
VICTORY
#1
18
SirYeTo
Nike
831
›
6350
+51
2/0/7
5.50 KDA
#2
18
BeroTheBeast
Athena
878
›
6029
+55
6/3/10
3.67 KDA
#1
19
GunTTeRR
MVP
Sol
732
›
7352
+51
4/1/5
6.50 KDA
#1
16
Dardez
Mercury
461
›
7436
+52
3/3/12
3.00 KDA
`;
  const match = parseMatch(text, [], null, ["twitch.tv/Seagylll"]);
  assert.equal(match.ok, true);
  assert.equal(match.yourSide, "order");
  assert.equal(match.you.find((player) => player.god === "Vulcan").name, "Adapting");
  assert.equal(match.you.find((player) => player.name === "twitch.tv/Seagylll").sr, 6399);
  assert.equal(match.them.find((player) => player.god === "Sol").name, "GunTTeRR");
  assert.equal(match.verdict.label, "UNDERDOG");
  assert.ok(match.verdict.yourAvg < match.verdict.theirAvg);
});

test("tier bands and the even line", () => {
  assert.equal(tierForSr(6459), "Demigod");
  assert.equal(tierForSr(199), "Clay");
  assert.equal(tierForSr(6677), "Deity");
  assert.equal(verdictFor(6800, 6400).label, "FAVORED");
  assert.equal(verdictFor(6400, 6800).label, "UNDERDOG");
  assert.equal(verdictFor(6500, 6550).label, "EVEN");
  assert.equal(verdictFor(null, 6500), null);
});
