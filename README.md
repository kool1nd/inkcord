# Inkcord

An e-ink-oriented Discord client that sends and reads messages **as your own user account** (not a bot).

## Project layout

```
inkcord/
├── server.js          # Node HTTP server + Discord API proxy
├── README.md
├── LICENSE
└── public/
    ├── index.html     # Main app shell
    ├── login.html     # Token login page
    ├── app.js         # UI logic
    ├── style.css      # Shared light/dark theme
    └── sample.svg
```

## Quick start

```bash
node server.js
```

Open http://127.0.0.1:3000 — you’ll land on the login page.

Paste your Discord **user token**. Check **Remember me for 30 days** (default) so the HttpOnly cookie persists and is refreshed on every visit. Uncheck it for a session-only cookie.

Optional environment variables:

| Variable   | Default     | Notes |
|------------|-------------|-------|
| `HOST`     | `127.0.0.1` | Bind address |
| `PORT`     | `3000`      | Port |
| `PASSWORD` | —           | Required if `HOST` is not localhost; enables HTTP Basic Auth |

## Features

- Real DMs and group DMs loaded from Discord (`/users/@me/channels`)
- Server folders and server order from Discord settings, with local folder expansion
- Server channels, message pagination, compose & send as your account
- Profile dialogs, display settings, manual screen flash
- **Light theme by default**; dark available in Settings
- Shared theme styles between login and app
- ⚙ gear button for Settings
- Auth token stored **only** in HttpOnly cookies (never in `localStorage`)
- Sliding 30-day cookie when “Remember me” is checked

## Important

Using a Discord **user token** this way violates Discord’s Terms of Service. Official bots are the supported path. Account action is possible. Use at your own risk and never share your token.
