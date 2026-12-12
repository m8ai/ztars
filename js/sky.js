/* ztars – Himmelsdarstellung (Canvas, stereografische Projektion) */
(function (Z) {
  'use strict';
  const A = Z.Astro, C = Z.Catalog;
  const RAD = A.RAD;

  const MWF = 6; // Milchstraße wird in 1/6 Auflösung gezeichnet und weich hochskaliert
  const S = {
    canvas: null, ctx: null, W: 0, H: 0, dpr: 1,
    // Blickrichtung (horizontal): Azimut ab Norden über Osten, Höhe, Bildwinkel
    view: { az: 180, alt: 35, fov: 90, roll: null, f: null, u: null },
    picks: [], lastState: null, cam: null
  };

  S.init = canvas => {
    S.canvas = canvas; S.ctx = canvas.getContext('2d');
    S.mwCanvas = document.createElement('canvas'); S.mwCtx = S.mwCanvas.getContext('2d');
    S.resize();
  };
  S.resize = () => {
    S.dpr = Math.min(window.devicePixelRatio || 1, 2);
    S.W = S.canvas.clientWidth; S.H = S.canvas.clientHeight;
    S.canvas.width = Math.round(S.W * S.dpr); S.canvas.height = Math.round(S.H * S.dpr);
    S.mwCanvas.width = Math.max(1, Math.round(S.W / MWF)); S.mwCanvas.height = Math.max(1, Math.round(S.H / MWF));
  };

  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  S.vec = { cross, nrm, dot };

  // Kamerabasis (rechts, oben, vorne) im ENU-System
  S.basis = () => {
    const v = S.view;
    let f, u;
    if (v.f && v.u) { f = nrm(v.f); u = v.u; }
    else {
      const a = v.alt * RAD, z = v.az * RAD;
      f = [Math.cos(a) * Math.sin(z), Math.cos(a) * Math.cos(z), Math.sin(a)];
      u = [-Math.sin(a) * Math.sin(z), -Math.sin(a) * Math.cos(z), Math.cos(a)];
    }
    const r = nrm(cross(f, u));
    u = cross(r, f);
    return { r, u, f };
  };
  S.scale = () => (Math.min(S.W, S.H) / 2) / (2 * Math.tan(S.view.fov * RAD / 4));

  // Projektion eines Kamera-Vektors (cx,cy,cz) -> Bildschirm
  const proj = (cx, cy, cz, out) => {
    if (cz < -0.95) return false;
    const k = 2 / (1 + cz);
    out[0] = S.W / 2 + cx * k * S.s; out[1] = S.H / 2 - cy * k * S.s; out[2] = cz;
    return true;
  };

  S.unproject = (sx, sy) => {
    const X = (sx - S.W / 2) / S.s, Y = -(sy - S.H / 2) / S.s, R2 = X * X + Y * Y;
    const c = [4 * X / (4 + R2), 4 * Y / (4 + R2), (4 - R2) / (4 + R2)];
    const b = S.cam;
    return [c[0] * b.r[0] + c[1] * b.u[0] + c[2] * b.f[0], c[0] * b.r[1] + c[1] * b.u[1] + c[2] * b.f[1], c[0] * b.r[2] + c[1] * b.u[2] + c[2] * b.f[2]];
  };
  S.horToScreen = h => {
    const b = S.cam, o = [0, 0, 0];
    const ok = proj(dot(h, b.r), dot(h, b.u), dot(h, b.f), o);
    return ok ? { x: o[0], y: o[1], z: o[2] } : null;
  };

  function bvColor(bv) {
    if (bv < -0.2) return [155, 180, 255];
    if (bv < 0.0) return [180, 200, 255];
    if (bv < 0.3) return [235, 240, 255];
    if (bv < 0.6) return [255, 248, 230];
    if (bv < 1.0) return [255, 225, 170];
    if (bv < 1.4) return [255, 195, 130];
    return [255, 165, 110];
  }
  const BODY_COLOR = { merkur: '#cfc2b0', venus: '#fff3d6', mars: '#ff9a6b', jupiter: '#f3dcb5', saturn: '#f1d68f', uranus: '#9fe3e6', neptun: '#7fa6ff' };

  function skyColor(sunAlt) {
    // Nacht -> Dämmerung -> Tag
    const t = Math.max(0, Math.min(1, (sunAlt + 18) / 24));
    const night = [5, 7, 13], twi = [18, 32, 62], day = [36, 82, 140];
    const mix = (a, b, x) => a.map((v, i) => Math.round(v + (b[i] - v) * x));
    return t < 0.5 ? mix(night, twi, t * 2) : mix(twi, day, (t - 0.5) * 2);
  }

  // ---------- Sternbild-Figuren (Illustrationen, per Ankersterne aufs Himmelsbild gelegt)
  S.figImgs = {};
  S.onImageLoad = null;
  S.loadFigures = (only) => {
    if (!Z.FIGURES) return;
    for (const fg of Z.FIGURES) {
      if (S.figImgs[fg.con] || (only && fg.con !== only)) continue;
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => { img.ready = true; if (S.onImageLoad) S.onImageLoad(); };
      img.src = 'assets/figures/' + fg.f;
      S.figImgs[fg.con] = img;
    }
  };
  function drawFigures(ctx, M, selCon, onlySel) {
    const p = [0, 0, 0], lim = Math.max(S.W, S.H) * 4;
    for (const fg of Z.FIGURES) {
      if (onlySel && fg.con !== selCon) continue;
      const img = S.figImgs[fg.con];
      if (!img || !img.ready) continue;
      const pts = [];
      let ok = true;
      for (const an of fg.a) {
        const v = A.vecFromRaDec(an[2], an[3]);
        const cx = M[0] * v[0] + M[1] * v[1] + M[2] * v[2], cy = M[3] * v[0] + M[4] * v[1] + M[5] * v[2], cz = M[6] * v[0] + M[7] * v[1] + M[8] * v[2];
        if (cz < 0.15 || !proj(cx, cy, cz, p)) { ok = false; break; }
        pts.push([an[0], an[1], p[0], p[1]]);
      }
      if (!ok) continue;
      // affine Abbildung Bild (u,v) -> Bildschirm (x,y) aus drei Ankerpunkten
      const [[u0, v0, x0, y0], [u1, v1, x1, y1], [u2, v2, x2, y2]] = pts;
      const det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
      if (Math.abs(det) < 1e-6) continue;
      const a = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / det;
      const c = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / det;
      const b = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / det;
      const d = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / det;
      const e = x0 - a * u0 - c * v0, f = y0 - b * u0 - d * v0;
      // grob prüfen, ob das Bild sichtbar ist und nicht riesig verzerrt
      const cs = [[0, 0], [fg.w, 0], [0, fg.h], [fg.w, fg.h]].map(([u, v]) => [a * u + c * v + e, b * u + d * v + f]);
      const xs = cs.map(q => q[0]), ys = cs.map(q => q[1]);
      if (Math.max(...xs) < 0 || Math.min(...xs) > S.W || Math.max(...ys) < 0 || Math.min(...ys) > S.H) continue;
      if (Math.max(...xs) - Math.min(...xs) > lim || Math.max(...ys) - Math.min(...ys) > lim) continue;
      ctx.globalAlpha = fg.con === selCon ? 0.85 : selCon ? 0.28 : 0.42;
      ctx.setTransform(S.dpr * a, S.dpr * b, S.dpr * c, S.dpr * d, S.dpr * e, S.dpr * f);
      ctx.drawImage(img, 0, 0, fg.w, fg.h);
    }
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    ctx.globalAlpha = 1;
  }

  /**
   * Zeichnet den Himmel.
   * st: Zustand aus Astro.state, o: Optionen, sel: ausgewähltes Objekt
   */
  S.render = (st, o, sel) => {
    const ctx = S.ctx, W = S.W, H = S.H;
    S.lastState = st;
    S.s = S.scale();
    const cam = S.basis(); S.cam = cam;
    // Gesamtmatrix J2000 -> Kamera
    const CM = [...cam.r, ...cam.u, ...cam.f];
    const M = A.mul(CM, st.M);
    const picks = []; S.picks = picks;
    const p = [0, 0, 0];
    const fov = S.view.fov;
    const zoomBoost = Math.max(1, Math.min(2.4, Math.pow(90 / fov, 0.35)));

    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    const sunAlt = A.altAzFromHor(st.sun.hor).alt;
    const bg = skyColor(sunAlt);
    ctx.fillStyle = `rgb(${bg[0]},${bg[1]},${bg[2]})`;
    ctx.fillRect(0, 0, W, H);
    const dayDim = Math.max(0.35, Math.min(1, 1 - (sunAlt + 6) / 20)); // Sterne bei Tag schwächer

    // ---------- Milchstraße (niedrig aufgelöst, weich skaliert)
    if (o.milky) {
      const mw = S.mwCtx, mW = S.mwCanvas.width, mH = S.mwCanvas.height;
      mw.setTransform(1, 0, 0, 1, 0, 0);
      mw.clearRect(0, 0, mW, mH);
      const d = Z.MILKYWAY, rr = Math.max(1.5, 1.6 * RAD * S.s / MWF * 1.9);
      const alphas = [0, 0.045, 0.055, 0.065, 0.075, 0.085];
      for (let lv = 1; lv <= 5; lv++) {
        mw.fillStyle = `rgba(190,205,255,${alphas[lv]})`;
        mw.beginPath();
        for (let i = 0; i < d.length; i += 3) {
          if (d[i + 2] < lv) continue;
          const v = A.vecFromRaDec(d[i], d[i + 1]);
          const cx = M[0] * v[0] + M[1] * v[1] + M[2] * v[2], cy = M[3] * v[0] + M[4] * v[1] + M[5] * v[2], cz = M[6] * v[0] + M[7] * v[1] + M[8] * v[2];
          if (!proj(cx, cy, cz, p)) continue;
          const x = p[0] / MWF, y = p[1] / MWF;
          if (x < -rr || y < -rr || x > mW + rr || y > mH + rr) continue;
          mw.moveTo(x + rr, y); mw.arc(x, y, rr, 0, Math.PI * 2);
        }
        mw.fill();
      }
      ctx.save(); ctx.globalAlpha = dayDim; ctx.imageSmoothingEnabled = true;
      ctx.drawImage(S.mwCanvas, 0, 0, W, H); ctx.restore();
    }

    const selCon = sel && sel.cat === 'con' ? sel.con.id : null;

    // ---------- Sternbild-Figuren
    // Figuren-Modus: alle Figuren; sonst nur die Figur des gewählten Sternbilds
    if (Z.FIGURES && (o.figures || selCon)) {
      S.loadFigures(o.figures ? null : selCon);
      drawFigures(ctx, M, selCon, !o.figures);
    }

    // ---------- Sternbildlinien
    const maxSeg = Math.max(W, H) * 0.9;
    if (o.lines || selCon) {
      ctx.lineCap = 'round';
      for (const c of Z.CONS) {
        const hi = c.id === selCon;
        if (!o.lines && !hi) continue;
        ctx.strokeStyle = hi ? 'rgba(255,212,121,0.9)' : o.figures ? 'rgba(200,220,255,0.5)' : 'rgba(122,167,255,0.38)';
        ctx.lineWidth = hi ? 2.2 : 1.1;
        ctx.beginPath();
        for (const l of c.l) {
          let px = 0, py = 0, has = false;
          for (let i = 0; i < l.length; i += 2) {
            const v = A.vecFromRaDec(l[i], l[i + 1]);
            const cx = M[0] * v[0] + M[1] * v[1] + M[2] * v[2], cy = M[3] * v[0] + M[4] * v[1] + M[5] * v[2], cz = M[6] * v[0] + M[7] * v[1] + M[8] * v[2];
            if (!proj(cx, cy, cz, p) || cz < -0.4) { has = false; continue; }
            if (has && Math.hypot(p[0] - px, p[1] - py) < maxSeg) { ctx.moveTo(px, py); ctx.lineTo(p[0], p[1]); }
            px = p[0]; py = p[1]; has = true;
          }
        }
        ctx.stroke();
      }
    }

    // ---------- Sterne
    const magLim = Math.min(o.magLimit, o.magLimit - 1.2 + 1.2 * Math.min(1, (120 - fov) / 60) + Math.max(0, (60 - fov) / 25));
    const nameLim = fov > 100 ? 1.0 : fov > 60 ? 1.6 : fov > 30 ? 2.6 : 3.6;
    const sv = C.starVec, N = C.starCount;
    const labels = [];
    for (let i = 0; i < N; i++) {
      const mag = Z.STARS[i * 4 + 2];
      if (mag > magLim) break; // nach Helligkeit sortiert
      const x0 = sv[i * 3], y0 = sv[i * 3 + 1], z0 = sv[i * 3 + 2];
      const cz = M[6] * x0 + M[7] * y0 + M[8] * z0;
      if (cz < 0.0 && fov < 150) { if (cz < -0.5) continue; }
      const cx = M[0] * x0 + M[1] * y0 + M[2] * z0, cy = M[3] * x0 + M[4] * y0 + M[5] * z0;
      if (!proj(cx, cy, cz, p)) continue;
      const x = p[0], y = p[1];
      if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
      const r = Math.max(0.55, (magLim + 1.2 - mag) * 0.42) * zoomBoost;
      const col = bvColor(Z.STARS[i * 4 + 3]);
      const a = Math.min(1, 0.35 + (magLim - mag) * 0.3) * dayDim;
      if (mag < 1.6) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
        g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${0.35 * a})`);
        g.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
        ctx.fillStyle = g; ctx.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
      }
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${a})`;
      if (r < 1.1) ctx.fillRect(x - r, y - r, r * 2, r * 2);
      else { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
      picks.push({ x, y, r, w: 6 - mag, kind: 'star', idx: i });
      if (o.starNames && mag < nameLim && Z.STARINFO[i * 3]) labels.push([Z.STARINFO[i * 3], x + r + 4, y + 4, null, false, mag]);
    }

    // ---------- Deep-Sky-Objekte
    if (o.dso) {
      const dsoLim = fov > 80 ? 5 : fov > 40 ? 7 : 10;
      ctx.lineWidth = 1.2;
      for (const m of Z.MESSIER) {
        const [id, ra, dec, mag, type, name, , , , t] = m;
        if (mag > dsoLim && !(name && fov < 70)) continue;
        const v = A.vecFromRaDec(ra, dec);
        const cx = M[0] * v[0] + M[1] * v[1] + M[2] * v[2], cy = M[3] * v[0] + M[4] * v[1] + M[5] * v[2], cz = M[6] * v[0] + M[7] * v[1] + M[8] * v[2];
        if (cz < -0.3 || !proj(cx, cy, cz, p)) continue;
        const x = p[0], y = p[1];
        if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
        const rr = 5 * Math.min(1.6, zoomBoost);
        ctx.strokeStyle = 'rgba(196,160,255,0.75)';
        ctx.beginPath();
        if ('s sfr i e'.split(' ').includes(t)) ctx.ellipse(x, y, rr * 1.4, rr * 0.7, -0.5, 0, Math.PI * 2);
        else if (t === 'oc' || t === 'gc' || t === 'pos') { ctx.setLineDash([2, 2.5]); ctx.arc(x, y, rr, 0, Math.PI * 2); }
        else { ctx.rect(x - rr, y - rr, rr * 2, rr * 2); }
        ctx.stroke(); ctx.setLineDash([]);
        picks.push({ x, y, r: rr, w: 4, kind: 'dso', id });
        if (fov < 60 || name) labels.push([name || id, x + rr + 4, y + 4, 'rgba(196,160,255,0.85)', false, 2.5 + mag / 4]);
      }
    }

    // ---------- Sternbildnamen
    if (o.conNames && (o.lines || selCon)) {
      ctx.font = `600 ${fov > 100 ? 10 : 11}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      for (const c of Z.CONS) {
        if (!o.lines && c.id !== selCon) continue;
        const v = A.vecFromRaDec(c.c[0], c.c[1]);
        const cx = M[0] * v[0] + M[1] * v[1] + M[2] * v[2], cy = M[3] * v[0] + M[4] * v[1] + M[5] * v[2], cz = M[6] * v[0] + M[7] * v[1] + M[8] * v[2];
        if (cz < 0 || !proj(cx, cy, cz, p)) continue;
        if (fov > 110 && c.rank > 2) continue;
        ctx.fillStyle = c.id === selCon ? 'rgba(255,212,121,0.95)' : 'rgba(150,185,255,0.6)';
        ctx.fillText(c.de.toUpperCase(), p[0], p[1]);
      }
      ctx.textAlign = 'left';
    }

    // ---------- Sonne, Mond, Planeten
    const bodyPos = {};
    for (const b of st.bodies) {
      const h = b.hor;
      const cx = dot(h, cam.r), cy = dot(h, cam.u), cz = dot(h, cam.f);
      if (!proj(cx, cy, cz, p) || cz < -0.5) continue;
      const x = p[0], y = p[1];
      if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue;
      const pxPerDeg = S.s * RAD * 2 / (1 + cz);
      bodyPos[b.key] = { x, y };
      if (b.kind === 'sun') {
        const r = Math.max(9, b.sizeDeg / 2 * pxPerDeg);
        const g = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 5);
        g.addColorStop(0, 'rgba(255,230,150,0.55)'); g.addColorStop(1, 'rgba(255,200,80,0)');
        ctx.fillStyle = g; ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
        ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        picks.push({ x, y, r, w: 20, kind: 'body', key: b.key });
      } else if (b.kind === 'moon') {
        const r = Math.max(10, b.sizeDeg / 2 * pxPerDeg);
        drawMoon(ctx, x, y, r, b, st, cam);
        picks.push({ x, y, r, w: 20, kind: 'body', key: b.key });
      } else {
        const r = Math.max(2.2, (2.2 - b.mag) * 1.1 + 2) * Math.min(1.6, zoomBoost);
        ctx.fillStyle = BODY_COLOR[b.key];
        ctx.beginPath(); ctx.arc(x, y, Math.min(r, 8), 0, Math.PI * 2); ctx.fill();
        if (b.key === 'saturn') { ctx.strokeStyle = BODY_COLOR.saturn; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(x, y, Math.min(r, 8) * 2, Math.min(r, 8) * 0.7, -0.35, 0, Math.PI * 2); ctx.stroke(); }
        picks.push({ x, y, r: Math.min(r, 8), w: 12, kind: 'body', key: b.key });
      }
      labels.push([b.name, x + 12, y - 8, b.kind === 'planet' ? '#ffd479' : '#ffe9c2', true, -10]);
    }

    // ---------- Beschriftungen
    // wichtigste zuerst; überlappende Beschriftungen weglassen
    labels.sort((a, b) => a[5] - b[5]);
    const boxes = [];
    for (const [t, x, y, col, bold] of labels) {
      ctx.font = bold ? '600 13px system-ui, sans-serif' : '12px system-ui, sans-serif';
      const w = ctx.measureText(t).width, bx = [x - 2, y - 13, x + w + 2, y + 4];
      if (boxes.some(b => bx[0] < b[2] && bx[2] > b[0] && bx[1] < b[3] && bx[3] > b[1])) continue;
      boxes.push(bx);
      ctx.fillStyle = col || 'rgba(220,228,245,0.75)';
      ctx.fillText(t, x, y);
    }

    // ---------- Boden & Horizont (verdeckt alles unter dem Horizont)
    drawGround(ctx, cam, o);

    // ---------- Himmelsrichtungen
    const dirs = [['N', 0], ['NO', 45], ['O', 90], ['SO', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]];
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [t, az] of dirs) {
      const h = A.horFromAltAz(0, az);
      const q = S.horToScreen(h);
      if (!q || q.z < 0) continue;
      ctx.font = t.length === 1 ? '700 18px system-ui, sans-serif' : '600 12px system-ui, sans-serif';
      ctx.fillStyle = t === 'N' ? '#ff8f7a' : 'rgba(230,236,250,0.85)';
      ctx.fillText(t, q.x, q.y + (t.length === 1 ? 16 : 14));
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';

    // ---------- Auswahl
    S.selScreen = null;
    if (sel) drawSelection(ctx, sel, st, M, cam);
  };

  function drawMoon(ctx, x, y, r, b, st, cam) {
    // Richtung zur Sonne auf dem Bildschirm (Lage der beleuchteten Seite)
    const m = b.hor, s = st.sun.hor;
    const t = nrm([s[0] - m[0] * dot(m, s), s[1] - m[1] * dot(m, s), s[2] - m[2] * dot(m, s)]);
    const step = [m[0] + t[0] * 0.02, m[1] + t[1] * 0.02, m[2] + t[2] * 0.02];
    const q = S.horToScreen(step);
    let ang = 0;
    if (q) ang = Math.atan2(q.y - y, q.x - x);
    const k = b.phase; // 0 = Neumond, 1 = Vollmond
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang);
    const g = ctx.createRadialGradient(0, 0, r, 0, 0, r * 3);
    g.addColorStop(0, `rgba(230,235,255,${0.25 * k})`); g.addColorStop(1, 'rgba(230,235,255,0)');
    ctx.fillStyle = g; ctx.fillRect(-r * 3, -r * 3, r * 6, r * 6);
    ctx.fillStyle = '#2a2f3d'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    // beleuchteter Teil: Halbkreis zur Sonne + Ellipse (Terminator)
    ctx.fillStyle = '#eef0f6';
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
    const e = r * (1 - 2 * k); // >0: Sichel, <0: Dreiviertel
    ctx.ellipse(0, 0, Math.abs(e), r, 0, Math.PI / 2, -Math.PI / 2, e > 0);
    ctx.fill();
    ctx.restore();
  }

  function drawGround(ctx, cam, o) {
    // Horizont als Großkreis -> in stereografischer Projektion ein Kreis
    const up = [0, 0, 1];
    const nx = dot(up, cam.r), ny = dot(up, cam.u), nz = dot(up, cam.f);
    ctx.save();
    ctx.fillStyle = o.ground ? 'rgba(10,22,16,0.5)' : 'rgba(9,18,14,0.94)';
    ctx.strokeStyle = 'rgba(120,200,150,0.55)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (Math.abs(nz) < 1e-3) {
      // Horizont ist eine Gerade durch die Bildmitte: nx*X + ny*Y = 0
      const dx = ny, dy = nx; // Richtung in Bildschirmkoordinaten (y nach unten)
      const L = Math.max(S.W, S.H) * 2, cx = S.W / 2, cy = S.H / 2;
      const gx = -nx, gy = ny; // Normale Richtung Boden (Bildschirm)
      ctx.moveTo(cx - dx * L, cy - dy * L); ctx.lineTo(cx + dx * L, cy + dy * L);
      ctx.lineTo(cx + dx * L + gx * L, cy + dy * L + gy * L); ctx.lineTo(cx - dx * L + gx * L, cy - dy * L + gy * L);
      ctx.closePath(); ctx.fill();
    } else {
      const ccx = S.W / 2 + (2 * nx / nz) * S.s, ccy = S.H / 2 - (2 * ny / nz) * S.s;
      const R = 2 / Math.abs(nz) * S.s;
      if (R > 1e6) { ctx.restore(); return; }
      if (nz > 0) { // Bildmitte ist Himmel -> Boden außerhalb des Kreises
        ctx.rect(-10, -10, S.W + 20, S.H + 20);
        ctx.moveTo(ccx + R, ccy); ctx.arc(ccx, ccy, R, 0, Math.PI * 2, true);
        ctx.fill('evenodd');
      } else {
        ctx.arc(ccx, ccy, R, 0, Math.PI * 2); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(ccx, ccy, R, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  S.selVec = (sel, st) => {
    if (sel.bodyKey) { const b = st.bodies.find(x => x.key === sel.bodyKey); return b.hor; }
    const v = C.vecOf(sel);
    return A.apply(st.M, v);
  };

  function drawSelection(ctx, sel, st, M, cam) {
    const h = S.selVec(sel, st);
    const q = S.horToScreen(h);
    const t = performance.now() / 1000;
    const onScreen = q && q.z > 0 && q.x > 0 && q.y > 0 && q.x < S.W && q.y < S.H;
    if (onScreen) {
      const r = sel.cat === 'con' ? 0 : 16 + Math.sin(t * 3) * 2;
      if (r && h[2] < 0) { // unter dem Horizont: trotzdem andeuten
        ctx.fillStyle = 'rgba(255,212,121,0.8)';
        ctx.beginPath(); ctx.arc(q.x, q.y, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('unter dem Horizont', q.x, q.y + r + 16); ctx.textAlign = 'left';
      }
      if (r) {
        ctx.strokeStyle = 'rgba(255,212,121,0.95)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.stroke();
      }
      S.selScreen = { x: q.x, y: q.y, on: true };
    } else {
      // Pfeil am Bildrand in Richtung des Objekts
      const cx = dot(h, cam.r), cy = dot(h, cam.u);
      const ang = Math.atan2(-cy, cx);
      // freier Bereich (ohne Kopfzeile, Werkzeugleiste und Info-Karte)
      const top = (S.safe && S.safe.top) || 70, bottom = (S.safe && S.safe.bottom) || S.H - 100;
      const mx = S.W / 2, my = (top + bottom) / 2;
      const rx = S.W / 2 - 46, ry = Math.max(30, (bottom - top) / 2 - 40);
      const k = Math.min(rx / Math.abs(Math.cos(ang) || 1e-6), ry / Math.abs(Math.sin(ang) || 1e-6));
      const x = mx + Math.cos(ang) * k, y = my + Math.sin(ang) * k;
      const pulse = 1 + Math.sin(t * 4) * 0.08;
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(14,19,32,0.75)'; ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,212,121,0.95)';
      ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-9, -13); ctx.lineTo(-3, 0); ctx.lineTo(-9, 13); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.font = '600 13px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,212,121,0.95)';
      ctx.textAlign = 'center';
      ctx.fillText(sel.name, x - Math.cos(ang) * 44, y - Math.sin(ang) * 44 + 4);
      ctx.textAlign = 'left';
      S.selScreen = { on: false };
    }
  }

  // Antippen -> nächstes Objekt
  S.pick = (x, y) => {
    let best = null, bestScore = 1e9;
    for (const p of S.picks) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d > Math.max(26, p.r + 12)) continue;
      const score = d - p.w * 2.5;
      if (score < bestScore) { bestScore = score; best = p; }
    }
    if (best) {
      if (best.kind === 'star') return C.byId('star:' + best.idx);
      if (best.kind === 'dso') return C.byId('dso:' + best.id);
      if (best.kind === 'body') return C.byId('body:' + best.key);
    }
    // sonst: Sternbild an dieser Stelle
    const h = S.unproject(x, y);
    const e = A.apply(A.tr(S.lastState.M), h);
    const rd = A.raDecFromVec(e);
    const con = C.conAt(rd.ra, rd.dec);
    return C.byId('con:' + con.id);
  };

  Z.Sky = S;
})(window.Z);
