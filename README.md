<p align="center">
  <img src="build/icon.png" width="96" alt="Smite 2 Tracker logo" />
</p>

<h1 align="center">Smite 2 Tracker</h1>

<p align="center">
  Scout every player in your Smite 2 match: ranks, usual roles, top gods and what they are likely to pick.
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

![Scout view of a full lobby](docs/images/scout.png)

## What it does

Pick your public [Smitesource](https://smitesource.com) profile once. The app keeps your lobby on screen: the live match when there is one, otherwise your last match until the next one starts. In the first minutes of a match, while Smitesource shows "roster pending", the lobby lists all ten players with their profiles until the teams are split.

It never attaches to Smite 2, reads its memory or puts anything on top of the game. It only opens public Smitesource pages, the same way a browser would.

## Features

### Scout the whole lobby

All ten players on one screen with rank, SR, season record, K/D/A, usual roles, top 5 gods and their record on the god they locked. Players who queued together get a matching letter, and the top bar shows each team's average SR with a win-chance bar.

### Picks and ban phase

![Picks view](docs/images/picks.png)

Each enemy's usual roles and top 5 gods, with a gold ring on comfort picks and banned or taken gods greyed out. A **Watch for** list pulls out their open comfort picks, your best open gods sit beside it, and your teammates' mains show underneath. During ban phase, before Smitesource lists the match, press **Ctrl+Shift+B** (or paste a screenshot) and the app reads the enemy names off your screen and scouts them, or type them and press **Scout**. The names are read on your PC; nothing is uploaded.

- **Ban ideas**: open gods that several enemies are comfortable on
- **Favourite gods** starred in Picks, with your record and whether they are still open
- **Avoid list**: tag a player ⛔ Avoid and get a warning when they land in your lobby

### Full scoreboard

![Scoreboard](docs/images/scoreboard.png)

Score, bans, team totals, MVP and SVP, then every player's rank change, K/D/A, damage, mitigated, gold, wards and items.

### Your matches and session

![Matches tab](docs/images/matches.png)

- An SR graph for today's session and a **Session card** you can copy straight into Discord
- A **rank goal** like "reach Gold 1" with a progress bar, here and in the lobby
- **Last 7 days**: record, SR change, most played gods and a **Weekly card** to share
- Win rate **by role**, for the season and for the last 7 days
- A gentle **losing-streak alert** that suggests a break
- Recent form and your last 10 games, each one opening its full board
- Your record against every enemy god you have faced

### In the match

- **SR preview**: about how much SR a win or a loss is worth, estimated from your recent games and the teams' average SR
- **Match timer** with spoken Gold Fury and Fire Giant alerts. It starts by itself from the game clock Smitesource lists for your live match; mark kills with hotkeys. It shows in the top bar and the mini window
- **Streamer-safe mode** hides other players' names, your notes and tags

### Stats

- **God mastery**: games, win rate, KDA, damage and SR for every god you play, with trend lines and a per-game chart
- **Match history filters** by date, role, god and mode, across every game the app has saved (up to 800)
- **Export to CSV** for Excel or Google Sheets

### And more

- **Mini window**: a small always-on-top lobby for a second monitor, with a hotkey (Ctrl+Shift+M) to show or hide it
- **Match found alert**: a Windows notification when your next match shows up, with a sound of your choice (built-in or your own file)
- **Start with Windows**: opens quietly in the tray at sign-in and alerts you when a match is found
- **Make it yours**: seven accent colours, your own background picture or a god's art, four fonts and five text sizes, a comfy or compact layout, which tab the app opens on and the order of the tabs, and which columns Scout shows
- **Hotkeys you choose** for the mini window, ban-screen reading, the timer, streamer mode and every view
- **Player notes and tags**: mark teammates as good, friend, toxic, troll, smurf or carry. Notes stay on your PC.
- **Played before**: a "met 3×" marker on players from your earlier matches
- **Duo partner**: follow a friend's account next to yours
- **Fits your screen**: every screen scales to the window, from 1080p to 1440p and up
- **Updates itself**: asks at launch when a new version is out, or updates automatically between matches

## Install

1. Download [Smite2Tracker.exe](https://github.com/AaronHaist/smite2tracker/releases/latest/download/Smite2Tracker.exe).
2. Run it. Windows SmartScreen may warn because the app is not code-signed: click **More info**, then **Run anyway**.
3. On the last page, choose whether to open the app and add a desktop shortcut.
4. Search for your Smitesource name and pick your profile.

To uninstall, use Windows Settings › Apps › Installed apps.

## Privacy and fair play

- Reads public Smitesource pages only, at a gentle pace, with results cached on your PC
- Never touches the Smite 2 process, memory or files
- Notes, tags and settings stay on your PC
- If Smitesource can't be reached, the app shows what it already has. It never makes up a roster.

Not affiliated with Hi-Rez Studios or Smitesource.
