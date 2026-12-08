# How Smite 2 Tracker works

Details for the curious. The [README](../README.md) has everything you need to use the app.

## How it reads Smitesource

Each lookup opens the public page in a hidden window and reads what that page already carries: the data embedded in the page and the match list the page loads for itself. No extra or private requests are made. Hidden pages skip pictures, fonts, styles and ads, up to three pages open at once, and everything is cached on disk (finished matches for good, profiles for about 8 seconds, other players' profiles for 30 minutes), so the app opens with your last lobby already on screen.

Your profile is checked every 15 seconds (every 10 seconds during a live match, once a minute while the window is minimized). If Cloudflare stops a page, what is on screen stays up.

Pictures (god portraits, rank shields, role and item icons) come from Smitesource's public image CDN.

## Firewall

The app opens no listening port. Chromium's local-network discovery, casting and peer-to-peer features are switched off, and the portable exe unpacks to the same folder every time, so Windows should not ask about network access.

## Run from source

```bash
npm install
npm test
npm run desktop   # builds the window and opens it in Electron
npm run pack      # Windows: builds the installer at release-desktop/Smite2Tracker.exe
```

## Updates

The app checks GitHub releases on `AaronHaist/smite2tracker` and offers an Update button when a newer `Smite2Tracker.exe` is published. When one is available at launch, it asks once whether to update now. Tick **Update automatically** in Settings (or on that prompt) and it installs new versions by itself, waiting until a live match is over.

### The rename from Smite 2 Lobby

Until 1.17 the app was called Smite 2 Lobby (`Smite2Lobby.exe`). Updating from an older version keeps everything:

- It installs over the old one, so Installed apps still shows a single entry, now named Smite 2 Tracker.
- Settings, saved matches and notes stay in `%APPDATA%\Smite2Lobby`, and the app keeps using that folder.
- The Start menu shortcut, the desktop shortcut and a taskbar pin are moved to the new name and exe. Saved cards move to Pictures › Smite 2 Tracker.
- Each release also carries `Smite2Lobby.exe` (the same installer), so old download links and older versions' Update button still work.

## Feature notes

- **When the lobby switches**: the app checks your public profile every 15 seconds (every 10 seconds during a live match). The moment the profile lists a live match, the lobby switches to it, opens on Picks if anyone is still picking, and sends the match-found alert. The lobby header shows how long after the match's start time Smitesource listed it, and the Last match header sums up your recent matches (how many showed up during picks).
- **Typed names** are each looked up once on Smitesource's public player search. An exact name wins; otherwise the closest result is used and labelled.
- **Top gods** fold a god's aspects into one row (Smitesource lists them separately).
- **Picks** has no god-versus-god counter data, because Smitesource does not publish any. It uses each player's own record and yours.
- **Win chance** is only an estimate from average SR. It does not know picks, roles or form.
- **Played before** opens one of your recent finished matches per check until your last 10 are saved, then keeps every new one.
- **Scoreboard backup** (Matches tab) reads the name column from a screenshot. It needs [Tesseract](https://github.com/UB-Mannheim/tesseract/wiki) installed and on PATH.
- **Last 7 days and by role** use the matches the app has already seen on your public profile (it keeps up to 800 locally). Nothing is fetched just for the recap.
- **Rank goal** measures progress from your SR when you set the goal to the SR where that tier starts. The "about N net wins" line assumes roughly 60 SR a game.
- **Losing-streak alert** fires once per streak, after the number of losses you choose in Settings, and only while you are still playing (last game within about 1.5 hours).
- **Match sounds** are generated in the app, or play your own mp3, wav, ogg or m4a (up to 5 MB). The file is copied into the app's folder.
- **Start with Windows** adds a sign-in entry that opens the app in the tray. While that is on, closing the window keeps it in the tray, so match alerts still arrive; right-click the tray icon to quit.
