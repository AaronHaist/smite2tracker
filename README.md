# Smite 2 Lobby

A Windows lobby scout for Smite 2. Find your public [Smitesource](https://smitesource.com) profile once, and the app keeps your lobby on screen: the live match when there is one, otherwise your last match until the next one starts.

It never attaches to Smite 2, reads its memory, or injects anything. It only opens public Smitesource pages, the same way a browser would.

## Screens

- **Lobby**: the live match when there is one, otherwise your last match. It opens in **Scout**, which fits on one screen with no scrolling: all ten players with rank, SR, season record and average K/D/A, usual roles, top 5 gods, and their own record on the god they locked this match. A letter badge marks players who queued together, and the top bar shows each team's average SR with a rough win-chance bar. Switch to **Picks** during the pick phase (the lobby opens there while someone is still picking) or **Scoreboard** for the full board. Every lobby screen and opened board scales itself to the window, so it fills a 1440p monitor and still fits at 1080p without scrolling.
- **Picks**: each enemy's usual roles (games per role and their first pick in role queue), rank and SR, and their top 5 gods from their season (a god's aspects count as one god), with a gold ring on comfort picks (8+ games, 55%+ win rate), banned and taken gods greyed out, and your own record against each god. A "Watch for" list pulls out their open comfort picks, your best open gods sit beside it, and your teammates' mains show underneath so you can see whose main you would take. Smitesource does not publish god-versus-god counter data, so this uses each player's own record and yours, not a counter list.
- **Player profiles**: click any name in the lobby or on a board to open that player's profile inside the app (rank, top gods, roles, recent games), with a link to the Smitesource page.
- **Typed names for ban phase**: Smitesource only lists a match on your profile once it is running, which can be after bans. On the Lobby, type the enemy names you see (comma separated, up to 5) and press Scout. Each name is looked up once on Smitesource's public player search, and Picks shows their roles and top 5 gods. It switches to the real lobby on its own as soon as Smitesource lists your match; Clear names goes back to your last match.
- **When the lobby switches**: the app checks your public profile every 15 seconds (every 10 seconds during a live match). The moment the profile lists a live match, the lobby switches to it, opens on Picks if anyone is still picking, and sends the match-found alert. The lobby header shows how long after the match's start time Smitesource listed it, and the Last match header sums up your recent matches (how many showed up during picks).
- **Mini window**: a small always-on-top lobby for a second monitor. Open it from the top bar. It closes with the main window.
- **Player notes**: tag anyone (good teammate, friend, carries, smurf, troll, toxic) and write a private note from the pencil on their lobby row or from their profile. Tags show next to their name in every lobby. Notes stay on this PC.
- **Played before**: "met 3×" marks players who were in one of your earlier matches, with how often they were with you or against you. The app opens one of your recent finished matches per check until your last 10 are on disk, then keeps every new one.
- **Session SR graph**: the lobby shows today's record and SR change; the Matches tab graphs SR after each game of the session (games less than 3 hours apart).
- **Session card**: the Session card button on the graph opens a shareable summary (start and end rank, W-L, K/D/A, every game's SR change, best game, most played). Copy image puts it on the clipboard for Discord and saves a PNG in Pictures › Smite 2 Lobby.
- **You vs enemy gods**: the Matches tab lists your record and K/D/A against every god enemies played in your saved matches, sorted by most faced, toughest or easiest. It grows as more matches are saved.
- **Duo partner**: pick a friend's profile in Settings. Their rank and session show in the lobby, and when their profile lists a live match before yours does, the lobby shows it right away.
- **Mini window hotkey**: Ctrl+Shift+M by default (changeable in Settings) shows or hides the mini window without taking focus from the game. It works when Smite 2 runs borderless or windowed.
- **Interface size**: Auto makes the app larger on big screens so the one-screen lobby fills the space; 100%, 125% and 150% are fixed choices.
- **Match found alert**: a Windows notification and a flashing taskbar button when your next match shows up on your profile. Turn it off in Settings (the gear).
- **Matches**: your profile header, recent form (oldest to newest), and your last 10 games with date, mode, god, role, K/D/A, damage, mitigated, gold, wards, items and SR change. Click a game for the full board.
- **Match board**: Order and Chaos with the score, bans, team totals (kills, gold, damage, mitigated, towers, phoenixes, titans, wards), MVP and SVP, then a row per player with role, portrait and level, rank (start › end), SR and change, K/D/A, damage and mitigated, gold and wards, and items.
- **Scoreboard backup** (Matches tab): drop a screenshot and the name column is read. This needs [Tesseract](https://github.com/UB-Mannheim/tesseract/wiki) installed and on PATH.

The win chance is only an estimate from average SR. It does not know picks, roles or form. The match alert depends on Smitesource listing the match on your profile, which can lag the in-game queue pop.

## How it reads Smitesource

Each lookup opens the public page in a hidden window and reads what that page already carries: the data embedded in the page and the match list the page loads for itself. No extra or private requests are made. Hidden pages skip pictures, fonts, styles and ads, up to three pages open at once, and everything is cached on disk (finished matches for good, profiles for about 8 seconds, other players' profiles for 30 minutes), so the app opens with your last lobby already on screen.

Your profile is checked every 15 seconds (every 10 seconds during a live match, once a minute while the window is minimized). If Cloudflare stops a page, what is on screen stays up.

Pictures (god portraits, rank shields, role and item icons) come from Smitesource's public image CDN.

## Firewall

The app opens no listening port. Chromium's local-network discovery, casting and peer-to-peer features are switched off, and the portable exe unpacks to the same folder every time, so Windows should not ask about network access.

## Install

`Smite2Lobby.exe` on the release page is a standard installer. It asks where to install (your Windows user by default), and its last page has two checkboxes: open the app now, and create a desktop shortcut. It adds a Start menu shortcut and lists Smite 2 Lobby under Installed apps so it can be uninstalled there. If you skipped the desktop shortcut, Settings (the gear) can add it later. Updates from inside the app run the new installer silently and reopen the app. Closing the window ends the app and its background pages.

The exe is not code-signed, so Windows SmartScreen warns on the first download (More info, then Run anyway). Updates installed from inside the app do not show the warning.

## Run from source

```bash
npm install
npm test
npm run desktop   # builds the window and opens it in Electron
npm run pack      # Windows: builds the installer at release-desktop/Smite2Lobby.exe
```

## Updates

The app checks GitHub releases on `AaronHaist/smite2tracker` and offers an Update button when a newer `Smite2Lobby.exe` is published. When one is available at launch, it asks once whether to update now. Tick **Update automatically** in Settings (or on that prompt) and it installs new versions by itself, waiting until a live match is over.
