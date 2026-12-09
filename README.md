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

It never attaches to Smite 2, reads its memory or puts anything on top of the game. It only opens public Smitesource pages, the same way a web browser would.

> [!IMPORTANT]
> **Scout is only as quick as Smitesource.** The app learns who is in your match from Smitesource's live game page, and it looks each player up on Smitesource too. Smitesource often lists a match only after the game has started, so during ban phase and god selection there is usually nothing to show yet. You can read the enemy names off your screen or type them in (see [Picks and ban phase](#picks-and-ban-phase)), but each name still has to be found with Smitesource's player search, so a misread name can bring up the wrong player, and a player Smitesource does not know cannot be looked up at all. Treat Scout as a helping hand, not a sure thing.

## Features

### Scout the whole lobby

All ten players on one screen. For each player you see their rank and skill rating (SR), their wins and losses this season, their average kills, deaths and assists, the roles they usually play, their five most played gods, and their record on the god they locked in.

- **Recent form**: each player's last five results, their record today, any winning or losing run, and gods they have played lately
- **Team summaries**: each team's average SR, average win rate, total games and number of comfort picks, with a win chance bar
- **Role clash warning** when two of your teammates usually play the same role
- **Party markers**: players who queued together get a matching letter
- **Played before**: a "met 3 times" marker on players from your earlier matches
- **Friend alert**: a banner when a player you tagged Friend is in a match
- **Copy lobby** to paste everyone's ranks into Discord

### Compare

![Compare yourself with another player](docs/images/compare.png)

Put yourself next to your duo partner or anyone in the lobby: rank, season record, win rate, roles, last five games, today's record and your top gods side by side, plus how often you have played against each other.

### Picks and ban phase

![Picks view](docs/images/picks.png)

Each enemy's usual roles and top five gods, with a gold ring on their comfort picks and banned or taken gods greyed out. A **Watch for** list pulls out the comfort picks they can still take, your own best open gods sit beside it, and your teammates' mains show underneath.

Before Smitesource lists the match, press **Ctrl+Shift+B** (or paste a screenshot) and the app reads the enemy names off your screen and looks them up, or type the names yourself and press **Scout**. The names are read on your PC and nothing is uploaded. Each name is then searched on Smitesource, so check the "closest match" label if a name came out wrong.

- **Ban ideas**: open gods that several enemies are comfortable on
- **Favourite gods** starred in Picks, with your record on each and whether it is still open
- **Avoid list**: tag a player Avoid and get a warning when they land in your lobby

### In the match

![The mini window](docs/images/mini.png)

- **Match timer** that starts by itself from the game clock Smitesource lists for your live match, with spoken Gold Fury and Fire Giant alerts. Mark kills with a hotkey or the Taken button
- **Skill rating preview**: roughly how much SR a win or a loss is worth, estimated from your recent games and both teams' average SR
- **Mini window**: a small always-on-top lobby for a second monitor or a corner of your screen. You can make it see-through and let clicks pass through it to the game
- **Streamer-safe mode** hides other players' names, your notes and your tags

### After the match

![Match recap](docs/images/recap.png)

- **Match recap**: when a match you watched live ends, a summary of how you did next to your team and the whole lobby, and how it compares with your usual games on that god
- **Notes on your matches**: write down what happened. Notes stay on your PC and go into the spreadsheet export
- **Full scoreboard**: score, bans, team totals, the most valuable players on each side, then every player's rank change, kills, deaths and assists, damage, damage mitigated, gold, wards and items

![Full scoreboard](docs/images/scoreboard.png)

### Your matches and session

![Matches tab](docs/images/matches.png)

- An SR graph for today's session, and a **Session card** you can copy straight into Discord
- A **rank goal** like "reach Gold 1" with a progress bar, here and in the lobby
- **Last 7 days**: your record, SR change, most played gods and a **Weekly card** to share
- Win rate **by role**, for the season and for the last 7 days
- A gentle **losing streak alert** that suggests a break
- Your recent games, each one opening its full scoreboard
- Your record against every enemy god you have faced

