"use strict";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = (n) => Number(n).toLocaleString("de-DE");
const dateLong = (iso) => new Date(iso).toLocaleDateString("de-DE", { day: "numeric", month: "long" });
const dateFull = (iso) => new Date(iso).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
const monthName = (ym) => new Date(ym + "-01T12:00").toLocaleDateString("de-DE", { month: "short" });
const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const WEEKDAYS_LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

// Farbwelten: Hintergrund, Schrift, Akzent, Deko
const THEMES = {
  intro:   ["#121212", "#ffffff", "#cdf564", "#f573a0"],
  minutes: ["#ff4632", "#ffffff", "#ffe14d", "#ff6e52"],
  first:   ["#c3f0c8", "#0d3b2e", "#0d3b2e", "#9fe5a8"],
  song:    ["#2d46b9", "#ffffff", "#cdf564", "#4560e0"],
  songs:   ["#1e3264", "#ffffff", "#f573a0", "#2a4480"],
  artist:  ["#f59b23", "#2a1400", "#2a1400", "#ffb453"],
  artists: ["#8c1932", "#ffffff", "#ffc864", "#a3243f"],
  albums:  ["#9bf0e1", "#2a1050", "#6a2bd0", "#7fe3d1"],
  clock:   ["#0b0b2a", "#ffffff", "#ffc864", "#1b1b48"],
  week:    ["#cdf564", "#12240a", "#e0321e", "#bde24c"],
  day:     ["#f573a0", "#2a0614", "#2a0614", "#ff94bb"],
  streak:  ["#4b1e78", "#ffffff", "#9bf0e1", "#5d2a92"],
  obsess:  ["#121212", "#ffffff", "#ff4632", "#232323"],
  months:  ["#ffc864", "#2a1400", "#8c1932", "#ffd889"],
  fresh:   ["#1d6b52", "#ffffff", "#cdf564", "#24805f"],
  persona: ["#6a2bd0", "#ffffff", "#ffe14d", "#f573a0"],
  summary: ["#121212", "#ffffff", "#cdf564", "#cdf564"],
};

const DECO = {
  blobs: `<div class="deco"><div class="blob" style="width:70%;aspect-ratio:1;right:-25%;top:-12%"></div><div class="blob" style="width:45%;aspect-ratio:1;left:-15%;bottom:-8%;animation-delay:-4s"></div></div>`,
  ring: `<div class="deco"><div class="ring" style="width:120%;aspect-ratio:1;left:-10%;top:-30%;border-style:dashed"></div></div>`,
  stripes: `<div class="deco"><div class="stripes"></div></div>`,
  grid: `<div class="deco"><div class="grid"></div></div>`,
  corner: `<div class="deco"><div class="blob" style="width:90%;aspect-ratio:1;right:-45%;bottom:-30%"></div></div>`,
  none: "",
};

const state = {
  meta: null, data: null, slides: [], idx: 0,
  start: 0, elapsed: 0, paused: false, hold: false,
  muted: false, audio: new Audio(), audioTrack: null, unlocked: false,
};

/* ---------- Bausteine ---------- */

function cover(id, label, cls = "", size = 600, style = "") {
  const initial = esc((label || "?").trim().charAt(0).toUpperCase());
  const img = id ? `<img src="cover/${encodeURIComponent(id)}?s=${size}" alt="" loading="lazy" onerror="this.remove()">` : "";
  return `<div class="cover ${cls}" style="${style}"><span class="ph">${initial}</span>${img}</div>`;
}

const d = (n) => `style="--d:${n}"`;

function list(items, mapper) {
  return `<ol class="list">${items.map((it, i) => {
    const [t, s, cid] = mapper(it);
    return `<li class="in" ${d(0.35 + i * 0.12)}><span class="num">${i + 1}</span>${cover(cid, t, "sm", 120)}<div><div class="t">${esc(t)}</div><div class="s">${esc(s)}</div></div></li>`;
  }).join("")}</ol>`;
}

