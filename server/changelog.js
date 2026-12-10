/**
 * What changed in each version, in plain words. The app shows the newest
 * entries once after an update, and the release page uses the same text.
 */
export const CHANGELOG = [
  {
    version: "1.55",
    items: [
      "Fixed: when Smitesource's firewall (Cloudflare) blocks your internet connection, the app now says so plainly instead of \"The page did not load\", and shows when it will try again.",
      "While that block lasts, the app stops reading Smitesource entirely and tries once every 30 minutes, because more reads only keep the block going. Try again still works, at most once every 5 minutes.",
      "Fewer reads overall, so a block is less likely: your profile is checked every 30 seconds between matches (it was 15), and the Friends watch list reads at most one friend a minute. In a match it still checks every 10 seconds.",
    ],
  },
  {
    version: "1.54",
    items: [
      "+ My team: players with a private profile get the button too. Before, they couldn't be marked, so your team could never reach 5 and the other side never turned into Enemy team.",
    ],
  },
  {
    version: "1.53",
    items: [
      "Roster pending (ban phase): Smitesource lists the ten players before it knows the teams, but you can see your own team in the game. Click + My team on each teammate and the Lobby splits into Your team and Enemy team, so you don't have to check every name. Your duo is on your side already. The buttons go away once Smitesource lists the real teams, so nobody can end up on the wrong side.",
    ],
  },
  {
    version: "1.52",
    items: [
      "Pins work like tags now: a pinned player stays at the top of their team in every match you get them in (Lobby and scoreboards) until you unpin them. You can pin as many players as you like, pins are kept in your backups, and players you had pinned before stay pinned.",
      "Friend in a match notifications: new switches in Settings and on the Friends page to turn the pop-up off while still seeing friends' matches on the Friends page (the bell still turns it off for one friend).",
      "Fixed: a friend's match first spotted by the Friends page's Check now never sent its notification.",
    ],
  },
  {
    version: "1.51",
    items: [
      "Rank: the header only takes your SR from your newest game when Smitesource's rank box is behind. If the match list is the one that's behind, it no longer shows a false drop (or a rank down animation that didn't happen).",
      "A rank change while the app is in the tray now waits and plays when you open the window, instead of playing where you can't see it.",
      "A new season or split resetting your SR no longer plays as a rank down.",
      "Pins: pinning a player in an old match no longer removes your pin in the Lobby. The last 10 matches keep their pins.",
      "Hover buttons: players with a private profile no longer show an empty button box when you hover them.",
    ],
  },
  {
    version: "1.50",
    items: [
      "Settings' Rank up and Rank down test buttons now start from the rank you are now: from Gold 3, Rank down goes to Silver 1 and Rank up to Gold 2. Before, they played the step into your rank, which looked backwards.",
      "Escape closes the rank change animation without also closing Settings.",
      "Demigod now runs to 6,682 SR and Deity starts at 6,683, matching Smitesource.",
    ],
  },
  {
    version: "1.49",
    items: [
      "Rank up and rank down now take over the screen: your old rank charges up and the new one slams in with rings, sparks and light rays (or cracks and falls away when you drop). It plays on any tab, and also when you open the app if your rank changed while it was closed. Settings has buttons to watch it any time, plus a switch and a volume slider for its sound, which starts quiet.",
      "Your rank and SR in the header update as soon as your newest ranked game shows up, instead of waiting for Smitesource's rank box, which can lag several minutes behind.",
      "Match scoreboards: the hover buttons now match the Lobby, Pin included. A pinned player moves to the top of their team, and the pin is shared with the Lobby for that match.",
    ],
  },
  {
    version: "1.48",
    items: [
      "Match scoreboards (Matches, opened matches and the Lobby's Scoreboard view): hover a player for the ✎ note and tag button and Compare, like in the Lobby. It is the same saved note, so a tag you add here shows next to them when you get them again.",
    ],
  },
  {
    version: "1.47",
    items: [
      "Friends: a friend in your match now really shows \"In your match\" while the roster is still pending. 1.45 only looked at the split teams, but during roster pending the ten names are one list, so it missed them.",
    ],
  },
  {
    version: "1.46",
    items: [
      "New player tag: 🗑️ Trash, for teammates you never want to see again. Pick it in a player's ✎ note box, and it shows next to their name whenever they turn up in your lobby.",
    ],
  },
  {
    version: "1.45",
    items: [
      "Friends: a friend in your own match (like your duo) now shows \"In your match\" right away, even while the roster is still pending. Before, the Friends page said \"Not in a match\", because friend checks wait while your match's lobby loads. No alert pops up for it, since you are already with them.",
    ],
  },
  {
    version: "1.44",
    items: [
      "Lobby: the Season column is wider, so \"today 0–1\", the form dots and \"lately …\" no longer run into the Roles column. KDA and games count now fit on one line too.",
    ],
  },
  {
    version: "1.43",
    items: [
      "Lobby: after a match, the K/D/A chip and SR change no longer run into the Rank column. They drop below the god and role when space is tight.",
      "Picks: a player's \"locked god · rank · SR\" line no longer runs over the roles beside it.",
      "Player pages: the \"Top gods\" label is no longer squeezed to one word a line, and \"27 games · 52%\" stays together.",
    ],
  },
  {
    version: "1.42",
    items: [
      "Back now goes exactly one page back. Before, opening a match from a player's page (or a player from a match) and pressing Back skipped the page you came from.",
      "Lobby: the god and role (like \"Baron Samedi · Support\") stay on one line, and the K/D/A chip and SR change move below them together when space is tight.",
      "Lobby: the season KDA and games count no longer leave \"games\" alone on a line, and each player's roles are listed one per line in every row.",
      "Picks: a player's rank and SR (like \"Silver 2 · 1,665 SR\") stay together.",
      "Stats: the season peak reads \"Silver 1 1,936 SR\" with the SR set apart, instead of \"Silver 11,936 SR\".",
      "Top gods: \"17 games · 59%\" stays on one line. Matches roles: \"18 games\" no longer splits.",
      "Friends: SR shows with a comma (1,744).",
      "Settings keeps the same size on every page, so its page buttons stop jumping around, and \"Add desktop shortcut\" is now a real button.",
      "Switching between a short and a long page no longer shifts the top bar sideways.",
    ],
  },
  {
    version: "1.41",
    items: [
      "Popups (like the note and tag box on a player) now open above everything, on a solid background, and always inside the window. Before, rows below could show through them and they could be cut off at the edge of a team.",
      "The player search list stays inside the window and scrolls when it is long.",
      "Lobby: each player's K/D/A is now a colored chip (kills green, deaths red, assists blue) that is easy to spot.",
      "The match timer is gone: Smitesource only reports Gold Fury and Fire Giant kills minutes late, so it could not be exact. Its Timer button, keys, alerts and settings are removed, and Ctrl+Shift+T, F and G are free for other programs.",
    ],
  },
  {
    version: "1.40",
    items: [
      "Your duo's live match only shows in your Lobby once its roster lists you. Before, a game they had just started without you could flash up as \"Match found\", jump you to the Lobby and start the timer until the roster loaded.",
      "Friends: a LIVE badge left on a friend's profile from a game that started hours ago no longer shows them as \"in a match\".",
      "A finished match whose page loaded without the full scoreboard (damage, gold, items) is read again, instead of staying blank for good. A partial read never replaces a full one.",
      "Lobby: a player whose page came back without rank and season numbers is read again after a couple of minutes, instead of staying blank for the whole match.",
    ],
  },
  {
    version: "1.39",
    items: [
      "Lobby: a match your duo plays without you no longer shows up as your live match or your last match. Your duo's game still shows first when you are in it together, since their profile often lists it before yours.",
      "Friends: the \"is in a match\" alert now works while your duo plays without you. Their game had taken over your Lobby, and friend checks pause while your Lobby shows a live match.",
    ],
  },
  {
    version: "1.38",
    items: [
      "Compare: when Smitesource sends a player's page without their rank and season numbers, the app keeps the last ones it read (or the lobby's) instead of showing Unranked and blanks, and reads the page again next time.",
      "Compare: \"Ranked SR change\" counts ranked games only and leaves out a first placement game, so a new player no longer shows +1,539 SR.",
      "Lobby: the note, compare and pin buttons now pop up over the god picture instead of over the player's name.",
      "Lobby: names show in full (a long one wraps), and the player column is wider so the god, role and K/D/A line fits on one line.",
    ],
  },
  {
    version: "1.37",
    items: [
      "Lobby: a player's record on their god (\"on it: 62 games · 55%\" or \"not a top-5 god\") is no longer cut off. The note, compare and pin buttons now pop up in the corner of the player when you hover, so they no longer take that line's space.",
      "Lobby: the K/D/A and SR change (like \"10/9/8 −55\") stay together on one line.",
    ],
  },
  {
    version: "1.36",
    items: [
      "Wins and losses glow in green and red across Matches, session dots, recent form and the match recap.",
      "Your rank glows in your tier's color, and Diamond and up shimmer.",
      "Numbers count up when a page opens: your SR, wins, losses, win rate and your records.",
      "When your SR changes, it flashes green or red and a \"+14 SR\" badge floats up over your rank.",
      "A flickering 🔥 on a winning streak of 3 or more, and a cold blue ❄ on a losing streak.",
      "Lobby players slide in one by one, and enemies who win 60% or more on their god (10+ games) glow red.",
      "Order and Chaos glow in their team colors, and so does the win chance bar.",
      "Card titles are drawn in a gradient.",
      "A new rank or season peak gets a burst of confetti and a gold glow on your rank.",
      "Switching tabs now fades smoothly.",
      "Fix: the pulsing green \"Updated\" dot in the top bar was cut off.",
    ],
  },
  {
    version: "1.35",
    items: [
      "Lobby rows line up again on every screen size, whatever the number of gods a player has.",
      "Compare: both players' names and ranks sit evenly on each side of \"vs\", and the columns line up.",
      "Sharper rank and god icons, and ranks are shown in their own colors (Gold in gold, Diamond in blue and so on).",
      "The rank goal bar now fills from the start of the tier you were in, so it shows real progress instead of an empty bar.",
      "Clearer labels: \"N more games to show\" (god mastery needs 11 games), \"Worth playing more\" and \"Going worse lately\", each with a plain explanation.",
      "Smooth animations: pages and cards slide in, windows pop open, live dots pulse and the goal bar shines. Windows' \"reduce animations\" setting turns them off.",
      "Log out is now a red button at the top of Settings, next to who you are following, and asks before logging out.",
      "Fixes: the session chart no longer says \"Today's session\" for an older day; logging out no longer carries your duo and goal over to the next profile; a finished match that Smitesource still marks LIVE now shows as your last match.",
    ],
  },
  {
    version: "1.34",
    items: [
      "Press Ctrl+K to jump to any player, god, tab or setting.",
      "Matches: search your games by player name, god or note, and tag games (tilted, new build, duo, learning a god, great game, throw) to filter by them.",
      "Rank goal forecast: \"At your last 50 games' pace, Gold 1 in about 38 games.\"",
      "Stats: your records (most kills, most damage, longest win streak, biggest SR day and more), role trends month by month, gods to try (hidden gems and slipping gods), and your season splits kept after they end.",
      "Settings: a search box, and a What's new page with every version's changes.",
      "If a new version fails to open twice in a row, the app offers to go back to the last version that worked.",
      "Checked on laptop screens (1366 × 768) as well as 1080p and 2K.",
    ],
  },
  {
    version: "1.33",
    items: [
      "Lane chip in the lobby: the enemy in your role, their record on their god and their last 5 games. Hover for yours next to theirs; click for their profile.",
      "A \"losses today\" warning on players with 3 or more losses in a row today.",
      "Click \"met 2×\" on a player to open the last match you played with or against them.",
      "Pin a player (📌 when you hover their row) to keep them at the top of their team for the whole match.",
      "Duo record: your win rate with your duo and without them, on the duo chip and on Stats › Best teammates.",
      "Rate your teammates in the match recap: 👍 tags them Good teammate, 👎 tags them Avoid.",
      "Rank milestones: a notification when you reach a new rank or a new season peak (Settings › Notifications, on by default).",
      "Daily summary: an optional evening notification with the day's record and SR change (Settings › Notifications).",
    ],
  },
  {
    version: "1.32",
    items: [
      "New Friends tab: everyone you tagged Friend in one place, with who is in a match right now (click to open their board), rank and SR, their last 5 games, today's record, when they last played and your record with and against them.",
      "Add a friend from the Friends tab with its own search box, and remove one there too. The rest of your note on them stays.",
      "A bell on each friend turns their \"in a match\" alert off or on, and Check now looks at every friend at once.",
      "The Friends tab shows how many friends are in a match, like \"Friends 1\".",
      "Faster over time: the app now saves its game history and match boards in their own files, so small changes no longer rewrite everything.",
      "When Cloudflare pauses the app, it now waits longer between tries (30 seconds up to 4 minutes) so the block clears sooner, then goes back to normal.",
      "After an update the app comes back on the same monitor, in the same place and size (maximized or not), and on the tab or page you had open.",
      "Fixes: a player's info could stop updating until a restart; Load older games could stay stuck after closing the app, or mark games as failed during a Cloudflare pause; friend checks no longer slow down your own lobby; a hotkey another program held at start now works once that program lets go; player search is quicker; the timer chip no longer shows huge times after a match.",
    ],
  },
  {
    version: "1.31",
    items: [
      "Recent form now runs newest to oldest, on the Matches tab and in the lobby.",
      "Compare shows much more: your last 20 games next to theirs (win rate, SR change, kills, deaths, assists, damage, mitigated, gold, wards, game length, main role, gods played most) and the SR gap.",
      "Click a player in Best teammates to open their profile.",
      "\"Game number in a session\" is now Your sessions: each session with its date and time, games, record and SR change, plus your win rate in the 1st game of a session, games 2 to 3, 4 to 5 and 6 or later.",
      "Opening a player's page and Compare load several seconds faster.",
      "Fixes: the losing streak alert no longer counts losses from an earlier session; switching to another profile keeps each profile's own duo and rank goal; the problem banner no longer blinks while the app checks again; the friends watch list kept working only until you switched profiles; the ? key no longer opens the shortcut list while you set a hotkey.",
    ],
  },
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
