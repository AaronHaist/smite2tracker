# Smite 2 lobby scout

A local board for one player’s public [Smitesource](https://smitesource.com) profile. It does not attach to Smite, read game memory, or call private endpoints.

## Run

```bash
cd /agent/smite2tracker
npm install
npm run dev
```

Open http://127.0.0.1:5173

The app is its own window. It fetches the public Smitesource pages itself. It does not open Chrome or Firefox, and it does not attach to Smite.

The in-game name is saved in this browser only. Log out clears it so someone else can type theirs. While the window is open, the public profile is checked about every 10 seconds for a live match. The current lobby stays on screen until a different match replaces it.

The Matches tab lists the last 10 games. Click one for that match's roster: both teams, gods, KDA, and SR.

## Windows app

Download the Windows app from the release:

https://github.com/AaronHaist/smite2tracker/releases/download/v1.5.0/Smite2Lobby.exe

That file is the whole app. Double-click it. While it is open it checks GitHub, and a newer release replaces this file and reopens the app.

If Cloudflare does not return the page, the board stays empty. You can drop a scoreboard screenshot instead. Only the name column is read: god on one line, player name under it. A line that is not confident is shown as unknown.

```bash
npm test
```
