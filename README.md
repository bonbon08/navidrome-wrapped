# Navidrome Wrapped

Ein Jahresrückblick im Stil von Spotify Wrapped für den eigenen [Navidrome](https://www.navidrome.org/)-Server.
Die Daten kommen direkt aus der Navidrome-Datenbank (Tabelle `scrobbles`, gibt es seit Navidrome 0.58).
Nichts verlässt den Server.

## Was es zeigt

Als Story zum Durchtippen, mit Hörproben der jeweiligen Songs:

- Minuten, Plays, verschiedene Titel und Künstler
- erster Song des Jahres, Song des Jahres, Top 5 Songs
- Künstler Nr. 1, Top 5 Künstler, Top-Alben
- Prime Time (Uhrzeit), Lieblingswochentag, Rekordtag, längste Serie
- Repeat-Modus (ein Song am häufigsten an einem Tag), Top-Künstler je Monat
- Neuentdeckungen, Genres und ältester Song (nur, wenn die Daten es hergeben)
- Hörertyp und eine Zusammenfassung, die sich als Bild speichern lässt

Jahr und Benutzer lassen sich auf der ersten Seite wählen (`?year=2026`, `?year=all`, `?user=name`).

## Starten

```sh
docker compose up -d --build
```

Danach läuft es auf Port 8091. Pfade lassen sich über `.env` anpassen:

```sh
NAVIDROME_DATA=/pfad/zu/navidrome/data
MUSIC_DIR=/pfad/zur/musik
```

Die Musik muss unter demselben Pfad eingebunden sein wie im Navidrome-Container (`/music`).
Wenn nicht, `MUSIC_ROOT` auf den Pfad im Wrapped-Container setzen.

## Bedienung

Tippen rechts: weiter, links: zurück, gedrückt halten: Pause.
Tastatur: Pfeiltasten, Leertaste (Pause), `m` (Ton).

## Lokal entwickeln

```sh
pip install mutagen pillow
ND_DB=/pfad/zur/navidrome.db MUSIC_ROOT=/pfad/zur/musik python app/server.py
```

`#5` in der URL springt direkt zu Slide 5, `?still` schaltet die Animationen ab.
