/**
 * Scripts run inside Smitesource pages. Written with String.raw so the regular
 * expressions reach the page with their backslashes (a plain template string
 * drops them, which broke these scripts in 1.21 and 1.22).
 */

/**
 * Runs inside a match page: what the page shows while Hi-Rez has not sent the
 * first game data yet ("ROSTER PENDING"): the lobby list of player links with
 * their rank, and the running clock. Read from the page text, so it keeps
 * working if the data behind it is renamed.
 */
export const PENDING_LOBBY = String.raw`(() => {
  const text = (document.body && document.body.innerText) || "";
  const pending = /roster pending|teams pending/i.test(text);
  const players = [];
  const seen = new Set();
  for (const a of document.querySelectorAll('a[href*="/player/"]')) {
    const m = (a.getAttribute("href") || "").match(/\/player\/([0-9a-f-]{36})/i);
    if (!m || seen.has(m[1].toLowerCase())) continue;
    const name = (a.innerText || "").split("\n").map((s) => s.trim()).filter(Boolean)[0] || "";
    if (!name || name.length > 40) continue;
    // The row around the link carries the rank ("Silver 1").
    // Climb a few levels, stopping before the box holds another player's link.
    let rank = null;
    let row = a;
    for (let i = 0; i < 4 && row && !rank; i++) {
      const box = row.querySelectorAll ? row.querySelectorAll('a[href*="/player/"]').length : 1;
      if (box > 1) break;
      rank = ((row.innerText || "").match(/\b(Bronze|Silver|Gold|Platinum|Diamond|Obsidian|Amber|Master|Grandmaster|Demigod|Deity)\s*([1-5]|I{1,3}|IV|V)?\b/i) || [])[0] || null;
      if (!rank) row = row.parentElement;
    }
    seen.add(m[1].toLowerCase());
    players.push({ profileId: m[1].toLowerCase(), name, rank });
  }
  // The page's running clock reads like "4m 18s".
  const clock = text.match(/\b(\d{1,3})\s*m\s+(\d{1,2})\s*s\b/i);
  const elapsed = clock ? Number(clock[1] || 0) * 60 + Number(clock[2]) : null;
  return JSON.stringify({ pending, players: players.slice(0, 12), elapsed });
})()`;

/**
 * Runs inside a profile page: a link to a live match the page shows, for when
 * the live data the page loads has another shape.
 */
export const LIVE_LINK = String.raw`(() => {
  for (const a of document.querySelectorAll('a[href*="/match/"]')) {
    const m = (a.getAttribute("href") || "").match(/\/match\/([0-9a-f-]{36})/i);
    if (!m) continue;
    let box = a;
    for (let i = 0; i < 3 && box.parentElement && (box.innerText || "").length < 12; i++) box = box.parentElement;
    if (/\blive\b|in (a )?match|in game|roster pending/i.test(box.innerText || "")) return m[1].toLowerCase();
  }
  return null;
})()`;
