# How Smite 2 Tracker works

Details for the curious. The [README](../README.md) has everything you need to use the app.

## How it reads Smitesource

Each lookup opens the public page in a hidden window and reads what that page already carries: the data embedded in the page and the match list the page loads for itself. No extra or private requests are made. Hidden pages skip pictures, fonts, styles and ads, up to three pages open at once, and everything is cached on disk (finished matches for good, profiles for about 8 seconds, other players' profiles for 30 minutes), so the app opens with your last lobby already on screen.

Your profile is checked about every 30 seconds (once a minute while the window is minimized), each wait moved a little so the checks don't come at an exact beat. After 20 minutes without a match, and with Smite 2 closed, checks pause until you come back. If Cloudflare stops a page, what is on screen stays up.

Pictures (god portraits, rank shields, role and item icons) come from Smitesource's public image CDN.

## Firewall

The app opens no listening port. Chromium's local-network discovery, casting and peer-to-peer features are switched off, and the portable exe unpacks to the same folder every time, so Windows should not ask about network access.

## Updates

The app checks GitHub releases on `AaronHaist/smite2tracker` and offers an Update button when a newer `Smite2Tracker.exe` is published. When one is available at launch, it asks once whether to update now. Tick **Update automatically** in Settings (or on that prompt) and it installs new versions by itself, waiting until a live match is over.

### The rename from Smite 2 Lobby

Until 1.17 the app was called Smite 2 Lobby (`Smite2Lobby.exe`). Updating from an older version keeps everything:

- It installs over the old one, so Installed apps still shows a single entry, now named Smite 2 Tracker.
- Settings, saved matches and notes stay in `%APPDATA%\Smite2Lobby`, and the app keeps using that folder.
- The Start menu shortcut, the desktop shortcut and a taskbar pin are moved to the new name and exe. Saved cards move to Pictures › Smite 2 Tracker.
- Each release also carries `Smite2Lobby.exe` (the same installer), so old download links and older versions' Update button still work.

## Feature notes

- **When the lobby switches**: the app checks your public profile about every 30 seconds. The moment the profile lists a live match, the lobby switches to it, opens on Picks if anyone is still picking, and sends the match-found alert. The lobby header shows how long after the match's start time Smitesource listed it, and the Last match header sums up your recent matches (how many showed up during picks).
- **Typed names** are each looked up once on Smitesource's public player search. An exact name wins; otherwise the closest result is used and labelled.
- **Top gods** fold a god's aspects into one row (Smitesource lists them separately).
- **Picks** has no god-versus-god counter data, because Smitesource does not publish any. It uses each player's own record and yours.
- **Win chance** is only an estimate from average SR. It does not know picks, roles or form.
- **Played before** opens one of your recent finished matches per check until your last 10 are saved, then keeps every new one.
- **Reading the ban screen** uses [tesseract.js](https://github.com/naptha/tesseract.js) with the English model that ships inside the app, so it works offline and nothing leaves your PC. The hotkey captures the screen under your mouse (Smite 2 in borderless or windowed mode; exclusive full screen can capture black). Your own name on one side tells the app which side is the enemy; otherwise you tick the names. Names are matched with the same player search as typed names, so a misread letter can pick the wrong player: check the "closest match" label.
- **Ban ideas** add up each enemy's top 5 gods (comfort picks count double), leaving out banned and locked gods. There is still no counter data.
- **Who to pick and ban** (Matches tab) uses only your own wins and losses. Picks are gods you win at least half your games on. Bans are enemy gods you win less than half your games against, over 3 or more saved games, leaving out your own best picks because a ban takes the god from you too. Small samples count for less, so 0 of 4 ranks above 0 of 3. **Avoid** (your own gods) and **You beat** (enemy gods) also need 3 or more games. The KDA is yours in those games.
- **SR preview** averages the SR change on your last 30 games that list one, then leans it on the win chance from average SR (favourites win a little less, underdogs a little more). Smitesource does not publish the real formula, so treat it as a ballpark.
- **Match timer**: removed in 1.41. Smitesource reports Gold Fury and Fire Giant kills minutes late, so the timer could not be exact.
- **God mastery and history filters** use the games the app has saved from your profile (every one it has seen, up to 20,000). The CSV has one row per game.
- **Scoreboard backup** (Matches tab) reads the name column from a screenshot with the same built-in reader as the ban screen, so nothing extra needs installing.
- **Last 7 days and by role** use the matches the app has already seen on your public profile. Nothing is fetched just for the recap.
- **Rank goal** measures progress from your SR when you set the goal to the SR where that tier starts. The "about N net wins" line assumes roughly 60 SR a game.
- **Losing-streak alert** fires once per streak, after the number of losses you choose in Settings, and only while you are still playing (last game within about 1.5 hours).
- **Match sounds** are generated in the app, or play your own mp3, wav, ogg or m4a (up to 5 MB). The file is copied into the app's folder.
- **Start with Windows** adds a sign-in entry that opens the app in the tray. While that is on, closing the window keeps it in the tray, so match alerts still arrive; right-click the tray icon to quit.
- **Recent form** in the lobby comes from each player's public match list, which the app already opens for their rank and top gods: the last 5 results, today's record, a run of 3 or more, and gods played lately that are not in their season top 5. "New account?" means fewer than 40 games this season with a 68%+ win rate or a 4.5+ KDA. It is a hint, not proof.
- **Role clash** compares each teammate's first-pick role (or most-played role).
- **Compare** puts you next to another player using both public profiles. "Recent games" compares your last 20 saved games with their last games from their public match list. Head to head comes from the boards the app has saved.
- **Match recap** opens once when a match you watched live ends. Your note on a match is kept on this PC and goes into the CSV export.
- **Mini window overlay**: lower its see-through level in Settings › Look, and use the click-through hotkey so clicks reach the game. Press the hotkey again to use the mini window.
- **Insights** (God mastery tab) use your saved history only: win rate by weekday and time of day (the best slot needs 5+ games), your sessions (a session is games with less than 3 hours between them; the list shows each one's date, record and SR change, and the tiles show your win rate by game number inside a session), SR after each game, and win rate by game length.
- **Best teammates** come from saved boards: anyone on your side in 2 or more of them. "Load 20 older games" opens older boards one at a time, which also fills in "played before" and your record against gods.
- **Ranked games only** (Settings) limits streaks, the session, the last 7 days and the evening summary to ranked games. The Stats tab has its own mode filter.
- **Aspects and builds** on a god compare base and aspect win rates and list the items you buy most, from the item icons on your saved games.
- **Backup** (Settings › Your data) saves your settings, game history, notes, tags and the boards of your own matches in one JSON file. Restoring merges it with what is already there; settings and the tracked player come from the backup.
- **Friends watch list** (off by default) opens the public profile of each player you tagged Friend, one at a time, so each is checked about every 3 minutes (with more than 3 friends, one profile a minute in turn; up to 20 friends). It notifies once per match, except for friends whose bell is off on the Friends tab. It pauses during your own live match, so your lobby loads first. The Friends tab reads only pages the app already saved; its Check now button opens every friend's profile again, two at a time with a short gap, and stops if Smitesource stops a page.
- **Saving**: settings, notes and the lobby go in `scout-cache.json`; game history, match boards and other players' profiles go in `scout-cache.history.json`, `scout-cache.matches.json` and `scout-cache.profiles.json`, so a small change only rewrites the small file. Each file keeps a `.bak` copy.
- **Cloudflare pauses**: while blocked, checks wait 30 seconds, then 1, 2 and 4 minutes, and go back to normal after the first good check. If Cloudflare blocks your whole connection, the app opens nothing for 30 minutes, then tries once.
- **Your own tags**: up to 8, each a name and an emoji, next to the built-in tags.
- **Debug info and log**: "Copy debug info" leaves player names out. The log file (`log.txt` in the data folder) keeps errors and crashes, up to about 0.5 MB plus one older file.
- **What's new** opens once after an update, from the same plain-words list the release page uses (`server/changelog.js`).
- **Screen check**: every pull request opens each screen at 1080p and 1440p with sample data and fails on any page error; the screenshots are saved with the run.
- **Update rollback**: each start writes `boot.json` in the data folder and marks it good 8 seconds after the window loads. If a version fails to get that far twice in a row, the next start offers to download and install the last version that worked (from GitHub releases, checked against its sha256).
- **Desktop smoke test**: the release workflow opens the built Windows app once with `--smoke-test` (empty data in a temp folder) and fails the build if the window does not draw.
- **Post to Discord** (2.03): posts go straight from the app to the webhook address you paste in Settings › Discord, at most 20 an hour, and never ping anyone. The address stays on your PC and is left out of backups and debug info.
- **Rank role** (2.03): Connect Discord opens Discord's permission page in your browser. The answer comes back to the app on your own PC (`127.0.0.1`, port 47823, open only while it waits, 5 minutes at most). The key it gets is kept in `discord-link.bin`, encrypted by Windows. When your tier changes, the app sends Discord the new tier and your Smite 2 name, and the bot swaps your rank role in our server. The role is checked again every 12 hours while the app is open (every 30 minutes until you join the server).
- **Sharing your Discord name** (2.04): connecting asks if you want to share it. If you do, the counter keeps your Discord ID and name next to your install ID for the developer's private stats page, and the app refreshes them weekly. Turning it off, Disconnect and Clear usage stats remove them.
- **Anonymous daily check-in** (1.74): the first time it runs, the installed app makes up a random install ID and keeps it in `usage.json` in the data folder. On each day the app is open, and once more right after an update (2.06), it checks in with that ID, the app version, whether test versions are on, Windows 10 or 11, the app language, the main screen's size, your rank tier without the division (like "Gold"), the number of saved games rounded down (0, 1, 10, 25, 50, 100, 250, 500 or 1000+), which features are on (Discord status, friends watch list, mini window, duo, rank goal, streamer mode, start with Windows, automatic updates, custom background, evening summary, ranked only) and whether it is the installer or portable app. Every 5 minutes it notes, for that day, minutes open, which UTC hours, minutes on each tab, minutes Smitesource was blocking it and how many different live matches it showed; that day's summary goes out with the next day's check-in. Live match IDs stay on your PC; only the count is sent. The counter adds the country, region and city Cloudflare reports for the connection and keeps no IP address. No player names, player or match IDs, notes or settings are sent. While the app is open it also sends the install ID every 5 minutes (1.75), and which tab is on screen when the window is showing, so the top bar can show players online now and users in all; hover it for today and the last 30 days. "Copy debug info" shows the first 8 characters of the install ID, and from 2.02 so does Settings › Your data. From 2.00 none of this is sent until you agree to the terms of use and privacy policy, and Clear usage stats (Settings › Your data) deletes the install's records and feedback from the counter and starts over with a new one.
