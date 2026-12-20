/* Solar system orrery: true heliocentric positions, interactive 3D camera */
(function () {
  'use strict';
  const { $, $$, S, A, bus, fitCanvas, layerBar, fmtNum, fmtDate, fmtCountdown, renderPanel } = window.SS;
  const P = A.PLANETS;

  const L = { orbits: true, labels: true, trails: true, belt: true, seasons: true, grid: true, axis: true, pluto: true, sunline: true };
  const ZODIAC = [[29, 'Aries'], [53.5, 'Taurus'], [90.3, 'Gemini'], [118, 'Cancer'], [138, 'Leo'], [174, 'Virgo'], [218, 'Libra'], [241, 'Scorpius'], [248, 'Ophiuchus'], [266, 'Sagittarius'], [300, 'Capricornus'], [328, 'Aquarius'], [352, 'Pisces']];
  function constellationAt(lon) { lon = A.norm360(lon); let name = 'Pisces'; for (const [s, n] of ZODIAC) if (lon >= s) name = n; return name; }

  // asteroid belt particles (a, phase0, e-ish wobble, z)
  const BELT = Array.from({ length: 900 }, () => { const a = 2.15 + Math.random() * 1.2 + (Math.random() < .1 ? Math.random() * .3 : 0); return [a, Math.random() * Math.PI * 2, (Math.random() - .5) * .25, (Math.random() - .5) * .12 * a]; });
  // Kuiper-belt haze
  const KUIPER = Array.from({ length: 500 }, () => [30 + Math.random() * 20, Math.random() * Math.PI * 2, (Math.random() - .5) * 0.15, (Math.random() - .5) * 4]);
  const STARS = Array.from({ length: 900 }, () => [Math.random(), Math.random(), Math.random() ** 3 * 1.5 + .2, Math.random()]);

  const O = {
    cv: $('#orreryCanvas'), tip: $('#orreryTip'),
    yaw: 0, elev: 90, zoom: 1, pan: [0, 0], scale: 'log', focus: null, sel: 'earth', hover: null,
    orbitCache: {}, lastT: 0, lastDraw: 0, anim: null,
    init() {
      layerBar($('#orreryLayers'), [['orbits', 'Orbits'], ['labels', 'Labels'], ['trails', 'Trails'], ['seasons', "Earth's seasons"], ['axis', 'Spin axes'],
        ['sunline', 'Sun–Earth line'], ['belt', 'Asteroid & Kuiper belts'], ['grid', 'Grid'], ['pluto', 'Pluto']], L);
      $$('#scaleSeg button').forEach(b => b.onclick = () => { $$('#scaleSeg button').forEach(x => x.classList.toggle('on', x === b)); this.scale = b.dataset.scale; S.dirty = true; });
      $$('#viewSeg button').forEach(b => b.onclick = () => { $$('#viewSeg button').forEach(x => x.classList.toggle('on', x === b)); this.animTo({ elev: { top: 90, tilt: 32, edge: 2 }[b.dataset.view] }); });
      $('#orbReset').onclick = () => { this.focus = null; this.animTo({ elev: 90, yaw: 0, zoom: 1, pan: [0, 0] }); $$('#viewSeg button').forEach(x => x.classList.toggle('on', x.dataset.view === 'top')); };
      const cv = this.cv; let drag = null;
      cv.addEventListener('contextmenu', e => e.preventDefault());
      cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, yaw: this.yaw, elev: this.elev, pan: [...this.pan], btn: e.button, shift: e.shiftKey, moved: 0 }; this.anim = null; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', e => {
        const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        if (drag) {
          const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(dy));
          if (drag.moved > 3) {
            if (drag.btn === 2 || drag.shift) { this.pan = [drag.pan[0] + dx, drag.pan[1] + dy]; this.focus = null; }
            else { this.yaw = drag.yaw - dx * 0.4; this.elev = Math.max(-90, Math.min(90, drag.elev + dy * 0.35)); $$('#viewSeg button').forEach(b => b.classList.remove('on')); }
            S.dirty = true; this.tip.style.opacity = 0; return;
          }
        }
        this.hover = [x, y]; this.hoverPick();
      });
      cv.addEventListener('pointerup', () => {
        if (drag && drag.moved <= 3 && this.hover) { const h = this.pick(this.hover[0], this.hover[1]); if (h) { this.sel = h; S.selPlanet = h; bus.emit('select', h); S.dirty = true; } }
        drag = null;
      });
      cv.addEventListener('dblclick', () => { const h = this.hover && this.pick(this.hover[0], this.hover[1]); this.focus = h || null; if (h) { this.sel = h; S.selPlanet = h; } this.pan = [0, 0]; if (h) this.animTo({ zoom: Math.max(this.zoom, h === 'sun' ? 1 : 3) }); S.dirty = true; });
      cv.addEventListener('pointerleave', () => { this.hover = null; this.tip.style.opacity = 0; });
      cv.addEventListener('wheel', e => {
        e.preventDefault(); const r = cv.getBoundingClientRect(); const mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2;
        const z0 = this.zoom; this.zoom = Math.max(0.3, Math.min(400, this.zoom * Math.exp(-e.deltaY * 0.0016))); const k = this.zoom / z0;
        if (!this.focus) { this.pan = [mx - (mx - this.pan[0]) * k, my - (my - this.pan[1]) * k]; }
        S.dirty = true;
      }, { passive: false });
      // touch pinch
      const pts = new Map(); let pinch = null;
      cv.addEventListener('pointerdown', e => { pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: this.zoom }; drag = null; } });
      cv.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]); if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; this.zoom = Math.max(.3, Math.min(400, pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d)); S.dirty = true; } });
      const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      bus.on('select', id => { this.sel = id; });
    },
    animTo(target) {
      const from = { yaw: this.yaw, elev: this.elev, zoom: this.zoom, pan: [...this.pan] }, t0 = performance.now(), dur = 900;
      this.anim = () => {
        const k = Math.min(1, (performance.now() - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        if (target.yaw != null) this.yaw = from.yaw + (target.yaw - from.yaw) * e;
        if (target.elev != null) this.elev = from.elev + (target.elev - from.elev) * e;
        if (target.zoom != null) this.zoom = from.zoom * Math.pow(target.zoom / from.zoom, e);
        if (target.pan) this.pan = [from.pan[0] + (target.pan[0] - from.pan[0]) * e, from.pan[1] + (target.pan[1] - from.pan[1]) * e];
        S.dirty = true; if (k >= 1) this.anim = null;
      };
    },
    sc(r) { // radial scaling, returns scaled radius (Pluto ~ 1)
      if (this.scale === 'true') return r / 40;
      if (this.scale === 'sqrt') return Math.sqrt(r / 40);
      return Math.log(1 + r / 0.25) / Math.log(1 + 40 / 0.25);
    },
    tf(p) { // AU ecliptic -> scaled 3D
      const r = Math.hypot(p[0], p[1], p[2]); if (r < 1e-9) return [0, 0, 0];
      const k = this.sc(r) / r; return [p[0] * k, p[1] * k, p[2] * k];
    },
    view(q) { // scaled 3D -> camera [x, y, depth]
      const cy = Math.cos(this.yaw * A.D2R), sy = Math.sin(this.yaw * A.D2R), ce = Math.cos(this.elev * A.D2R), se = Math.sin(this.elev * A.D2R);
      const x1 = q[0] * cy - q[1] * sy, y1 = q[0] * sy + q[1] * cy, z1 = q[2];
      return [x1, -(y1 * se + z1 * ce), y1 * ce - z1 * se];
    },
    toScreen(p, raw = false) {
      const v = this.view(raw ? p : this.tf(p));
      const persp = 1 / (1 + v[2] * 0.25);
      return [this.cx + (v[0] * persp - this.fc[0]) * this.k, this.cy + (v[1] * persp - this.fc[1]) * this.k, v[2]];
    },
    pick(x, y) {
      if (!this.screen) return null; let best = null, bd = 1e9; const d = this.f.dpr;
      for (const [id, s] of Object.entries(this.screen)) { const dd = Math.hypot(s[0] / d - x, s[1] / d - y); if (dd < Math.max(12, s[3] / d + 6) && dd < bd) { bd = dd; best = id; } }
      return best;
    },
    hoverPick() {
      const id = this.hover && this.pick(this.hover[0], this.hover[1]);
      this.cv.style.cursor = id ? 'pointer' : 'grab';
      if (!id) { this.tip.style.opacity = 0; return; }
      let html;
      if (id === 'sun') { html = `<b>The Sun</b><br>G2V star · radius 695,700 km<br><span class="muted">Double-click to centre</span>`; }
      else {
        const p = A.planetState(id, S.t), e = A.planetPos('earth', S.t), dE = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z), pl = A.BY_ID[id];
        html = `<b>${pl.name}</b> <span class="muted">${pl.kind}</span><br>From Sun <b class="mono">${p.r.toFixed(3)} AU</b><br>` + (id !== 'earth' ? `From Earth <b class="mono">${dE.toFixed(3)} AU</b> · light ${(dE * A.AU_KM / A.C_KMS / 60).toFixed(1)} min<br>` : '') +
          `Speed ${p.speed.toFixed(2)} km/s<br><span class="muted">Click: details · double-click: follow</span>`;
      }
      this.tip.innerHTML = html; const r = this.cv.getBoundingClientRect();
      this.tip.style.left = Math.min(this.hover[0] + 16, r.width - this.tip.offsetWidth - 8) + 'px'; this.tip.style.top = Math.min(this.hover[1] + 16, r.height - this.tip.offsetHeight - 8) + 'px'; this.tip.style.opacity = 1;
    },
    orbit(id) {
      const key = Math.round((S.t / 86400e3) / 3650); // refresh orbits every ~10 years of sim time
      const c = this.orbitCache[id];
      if (c && c.key === key) return c;
      const o = A.orbitPath(id, S.t, id === 'pluto' || id === 'mercury' ? 360 : 256);
      return (this.orbitCache[id] = { key, ...o });
    },
    render(force) {
      const f = fitCanvas(this.cv, 2); this.f = f;
      if (this.anim) this.anim();
      const now = performance.now();
      if (!force && !f.changed && !S.dirty && Math.abs(S.t - this.lastT) < (S.rateIdx === 0 ? 600e3 : 1) && now - this.lastDraw < 2000) return;
      this.lastT = S.t; this.lastDraw = now;
      const ctx = this.cv.getContext('2d'), d = f.dpr, t = S.t;
      const list = P.filter(p => L.pluto || p.id !== 'pluto');
      const maxR = this.sc(L.pluto ? 49.5 : 30.4);
      this.k = Math.min(f.w, f.h) * 0.46 / maxR * this.zoom;
      this.cx = f.w / 2 + this.pan[0] * d; this.cy = f.h / 2 + this.pan[1] * d;
      // focus
      this.fc = [0, 0];
      const pos = {}; for (const p of list) { const s = A.planetPos(p.id, t); pos[p.id] = [s.x, s.y, s.z]; }
      if (this.focus && this.focus !== 'sun' && pos[this.focus]) { const v = this.view(this.tf(pos[this.focus])); const persp = 1 / (1 + v[2] * .25); this.fc = [v[0] * persp, v[1] * persp]; }
      // background
      ctx.fillStyle = '#03040b'; ctx.fillRect(0, 0, f.w, f.h);
      ctx.fillStyle = '#fff'; for (const [x, y, r, a] of STARS) { ctx.globalAlpha = a * .6; ctx.beginPath(); ctx.arc(x * f.w, y * f.h, r * d * .7, 0, 7); ctx.fill(); } ctx.globalAlpha = 1;
      // grid
      if (L.grid) {
        ctx.lineWidth = d; ctx.font = `${10 * d}px Inter, sans-serif`;
        for (const r of [0.5, 1, 2, 5, 10, 20, 30, 40, 50]) {
          ctx.strokeStyle = 'rgba(120,150,230,.10)'; ctx.beginPath();
          for (let i = 0; i <= 120; i++) { const a = i / 120 * 2 * Math.PI, s = this.toScreen([r * Math.cos(a), r * Math.sin(a), 0]); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }
          ctx.stroke();
          const s = this.toScreen([r * Math.cos(-0.35), r * Math.sin(-0.35), 0]); ctx.fillStyle = 'rgba(140,160,220,.45)'; ctx.fillText(r + ' AU', s[0] + 3 * d, s[1]);
        }
        for (let a = 0; a < 360; a += 30) {
          const s0 = this.toScreen([0.05 * Math.cos(a * A.D2R), 0.05 * Math.sin(a * A.D2R), 0]), s1 = this.toScreen([52 * Math.cos(a * A.D2R), 52 * Math.sin(a * A.D2R), 0]);
          ctx.strokeStyle = a === 0 ? 'rgba(255,200,90,.28)' : 'rgba(120,150,230,.06)'; ctx.beginPath(); ctx.moveTo(s0[0], s0[1]); ctx.lineTo(s1[0], s1[1]); ctx.stroke();
        }
        const sv = this.toScreen([46, 0, 0]); ctx.fillStyle = 'rgba(255,200,90,.7)'; ctx.fillText('♈ vernal equinox direction', sv[0] - 150 * d, sv[1] - 6 * d);
      }
      // belts
      if (L.belt) {
        ctx.fillStyle = 'rgba(190,175,150,.55)';
        const days = (t - Date.UTC(2000, 0, 1, 12)) / 86400e3;
        for (const [a, ph, w, z] of BELT) { const n = 0.9856 / Math.pow(a, 1.5) * A.D2R, ang = ph + n * days, r = a + w * Math.sin(ang * 2 + ph); const s = this.toScreen([r * Math.cos(ang), r * Math.sin(ang), z]); ctx.fillRect(s[0], s[1], d * .9, d * .9); }
        if (L.pluto) { ctx.fillStyle = 'rgba(150,170,220,.28)'; for (const [a, ph, w, z] of KUIPER) { const ang = ph + 0.9856 / Math.pow(a, 1.5) * A.D2R * days; const s = this.toScreen([a * Math.cos(ang), a * Math.sin(ang), z]); ctx.fillRect(s[0], s[1], d * .9, d * .9); } }
      }
      // orbits
      if (L.orbits) {
        for (const p of list) {
          const o = this.orbit(p.id), sel = p.id === this.sel;
          ctx.strokeStyle = p.color; ctx.globalAlpha = sel ? .85 : .32; ctx.lineWidth = (sel ? 1.8 : 1) * d; ctx.beginPath();
          o.pts.forEach((q, i) => { const s = this.toScreen(q); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }); ctx.stroke();
          if (sel && p.id !== 'sun') {
            ctx.globalAlpha = .9; ctx.font = `${10 * d}px Inter, sans-serif`;
            const sp = this.toScreen(o.peri), sa = this.toScreen(o.aph);
            ctx.fillStyle = '#7ef0d0'; ctx.beginPath(); ctx.arc(sp[0], sp[1], 3 * d, 0, 7); ctx.fill(); ctx.fillText('perihelion', sp[0] + 5 * d, sp[1] - 4 * d);
            ctx.fillStyle = '#ff9a8a'; ctx.beginPath(); ctx.arc(sa[0], sa[1], 3 * d, 0, 7); ctx.fill(); ctx.fillText('aphelion', sa[0] + 5 * d, sa[1] - 4 * d);
          }
          ctx.globalAlpha = 1;
        }
      }
      // Earth season markers: Earth heliocentric longitude 180 (Mar eq), 270 (Jun sol), 0 (Sep eq), 90 (Dec sol)
      if (L.seasons) {
        const marks = [[180, 'March equinox'], [270, 'June solstice'], [0, 'September equinox'], [90, 'December solstice']];
        ctx.font = `600 ${10.5 * d}px Inter, sans-serif`;
        for (const [lon, n] of marks) {
          const r = 1.0, s = this.toScreen([r * Math.cos(lon * A.D2R), r * Math.sin(lon * A.D2R), 0]), s0 = this.toScreen([0, 0, 0]);
          ctx.strokeStyle = 'rgba(126,240,208,.25)'; ctx.setLineDash([3 * d, 4 * d]); ctx.lineWidth = d; ctx.beginPath(); ctx.moveTo(s0[0], s0[1]); ctx.lineTo(s[0], s[1]); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = '#7ef0d0'; ctx.beginPath(); ctx.arc(s[0], s[1], 2.6 * d, 0, 7); ctx.fill();
          const dx = s[0] - s0[0], dy = s[1] - s0[1], l = Math.hypot(dx, dy) || 1;
          ctx.textAlign = dx >= 0 ? 'left' : 'right'; ctx.fillStyle = 'rgba(126,240,208,.85)'; ctx.fillText(n, s[0] + dx / l * 8 * d, s[1] + dy / l * 12 * d + 3 * d); ctx.textAlign = 'left';
        }
      }
      // trails (recent path)
      if (L.trails) {
        for (const p of list) {
          const span = p.period * 86400e3 * 0.12, N = 40;
          for (let i = 0; i < N; i++) {
            const a = A.planetPos(p.id, t - span * i / N), b = A.planetPos(p.id, t - span * (i + 1) / N);
            const sa = this.toScreen([a.x, a.y, a.z]), sb = this.toScreen([b.x, b.y, b.z]);
            ctx.strokeStyle = p.color; ctx.globalAlpha = (1 - i / N) * .85; ctx.lineWidth = 2.2 * d * (1 - i / N) + .4 * d;
            ctx.beginPath(); ctx.moveTo(sa[0], sa[1]); ctx.lineTo(sb[0], sb[1]); ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
      }
      // Sun
      const s0 = this.toScreen([0, 0, 0]);
      const sr = Math.max(9, Math.min(40, 14 * Math.sqrt(this.zoom))) * d;
      let g = ctx.createRadialGradient(s0[0], s0[1], 0, s0[0], s0[1], sr * 5);
      g.addColorStop(0, 'rgba(255,230,150,.7)'); g.addColorStop(.2, 'rgba(255,170,40,.3)'); g.addColorStop(1, 'rgba(255,120,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s0[0], s0[1], sr * 5, 0, 7); ctx.fill();
      g = ctx.createRadialGradient(s0[0] - sr * .3, s0[1] - sr * .3, 0, s0[0], s0[1], sr);
      g.addColorStop(0, '#fffbe6'); g.addColorStop(.5, '#ffd45a'); g.addColorStop(1, '#ff8a00');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s0[0], s0[1], sr, 0, 7); ctx.fill();
      this.screen = { sun: [s0[0], s0[1], 0, sr] };
      // Sun–Earth line
      if (L.sunline) {
        const e = pos.earth, se = this.toScreen(e), r = Math.hypot(...e);
        const gg = ctx.createLinearGradient(s0[0], s0[1], se[0], se[1]); gg.addColorStop(0, 'rgba(255,200,80,.8)'); gg.addColorStop(1, 'rgba(79,143,232,.8)');
        ctx.strokeStyle = gg; ctx.lineWidth = 1.4 * d; ctx.setLineDash([2 * d, 3 * d]); ctx.beginPath(); ctx.moveTo(s0[0], s0[1]); ctx.lineTo(se[0], se[1]); ctx.stroke(); ctx.setLineDash([]);
        const mx = (s0[0] + se[0]) / 2, my = (s0[1] + se[1]) / 2;
        ctx.font = `600 ${11 * d}px Inter, sans-serif`; const txt = `${r.toFixed(4)} AU · ${(r * A.AU_KM / 1e6).toFixed(2)} M km · ${(r * A.AU_KM / A.C_KMS / 60).toFixed(2)} light-min`;
        if (Math.hypot(se[0] - s0[0], se[1] - s0[1]) < 260 * d) { this.sunEarthTxt = txt; }
        else { this.sunEarthTxt = null;
        ctx.save(); ctx.translate(mx, my); let ang = Math.atan2(se[1] - s0[1], se[0] - s0[0]); if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI; ctx.rotate(ang);
        ctx.textAlign = 'center'; ctx.lineWidth = 3 * d; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(txt, 0, -6 * d); ctx.fillStyle = '#ffe2a0'; ctx.fillText(txt, 0, -6 * d); ctx.restore(); }
      } else this.sunEarthTxt = null;
      // planets sorted by depth
      const draw = list.map(p => ({ p, s: this.toScreen(pos[p.id]) })).sort((a, b) => b.s[2] - a.s[2]);
      for (const { p, s } of draw) {
        const r = Math.max(3, Math.min(30, (2.2 + Math.log10(p.r / 1000 + 1) * 4.2) * Math.pow(this.zoom, .35))) * d;
        this.screen[p.id] = [s[0], s[1], s[2], r];
        // ring for Saturn
        if (p.id === 'saturn') { ctx.strokeStyle = 'rgba(230,210,154,.75)'; ctx.lineWidth = 1.6 * d; ctx.beginPath(); ctx.ellipse(s[0], s[1], r * 2.1, r * 2.1 * Math.max(.18, Math.abs(Math.sin(this.elev * A.D2R)) * .5), -0.3, 0, 7); ctx.stroke(); }
        // lit hemisphere toward the Sun
        const ang = Math.atan2(s0[1] - s[1], s0[0] - s[0]);
        const g2 = ctx.createRadialGradient(s[0] + Math.cos(ang) * r * .45, s[1] + Math.sin(ang) * r * .45, r * .1, s[0], s[1], r * 1.05);
        g2.addColorStop(0, '#ffffff'); g2.addColorStop(.25, p.color); g2.addColorStop(1, '#05060c');
        ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, 7); ctx.fill();
        if (p.id === this.sel) { ctx.strokeStyle = '#ffb020'; ctx.lineWidth = 1.5 * d; ctx.beginPath(); ctx.arc(s[0], s[1], r + 5 * d, 0, 7); ctx.stroke(); }
        if (L.axis) {
          const F = A.bodyFrame(p.id, t), z = A.eqToEcl(F.z);
          const a1 = this.view([z[0], z[1], z[2]]), l = Math.hypot(a1[0], a1[1]) || 1;
          ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.2 * d; ctx.beginPath();
          ctx.moveTo(s[0] - a1[0] / l * r * 1.7 * Math.min(1, l), s[1] - a1[1] / l * r * 1.7 * Math.min(1, l)); ctx.lineTo(s[0] + a1[0] / l * r * 1.7 * Math.min(1, l), s[1] + a1[1] / l * r * 1.7 * Math.min(1, l)); ctx.stroke();
          ctx.fillStyle = '#ff6b6b'; ctx.beginPath(); ctx.arc(s[0] + a1[0] / l * r * 1.7 * Math.min(1, l), s[1] + a1[1] / l * r * 1.7 * Math.min(1, l), 1.8 * d, 0, 7); ctx.fill();
        }
        if (L.labels) {
          if (p.id === 'earth' && this.sunEarthTxt) { ctx.font = `${10 * d}px Inter, sans-serif`; ctx.lineWidth = 3 * d; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.strokeText(this.sunEarthTxt, s[0] + r + 5 * d, s[1] + 17 * d); ctx.fillStyle = '#ffe2a0'; ctx.fillText(this.sunEarthTxt, s[0] + r + 5 * d, s[1] + 17 * d); }
          ctx.font = `600 ${11.5 * d}px Inter, sans-serif`; ctx.lineWidth = 3 * d; ctx.strokeStyle = 'rgba(0,0,0,.75)';
          ctx.strokeText(p.name, s[0] + r + 5 * d, s[1] + 4 * d); ctx.fillStyle = p.id === this.sel ? '#ffd27a' : '#dfe6ff'; ctx.fillText(p.name, s[0] + r + 5 * d, s[1] + 4 * d);
        }
      }
      // scale note
      ctx.font = `${11 * d}px Inter, sans-serif`; ctx.fillStyle = 'rgba(160,175,220,.75)'; ctx.textAlign = 'right';
      ctx.fillText(`${this.scale === 'true' ? 'True distance scale' : this.scale === 'sqrt' ? 'Square-root distance scale' : 'Logarithmic distance scale'} · planet sizes not to scale`, f.w - 12 * d, 112 * d);
      ctx.textAlign = 'left';
      if (this.hover) this.hoverPick();
    },
    panel() {
      const t = S.t, id = this.sel || 'earth';
      const e = A.planetState('earth', t);
      const sunLon = A.norm360(e.helLon + 180);
      const rows = P.map(p => {
        const s = A.planetPos(p.id, t), dE = Math.hypot(s.x - e.x, s.y - e.y, s.z - e.z);
        return `<tr data-pl="${p.id}" class="${p.id === id ? 'on' : ''}"><td><i style="background:${p.color}"></i>${p.name}</td><td>${s.r.toFixed(3)}</td><td>${p.id === 'earth' ? '—' : dE.toFixed(2)}</td><td>${(p.id === 'earth' ? s.r : dE) * A.AU_KM / A.C_KMS / 60 < 120 ? ((p.id === 'earth' ? s.r : dE) * A.AU_KM / A.C_KMS / 60).toFixed(1) + ' m' : ((p.id === 'earth' ? s.r : dE) * A.AU_KM / A.C_KMS / 3600).toFixed(2) + ' h'}</td></tr>`;
      }).join('');
      let sel = '';
      if (id !== 'sun') {
        const p = A.BY_ID[id], st = A.planetState(id, t), peri = A.nextApsis(id, t, 0), aph = A.nextApsis(id, t, 180), ps = A.planetSeason(id, t);
        sel = `<div class="card hl"><div class="row between"><div><b style="font-size:16px">${p.name}</b><div class="muted">${p.kind}</div></div><span class="pill day">${ps.season}</span></div>
          <dl class="kv" style="margin-top:8px">
          <dt>Distance from Sun</dt><dd>${st.r.toFixed(4)} AU</dd><dt></dt><dd>${fmtNum(st.r * A.AU_KM / 1e6, 1)} million km</dd>
          <dt>Orbital speed</dt><dd>${st.speed.toFixed(2)} km/s</dd>
          <dt>Heliocentric longitude</dt><dd>${st.helLon.toFixed(2)}°</dd>
          <dt>True anomaly</dt><dd>${st.nu.toFixed(1)}°</dd>
          <dt>Orbit progress since perihelion</dt><dd>${(st.M / 360 * 100).toFixed(1)}%</dd>
          <dt>Next perihelion</dt><dd>${fmtDate(peri)}</dd><dt></dt><dd class="countdown">${fmtCountdown(peri - t)}</dd>
          <dt>Next aphelion</dt><dd>${fmtDate(aph)}</dd><dt></dt><dd class="countdown">${fmtCountdown(aph - t)}</dd>
          <dt>Eccentricity · inclination</dt><dd>${st.e.toFixed(4)} · ${Math.abs(st.I).toFixed(2)}°</dd>
          <dt>Sunlight</dt><dd>${fmtNum(A.SOLAR_CONST / st.r / st.r)} W/m²</dd>
          </dl><div class="btns" style="margin-top:8px"><button class="btn" data-act="follow">🎯 Follow</button><button class="btn" data-act="toplanet">🪐 Open in Planets view</button></div></div>`;
      }
      return `<div class="card"><h3>🌍 Earth seen from the Sun</h3>
        <div class="big">${e.r.toFixed(5)}<small>AU</small></div>
        <dl class="kv" style="margin-top:6px">
          <dt>Heliocentric longitude</dt><dd>${e.helLon.toFixed(2)}°</dd>
          <dt>Sun's ecliptic longitude</dt><dd>${sunLon.toFixed(2)}°</dd>
          <dt>Sun appears in front of</dt><dd>${constellationAt(sunLon)}</dd>
          <dt>Orbital speed</dt><dd>${e.speed.toFixed(3)} km/s</dd>
          <dt>Distance travelled today</dt><dd>${fmtNum(e.speed * 86400)} km</dd>
          <dt>Year progress since perihelion</dt><dd>${(e.M / 360 * 100).toFixed(1)}%</dd>
        </dl></div>
        ${sel}
        <div class="card"><h3>All planets now</h3>
        <table class="ptable"><thead><tr><th>Planet</th><th>Sun (AU)</th><th>Earth (AU)</th><th>Light</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="muted" style="font-size:11px;margin:8px 0 0">Light = travel time of light from Earth (Earth row: from the Sun). Click a row to select.</p></div>`;
    }
  };

  // table styling injected once
  const st = document.createElement('style');
  st.textContent = `.ptable{width:100%;border-collapse:collapse;font-size:12.5px}.ptable th{text-align:right;color:var(--muted);font-weight:600;padding:4px 3px;font-size:11px}.ptable th:first-child,.ptable td:first-child{text-align:left}
  .ptable td{text-align:right;padding:5px 3px;border-top:1px solid var(--line);font-family:var(--mono);font-size:12px}.ptable td:first-child{font-family:var(--font);font-weight:600}
  .ptable td i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px}.ptable tr{cursor:pointer}.ptable tr:hover td,.ptable tr.on td{background:rgba(255,176,32,.08)}`;
  document.head.appendChild(st);

  window.Orrery = O;
})();
