/* Planet view: real-time illuminated globe + day/night map for every planet */
(function () {
  'use strict';
  const { $, S, A, bus, fitCanvas, fmtNum, fmtDate, fmtCountdown, fmtLatLon } = window.SS;
  const P = A.PLANETS;
  const TW = 512, TH = 256;

  /* ---------- procedural textures ---------- */
  function hash(x, y, z) { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
      l(l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v), w);
  }
  function fbm(x, y, z, oct = 5) { let s = 0, a = .5, f = 1; for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f, z * f); a *= .5; f *= 2.03; } return s; }
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;

  const TEX = {};
  function texture(id) {
    if (TEX[id]) return TEX[id];
    if (id === 'earth') return (TEX[id] = earthTexture());
    const data = new Uint8ClampedArray(TW * TH * 3);
    {
      for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
        const lat = 90 - (j + .5) / TH * 180, lon = (i + .5) / TW * 360 - 180;
        const cl = Math.cos(lat * A.D2R), x = cl * Math.cos(lon * A.D2R), y = cl * Math.sin(lon * A.D2R), z = Math.sin(lat * A.D2R);
        let col;
        switch (id) {
          case 'mercury': { const n = fbm(x * 6, y * 6, z * 6), c = fbm(x * 18 + 5, y * 18, z * 18, 3); col = mix([95, 90, 85], [185, 178, 168], clamp01(n * 1.1 + (c > .62 ? .25 : 0) - (c > .58 && c < .62 ? .2 : 0))); break; }
          case 'venus': { const n = fbm(x * 2 + fbm(x * 4, y * 4, z * 4) * 2, y * 2, z * 5, 5); col = mix([200, 160, 95], [250, 225, 170], clamp01(n * 1.3 - .1)); break; }
          case 'mars': {
            const n = fbm(x * 3.5, y * 3.5, z * 3.5, 6), dark = fbm(x * 1.7 + 9, y * 1.7, z * 1.7, 4);
            col = mix([190, 95, 50], [225, 140, 85], n); if (dark > .55) col = mix(col, [110, 60, 40], clamp01((dark - .55) * 4));
            if (lat > 78 || lat < -80) col = mix(col, [245, 240, 235], clamp01((Math.abs(lat) - 78) / 3));
            break;
          }
          case 'jupiter': {
            const w = fbm(x * 3, y * 3, z * 3, 4) * 6, b = Math.sin((lat + w) * A.D2R * 9) * .5 + .5;
            col = mix([170, 120, 80], [240, 225, 200], b); col = mix(col, [200, 160, 120], fbm(x * 8, y * 8, z * 20, 4) * .4);
            const dl = lat + 22, dlo = A.wrap180(lon - 60); const e = (dl * dl) / 25 + (dlo * dlo) / 160; if (e < 1) col = mix(col, [200, 95, 60], (1 - e) * .9);
            break;
          }
          case 'saturn': { const w = fbm(x * 3, y * 3, z * 3, 3) * 3, b = Math.sin((lat + w) * A.D2R * 11) * .5 + .5; col = mix([200, 170, 115], [240, 220, 170], b); if (lat > 74) col = mix(col, [120, 140, 140], .5); break; }
          case 'uranus': { const b = Math.sin(lat * A.D2R * 6) * .04; col = mix([150, 215, 220], [185, 235, 238], clamp01(.5 + b * 4 + (fbm(x * 4, y * 4, z * 4, 3) - .5) * .2)); break; }
          case 'neptune': {
            const w = fbm(x * 3, y * 3, z * 3, 4) * 4, b = Math.sin((lat + w) * A.D2R * 7) * .5 + .5; col = mix([45, 80, 200], [90, 130, 235], b);
            const dl = lat + 20, dlo = A.wrap180(lon - 10), e = dl * dl / 30 + dlo * dlo / 120; if (e < 1) col = mix(col, [20, 30, 100], (1 - e) * .8);
            break;
          }
          case 'pluto': {
            const n = fbm(x * 4, y * 4, z * 4, 5); col = mix([120, 90, 70], [215, 190, 160], n);
            const dl = lat - 20, dlo = A.wrap180(lon - 180), e = dl * dl / 500 + dlo * dlo / 700; if (e < 1) col = mix(col, [245, 235, 220], (1 - e) * .9);
            if (lat < -10 && Math.abs(A.wrap180(lon - 100)) < 60) col = mix(col, [60, 35, 30], .55);
            break;
          }
          default: col = [180, 180, 180];
        }
        const k = (j * TW + i) * 3; data[k] = col[0]; data[k + 1] = col[1]; data[k + 2] = col[2];
      }
    }
    return (TEX[id] = { w: TW, h: TH, data });
  }
  function earthTexture() {
    const w = 1536, h = 768, data = new Uint8ClampedArray(w * h * 3);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d');
    const pr = d3.geoEquirectangular().fitSize([w, h], { type: 'Sphere' }), path = d3.geoPath(pr, ctx);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#fff'; ctx.beginPath();
    path(topojson.feature(window.WORLD.land50, window.WORLD.land50.objects.land)); ctx.fill();
    const img = ctx.getImageData(0, 0, w, h).data;
    // noise fields at 1/3 resolution, bilinearly upsampled
    const nw = w / 3 + 2, nh = h / 3 + 2, N1 = new Float32Array(nw * nh), N2 = new Float32Array(nw * nh);
    for (let j = 0; j < nh; j++) for (let i = 0; i < nw; i++) {
      const lat = (90 - (j * 3) / h * 180) * A.D2R, lon = ((i * 3) / w * 360 - 180) * A.D2R, cl = Math.cos(lat);
      const x = cl * Math.cos(lon), y = cl * Math.sin(lon), z = Math.sin(lat);
      N1[j * nw + i] = fbm(x * 5 + 3, y * 5, z * 5, 5); N2[j * nw + i] = fbm(x * 3, y * 3 + 7, z * 7, 5);
    }
    const samp = (N, i, j) => { const fi = i / 3, fj = j / 3, i0 = fi | 0, j0 = fj | 0, a = fi - i0, b = fj - j0, k = j0 * nw + i0; return (N[k] * (1 - a) + N[k + 1] * a) * (1 - b) + (N[k + nw] * (1 - a) + N[k + nw + 1] * a) * b; };
    for (let j = 0; j < h; j++) {
      const lat = 90 - (j + .5) / h * 180, al = Math.abs(lat);
      const desert = Math.exp(-Math.pow((al - 24) / 9, 2)), boreal = clamp01((al - 50) / 12);
      for (let i = 0; i < w; i++) {
        const land = img[(j * w + i) * 4] / 255, n = samp(N1, i, j), cloud = clamp01((samp(N2, i, j) - .5) * 3.4) * .6;
        let col;
        if (land > .02) {
          let g = mix([46, 98, 44], [92, 120, 58], n);
          g = mix(g, [38, 70, 48], boreal * .8);
          g = mix(g, [205, 175, 120], clamp01(desert * 1.5 - .35 + (n - .5) * 1.4));
          if (al > 64) g = mix(g, [236, 240, 245], clamp01((al - 64) / 6));
          const ocean = mix([14, 46, 100], [24, 72, 140], n);
          col = mix(ocean, g, land);
        } else col = mix([12, 42, 96], [26, 76, 146], n * (1 - al / 140));
        if (al > 74) col = mix(col, [228, 236, 244], clamp01((al - 74) / 4));
        col = mix(col, [250, 252, 255], cloud);
        const k = (j * w + i) * 3; data[k] = col[0]; data[k + 1] = col[1]; data[k + 2] = col[2];
      }
    }
    return { w, h, data };
  }
  const ATMO = { venus: [255, 220, 150], earth: [110, 170, 255], mars: [255, 160, 110], jupiter: [255, 230, 190], saturn: [255, 235, 190], uranus: [170, 240, 245], neptune: [110, 150, 255] };

  /* ---------- view state ---------- */
  const V = { id: 'earth', yaw: 55, pitch: 18, lastT: 0, last: 0, hoverMap: null };

  function vrot(v, axis, ang) { // Rodrigues
    const c = Math.cos(ang), s = Math.sin(ang), k = axis, d = A.dot(k, v), x = A.cross(k, v);
    return [v[0] * c + x[0] * s + k[0] * d * (1 - c), v[1] * c + x[1] * s + k[1] * d * (1 - c), v[2] * c + x[2] * s + k[2] * d * (1 - c)];
  }

  function renderSphere(ps) {
    const cv = $('#sphereCanvas'), f = fitCanvas(cv, 1.5), ctx = cv.getContext('2d');
    const W = f.w, H = f.h, id = V.id, T = texture(id), tex = T.data, TW = T.w, TH = T.h, F = ps.frame, s = ps.sunEq, n = ps.orbitN;
    const ring = id === 'saturn';
    const R = Math.min(W, H) / 2 / (ring ? 2.45 : 1.18);
    // camera
    const sInPlane = A.unit(A.add(s, A.scale(n, -A.dot(s, n))));
    let c = vrot(sInPlane, n, V.yaw * A.D2R);
    const rightAx = A.unit(A.cross(n, c));
    c = A.unit(vrot(c, rightAx, -V.pitch * A.D2R));
    const U = A.unit(A.add(n, A.scale(c, -A.dot(n, c)))), Rt = A.cross(U, c);
    const sb = [A.dot(s, F.x), A.dot(s, F.y), A.dot(s, F.z)];
    // body-frame versions of camera basis
    const toB = v => [A.dot(v, F.x), A.dot(v, F.y), A.dot(v, F.z)];
    const RtB = toB(Rt), UB = toB(U), cB = toB(c);
    const img = ctx.createImageData(W, H), px = img.data, cx = W / 2, cy = H / 2;
    const atmo = ATMO[id];
    // background stars
    for (let k = 0; k < 220; k++) { const x = (hash(k, 1, 7) * W) | 0, y = (hash(k, 2, 7) * H) | 0, b = 80 + hash(k, 3, 7) * 175; const o = (y * W + x) * 4; px[o] = px[o + 1] = px[o + 2] = b; px[o + 3] = 255; }
    for (let j = 0; j < H; j++) {
      const v = (cy - j - .5) / R;
      for (let i = 0; i < W; i++) {
        const u = (i + .5 - cx) / R, rr = u * u + v * v, o = (j * W + i) * 4;
        let col = null, a = 255;
        let hitSphere = rr < 1, w = 0, tS = Infinity;
        if (hitSphere) { w = Math.sqrt(1 - rr); tS = 10 - w; }
        // ring intersection
        let ringCol = null, tR = Infinity;
        if (ring) {
          const Oz = u * RtB[2] + v * UB[2] + 10 * cB[2];
          if (Math.abs(cB[2]) > 1e-4) {
            const tt = Oz / cB[2], qx = u * RtB[0] + v * UB[0] + 10 * cB[0] - tt * cB[0], qy = u * RtB[1] + v * UB[1] + 10 * cB[1] - tt * cB[1];
            const rq = Math.hypot(qx, qy);
            if (rq > 1.24 && rq < 2.27) {
              let op = rq < 1.53 ? .18 : rq < 1.95 ? .92 : rq < 2.03 ? .08 : rq < 2.26 ? .7 : .2;
              op *= .75 + .25 * Math.sin(rq * 90);
              // planet shadow on ring
              const qs = qx * sb[0] + qy * sb[1];
              const perp2 = qx * qx + qy * qy - qs * qs;
              let lit = (qs < 0 && perp2 < 1) ? .12 : 1;
              lit *= .55 + .45 * Math.min(1, Math.abs(sb[2]) * 8);
              const b = (190 + 50 * Math.sin(rq * 31)) * lit;
              ringCol = [b, b * .9, b * .7, op]; tR = tt;
            }
          }
        }
        if (hitSphere) {
          const Px = u * RtB[0] + v * UB[0] + w * cB[0], Py = u * RtB[1] + v * UB[1] + w * cB[1], Pz = u * RtB[2] + v * UB[2] + w * cB[2];
          const lat = Math.asin(Pz), lon = Math.atan2(Py, Px);
          const ti = ((lon / (2 * Math.PI) + .5) * TW) | 0, tj = ((.5 - lat / Math.PI) * TH) | 0;
          const k = ((tj < 0 ? 0 : tj >= TH ? TH - 1 : tj) * TW + (ti >= TW ? TW - 1 : ti)) * 3;
          const L = Px * sb[0] + Py * sb[1] + Pz * sb[2];
          let lit = L > 0 ? Math.pow(L, .75) : 0;
          lit = lit * .96 + clamp01((L + .06) / .12) * .04;
          // ring shadow on planet
          if (ring && L > 0 && Math.abs(sb[2]) > 1e-3) { const kk = -Pz / sb[2]; if (kk > 0) { const rx = Px + kk * sb[0], ry = Py + kk * sb[1], rq = Math.hypot(rx, ry); if (rq > 1.24 && rq < 2.27 && !(rq > 1.95 && rq < 2.03)) lit *= rq > 1.53 ? .35 : .7; } }
          const limb = .55 + .45 * w;
          col = [tex[k] * lit * limb, tex[k + 1] * lit * limb, tex[k + 2] * lit * limb];
          if (atmo) { const rim = Math.pow(1 - w, 3) * clamp01(L + .25); col[0] += atmo[0] * rim * .9; col[1] += atmo[1] * rim * .9; col[2] += atmo[2] * rim * .9; }
        } else if (atmo && rr < 1.12) {
          // atmospheric halo, lit side only
          const r1 = Math.sqrt(rr), Px = u / r1, Py = v / r1;
          const dirB = [Px * RtB[0] + Py * UB[0], Px * RtB[1] + Py * UB[1], Px * RtB[2] + Py * UB[2]];
          const L = dirB[0] * sb[0] + dirB[1] * sb[1] + dirB[2] * sb[2];
          const k2 = Math.pow(1 - (r1 - 1) / .12, 2.2) * clamp01(L + .35) * .8;
          if (k2 > 0) { px[o] = Math.min(255, px[o] + atmo[0] * k2); px[o + 1] = Math.min(255, px[o + 1] + atmo[1] * k2); px[o + 2] = Math.min(255, px[o + 2] + atmo[2] * k2); px[o + 3] = 255; }
        }
        if (ringCol && tR < tS) { // ring in front
          const base = col || [px[o], px[o + 1], px[o + 2]];
          col = [base[0] * (1 - ringCol[3]) + ringCol[0] * ringCol[3], base[1] * (1 - ringCol[3]) + ringCol[1] * ringCol[3], base[2] * (1 - ringCol[3]) + ringCol[2] * ringCol[3]];
        }
        if (col) { px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = a; }
        else if (!px[o + 3]) { px[o + 3] = 255; px[o] = 3; px[o + 1] = 5; px[o + 2] = 12; }
      }
    }
    ctx.putImageData(img, 0, 0);
    if (id === 'earth') {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const ct of window.CITIES) {
        const la = ct[2] * A.D2R, lo = ct[3] * A.D2R, cl = Math.cos(la);
        const nB = [cl * Math.cos(lo), cl * Math.sin(lo), Math.sin(la)];
        const v = A.add(A.add(A.scale(F.x, nB[0]), A.scale(F.y, nB[1])), A.scale(F.z, nB[2]));
        const vis = A.dot(v, c), L = A.dot(v, s);
        if (vis < 0.08 || L > -0.02) continue;
        const x = cx + A.dot(v, Rt) * R, y = cy - A.dot(v, U) * R, k = clamp01(-L * 6) * vis, r = (1 + Math.sqrt(ct[4]) * .9) * f.dpr;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3); g.addColorStop(0, `rgba(255,215,140,${.9 * k})`); g.addColorStop(1, 'rgba(255,150,40,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 3, 0, 7); ctx.fill();
      }
      ctx.restore();
    }
    // overlay: sun direction arrow + north pole marker + labels
    const d = f.dpr / 1.0, proj = v => [cx + A.dot(v, Rt) * R, cy - A.dot(v, U) * R, A.dot(v, c)];
    const sp = [A.dot(s, Rt), A.dot(s, U)], sl = Math.hypot(...sp) || 1;
    const ax = cx + sp[0] / sl * (Math.min(W, H) / 2 - 26 * d), ay = cy - sp[1] / sl * (Math.min(W, H) / 2 - 26 * d);
    ctx.fillStyle = '#ffb020'; ctx.shadowColor = '#ffb020'; ctx.shadowBlur = 18; ctx.beginPath(); ctx.arc(ax, ay, 9 * d, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    ctx.font = `600 ${12 * d}px Inter, sans-serif`; ctx.fillStyle = '#ffd27a'; ctx.textAlign = ax > cx ? 'right' : 'left';
    ctx.fillText('☀ to Sun', ax + (ax > cx ? -14 : 14) * d, ay + 4 * d); ctx.textAlign = 'left';
    const np = proj(A.scale(F.z, 1.15)), np0 = proj(A.scale(F.z, 1));
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2 * d; ctx.beginPath(); ctx.moveTo(np0[0], np0[1]); ctx.lineTo(np[0], np[1]); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillText('N', np[0] + 5 * d, np[1]);
    const ssp = proj(A.scale(s, 1));
    if (ssp[2] > 0) { ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 1.5 * d; ctx.beginPath(); ctx.arc(ssp[0], ssp[1], 6 * d, 0, 7); ctx.stroke(); }
  }

  function renderMap(ps) {
    const cv = $('#pmapCanvas'), f = fitCanvas(cv, 1.5), ctx = cv.getContext('2d');
    const W0 = f.w, H0 = f.h;
    const w = Math.min(W0, H0 * 2), h = w / 2, ox = (W0 - w) / 2, oy = (H0 - h) / 2;
    V.mapBox = { ox: ox / f.dpr, oy: oy / f.dpr, w: w / f.dpr, h: h / f.dpr };
    const T = texture(V.id), tex = T.data, TW = T.w, TH = T.h, F = ps.frame, s = ps.sunEq, sb = [A.dot(s, F.x), A.dot(s, F.y), A.dot(s, F.z)];
    const iw = Math.round(w), ih = Math.round(h); if (iw < 2 || ih < 2) return;
    const img = ctx.createImageData(iw, ih), px = img.data;
    for (let j = 0; j < ih; j++) {
      const lat = (90 - (j + .5) / ih * 180) * A.D2R, cl = Math.cos(lat), sl = Math.sin(lat), tj = Math.min(TH - 1, ((j + .5) / ih * TH) | 0);
      for (let i = 0; i < iw; i++) {
        const lon = ((i + .5) / iw * 360 - 180) * A.D2R;
        const L = cl * Math.cos(lon) * sb[0] + cl * Math.sin(lon) * sb[1] + sl * sb[2];
        const alt = Math.asin(L) * A.R2D;
        const sh = alt > 0 ? 1 : alt > -6 ? .62 : alt > -12 ? .45 : alt > -18 ? .34 : .24;
        const k = (tj * TW + Math.min(TW - 1, ((i + .5) / iw * TW) | 0)) * 3, o = (j * iw + i) * 4;
        px[o] = tex[k] * sh; px[o + 1] = tex[k + 1] * sh; px[o + 2] = Math.min(255, tex[k + 2] * sh + (sh < 1 ? 18 : 0)); px[o + 3] = 255;
      }
    }
    ctx.clearRect(0, 0, W0, H0); ctx.putImageData(img, Math.round(ox), Math.round(oy));
    const d = f.dpr, X = lon => ox + (lon + 180) / 360 * w, Y = lat => oy + (90 - lat) / 180 * h;
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = d;
    for (let lo = -180; lo <= 180; lo += 30) { ctx.beginPath(); ctx.moveTo(X(lo), oy); ctx.lineTo(X(lo), oy + h); ctx.stroke(); }
    for (let la = -60; la <= 60; la += 30) { ctx.beginPath(); ctx.moveTo(ox, Y(la)); ctx.lineTo(ox + w, Y(la)); ctx.stroke(); }
    // terminator
    const sLat = ps.subLat * A.D2R, sLon = ps.subLon;
    ctx.strokeStyle = 'rgba(255,210,110,.85)'; ctx.setLineDash([5 * d, 4 * d]); ctx.lineWidth = 1.4 * d; ctx.beginPath();
    let prev = null;
    for (let lo = -180; lo <= 180; lo += 1) {
      let la;
      if (Math.abs(sLat) < 1e-4) { const dl = A.wrap180(lo - sLon); if (Math.abs(Math.abs(dl) - 90) > .6) { prev = null; continue; } la = null; }
      la = Math.atan(-Math.cos((lo - sLon) * A.D2R) / Math.tan(sLat === 0 ? 1e-6 : sLat)) * A.R2D;
      const p = [X(lo), Y(la)]; if (prev) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); prev = p;
    }
    ctx.stroke(); ctx.setLineDash([]);
    // tropics of this planet (|lat| = obliquity) & polar circles
    const ob = Math.min(ps.obliq, 180 - ps.obliq);
    if (ob > 1) {
      ctx.strokeStyle = 'rgba(126,240,208,.4)'; ctx.setLineDash([3 * d, 4 * d]);
      for (const la of [ob, -ob, 90 - ob, -(90 - ob)]) { ctx.beginPath(); ctx.moveTo(ox, Y(la)); ctx.lineTo(ox + w, Y(la)); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    // subsolar
    const x = X(sLon), y = Y(ps.subLat);
    const g = ctx.createRadialGradient(x, y, 0, x, y, 26 * d); g.addColorStop(0, 'rgba(255,230,150,.9)'); g.addColorStop(1, 'rgba(255,170,40,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 26 * d, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffc23a'; ctx.beginPath(); ctx.arc(x, y, 6 * d, 0, 7); ctx.fill();
    ctx.font = `${10 * d}px Inter, sans-serif`; ctx.fillStyle = 'rgba(200,210,240,.7)';
    for (const lo of [-120, -60, 0, 60, 120]) ctx.fillText(lo + '°', X(lo) + 3 * d, oy + h - 4 * d);
    for (const la of [60, 30, 0, -30, -60]) ctx.fillText(la + '°', ox + 3 * d, Y(la) - 3 * d);
    ctx.strokeStyle = 'rgba(140,170,255,.35)'; ctx.strokeRect(ox, oy, w, h);
    if (V.hoverMap) { ctx.strokeStyle = '#fff'; ctx.lineWidth = d; ctx.beginPath(); ctx.arc(X(V.hoverMap[1]), Y(V.hoverMap[0]), 5 * d, 0, 7); ctx.stroke(); }
  }

  function panelHTML(ps) {
    const p = A.BY_ID[V.id], st = ps.st, t = S.t;
    const e = A.planetPos('earth', t), dE = Math.hypot(st.x - e.x, st.y - e.y, st.z - e.z);
    const sunDiam = 2 * Math.atan(695700 / (st.r * A.AU_KM)) * A.R2D * 60; // arcmin
    const earthSun = 2 * Math.atan(695700 / (A.sun(t).R * A.AU_KM)) * A.R2D * 60;
    const peri = A.nextApsis(V.id, t, 0);
    const solarH = p.solarDay;
    const localYearSols = p.period * 24 / solarH;
    let hover = '';
    if (V.hoverMap) {
      const [la, lo] = V.hoverMap, F = ps.frame, s = ps.sunEq;
      const cl = Math.cos(la * A.D2R), nrm = A.add(A.add(A.scale(F.x, cl * Math.cos(lo * A.D2R)), A.scale(F.y, cl * Math.sin(lo * A.D2R))), A.scale(F.z, Math.sin(la * A.D2R)));
      const alt = Math.asin(A.dot(nrm, s)) * A.R2D;
      const hr = A.norm360(180 + (V.id === 'venus' || V.id === 'uranus' || V.id === 'pluto' ? -1 : 1) * (lo - ps.subLon)) / 15;
      hover = `<div class="card"><h3>📍 Under the cursor</h3><dl class="kv"><dt>Position</dt><dd>${Math.abs(la).toFixed(1)}°${la >= 0 ? 'N' : 'S'}, ${A.norm360(lo).toFixed(1)}°E</dd>
        <dt>Sun elevation</dt><dd>${alt.toFixed(1)}°</dd><dt>Local solar time</dt><dd>${String(Math.floor(hr)).padStart(2, '0')}:${String(Math.floor(hr % 1 * 60)).padStart(2, '0')}</dd></dl></div>`;
    }
    return `<div class="card hl">
      <div class="row between"><div><b style="font-size:17px">${p.name}</b><div class="muted">${p.kind} · radius ${fmtNum(p.r)} km</div></div><span class="pill day">${ps.season}</span></div>
      <div class="row" style="gap:16px;margin:10px 0">
        <div><div class="muted" style="font-size:11px">SUBSOLAR LATITUDE</div><div class="big">${ps.subLat.toFixed(2)}°</div></div>
        <div><div class="muted" style="font-size:11px">SOLAR LONGITUDE L<sub>s</sub></div><div class="big">${ps.Ls.toFixed(1)}°</div></div>
      </div>
      <dl class="kv">
        <dt>Subsolar point</dt><dd>${Math.abs(ps.subLat).toFixed(2)}°${ps.subLat >= 0 ? 'N' : 'S'}, ${A.norm360(ps.subLon).toFixed(2)}°E</dd>
        <dt>Axial tilt</dt><dd>${p.tilt.toFixed(2)}°</dd>
        <dt>Distance from Sun</dt><dd>${st.r.toFixed(4)} AU</dd>
        ${V.id !== 'earth' ? `<dt>Distance from Earth</dt><dd>${dE.toFixed(4)} AU</dd>` : ''}
        <dt>Sunlight travel time</dt><dd>${(st.r * A.AU_KM / A.C_KMS / 60).toFixed(1)} min</dd>
        <dt>Sunlight intensity</dt><dd>${fmtNum(A.SOLAR_CONST / st.r / st.r, 1)} W/m²</dd>
        <dt>… compared with Earth</dt><dd>${(100 / st.r / st.r).toFixed(1)}%</dd>
        <dt>Sun's apparent size</dt><dd>${sunDiam.toFixed(2)}′</dd>
        <dt>… compared with Earth</dt><dd>${(sunDiam / earthSun).toFixed(2)}×</dd>
        <dt>Orbital speed</dt><dd>${st.speed.toFixed(2)} km/s</dd>
        <dt>Year progress (from perihelion)</dt><dd>${(st.M / 360 * 100).toFixed(1)}%</dd>
        <dt>Next perihelion</dt><dd>${fmtDate(peri)}</dd><dt></dt><dd class="countdown">${fmtCountdown(peri - t)}</dd>
      </dl></div>
      ${hover}
      <div class="card"><h3>Facts</h3><dl class="kv">
        <dt>Solar day</dt><dd>${solarH >= 48 ? (solarH / 24).toFixed(2) + ' Earth days' : solarH.toFixed(2) + ' h'}</dd>
        <dt>Rotation (sidereal)</dt><dd>${Math.abs(p.rot) >= 48 ? (Math.abs(p.rot) / 24).toFixed(2) + ' d' : Math.abs(p.rot).toFixed(2) + ' h'}${p.rot < 0 ? ' (retrograde)' : ''}</dd>
        <dt>Year</dt><dd>${p.period < 1000 ? p.period.toFixed(2) + ' Earth days' : (p.period / 365.25).toFixed(2) + ' Earth years'}</dd>
        <dt>Local solar days per year</dt><dd>${fmtNum(localYearSols, localYearSols < 10 ? 2 : 0)}</dd>
        <dt>Known moons</dt><dd>${p.moons}</dd>
        <dt>Mean temperature</dt><dd>${p.temp} °C</dd>
      </dl></div>
      <div class="card"><h3>How to read this</h3><p class="muted" style="margin:0;font-size:12.5px;line-height:1.55">
      The globe is lit from the Sun's true direction at the selected time, using the IAU pole and rotation of ${p.name}. The subsolar latitude is where the Sun is overhead — it swings between ±${Math.min(p.tilt, 180 - p.tilt).toFixed(1)}° over one ${p.name} year, which drives the seasons. L<sub>s</sub> = 0° is the northern spring equinox, 90° northern summer solstice, 180° autumn equinox, 270° winter solstice. Surface colours are illustrative, not real imagery.</p></div>`;
  }

  const PV = {
    init() {
      $('#planetChips').innerHTML = P.map(p => `<button data-id="${p.id}" class="${p.id === V.id ? 'on' : ''}"><i style="background:${p.color}"></i>${p.name}</button>`).join('');
      $('#planetChips').onclick = e => { const b = e.target.closest('button'); if (!b) return; this.select(b.dataset.id); };
      const sc = $('#sphereCanvas'); let drag = null;
      sc.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, yaw: V.yaw, pitch: V.pitch }; sc.setPointerCapture(e.pointerId); });
      sc.addEventListener('pointermove', e => { if (!drag) return; V.yaw = drag.yaw - (e.clientX - drag.x) * .5; V.pitch = Math.max(-89, Math.min(89, drag.pitch + (e.clientY - drag.y) * .4)); S.dirty = true; });
      sc.addEventListener('pointerup', () => drag = null);
      const mc = $('#pmapCanvas');
      mc.addEventListener('pointermove', e => {
        const r = mc.getBoundingClientRect(), b = V.mapBox; if (!b) return; const x = e.clientX - r.left - b.ox, y = e.clientY - r.top - b.oy;
        if (x < 0 || y < 0 || x > b.w || y > b.h) { V.hoverMap = null; } else V.hoverMap = [90 - y / b.h * 180, x / b.w * 360 - 180];
        S.dirty = true; S.panelDirty = true;
      });
      mc.addEventListener('pointerleave', () => { V.hoverMap = null; S.dirty = true; S.panelDirty = true; });
      bus.on('select', id => { if (id && id !== 'sun') this.select(id, true); });
    },
    select(id, quiet) {
      V.id = id; S.selPlanet = id; $('#planetChips').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.id === id));
      $('#pmapTitle').textContent = `Day & night map of ${A.BY_ID[id].name}`;
      S.dirty = true; S.panelDirty = true; if (!quiet) bus.emit('select', id);
    },
    render(force) {
      const now = performance.now();
      const moving = Math.abs(S.t - V.lastT) > (S.rateIdx === 0 ? 30e3 : 1);
      if (!force && !S.dirty && !moving && now - V.last < 3000) return;
      if (now - V.last < 33 && !force) return; // cap ~30 fps (per-pixel rendering)
      V.lastT = S.t; V.last = now;
      const ps = A.planetSeason(V.id, S.t);
      this.ps = ps;
      renderSphere(ps); renderMap(ps);
    },
    panel() { return panelHTML(this.ps || A.planetSeason(V.id, S.t)); },
    V
  };
  window.PlanetView = PV;
})();
