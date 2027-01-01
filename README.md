<p align="center">
  <img src="build/icon.png" width="96" alt="Smite 2 Tracker logo" />
</p>

<h1 align="center">Smite 2 Tracker</h1>

<p align="center">
  See every player in your Smite 2 match: their rank, the roles they usually play, their best gods and what they are likely to pick. Then track how your own games are going.
</p>

<p align="center"><sub>Formerly Smite 2 Lobby. Updating from it keeps your settings, shortcuts and match history.</sub></p>

<p align="center">
  <a href="https://github.com/AaronHaist/smite2tracker/releases/latest/download/Smite2Tracker.exe"><b>Download for Windows</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/AaronHaist/smite2tracker/releases/latest">Latest release</a>
  &nbsp;·&nbsp;
  <a href="https://aaronhaist.github.io/smite2tracker/">Website</a>
  &nbsp;·&nbsp;
  <a href="docs/how-it-works.md">How it works</a>
</p>

<p align="center">
  <img src="https://img.shields.io/github/v/release/AaronHaist/smite2tracker?label=version&color=14b8a6" alt="Latest version" />
  <img src="https://img.shields.io/badge/platform-Windows-0ea5e9" alt="Windows" />
  <img src="https://img.shields.io/github/downloads/AaronHaist/smite2tracker/total?label=downloads&color=8b5cf6" alt="Total downloads" />
</p>

![The Lobby tab during a live match, showing all ten players](docs/images/scout.png)

## What it does

