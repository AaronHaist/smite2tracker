# Smite 2 Lobby

A Windows lobby scout for Smite 2. Find your public [Smitesource](https://smitesource.com) profile once, and the app keeps your lobby on screen: the live match when there is one, otherwise your last match until the next one starts.

It never attaches to Smite 2, reads its memory, or injects anything. It only opens public Smitesource pages, the same way a browser would.

## Screens

- **Lobby / Scout**: during a live match, one screen shows all ten players with rank, SR, season record and average K/D/A, usual roles, and top 5 gods with games and win rate. Switch to **Scoreboard** for the full board.
- **Lobby**: your rank shield, SR, peak, win/loss and usual gods; recent form (oldest to newest, click any game); and the match board. During a live match the board adds each player's rank and usual gods from their public profile.
- **Matches**: your last 10 games with date, mode, god, role, K/D/A, damage, mitigated, gold, wards, items and SR change. Click a row for the full board.
- **Match board**: Order and Chaos with the score, bans, team totals (kills, gold, damage, mitigated, towers, phoenixes, titans, wards), MVP and SVP, then a row per player with role, portrait and level, rank (start › end), SR and change, K/D/A, damage and mitigated, gold and wards, and items.
- **Scoreboard backup**: drop a screenshot and the name column is read. This needs [Tesseract](https://github.com/UB-Mannheim/tesseract/wiki) installed and on PATH.

## How it reads Smitesource

Each lookup opens the public page in a hidden window and reads what that page already carries: the data embedded in the page and the match list the page loads for itself. No extra or private requests are made. Hidden pages skip pictures, fonts, styles and ads, up to three pages open at once, and everything is cached on disk (finished matches for good, profiles for about 8 seconds, other players' profiles for 30 minutes), so the app opens with your last lobby already on screen.

Your profile is checked every 15 seconds (every 10 seconds during a live match, once a minute while the window is minimized). If Cloudflare stops a page, what is on screen stays up.

Pictures (god portraits, rank shields, role and item icons) come from Smitesource's public image CDN.

## Firewall

The app opens no listening port. Chromium's local-network discovery, casting and peer-to-peer features are switched off, and the portable exe unpacks to the same folder every time, so Windows should not ask about network access.

## Install

`Smite2Lobby.exe` on the release page is a one-click installer. It installs for your Windows user only, adds desktop and Start menu shortcuts, and lists Smite 2 Lobby under Installed apps so it can be uninstalled there. Updates from inside the app run the new installer silently and reopen the app. Closing the window ends the app and its background pages.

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
