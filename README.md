# Smite 2 Lobby

A Windows lobby scout for Smite 2. Find your public [Smitesource](https://smitesource.com) profile once, and the app keeps your lobby on screen: the live match when there is one, otherwise your last match until the next one starts.

It never attaches to Smite 2, reads its memory, or injects anything. It only opens public Smitesource pages, the same way a browser would.

## Screens

- **Lobby**: the live match when there is one, otherwise your last match. It opens in **Scout**, which fits on one screen with no scrolling: all ten players with rank, SR, season record and average K/D/A, usual roles, top 5 gods, and their own record on the god they locked this match. A letter badge marks players who queued together, and the top bar shows each team's average SR with a rough win-chance bar. Switch to **Scoreboard** for the full board, sized to fit one screen too.
- **Player profiles**: click any name in the lobby or on a board to open that player's profile inside the app (rank, top gods, roles, recent games), with a link to the Smitesource page.
- **Mini window**: a small always-on-top lobby for a second monitor. Open it from the top bar. It closes with the main window.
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

The app checks GitHub releases on `AaronHaist/smite2tracker` and offers an Update button when a newer `Smite2Lobby.exe` is published.
