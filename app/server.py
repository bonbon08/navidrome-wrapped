"""Kleiner HTTP-Server für Navidrome Wrapped: API, Cover, Audio und das Frontend."""

import io
import json
import mimetypes
import os
import re
from functools import lru_cache
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from mutagen import File as MutagenFile
from PIL import Image

import stats

WEB_DIR = Path(os.environ.get("WEB_DIR", Path(__file__).resolve().parent.parent / "web"))
# Navidrome speichert Pfade relativ zur Bibliothek (im Navidrome-Container meist /music).
# MUSIC_ROOT ersetzt diesen Bibliothekspfad, falls die Musik hier woanders gemountet ist.
MUSIC_ROOT = os.environ.get("MUSIC_ROOT")
COVER_NAMES = ("cover", "folder", "front", "album", "albumart")
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _music_path(info):
    root = Path(MUSIC_ROOT or info["lib"]).resolve()
    path = (root / info["path"]).resolve()
    return path if path.is_relative_to(root) else None


def _embedded_art(path):
    try:
        audio = MutagenFile(path)
    except Exception:
        return None
    if audio is None:
        return None
    pics = getattr(audio, "pictures", None)
    if pics:
        return pics[0].data
    tags = audio.tags or {}
    for key in list(tags.keys()):
        if str(key).startswith("APIC"):
            return tags[key].data
    if "covr" in tags and tags["covr"]:
        return bytes(tags["covr"][0])
    return None


def _folder_art(directory):
    try:
        images = [p for p in directory.iterdir()
                  if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")]
    except OSError:
        return None
    images.sort(key=lambda p: (p.stem.lower() not in COVER_NAMES, p.name.lower()))
    return images[0].read_bytes() if images else None


@lru_cache(maxsize=512)
def cover(track_id, size):
    info = stats.track_file(track_id)
    if not info:
        return None
    path = _music_path(info)
    data = None
    if path and path.exists():
        data = _embedded_art(path) or _folder_art(path.parent)
    if not data:
        return None
    try:
        img = Image.open(io.BytesIO(data)).convert("RGB")
        img.thumbnail((size, size))
        out = io.BytesIO()
        img.save(out, "JPEG", quality=86)
        return out.getvalue()
    except Exception:
        return None


@lru_cache(maxsize=16)
def wrapped_cached(user_id, year, stamp):
    user = next(u for u in stats.users() if u["id"] == user_id)
    return stats.wrapped(user, year)


def db_stamp():
    """Ändert sich, sobald Navidrome neue Scrobbles schreibt (DB oder WAL)."""
    parts = []
    for suffix in ("", "-wal"):
        try:
            parts.append(os.stat(stats.DB_PATH + suffix).st_mtime_ns)
        except OSError:
            parts.append(0)
    return tuple(parts)


class Handler(BaseHTTPRequestHandler):
    server_version = "NavidromeWrapped/1.0"

    def log_message(self, fmt, *args):
        if os.environ.get("ACCESS_LOG"):
            super().log_message(fmt, *args)

    def send_bytes(self, body, ctype, status=HTTPStatus.OK, cache="no-cache"):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_json(self, obj, status=HTTPStatus.OK):
        self.send_bytes(json.dumps(obj, ensure_ascii=False).encode(), "application/json",
                        status)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        url = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            if url.path == "/api/meta":
                return self.api_meta(q)
            if url.path == "/api/wrapped":
                return self.api_wrapped(q)
            if url.path.startswith("/cover/"):
                return self.serve_cover(url.path[7:], q)
            if url.path.startswith("/audio/"):
                return self.serve_audio(url.path[7:])
            return self.serve_static(url.path)
        except BrokenPipeError:
            pass

    def api_meta(self, q):
        user = stats.resolve_user(q.get("user"))
        if not user:
            return self.send_json({"error": "Keine Benutzer gefunden"}, HTTPStatus.NOT_FOUND)
        self.send_json({
            "users": [{"user_name": u["user_name"], "name": u["name"], "plays": u["plays"]}
                      for u in stats.users() if u["plays"]],
            "user": user["user_name"],
            "years": stats.years(user["id"]),
        })

    def api_wrapped(self, q):
        user = stats.resolve_user(q.get("user"))
        if not user:
            return self.send_json({"error": "Keine Benutzer gefunden"}, HTTPStatus.NOT_FOUND)
        year = q.get("year", "")
        year = int(year) if year.isdigit() else None
        self.send_json(wrapped_cached(user["id"], year, db_stamp()))

    def serve_cover(self, track_id, q):
        size = min(max(int(q.get("s", "600")) if q.get("s", "").isdigit() else 600, 64), 1200)
        if not ID_RE.match(track_id):
            return self.send_error(HTTPStatus.NOT_FOUND)
        data = cover(track_id, size)
        if not data:
            return self.send_error(HTTPStatus.NOT_FOUND)
        self.send_bytes(data, "image/jpeg", cache="public, max-age=86400")

    def serve_audio(self, track_id):
        if not ID_RE.match(track_id):
            return self.send_error(HTTPStatus.NOT_FOUND)
        info = stats.track_file(track_id)
        path = _music_path(info) if info else None
        if not path or not path.is_file():
            return self.send_error(HTTPStatus.NOT_FOUND)
        size = path.stat().st_size
        start, end = 0, size - 1
        m = re.match(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
        status = HTTPStatus.OK
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                start = int(m.group(1))
                end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
            else:
                start = max(size - int(m.group(2)), 0)
            if start > end:
                self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                self.send_header("Content-Range", f"bytes */{size}")
                self.end_headers()
                return
            status = HTTPStatus.PARTIAL_CONTENT
        ctype = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        if path.suffix.lower() == ".flac":
            ctype = "audio/flac"
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        if status == HTTPStatus.PARTIAL_CONTENT:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        if self.command == "HEAD":
            return
        with path.open("rb") as f:
            f.seek(start)
            left = end - start + 1
            while left > 0:
                chunk = f.read(min(256 * 1024, left))
                if not chunk:
                    break
                self.wfile.write(chunk)
                left -= len(chunk)

    def serve_static(self, path):
        if path in ("", "/"):
            path = "/index.html"
        target = (WEB_DIR / path.lstrip("/")).resolve()
        if not target.is_relative_to(WEB_DIR.resolve()) or not target.is_file():
            target = WEB_DIR / "index.html"
        ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype.endswith("javascript"):
            ctype += "; charset=utf-8"
        self.send_bytes(target.read_bytes(), ctype)


def main():
    port = int(os.environ.get("PORT", "8090"))
    httpd = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    httpd.daemon_threads = True
    print(f"Navidrome Wrapped läuft auf Port {port} (DB: {stats.DB_PATH})", flush=True)
    httpd.serve_forever()


if __name__ == "__main__":
    main()