function hourComment(h) {
  if (h < 5) return "Wenn die Stadt schläft, drehst du auf.";
  if (h < 9) return "Musik ist dein Kaffee: Der Tag fängt bei dir mit Kopfhörern an.";
  if (h < 12) return "Vormittags läuft bei dir der Soundtrack zum Durchziehen.";
  if (h < 15) return "Mittagspause heißt bei dir: Lautstärke hoch.";
  if (h < 18) return "Der Nachmittag gehört dir und deinen Playlists.";
  if (h < 22) return "Feierabend. Zeit für die richtigen Songs.";
  return "Spät am Abend kommen bei dir die besten Tracks.";
}

function clockSVG(hours, peak) {
  const max = Math.max(...hours, 1);
  const cx = 150, cy = 150, r0 = 52, r1 = 132;
  let bars = "";
  hours.forEach((m, h) => {
    const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
    const len = 6 + (r1 - r0 - 6) * (m / max);
    const x1 = cx + Math.cos(a) * r0, y1 = cy + Math.sin(a) * r0;
    const x2 = cx + Math.cos(a) * (r0 + len), y2 = cy + Math.sin(a) * (r0 + len);
    const col = h === peak ? "var(--accent)" : "currentColor";
    const op = h === peak ? 1 : 0.4;
    bars += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${col}" stroke-opacity="${op}" stroke-width="9" stroke-linecap="round" pathLength="1" class="cl" style="--i:${h}"/>`;
  });
  const lbl = [0, 6, 12, 18].map((h) => {
    const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
    return `<text x="${cx + Math.cos(a) * 32}" y="${cy + Math.sin(a) * 32 + 4}" text-anchor="middle">${h}</text>`;
  }).join("");
  return `<svg class="clock pop" ${d(0.4)} viewBox="0 0 300 300" role="img" aria-label="Hörzeit nach Uhrzeit">${bars}${lbl}</svg>`;
}

/* ---------- Slides ---------- */

