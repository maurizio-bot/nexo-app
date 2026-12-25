// Gemelo de AvisoDescifra.kt (D-8) para el simulador: abre el texto de UN mensaje del protocolo 2 con lo que la app dejó en nexo_ratchet.json,
// sin tocar la sesión. Null = aviso genérico. D-8b: de un grupo (grupo = el id de fuera, grupos = nexo_groups.json) y de un mensaje en trozos (junta). Los dos se prueban con los mismos vectores (tests/vectores/aviso_descifra.json; avisotexto.js).
'use strict';
const C = require('crypto');
const b64 = (s) => Buffer.from(String(s), 'base64');
const hmac = (k, d) => C.createHmac('sha256', k).update(d).digest();
const hkdf = (ikm, salt, info, n) => Buffer.from(C.hkdfSync('sha256', ikm, salt, info, n));
function claveDe(s, dh, pn, n, ep) {
  const g = (s.skipped || {})[dh + '|' + n]; if (g) return b64(g);
  let ck, nr;
  if (dh === s.dhr) { nr = s.nr; if (n < nr || !s.ckr) return null; ck = b64(s.ckr); } else {
    if ((s.oldDhr || []).some((x) => x === dh || x === dh.slice(0, 24)) || (s.ckr && pn - s.nr > 1000)) return null;
    const q = s.q || {}; if (ep && (String(s.id)[0] !== 'r' || q.e !== ep || !q.S)) return null; // SEG-PQ1: el paso que lleva época mezcla el secreto ML-KEM
    nr = 0; const e = C.createECDH('prime256v1'); e.setPrivateKey(Buffer.from(s.dhs.priv.d, 'base64url'));
    const d = e.computeSecret(b64(dh)); ck = hkdf(ep ? Buffer.concat([d, b64(q.S)]) : d, b64(s.rk), ep ? 'NEXO-RK-PQ-v1' : 'NEXO-RK-v2', 64).subarray(32);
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
// D-8b (deGrupo): el sobre de un mensaje de grupo, si dentro dice el mismo grupo y quien lo manda es miembro y puede escribir
function deGrupo(t, grupo, from, grupos, mencion) {
  let e, g; try { e = JSON.parse(t); g = (JSON.parse(grupos).groups || {})[grupo]; } catch (x) { return null; }
  if (!e || e.type !== 'nexo_grp' || typeof e.c !== 'string' || String(e.g).toLowerCase() !== grupo || e.s || e.q || e.nk || !g || g.left || g.kicked || g.pend || g.inv) return null;
  const m = ((g.s ? g.s.m : g.members) || []).map((x) => String(x).toLowerCase());
  if (!m.includes(from) || (g.s && g.s.ow && !(g.s.ad || []).includes(from))) return null;
  let i = null; try { i = JSON.parse(e.c); } catch (x) {}
  if (mencion && !(i && typeof i.t === 'string' && Array.isArray(i.mn) && i.mn.some((x) => Array.isArray(x) && String(x[0]).toLowerCase() === mencion && x[1] && i.t.includes('@' + x[1])))) return null; // D-1
  return i && (i.gs || i.gj || i.gl) ? null : visible(e.c);
}
// D-8b (AvisoTrozos.junta): el texto cifrado de un mensaje que llegó en trozos «c», si están todos los de un mismo intento; si no, null
exports.junta = (trozos) => {
  const g = new Map();
  trozos.forEach((j) => { let o; try { o = JSON.parse(j); } catch (e) { return; } if (o.t !== 'c' || o.ro) return; const k = (o.a || '') + '|' + o.n; if (!g.has(k)) g.set(k, { n: o.n, d: new Map() }); g.get(k).d.set(o.i, String(o.d || '')); });
  for (const x of g.values()) if (x.d.size === x.n) return Array.from({ length: x.n }, (_, i) => x.d.get(i)).join('');
  return null;
};
exports.texto = (estado, from, to, id, packed, clave, grupo, grupos, mencion) => {
  try {
    if (!estado || !clave || !id || packed.length > 600000 || !packed.startsWith('E2:')) return null;
    const p = packed.slice(3).split(':'), f = p[0].split('.'); if (p.length !== 2 || (f.length !== 3 && f.length !== 4)) return null;
    const ct = b64(p[1]);
    for (const s of (JSON.parse(estado).sessions || {})[from] || []) {
      if (s.rik !== clave) continue;
      try {
        const mk = claveDe(s, f[0], +f[1], +f[2], f.length === 4 ? +f[3] : 0); if (!mk) continue;
        const o = hkdf(mk, Buffer.alloc(32), 'NEXO-MK-v2', 44), d = C.createDecipheriv('aes-256-gcm', o.subarray(0, 32), o.subarray(32));
        d.setAAD(Buffer.from('NEXO2|' + s.ad + '|' + p[0] + '|' + from + '|' + to + '|' + id)); d.setAuthTag(ct.subarray(-16));
        const b = Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]);
        let i = b.length - 1; while (i >= 0 && b[i] === 0) i--;
        if (b[i] !== 0x80) return null;
        const t = b.subarray(0, i).toString('utf8'); return grupo ? deGrupo(t, grupo, from, grupos, mencion) : visible(t);
      } catch (e) { /* de otra sesión */ }
    }
  } catch (e) {}
  return null;
};