Pick your public [Smitesource](https://smitesource.com) profile once. The app keeps your lobby on screen: your live match when there is one, otherwise your last match until the next one starts.

It never attaches to Smite 2, reads its memory or puts anything on top of the game. It only opens public pages (Smitesource, and Smite 2's news on Steam), the same way a web browser would.

> [!IMPORTANT]
> **Scout is only as quick as Smitesource.** The app learns who is in your match from Smitesource's live game page, and it looks each player up on Smitesource too. Smitesource often lists a match only after the game has started, so during ban phase and god selection there is usually nothing to show yet. You can read the enemy names off your screen or type them in (see [Picks and ban phase](#picks-and-ban-phase)), but each name still has to be found with Smitesource's player search, so a misread name can bring up the wrong player, and a player Smitesource does not know cannot be looked up at all. Treat Scout as a helping hand, not a sure thing.

## Features

### Scout the whole lobby

All ten players on one screen. For each player you see their rank and skill rating (SR), their wins and losses this season, their kills, deaths and assists (in green, red and blue), the roles they usually play, their five most played gods, and their record on the god they locked in.

- **Recent form**: each player's last five results, their record today, any winning or losing run, gods they have played lately, and a warning on players who have lost 3 or more in a row today
- **Your lane**: the enemy in your role, with their record on their god and their last five games
- **Team summaries**: each team's average SR, average win rate, total games and number of comfort picks, with a win chance bar
- **Role clash warning** when two of your teammates usually play the same role
- **Team makeup**: each team's classes, with plain tips on the enemy side ("Hel heals a lot: an anti-heal item helps", "easy to dive")
- **Party markers**: players who queued together get a matching letter, and your duo chip shows your win rate with your duo and without them
- **Played before**: a "met 3 times" marker on players from your earlier matches. Click it to open the last match you had with them
- **Hover a player** for buttons to write a note, add a tag, Compare, or pin them
- **Copy lobby** to paste everyone's ranks into Discord

### Notes, tags and pins that follow players

![Hovering a player on the scoreboard to tag them](docs/images/scoreboard.png)

Tag a player Good teammate, Friend, Carries, Smurf, Troll, Trash, Toxic, Avoid or one of your own tags, and write a private note. Pin a player to keep them at the top of their team. Tags, notes and pins stay with that player: the next time they land in your lobby, or in any match scoreboard, they show next to their name until you remove them. The same buttons work in the Lobby, on match scoreboards and on the Matches tab.

### Rank up and rank down

![The full-screen rank up animation](docs/images/rank-up.png)

When your rank changes, it takes over the screen: your old rank charges up and the new one slams in with rings, sparks and light rays, or cracks and falls away when you drop. It comes with a sound (quiet by default, with a volume slider in Settings), plays on any tab, and also plays when you open the app if your rank changed while it was closed. Settings has buttons to watch it any time.

Your rank and SR in the top bar update as soon as your newest ranked game shows up, without waiting for Smitesource's rank box, which can be several minutes behind.

### How far the next rank is

![Every rank from Clay to Deity](docs/images/ranks.png)

Click your rank, at the top of the page or on your own row in the Lobby, to see every rank from Clay to Deity and how much SR you are from each one. The top shows how close the next rank is and about how many wins that takes.

### Compare

![Compare yourself with another player](docs/images/compare.png)

Put yourself next to your duo partner, a friend or anyone in a match: rank, the SR gap, season record, win rate, roles and today's record, then your last 20 games next to theirs (win rate, SR change, kills, deaths, assists, damage, gold and more), your top gods side by side, and how often you have played with or against each other.

### Picks and ban phase

![Picks view](docs/images/picks.png)

Each enemy's usual roles and top five gods, with a gold ring on their comfort picks and banned or taken gods greyed out. A **Watch for** list pulls out the comfort picks they can still take, your own best open gods sit beside it, and your teammates' mains show underneath.

Before Smitesource lists the match, press **Ctrl+Shift+B** (or paste a screenshot) and the app reads the enemy names off your screen and looks them up, or type the names yourself and press **Scout**. The names are read on your PC and nothing is uploaded. Each name is then searched on Smitesource, so check the "closest match" label if a name came out wrong.

- **Ban ideas**: open gods that several enemies are comfortable on
- **Favourite gods** starred in Picks, with your record on each and whether it is still open
- **Avoid warning** when a player you tagged Avoid lands in your lobby
- **Your build on your god**: once you lock in, the aspect and items you win with most on that god

### Who to pick and ban

![Who to pick and ban, on the Matches tab](docs/images/pick-ban.png)

On the Matches tab, any time and not only during a match: the gods you win with, the enemy gods you lose to most, your own gods to avoid and the enemy gods you beat. It uses only your own wins and losses, with your KDA on every god.

### Friends

![The Friends tab](docs/images/friends.png)

Everyone you tagged Friend in one place: who is in a match right now (or in your own match), their rank and SR, their last five games, today's record, when they last played, and your record with and against them. Add or remove friends right on the page.

- **Friend in a match notification**: a Windows pop-up when a friend's match shows up on Smitesource. Turn it off for everyone in Settings or on the Friends page, or for one friend with their bell
- **Check now** looks at every friend at once

Smitesource only shows a friend's match once it has loaded, so the app can't tell you when a friend is still in the queue.

### In the match

![The mini window](docs/images/mini.png)

- **Mini window**: a small always-on-top lobby for a second monitor or a corner of your screen (Ctrl+Shift+M shows or hides it). You can make it see-through and let clicks pass through it to the game
- **Skill rating preview**: roughly how much SR a win or a loss is worth, estimated from your recent games and both teams' average SR
- **Streamer-safe mode** hides other players' names, your notes and your tags

### After the match

![Match recap](docs/images/recap.png)

- **Match recap**: when a match you watched live ends, a summary of how you did next to your team and the whole lobby, and how it compares with your usual games on that god. Give teammates a thumbs up or down to tag them
- **Notes and tags on your matches**: write down what happened and tag the game (tilted, new build, duo, learning a god, great game, throw) to find it later
- **Full scoreboard**: score, bans, team totals, the most valuable players on each side, then every player's rank change, kills, deaths and assists, damage, damage mitigated, gold, wards and items

### Your matches and session

![Matches tab](docs/images/matches.png)

- An SR graph for today's session, and a **Session card** you can copy straight into Discord
- A **rank goal** like "reach Gold 1" with a progress bar and a forecast of how many games it may take
- **Last 7 days**: your record, SR change, most played gods and a **Weekly card** to share
- Win rate **by role**, for the season and for the last 7 days
- Your record against every enemy god you have faced
- **Search your games** by player name, god or note, and filter them by tag
- A gentle **losing streak alert** that suggests a break, and an optional **evening summary** of the day's record and SR change

### Stats

![Stats tab](docs/images/stats.png)

- **God mastery**: games, win rate, kills, deaths and assists, damage and SR for every god you play, with trend lines, plus the aspects and items you use most on each one
- **When you play best**: your win rate by day of the week and time of day
- **Your sessions**: each session with its record and SR change, and how your first game of a session compares with your fifth
- **SR over time**, **win rate by game length** and **role trends** month by month
- **Your records**: most kills, most damage, longest win streak, biggest SR day and more
- **Gods to try**: hidden gems you win on, and gods that are slipping
- **Best teammates**: players who have been on your side in two or more of your saved matches
- **Players you meet most**: who keeps showing up in your matches, with your record with them on your team and against them
- **You and your duo**: the god pairs that win for you two, and your SR per game with your duo next to playing alone
- **Season timeline**: your SR across the season with each new rank, every patch, win runs, your peak and your best game marked
- **By patch**: your record and SR on each game update, and the gods you played most on it
- **Notes on enemy gods**: a short reminder on any god ("build anti-heal") that shows in the lobby when that god is against you
- **Last week's report**: the first time you open the app in a new week, last week's card opens by itself
- **Season splits** kept after they end
- **Ranked games only**: a switch in Settings that leaves casual games out of your streaks, session, last 7 days and evening summary (Stats has its own mode filter)
- **Export to a spreadsheet** (CSV file) for Excel or Google Sheets

### Rewards

- **Your Smite 2 Wrapped**: a highlight reel of this month, the last 3 months, this year or all time, ending with a card to share
- **Achievements**: 44 badges (two of them secret) with progress bars and a pop-up when you earn one; wear one as your **title** next to your name and on your Discord status
- **Daily and weekly challenges**: three small goals a day and two a week, with a streak for days you finish all three
- **Session recap**: when you stop playing, a card with your record, SR change, time played, gods and best game

![Challenges and achievements in the Rewards tab](docs/images/achievements.png)

### News

![Smite 2's patch notes in the News tab](docs/images/news.png)

- **Smite 2's patch notes and news**, newest first with dates, read from the game's official page on Steam
- **Gods you play** come first in every update, next to your record on them, with buffs and nerfs marked
- **Search a god or item** to see all its buffs, nerfs and other changes in one list, with names suggested as you type
- A **green dot** on the tab when something new is out

### Your data

![Settings, Your data](docs/images/your-data.png)

- **Backup and restore**: save your settings, game history, notes, tags and pins in one file, and restore it on a new PC
- **Automatic backups**: once a week the app makes a backup by itself and keeps the newest 4, which you can bring back from Settings › Your data
- **Your own player tags**: up to eight, each with your own name and emoji
- **Report a problem**: copy debug information (with player names left out), or open the log file and the data folder

### And more

- **Ctrl+K** jumps to any player, god, tab or setting, and Settings has its own search box
- **Match found alert**: a Windows notification when your next match shows up, with a sound of your choice (built in, or your own file)
- **Rank milestones**: a notification when you reach a new rank or a new season peak
- **Start with Windows**: opens quietly in the tray when you sign in, and alerts you when a match is found
- **Animations**: wins and losses glow, numbers count up, streaks get flames, and a new peak gets confetti. Windows' "reduce animations" setting turns them off
- **Make it yours**: seven accent colours, your own background picture or a god's art, four fonts and five text sizes, a roomy or compact layout, which tab the app opens on, the order of the tabs and which columns Scout shows
- **Keyboard shortcuts you choose** for the mini window, reading the ban screen, streamer mode and every view. Press **?** in the app to see them all
- **Duo partner**: follow a friend's account next to yours
- **Discord status**: your mode, god, match clock, rank and today's record on your Discord profile
- **Post to Discord**: rank-ups, session recaps and weekly cards in a channel of your own server
- **Rank role**: connect your Discord account to get your rank's role in [our Discord server](https://aaronhaist.github.io/smite2tracker/discord.html) (off unless you connect)
- **Rank ladder**: a weekly list of ranks and the biggest climb in our Discord server (off unless you turn it on)
- **What's new**: a short list of changes the first time you open a new version, and every version's changes in Settings
- **Fits your screen**: checked on laptops (1366 by 768), 1080p and 1440p
- **Updates itself**: asks at launch when a new version is out, or updates automatically between matches (never in the middle of one). If a new version fails to open twice, it offers to go back to the last one that worked

## Install

1. Download [Smite2Tracker.exe](https://github.com/AaronHaist/smite2tracker/releases/latest/download/Smite2Tracker.exe).
2. Run it. Windows SmartScreen may warn you because the app is not code-signed: click **More info**, then **Run anyway**.
3. On the last page, choose whether to open the app and add a desktop shortcut.
4. Search for your Smitesource name and pick your profile.

To uninstall, use Windows Settings › Apps › Installed apps.

To check a download, run `Get-FileHash .\Smite2Tracker.exe` in PowerShell and compare it with the SHA-256 under the release, or on the website's [updates page](https://aaronhaist.github.io/smite2tracker/updates.html), which lists every version.

## Privacy and fair play

- Reads only public pages (Smitesource at a gentle pace, and Smite 2's news on Steam), and keeps what it has read on your PC
- Never touches the Smite 2 program, its memory or its files
- Notes, tags and settings stay on your PC
- Once a day, and once more right after an update, it sends an anonymous check-in so the developer can see how the app is used: a random install ID, the app version, Windows version, language, screen size, your rank tier (no division), a rounded count of saved games, which features are on, and for the day before how long the app was open, at which hours, on which tabs, how many live matches it showed and whether Smitesource was blocking it. The counter also notes the country, region and city of the connection (not the IP address). While the app is open it also sends that random install ID and which tab is on screen every 5 minutes, so the top bar can show how many players are online. No names, player or match IDs, notes or settings are sent. Only if you connect Discord and choose to share it, the developer also sees your Discord name and ID next to those stats. Only if you turn on the rank ladder, your Discord ID and SR are kept for the weekly list in our Discord server. The website counts visits with GoatCounter and with the same anonymous counter (page, referring site, country and download clicks per day; no cookies, no IP addresses). The [privacy page](https://aaronhaist.github.io/smite2tracker/privacy.html) shows an example check-in, line by line. Nothing is sent before you agree to the terms, and Clear usage stats (Settings › Your data) deletes what was sent, feedback included.
- The Feedback button (top bar, or Settings › Problems) sends only what you type, any screenshots or video link you add, the app version and the random install ID, plus the debug info if you leave that box ticked (no player names). The staff of our Discord server see the message itself in a private channel. It sends nothing until you press Send.
- If Smitesource can't be reached or pauses the app for a moment, the app shows what it already has and keeps trying. It never makes up a roster.

Not affiliated with Hi-Rez Studios or Smitesource.

## License

Copyright © 2026 Aaron Haist. All rights reserved. You may download and use Smite 2 Tracker for your own personal use. It is free today; a paid version or paid features may come later. Copying, re-uploading, selling, modifying or reverse engineering it is not allowed. The full terms are in [LICENSE](LICENSE) and the [terms of use](https://aaronhaist.github.io/smite2tracker/terms.html). They and the [privacy policy](https://aaronhaist.github.io/smite2tracker/privacy.html) can change.