function buildSlides(D, meta) {
  const S = [];
  const add = (theme, deco, html, opts = {}) => S.push({ theme, deco, html, dur: 7500, ...opts });
  const yearLabel = D.year ? D.year : "Alle Zeiten";
  const firstDate = dateLong(D.first_play);

  // Intro
  const yearOpts = [...meta.years.map((y) => `<option value="${y}" ${y === D.year ? "selected" : ""}>${y}</option>`),
    `<option value="" ${D.year ? "" : "selected"}>Alle Zeiten</option>`].join("");
  const userOpts = meta.users.length > 1
    ? `<select id="pick-user">${meta.users.map((u) => `<option value="${esc(u.user_name)}" ${u.user_name === meta.user ? "selected" : ""}>${esc(u.name || u.user_name)}</option>`).join("")}</select>` : "";
  add("intro", "blobs", `
    <div class="kicker in" ${d(0.1)}>Navidrome Wrapped</div>
    <div class="h1 in" ${d(0.25)}>Hey ${esc(D.user)}.</div>
    <div class="h1 in accent" ${d(0.45)}>Das war dein ${esc(yearLabel)} in Musik.</div>
    <button class="start-btn in" ${d(0.8)} data-action="start">Los geht's ▸</button>
    <div class="pickers in" ${d(1)}><select id="pick-year">${yearOpts}</select>${userOpts}</div>`,
    { dur: null });

  if (D.empty) return S;

  // Minuten
  const hours = Math.round(D.total_minutes / 60);
  add("minutes", "stripes", `
    <div class="kicker in" ${d(0.1)}>Seit dem ${esc(firstDate)} hast du</div>
    <div class="mega in" ${d(0.3)} data-count="${D.total_minutes}">0</div>
    <div class="h2 in" ${d(0.5)}>Minuten Musik gehört.</div>
    <div class="lead mt-l in" ${d(1.4)}>Das sind ${nf(hours)} Stunden, verteilt auf ${nf(D.active_days)} Tage und ${nf(D.total_plays)} Songs.</div>
    <div class="small mt in" ${d(1.9)}>${nf(D.unique_tracks)} verschiedene Titel von ${nf(D.unique_artists)} Künstlern.</div>`,
    { dur: 8500 });

  // Erster Song
  add("first", "grid", `
    <div class="kicker in" ${d(0.1)}>Es fing an am ${esc(dateFull(D.first_track.at))}</div>
    <div class="h2 in" ${d(0.3)}>Der erste Song in deinem ${esc(D.year || "Navidrome")}:</div>
    ${cover(D.first_track.id, D.first_track.title, "hero-cover mt-l", 600, "width:52%;margin-left:0")}
    <div class="h2 in" ${d(0.9)}>${esc(D.first_track.title)}</div>
    <div class="lead mt-s in" ${d(1.05)}>${esc(D.first_track.artist)}</div>`,
    { track: D.first_track });

  // Song des Jahres
  const ts = D.top_tracks[0];
  if (ts) {
    add("song", "ring", `
      <div class="kicker in" ${d(0.1)}>Dein Song des Jahres</div>
      ${cover(ts.id, ts.title, "hero-cover", 800)}
      <div class="h1 in" ${d(1.1)}>${esc(ts.title)}</div>
      <div class="lead mt-s in" ${d(1.25)}>${esc(ts.artist)}</div>
      <div class="small mt in" ${d(1.7)}><span class="accent">${nf(ts.plays)}-mal</span> gehört, ${nf(ts.minutes)} Minuten insgesamt.</div>`,
      { track: ts, dur: 9000 });

    add("songs", "corner", `
      <div class="kicker in" ${d(0.1)}>Deine Top-Songs</div>
      <div class="h2 in" ${d(0.2)} style="margin-bottom:22px">Die liefen bei dir in Dauerschleife.</div>
      ${list(D.top_tracks.slice(0, 5), (t) => [t.title, `${t.artist} · ${t.plays}×`, t.id])}`,
      { track: ts, dur: 9000 });
  }

  // Top-Künstler
  const ta = D.top_artists[0];
  if (ta) {
    add("artist", "blobs", `
      <div class="kicker in" ${d(0.1)}>Dein Künstler Nr. 1</div>
      ${cover(ta.cover, ta.name, "hero-cover", 800)}
      <div class="h1 in" ${d(1.1)}>${esc(ta.name)}</div>
      <div class="lead mt in" ${d(1.4)}>${nf(ta.minutes)} Minuten, ${nf(ta.plays)} Plays, ${nf(ta.songs)} verschiedene Songs.</div>
      <div class="small mt-s in" ${d(1.8)}>Am meisten lief „${esc(ta.top_track.title)}“.</div>`,
      { track: ta.top_track, dur: 9000 });

    add("artists", "stripes", `
      <div class="kicker in" ${d(0.1)}>Deine Top-Künstler</div>
      <div class="h2 in" ${d(0.2)} style="margin-bottom:22px">Die haben dein Jahr geprägt.</div>
      ${list(D.top_artists.slice(0, 5), (a) => [a.name, `${nf(a.minutes)} Min · ${a.songs} Songs`, a.cover])}`,
      { track: ta.top_track, dur: 9000 });
  }

  // Alben
  if (D.top_albums.length >= 3) {
    add("albums", "grid", `
      <div class="kicker in" ${d(0.1)}>Deine Top-Alben</div>
      <div class="h2 in" ${d(0.2)} style="margin-bottom:22px">Am Stück gehört, immer wieder.</div>
      ${list(D.top_albums.slice(0, 5), (a) => [a.name, `${a.artist} · ${a.plays} Plays`, a.cover])}`,
      { dur: 8000 });
  }

  // Uhrzeit
  add("clock", "none", `
    <div class="kicker in" ${d(0.1)}>Deine Prime Time</div>
    <div class="h1 in" ${d(0.25)}><span class="accent">${D.peak_hour} Uhr</span></div>
    ${clockSVG(D.hours, D.peak_hour)}
    <div class="lead mt in" ${d(1.4)}>${esc(hourComment(D.peak_hour))}</div>`,
    { dur: 8000 });

  // Wochentage
  const wmax = Math.max(...D.weekdays, 1);
  const wtop = D.weekdays.indexOf(Math.max(...D.weekdays));
  add("week", "none", `
    <div class="kicker in" ${d(0.1)}>Dein Lieblingstag</div>
    <div class="h1 in" ${d(0.25)}>${WEEKDAYS_LONG[wtop]}<span class="accent">.</span></div>
    <div class="lead mt-s in" ${d(0.45)}>Da lief bei dir am meisten Musik: ${nf(D.weekdays[wtop])} Minuten.</div>
    <div class="bars">${D.weekdays.map((m, i) => `<div class="b ${i === wtop ? "top" : ""}"><i data-h="${Math.max(3, (m / wmax) * 100)}"></i><span>${WEEKDAYS[i]}</span></div>`).join("")}</div>`,
    { dur: 7000 });

  // Größter Tag
  const bd = D.biggest_day;
  add("day", "blobs", `
    <div class="kicker in" ${d(0.1)}>Dein Rekordtag</div>
    <div class="h1 in" ${d(0.25)}>${esc(dateFull(bd.date))}</div>
    <div class="mega in mt" ${d(0.6)} data-count="${bd.minutes}">0</div>
    <div class="h2 in" ${d(0.8)}>Minuten an einem Tag.</div>
    <div class="lead mt-l in" ${d(1.6)}>${nf(bd.plays)} Songs, und „${esc(bd.track.title)}“ war mittendrin.</div>`,
    { track: bd.track });

  // Serie
  if (D.streak.days >= 3) {
    add("streak", "ring", `
      <div class="kicker in" ${d(0.1)}>Deine längste Serie</div>
      <div class="mega in" ${d(0.3)} data-count="${D.streak.days}">0</div>
      <div class="h2 in" ${d(0.5)}>Tage am Stück Musik.</div>
      <div class="lead mt-l in" ${d(1.3)}>Vom ${esc(dateLong(D.streak.from))} bis zum ${esc(dateLong(D.streak.to))} gab es keinen Tag ohne.</div>`,
      { dur: 7000 });
  }

  // Obsession
  if (D.obsession.plays >= 3) {
    const ob = D.obsession;
    add("obsess", "grid", `
      <div class="kicker in" ${d(0.1)}>Repeat-Modus</div>
      <div class="h2 in" ${d(0.25)}>Am ${esc(dateFull(ob.date))} konntest du nicht genug kriegen von</div>
      ${cover(ob.track.id, ob.track.title, "hero-cover mt-l", 600, "width:46%;margin-left:0")}
      <div class="h2 in accent" ${d(1)}>${esc(ob.track.title)}</div>
      <div class="lead mt-s in" ${d(1.15)}>${esc(ob.track.artist)}</div>
      <div class="small mt in" ${d(1.6)}>${nf(ob.plays)}-mal an einem einzigen Tag.</div>`,
      { track: ob.track, dur: 8500 });
  }

  // Monate
  if (D.months.length >= 2) {
    add("months", "corner", `
      <div class="kicker in" ${d(0.1)}>Monat für Monat</div>
      <div class="h2 in" ${d(0.2)} style="margin-bottom:22px">Wer bei dir gerade dran war.</div>
      <div class="timeline">${D.months.slice(-8).map((m, i) => `
        <div class="m in" ${d(0.4 + i * 0.12)}>${cover(m.cover, m.artist, "sm", 120)}<div><div class="ml">${esc(monthName(m.month))} · ${nf(m.minutes)} Min</div><div class="ma">${esc(m.artist)}</div></div></div>`).join("")}
      </div>`,
      { dur: 9000 });
  }

  // Neuentdeckungen (nur sinnvoll, wenn es Verlauf aus dem Vorjahr gibt)
  if (D.new_artists.has_history && D.new_artists.count > 0) {
    const na = D.new_artists;
    add("fresh", "stripes", `
      <div class="kicker in" ${d(0.1)}>Neu entdeckt</div>
      <div class="mega in" ${d(0.3)} data-count="${na.count}">0</div>
      <div class="h2 in" ${d(0.5)}>neue Künstler in deinen Ohren.</div>
      <div class="lead mt in" ${d(1)}>${na.share} % von allem, was du gehört hast, war neu für dich. Ganz vorne:</div>
      <div class="chips mt in" ${d(1.4)}>${na.top.map((a) => `<span class="chip">${esc(a.name)}</span>`).join("")}</div>`);
  }

  // Genres
  if (D.genre_coverage >= 30 && D.genres.length) {
    add("fresh", "grid", `
      <div class="kicker in" ${d(0.1)}>Deine Genres</div>
      <div class="h1 in accent" ${d(0.25)}>${esc(D.genres[0].name)}</div>
      <div class="lead mt in" ${d(0.6)}>stand bei dir ganz oben. Dazu:</div>
      <div class="chips mt in" ${d(1)}>${D.genres.slice(1).map((g) => `<span class="chip">${esc(g.name)}</span>`).join("")}</div>`);
  }

  // Zeitreise
  if (D.oldest && D.oldest.year <= new Date().getFullYear() - 8) {
    add("first", "ring", `
      <div class="kicker in" ${d(0.1)}>Zeitreise</div>
      <div class="h2 in" ${d(0.25)}>Dein ältester Song stammt aus dem Jahr</div>
      <div class="mega in" ${d(0.5)}>${D.oldest.year}</div>
      <div class="lead mt in" ${d(1)}>„${esc(D.oldest.title)}“ von ${esc(D.oldest.artist)}.</div>`,
      { track: D.oldest });
  }

  // Hörertyp
  add("persona", "blobs", `
    <div class="kicker in" ${d(0.1)}>Dein Hörertyp</div>
    <div class="h2 in" ${d(0.3)}>Nach allem, was wir gehört haben, bist du …</div>
    <div class="h1 pop mt-l accent" ${d(1)} style="font-size:clamp(44px,14cqw,84px)">${esc(D.personality.name)}</div>
    <div class="lead mt-l in" ${d(1.8)}>${esc(D.personality.text)}</div>`,
    { dur: 9000, track: D.top_tracks[1] || ts });

  // Zusammenfassung
  add("summary", "none", summaryHTML(D, yearLabel), { dur: null, cls: "summary", track: ts });
  return S;
}

