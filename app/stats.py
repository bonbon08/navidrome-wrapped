"""Wertet die Scrobbles aus der Navidrome-Datenbank aus (nur lesend)."""

import json
import os
import sqlite3
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

UNKNOWN = {"[Unknown Artist]", "[Unknown Album]", ""}
DB_PATH = os.environ.get("ND_DB", "/navidrome/navidrome.db")
TZ = ZoneInfo(os.environ.get("TZ", "Europe/Berlin"))


def connect():
    # mode=ro: Navidrome bleibt der einzige Schreiber. WAL-Daten werden trotzdem gelesen.
    con = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True, timeout=10)
    con.row_factory = sqlite3.Row
    return con


def users():
    with connect() as con:
        rows = con.execute(
            """SELECT u.id, u.user_name, u.name, COUNT(s.media_file_id) AS plays
               FROM user u LEFT JOIN scrobbles s ON s.user_id = u.id
               GROUP BY u.id ORDER BY plays DESC"""
        ).fetchall()
    return [dict(r) for r in rows]


def resolve_user(user_name):
    us = users()
    for u in us:
        if user_name and u["user_name"].lower() == user_name.lower():
            return u
    return us[0] if us else None


def years(user_id):
    with connect() as con:
        rows = con.execute(
            "SELECT submission_time FROM scrobbles WHERE user_id = ?", (user_id,)
        ).fetchall()
    ys = sorted({datetime.fromtimestamp(r[0], TZ).year for r in rows}, reverse=True)
    return ys


def _artists(row):
    """Alle beteiligten Künstler eines Titels (Features zählen mit)."""
    try:
        parts = json.loads(row["participants"] or "{}").get("artist") or []
        found = [(p["id"], p["name"]) for p in parts if p.get("name")]
        if found:
            return found
    except (ValueError, TypeError, KeyError):
        pass
    return [(row["artist_id"], row["artist"])]


def _load_plays(con, user_id, start, end):
    rows = con.execute(
        """SELECT s.submission_time AS ts, m.id, m.title, m.artist, m.artist_id,
                  m.album, m.album_id, m.album_artist, m.duration, m.genre, m.year,
                  m.participants
           FROM scrobbles s JOIN media_file m ON m.id = s.media_file_id
           WHERE s.user_id = ? AND s.submission_time >= ? AND s.submission_time < ?
           ORDER BY s.submission_time""",
        (user_id, start, end),
    ).fetchall()
    plays = []
    for r in rows:
        plays.append({
            "ts": r["ts"],
            "dt": datetime.fromtimestamp(r["ts"], TZ),
            "id": r["id"],
            "title": r["title"],
            "artist": r["artist"],
            "artists": _artists(r),
            "album": r["album"],
            "album_id": r["album_id"],
            "album_artist": r["album_artist"],
            "min": (r["duration"] or 0) / 60.0,
            "genre": r["genre"] or "",
            "year": r["year"] or 0,
        })
    return plays


def _track(p, **extra):
    d = {"id": p["id"], "title": p["title"], "artist": p["artist"], "album": p["album"]}
    d.update(extra)
    return d


def _longest_streak(days):
    if not days:
        return 0, None, None
    days = sorted(days)
    best, best_start, best_end = 1, days[0], days[0]
    cur, cur_start = 1, days[0]
    for prev, day in zip(days, days[1:]):
        if day - prev == timedelta(days=1):
            cur += 1
        else:
            cur, cur_start = 1, day
        if cur > best:
            best, best_start, best_end = cur, cur_start, day
    return best, best_start.isoformat(), best_end.isoformat()


def _personality(s):
    """Hörertyp aus einigen Kennzahlen; der deutlichste Ausschlag gewinnt."""
    candidates = [
        ("nachteule", s["night_share"] / 0.25,
         "Die Nachteule", "Wenn andere schlafen, läuft bei dir die Musik. "
         f"{round(s['night_share'] * 100)} % deiner Songs hörst du zwischen Mitternacht und 5 Uhr."),
        ("dauerschleife", s["repeat_ratio"] / 3.5,
         "Die Dauerschleife", "Ein guter Song verdient mehr als einen Durchgang. "
         f"Jeder deiner Songs lief im Schnitt {s['repeat_ratio']:.1f}-mal."),
        ("superfan", s["top_artist_share"] / 0.18,
         "Der Superfan", f"{s['top_artist']} begleitet dich durchs Jahr: "
         f"{round(s['top_artist_share'] * 100)} % deiner Hörzeit gehören einem Namen."),
        ("entdecker", s["artist_variety"] / 0.35,
         "Der Entdecker", f"{s['unique_artists']} verschiedene Künstler. "
         "Du bleibst selten lange an einem Ort."),
        ("zeitreisender", (2005 - s["avg_year"]) / 10 if s["avg_year"] else 0,
         "Der Zeitreisende", f"Deine Musik stammt im Schnitt aus dem Jahr {s['avg_year']}. "
         "Früher war eben doch manches besser."),
    ]
    key, score, name, text = max(candidates, key=lambda c: c[1])
    if score < 1:
        key, name, text = "allrounder", "Der Allrounder", (
            "Kein Extrem, kein Schema: Du hörst, worauf du gerade Lust hast.")
    return {"key": key, "name": name, "text": text}


