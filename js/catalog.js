/* ztars – Katalog: macht aus den Rohdaten durchsuchbare Objekte */
(function (Z) {
  'use strict';
  const A = Z.Astro;
  const C = {};

  const N = Z.STARS.length / 4;
  C.starCount = N;
  // J2000-Einheitsvektoren aller Sterne (schnell für die Projektion)
  C.starVec = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const v = A.vecFromRaDec(Z.STARS[i * 4], Z.STARS[i * 4 + 1]);
    C.starVec[i * 3] = v[0]; C.starVec[i * 3 + 1] = v[1]; C.starVec[i * 3 + 2] = v[2];
  }
  C.starMag = i => Z.STARS[i * 4 + 2];
  C.starBV = i => Z.STARS[i * 4 + 3];
  C.starProper = i => Z.STARINFO[i * 3];
  C.starDesig = i => Z.STARINFO[i * 3 + 1];
  C.starCon = i => Z.CONS[Z.STARINFO[i * 3 + 2]];

  // Sternbild an einer Himmelsposition (1°-Raster)
  C.conAt = (ra, dec) => {
    const d = Math.min(179, Math.max(0, Math.floor(dec + 90)));
    const r = Math.floor(A.norm360(ra));
    const rl = Z.CONGRID[d]; let acc = 0;
    for (let i = 0; i < rl.length; i += 2) { acc += rl[i + 1]; if (r < acc) return Z.CONS[rl[i]]; }
    return Z.CONS[0];
  };

  const GREEK = { 'α': 'Alpha', 'β': 'Beta', 'γ': 'Gamma', 'δ': 'Delta', 'ε': 'Epsilon', 'ζ': 'Zeta', 'η': 'Eta', 'θ': 'Theta', 'ι': 'Iota', 'κ': 'Kappa', 'λ': 'Lambda', 'μ': 'My', 'ν': 'Ny', 'ξ': 'Xi', 'ο': 'Omikron', 'π': 'Pi', 'ρ': 'Rho', 'σ': 'Sigma', 'τ': 'Tau', 'υ': 'Ypsilon', 'φ': 'Phi', 'χ': 'Chi', 'ψ': 'Psi', 'ω': 'Omega' };
  C.desigLong = i => {
    const d = C.starDesig(i); if (!d) return '';
    const con = C.starCon(i);
    return d + ' ' + (con.gen || con.la);
  };
  C.starTitle = i => C.starProper(i) || C.desigLong(i) || ('Stern im Sternbild ' + C.starCon(i).de);
  C.greekWord = d => { const g = d && GREEK[d[0]]; return g ? g + d.slice(1) : d; };

  C.colorWord = bv => bv < -0.1 ? 'bläulich-weiß' : bv < 0.15 ? 'weiß' : bv < 0.45 ? 'gelblich-weiß' : bv < 0.8 ? 'gelb' : bv < 1.3 ? 'orange' : 'rötlich';
  C.colorTemp = bv => {
    // Ballesteros-Formel
    const t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
    return Math.round(t / 100) * 100;
  };
  C.magWord = m => m < 0 ? 'eines der hellsten Objekte am Himmel' : m < 1.5 ? 'sehr hell' : m < 3 ? 'hell' : m < 4.5 ? 'gut sichtbar bei dunklem Himmel' : m < 6.5 ? 'schwach – nur fern der Stadt sichtbar' : 'nur mit Fernglas oder Teleskop';

  // ---------- durchsuchbare Liste
  const list = [];
  Z.CONS.forEach(c => list.push({
    id: 'con:' + c.id, cat: 'con', name: c.de, sub: c.la !== c.de ? c.la : 'Sternbild',
    vec: A.vecFromRaDec(c.c[0], c.c[1]), con: c, ico: '✦', mag: 0
  }));
  for (let i = 0; i < N; i++) {
    const p = C.starProper(i); if (!p) continue;
    list.push({ id: 'star:' + i, cat: 'star', name: p, sub: (C.starDesig(i) ? C.desigLong(i) + ' · ' : '') + C.starCon(i).de, idx: i, mag: C.starMag(i), ico: '★' });
  }
  [['sonne', 'Sonne', 'Unser Stern', '☀'], ['mond', 'Mond', 'Begleiter der Erde', '☾'], ['merkur', 'Merkur', 'Planet', '☿'], ['venus', 'Venus', 'Planet', '♀'], ['mars', 'Mars', 'Planet', '♂'], ['jupiter', 'Jupiter', 'Planet', '♃'], ['saturn', 'Saturn', 'Planet', '♄'], ['uranus', 'Uranus', 'Planet', '⛢'], ['neptun', 'Neptun', 'Planet', '♆']]
    .forEach(([k, n, s, ico]) => list.push({ id: 'body:' + k, cat: 'body', name: n, sub: s, bodyKey: k, ico }));
  Z.MESSIER.forEach(m => {
    const [id, ra, dec, mag, type, name, desig, dim, ci] = m;
    list.push({ id: 'dso:' + id, cat: 'dso', name: name ? name : id, sub: (name ? id + ' · ' : '') + type + ' · ' + Z.CONS[ci].de, vec: A.vecFromRaDec(ra, dec), mag, dso: m, ico: '◌' });
  });
  C.list = list;
  C.byId = id => {
    let o = list.find(x => x.id === id);
    if (!o && id.startsWith('star:')) { const i = +id.slice(5); o = C.starObj(i); }
    return o;
  };
  C.starObj = i => ({ id: 'star:' + i, cat: 'star', name: C.starTitle(i), sub: C.starCon(i).de, idx: i, mag: C.starMag(i), ico: '★' });
  C.vecOf = o => o.idx !== undefined ? [C.starVec[o.idx * 3], C.starVec[o.idx * 3 + 1], C.starVec[o.idx * 3 + 2]] : o.vec;

  const fold = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
  list.forEach(o => { o.key = fold(o.name + ' ' + o.sub + (o.con ? ' ' + o.con.id : '') + (o.dso ? ' ' + o.dso[0] + ' ' + o.dso[6] : '')); });
  C.search = (q, cat) => {
    const f = fold(q.trim());
    const words = f.split(/\s+/).filter(Boolean);
    let res = list.filter(o => (cat === 'alle' || o.cat === cat) && words.every(w => o.key.includes(w)));
    if (f) res.sort((a, b) => (fold(b.name).startsWith(f) - fold(a.name).startsWith(f)));
    return res;
  };

  Z.Catalog = C;
})(window.Z);
