# Game OST Player

Ad-free, honest game-soundtrack player on vanilla HTML/CSS/ES modules with a tiny Express server.

## Stack

- Client: plain HTML, CSS and native ES modules (no framework, no bundler).
- Server: Node.js + Express, serving only an allowlist of static directories.
- Audio: HTML5 `<audio>` for direct files (local `/audio` supports HTTP `Range`), the
  SoundCloud Widget API for controllable embeds, and Bandcamp embeds with honest
  "manage inside the widget" behaviour.
- YouTube is surfaced as an external link only — it is no longer embedded or auto-played.

## Run on Windows

```powershell
cd D:\ost-player
npm install
npm start
```

Open <http://127.0.0.1:3000>. `PORT` and `HOST` can be overridden via environment variables.

## Scripts

- `npm run dev` / `npm start` — run the server.
- `npm run lint` — syntax-check every JS file (cross-platform Node script).
- `npm run build` — syntax-check plus catalog integrity validation.
- `npm test` — unit and server tests (`node --test`).

## Add local audio

Drop files into `audio/` and reference them in the catalog as `audio: "/audio/file.mp3"`.
The server serves `/audio` with byte-range support, so seeking works without re-downloading.

## Data honesty

Tracks are classified by real capability, not by a blanket "verified" flag:

- `direct` — playable in-app from a direct URL/local file.
- `embed` — playable via SoundCloud/Bandcamp embed (with the widget's real limits).
- `external` — no in-app source; the app offers external links instead.

Catalog integrity is validated by `npm run build` and the test suite (unique stable IDs,
required fields, and detection of YouTube IDs shared between different tracks).
