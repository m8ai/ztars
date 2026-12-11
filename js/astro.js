/* ztars – Astronomie-Berechnungen
 * Koordinatensysteme:
 *  - "eq"  : äquatoriale Einheitsvektoren (x zum Frühlingspunkt, z zum Himmelsnordpol)
 *  - "hor" : horizontales ENU-System (x = Osten, y = Norden, z = Zenit)
 * Genauigkeit reicht für eine Himmelskarte (Bruchteile eines Grades).
 */
(function (Z) {
  'use strict';
  const RAD = Math.PI / 180, DEG = 180 / Math.PI;

  const A = {};
  A.RAD = RAD; A.DEG = DEG;

  A.jd = date => date.getTime() / 86400000 + 2440587.5;
  A.T = jd => (jd - 2451545.0) / 36525;
  const norm360 = x => ((x % 360) + 360) % 360;
  A.norm360 = norm360;

  // ---------- kleine Vektor-/Matrixhelfer (3x3 als flaches Array, zeilenweise)
  const mul = (a, b) => {
    const r = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
      r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    return r;
  };
  const tr = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  const apply = (m, v) => [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  // Koordinatensystem-Drehungen (wie in der Astronomie-Literatur)
  const R1 = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, s, 0, -s, c]; };
  const R2 = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 1, 0, s, 0, c]; };
  const R3 = a => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, -s, c, 0, 0, 0, 1]; };
  A.mul = mul; A.tr = tr; A.apply = apply;

  A.vecFromRaDec = (raDeg, decDeg) => {
    const a = raDeg * RAD, d = decDeg * RAD, cd = Math.cos(d);
    return [cd * Math.cos(a), cd * Math.sin(a), Math.sin(d)];
  };
  A.raDecFromVec = v => {
    const r = Math.hypot(v[0], v[1], v[2]);
    return { ra: norm360(Math.atan2(v[1], v[0]) * DEG), dec: Math.asin(v[2] / r) * DEG };
  };
  A.altAzFromHor = h => {
    const r = Math.hypot(h[0], h[1], h[2]);
    return { alt: Math.asin(h[2] / r) * DEG, az: norm360(Math.atan2(h[0], h[1]) * DEG) };
  };
  A.horFromAltAz = (alt, az) => {
    const a = alt * RAD, z = az * RAD, c = Math.cos(a);
    return [c * Math.sin(z), c * Math.cos(z), Math.sin(a)];
  };

  // ---------- Zeit & Erdrotation
  A.gmst = jd => {
    const T = A.T(jd);
    return norm360(280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T);
  };
  A.obliquity = T => (23.439291 - 0.0130042 * T) * RAD;

  // Präzession J2000 -> Datum (IAU 1976)
  A.precession = T => {
    const as = RAD / 3600;
    const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T * T * T) * as;
    const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T * T * T) * as;
    const th = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T * T * T) * as;
    return mul(R3(-z), mul(R2(th), R3(-zeta)));
  };

  // Matrix: äquatorial (Datum) -> horizontal ENU
  A.eqDateToHor = (lstDeg, latDeg) => {
    const p = latDeg * RAD, sp = Math.sin(p), cp = Math.cos(p);
    const H = [0, 1, 0, -sp, 0, cp, cp, 0, sp];
    return mul(H, R3(lstDeg * RAD));
  };

  // ---------- Planeten (Standish, JPL – gültig 1800–2050)
  const EL = {
    merkur: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 3.7e-07, 1.906e-05, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
    venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 3.9e-06, -4.107e-05, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
    erde: [1.00000261, 0.01671123, -1.531e-05, 100.46457166, 102.93768193, 0, 5.62e-06, -4.392e-05, -0.01294668, 35999.37244981, 0.32327364, 0],
    mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 1.847e-05, 7.882e-05, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
    jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
    saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
    uranus: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503, -0.00196176, -4.397e-05, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
    neptun: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574, 0.00026291, 5.105e-05, 0.00035372, 218.45945325, -0.32241464, -0.00508664]
  };
  // absolute Helligkeit (vereinfachte Formel ohne Phase)
  const HMAG = { merkur: -0.42, venus: -4.40, mars: -1.52, jupiter: -9.40, saturn: -8.88, uranus: -7.19, neptun: -6.87 };

  function helio(name, T) {
    const e0 = EL[name];
    const a = e0[0] + e0[6] * T, e = e0[1] + e0[7] * T, i = (e0[2] + e0[8] * T) * RAD;
    const L = e0[3] + e0[9] * T, W = e0[4] + e0[10] * T, N = e0[5] + e0[11] * T;
    let M = norm360(L - W); if (M > 180) M -= 360; M *= RAD;
    const w = (W - N) * RAD, O = N * RAD;
    let E = M + e * Math.sin(M);
    for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), ci = Math.cos(i), si = Math.sin(i);
    return [
      (cw * cO - sw * sO * ci) * xp + (-sw * cO - cw * sO * ci) * yp,
      (cw * sO + sw * cO * ci) * xp + (-sw * sO + cw * cO * ci) * yp,
      (sw * si) * xp + (cw * si) * yp];
  }
  const EPS0 = 23.43928 * RAD;
  const eclToEq = (v, eps) => { const c = Math.cos(eps), s = Math.sin(eps); return [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]]; };

  // ---------- Mond (Meeus, gekürzt)
  function moon(T) {
    const s = x => Math.sin(x * RAD), c = x => Math.cos(x * RAD);
    const Lp = 218.3164477 + 481267.88123421 * T;
    const D = 297.8501921 + 445267.1114034 * T;
    const M = 357.5291092 + 35999.0502909 * T;
    const Mp = 134.9633964 + 477198.8675055 * T;
    const F = 93.2720950 + 483202.0175233 * T;
    const lon = Lp + 6.288774 * s(Mp) + 1.274027 * s(2 * D - Mp) + 0.658314 * s(2 * D) + 0.213618 * s(2 * Mp)
      - 0.185116 * s(M) - 0.114332 * s(2 * F) + 0.058793 * s(2 * D - 2 * Mp) + 0.057066 * s(2 * D - M - Mp)
      + 0.053322 * s(2 * D + Mp) + 0.045758 * s(2 * D - M) - 0.040923 * s(M - Mp) - 0.034720 * s(D)
      - 0.030383 * s(M + Mp) + 0.015327 * s(2 * D - 2 * F) - 0.012528 * s(Mp + 2 * F) + 0.010980 * s(Mp - 2 * F);
    const lat = 5.128122 * s(F) + 0.280602 * s(Mp + F) + 0.277693 * s(Mp - F) + 0.173237 * s(2 * D - F)
      + 0.055413 * s(2 * D - Mp + F) + 0.046271 * s(2 * D - Mp - F) + 0.032573 * s(2 * D + F) + 0.017198 * s(2 * Mp + F);
    const dist = 385000.56 - 20905.355 * c(Mp) - 3699.111 * c(2 * D - Mp) - 2955.968 * c(2 * D) - 569.925 * c(2 * Mp);
    return { lon: norm360(lon), lat, dist };
  }

  /**
   * Berechnet den Himmelszustand für Zeitpunkt und Ort.
   * Liefert Matrizen und Positionen aller Körper des Sonnensystems (als hor-Vektoren).
   */
  A.state = (date, lat, lon) => {
    const jd = A.jd(date), T = A.T(jd);
    const lst = norm360(A.gmst(jd) + lon);
    const P = A.precession(T);
    const E2H = A.eqDateToHor(lst, lat);
    const M = mul(E2H, P);              // J2000-Äquator -> Horizont
    const eps = A.obliquity(T);
    const earth = helio('erde', T);
    const bodies = [];

    // Sonne
    const sunEcl = [-earth[0], -earth[1], -earth[2]];
    const sunEq = apply(P, eclToEq(sunEcl, EPS0));
    const sunR = Math.hypot(...sunEcl);
    bodies.push({ key: 'sonne', kind: 'sun', name: 'Sonne', eq: sunEq, hor: apply(E2H, sunEq), mag: -26.7, distAU: sunR, sizeDeg: 0.533 / sunR });

    // Planeten
    for (const k of Object.keys(HMAG)) {
      const h = helio(k, T);
      const g = [h[0] - earth[0], h[1] - earth[1], h[2] - earth[2]];
      const r = Math.hypot(...h), d = Math.hypot(...g);
      const eq = apply(P, eclToEq(g, EPS0));
      const R = Math.hypot(...earth);
      const ip = Math.acos(Math.max(-1, Math.min(1, (r * r + d * d - R * R) / (2 * r * d)))) * DEG; // Phasenwinkel
      let mag = HMAG[k] + 5 * Math.log10(r * d);
      if (k === 'merkur') mag += 0.0380 * ip - 0.000273 * ip * ip + 0.000002 * ip * ip * ip;
      else if (k === 'venus') mag += 0.0009 * ip + 0.000239 * ip * ip - 0.00000065 * ip * ip * ip;
      else if (k === 'mars') mag += 0.016 * ip;
      else if (k === 'jupiter') mag += 0.005 * ip;
      else if (k === 'saturn') mag += 0.3;
      const names = { merkur: 'Merkur', venus: 'Venus', mars: 'Mars', jupiter: 'Jupiter', saturn: 'Saturn', uranus: 'Uranus', neptun: 'Neptun' };
      bodies.push({ key: k, kind: 'planet', name: names[k], eq, hor: apply(E2H, eq), mag, distAU: d });
    }

    // Mond (Ekliptik des Datums -> Äquator des Datums)
    const m = moon(T);
    const ml = m.lon * RAD, mb = m.lat * RAD;
    const mEcl = [Math.cos(mb) * Math.cos(ml), Math.cos(mb) * Math.sin(ml), Math.sin(mb)];
    const mEq = eclToEq(mEcl, eps);
    let mHor = apply(E2H, mEq);
    // topozentrische Parallaxe (bis ~1°)
    const aa = A.altAzFromHor(mHor);
    const par = Math.asin(6378.14 / m.dist) * Math.cos(aa.alt * RAD) * DEG;
    mHor = A.horFromAltAz(aa.alt - par, aa.az);
    const sunLon = norm360(Math.atan2(sunEcl[1], sunEcl[0]) * DEG + 1.397 * T); // + Präzession
    const elong = norm360(m.lon - sunLon);
    const phase = (1 - Math.cos(elong * RAD)) / 2; // beleuchteter Anteil
    bodies.push({
      key: 'mond', kind: 'moon', name: 'Mond', eq: mEq, hor: mHor, mag: -12.7 * phase + (-2.5) * (1 - phase),
      distKm: m.dist, sizeDeg: 2 * Math.asin(1737.4 / m.dist) * DEG, phase, waxing: elong < 180, elong
    });

    for (const b of bodies) { // Einheitsvektoren
      const l = Math.hypot(...b.eq); b.eq = b.eq.map(x => x / l);
      const k = Math.hypot(...b.hor); b.hor = b.hor.map(x => x / k);
    }
    return { date, jd, T, lst, lat, lon, P, E2H, M, bodies, sun: bodies[0], moon: bodies[bodies.length - 1] };
  };

  // Höhe eines Objekts zu einem Zeitpunkt (für Auf-/Untergang)
  A.altitudeAt = (obj, date, lat, lon) => {
    const jd = A.jd(date), T = A.T(jd);
    const lst = norm360(A.gmst(jd) + lon);
    const E2H = A.eqDateToHor(lst, lat);
    if (obj.bodyKey) {
      const st = A.state(date, lat, lon);
      const b = st.bodies.find(x => x.key === obj.bodyKey);
      return A.altAzFromHor(b.hor).alt;
    }
    const M = mul(E2H, A.precession(T));
    return A.altAzFromHor(apply(M, obj.vec)).alt;
  };

  /**
   * Sucht Auf- und Untergang in den nächsten 24 Stunden.
   * obj: {vec: J2000-Vektor} oder {bodyKey:'mond'|...}
   */
  A.riseSet = (obj, date, lat, lon) => {
    const h0 = obj.bodyKey === 'sonne' ? -0.833 : obj.bodyKey === 'mond' ? 0.125 : -0.567;
    const step = 10 * 60000, n = 145;
    let prev = A.altitudeAt(obj, date, lat, lon) - h0;
    const nowUp = prev > 0;
    let rise = null, set = null, maxAlt = prev + h0, maxT = date;
    for (let i = 1; i < n; i++) {
      const t = new Date(date.getTime() + i * step);
      const cur = A.altitudeAt(obj, t, lat, lon) - h0;
      if (cur + h0 > maxAlt) { maxAlt = cur + h0; maxT = t; }
      if (prev <= 0 && cur > 0 && !rise) rise = new Date(t.getTime() - step * cur / (cur - prev));
      if (prev > 0 && cur <= 0 && !set) set = new Date(t.getTime() - step * cur / (cur - prev));
      prev = cur;
    }
    let status = 'normal';
    if (!rise && !set) status = nowUp ? 'immer' : 'nie';
    return { nowUp, rise, set, maxAlt, maxT, status };
  };

  Z.Astro = A;
})(window.Z = window.Z || {});