function summaryHTML(D, yearLabel) {
  const ta = D.top_artists[0];
  return `
    <div class="kicker in" ${d(0.1)}>${esc(D.user)} · Wrapped ${esc(yearLabel)}</div>
    <div class="card in" ${d(0.25)}>
      <div class="top">
        ${ta ? cover(ta.cover, ta.name, "", 600) : ""}
        <div><h4>Hörertyp</h4><div class="big">${esc(D.personality.name.replace(/^(Der|Die|Das) /, ""))}</div></div>
      </div>
      <div class="cols">
        <div><h4>Top-Künstler</h4><ol>${D.top_artists.slice(0, 5).map((a) => `<li>${esc(a.name)}</li>`).join("")}</ol></div>
        <div><h4>Top-Songs</h4><ol>${D.top_tracks.slice(0, 5).map((t) => `<li>${esc(t.title)}</li>`).join("")}</ol></div>
      </div>
      <div class="cols">
        <div><h4>Minuten</h4><div class="big">${nf(D.total_minutes)}</div></div>
        <div><h4>Prime Time</h4><div class="big">${D.peak_hour} Uhr</div></div>
      </div>
    </div>
    <div class="actions in" ${d(0.6)}>
      <button class="primary" data-action="save">Als Bild speichern</button>
      <button data-action="restart">Nochmal</button>
    </div>`;
}

