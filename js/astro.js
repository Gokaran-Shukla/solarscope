/* SolarScope astronomy engine
 * Sun: NOAA / Meeus (Astronomical Algorithms ch. 25)  ~0.01 deg
 * Moon: Meeus ch. 47 (main periodic terms)             ~0.3 deg
 * Planets: JPL "Approximate Positions of the Planets" (Standish), Table 1, 1800-2050
 * Rotation / poles: IAU WGCCRE 2015 report (secular terms)
 */
(function (global) {
  'use strict';
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const AU_KM = 149597870.7, C_KMS = 299792.458, SOLAR_CONST = 1361; // W/m^2 at 1 AU
  const EPS0 = 23.4392911 * D2R; // J2000 obliquity

  const norm360 = x => ((x % 360) + 360) % 360;
  const wrap180 = x => { x = norm360(x); return x > 180 ? x - 360 : x; };
  const jd = ms => ms / 86400000 + 2440587.5;
  const msFromJd = j => (j - 2440587.5) * 86400000;
  const sind = x => Math.sin(x * D2R), cosd = x => Math.cos(x * D2R);

  /* ---------------- Sun ---------------- */
  function sun(ms) {
    const JD = jd(ms), T = (JD - 2451545) / 36525;
    const L0 = norm360(280.46646 + T * (36000.76983 + 0.0003032 * T));
    const M = norm360(357.52911 + T * (35999.05029 - 0.0001537 * T));
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const C = sind(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + sind(2 * M) * (0.019993 - 0.000101 * T) + sind(3 * M) * 0.000289;
    const trueLon = L0 + C, nu = M + C;
    const R = 1.000001018 * (1 - e * e) / (1 + e * cosd(nu));
    const omega = 125.04 - 1934.136 * T;
    const lambda = norm360(trueLon - 0.00569 - 0.00478 * sind(omega));
    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    const eps = eps0 + 0.00256 * cosd(omega);
    const dec = Math.asin(sind(eps) * sind(lambda)) * R2D;
    const ra = norm360(Math.atan2(cosd(eps) * sind(lambda), cosd(lambda)) * R2D);
    const gmst = norm360(280.46061837 + 360.98564736629 * (JD - 2451545) + T * T * (0.000387933 - T / 38710000));
    const y = Math.pow(Math.tan(eps * D2R / 2), 2);
    const L0r = L0 * D2R, Mr = M * D2R;
    const eot = 4 * R2D * (y * Math.sin(2 * L0r) - 2 * e * Math.sin(Mr) + 4 * e * y * Math.sin(Mr) * Math.cos(2 * L0r)
      - 0.5 * y * y * Math.sin(4 * L0r) - 1.25 * e * e * Math.sin(2 * Mr)); // minutes
    const subLon = wrap180(ra - gmst);
    // apparent angular diameter (deg)
    const diam = 2 * Math.atan(695700 / (R * AU_KM)) * R2D;
    return { JD, T, lambda, dec, ra, gmst, eps, R, eot, subLat: dec, subLon, diam };
  }

  /* horizontal coords of a body with RA/Dec at (lat, lon) given GMST */
  function horizontal(ra, dec, gmst, lat, lon) {
    const H = (gmst + lon - ra) * D2R, d = dec * D2R, p = lat * D2R;
    const sinAlt = Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H);
    const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * R2D;
    const az = norm360(Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(p) - Math.tan(d) * Math.cos(p)) * R2D + 180);
    return { alt, az };
  }
  function sunAltAz(ms, lat, lon) { const s = sun(ms); return horizontal(s.ra, s.dec, s.gmst, lat, lon); }

  /* fast altitude from subsolar point (deg) */
  function altFromSub(subLat, subLon, lat, lon) {
    const v = sind(lat) * sind(subLat) + cosd(lat) * cosd(subLat) * cosd(lon - subLon);
    return Math.asin(Math.max(-1, Math.min(1, v))) * R2D;
  }

  /* ---------------- Moon ---------------- */
  function moon(ms) {
    const JD = jd(ms), T = (JD - 2451545) / 36525;
    const Lp = norm360(218.3164477 + 481267.88123421 * T);
    const D = norm360(297.8501921 + 445267.1114034 * T);
    const M = norm360(357.5291092 + 35999.0502909 * T);
    const Mp = norm360(134.9633964 + 477198.8675055 * T);
    const F = norm360(93.2720950 + 483202.0175233 * T);
    const lon = norm360(Lp + 6.288774 * sind(Mp) + 1.274027 * sind(2 * D - Mp) + 0.658314 * sind(2 * D)
      + 0.213618 * sind(2 * Mp) - 0.185116 * sind(M) - 0.114332 * sind(2 * F)
      + 0.058793 * sind(2 * D - 2 * Mp) + 0.057066 * sind(2 * D - M - Mp) + 0.053322 * sind(2 * D + Mp)
      + 0.045758 * sind(2 * D - M) - 0.040923 * sind(M - Mp) - 0.034720 * sind(D) - 0.030383 * sind(M + Mp));
    const lat = 5.128122 * sind(F) + 0.280602 * sind(Mp + F) + 0.277693 * sind(Mp - F) + 0.173237 * sind(2 * D - F)
      + 0.055413 * sind(2 * D - Mp + F) + 0.046271 * sind(2 * D - Mp - F) + 0.032573 * sind(2 * D + F);
    const dist = 385000.56 - 20905.355 * cosd(Mp) - 3699.111 * cosd(2 * D - Mp) - 2955.968 * cosd(2 * D) - 569.925 * cosd(2 * Mp);
    const s = sun(ms);
    const eps = s.eps;
    const dec = Math.asin(sind(lat) * cosd(eps) + cosd(lat) * sind(eps) * sind(lon)) * R2D;
    const ra = norm360(Math.atan2(sind(lon) * cosd(eps) - Math.tan(lat * D2R) * sind(eps), cosd(lon)) * R2D);
    const elong = Math.acos(cosd(lat) * cosd(lon - s.lambda)) * R2D; // 0..180
    const phaseAngle = 180 - elong; // approx
    const illum = (1 + cosd(phaseAngle)) / 2;
    const age = norm360(lon - s.lambda); // 0 new, 180 full
    const waxing = age < 180;
    const names = ['New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous', 'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent'];
    const phaseName = names[Math.round(age / 45) % 8];
    return { lon, lat, dist, ra, dec, subLat: dec, subLon: wrap180(ra - s.gmst), illum, age, waxing, phaseName, gmst: s.gmst };
  }

  /* ---------------- Planets (JPL Table 1) ---------------- */
  // a, e, I, L, varpi, Omega ; rates per Julian century
  const EL = {
    mercury: [[0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593], [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
    venus: [[0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255], [0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418]],
    earth: [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0], [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0]],
    mars: [[1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
    jupiter: [[5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
    saturn: [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
    uranus: [[19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503], [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589]],
    neptune: [[30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574], [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.01262724]],
    pluto: [[39.48211675, 0.24882730, 17.14001206, 238.92903833, 224.06891629, 110.30393684], [-0.00031596, 0.00005170, 0.00004818, 145.20780515, -0.04062942, -0.01183482]]
  };

  /* physical data: radius km, obliquity deg, sidereal rotation h (neg = retrograde), solar day h, sidereal period d,
     moons, mean surface/1-bar temp C, colour, kind, IAU rotation model */
  const PLANETS = [
    { id: 'mercury', name: 'Mercury', r: 2439.7, tilt: 0.034, rot: 1407.6, solarDay: 4222.6, period: 87.969, moons: 0, temp: 167, color: '#b7b1a8', kind: 'Terrestrial',
      pole: T => [281.0103 - 0.0328 * T, 61.4155 - 0.0049 * T], W: d => 329.5988 + 6.1385108 * d },
    { id: 'venus', name: 'Venus', r: 6051.8, tilt: 177.36, rot: -5832.5, solarDay: 2802.0, period: 224.701, moons: 0, temp: 464, color: '#e8c58a', kind: 'Terrestrial',
      pole: T => [272.76, 67.16], W: d => 160.20 - 1.4813688 * d },
    { id: 'earth', name: 'Earth', r: 6371.0, tilt: 23.44, rot: 23.9345, solarDay: 24.0, period: 365.256, moons: 1, temp: 15, color: '#4f8fe8', kind: 'Terrestrial',
      pole: T => [0.00 - 0.641 * T, 90.00 - 0.557 * T], W: d => 190.147 + 360.9856235 * d },
    { id: 'mars', name: 'Mars', r: 3389.5, tilt: 25.19, rot: 24.6229, solarDay: 24.6597, period: 686.980, moons: 2, temp: -65, color: '#d4613e', kind: 'Terrestrial',
      pole: T => [317.269202 - 0.10927547 * T, 54.432516 - 0.05827105 * T], W: d => 176.049863 + 350.891982443297 * d },
    { id: 'jupiter', name: 'Jupiter', r: 69911, tilt: 3.13, rot: 9.925, solarDay: 9.9259, period: 4332.59, moons: 95, temp: -110, color: '#d9b48c', kind: 'Gas giant',
      pole: T => [268.056595 - 0.006499 * T, 64.495303 + 0.002413 * T], W: d => 284.95 + 870.5360000 * d },
    { id: 'saturn', name: 'Saturn', r: 58232, tilt: 26.73, rot: 10.656, solarDay: 10.656, period: 10759.22, moons: 146, temp: -140, color: '#e6d29a', kind: 'Gas giant',
      pole: T => [40.589 - 0.036 * T, 83.537 - 0.004 * T], W: d => 38.90 + 810.7939024 * d },
    { id: 'uranus', name: 'Uranus', r: 25362, tilt: 97.77, rot: -17.24, solarDay: 17.24, period: 30688.5, moons: 28, temp: -195, color: '#9fdbe0', kind: 'Ice giant',
      pole: T => [257.311, -15.175], W: d => 203.81 - 501.1600928 * d },
    { id: 'neptune', name: 'Neptune', r: 24622, tilt: 28.32, rot: 16.11, solarDay: 16.11, period: 60182, moons: 16, temp: -200, color: '#4b70dd', kind: 'Ice giant',
      pole: T => { const N = 357.85 + 52.316 * T; return [299.36 + 0.70 * sind(N), 43.46 - 0.51 * cosd(N)]; },
      W: (d, T) => 249.978 + 541.1397757 * d - 0.48 * sind(357.85 + 52.316 * T) },
    { id: 'pluto', name: 'Pluto', r: 1188.3, tilt: 122.53, rot: -153.29, solarDay: 153.28, period: 90560, moons: 5, temp: -225, color: '#cdb59a', kind: 'Dwarf planet',
      pole: T => [132.993, -6.163], W: d => 302.695 + 56.3625225 * d }
  ];
  const BY_ID = Object.fromEntries(PLANETS.map(p => [p.id, p]));

  function elements(id, T) {
    const [b, r] = EL[id];
    return b.map((v, i) => v + r[i] * T);
  }
  function solveKepler(Mdeg, e) {
    let M = wrap180(Mdeg) * D2R, E = M + e * Math.sin(M);
    for (let i = 0; i < 12; i++) { const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= dE; if (Math.abs(dE) < 1e-12) break; }
    return E;
  }
  function orbitalToEcliptic(xp, yp, w, O, I) {
    const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), cI = Math.cos(I), sI = Math.sin(I);
    return [
      (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
      (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
      (sw * sI) * xp + (cw * sI) * yp
    ];
  }
  /* heliocentric ecliptic J2000 position (AU) */
  function planetPos(id, ms) {
    const T = (jd(ms) - 2451545) / 36525;
    const [a, e, I, L, wbar, O] = elements(id, T);
    const w = (wbar - O) * D2R, M = L - wbar;
    const E = solveKepler(M, e);
    const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const p = orbitalToEcliptic(xp, yp, w, O * D2R, I * D2R);
    const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)) * R2D;
    return { x: p[0], y: p[1], z: p[2], r: Math.hypot(p[0], p[1], p[2]), a, e, I, M: norm360(M), nu: norm360(nu), wbar, O };
  }
  function planetState(id, ms) {
    const p = planetPos(id, ms), dt = 3600e3;
    const p1 = planetPos(id, ms - dt), p2 = planetPos(id, ms + dt);
    const v = [(p2.x - p1.x) / 7200 * AU_KM, (p2.y - p1.y) / 7200 * AU_KM, (p2.z - p1.z) / 7200 * AU_KM]; // km/s
    p.v = v; p.speed = Math.hypot(...v);
    p.helLon = norm360(Math.atan2(p.y, p.x) * R2D);
    p.helLat = Math.asin(p.z / p.r) * R2D;
    return p;
  }
  function orbitPath(id, ms, n = 256) {
    const T = (jd(ms) - 2451545) / 36525;
    const [a, e, I, , wbar, O] = elements(id, T);
    const w = (wbar - O) * D2R, pts = [];
    for (let i = 0; i <= n; i++) {
      const E = (i / n) * 2 * Math.PI;
      pts.push(orbitalToEcliptic(a * (Math.cos(E) - e), a * Math.sqrt(1 - e * e) * Math.sin(E), w, O * D2R, I * D2R));
    }
    const peri = orbitalToEcliptic(a * (1 - e), 0, w, O * D2R, I * D2R);
    const aph = orbitalToEcliptic(-a * (1 + e), 0, w, O * D2R, I * D2R);
    return { pts, peri, aph };
  }
  /* time (ms) of next perihelion / aphelion */
  function nextApsis(id, ms, which /* 0 peri, 180 aph */) {
    const T = (jd(ms) - 2451545) / 36525;
    const [, , , L, wbar] = elements(id, T);
    const rate = EL[id][1][3] - EL[id][1][4]; // deg/century of mean anomaly
    const M = norm360(L - wbar);
    let dM = norm360(which - M); if (dM < 1e-6) dM += 360;
    return ms + dM / rate * 36525 * 86400000;
  }

  /* ---------------- rotation / body frames ---------------- */
  const eclToEq = ([x, y, z]) => [x, y * Math.cos(EPS0) - z * Math.sin(EPS0), y * Math.sin(EPS0) + z * Math.cos(EPS0)];
  const eqToEcl = ([x, y, z]) => [x, y * Math.cos(EPS0) + z * Math.sin(EPS0), -y * Math.sin(EPS0) + z * Math.cos(EPS0)];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

  /* body-fixed frame (in equatorial J2000): z = north pole, x = prime meridian */
  function bodyFrame(id, ms) {
    const P = BY_ID[id], d = jd(ms) - 2451545, T = d / 36525;
    const [a0, d0] = P.pole(T);
    const z = [cosd(d0) * cosd(a0), cosd(d0) * sind(a0), sind(d0)];
    const x0 = [-sind(a0), cosd(a0), 0];
    const y0 = cross(z, x0);
    const W = norm360(P.W(d, T)) * D2R;
    const x = add(scale(x0, Math.cos(W)), scale(y0, Math.sin(W)));
    const y = add(scale(x0, -Math.sin(W)), scale(y0, Math.cos(W)));
    return { x, y, z };
  }

  /* everything about a planet's illumination & seasons */
  function planetSeason(id, ms) {
    const st = planetState(id, ms);
    const sunDirEcl = unit([-st.x, -st.y, -st.z]);
    const s = eclToEq(sunDirEcl);
    const F = bodyFrame(id, ms);
    const subLat = Math.asin(dot(s, F.z)) * R2D;
    const subLon = wrap180(Math.atan2(dot(s, F.y), dot(s, F.x)) * R2D); // planetocentric east longitude
    // solar longitude Ls measured from the planet's northern vernal equinox
    const n = eclToEq(unit(cross([st.x, st.y, st.z], st.v)));
    const eDir = unit(cross(F.z, n));
    const Ls = norm360(Math.atan2(dot(cross(n, eDir), s), dot(eDir, s)) * R2D);
    const obliq = Math.acos(Math.max(-1, Math.min(1, dot(n, F.z)))) * R2D;
    let season;
    const effTilt = Math.min(obliq, 180 - obliq);
    if (effTilt < 3.5) season = 'Practically no seasons';
    else season = ['Northern spring', 'Northern summer', 'Northern autumn', 'Northern winter'][Math.floor(Ls / 90) % 4];
    return { st, sunEq: s, frame: F, subLat, subLon, Ls, obliq, season, orbitN: n };
  }

  /* ---------------- Earth events ---------------- */
  function nextSolarLongitude(ms, target) {
    let t = ms + norm360(target - sun(ms).lambda) * 365.2422 / 360 * 86400000;
    for (let i = 0; i < 6; i++) t += wrap180(target - sun(t).lambda) * 365.2422 / 360 * 86400000;
    if (t < ms - 60000) t = nextSolarLongitude(ms + 2 * 86400000, target);
    return t;
  }
  function nextSeasons(ms) {
    const names = { 0: 'March equinox', 90: 'June solstice', 180: 'September equinox', 270: 'December solstice' };
    return [0, 90, 180, 270].map(L => ({ L, name: names[L], t: nextSolarLongitude(ms, L) })).sort((a, b) => a.t - b.t);
  }

  /* sun events in [t0, t0+24h] for a location; returns crossings of standard altitudes */
  function sunDay(t0, lat, lon) {
    const step = 5 * 60000, N = 24 * 12;
    const alts = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) alts[i] = sunAltAz(t0 + i * step, lat, lon).alt;
    const levels = { rise: -0.833, civil: -6, nautical: -12, astro: -18, golden: 6 };
    const ev = {};
    for (const [k, h] of Object.entries(levels)) {
      ev[k] = { up: null, down: null };
      for (let i = 0; i < N; i++) {
        const a = alts[i] - h, b = alts[i + 1] - h;
        if (a === 0 || a * b < 0) {
          let lo = t0 + i * step, hi = lo + step, fa = a;
          for (let j = 0; j < 30; j++) { const mid = (lo + hi) / 2, fm = sunAltAz(mid, lat, lon).alt - h; if (fa * fm <= 0) hi = mid; else { lo = mid; fa = fm; } }
          const t = (lo + hi) / 2;
          if (b > a) { if (ev[k].up === null) ev[k].up = t; } else { if (ev[k].down === null) ev[k].down = t; }
        }
      }
    }
    let imax = 0, imin = 0;
    for (let i = 0; i <= N; i++) { if (alts[i] > alts[imax]) imax = i; if (alts[i] < alts[imin]) imin = i; }
    // refine solar noon via golden section
    let lo = t0 + Math.max(0, imax - 1) * step, hi = t0 + Math.min(N, imax + 1) * step;
    for (let j = 0; j < 40; j++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (sunAltAz(m1, lat, lon).alt < sunAltAz(m2, lat, lon).alt) lo = m1; else hi = m2; }
    const noon = (lo + hi) / 2;
    // daylight duration by integrating samples (works at poles)
    let up = 0; for (let i = 0; i < N; i++) if ((alts[i] + alts[i + 1]) / 2 > -0.833) up += step;
    return { alts, step, t0, ev, noon, noonAlt: sunAltAz(noon, lat, lon).alt, minAlt: alts[imin], dayLength: up };
  }

  /* quick daylength (h) from declination (for charts) */
  function dayLengthFromDec(lat, dec) {
    const c = (sind(-0.833) - sind(lat) * sind(dec)) / (cosd(lat) * cosd(dec));
    if (c <= -1) return 24; if (c >= 1) return 0;
    return 2 * Math.acos(c) * R2D / 15;
  }

  global.Astro = {
    D2R, R2D, AU_KM, C_KMS, SOLAR_CONST, EPS0, norm360, wrap180, jd, msFromJd,
    sun, moon, horizontal, sunAltAz, altFromSub,
    PLANETS, BY_ID, planetPos, planetState, orbitPath, nextApsis, bodyFrame, planetSeason,
    eclToEq, eqToEcl, dot, cross, unit, scale, add,
    nextSeasons, nextSolarLongitude, sunDay, dayLengthFromDec
  };
})(typeof window !== 'undefined' ? window : globalThis);
