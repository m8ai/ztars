/* ztars – App: Bedienung, Info-Karten, Suche, Zeit, Einstellungen */
(function (Z) {
  'use strict';
  const A = Z.Astro, C = Z.Catalog, S = Z.Sky, O = Z.Orientation;
  const $ = id => document.getElementById(id);
  const DEG = A.DEG, RAD = A.RAD;

  // ---------- Speicher
  const KEY = 'ztars.v1';
  const DEFAULTS = {
    lat: 51.16, lon: 10.45, place: 'Deutschland (Mitte)', placeSet: false,
    opts: { lines: true, figures: false, starNames: true, conNames: true, milky: true, dso: true, ground: false, red: false, magLimit: 6 },
    found: [], tab: 'k', hintSeen: false
  };
  let store;
  try { store = Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(KEY) || '{}')); store.opts = Object.assign({}, DEFAULTS.opts, store.opts); }
  catch (e) { store = JSON.parse(JSON.stringify(DEFAULTS)); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* privater Modus o. Ä. */ } };

  const CITIES = [
    ['Berlin', 52.52, 13.40], ['Hamburg', 53.55, 9.99], ['München', 48.14, 11.58], ['Köln', 50.94, 6.96],
    ['Frankfurt am Main', 50.11, 8.68], ['Stuttgart', 48.78, 9.18], ['Düsseldorf', 51.23, 6.78], ['Dortmund', 51.51, 7.47],
    ['Leipzig', 51.34, 12.37], ['Dresden', 51.05, 13.74], ['Hannover', 52.37, 9.73], ['Nürnberg', 49.45, 11.08],
    ['Bremen', 53.08, 8.80], ['Kiel', 54.32, 10.14], ['Rostock', 54.09, 12.10], ['Freiburg', 47.99, 7.84],
    ['Wien', 48.21, 16.37], ['Zürich', 47.38, 8.54], ['Bozen', 46.50, 11.35],
    ['London', 51.51, -0.13], ['Paris', 48.86, 2.35], ['Mallorca', 39.57, 2.65], ['Teneriffa', 28.29, -16.63],
    ['New York', 40.71, -74.01], ['Kapstadt', -33.92, 18.42], ['Sydney', -33.87, 151.21], ['Äquator (Quito)', -0.18, -78.47], ['Nordpol', 90, 0]
  ];

  // ---------- Zustand
  let timeOffset = 0;     // Minuten gegenüber jetzt
  let selection = null;
  let state = null, stateTime = 0, dirty = true, anim = null;
  const now = () => new Date(Date.now() + timeOffset * 60000);
  const refreshState = (force) => {
    const t = Date.now();
    if (force || !state || t - stateTime > 1000) { state = A.state(now(), store.lat, store.lon); stateTime = t; }
    return state;
  };

  // ---------- Hilfen
  const fmtTime = d => d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const dayWord = d => {
    const base = now(); const a = new Date(base); a.setHours(0, 0, 0, 0);
    const b = new Date(d); b.setHours(0, 0, 0, 0);
    const diff = Math.round((b - a) / 86400000);
    return diff === 0 ? 'heute' : diff === 1 ? 'morgen' : diff === -1 ? 'gestern' : b.toLocaleDateString('de-DE');
  };
  const DIRS = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];
  const dirWord = az => DIRS[Math.round(az / 45) % 8];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtNum = (x, d = 0) => x.toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d });
  let toastT;
  const toast = msg => { const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 3500); };

  // ---------- Panels
  const panels = ['infoSheet', 'searchPanel', 'timeSheet', 'settingsPanel'];
  const openPanel = id => {
    panels.forEach(p => { if (p !== id) closePanel(p); });
    const el = $(id); el.classList.add('open'); el.setAttribute('aria-hidden', 'false');
    $('btnSearch').classList.toggle('active', id === 'searchPanel');
    $('btnTime').classList.toggle('active', id === 'timeSheet');
    $('btnSettings').classList.toggle('active', id === 'settingsPanel');
  };
  function closePanel(id) {
    const el = $(id); el.classList.remove('open'); el.setAttribute('aria-hidden', 'true');
    if (id === 'searchPanel') $('btnSearch').classList.remove('active');
    if (id === 'timeSheet') $('btnTime').classList.remove('active');
    if (id === 'settingsPanel') $('btnSettings').classList.remove('active');
  }
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => {
    const p = b.closest('.sheet,.panel'); closePanel(p.id);
    if (p.id === 'infoSheet') { selection = null; dirty = true; }
  }));
  const isOpen = id => $(id).classList.contains('open');

  // ---------- Kopfzeile
  function updateTopbar() {
    const d = now();
    $('timeLabel').textContent = d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' }) + ' ' + fmtTime(d);
    $('timeTravel').classList.toggle('hidden', Math.abs(timeOffset) < 1);
    $('placeLabel').textContent = store.place;
    const st = refreshState();
    const sunAlt = A.altAzFromHor(st.sun.hor).alt;
    const db = $('dayBanner');
    if (sunAlt > -0.8) { db.textContent = '☀ Gerade ist es hell. Die Sterne siehst du jetzt nur hier in der App.'; db.classList.remove('hidden'); }
    else if (sunAlt > -8) { db.textContent = '🌆 Dämmerung – bald erscheinen die ersten Sterne.'; db.classList.remove('hidden'); }
    else db.classList.add('hidden');
  }

  // ---------- Sichtbarkeit
  function objHor(o, st) {
    if (o.bodyKey) return st.bodies.find(b => b.key === o.bodyKey).hor;
    return A.apply(st.M, C.vecOf(o));
  }
  function visibility(o) {
    const st = refreshState(true);
    const aa = A.altAzFromHor(objHor(o, st));
    const target = o.bodyKey ? { bodyKey: o.bodyKey } : { vec: C.vecOf(o) };
    const rs = A.riseSet(target, now(), store.lat, store.lon);
    const sunAlt = A.altAzFromHor(st.sun.hor).alt;
    let html, up = rs.nowUp;
    if (rs.nowUp) {
      html = `<b>Gerade über dem Horizont:</b> ${fmtNum(Math.max(0, aa.alt))}° hoch im ${dirWord(aa.az)}.`;
      if (rs.status === 'immer') html += ' Geht hier nie unter.';
      else if (rs.set) html += ` Geht ${dayWord(rs.set)} um ${fmtTime(rs.set)} unter.`;
      if (sunAlt > -6 && o.bodyKey !== 'sonne' && o.bodyKey !== 'mond' && !(o.bodyKey === 'venus' && sunAlt < 5))
        html += ' <span class="muted">Aber es ist gerade zu hell, um es zu sehen.</span>';
    } else {
      if (rs.status === 'nie') html = `<b>Von ${esc(store.place)} aus heute nicht zu sehen</b> – es bleibt unter dem Horizont.`;
      else html = `<b>Gerade unter dem Horizont.</b> Geht ${dayWord(rs.rise)} um ${fmtTime(rs.rise)} im ${dirWord(A.altAzFromHor(objHor(o, A.state(rs.rise, store.lat, store.lon))).az)} auf.`;
    }
    return `<div class="vis ${up ? 'up' : ''}"><span class="dot"></span><div>${html}</div></div>`;
  }

  // ---------- Texte
  const TYPE_TEXT = {
    'Galaxie': ['Eine Galaxie ist eine riesige Insel aus Milliarden Sternen – weit weg von unserer Milchstraße.', 'Ihr Licht war Millionen Jahre zu uns unterwegs. Wir sehen sie so, wie sie damals aussah.'],
    'Offener Sternhaufen': ['Eine Gruppe junger Sterne, die zusammen entstanden sind – wie Geschwister.', 'Offene Sternhaufen liegen in der Scheibe der Milchstraße und lösen sich über Jahrmillionen auf. Im Fernglas besonders schön.'],
    'Kugelsternhaufen': ['Eine Kugel aus hunderttausenden uralten Sternen.', 'Kugelsternhaufen sind über 10 Milliarden Jahre alt und umkreisen das Zentrum der Milchstraße.'],
    'Planetarischer Nebel': ['Die leuchtende Hülle, die ein sterbender Stern abgeworfen hat.', 'Mit Planeten hat er nichts zu tun: In alten Teleskopen sahen solche Nebel nur aus wie kleine Planetenscheiben.'],
    'Gasnebel': ['Eine riesige Wolke aus Gas und Staub. Hier entstehen neue Sterne!', 'Junge heiße Sterne bringen das Gas zum Leuchten – auf Fotos oft rot oder rosa.'],
    'Supernova-Überrest': ['Die Wolke, die nach der Explosion eines Sterns übrig geblieben ist.', 'Solche Explosionen verteilen schwere Elemente im All – auch die, aus denen wir gemacht sind.'],
    'Sterngruppe': ['Ein paar Sterne, die von der Erde aus nah beieinander aussehen.', 'Oft stehen sie in Wirklichkeit ganz unterschiedlich weit weg.'],
    'Reflexionsnebel': ['Eine Staubwolke, die das Licht von Sternen spiegelt.', 'Reflexionsnebel leuchten meist bläulich, so wie unser Himmel.']
  };

  function textBlock(k, m) {
    const tab = store.tab === 'm' && m ? 'm' : 'k';
    return `<div class="tabs" role="tablist">
      <button data-tab="k" class="${tab === 'k' ? 'active' : ''}">Für Kinder</button>
      <button data-tab="m" class="${tab === 'm' ? 'active' : ''}">Mehr wissen</button></div>
      <p class="info-text" data-k="${esc(k)}" data-m="${esc(m || k)}">${esc(tab === 'k' ? k : m)}</p>`;
  }
  function facts(obj) {
    const rows = Object.entries(obj).filter(([, v]) => v !== undefined && v !== '');
    return rows.length ? `<dl class="facts">${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : '';
  }

  function moonPhaseName(b) {
    const k = b.phase;
    if (k < 0.03) return 'Neumond';
    if (k > 0.97) return 'Vollmond';
    const w = b.waxing ? 'zunehmend' : 'abnehmend';
    if (k < 0.35) return `${w}e Sichel`;
    if (k < 0.65) return b.waxing ? 'Halbmond (zunehmend)' : 'Halbmond (abnehmend)';
    return `${w}er Mond (fast voll)`;
  }
  function bestSeason(raDeg) {
    // Wann steht das Objekt abends (ca. 22 Uhr) am höchsten?
    const days = ((raDeg / 15 - 22) * 365.25 / 24 + 365.25 * 2) % 365.25;
    const d = new Date(2026, 8, 21); d.setDate(d.getDate() + Math.round(days));
    const m = d.getMonth();
    const season = [11, 0, 1].includes(m) ? 'Winter' : [2, 3, 4].includes(m) ? 'Frühling' : [5, 6, 7].includes(m) ? 'Sommer' : 'Herbst';
    return `${season} (abends um ${d.toLocaleDateString('de-DE', { month: 'long' })})`;
  }

  // ---------- Info-Karte
  function showInfo(o, opts = {}) {
    selection = o; dirty = true;
    let html = '';
    const st = refreshState(true);
    if (o.cat === 'con') {
      const c = o.con;
      const ci = Z.CONS.indexOf(c);
      let brightest = -1, count = 0;
      for (let i = 0; i < C.starCount; i++) if (Z.STARINFO[i * 3 + 2] === ci) { if (brightest < 0) brightest = i; if (C.starMag(i) < 6) count++; }
      const t = Z.TEXT_CON[c.id] || ['', ''];
      const isNew = !store.found.includes(c.id);
      if (isNew) { store.found.push(c.id); save(); }
      const decMin = c.c[1];
      html = `<div class="info-type">Sternbild</div><h2 class="info-name">${esc(c.de)}</h2>
        <div class="info-sub">${c.la !== c.de ? 'Lateinisch: ' + esc(c.la) + ' · ' : ''}Kürzel ${c.id}</div>
        ${isNew ? `<p class="found">✨ Neu entdeckt! Du hast jetzt ${store.found.length} von 88 Sternbildern gefunden.</p>` : ''}
        ${visibility(o)}
        ${textBlock(t[0], t[1])}
        ${facts({
          'Hellster Stern': brightest >= 0 ? C.starTitle(brightest) : '',
          'Sterne fürs bloße Auge': count ? String(count) : '',
          'Beste Zeit': store.lat - 90 < decMin && decMin < store.lat + 90 ? bestSeason(c.c[0]) : ''
        })}
        <div class="actions"><button class="btn primary" data-act="look">Hinschauen</button>
        ${brightest >= 0 ? `<button class="btn" data-act="open" data-id="star:${brightest}">${esc(C.starTitle(brightest))}</button>` : ''}</div>`;
    } else if (o.cat === 'star') {
      const i = o.idx, mag = C.starMag(i), bv = C.starBV(i), con = C.starCon(i);
      const name = C.starTitle(i);
      const cur = Z.TEXT_OBJ[C.starProper(i)];
      const col = C.colorWord(bv);
      const k = cur ? cur.k : `${name} ist ein ${col} leuchtender Stern im Sternbild ${con.de}. Er ist ${C.magWord(mag)}.`;
      const m = cur ? cur.m : `Die Farbe eines Sterns verrät seine Temperatur: Blaue Sterne sind heißer als rote. Die Oberfläche dieses Sterns ist etwa ${fmtNum(C.colorTemp(bv) - 273)} °C heiß – die Sonne hat rund 5500 °C.`;
      html = `<div class="info-type">Stern</div><h2 class="info-name">${esc(name)}</h2>
        <div class="info-sub">${C.starProper(i) && C.starDesig(i) ? esc(C.desigLong(i)) + ' · ' : ''}im Sternbild ${esc(con.de)}</div>
        ${visibility(o)}${textBlock(k, m)}
        ${facts(Object.assign({ 'Helligkeit': `${fmtNum(mag, 1)} mag – ${C.magWord(mag)}`, 'Farbe': col, 'Temperatur': `ca. ${fmtNum(C.colorTemp(bv))} K` }, cur ? cur.f : {}))}
        <div class="actions"><button class="btn primary" data-act="look">Hinschauen</button>
        <button class="btn" data-act="open" data-id="con:${con.id}">Sternbild ${esc(con.de)}</button></div>`;
    } else if (o.cat === 'body') {
      const b = st.bodies.find(x => x.key === o.bodyKey);
      const t = Z.TEXT_OBJ[o.bodyKey];
      const f = {};
      let type = 'Planet';
      if (b.kind === 'sun') {
        type = 'Stern';
        f['Entfernung jetzt'] = `${fmtNum(b.distAU * 149.6, 1)} Mio. km`;
        f['Licht braucht'] = `${fmtNum(b.distAU * 8.317, 1)} Minuten`;
      } else if (b.kind === 'moon') {
        type = 'Mond';
        f['Phase'] = moonPhaseName(b);
        f['Beleuchtet'] = `${fmtNum(b.phase * 100)} %`;
        f['Entfernung jetzt'] = `${fmtNum(b.distKm)} km`;
      } else {
        f['Entfernung jetzt'] = `${fmtNum(b.distAU * 149.6, 0)} Mio. km`;
        f['Licht braucht'] = b.distAU * 8.317 < 120 ? `${fmtNum(b.distAU * 8.317)} Minuten` : `${fmtNum(b.distAU * 8.317 / 60, 1)} Stunden`;
        f['Helligkeit'] = `${fmtNum(b.mag, 1)} mag – ${C.magWord(b.mag)}`;
      }
      const rd = A.raDecFromVec(b.eq);
      // Ort des Datums -> grob J2000 für die Sternbildsuche
      const e0 = A.apply(A.tr(st.P), b.eq); const rd0 = A.raDecFromVec(e0);
      f['Steht gerade im'] = 'Sternbild ' + C.conAt(rd0.ra, rd0.dec).de;
      Object.assign(f, t.f);
      html = `<div class="info-type">${type}</div><h2 class="info-name">${esc(o.name)}</h2>
        <div class="info-sub">${esc(o.sub)}</div>
        ${b.kind === 'sun' ? '<div class="vis"><span class="dot" style="background:#ff8f7a"></span><div><b>Achtung:</b> Niemals direkt in die Sonne schauen – auch nicht mit Fernglas!</div></div>' : ''}
        ${visibility(o)}${textBlock(t.k, t.m)}${facts(f)}
        <div class="actions"><button class="btn primary" data-act="look">Hinschauen</button></div>`;
      void rd;
    } else if (o.cat === 'dso') {
      const [id, , , mag, type, name, desig, dim, ci] = o.dso;
      const t = Z.TEXT_OBJ[id];
      const tt = TYPE_TEXT[type] || ['', ''];
      const dimTxt = dim ? (String(dim).includes('x') ? String(dim).replace('x', ' × ') + ' Bogenminuten' : dim + ' Bogenminuten') : '';
      html = `<div class="info-type">${esc(type)}</div><h2 class="info-name">${esc(name || id)}</h2>
        <div class="info-sub">${esc([name ? id : '', desig].filter(Boolean).join(' · '))} · im Sternbild ${esc(Z.CONS[ci].de)}</div>
        ${visibility(o)}${textBlock(t ? t.k : tt[0], t ? t.m : tt[1])}
        ${facts(Object.assign({ 'Helligkeit': `${fmtNum(mag, 1)} mag`, 'Größe am Himmel': dimTxt, 'Tipp': mag > 4.5 ? 'Mit Fernglas oder Teleskop suchen' : 'Bei dunklem Himmel mit bloßem Auge' }, t ? t.f : {}))}
        <div class="actions"><button class="btn primary" data-act="look">Hinschauen</button>
        <button class="btn" data-act="open" data-id="con:${Z.CONS[ci].id}">Sternbild ${esc(Z.CONS[ci].de)}</button></div>`;
    }
    $('infoBody').innerHTML = html;
    openPanel('infoSheet');
    $('infoSheet').scrollTop = 0;
    if (opts.look) lookAt(o);
  }

  $('infoBody').addEventListener('click', e => {
    const tb = e.target.closest('[data-tab]');
    if (tb) {
      store.tab = tb.dataset.tab; save();
      $('infoBody').querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b === tb));
      const p = $('infoBody').querySelector('.info-text'); p.textContent = p.dataset[store.tab];
      return;
    }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'look') lookAt(selection);
    if (act.dataset.act === 'open') showInfo(C.byId(act.dataset.id), { look: true });
  });

  // ---------- Kamera bewegen
  function lookAt(o) {
    if (!o) return;
    if (O.active) { toast('Folge dem goldenen Pfeil mit deinem Handy!'); return; }
    const st = refreshState(true);
    const aa = A.altAzFromHor(objHor(o, st));
    const from = { az: S.view.az, alt: S.view.alt, fov: S.view.fov };
    let dAz = ((aa.az - from.az) % 360 + 540) % 360 - 180;
    const to = { az: from.az + dAz, alt: aa.alt, fov: o.cat === 'con' ? Math.max(60, Math.min(100, from.fov)) : Math.min(from.fov, 90) };
    // Auf schmalen Bildschirmen verdeckt die Info-Karte die untere Hälfte:
    // Ziel dann in den freien Bereich oben schieben.
    const sheet = $('infoSheet');
    if (window.innerWidth < 900 && sheet.classList.contains('open')) {
      const H = window.innerHeight, sheetTop = H - 86 - sheet.offsetHeight;
      const wantY = Math.max(90, (60 + sheetTop) / 2);
      const s = (Math.min(window.innerWidth, H) / 2) / (2 * Math.tan(to.fov * RAD / 4));
      to.alt -= (H / 2 - wantY) / s * DEG;
    }
    to.alt = Math.max(-80, Math.min(89, to.alt));
    anim = { from, to, t0: performance.now(), dur: 900 };
  }

  // ---------- Eingabe: Ziehen, Zoomen, Tippen
  const canvas = $('sky');
  const ptrs = new Map();
  let downInfo = null, pinch0 = null;
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), fov: S.view.fov }; if (downInfo) downInfo.moved = true; }
    anim = null;
  });
  canvas.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    const prev = ptrs.get(e.pointerId);
    const cur = { x: e.clientX, y: e.clientY };
    ptrs.set(e.pointerId, cur);
    if (ptrs.size === 2 && pinch0) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      setFov(pinch0.fov * pinch0.d / Math.max(10, d));
      return;
    }
    if (ptrs.size !== 1) return;
    if (downInfo && Math.hypot(cur.x - downInfo.x, cur.y - downInfo.y) > 8) downInfo.moved = true;
    if (!downInfo || !downInfo.moved || O.active) return;
    canvas.classList.add('dragging');
    const s = S.scale();
    const dx = cur.x - prev.x, dy = cur.y - prev.y;
    S.view.az = S.view.az - dx / s * DEG / Math.max(0.5, Math.cos(S.view.alt * RAD));
    S.view.alt = Math.max(-89, Math.min(89.9, S.view.alt + dy / s * DEG));
    dirty = true;
  });
  const endPtr = e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    canvas.classList.remove('dragging');
    if (ptrs.size < 2) pinch0 = null;
    if (e.type === 'pointerup' && downInfo && !downInfo.moved && ptrs.size === 0 && performance.now() - downInfo.t < 500) {
      const r = canvas.getBoundingClientRect();
      const o = S.pick(e.clientX - r.left, e.clientY - r.top);
      if (o) showInfo(o);
    }
    if (ptrs.size === 0) downInfo = null;
  };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);
  canvas.addEventListener('wheel', e => { e.preventDefault(); setFov(S.view.fov * Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  function setFov(f) { S.view.fov = Math.max(8, Math.min(150, f)); dirty = true; }
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    const k = e.key;
    if (k === 'ArrowLeft') S.view.az -= 5; else if (k === 'ArrowRight') S.view.az += 5;
    else if (k === 'ArrowUp') S.view.alt = Math.min(89.9, S.view.alt + 5); else if (k === 'ArrowDown') S.view.alt = Math.max(-89, S.view.alt - 5);
    else if (k === '+') setFov(S.view.fov / 1.2); else if (k === '-') setFov(S.view.fov * 1.2);
    else if (k === 'Escape') panels.forEach(closePanel);
    else return;
    dirty = true;
  });

  // ---------- Werkzeugleiste
  // Sternbilder: Linien -> Figuren -> Aus -> Linien …
  const conStyle = () => store.opts.figures ? 'figures' : store.opts.lines ? 'lines' : 'off';
  function setConStyle(v) {
    store.opts.lines = v !== 'off'; store.opts.figures = v === 'figures';
    save(); syncTools(); dirty = true;
  }
  $('btnLines').addEventListener('click', () => {
    const next = { lines: 'figures', figures: 'off', off: 'lines' }[conStyle()];
    setConStyle(next);
    toast({ lines: 'Sternbilder als Linien', figures: 'Sternbilder als Figuren 🐻', off: 'Sternbilder ausgeblendet' }[next]);
  });
  $('conStyle').addEventListener('change', e => setConStyle(e.target.value));
  $('btnSearch').addEventListener('click', () => { if (isOpen('searchPanel')) closePanel('searchPanel'); else { renderResults(); openPanel('searchPanel'); } });
  $('btnTime').addEventListener('click', () => { if (isOpen('timeSheet')) closePanel('timeSheet'); else { syncTimeInput(); openPanel('timeSheet'); } });
  $('btnTimePill').addEventListener('click', () => { syncTimeInput(); openPanel('timeSheet'); });
  $('btnSettings').addEventListener('click', () => { if (isOpen('settingsPanel')) closePanel('settingsPanel'); else { syncSettings(); openPanel('settingsPanel'); } });
  $('btnPlacePill').addEventListener('click', () => { syncSettings(); openPanel('settingsPanel'); });
  $('btnCompass').addEventListener('click', async () => {
    if (O.active) { stopCompass(); return; }
    const res = await O.start();
    if (res === 'nosupport') { toast('Dein Gerät hat keinen Lagesensor. Probiere es auf einem Handy oder Tablet!'); return; }
    if (res === 'denied') { toast('Ohne Erlaubnis für Bewegung & Ausrichtung geht der Handy-Modus nicht.'); return; }
    $('btnCompass').classList.add('active'); $('btnCompass').setAttribute('aria-pressed', 'true');
    showHint('Halte dein Handy in den Himmel – die Karte folgt dir. 🔭', 5000);
    setTimeout(() => {
      if (O.active && !O.gotEvent) { stopCompass(); toast('Kein Kompass gefunden. Der Handy-Modus funktioniert nur auf Handys und Tablets.'); }
    }, 2500);
  });
  function stopCompass() {
    if (O.f) { const aa = A.altAzFromHor(O.f); S.view.az = aa.az; S.view.alt = aa.alt; }
    O.stop(); S.view.f = S.view.u = null;
    $('btnCompass').classList.remove('active'); $('btnCompass').setAttribute('aria-pressed', 'false');
    dirty = true;
  }
  O.onUpdate = () => { S.view.f = O.f; S.view.u = O.u; dirty = true; };
  function syncTools() {
    const v = conStyle();
    $('btnLines').classList.toggle('active', v !== 'off');
    $('btnLines').setAttribute('aria-pressed', String(v !== 'off'));
    $('linesLabel').textContent = v === 'figures' ? 'Figuren' : v === 'lines' ? 'Linien' : 'Sternbilder';
    if ($('conStyle')) $('conStyle').value = v;
  }

  let hintT;
  function showHint(msg, ms) {
    const h = $('hint'); h.textContent = msg; h.classList.remove('hidden');
    clearTimeout(hintT); hintT = setTimeout(() => h.classList.add('hidden'), ms);
  }

  // ---------- Suche
  let cat = 'alle';
  $('chips').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    cat = b.dataset.cat;
    $('chips').querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === b));
    renderResults();
  });
  $('searchInput').addEventListener('input', () => renderResults());
  $('onlyVisible').addEventListener('change', () => renderResults());
  function renderResults() {
    const n = store.found.length;
    $('progress').innerHTML = `Du hast <b>${n} von 88</b> Sternbildern entdeckt.<div class="bar"><i style="width:${n / 88 * 100}%"></i></div>`;
    const q = $('searchInput').value;
    const st = refreshState(true);
    let res = C.search(q, cat);
    if (!q && cat === 'alle') {
      // ohne Suchbegriff: zuerst Planeten, dann Sternbilder, dann die hellsten Sterne und Nebel
      res = res.filter(o => o.cat !== 'star' || o.mag < 2.5);
    }
    if (!q && cat === 'star') res = res.filter(o => o.mag < 4).sort((a, b) => a.mag - b.mag);
    if (!q) res.sort((a, b) => a.cat === 'con' && b.cat === 'con' ? a.name.localeCompare(b.name, 'de') : 0);
    const withVis = res.map(o => ({ o, up: objHor(o, st)[2] > 0 }));
    const list = $('onlyVisible').checked ? withVis.filter(x => x.up) : withVis;
    const order = { body: 0, con: 1, star: 2, dso: 3 };
    if (cat === 'alle' && !q) list.sort((a, b) => order[a.o.cat] - order[b.o.cat]);
    const max = 200;
    $('results').innerHTML = list.slice(0, max).map(({ o, up }) => `
      <li data-id="${o.id}"><span class="r-ico">${o.ico}</span>
      <span class="r-main"><div class="r-name">${esc(o.name)}</div><div class="r-sub">${esc(o.sub)}</div></span>
      ${o.cat === 'con' && store.found.includes(o.con.id) ? '<span class="r-check" title="entdeckt">✓</span>' : ''}
      <span class="r-dot ${up ? 'up' : ''}" title="${up ? 'über dem Horizont' : 'unter dem Horizont'}"></span></li>`).join('')
      + (list.length > max ? `<li class="more">… und ${list.length - max} weitere – tippe einen Namen ein</li>` : '')
      + (!list.length ? '<li class="more">Nichts gefunden.</li>' : '');
  }
  $('results').addEventListener('click', e => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    closePanel('searchPanel');
    showInfo(C.byId(li.dataset.id), { look: true });
  });

  // ---------- Zeit
  function setOffset(min) { timeOffset = min; refreshState(true); updateTopbar(); syncTimeInput(); dirty = true; if (selection && isOpen('infoSheet')) showInfo(selection); }
  $('timeSheet').querySelectorAll('[data-dt]').forEach(b => b.addEventListener('click', () => {
    const dt = +b.dataset.dt;
    setOffset(dt === 0 ? 0 : timeOffset + dt);
  }));
  $('timeSlider').addEventListener('input', e => { timeOffset = Math.round(timeOffset / 1440) * 1440 + (+e.target.value); refreshState(true); updateTopbar(); dirty = true; syncTimeInput(true); });
  $('timeInput').addEventListener('change', e => {
    const d = new Date(e.target.value);
    if (!isNaN(d)) setOffset(Math.round((d - Date.now()) / 60000));
  });
  function syncTimeInput(skipSlider) {
    const d = now();
    const pad = x => String(x).padStart(2, '0');
    $('timeInput').value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    if (!skipSlider) $('timeSlider').value = String(((timeOffset % 1440) + 1440 + 720) % 1440 - 720);
  }

  // ---------- Einstellungen
  const optMap = { optStarNames: 'starNames', optConNames: 'conNames', optMilky: 'milky', optDso: 'dso', optGround: 'ground', optRed: 'red' };
  $('citySelect').innerHTML = '<option value="">– Stadt wählen –</option>' + CITIES.map((c, i) => `<option value="${i}">${c[0]}</option>`).join('');
  function syncSettings() {
    for (const [id, k] of Object.entries(optMap)) $(id).checked = !!store.opts[k];
    $('magSlider').value = store.opts.magLimit; magLabel();
    $('latInput').value = store.lat.toFixed(2); $('lonInput').value = store.lon.toFixed(2);
    const ci = CITIES.findIndex(c => c[0] === store.place); $('citySelect').value = ci >= 0 ? String(ci) : '';
  }
  function magLabel() {
    const m = +$('magSlider').value;
    $('magLabel').textContent = m <= 3.5 ? '(nur die hellsten – wie in der Stadt)' : m <= 5 ? '(Vorort)' : '(alle – wie auf dem Land)';
  }
  for (const [id, k] of Object.entries(optMap)) $(id).addEventListener('change', e => {
    store.opts[k] = e.target.checked; save(); applyRed(); dirty = true;
  });
  $('magSlider').addEventListener('input', e => { store.opts.magLimit = +e.target.value; magLabel(); save(); dirty = true; });
  $('citySelect').addEventListener('change', e => {
    const c = CITIES[+e.target.value]; if (!c) return;
    setPlace(c[1], c[2], c[0]);
  });
  const manual = () => {
    const la = parseFloat($('latInput').value), lo = parseFloat($('lonInput').value);
    if (isNaN(la) || isNaN(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) { $('geoStatus').textContent = 'Bitte gültige Koordinaten eingeben.'; return; }
    setPlace(la, lo, `${fmtNum(la, 2)}°, ${fmtNum(lo, 2)}°`);
  };
  $('latInput').addEventListener('change', manual); $('lonInput').addEventListener('change', manual);
  $('btnGeo').addEventListener('click', () => locate(true));
  $('btnReset').addEventListener('click', () => {
    if (!store.found.length) { toast('Du hast noch keine Sternbilder entdeckt.'); return; }
    if (confirm('Wirklich alle entdeckten Sternbilder zurücksetzen?')) { store.found = []; save(); toast('Fortschritt zurückgesetzt.'); }
  });
  function setPlace(lat, lon, name) {
    store.lat = lat; store.lon = lon; store.place = name; store.placeSet = true; save();
    syncSettings(); refreshState(true); updateTopbar(); dirty = true;
    $('geoStatus').textContent = `Standort: ${name}`;
  }
  function locate(manualClick) {
    if (!navigator.geolocation) { $('geoStatus').textContent = 'Standortbestimmung wird nicht unterstützt.'; return; }
    $('geoStatus').textContent = 'Suche Standort …';
    navigator.geolocation.getCurrentPosition(pos => {
      const la = pos.coords.latitude, lo = pos.coords.longitude;
      // nächstgelegene Stadt als Namen verwenden, wenn sie nah genug ist
      let best = null, bd = 1e9;
      for (const c of CITIES) { const d = Math.hypot(c[1] - la, (c[2] - lo) * Math.cos(la * RAD)); if (d < bd) { bd = d; best = c; } }
      const name = best && bd < 0.4 ? 'bei ' + best[0] : 'Mein Standort';
      setPlace(+la.toFixed(3), +lo.toFixed(3), name);
      if (manualClick) toast('Standort übernommen 📍');
    }, err => {
      $('geoStatus').textContent = err.code === 1 ? 'Standort nicht erlaubt – wähle eine Stadt.' : 'Standort nicht gefunden – wähle eine Stadt.';
      if (manualClick) toast($('geoStatus').textContent);
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
  }
  function applyRed() { document.documentElement.classList.toggle('red', !!store.opts.red); }

  // ---------- Hauptschleife
  function frame(t) {
    if (anim) {
      const k = Math.min(1, (t - anim.t0) / anim.dur), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      S.view.az = anim.from.az + (anim.to.az - anim.from.az) * e;
      S.view.alt = anim.from.alt + (anim.to.alt - anim.from.alt) * e;
      S.view.fov = anim.from.fov + (anim.to.fov - anim.from.fov) * e;
      if (k >= 1) anim = null;
      dirty = true;
    }
    if (dirty || selection || O.active) {
      const st = refreshState(false);
      const sh = $('infoSheet');
      S.safe = { top: 76, bottom: window.innerWidth < 900 && sh.classList.contains('open') ? window.innerHeight - 86 - sh.offsetHeight : window.innerHeight - 100 };
      S.render(st, store.opts, isOpen('infoSheet') ? selection : null);
      dirty = false;
    }
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', () => { S.resize(); dirty = true; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshState(true); updateTopbar(); dirty = true; } });
  setInterval(() => { updateTopbar(); dirty = true; }, 15000);

  // ---------- Start
  S.init(canvas);
  S.onImageLoad = () => { dirty = true; };
  applyRed(); syncTools(); syncSettings();
  // Anfangsblick: Richtung Süden, oder Norden auf der Südhalbkugel
  S.view.az = store.lat >= 0 ? 180 : 0;
  updateTopbar();
  if (!store.placeSet) locate(false);
  if (!store.hintSeen) { showHint('Wische, um dich umzuschauen · Tippe auf Sterne und Planeten ✨', 6000); store.hintSeen = true; save(); }
  requestAnimationFrame(frame);
  Z.App = { showInfo, setOffset, store, lookAt, get selection() { return selection; } }; // für Tests
})(window.Z);
