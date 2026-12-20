/* SolarScope main: time engine, tabs, dock, panels, URL state, keyboard */
(function () {
  'use strict';
  const { $, $$, S, bus, SPEEDS, A, zoned, fmtDate, fmtClock, toast, pinBlock, sunBlock, wirePanel, renderPanel, drawPanelCharts, localTZ } = window.SS;
  const { map, globe } = window.EarthViews, orrery = window.Orrery, planets = window.PlanetView;
  const VIEWS = { map, globe, orrery, planets };
  const PANELS = { map: $('#mapPanel'), globe: $('#globePanel'), orrery: $('#orreryPanel'), planets: $('#planetPanel') };

  /* ---------- restore state ---------- */
  try { const p = JSON.parse(localStorage.getItem('ss-pin') || 'null'); if (p) S.pin = p; } catch (e) {}
  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get('tab') && VIEWS[h.get('tab')]) S.tab = h.get('tab');
    if (h.get('t')) { const t = Date.parse(h.get('t')); if (!isNaN(t)) { S.t = t; S.live = false; S.playing = false; } }
    if (h.get('lat') && h.get('lon')) S.pin = { lat: +h.get('lat'), lon: +h.get('lon'), name: h.get('name') || null };
    if (h.get('speed')) { S.rateIdx = Math.max(0, Math.min(SPEEDS.length - 1, +h.get('speed') | 0)); }
    if (h.get('planet') && A.BY_ID[h.get('planet')]) S.selPlanet = h.get('planet');
  }
  readHash();
  function shareURL() {
    const h = new URLSearchParams({ tab: S.tab, t: new Date(S.t).toISOString() });
    if (S.pin) { h.set('lat', S.pin.lat.toFixed(4)); h.set('lon', S.pin.lon.toFixed(4)); if (S.pin.name) h.set('name', S.pin.name); }
    if (S.tab === 'planets' || S.tab === 'orrery') h.set('planet', S.selPlanet);
    if (S.rateIdx) h.set('speed', S.rateIdx);
    return location.origin + location.pathname + '#' + h.toString();
  }

  /* ---------- init views ---------- */
  map.init(); globe.init(); orrery.init(); planets.init();
  Object.entries(PANELS).forEach(([k, p]) => wirePanel(p, k));
  planets.select(S.selPlanet, true); orrery.sel = S.selPlanet;
  if (S.pin && S.tab === 'globe') globe.rot = [-S.pin.lon, -S.pin.lat, 0];
  else { const s = A.sun(S.t); globe.rot = [-(s.subLon - 40), -Math.max(-35, Math.min(35, s.subLat + 15)), 0]; }

  PANELS.orrery.addEventListener('click', e => {
    const tr = e.target.closest('tr[data-pl]'); if (tr) { orrery.sel = tr.dataset.pl; S.selPlanet = tr.dataset.pl; bus.emit('select', tr.dataset.pl); S.dirty = true; S.panelDirty = true; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'follow') { orrery.focus = orrery.sel; orrery.pan = [0, 0]; orrery.animTo({ zoom: Math.max(orrery.zoom, 3) }); }
    if (b.dataset.act === 'toplanet') setTab('planets');
  });
  bus.on('select', () => { S.panelDirty = true; });
  bus.on('pin', () => { S.panelDirty = true; });

  /* ---------- tabs ---------- */
  function setTab(tab) {
    S.tab = tab;
    $$('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + tab));
    S.dirty = true; S.panelDirty = true;
    requestAnimationFrame(() => VIEWS[tab].render(true));
  }
  $$('.tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
  setTab(S.tab);

  /* ---------- time engine ---------- */
  const speed = $('#speed'), speedLbl = $('#speedLbl'), playBtn = $('#tPlay'), nowBtn = $('#tNow'), revBtn = $('#tRev');
  function syncDock() {
    speed.value = S.rateIdx;
    speedLbl.textContent = (S.dir < 0 ? '− ' : '') + SPEEDS[S.rateIdx][1];
    playBtn.textContent = S.playing ? '❚❚' : '▶';
    nowBtn.classList.toggle('live', S.live);
    revBtn.classList.toggle('on', S.dir < 0);
  }
  function goLive() { S.t = Date.now(); S.live = true; S.playing = true; S.rateIdx = 0; S.dir = 1; S.dirty = true; S.panelDirty = true; syncDock(); }
  function unlive() { S.live = false; }
  function step(ms) { unlive(); S.t += ms; S.dirty = true; S.panelDirty = true; syncDock(); }
  playBtn.onclick = () => { S.playing = !S.playing; if (!S.playing) unlive(); syncDock(); };
  nowBtn.onclick = goLive;
  revBtn.onclick = () => { S.dir *= -1; unlive(); S.playing = true; syncDock(); };
  $('#tBack').onclick = e => step(-(e.shiftKey ? 86400e3 : stepSize()));
  $('#tFwd').onclick = e => step(e.shiftKey ? 86400e3 : stepSize());
  function stepSize() { const r = SPEEDS[S.rateIdx][0]; return r <= 600 ? 3600e3 : r <= 6 * 3600 ? 6 * 3600e3 : r <= 86400 ? 86400e3 : r <= 30.44 * 86400 ? 7 * 86400e3 : 30.44 * 86400e3; }
  speed.oninput = () => { S.rateIdx = +speed.value; if (S.rateIdx > 0) unlive(); S.playing = true; syncDock(); };

  // scrub: cubic sweep of ±1 year
  const scrub = $('#scrub'); let scrubBase = null;
  scrub.addEventListener('pointerdown', () => { scrubBase = S.t; S.playing = false; unlive(); syncDock(); });
  scrub.addEventListener('input', () => { if (scrubBase == null) scrubBase = S.t; const v = +scrub.value; S.t = scrubBase + Math.sign(v) * Math.pow(Math.abs(v), 3) * 365.25 * 86400e3; S.dirty = true; S.panelDirty = true; });
  const endScrub = () => { scrubBase = null; scrub.value = 0; };
  scrub.addEventListener('pointerup', endScrub); scrub.addEventListener('change', endScrub);

  // datetime input + tz
  const dtIn = $('#dtInput'), tzSel = $('#tzSel');
  function toInputValue(ms) { const z = zoned(ms, S.tz === 'solar' && !S.pin ? 'local' : S.tz); if (z.Y < 1 || z.Y > 9999) return ''; return `${String(z.Y).padStart(4, '0')}-${String(z.M + 1).padStart(2, '0')}-${String(z.D).padStart(2, '0')}T${String(z.h).padStart(2, '0')}:${String(z.m).padStart(2, '0')}`; }
  dtIn.addEventListener('change', () => {
    const m = /(\d+)-(\d+)-(\d+)T(\d+):(\d+)/.exec(dtIn.value); if (!m) return;
    let t;
    if (S.tz === 'utc') t = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
    else if (S.tz === 'solar' && S.pin) { const u = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]); t = u - S.pin.lon / 15 * 3600e3 - A.sun(u).eot * 60e3; }
    else t = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime();
    S.t = t; unlive(); S.playing = false; S.dirty = true; S.panelDirty = true; syncDock();
  });
  dtIn.addEventListener('focus', () => dtIn._focus = true); dtIn.addEventListener('blur', () => dtIn._focus = false);
  tzSel.onchange = () => { S.tz = tzSel.value; if (S.tz === 'solar' && !S.pin) toast('Pin a location first — showing your time zone meanwhile'); try { localStorage.setItem('ss-tz', S.tz); } catch (e) {} S.panelDirty = true; S.dirty = true; };
  try { const tz = localStorage.getItem('ss-tz'); if (tz) { S.tz = tz; tzSel.value = tz; } } catch (e) {}

  /* ---------- clock ---------- */
  function updateClock() {
    const z = zoned(S.t);
    $('#clockMain').textContent = `${fmtDate(S.t)}  ${fmtClock(S.t, undefined, true)}`;
    const utc = new Date(S.t);
    const tzLbl = S.tz === 'local' ? localTZ : S.tz === 'utc' ? 'UTC' : (S.pin ? 'Solar time at pin' : localTZ);
    $('#clockSub').textContent = `${tzLbl}${S.tz !== 'utc' ? ' · UTC ' + String(utc.getUTCHours()).padStart(2, '0') + ':' + String(utc.getUTCMinutes()).padStart(2, '0') : ''} · ${S.live ? 'live' : S.playing ? 'simulating' : 'paused'}`;
    if (!dtIn._focus) { const v = toInputValue(S.t); if (dtIn.value !== v) dtIn.value = v; }
  }

  /* ---------- panels ---------- */
  let lastPanel = 0;
  function updatePanel(force) {
    const now = performance.now(), interval = S.playing && S.rateIdx > 4 ? 350 : 900;
    if (!force && !S.panelDirty && now - lastPanel < interval) return;
    lastPanel = now; S.panelDirty = false;
    const tab = S.tab, panel = PANELS[tab];
    let html;
    if (tab === 'map' || tab === 'globe') html = pinBlock(tab) + sunBlock(tab);
    else if (tab === 'orrery') html = orrery.panel();
    else html = planets.panel();
    renderPanel(panel, tab, html);
    drawPanelCharts(panel, tab);
  }

  /* ---------- main loop ---------- */
  let lastFrame = performance.now(), lastHash = 0;
  function frame(now) {
    const dt = Math.min(0.25, (now - lastFrame) / 1000); lastFrame = now;
    if (S.playing) {
      if (S.live && S.rateIdx === 0 && S.dir > 0) S.t = Date.now();
      else S.t += S.dir * SPEEDS[S.rateIdx][0] * dt * 1000;
    }
    // keep within the supported range of the JS Date object
    S.t = Math.max(-8.6e15, Math.min(8.6e15, S.t));
    VIEWS[S.tab].render(false);
    S.dirty = false;
    updateClock();
    updatePanel(false);
    if (now - lastHash > 1500 && !S.live) { lastHash = now; history.replaceState(null, '', '#' + shareURL().split('#')[1]); }
    requestAnimationFrame(frame);
  }
  syncDock(); updatePanel(true);
  requestAnimationFrame(frame);
  window.addEventListener('resize', () => { S.dirty = true; map.needsBase = true; });

  /* ---------- top actions ---------- */
  $('#btnShare').onclick = async () => {
    const url = shareURL();
    try { await navigator.clipboard.writeText(url); toast('Link copied — it opens this exact view and moment'); } catch (e) { prompt('Copy this link', url); }
  };
  $('#btnFull').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); };
  $('#btnHelp').onclick = () => $('#helpModal').hidden = false;
  $('#helpClose').onclick = () => $('#helpModal').hidden = true;
  $('#helpModal').onclick = e => { if (e.target.id === 'helpModal') $('#helpModal').hidden = true; };

  /* ---------- keyboard ---------- */
  document.addEventListener('keydown', e => {
    if (e.target.closest('input,select,textarea')) return;
    const k = e.key;
    if (k === ' ') { e.preventDefault(); playBtn.click(); }
    else if (k === 'ArrowRight' || k === 'ArrowLeft') { e.preventDefault(); const s = e.shiftKey ? 86400e3 : e.altKey ? 600e3 : 3600e3; step(k === 'ArrowRight' ? s : -s); }
    else if (k === 'ArrowUp') { e.preventDefault(); S.rateIdx = Math.min(SPEEDS.length - 1, S.rateIdx + 1); unlive(); S.playing = true; syncDock(); }
    else if (k === 'ArrowDown') { e.preventDefault(); S.rateIdx = Math.max(0, S.rateIdx - 1); syncDock(); }
    else if (k === 'n' || k === 'N') goLive();
    else if (k === 'r' || k === 'R') revBtn.click();
    else if (k === 'f' || k === 'F') $('#btnFull').click();
    else if (k === '?') $('#btnHelp').click();
    else if (k === 'Escape') $('#helpModal').hidden = true;
    else if ('1234'.includes(k)) setTab(['map', 'globe', 'orrery', 'planets'][+k - 1]);
  });

  window.addEventListener('hashchange', () => { readHash(); setTab(S.tab); syncDock(); });
  /* ---------- installable app (PWA) ---------- */
  const inst = $('#btnInstall');
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let deferred = null;
  if (!standalone && isIOS) inst.hidden = false;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; if (!standalone) inst.hidden = false; });
  window.addEventListener('appinstalled', () => { inst.hidden = true; toast('SolarScope installed — find it with your other apps'); });
  inst.onclick = async () => {
    if (deferred) { deferred.prompt(); await deferred.userChoice; deferred = null; inst.hidden = true; }
    else if (isIOS) $('#iosModal').hidden = false;
    else toast('Use your browser menu → “Install app” / “Add to Home screen”');
  };
  $('#iosClose').onclick = () => $('#iosModal').hidden = true;
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});

  window.__SS_READY = true;
})();
