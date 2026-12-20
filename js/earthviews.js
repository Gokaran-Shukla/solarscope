/* Day & night world map + 3D globe */
(function () {
  'use strict';
  const { $, S, A, bus, fitCanvas, layerBar, lightState, fmtLatLon, fmtClock, nearestCity, compass, setPin } = window.SS;
  const W = window.WORLD;
  const land50 = topojson.feature(W.land50, W.land50.objects.land);
  const land110 = topojson.feature(W.land110, W.land110.objects.land);
  const borders = topojson.mesh(W.countries50, W.countries50.objects.countries, (a, b) => a !== b);
  const graticule = d3.geoGraticule10();
  const SPHERE = { type: 'Sphere' };
  const parallels = [
    ['Tropic of Cancer', 23.4365], ['Tropic of Capricorn', -23.4365], ['Arctic Circle', 66.5635], ['Antarctic Circle', -66.5635], ['Equator', 0]
  ].map(([n, la]) => ({ n, la, g: { type: 'LineString', coordinates: d3.range(-180, 180.1, 2).map(lo => [lo, la]) } }));

  /* stars for backgrounds */
  const STARS = Array.from({ length: 700 }, () => [Math.random(), Math.random(), Math.random() ** 3 * 1.4 + 0.2, Math.random()]);
  function drawStars(ctx, w, h, k = 1) {
    ctx.fillStyle = '#fff';
    for (const [x, y, r, a] of STARS) { ctx.globalAlpha = a * 0.7; ctx.beginPath(); ctx.arc(x * w, y * h, r * k, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
  }

  /* ---------- shared overlay: night, twilight, sun, moon, cities ---------- */
  const NIGHT_LAYERS = [[90.833, 'rgba(10,16,48,0.40)'], [96, 'rgba(6,10,34,0.32)'], [102, 'rgba(4,8,26,0.30)'], [108, 'rgba(2,4,16,0.38)']];
  function drawOverlay(ctx, path, proj, L, t, opt) {
    const sun = A.sun(t), moon = A.moon(t);
    const anti = [sun.subLon + 180, -sun.subLat];
    const circ = d3.geoCircle().center(anti).precision(opt.globe ? 1.5 : 0.8);
    // night & twilight
    if (L.twilight) {
      for (const [r, c] of NIGHT_LAYERS) { ctx.fillStyle = c; ctx.beginPath(); path(circ.radius(r)()); ctx.fill(); }
    } else { ctx.fillStyle = 'rgba(4,8,26,0.78)'; ctx.beginPath(); path(circ.radius(90.833)()); ctx.fill(); }
    // city lights
    if (L.cities) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const c of window.CITIES) {
        const alt = A.altFromSub(sun.subLat, sun.subLon, c[2], c[3]);
        if (alt > -2) continue;
        if (opt.globe && d3.geoDistance([c[3], c[2]], opt.center) > Math.PI / 2) continue;
        const p = proj([c[3], c[2]]); if (!p) continue;
        const k = Math.min(1, (-2 - alt) / 8), r = (1.6 + Math.sqrt(c[4]) * 1.3) * opt.dotScale;
        const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 3);
        g.addColorStop(0, `rgba(255,220,140,${0.9 * k})`); g.addColorStop(0.25, `rgba(255,180,80,${0.45 * k})`); g.addColorStop(1, 'rgba(255,140,40,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p[0], p[1], r * 3, 0, 7); ctx.fill();
      }
      ctx.restore();
    }
    // terminator
    if (L.terminator) {
      ctx.strokeStyle = 'rgba(255,200,90,.75)'; ctx.lineWidth = 1.3 * opt.dpr; ctx.setLineDash([6 * opt.dpr, 4 * opt.dpr]);
      ctx.beginPath(); path(circ.radius(90.833)()); ctx.stroke(); ctx.setLineDash([]);
    }
    // noon & midnight meridians
    if (L.meridians) {
      ctx.lineWidth = 1.2 * opt.dpr;
      ctx.strokeStyle = 'rgba(255,190,60,.55)'; ctx.beginPath(); path({ type: 'LineString', coordinates: d3.range(-90, 90.1, 2).map(la => [sun.subLon, la]) }); ctx.stroke();
      ctx.strokeStyle = 'rgba(140,160,255,.45)'; ctx.beginPath(); path({ type: 'LineString', coordinates: d3.range(-90, 90.1, 2).map(la => [sun.subLon + 180, la]) }); ctx.stroke();
    }
    // sun track over ±12 h
    if (L.tracks) {
      ctx.fillStyle = 'rgba(255,200,80,.55)';
      for (let k = -24; k <= 24; k++) {
        if (!k) continue; const s2 = A.sun(t + k * 1800e3);
        if (opt.globe && d3.geoDistance([s2.subLon, s2.subLat], opt.center) > Math.PI / 2) continue;
        const p = proj([s2.subLon, s2.subLat]); if (p) { ctx.beginPath(); ctx.arc(p[0], p[1], (k % 2 ? 1.2 : 2) * opt.dpr, 0, 7); ctx.fill(); }
      }
      ctx.fillStyle = 'rgba(200,210,255,.45)';
      for (let k = -12; k <= 12; k++) {
        if (!k) continue; const m2 = A.moon(t + k * 3600e3);
        if (opt.globe && d3.geoDistance([m2.subLon, m2.subLat], opt.center) > Math.PI / 2) continue;
        const p = proj([m2.subLon, m2.subLat]); if (p) { ctx.beginPath(); ctx.arc(p[0], p[1], 1.4 * opt.dpr, 0, 7); ctx.fill(); }
      }
    }
    // moon
    if (L.moon && (!opt.globe || d3.geoDistance([moon.subLon, moon.subLat], opt.center) < Math.PI / 2)) {
      const p = proj([moon.subLon, moon.subLat]);
      if (p) {
        const r = 9 * opt.dpr;
        ctx.save(); ctx.shadowColor = '#b8c4ff'; ctx.shadowBlur = 16 * opt.dpr; window.SS.drawMoonPhase(ctx, p[0], p[1], r, moon); ctx.restore();
        ctx.strokeStyle = 'rgba(220,228,255,.6)'; ctx.lineWidth = opt.dpr; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.stroke();
        if (L.labels) label(ctx, p[0] + r + 4 * opt.dpr, p[1] + 4 * opt.dpr, 'Moon', '#cfd8ff', opt.dpr);
      }
    }
    // sun
    if (!opt.globe || d3.geoDistance([sun.subLon, sun.subLat], opt.center) < Math.PI / 2) {
      const p = proj([sun.subLon, sun.subLat]);
      if (p) {
        const r = 10 * opt.dpr;
        const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 5);
        g.addColorStop(0, 'rgba(255,240,180,.85)'); g.addColorStop(0.2, 'rgba(255,190,60,.45)'); g.addColorStop(1, 'rgba(255,150,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p[0], p[1], r * 5, 0, 7); ctx.fill();
        ctx.strokeStyle = '#ffcf5a'; ctx.lineWidth = 2 * opt.dpr;
        for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + t / 4e5; ctx.beginPath(); ctx.moveTo(p[0] + Math.cos(a) * r * 1.35, p[1] + Math.sin(a) * r * 1.35); ctx.lineTo(p[0] + Math.cos(a) * r * 1.85, p[1] + Math.sin(a) * r * 1.85); ctx.stroke(); }
        const g2 = ctx.createRadialGradient(p[0] - r * .3, p[1] - r * .3, 0, p[0], p[1], r);
        g2.addColorStop(0, '#fff8d8'); g2.addColorStop(.6, '#ffc23a'); g2.addColorStop(1, '#ff8a00');
        ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fill();
        if (L.labels) label(ctx, p[0] + r * 2 + 2, p[1] + 4 * opt.dpr, 'Subsolar point', '#ffd27a', opt.dpr);
      }
    }
    // pin
    if (S.pin && (!opt.globe || d3.geoDistance([S.pin.lon, S.pin.lat], opt.center) < Math.PI / 2)) {
      const p = proj([S.pin.lon, S.pin.lat]);
      if (p) {
        const d = opt.dpr, alt = A.altFromSub(sun.subLat, sun.subLon, S.pin.lat, S.pin.lon);
        ctx.fillStyle = alt > 0 ? '#ffb020' : '#7aa2ff';
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * d;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.bezierCurveTo(p[0] - 9 * d, p[1] - 12 * d, p[0] - 8 * d, p[1] - 24 * d, p[0], p[1] - 24 * d);
        ctx.bezierCurveTo(p[0] + 8 * d, p[1] - 24 * d, p[0] + 9 * d, p[1] - 12 * d, p[0], p[1]); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p[0], p[1] - 16 * d, 3.2 * d, 0, 7); ctx.fill();
      }
    }
  }
  function label(ctx, x, y, txt, col, dpr) {
    ctx.font = `600 ${11 * dpr}px Inter, system-ui, sans-serif`;
    ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(txt, x, y);
    ctx.fillStyle = col; ctx.fillText(txt, x, y);
  }

  function tipHTML(lat, lon, t) {
    const sun = A.sun(t), hz = A.horizontal(sun.ra, sun.dec, sun.gmst, lat, lon), ls = lightState(hz.alt);
    const m = A.moon(t), mz = A.horizontal(m.ra, m.dec, m.gmst, lat, lon);
    const c = nearestCity(lat, lon, 80);
    const solar = new Date(t + (lon / 15) * 3600e3 + sun.eot * 60e3);
    return `${c ? `<b>${c[0]}</b> <span class="muted">${c[1]}</span><br>` : ''}<span class="mono">${fmtLatLon(lat, lon)}</span><br>
      <span class="pill ${ls.cls}" style="margin:3px 0">${ls.label}</span><br>
      ☀ altitude <b>${hz.alt.toFixed(1)}°</b> · az ${hz.az.toFixed(0)}° ${compass(hz.az)}<br>
      ☾ altitude ${mz.alt.toFixed(1)}°<br>
      Solar time <b class="mono">${String(solar.getUTCHours()).padStart(2, '0')}:${String(solar.getUTCMinutes()).padStart(2, '0')}</b><br>
      <span class="muted">Click to pin</span>`;
  }
  function placeTip(tip, stage, x, y) {
    const r = stage.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = Math.min(x + 16, r.width - tw - 8) + 'px';
    tip.style.top = Math.min(y + 16, r.height - th - 8) + 'px';
    tip.style.opacity = 1;
  }

  /* ======================= FLAT MAP ======================= */
  const mapL = { twilight: true, terminator: true, cities: true, borders: true, grid: true, circles: false, meridians: false, tracks: true, moon: true, labels: true };
  const map = {
    cv: $('#mapCanvas'), tip: $('#mapTip'), stage: null, base: document.createElement('canvas'),
    projName: 'equirect', zoom: 1, rot: 0, ty: 0, needsBase: true, lastT: 0, lastDraw: 0, hover: null,
    init() {
      this.stage = this.cv.parentElement;
      layerBar($('#mapLayers'), [['twilight', 'Twilight bands'], ['terminator', 'Terminator'], ['cities', 'City lights'], ['tracks', 'Sun/Moon tracks'],
        ['moon', 'Moon'], ['meridians', 'Noon/midnight'], ['borders', 'Borders'], ['grid', 'Grid'], ['circles', 'Tropics & polar circles'], ['labels', 'Labels']], mapL, () => { this.needsBase = true; });
      const sel = document.createElement('label');
      sel.innerHTML = `<select id="projSel" style="background:transparent;border:0;color:inherit;font-size:12px"><option value="equirect">Equirectangular</option><option value="natural">Natural Earth</option><option value="mercator">Mercator</option><option value="robinson">Equal Earth</option></select>`;
      $('#mapLayers').prepend(sel);
      sel.querySelector('select').onchange = e => { this.projName = e.target.value; this.zoom = 1; this.ty = 0; this.needsBase = true; S.dirty = true; };
      this.interact();
    },
    projection() {
      const f = this.f, pad = 0;
      let p = this.projName === 'natural' ? d3.geoNaturalEarth1() : this.projName === 'mercator' ? d3.geoMercator() : this.projName === 'robinson' ? d3.geoEqualEarth() : d3.geoEquirectangular();
      p.rotate([-this.rot, 0]).precision(0.3);
      if (this.projName === 'mercator') p.clipExtent(null);
      p.fitSize([f.w - pad * 2, f.h - pad * 2], this.projName === 'mercator' ? { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-179.9, -78], [179.9, -78], [179.9, 82], [-179.9, 82], [-179.9, -78]]] } } : SPHERE);
      p.scale(p.scale() * this.zoom);
      const tr = p.translate(); p.translate([tr[0], tr[1] + this.ty]);
      return p;
    },
    interact() {
      const cv = this.cv; let drag = null;
      cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, rot: this.rot, ty: this.ty, moved: 0 }; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', e => {
        const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        if (drag) {
          const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(dy));
          if (drag.moved > 4) { const k = 360 / (this.proj.scale() * 2 * Math.PI); this.rot = drag.rot - dx * this.f.dpr * k * 1; this.ty = drag.ty + dy * this.f.dpr; this.clampTy(); this.needsBase = true; S.dirty = true; this.tip.style.opacity = 0; return; }
        }
        this.hover = [x, y];
        const ll = this.proj && this.proj.invert([x * this.f.dpr, y * this.f.dpr]);
        if (ll && isFinite(ll[0]) && Math.abs(ll[1]) <= 90 && d3.geoContains(SPHERE, ll) && this.onMap(x, y)) { this.tip.innerHTML = tipHTML(ll[1], ll[0], S.t); placeTip(this.tip, this.stage, x, y); cv.style.cursor = 'crosshair'; }
        else { this.tip.style.opacity = 0; cv.style.cursor = 'grab'; }
      });
      cv.addEventListener('pointerup', e => {
        if (drag && drag.moved <= 4) {
          const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
          const ll = this.proj.invert([x * this.f.dpr, y * this.f.dpr]);
          if (ll && this.onMap(x, y)) { const c = nearestCity(ll[1], ll[0], 30); setPin(ll[1], ll[0], c ? c[0] : null); }
        }
        drag = null;
      });
      cv.addEventListener('pointerleave', () => { this.tip.style.opacity = 0; this.hover = null; });
      cv.addEventListener('wheel', e => {
        e.preventDefault();
        const z0 = this.zoom; this.zoom = Math.max(1, Math.min(12, this.zoom * Math.exp(-e.deltaY * 0.0015)));
        const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * this.f.dpr, y = (e.clientY - r.top) * this.f.dpr;
        // zoom about cursor: adjust rotation and ty
        const k = this.zoom / z0, cx = this.f.w / 2, cy = this.f.h / 2;
        const degPerPx = 360 / (this.proj.scale() * 2 * Math.PI);
        this.rot += (x - cx) * degPerPx * (1 - 1 / k);
        this.ty = (this.ty - (y - cy)) * k + (y - cy);
        this.clampTy(); this.needsBase = true; S.dirty = true;
      }, { passive: false });
      cv.addEventListener('dblclick', () => { this.zoom = 1; this.ty = 0; this.needsBase = true; S.dirty = true; });
    },
    clampTy() { const lim = (this.f.h * (this.zoom - 1)) / 2; this.ty = Math.max(-lim, Math.min(lim, this.ty)); if (this.zoom === 1) this.ty = 0; },
    onMap(x, y) { const ll = this.proj.invert([x * this.f.dpr, y * this.f.dpr]); if (!ll) return false; const p = this.proj(ll); return p && Math.hypot(p[0] - x * this.f.dpr, p[1] - y * this.f.dpr) < 1; },
    drawBase() {
      const f = this.f, b = this.base; b.width = f.w; b.height = f.h;
      const ctx = b.getContext('2d'), p = this.proj, path = d3.geoPath(p, ctx);
      ctx.fillStyle = '#04060d'; ctx.fillRect(0, 0, f.w, f.h); drawStars(ctx, f.w, f.h, f.dpr * 0.7);
      const og = ctx.createLinearGradient(0, 0, 0, f.h); og.addColorStop(0, '#0d3463'); og.addColorStop(.5, '#14508f'); og.addColorStop(1, '#0d3463');
      ctx.fillStyle = og; ctx.beginPath(); path(SPHERE); ctx.fill();
      const lg = ctx.createLinearGradient(0, 0, 0, f.h); lg.addColorStop(0, '#d9e4dc'); lg.addColorStop(.18, '#5f8a4e'); lg.addColorStop(.38, '#9b8a52'); lg.addColorStop(.5, '#4d7f3c'); lg.addColorStop(.62, '#a28d56'); lg.addColorStop(.85, '#6d8a57'); lg.addColorStop(1, '#eef3f6');
      ctx.fillStyle = lg; ctx.beginPath(); path(this.zoom > 2.5 ? land50 : land50); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 0.6 * f.dpr; ctx.stroke();
      if (mapL.borders) { ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 0.5 * f.dpr; ctx.beginPath(); path(borders); ctx.stroke(); }
      if (mapL.grid) { ctx.strokeStyle = 'rgba(160,190,255,.14)'; ctx.lineWidth = 0.6 * f.dpr; ctx.beginPath(); path(graticule); ctx.stroke(); }
      if (mapL.circles) {
        for (const c of parallels) {
          ctx.strokeStyle = c.la === 0 ? 'rgba(255,255,255,.35)' : 'rgba(126,240,208,.55)'; ctx.setLineDash([5 * f.dpr, 4 * f.dpr]); ctx.lineWidth = f.dpr;
          ctx.beginPath(); path(c.g); ctx.stroke(); ctx.setLineDash([]);
          const pp = p([this.rot - 179 + 360 * 0.02, c.la]); if (pp) label(ctx, 6 * f.dpr, pp[1] - 4 * f.dpr, c.n, 'rgba(126,240,208,.85)', f.dpr * 0.9);
        }
      }
      ctx.strokeStyle = 'rgba(140,170,255,.35)'; ctx.lineWidth = f.dpr; ctx.beginPath(); path(SPHERE); ctx.stroke();
    },
    render(force) {
      const f = fitCanvas(this.cv, 2); this.f = f;
      if (f.changed) this.needsBase = true;
      const now = performance.now();
      const tChanged = Math.abs(S.t - this.lastT) > (S.rateIdx === 0 ? 20e3 : 0);
      if (!force && !this.needsBase && !S.dirty && !tChanged && now - this.lastDraw < 1000) return;
      this.proj = this.projection();
      if (this.needsBase) { this.drawBase(); this.needsBase = false; }
      const ctx = this.cv.getContext('2d');
      ctx.drawImage(this.base, 0, 0);
      ctx.save(); const path = d3.geoPath(this.proj, ctx); ctx.beginPath(); path(SPHERE); ctx.clip();
      drawOverlay(ctx, path, this.proj, mapL, S.t, { dpr: f.dpr, dotScale: f.dpr * Math.min(2, 0.6 + f.w / 2400 * this.zoom) });
      ctx.restore();
      this.lastT = S.t; this.lastDraw = now;
      if (this.hover && this.tip.style.opacity === '1') {
        const ll = this.proj.invert([this.hover[0] * f.dpr, this.hover[1] * f.dpr]);
        if (ll) this.tip.innerHTML = tipHTML(ll[1], ll[0], S.t);
      }
    }
  };

  /* ======================= GLOBE ======================= */
  const globeL = { twilight: true, terminator: true, cities: true, borders: true, grid: true, tracks: true, moon: true, atmosphere: true, follow: false, labels: true };
  const globe = {
    cv: $('#globeCanvas'), tip: $('#globeTip'), rot: [-46, -24, 0], vel: [0, 0], zoom: 1, dragging: false, lastT: 0, lastDraw: 0,
    init() {
      this.stage = this.cv.parentElement;
      layerBar($('#globeLayers'), [['follow', 'Follow the Sun'], ['twilight', 'Twilight bands'], ['terminator', 'Terminator'], ['cities', 'City lights'], ['tracks', 'Sun/Moon tracks'],
        ['moon', 'Moon'], ['atmosphere', 'Atmosphere'], ['borders', 'Borders'], ['grid', 'Grid'], ['labels', 'Labels']], globeL);
      const cv = this.cv; let drag = null;
      cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, r: [...this.rot], moved: 0, lt: performance.now() }; this.vel = [0, 0]; this.anim = null; cv.setPointerCapture(e.pointerId); this.dragging = true; });
      cv.addEventListener('pointermove', e => {
        const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        if (drag) {
          const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(dy));
          if (drag.moved > 3) {
            globeL.follow = false; const cb = $('#globeLayers input[data-k=follow]'); if (cb) cb.checked = false;
            const k = 0.25 / this.zoom * 520 / Math.max(300, Math.min(r.width, r.height));
            const nr = [drag.r[0] + dx * k, Math.max(-90, Math.min(90, drag.r[1] - dy * k)), 0];
            const now = performance.now(), dt = Math.max(1, now - drag.lt);
            this.vel = [(nr[0] - this.rot[0]) / dt * 16, (nr[1] - this.rot[1]) / dt * 16]; drag.lt = now;
            this.rot = nr; S.dirty = true; this.tip.style.opacity = 0; return;
          }
        }
        this.hover = [x, y]; this.updateTip();
      });
      cv.addEventListener('pointerup', e => {
        if (drag && drag.moved <= 3) {
          const r = cv.getBoundingClientRect(); const ll = this.proj.invert([(e.clientX - r.left) * this.f.dpr, (e.clientY - r.top) * this.f.dpr]);
          if (ll && d3.geoDistance(ll, [-this.rot[0], -this.rot[1]]) < Math.PI / 2) { const c = nearestCity(ll[1], ll[0], 30); setPin(ll[1], ll[0], c ? c[0] : null); }
        }
        drag = null; this.dragging = false;
      });
      cv.addEventListener('pointerleave', () => { this.tip.style.opacity = 0; this.hover = null; });
      cv.addEventListener('wheel', e => { e.preventDefault(); this.zoom = Math.max(0.5, Math.min(8, this.zoom * Math.exp(-e.deltaY * 0.0015))); S.dirty = true; }, { passive: false });
      document.querySelectorAll('[data-globe]').forEach(b => b.onclick = () => {
        const a = b.dataset.globe, s = A.sun(S.t), m = A.moon(S.t);
        globeL.follow = false; const cb = $('#globeLayers input[data-k=follow]'); if (cb) cb.checked = false;
        if (a === 'sun') this.flyTo(s.subLon, s.subLat);
        if (a === 'night') this.flyTo(s.subLon + 180, -s.subLat);
        if (a === 'moon') this.flyTo(m.subLon, m.subLat);
        if (a === 'np') this.flyTo(-this.rot[0] * -1 === 0 ? 0 : -this.rot[0], 90);
        if (a === 'sp') this.flyTo(-this.rot[0], -90);
        if (a === 'pin') { if (S.pin) this.flyTo(S.pin.lon, S.pin.lat); else window.SS.locateMe(); }
      });
      bus.on('locate', () => { if (S.pin) this.flyTo(S.pin.lon, S.pin.lat); });
    },
    updateTip() {
      if (!this.hover || !this.proj) return;
      const [x, y] = this.hover, ll = this.proj.invert([x * this.f.dpr, y * this.f.dpr]);
      if (ll && d3.geoDistance(ll, [-this.rot[0], -this.rot[1]]) < Math.PI / 2 && Math.hypot(x * this.f.dpr - this.f.w / 2, y * this.f.dpr - this.f.h / 2) < this.proj.scale()) {
        this.tip.innerHTML = tipHTML(ll[1], ll[0], S.t); placeTip(this.tip, this.stage, x, y); this.cv.style.cursor = 'crosshair';
      } else { this.tip.style.opacity = 0; this.cv.style.cursor = 'grab'; }
    },
    flyTo(lon, lat) {
      const from = [...this.rot], to = [-lon, -lat, 0];
      to[0] = from[0] + A.wrap180(to[0] - from[0]);
      const t0 = performance.now(), dur = 1100;
      this.vel = [0, 0];
      this.anim = () => { const k = Math.min(1, (performance.now() - t0) / dur), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; this.rot = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e, 0]; if (k >= 1) this.anim = null; S.dirty = true; };
    },
    render(force) {
      const f = fitCanvas(this.cv, 1.5); this.f = f;
      if (this.anim) this.anim();
      if (!this.dragging && (Math.abs(this.vel[0]) + Math.abs(this.vel[1]) > 0.01)) {
        this.rot = [this.rot[0] + this.vel[0], Math.max(-90, Math.min(90, this.rot[1] + this.vel[1])), 0]; this.vel = [this.vel[0] * 0.94, this.vel[1] * 0.94]; S.dirty = true;
      }
      if (globeL.follow) { const s = A.sun(S.t); this.rot = [-s.subLon, -s.subLat, 0]; }
      const now = performance.now();
      const tChanged = Math.abs(S.t - this.lastT) > (S.rateIdx === 0 ? 20e3 : 0);
      const moving = this.dragging || !!this.anim || Math.abs(this.vel[0]) + Math.abs(this.vel[1]) > 0.01 || (S.playing && !S.live && S.rateIdx > 0);
      if (!moving && this.lowQ) force = true;
      if (!force && !f.changed && !S.dirty && !tChanged && now - this.lastDraw < 1000) return;
      this.lastT = S.t; this.lastDraw = now; this.lowQ = moving;
      const LAND = moving ? land110 : land50;
      const R = Math.min(f.w, f.h) * 0.42 * this.zoom;
      const p = d3.geoOrthographic().rotate(this.rot).translate([f.w / 2, f.h / 2]).scale(R).clipAngle(90).precision(0.4);
      this.proj = p;
      const ctx = this.cv.getContext('2d'), path = d3.geoPath(p, ctx), d = f.dpr;
      ctx.fillStyle = '#03050c'; ctx.fillRect(0, 0, f.w, f.h); drawStars(ctx, f.w, f.h, d * 0.8);
      const cx = f.w / 2, cy = f.h / 2;
      if (globeL.atmosphere) {
        const ag = ctx.createRadialGradient(cx, cy, R * 0.98, cx, cy, R * 1.16);
        ag.addColorStop(0, 'rgba(110,170,255,.55)'); ag.addColorStop(.35, 'rgba(80,140,255,.18)'); ag.addColorStop(1, 'rgba(60,120,255,0)');
        ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(cx, cy, R * 1.16, 0, 7); ctx.fill();
      }
      const og = ctx.createRadialGradient(cx - R * .3, cy - R * .35, R * .1, cx, cy, R);
      og.addColorStop(0, '#2a6fc0'); og.addColorStop(.7, '#124a8a'); og.addColorStop(1, '#0a2c57');
      ctx.fillStyle = og; ctx.beginPath(); path(SPHERE); ctx.fill();
      ctx.save(); ctx.beginPath(); path(SPHERE); ctx.clip();
      ctx.fillStyle = '#6f9a58'; ctx.beginPath(); path(LAND); ctx.fill();
      // latitude tint (ice caps, deserts) — cheap: overlay polar caps
      ctx.fillStyle = 'rgba(235,242,248,.85)';
      ctx.save(); ctx.beginPath(); path(LAND); ctx.clip();
      ctx.beginPath(); path(d3.geoCircle().center([0, 90]).radius(22)()); path(d3.geoCircle().center([0, -90]).radius(26)()); ctx.fill();
ctx.restore();
      if (globeL.borders && !moving) { ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 0.5 * d; ctx.beginPath(); path(borders); ctx.stroke(); }
      if (globeL.grid) { ctx.strokeStyle = 'rgba(160,190,255,.16)'; ctx.lineWidth = 0.6 * d; ctx.beginPath(); path(graticule); ctx.stroke(); }
      // day-side sheen
      const s = A.sun(S.t), sp = p([s.subLon, s.subLat]);
      if (sp && d3.geoDistance([s.subLon, s.subLat], [-this.rot[0], -this.rot[1]]) < Math.PI / 2) {
        const sg = ctx.createRadialGradient(sp[0], sp[1], 0, sp[0], sp[1], R * 0.9);
        sg.addColorStop(0, 'rgba(255,245,210,.28)'); sg.addColorStop(1, 'rgba(255,245,210,0)');
        ctx.fillStyle = sg; ctx.beginPath(); path(SPHERE); ctx.fill();
      }
      drawOverlay(ctx, path, p, globeL, S.t, { dpr: d, globe: true, center: [-this.rot[0], -this.rot[1]], dotScale: d * Math.min(2.2, 0.5 + R / 500) });
      // limb darkening
      const lg = ctx.createRadialGradient(cx, cy, R * 0.75, cx, cy, R);
      lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(0,0,10,.45)');
      ctx.fillStyle = lg; ctx.beginPath(); path(SPHERE); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(150,190,255,.45)'; ctx.lineWidth = d; ctx.beginPath(); path(SPHERE); ctx.stroke();
      // compass hint: where is the Sun when it is behind?
      if (!sp || d3.geoDistance([s.subLon, s.subLat], [-this.rot[0], -this.rot[1]]) >= Math.PI / 2) {
        const ang = Math.atan2(...(() => { const q = d3.geoOrthographic().rotate(this.rot).translate([0, 0]).scale(1).clipAngle(180)([s.subLon, s.subLat]); return [q[1], q[0]]; })());
        const ex = cx + Math.cos(ang) * (R + 34 * d), ey = cy + Math.sin(ang) * (R + 34 * d);
        ctx.fillStyle = '#ffb020'; ctx.beginPath(); ctx.arc(ex, ey, 7 * d, 0, 7); ctx.fill();
        label(ctx, ex + 10 * d, ey + 4 * d, 'Sun (behind)', '#ffd27a', d);
      }
      if (this.hover && !this.dragging) this.updateTip();
    }
  };

  window.EarthViews = { map, globe };
})();
