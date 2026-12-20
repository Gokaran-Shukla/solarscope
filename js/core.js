/* SolarScope core: state, time engine, formatting, shared panels */
(function () {
  'use strict';
  const A = window.Astro;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const SPEEDS = [
    [1, 'real time'], [60, '1 min / s'], [600, '10 min / s'], [3600, '1 hour / s'], [6 * 3600, '6 hours / s'],
    [86400, '1 day / s'], [7 * 86400, '1 week / s'], [30.44 * 86400, '1 month / s'], [91.31 * 86400, '1 season / s'],
    [365.25 * 86400, '1 year / s'], [5 * 365.25 * 86400, '5 years / s'], [25 * 365.25 * 86400, '25 years / s']
  ];

  const S = {
    t: Date.now(), live: true, playing: true, rateIdx: 0, dir: 1, tab: 'map', tz: 'local',
    pin: null, selPlanet: 'earth', follow: null,
    dirty: true, listeners: {}
  };
  const bus = {
    on(ev, fn) { (S.listeners[ev] = S.listeners[ev] || []).push(fn); },
    emit(ev, d) { (S.listeners[ev] || []).forEach(f => f(d)); }
  };

  /* ---------- formatting ---------- */
  const pad = n => String(n).padStart(2, '0');
  const fmtLat = v => `${Math.abs(v).toFixed(2)}° ${v >= 0 ? 'N' : 'S'}`;
  const fmtLon = v => `${Math.abs(v).toFixed(2)}° ${v >= 0 ? 'E' : 'W'}`;
  const fmtLatLon = (la, lo) => `${fmtLat(la)}, ${fmtLon(lo)}`;
  const fmtDur = ms => { const neg = ms < 0; ms = Math.abs(ms); const h = Math.floor(ms / 3600e3), m = Math.round((ms % 3600e3) / 60e3); return (neg ? '−' : '') + (m === 60 ? `${h + 1}h 00m` : `${h}h ${pad(m)}m`); };
  const fmtNum = (v, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const localTZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'local';

  function zoned(ms, tz = S.tz) {
    if (tz === 'utc') { const d = new Date(ms); return { d, Y: d.getUTCFullYear(), M: d.getUTCMonth(), D: d.getUTCDate(), h: d.getUTCHours(), m: d.getUTCMinutes(), s: d.getUTCSeconds(), wd: d.getUTCDay(), label: 'UTC' }; }
    if (tz === 'solar' && S.pin) {
      const sun = A.sun(ms); const off = (S.pin.lon / 15) * 3600e3 + sun.eot * 60e3;
      const d = new Date(ms + off); return { d, Y: d.getUTCFullYear(), M: d.getUTCMonth(), D: d.getUTCDate(), h: d.getUTCHours(), m: d.getUTCMinutes(), s: d.getUTCSeconds(), wd: d.getUTCDay(), label: 'apparent solar time at pin' };
    }
    const d = new Date(ms); return { d, Y: d.getFullYear(), M: d.getMonth(), D: d.getDate(), h: d.getHours(), m: d.getMinutes(), s: d.getSeconds(), wd: d.getDay(), label: localTZ };
  }
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const fmtYear = Y => Y <= 0 ? `${1 - Y} BC` : String(Y);
  const fmtDate = (ms, tz) => { const z = zoned(ms, tz); return `${WD[z.wd]} ${z.D} ${MON[z.M]} ${fmtYear(z.Y)}`; };
  const fmtClock = (ms, tz, sec = false) => { if (ms == null) return '—'; const z = zoned(ms, tz); return `${pad(z.h)}:${pad(z.m)}${sec ? ':' + pad(z.s) : ''}`; };
  const fmtDateTime = (ms, tz) => `${fmtDate(ms, tz)} ${fmtClock(ms, tz)}`;
  function fmtCountdown(ms) {
    const a = Math.abs(ms), d = Math.floor(a / 86400e3), h = Math.floor(a % 86400e3 / 3600e3), m = Math.floor(a % 3600e3 / 60e3);
    const s = d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${m}m`;
    return ms >= 0 ? `in ${s}` : `${s} ago`;
  }

  /* ---------- canvas helpers ---------- */
  function fitCanvas(cv, maxDpr = 2) {
    const r = cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; return { w, h, dpr, cw: r.width, ch: r.height, changed: true }; }
    return { w, h, dpr, cw: r.width, ch: r.height, changed: false };
  }
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200); }

  /* layer toggles */
  function layerBar(el, defs, store, onChange) {
    el.innerHTML = defs.map(([k, label]) => `<label><input type="checkbox" data-k="${k}" ${store[k] ? 'checked' : ''}>${label}</label>`).join('');
    el.addEventListener('change', e => { const k = e.target.dataset.k; if (k) { store[k] = e.target.checked; onChange && onChange(k); S.dirty = true; } });
  }

  /* ---------- light state of the Sun ---------- */
  function lightState(alt) {
    if (alt > -0.833) return { k: 'day', label: alt < 6 ? 'Daylight · golden hour' : 'Daylight', cls: 'day' };
    if (alt > -6) return { k: 'civil', label: 'Civil twilight', cls: 'tw' };
    if (alt > -12) return { k: 'nautical', label: 'Nautical twilight', cls: 'tw' };
    if (alt > -18) return { k: 'astro', label: 'Astronomical twilight', cls: 'night' };
    return { k: 'night', label: 'Night', cls: 'night' };
  }
  const compass = az => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(az / 22.5) % 16];

  /* ---------- pin ---------- */
  function setPin(lat, lon, name) {
    S.pin = { lat: Math.max(-90, Math.min(90, lat)), lon: A.wrap180(lon), name: name || null };
    try { localStorage.setItem('ss-pin', JSON.stringify(S.pin)); } catch (e) {}
    S.dirty = true; bus.emit('pin');
  }
  function locateMe() {
    if (!navigator.geolocation) { toast('Geolocation is not available in this browser'); return; }
    toast('Finding your location…');
    navigator.geolocation.getCurrentPosition(p => { setPin(p.coords.latitude, p.coords.longitude, 'My location'); toast('Pinned your location'); bus.emit('locate'); },
      () => toast('Location permission denied — click the map to pin a place instead'), { timeout: 10000 });
  }
  function nearestCity(lat, lon, maxKm = 60) {
    let best = null, bd = 1e9;
    for (const c of window.CITIES) {
      const d = 6371 * Math.acos(Math.min(1, Math.sin(lat * A.D2R) * Math.sin(c[2] * A.D2R) + Math.cos(lat * A.D2R) * Math.cos(c[2] * A.D2R) * Math.cos((lon - c[3]) * A.D2R)));
      if (d < bd) { bd = d; best = c; }
    }
    return bd <= maxKm ? best : null;
  }

  /* ---------- charts ---------- */
  function chartCtx(cv) {
    const f = fitCanvas(cv, 2), ctx = cv.getContext('2d');
    ctx.setTransform(f.dpr, 0, 0, f.dpr, 0, 0); ctx.clearRect(0, 0, f.cw, f.ch);
    return { ctx, w: f.cw, h: f.ch };
  }
  /* altitude of the Sun over the local day with twilight bands */
  function drawAltChart(cv, day, nowMs) {
    const { ctx, w, h } = chartCtx(cv);
    const pl = 30, pr = 6, pt = 8, pb = 18, W = w - pl - pr, H = h - pt - pb;
    const y = a => pt + H * (1 - (a + 90) / 180), x = i => pl + W * i / (day.alts.length - 1);
    const bands = [[90, 0, 'rgba(255,190,60,.10)'], [0, -6, 'rgba(110,90,255,.16)'], [-6, -12, 'rgba(70,70,190,.16)'], [-12, -18, 'rgba(40,50,140,.18)'], [-18, -90, 'rgba(10,15,50,.35)']];
    for (const [a, b, c] of bands) { ctx.fillStyle = c; ctx.fillRect(pl, y(a), W, y(b) - y(a)); }
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1; ctx.font = '10px Inter, sans-serif'; ctx.fillStyle = '#8c98bd';
    for (const a of [90, 45, 0, -45, -90]) { ctx.beginPath(); ctx.moveTo(pl, y(a)); ctx.lineTo(pl + W, y(a)); ctx.stroke(); ctx.fillText(a + '°', 2, y(a) + 3); }
    for (let hh = 0; hh <= 24; hh += 6) { const xx = pl + W * hh / 24; ctx.fillText(fmtClock(day.t0 + hh * 3600e3), Math.min(xx - 12, w - 32), h - 4); }
    const g = ctx.createLinearGradient(0, y(90), 0, y(-90)); g.addColorStop(0, '#ffd36b'); g.addColorStop(.5, '#ff9a1a'); g.addColorStop(.52, '#7a7cff'); g.addColorStop(1, '#2b3570');
    ctx.strokeStyle = g; ctx.lineWidth = 2.2; ctx.beginPath();
    day.alts.forEach((a, i) => i ? ctx.lineTo(x(i), y(a)) : ctx.moveTo(x(i), y(a))); ctx.stroke();
    const fi = (nowMs - day.t0) / day.step;
    if (fi >= 0 && fi <= day.alts.length - 1) {
      const a = A.sunAltAz(nowMs, S.pin.lat, S.pin.lon).alt, xx = pl + W * fi / (day.alts.length - 1);
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(xx, pt); ctx.lineTo(xx, pt + H); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = a > 0 ? '#ffd36b' : '#9fb0ff'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(xx, y(a), 4.5, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    }
  }
  /* daylight hours through the year for the pin */
  function drawYearChart(cv, lat, nowMs) {
    const { ctx, w, h } = chartCtx(cv);
    const pl = 26, pr = 6, pt = 8, pb = 18, W = w - pl - pr, H = h - pt - pb;
    const year = new Date(nowMs).getUTCFullYear(), t0 = Date.UTC(year, 0, 1), N = 120;
    ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.fillStyle = '#8c98bd'; ctx.font = '10px Inter, sans-serif';
    for (const hh of [0, 6, 12, 18, 24]) { const yy = pt + H * (1 - hh / 24); ctx.beginPath(); ctx.moveTo(pl, yy); ctx.lineTo(pl + W, yy); ctx.stroke(); ctx.fillText(hh + 'h', 2, yy + 3); }
    ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'].forEach((m, i) => ctx.fillText(m, pl + W * (i + .35) / 12, h - 4));
    const pts = [];
    for (let i = 0; i <= N; i++) { const t = t0 + i / N * 365.25 * 86400e3; pts.push([pl + W * i / N, pt + H * (1 - A.dayLengthFromDec(lat, A.sun(t).dec) / 24)]); }
    const g = ctx.createLinearGradient(0, pt, 0, pt + H); g.addColorStop(0, 'rgba(255,176,32,.45)'); g.addColorStop(1, 'rgba(255,176,32,.02)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(pl, pt + H); pts.forEach(p => ctx.lineTo(p[0], p[1])); ctx.lineTo(pl + W, pt + H); ctx.fill();
    ctx.strokeStyle = '#ffb020'; ctx.lineWidth = 2; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
    const f = (nowMs - t0) / (365.25 * 86400e3);
    if (f >= 0 && f <= 1) { const xx = pl + W * f, yy = pt + H * (1 - A.dayLengthFromDec(lat, A.sun(nowMs).dec) / 24); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(xx, yy, 4, 0, 7); ctx.fill(); }
  }
  /* daylight hours vs latitude today */
  function drawLatChart(cv, dec) {
    const { ctx, w, h } = chartCtx(cv);
    const pl = 26, pr = 8, pt = 8, pb = 18, W = w - pl - pr, H = h - pt - pb;
    ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.fillStyle = '#8c98bd'; ctx.font = '10px Inter, sans-serif';
    for (const hh of [0, 12, 24]) { const yy = pt + H * (1 - hh / 24); ctx.beginPath(); ctx.moveTo(pl, yy); ctx.lineTo(pl + W, yy); ctx.stroke(); ctx.fillText(hh + 'h', 2, yy + 3); }
    for (const la of [-90, -45, 0, 45, 90]) ctx.fillText((la > 0 ? la + 'N' : la < 0 ? -la + 'S' : '0'), pl + W * (la + 90) / 180 - 8, h - 4);
    ctx.strokeStyle = '#7ef0d0'; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i <= 180; i++) { const la = -90 + i, xx = pl + W * i / 180, yy = pt + H * (1 - A.dayLengthFromDec(Math.max(-89.99, Math.min(89.99, la)), dec) / 24); i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy); }
    ctx.stroke();
    if (S.pin) { const xx = pl + W * (S.pin.lat + 90) / 180, yy = pt + H * (1 - A.dayLengthFromDec(Math.max(-89.99, Math.min(89.99, S.pin.lat)), dec) / 24); ctx.fillStyle = '#ffb020'; ctx.beginPath(); ctx.arc(xx, yy, 4, 0, 7); ctx.fill(); }
  }

  /* ---------- shared panel blocks ---------- */
  let dayCache = { key: '', day: null };
  function localDay(ms, lat, lon) {
    // window = local mean solar day containing ms
    const off = lon / 15 * 3600e3;
    const t0 = Math.floor((ms + off) / 86400e3) * 86400e3 - off;
    const key = `${t0}|${lat.toFixed(3)}|${lon.toFixed(3)}`;
    if (dayCache.key !== key) dayCache = { key, day: A.sunDay(t0, lat, lon) };
    return dayCache.day;
  }

  function pinBlock(prefix) {
    if (!S.pin) {
      return `<div class="card"><h3>Your place</h3><p class="muted" style="margin:0 0 10px">Click anywhere on the map or globe to see sunrise, sunset, twilight and the Sun's path there — or:</p>
        <div class="btns"><button class="btn sun" data-act="locate">📍 Use my location</button></div>
        <input class="search" data-act="search" placeholder="Search a city…" style="margin-top:10px"><div class="results" data-res></div></div>`;
    }
    const p = S.pin, t = S.t;
    const sun = A.sun(t), hz = A.horizontal(sun.ra, sun.dec, sun.gmst, p.lat, p.lon), ls = lightState(hz.alt);
    const m = A.moon(t), mz = A.horizontal(m.ra, m.dec, m.gmst, p.lat, p.lon);
    const day = localDay(t, p.lat, p.lon), ev = day.ev;
    const name = p.name || (nearestCity(p.lat, p.lon) || [])[0] || 'Pinned location';
    let riseTxt;
    if (ev.rise.up == null && ev.rise.down == null) riseTxt = day.noonAlt > 0 ? '☀ Midnight Sun — the Sun never sets today' : '🌑 Polar night — the Sun never rises today';
    const row = (k, a, b) => `<dt>${k}</dt><dd>${fmtClock(a)} → ${fmtClock(b)}</dd>`;
    return `<div class="card hl">
      <div class="row between"><div><b style="font-size:15px">${name}</b><div class="muted" style="font-size:12px">${fmtLatLon(p.lat, p.lon)}</div></div><span class="pill ${ls.cls}">${ls.label}</span></div>
      <div class="row" style="gap:18px;margin:10px 0 6px">
        <div><div class="muted" style="font-size:11px">SUN ALTITUDE</div><div class="big">${hz.alt.toFixed(1)}°</div></div>
        <div><div class="muted" style="font-size:11px">AZIMUTH</div><div class="big">${hz.az.toFixed(0)}°<small>${compass(hz.az)}</small></div></div>
        <div><div class="muted" style="font-size:11px">DAY LENGTH</div><div class="big">${fmtDur(day.dayLength)}</div></div>
      </div>
      ${riseTxt ? `<p style="margin:6px 0;color:#ffd27a">${riseTxt}</p>` : ''}
      <dl class="kv">
        <dt>🌅 Sunrise</dt><dd>${fmtClock(ev.rise.up)}</dd>
        <dt>☀ Solar noon</dt><dd>${fmtClock(day.noon)} · ${day.noonAlt.toFixed(1)}°</dd>
        <dt>🌇 Sunset</dt><dd>${fmtClock(ev.rise.down)}</dd>
        ${row('Golden hour (am)', ev.rise.up, ev.golden.up)}
        ${row('Golden hour (pm)', ev.golden.down, ev.rise.down)}
        ${row('Civil twilight', ev.civil.up, ev.rise.up)}
        <dt>Civil dusk ends</dt><dd>${fmtClock(ev.civil.down)}</dd>
        <dt>Nautical dawn / dusk</dt><dd>${fmtClock(ev.nautical.up)} / ${fmtClock(ev.nautical.down)}</dd>
        <dt>Astronomical dawn / dusk</dt><dd>${fmtClock(ev.astro.up)} / ${fmtClock(ev.astro.down)}</dd>
        <dt>Local solar time</dt><dd>${fmtClock(t, 'solar', true)}</dd>
        <dt>☾ Moon alt / az</dt><dd>${mz.alt.toFixed(1)}° / ${mz.az.toFixed(0)}° ${compass(mz.az)}</dd>
      </dl>
      <p class="muted" style="font-size:11px;margin:8px 0 4px">Sun altitude through the local day (${zoned(t).label})</p>
      <canvas class="chart" data-chart="alt-${prefix}"></canvas>
      <p class="muted" style="font-size:11px;margin:10px 0 4px">Hours of daylight through ${new Date(t).getUTCFullYear()}</p>
      <canvas class="chart" data-chart="year-${prefix}" style="height:110px"></canvas>
      <div class="btns" style="margin-top:10px"><button class="btn" data-act="locate">📍 My location</button><button class="btn" data-act="unpin">✕ Clear pin</button></div>
      <input class="search" data-act="search" placeholder="Search a city…" style="margin-top:10px"><div class="results" data-res></div>
    </div>`;
  }

  function sunBlock(prefix) {
    const t = S.t, s = A.sun(t), m = A.moon(t);
    const seasons = A.nextSeasons(t);
    const peri = A.nextApsis('earth', t, 0), aph = A.nextApsis('earth', t, 180);
    const st = A.planetState('earth', t);
    return `<div class="card">
      <h3>☀ Sun right now</h3>
      <dl class="kv">
        <dt>Subsolar point</dt><dd>${fmtLatLon(s.subLat, s.subLon)}</dd>
        <dt>Declination</dt><dd>${s.dec.toFixed(3)}°</dd>
        <dt>Equation of time</dt><dd>${s.eot >= 0 ? '+' : '−'}${Math.floor(Math.abs(s.eot))}m ${pad(Math.round(Math.abs(s.eot) % 1 * 60))}s</dd>
        <dt>Earth–Sun distance</dt><dd>${s.R.toFixed(5)} AU</dd>
        <dt></dt><dd>${fmtNum(s.R * A.AU_KM)} km</dd>
        <dt>Sunlight travel time</dt><dd>${Math.floor(s.R * A.AU_KM / A.C_KMS / 60)}m ${pad(Math.round(s.R * A.AU_KM / A.C_KMS % 60))}s</dd>
        <dt>Apparent diameter</dt><dd>${(s.diam * 60).toFixed(2)}′</dd>
        <dt>Solar irradiance (top of atm.)</dt><dd>${fmtNum(A.SOLAR_CONST / (s.R * s.R))} W/m²</dd>
        <dt>Earth orbital speed</dt><dd>${st.speed.toFixed(2)} km/s</dd>
      </dl></div>
      <div class="card"><h3>🗓 Seasons</h3><div class="seasons-list">
        ${seasons.map(e => `<div><span>${e.name}</span><span><span class="mono">${fmtDate(e.t)} ${fmtClock(e.t)}</span><br><span class="countdown">${fmtCountdown(e.t - t)}</span></span></div>`).join('')}
        <div><span>Perihelion (closest)</span><span><span class="mono">≈ ${fmtDate(peri)}</span><br><span class="countdown">${fmtCountdown(peri - t)}</span></span></div>
        <div><span>Aphelion (farthest)</span><span><span class="mono">≈ ${fmtDate(aph)}</span><br><span class="countdown">${fmtCountdown(aph - t)}</span></span></div>
      </div>
      <p class="muted" style="font-size:11px;margin:10px 0 4px">Hours of daylight by latitude today</p>
      <canvas class="chart" data-chart="lat-${prefix}" style="height:110px"></canvas></div>
      <div class="card"><h3>☾ Moon</h3>
        <div class="row" style="gap:14px"><canvas data-chart="moon-${prefix}" width="64" height="64" style="width:64px;height:64px"></canvas>
        <div><b>${m.phaseName}</b><div class="muted">${(m.illum * 100).toFixed(1)}% illuminated · age ${(m.age / 360 * 29.53).toFixed(1)} d</div></div></div>
        <dl class="kv" style="margin-top:8px"><dt>Sublunar point</dt><dd>${fmtLatLon(m.subLat, m.subLon)}</dd><dt>Earth–Moon distance</dt><dd>${fmtNum(m.dist)} km</dd></dl>
      </div>`;
  }

  /* moon phase drawing (used in panels and maps) */
  function drawMoonPhase(ctx, cx, cy, r, m) {
    ctx.save();
    ctx.fillStyle = '#1b2140'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    const k = Math.cos(m.age * A.D2R); // 1 new, -1 full
    ctx.fillStyle = '#e9edff'; ctx.beginPath();
    // lit limb on the right while waxing (northern-hemisphere view)
    const sgn = m.waxing ? 1 : -1;
    ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, sgn < 0);
    ctx.ellipse(cx, cy, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, (k > 0) === (sgn > 0));
    ctx.fill();
    ctx.restore();
  }

  function wirePanel(panel, prefix) {
    panel.addEventListener('click', e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'locate') locateMe();
      if (a === 'unpin') { S.pin = null; try { localStorage.removeItem('ss-pin'); } catch (er) {} S.dirty = true; bus.emit('pin'); }
      if (a === 'city') { const c = window.CITIES[+b.dataset.i]; setPin(c[2], c[3], c[0]); bus.emit('locate'); }
    });
    panel.addEventListener('input', e => {
      if (e.target.dataset.act !== 'search') return;
      const q = e.target.value.trim().toLowerCase(), res = e.target.nextElementSibling;
      if (!q) { res.innerHTML = ''; return; }
      const m = /^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(q);
      if (m) { res.innerHTML = `<div data-act="coord" data-lat="${m[1]}" data-lon="${m[2]}">📍 Go to ${m[1]}, ${m[2]}</div>`; }
      else res.innerHTML = window.CITIES.map((c, i) => [c, i]).filter(([c]) => (c[0] + ' ' + c[1]).toLowerCase().includes(q)).slice(0, 12)
        .map(([c, i]) => `<div data-act="city" data-i="${i}">${c[0]} <span class="muted">${c[1]}</span></div>`).join('') || '<div class="muted">No match — type “lat, lon” to go anywhere</div>';
      S.panelHold = Date.now();
    });
    panel.addEventListener('click', e => { const b = e.target.closest('[data-act=coord]'); if (b) { setPin(+b.dataset.lat, +b.dataset.lon); bus.emit('locate'); } });
    panel.addEventListener('focusin', e => { if (e.target.dataset.act === 'search') S.panelHold = Infinity; });
    panel.addEventListener('focusout', e => { if (e.target.dataset.act === 'search') S.panelHold = Date.now() + 400; });
  }

  /* render panel html (throttled) while keeping search box focus */
  function renderPanel(panel, prefix, html) {
    if (S.panelHold && Date.now() < S.panelHold) return false;
    if (panel._html === html) return false;
    const st = panel.scrollTop; panel.innerHTML = html; panel._html = html; panel.scrollTop = st;
    return true;
  }
  function drawPanelCharts(panel, prefix) {
    const t = S.t;
    const alt = panel.querySelector(`[data-chart="alt-${prefix}"]`);
    if (alt && S.pin) drawAltChart(alt, localDay(t, S.pin.lat, S.pin.lon), t);
    const yr = panel.querySelector(`[data-chart="year-${prefix}"]`);
    if (yr && S.pin) drawYearChart(yr, S.pin.lat, t);
    const lat = panel.querySelector(`[data-chart="lat-${prefix}"]`);
    if (lat) drawLatChart(lat, A.sun(t).dec);
    const mc = panel.querySelector(`[data-chart="moon-${prefix}"]`);
    if (mc) { const c = mc.getContext('2d'); c.clearRect(0, 0, 64, 64); drawMoonPhase(c, 32, 32, 28, A.moon(t)); }
  }

  window.SS = {
    $, $$, S, bus, SPEEDS, A, pad, fmtLat, fmtLon, fmtLatLon, fmtDur, fmtNum, fmtDate, fmtClock, fmtDateTime, fmtCountdown, zoned, localTZ,
    fitCanvas, toast, layerBar, lightState, compass, setPin, locateMe, nearestCity, pinBlock, sunBlock, wirePanel, renderPanel, drawPanelCharts,
    drawMoonPhase, localDay
  };
})();