/* ---------- Ablauf ---------- */

function render() {
  const wrap = $("#slides");
  wrap.innerHTML = state.slides.map((s, i) => `<section class="slide ${s.cls || ""}" data-i="${i}">${DECO[s.deco] || ""}${s.html}</section>`).join("");
  $("#progress").innerHTML = state.slides.map(() => `<div class="seg"><i></i></div>`).join("");
  $("#pick-year")?.addEventListener("change", (e) => reload({ year: e.target.value }));
  $("#pick-user")?.addEventListener("change", (e) => reload({ user: e.target.value, year: "" }));
}

function reload(params) {
  const u = new URL(location.href);
  // Leeres Jahr heißt "Alle Zeiten"
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v || (k === "year" ? "all" : ""));
  location.href = u.toString();
}

function show(i) {
  i = Math.max(0, Math.min(state.slides.length - 1, i));
  state.idx = i;
  state.elapsed = 0;
  state.start = performance.now();
  const s = state.slides[i];
  const [bg, ink, accent, accent2] = THEMES[s.theme];
  const stage = $("#stage");
  stage.style.setProperty("--bg", bg);
  stage.style.setProperty("--ink", ink);
  stage.style.setProperty("--accent", accent);
  stage.style.setProperty("--accent2", accent2);
  document.querySelector('meta[name="theme-color"]').content = bg;

  document.querySelectorAll(".slide").forEach((el, j) => {
    el.classList.toggle("active", j === i);
  });
  document.querySelectorAll("#progress .seg").forEach((el, j) => {
    el.classList.toggle("done", j < i);
    el.querySelector("i").style.width = j < i ? "100%" : "0";
  });
  const el = document.querySelector(`.slide[data-i="${i}"]`);
  // Animationen beim erneuten Betreten neu starten
  el.querySelectorAll(".in,.pop,.hero-cover").forEach((n) => { n.style.animation = "none"; void n.offsetWidth; n.style.animation = ""; });
  el.querySelectorAll("[data-count]").forEach(countUp);
  el.querySelectorAll(".bars i").forEach((b) => { b.style.height = "0"; setTimeout(() => (b.style.height = b.dataset.h + "%"), 500); });
  el.querySelectorAll(".clock .cl").forEach((l) => {
    l.style.strokeDasharray = "1"; l.style.strokeDashoffset = "1";
    l.style.transition = "none"; void l.getBoundingClientRect();
    l.style.transition = `stroke-dashoffset .9s cubic-bezier(.2,.8,.2,1) ${0.5 + l.style.getPropertyValue("--i") * 0.04}s`;
    l.style.strokeDashoffset = "0";
  });
  if (state.unlocked) playTrack(s.track);
}

