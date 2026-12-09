/**
 * What changed in each version, in plain words. The app shows the newest
 * entries once after an update, and the release page uses the same text.
 */
export const CHANGELOG = [
  {
    version: "1.30",
    items: [
      "Save a backup of your notes, history and settings, and restore it on another PC (Settings › Your data).",
      "Make your own player tags, with your own name and emoji.",
      "Friends watch list: a notification when a player you tagged Friend goes into a match (turn it on in Settings).",
      "Players you opened lately show under the search box.",
      "This \"What's new\" window after each update.",
      "Press ? for a list of keyboard shortcuts.",
      "A banner with a Try again button when Smitesource stops the app for a moment.",
      "Copy debug info, open the log or the data folder, and clear saved pages of other players.",
      "Undo right after clearing a note.",
      "The lobby clock no longer redraws the whole lobby every second.",
    ],
  },
  {
    version: "1.29",
    items: [
      "Insights on the Stats tab: when you play best, win rate by game number in a session, SR over time and game length.",
      "Best teammates from your saved matches, with a button to load older ones.",
      "Aspects and builds on each god.",
      "A Ranked games only switch in Settings.",
    ],
  },
  {
    version: "1.28",
    items: [
      "Recent form for every player in the lobby, team summaries and role clashes.",
      "Compare yourself with your duo or any player.",
      "A recap after a live match ends, and notes on your matches.",
      "Mini window see-through level and a click-through hotkey.",
    ],
  },
  {
    version: "1.27",
    items: [
      "Safer updates (checked downloads, no install mid-match) and an Update now button.",
      "Saved data survives a crash, and many smaller fixes.",
    ],
  },
];

/** Entries newer than `seen` (all when `seen` is empty), up to `current`. */
export function changesSince(seen, current) {
  const num = (v) => {
    const [a, b] = String(v || "0").split(".").map(Number);
    return (a || 0) * 1000 + (b || 0);
  };
  return CHANGELOG.filter((e) => num(e.version) <= num(current) && (!seen || num(e.version) > num(seen)));
}

/** Markdown for the release page. */
export function releaseMarkdown(version) {
  const entry = CHANGELOG.find((e) => e.version === version);
  if (!entry) return "";
  return `## What's new in ${version}\n\n${entry.items.map((i) => `- ${i}`).join("\n")}\n`;
}
