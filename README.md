<div align="center">
  <img src="./icon.svg" alt="Inkcord icon" width="96" height="96" />
  <h1>Inkcord</h1>
  <p><strong>A browser-based Discord client designed for e-ink displays.</strong></p>
  <p>Read and send messages with a clean, high-contrast interface.</p>
  <p>
    <img src="https://img.shields.io/badge/Runtime-Node.js-333333?style=flat-square" alt="Node.js runtime" />
  </p>
</div>

---

Live Site: [inkcord.onrender.com](https://inkcord.onrender.com) (free plan, build command is npm install and start command is npm start)

---

## Features

- Direct messages and group DMs from Discord
- Server folders, server ordering, and local folder expansion
- Server channels, message pagination, and message composition
- Searchable emoji pickers for messages and reactions, with local artwork for e-ink browsers
- Server emotes in server channels, including other servers’ emotes for Nitro accounts
- Profile dialogs, display settings, and manual screen flash
- Light theme by default, with a dark theme in Settings
- Auth token stored in HttpOnly cookies rather than `localStorage`
- Optional sliding 30-day cookie when “Remember me” is checked

## Emoji artwork

Unicode emoji are rendered using [Twemoji 15.1.0](https://github.com/jdecked/twemoji/tree/v15.1.0) graphics, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The original graphics and license are in `public/emoji-art`. Emoji without matching artwork use their names as a fallback. Server emotes use Discord’s image CDN.

## Quick start

From the project directory, run

```bash
node server.js
```

Open [localhost:10000](localhost:10000).

Paste your Discord user token. “Remember me” is enabled by default and keeps the HttpOnly cookie for 30 days, refreshing it on each visit. Uncheck it for a session-only cookie.

### Environment variables

| Variable | Default | Notes |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Bind address |
| `PORT` | `3000` | Server port |
| `PASSWORD` | — | Required if `HOST` is not localhost; enables HTTP Basic Auth |

## Project layout

```text
inkcord/
├── server.js       # Node HTTP server
├── index.html      # Main app shell
├── login.html      # Login page
├── app.js          # UI logic
├── style.css       # Light and dark themes
├── icon.svg        # App icon
├── logo.svg        # Wordmark
├── public/         # Public assets
├── scripts/        # Project scripts
├── tests/          # Tests
└── LICENSE
```

## Important

**Using a Discord user token this way violates Discord’s Terms of Service.** Account action is possible. Use at your own risk and never share your token.

<img width="552" height="288" alt="image" src="https://github.com/user-attachments/assets/172e9203-84ad-4e78-82d9-e1fb92b2588b" />