function countUp(el) {
  const target = Number(el.dataset.count);
  if (document.body.classList.contains("still")) { el.textContent = nf(target); return; }
  const delay = 400, dur = 1600;
  const t0 = performance.now() + delay;
  el.textContent = "0";
  const step = (t) => {
    const p = Math.min(1, Math.max(0, (t - t0) / dur));
    el.textContent = nf(Math.round(target * (1 - Math.pow(1 - p, 4))));
    if (p < 1 && el.closest(".slide.active")) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function next() { if (state.idx < state.slides.length - 1) show(state.idx + 1); }
function prev() { show(state.idx - 1); }

function tick(now) {
  const s = state.slides[state.idx];
  if (s && s.dur && !state.paused && !state.hold) {
    const p = (state.elapsed + (now - state.start)) / s.dur;
    const bar = document.querySelectorAll("#progress .seg i")[state.idx];
    if (bar) bar.style.width = Math.min(100, p * 100) + "%";
    if (p >= 1) next();
  } else {
    state.start = now;
  }
  requestAnimationFrame(tick);
}

function setPaused(v) {
  if (v && !state.paused) state.elapsed += performance.now() - state.start;
  state.paused = v;
  state.start = performance.now();
  $("#btn-pause").classList.toggle("paused", v);
  if (state.unlocked && !state.muted && state.audioTrack) v ? state.audio.pause() : state.audio.play().catch(() => {});
}

/* ---------- Audio ---------- */

let fadeTimer = null;
function fade(to, ms, done) {
  clearInterval(fadeTimer);
  const a = state.audio, from = a.volume, t0 = performance.now();
  fadeTimer = setInterval(() => {
    const p = Math.min(1, (performance.now() - t0) / ms);
    a.volume = from + (to - from) * p;
    if (p >= 1) { clearInterval(fadeTimer); done && done(); }
  }, 30);
}

function playTrack(track) {
  const a = state.audio;
  if (!track) {
    if (state.audioTrack) fade(0, 600, () => a.pause());
    state.audioTrack = null;
    $("#nowplaying").hidden = true;
    return;
  }
  if (state.audioTrack && state.audioTrack.id === track.id) return;
  state.audioTrack = track;
  const start = () => {
    a.src = `audio/${encodeURIComponent(track.id)}`;
    a.volume = 0;
    a.onloadedmetadata = () => {
      if (isFinite(a.duration) && a.duration > 60) a.currentTime = Math.min(a.duration * 0.3, a.duration - 40);
    };
    a.oncanplay = () => {
      a.oncanplay = null;
      if (state.muted || state.paused) return;
      a.play().then(() => fade(0.85, 1500)).catch(() => {});
    };
    a.onerror = () => { $("#nowplaying").hidden = true; };
    $("#np-text").textContent = `${track.title} · ${track.artist}`;
    $("#nowplaying").hidden = state.muted;
  };
  if (!a.paused && a.volume > 0) fade(0, 500, start); else start();
}

function setMuted(v) {
  state.muted = v;
  $("#btn-sound").classList.toggle("muted", v);
  if (v) { state.audio.pause(); $("#nowplaying").hidden = true; }
  else if (state.audioTrack) {
    $("#nowplaying").hidden = false;
    state.audio.volume = 0;
    state.audio.play().then(() => fade(0.85, 800)).catch(() => {});
  }
}

/* ---------- Bild speichern ---------- */

async function saveImage() {
  const D = state.data;
  const W = 1080, H = 1920, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  await document.fonts.ready;
  const F = (w, s) => `${w} ${s}px "Bricolage Grotesque", "Arial Black", sans-serif`;
  const M = (s) => `500 ${s}px "JetBrains Mono", monospace`;
  g.fillStyle = "#121212"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#f573a0"; g.beginPath(); g.arc(W + 60, 120, 380, 0, Math.PI * 2); g.fill();

  const fit = (txt, max, font) => {
    g.font = font;
    if (g.measureText(txt).width <= max) return txt;
    while (txt.length > 1 && g.measureText(txt + "…").width > max) txt = txt.slice(0, -1);
    return txt + "…";
  };

  g.fillStyle = "#fff"; g.font = M(30);
  g.fillText(`${D.user.toUpperCase()} · WRAPPED ${D.year || "ALLE ZEITEN"}`, 80, 140);

  const cardY = 200, cardH = 1560;
  g.fillStyle = "#cdf564";
  g.beginPath(); g.roundRect(60, cardY, W - 120, cardH, 36); g.fill();

  const ta = D.top_artists[0];
  const img = ta && await new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im); im.onerror = () => res(null);
    im.src = `cover/${encodeURIComponent(ta.cover)}?s=800`;
  });
  const imgS = 600, ix = (W - imgS) / 2, iy = cardY + 60;
  if (img) { g.save(); g.beginPath(); g.roundRect(ix, iy, imgS, imgS, 14); g.clip(); g.drawImage(img, ix, iy, imgS, imgS); g.restore(); }
  else { g.fillStyle = "#121212"; g.beginPath(); g.roundRect(ix, iy, imgS, imgS, 14); g.fill(); }

  g.fillStyle = "#121212";
  let y = iy + imgS + 110;
  g.font = M(26); g.fillText("HÖRERTYP", 120, y - 50);
  g.font = F(800, 76); g.fillText(fit(D.personality.name, W - 240, F(800, 76)), 120, y + 20);
  y += 120;
  const colX = [120, W / 2 + 20], colW = W / 2 - 160;
  g.font = M(26); g.fillText("TOP-KÜNSTLER", colX[0], y); g.fillText("TOP-SONGS", colX[1], y);
  y += 60;
  for (let i = 0; i < 5; i++) {
    const a = D.top_artists[i], t = D.top_tracks[i];
    if (a) g.fillText(fit(`${i + 1} ${a.name}`, colW, F(800, 40)), colX[0], y + i * 58);
    if (t) g.fillText(fit(`${i + 1} ${t.title}`, colW, F(800, 40)), colX[1], y + i * 58);
  }
  y += 5 * 58 + 70;
  g.font = M(26); g.fillText("MINUTEN", colX[0], y); g.fillText("PRIME TIME", colX[1], y);
  g.font = F(800, 84); g.fillText(nf(D.total_minutes), colX[0], y + 90); g.fillText(`${D.peak_hour} Uhr`, colX[1], y + 90);

  g.fillStyle = "#fff"; g.font = M(26);
  g.fillText("musik.chaos.lan · Navidrome Wrapped", 80, H - 90);

  c.toBlob((blob) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `wrapped-${D.year || "alle"}-${D.user}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, "image/png");
}

/* ---------- Eingaben ---------- */

function bindInput() {
  const slides = $("#slides");
  let downAt = 0, holdTimer = null;
  slides.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button,select,a")) return;
    downAt = performance.now();
    holdTimer = setTimeout(() => { state.hold = true; }, 220);
  });
  const release = () => { clearTimeout(holdTimer); state.hold = false; };
  slides.addEventListener("pointerup", (e) => {
    const held = performance.now() - downAt > 220;
    release();
    if (held || e.target.closest("button,select,a")) return;
    const r = slides.getBoundingClientRect();
    if (state.idx === 0) return;
    (e.clientX - r.left < r.width * 0.3) ? prev() : next();
  });
  slides.addEventListener("pointercancel", release);
  slides.addEventListener("pointerleave", release);
  slides.addEventListener("click", (e) => {
    const act = e.target.closest("[data-action]")?.dataset.action;
    if (act === "start") { state.unlocked = true; next(); }
    if (act === "restart") show(1);
    if (act === "save") saveImage();
  });
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("select")) return;
    if (e.key === "ArrowRight") { if (state.idx === 0) state.unlocked = true; next(); }
    if (e.key === "ArrowLeft") prev();
    if (e.key === " ") { e.preventDefault(); setPaused(!state.paused); }
    if (e.key === "m") setMuted(!state.muted);
  });
  $("#btn-pause").addEventListener("click", () => setPaused(!state.paused));
  $("#btn-sound").addEventListener("click", () => setMuted(!state.muted));
  document.addEventListener("visibilitychange", () => { if (document.hidden && !state.paused) setPaused(true); });
}

async function main() {
  $("#slides").innerHTML = `<div class="loading">Lade deine Hörgeschichte …</div>`;
  const params = new URLSearchParams(location.search);
  if (params.has("still")) document.body.classList.add("still");
  const user = params.get("user") || "";
  try {
    const meta = await (await fetch(`api/meta?user=${encodeURIComponent(user)}`)).json();
    let year = params.get("year");
    if (year === null) year = meta.years[0] ?? "";
    if (year === "all") year = "";
    const data = await (await fetch(`api/wrapped?user=${encodeURIComponent(meta.user)}&year=${year}`)).json();
    state.meta = meta; state.data = data;
    state.slides = buildSlides(data, meta);
    if (data.empty) state.slides[0].html += `<div class="lead mt in" ${d(1.2)}>Für diesen Zeitraum gibt es noch keine Scrobbles.</div>`;
    render();
    bindInput();
    // #3 in der URL springt direkt zu Slide 3 (praktisch zum Testen)
    show(parseInt(location.hash.slice(1), 10) || 0);
    requestAnimationFrame(tick);
  } catch (err) {
    $("#slides").innerHTML = `<div class="loading">Navidrome-Daten konnten nicht geladen werden.<br>${esc(err.message)}</div>`;
  }
}

main();
