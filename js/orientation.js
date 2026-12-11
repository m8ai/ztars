/* ztars – Handy-Modus: Blickrichtung aus Kompass & Lagesensor */
(function (Z) {
  'use strict';
  const RAD = Math.PI / 180;
  const O = { active: false, f: null, u: null, gotEvent: false, absolute: false, onUpdate: null };
  let headingOffset = null; // nur iOS: Korrektur von alpha auf Nord

  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  function screenAngle() {
    if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
    return typeof window.orientation === 'number' ? window.orientation : 0;
  }

  function handle(e, isAbs) {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    let alpha = e.alpha;
    if (typeof e.webkitCompassHeading === 'number' && !isNaN(e.webkitCompassHeading)) {
      // iOS: alpha ist relativ; webkitCompassHeading ist der Kompasskurs
      const target = 360 - e.webkitCompassHeading;
      let off = ((target - alpha) % 360 + 540) % 360 - 180;
      if (headingOffset == null) headingOffset = off;
      else { let d = ((off - headingOffset) % 360 + 540) % 360 - 180; headingOffset += d * 0.05; }
      alpha = alpha + headingOffset;
      O.absolute = true;
    } else if (isAbs || e.absolute) {
      O.absolute = true;
    } else if (O.absolute) {
      return; // relative Werte ignorieren, sobald absolute kommen
    }
    O.gotEvent = true;
    const a = alpha * RAD, b = e.beta * RAD, g = e.gamma * RAD;
    const cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(g), sG = Math.sin(g);
    // Rotationsmatrix Gerät -> Erde (ENU), Spalten = Geräteachsen (W3C)
    const R = [
      cA * cG - sA * sB * sG, -cB * sA, cG * sA * sB + cA * sG,
      cG * sA + cA * sB * sG, cA * cB, sA * sG - cA * cG * sB,
      -cB * sG, sB, cB * cG];
    const col = (j) => [R[j], R[3 + j], R[6 + j]];
    const X = col(0), Y = col(1), Zc = col(2);
    const f = [-Zc[0], -Zc[1], -Zc[2]]; // Blick durch die Rückseite
    const sa = screenAngle() * RAD;
    // "oben" auf dem Bildschirm, abhängig von Hoch-/Querformat
    let u = [Math.sin(sa) * X[0] + Math.cos(sa) * Y[0], Math.sin(sa) * X[1] + Math.cos(sa) * Y[1], Math.sin(sa) * X[2] + Math.cos(sa) * Y[2]];
    // glätten
    if (O.f) {
      const k = 0.25;
      O.f = nrm([O.f[0] + (f[0] - O.f[0]) * k, O.f[1] + (f[1] - O.f[1]) * k, O.f[2] + (f[2] - O.f[2]) * k]);
      u = [O.u[0] + (u[0] - O.u[0]) * k, O.u[1] + (u[1] - O.u[1]) * k, O.u[2] + (u[2] - O.u[2]) * k];
    } else O.f = nrm(f);
    const r = nrm(cross(O.f, u));
    O.u = cross(r, O.f);
    if (O.onUpdate) O.onUpdate();
  }
  const onAbs = e => handle(e, true);
  const onRel = e => handle(e, false);

  O.supported = () => 'DeviceOrientationEvent' in window;

  O.start = async () => {
    if (!O.supported()) return 'nosupport';
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return 'denied';
      } catch (err) { return 'denied'; }
    }
    O.f = O.u = null; O.gotEvent = false; O.absolute = false; headingOffset = null;
    window.addEventListener('deviceorientationabsolute', onAbs);
    window.addEventListener('deviceorientation', onRel);
    O.active = true;
    return 'ok';
  };
  O.stop = () => {
    window.removeEventListener('deviceorientationabsolute', onAbs);
    window.removeEventListener('deviceorientation', onRel);
    O.active = false; O.f = O.u = null;
  };

  Z.Orientation = O;
})(window.Z);
