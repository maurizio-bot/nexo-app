// Reloj de mentira para pruebas de red: setTimeout, setInterval y Date.now avanzan a saltos, sin esperas reales. El tiempo solo salta cuando no
// queda nada por hacer: ni promesas ni un cifrado de WebCrypto a medias (ese corre de verdad y no depende del reloj).
'use strict';
function relojMentira() {
  const real = { st: setTimeout, ct: clearTimeout, si: setInterval, ci: clearInterval, now: Date.now, im: setImmediate };
  let t = real.now(), n = 0, vivos = 0; const cola = new Map();
  Date.now = () => Math.floor(t);
  const pon = (f, ms, args, cada) => { const id = ++n, x = { id, at: t + Math.max(cada ? 1 : 0, Number(ms) || 0), f, args, cada, unref() { return x; }, ref() { return x; }, hasRef: () => true, [Symbol.toPrimitive]: () => id }; cola.set(id, x); return x; };
  const quita = (x) => { if (x !== undefined && x !== null) cola.delete(typeof x === 'object' ? x.id : x); };
  globalThis.setTimeout = (f, ms, ...a) => pon(f, ms, a, 0); globalThis.setInterval = (f, ms, ...a) => pon(f, ms, a, Math.max(1, ms));
  globalThis.clearTimeout = globalThis.clearInterval = quita;
  const S = globalThis.crypto.subtle;
  ['encrypt', 'decrypt', 'digest', 'importKey', 'exportKey', 'deriveBits', 'deriveKey', 'sign', 'verify', 'generateKey'].forEach((k) => {
    const o = S[k].bind(S); Object.defineProperty(S, k, { configurable: true, value: (...a) => { vivos++; const p = o(...a); const fin = () => { vivos--; }; p.then(fin, fin); return p; } });
  });
  const calma = async () => { do { for (let i = 0; i < 3; i++) await new Promise((ok) => real.im(ok)); } while (vivos); };
  // Avanza hasta que p termine o pasen ms del reloj de mentira
  const corre = async (p, ms) => {
    let fin = false, v = 'tope'; p.then((x) => { fin = true; v = x; }); const hasta = t + ms;
    for (;;) {
      await calma(); if (fin) return v;
      let s = null; cola.forEach((x) => { if (!s || x.at < s.at || (x.at === s.at && x.id < s.id)) s = x; });
      if (!s || s.at > hasta) { t = hasta; return v; }
      t = Math.max(t, s.at); if (s.cada) s.at = t + s.cada; else cola.delete(s.id);
      s.f(...s.args);
    }
  };
  return { corre, vacia: () => cola.clear() };
}
module.exports = { relojMentira };
