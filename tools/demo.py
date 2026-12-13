"""Erzeugt eine Demo-Datenbank im Navidrome-Schema mit erfundenen Künstlern und Covern.

    python tools/demo.py demo
    ND_DB=demo/navidrome.db MUSIC_ROOT=demo/music python app/server.py
"""

import json
import random
import sqlite3
import sys
from datetime import datetime, timedelta
from pathlib import Path

from PIL import Image, ImageDraw

ARTISTS = [
    ("Neon Harbor", "Synthwave", 1986), ("The Paper Lanterns", "Indie Pop", 2019),
    ("Mira Okafor", "Soul", 2022), ("Kettle Drum Club", "Jazz", 1962),
    ("Static Orchard", "Alternative", 2008), ("Saltwater Choir", "Folk", 1999),
    ("Juno Vale", "Pop", 2023), ("Basement Satellites", "Rock", 1994),
    ("Okra & the Owls", "Indie Pop", 2016), ("Velvet Circuit", "Electronic", 2012),
    ("Lumen & Ash", "Electronic", 2024), ("Harlow Fields", "Folk", 2025),
]
NEW_IN_2026 = {"Lumen & Ash", "Harlow Fields"}
WORDS_A = ["Midnight", "Chrome", "Golden", "Paper", "Silver", "Quiet", "Electric", "Velvet", "Hollow",
           "Neon", "Salt", "Summer", "Static", "Honey", "Glass", "Northern", "Slow", "Little"]
WORDS_B = ["Drive", "Skies", "Light", "Hours", "Thread", "Tide", "Market", "Signal", "Kites", "Bloom",
           "Harbour", "Rooftop", "Echo", "Ember", "Postcards", "Lane", "Static", "Daybreak"]
PALETTE = ["#ff4632", "#cdf564", "#f573a0", "#2d46b9", "#f59b23", "#9bf0e1", "#6a2bd0", "#1d6b52"]

SCHEMA = """
CREATE TABLE user (id TEXT PRIMARY KEY, user_name TEXT, name TEXT);
CREATE TABLE library (id INTEGER PRIMARY KEY, path TEXT);
CREATE TABLE album (id TEXT PRIMARY KEY, embed_art_path TEXT);
CREATE TABLE media_file (id TEXT PRIMARY KEY, path TEXT, library_id INTEGER, title TEXT,
  artist TEXT, artist_id TEXT, album TEXT, album_id TEXT, album_artist TEXT, duration REAL,
  genre TEXT, year INTEGER, participants TEXT, has_cover_art INTEGER);
CREATE TABLE scrobbles (media_file_id TEXT, user_id TEXT, submission_time INTEGER);
"""


def cover(path, seed, title):
    rnd = random.Random(seed)
    a, b, c = rnd.sample(PALETTE, 3)
    img = Image.new("RGB", (600, 600), a)
    g = ImageDraw.Draw(img)
    for _ in range(rnd.randint(2, 4)):
        x, y, r = rnd.randint(-100, 600), rnd.randint(-100, 600), rnd.randint(120, 320)
        g.ellipse((x - r, y - r, x + r, y + r), fill=rnd.choice([b, c]))
    g.rectangle((0, 520, 600, 600), fill="#121212")
    g.text((24, 548), title.upper(), fill="#ffffff", font_size=28)
    img.save(path, quality=90)


def main(out):
    out = Path(out)
    music = out / "music"
    music.mkdir(parents=True, exist_ok=True)
    db = out / "navidrome.db"
    db.unlink(missing_ok=True)
    con = sqlite3.connect(db)
    con.executescript(SCHEMA)
    con.execute("INSERT INTO user VALUES ('u1', 'alex', 'Alex')")
    con.execute("INSERT INTO library VALUES (1, ?)", (str(music.resolve()),))

    rnd = random.Random(7)
    titles = rnd.sample([f"{x} {y}" for x in WORDS_A for y in WORDS_B], len(ARTISTS) * 12)
    tracks = []
    for ai, (artist, genre, year) in enumerate(ARTISTS):
        for half in range(2):
            names = titles[(ai * 2 + half) * 6:(ai * 2 + half + 1) * 6]
            album = names[0]
            alb_id = f"al{ai:02d}{half}"
            folder = music / artist / album
            folder.mkdir(parents=True, exist_ok=True)
            cover(folder / "cover.jpg", alb_id, album)
            con.execute("INSERT INTO album VALUES (?, '')", (alb_id,))
            for ti, title in enumerate(names):
                tid = f"t{ai:02d}{half}{ti}"
                rel = f"{artist}/{album}/{ti + 1:02d} {title}.mp3"
                (music / rel).touch()
                parts = json.dumps({"artist": [{"id": f"ar{ai}", "name": artist}]})
                con.execute("INSERT INTO media_file VALUES (?,?,1,?,?,?,?,?,?,?,?,?,?,1)",
                            (tid, rel, title, artist, f"ar{ai}", album, alb_id, artist,
                             rnd.randint(150, 300), genre, year + half, parts))
                tracks.append((tid, ai, (len(ARTISTS) - ai) ** 0.8 * (7 - ti) ** 1.3))

    day = datetime(2025, 3, 1)
    rows = []
    while day < datetime(2026, 12, 12):
        # Jeder Künstler hat seine Saison, neue Künstler erst ab 2026
        season = day.month % len(ARTISTS)
        pool = [(tid, w * (4 if ai == season else 1)) for tid, ai, w in tracks
                if day.year >= 2026 or ARTISTS[ai][0] not in NEW_IN_2026]
        ids, weights = zip(*pool)
        for _ in range(rnd.choice([0, 4, 8, 12, 16, 24])):
            hour = int(rnd.gauss(20, 3.5)) % 24
            ts = day + timedelta(hours=hour, minutes=rnd.randint(0, 59))
            rows.append((rnd.choices(ids, weights)[0], "u1", int(ts.timestamp())))
        day += timedelta(days=1)
    # Ein Tag in Dauerschleife
    loop = datetime(2026, 8, 14, 14)
    rows += [("t0000", "u1", int((loop + timedelta(minutes=4 * i)).timestamp())) for i in range(11)]
    con.executemany("INSERT INTO scrobbles VALUES (?,?,?)", rows)
    con.commit()
    print(f"{len(rows)} Scrobbles in {db}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "demo")