def wrapped(user, year=None):
    if year:
        start = int(datetime(year, 1, 1, tzinfo=TZ).timestamp())
        end = int(datetime(year + 1, 1, 1, tzinfo=TZ).timestamp())
    else:
        start, end = 0, 2**62

    with connect() as con:
        plays = _load_plays(con, user["id"], start, end)
        # Erstes Hören je Künstler über alle Zeiten, um Neuentdeckungen zu erkennen
        earlier = _load_plays(con, user["id"], 0, start) if year else []

    if not plays:
        return {"empty": True, "user": user["name"], "year": year}

    total_min = sum(p["min"] for p in plays)
    track_plays, track_min = Counter(), Counter()
    artist_plays, artist_min = Counter(), Counter()
    album_plays, album_min = Counter(), Counter()
    track_info, album_info, artist_name = {}, {}, {}
    artist_tracks = defaultdict(Counter)
    artist_first = {}
    artist_months = defaultdict(Counter)
    hours, weekdays = [0.0] * 24, [0.0] * 7
    months = defaultdict(float)
    days = defaultdict(lambda: {"min": 0.0, "plays": 0, "tracks": Counter()})
    genres = Counter()
    year_sum = year_cnt = 0
    oldest = None

    for p in plays:
        tid = p["id"]
        track_plays[tid] += 1
        track_min[tid] += p["min"]
        track_info[tid] = p
        album_plays[p["album_id"]] += 1
        album_min[p["album_id"]] += p["min"]
        album_info.setdefault(p["album_id"], p)
        share = p["min"] / len(p["artists"])
        for aid, aname in p["artists"]:
            artist_plays[aid] += 1
            artist_min[aid] += share
            artist_name[aid] = aname
            artist_tracks[aid][tid] += 1
            artist_first.setdefault(aid, p)
            artist_months[p["dt"].strftime("%Y-%m")][aid] += p["min"]
        hours[p["dt"].hour] += p["min"]
        weekdays[p["dt"].weekday()] += p["min"]
        months[p["dt"].strftime("%Y-%m")] += p["min"]
        d = days[p["dt"].date()]
        d["min"] += p["min"]
        d["plays"] += 1
        d["tracks"][tid] += 1
        if p["genre"]:
            genres[p["genre"]] += 1
        if p["year"] > 1900:
            year_sum += p["year"]
            year_cnt += 1
            if oldest is None or p["year"] < oldest["year"]:
                oldest = p

    def top_tracks(n):
        ids = sorted(track_plays, key=lambda t: (-track_plays[t], -track_min[t]))[:n]
        return [_track(track_info[t], plays=track_plays[t], minutes=round(track_min[t]))
                for t in ids]

    def top_artists(n):
        ids = sorted((a for a in artist_plays if artist_name[a] not in UNKNOWN),
                     key=lambda a: (-artist_min[a], -artist_plays[a]))[:n]
        out = []
        for a in ids:
            best_tid = artist_tracks[a].most_common(1)[0][0]
            out.append({
                "id": a, "name": artist_name[a], "plays": artist_plays[a],
                "minutes": round(artist_min[a]), "songs": len(artist_tracks[a]),
                "top_track": _track(track_info[best_tid], plays=artist_tracks[a][best_tid]),
                "cover": best_tid,
            })
        return out

    def top_albums(n):
        ids = sorted((a for a in album_plays if album_info[a]["album"] not in UNKNOWN),
                     key=lambda a: (-album_min[a], -album_plays[a]))[:n]
        return [{"id": a, "name": album_info[a]["album"],
                 "artist": album_info[a]["album_artist"] or album_info[a]["artist"],
                 "plays": album_plays[a], "minutes": round(album_min[a]),
                 "cover": album_info[a]["id"]} for a in ids]

    # Größter Tag und Obsession (ein Song, ein Tag, Dauerschleife)
    big_day, big = max(days.items(), key=lambda kv: kv[1]["min"])
    big_tid, big_cnt = big["tracks"].most_common(1)[0]
    obs_day, obs_tid, obs_cnt = None, None, 0
    for day, d in days.items():
        tid, cnt = d["tracks"].most_common(1)[0]
        if cnt > obs_cnt:
            obs_day, obs_tid, obs_cnt = day, tid, cnt

    streak, streak_from, streak_to = _longest_streak(list(days))

    # Neuentdeckungen: Künstler, die vor diesem Zeitraum noch nie liefen
    known = {aid for p in earlier for aid, _ in p["artists"]}
    new_artists = [a for a in artist_plays if a not in known and artist_name[a] not in UNKNOWN]
    new_top = sorted(new_artists, key=lambda a: -artist_min[a])[:5]

    top_a = top_artists(10)
    month_list = []
    for m in sorted(months):
        best_a = next((a for a, _ in artist_months[m].most_common()
                       if artist_name[a] not in UNKNOWN), artist_months[m].most_common(1)[0][0])
        month_list.append({"month": m, "minutes": round(months[m]),
                           "artist": artist_name[best_a],
                           "cover": artist_tracks[best_a].most_common(1)[0][0]})

    night = sum(hours[0:5])
    summary = {
        "night_share": night / total_min if total_min else 0,
        "repeat_ratio": len(plays) / len(track_plays),
        "top_artist": top_a[0]["name"],
        "top_artist_share": top_a[0]["minutes"] / total_min if total_min else 0,
        "artist_variety": len(artist_plays) / len(plays),
        "unique_artists": len(artist_plays),
        "avg_year": round(year_sum / year_cnt) if year_cnt else 0,
    }
    peak_hour = max(range(24), key=lambda h: hours[h])

    return {
        "empty": False,
        "user": user["name"] or user["user_name"],
        "year": year,
        "first_play": plays[0]["dt"].isoformat(),
        "last_play": plays[-1]["dt"].isoformat(),
        "total_minutes": round(total_min),
        "total_plays": len(plays),
        "unique_tracks": len(track_plays),
        "unique_artists": len(artist_plays),
        "unique_albums": len(album_plays),
        "active_days": len(days),
        "first_track": _track(plays[0], at=plays[0]["dt"].isoformat()),
        "top_tracks": top_tracks(10),
        "top_artists": top_a,
        "top_albums": top_albums(5),
        "hours": [round(h) for h in hours],
        "peak_hour": peak_hour,
        "weekdays": [round(w) for w in weekdays],
        "months": month_list,
        "biggest_day": {"date": big_day.isoformat(), "minutes": round(big["min"]),
                        "plays": big["plays"],
                        "track": _track(track_info[big_tid], plays=big_cnt)},
        "obsession": {"date": obs_day.isoformat(), "plays": obs_cnt,
                      "track": _track(track_info[obs_tid])},
        "streak": {"days": streak, "from": streak_from, "to": streak_to},
        "new_artists": {"count": len(new_artists), "has_history": bool(earlier),
                        "share": round(len(new_artists) / max(len(artist_plays), 1) * 100),
                        "top": [{"name": artist_name[a], "minutes": round(artist_min[a]),
                                 "cover": artist_tracks[a].most_common(1)[0][0]}
                                for a in new_top]},
        "genres": [{"name": g, "plays": c} for g, c in genres.most_common(5)],
        "genre_coverage": round(sum(genres.values()) / len(plays) * 100),
        "avg_year": summary["avg_year"],
        "oldest": _track(oldest, year=oldest["year"]) if oldest else None,
        "night_share": round(summary["night_share"] * 100),
        "repeat_ratio": round(summary["repeat_ratio"], 1),
        "personality": _personality(summary),
    }


def track_file(track_id):
    """Absoluter Pfad einer Audiodatei, nur über die ID aus der Datenbank."""
    with connect() as con:
        r = con.execute(
            """SELECT m.path, l.path AS lib, m.album_id, m.has_cover_art, a.embed_art_path
               FROM media_file m JOIN library l ON l.id = m.library_id
               LEFT JOIN album a ON a.id = m.album_id WHERE m.id = ?""",
            (track_id,),
        ).fetchone()
    return dict(r) if r else None