### Stats

![Stats tab](docs/images/stats.png)

- **God mastery**: games, win rate, kills, deaths and assists, damage and SR for every god you play, with trend lines, plus the aspects and items you use most on each one
- **When you play best**: your win rate by day of the week and time of day
- **Game number in a session**: whether your first games of the night go better than your fifth
- **SR over time** and **win rate by game length**
- **Best teammates**: players who have been on your side in two or more of your saved matches
- **Ranked games only**: a switch in Settings that leaves casual games out of your streaks, session, last 7 days and stats
- **Match history filters** by date, role, god and mode, across every game the app has saved (up to 800)
- **Export to a spreadsheet** (CSV file) for Excel or Google Sheets

### Your data

![Settings, Your data](docs/images/your-data.png)

- **Backup and restore**: save your settings, game history, notes and tags in one file, and restore it on a new PC
- **Your own player tags**: up to eight, each with your own name and emoji, next to the built-in ones (good, friend, toxic, troll, smurf, carry)
- **Report a problem**: copy debug information (with player names left out), or open the log file and the data folder

### And more

- **Lane chip**: the enemy in your role, with their record on their god and recent form
- **Pin a player** to keep them at the top of their team, and click **met 2×** to open your last match with or against someone
- **Tilt warning** on players with 3 or more losses in a row today
- **Duo record**: your win rate with your duo and without them
- **Rate teammates** after a match (👍 Good teammate, 👎 Avoid)
- **Rank milestone** and **daily summary** notifications
- **Ctrl+K** jumps to any player, god, tab or setting
- **Search and tag your games** on the Matches tab
- **Stats extras**: rank goal forecast, personal records, role trends, gods to try, and season splits kept after they end
- **Settings search** and the full **What's new** history in Settings
- **Update rollback**: if a new version fails to open twice, the app offers to go back to the last one that worked
- **Friends tab**: everyone you tagged Friend, who is in a match right now, their rank, last games and today's record, and your record together. Add or remove friends there, and use the bell to choose whose matches notify you
- **Friends watch list**: a Windows notification when a player you tagged Friend goes into a match (off until you turn it on in Settings or on the Friends tab)
- **Match found alert**: a Windows notification when your next match shows up, with a sound of your choice (built in, or your own file)
- **Start with Windows**: opens quietly in the tray when you sign in, and alerts you when a match is found
- **Make it yours**: seven accent colours, your own background picture or a god's art, four fonts and five text sizes, a roomy or compact layout, which tab the app opens on, the order of the tabs and which columns Scout shows
- **Keyboard shortcuts you choose** for the mini window, reading the ban screen, the timer, streamer mode and every view. Press **?** in the app to see them all
- **Player notes and tags** that stay on your PC
- **Duo partner**: follow a friend's account next to yours
- **Recent players** you opened show under the search box
- **What's new**: a short list of changes the first time you open a new version
- **Fits your screen**: every screen scales to the window, from 1080p to 1440p and up
- **Updates itself**: asks at launch when a new version is out, or updates automatically between matches (never in the middle of one)

## Install

1. Download [Smite2Tracker.exe](https://github.com/AaronHaist/smite2tracker/releases/latest/download/Smite2Tracker.exe).
2. Run it. Windows SmartScreen may warn you because the app is not code-signed: click **More info**, then **Run anyway**.
3. On the last page, choose whether to open the app and add a desktop shortcut.
4. Search for your Smitesource name and pick your profile.

To uninstall, use Windows Settings › Apps › Installed apps.

## Privacy and fair play

- Reads public Smitesource pages only, at a gentle pace, and keeps what it has read on your PC
- Never touches the Smite 2 program, its memory or its files
- Notes, tags and settings stay on your PC
- If Smitesource can't be reached or pauses the app for a moment, the app shows what it already has and keeps trying. It never makes up a roster.

Not affiliated with Hi-Rez Studios or Smitesource.
