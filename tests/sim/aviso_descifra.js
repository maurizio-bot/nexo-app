// Gemelo de AvisoDescifra.kt (D-8) para el simulador: abre el texto de UN mensaje del protocolo 2 con lo que la app dejó en nexo_ratchet.json,
// sin tocar la sesión. Null = aviso genérico. Los dos se prueban con los mismos vectores (tests/vectores/aviso_descifra.json; avisotexto.js).
'use strict';
const C = require('crypto');
const b64 = (s) => Buffer.from(String(s), 'base64');
const hmac = (k, d) => C.createHmac('sha256', k).update(d).digest();
const hkdf = (ikm, salt, info, n) => Buffer.from(C.hkdfSync('sha256', ikm, salt, info, n));
function claveDe(s, dh, pn, n) {
  const g = (s.skipped || {})[dh + '|' + n]; if (g) return b64(g);
  let ck, nr;
  if (dh === s.dhr) { nr = s.nr; if (n < nr || !s.ckr) return null; ck = b64(s.ckr); } else {
    if ((s.oldDhr || []).some((x) => x === dh || x === dh.slice(0, 24)) || (s.ckr && pn - s.nr > 1000)) return null;
    nr = 0; const e = C.createECDH('prime256v1'); e.setPrivateKey(Buffer.from(s.dhs.priv.d, 'base64url'));
    ck = hkdf(e.computeSecret(b64(dh)), b64(s.rk), 'NEXO-RK-v2', 64).subarray(32);
  }
  if (n - nr > 1000) return null;
  for (let i = nr; i < n; i++) ck = hmac(ck, Buffer.from([2]));
  return hmac(ck, Buffer.from([1]));
}
function visible(t) {
  let o = null; if (t.trimStart().startsWith('{')) { try { o = JSON.parse(t); } catch (e) {} }
  if (o && o.type !== undefined) { if (o.type !== 'nexo_txt' || typeof o.t !== 'string') return null; t = o.t; }
  t = t.trim(); if (!t) return null; if (t.length <= 80) return t;
  const c = t.charCodeAt(79); return t.slice(0, c >= 0xD800 && c <= 0xDBFF ? 79 : 80);
}
exports.texto = (estado, from, to, id, packed, clave) => {
  try {
    if (!estado || !clave || !id || packed.length > 24000 || !packed.startsWith('E2:')) return null;
    const p = packed.slice(3).split(':'), f = p[0].split('.'); if (p.length !== 2 || f.length !== 3) return null;
    const ct = b64(p[1]);
    for (const s of (JSON.parse(estado).sessions || {})[from] || []) {
      if (s.rik !== clave) continue;
      try {
        const mk = claveDe(s, f[0], +f[1], +f[2]); if (!mk) continue;
        const o = hkdf(mk, Buffer.alloc(32), 'NEXO-MK-v2', 44), d = C.createDecipheriv('aes-256-gcm', o.subarray(0, 32), o.subarray(32));
        d.setAAD(Buffer.from('NEXO2|' + s.ad + '|' + p[0] + '|' + from + '|' + to + '|' + id)); d.setAuthTag(ct.subarray(-16));
        const b = Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]);
        let i = b.length - 1; while (i >= 0 && b[i] === 0) i--;
        return b[i] === 0x80 ? visible(b.subarray(0, i).toString('utf8')) : null;
      } catch (e) { /* de otra sesión */ }
    }
  } catch (e) {}
  return null;
};
