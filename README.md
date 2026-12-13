# Navidrome Wrapped

**A Spotify-Wrapped-style year in review for your own [Navidrome](https://www.navidrome.org/) server.**
It reads the scrobbles straight from the Navidrome database and turns them into a tap-through story
with song snippets, cover art and a shareable summary card. Nothing leaves your server.

![Slides from Navidrome Wrapped](docs/preview.png)

<sub>Screenshots use the bundled demo data (made-up artists and generated covers).</sub>

## What it shows

- Minutes, plays, distinct tracks and artists
- First song of the year, song of the year, top 5 songs
- #1 artist, top 5 artists, top albums
- Prime time (hour of day), favourite weekday, record day, longest streak
- Repeat mode: the song you played the most on a single day
- Top artist per month, new discoveries, genres, oldest song (only if your data has them)
- Your listener type and a summary card you can save as an image (1080×1920, story format)

Every slide plays a snippet of the song it talks about. English and German are built in.

## Quick start (Docker)

```sh
curl -O https://raw.githubusercontent.com/bonbon08/navidrome-wrapped/main/docker-compose.yml
NAVIDROME_DATA=/path/to/navidrome/data MUSIC_DIR=/path/to/music docker compose up -d
```

Then open `http://your-server:8091`. You can also put `NAVIDROME_DATA`, `MUSIC_DIR` and `TZ` in a `.env` file
next to `docker-compose.yml`.

Requirements:

- Navidrome **0.58 or newer** (that's when the `scrobbles` table was added). Only plays from then on are counted.
- The music folder mounted at the same path as in your Navidrome container (usually `/music`).
  If it differs, set `MUSIC_ROOT` to the path inside the Wrapped container.

The database is opened **read-only**; Navidrome stays the only writer.

> **No login.** Anyone who can reach the port sees the stats of every user and can play the song snippets.
> Keep it on your LAN/VPN or put it behind your reverse proxy's auth (Authelia, Authentik, basic auth …).

## Usage

- Tap right: next, tap left: back, press and hold: pause
- Keyboard: arrow keys, space (pause), `m` (sound)
- URL options: `?year=2025`, `?year=all`, `?user=name`, `?lang=en|de` (default: browser language)

## Try it without a server

```sh
pip install mutagen pillow
python tools/demo.py demo
ND_DB=demo/navidrome.db MUSIC_ROOT=demo/music python app/server.py
```

Open `http://localhost:8090`. `#5` in the URL jumps to slide 5, `?still` turns animations off.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `ND_DB` | `/navidrome/navidrome.db` | Path to the Navidrome database |
| `MUSIC_ROOT` | library path from the DB | Where the music is mounted, if it differs from Navidrome |
| `TZ` | `Europe/Berlin` | Time zone for hours, days and years |
| `PORT` | `8090` | Port inside the container |

## Deutsch

Jahresrückblick im Stil von Spotify Wrapped für den eigenen Navidrome-Server. Die Oberfläche gibt es auf
Deutsch und Englisch: Sie folgt der Browsersprache, `?lang=de` erzwingt Deutsch. Start und Einstellungen
wie oben beschrieben.

## License

MIT. Not affiliated with Navidrome or Spotify.
