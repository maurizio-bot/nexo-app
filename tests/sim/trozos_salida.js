// Gemelo de TrozosSalida.kt (F-70) para el simulador: la bandeja nativa manda en trozos una foto, una nota de voz, un archivo de hasta 1 MB o un
// texto largo que la app dejó ya cifrado (netOutboxBt). El Kotlin de verdad se prueba en tests/kotlin (TrozosSalidaTest).
'use strict';
const QUIETO = 15000, OTRA_VEZ = 500;
const escrituras = (tam, pw) => Math.ceil((tam + 90) / pw);
function suma(o) {
  let s = [o.m, o.i, o.n, o.d, o.th || '', o.fn || ''].join('|'), h = 0x811c9dc5;
  if (o.ro) s += '|' + o.ro + '|' + (o.ra || '');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
const KC_NO = ['k', 'kc', 'i', 'n', 'd', 'a', 'hp', 'ro', 'ra'];
function sumaCab(o) { // TrozosBt.sumaCab
  const s = Object.keys(o).filter((k) => o[k] !== undefined && !KC_NO.includes(k)).sort().map((k) => k + '=' + (typeof o[k] === 'string' ? 's' + o[k].length + ':' + o[k] : typeof o[k] === 'boolean' || Number.isSafeInteger(o[k]) ? 'v' + o[k] : 'o')).join('|');
  let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
function trozo(e, i) {
  const o = Object.assign(i === 0 ? JSON.parse(e.h) : { v: 2, t: e.t, m: e.id }, { i, n: e.n, d: e.d.substr(i * e.tam, e.tam), a: e.a + 'n' + e.tam.toString(36) });
  if (i === 0) o.kc = sumaCab(o);
  o.k = suma(o); return JSON.stringify(i === 0 ? Object.assign({ v: o.v, t: o.t, m: o.m, kc: '' }, o) : o);
}
const base = (e) => { let i = 0; while (e.hay.has(i)) i++; return i; };
function empuja(ph, e, t) {
  const b = base(e);
  for (let i = b; i < Math.min(e.n, b + (e.visto ? e.ventana : 1)); i++) {
    if (e.hay.has(i) || (e.at[i] && t - e.at[i] < e.espera)) continue;
    const r = ph._sendChunkedOrSingle(e.mac, trozo(e, i));
    if (!r || !r.sent) return false;
    e.at[i] = t; ph.stats.outboxTrozos = (ph.stats.outboxTrozos || 0) + 1;
  }
  return true;
}
const enviado = (x, t) => { x.bleTries = (x.bleTries || 0) + 1; x.bleNextAt = t + (x.bleTries <= 5 ? [8000, 16000, 32000, 60000, 120000][x.bleTries - 1] : 300000); };
function sirve(ph, mac, nx, t) {
  const m = ph.outTrozos || (ph.outTrozos = new Map()), items = ph.outbox.items;
  m.forEach((e, id) => { if (!items.some((x) => x.id === id && x.bt)) m.delete(id); });
  for (const e of m.values()) if (e.nx === nx && t - e.avanceAt < QUIETO && ph._outboxLinkReady(e.mac)) { if (e.mac === mac) empuja(ph, e, t); return 0; }
  const x = items.find((y) => y.bt && y.nx === nx && (y.bleNextAt || 0) <= t && (y.holdUntil || 0) <= t);
  if (!x) return 0;
  let e = m.get(x.id); m.delete(x.id);
  if (!e) { const g = ph.btSpool.get(x.id), h = JSON.parse(g.h); e = { id: x.id, nx, h: g.h, t: h.t, a: h.a || '', d: g.d, tam: 0, hay: new Set() }; }
  const pw = Math.min(Math.max((Number(ph.opts.mtu) || 247) - 3, 20), 512), bueno = escrituras(360, pw) > 3 ? Math.max(240, 3 * pw - 90) : 360;
  if (!e.tam || (e.tam > bueno && escrituras(e.tam, pw) > 8)) { e.tam = bueno; e.n = Math.ceil(e.d.length / bueno); e.hay = new Set(); }
  const w = escrituras(e.tam, pw);
  e.ventana = w > 2 ? 4 : e.t === 'f' ? 12 : 8; e.espera = Math.max(8000, e.ventana * w * 100 + 3000);
  e.mac = mac; e.visto = false; e.hay.delete(0); e.at = []; e.avanceAt = t;
  m.set(x.id, e); ph.stats.outboxTotal = e.n;
  if (!empuja(ph, e, t)) { e.avanceAt = 0; return 0; }
  enviado(x, t); ph.stats.outboxBle = (ph.stats.outboxBle || 0) + 1;
  ph._remLog('INFO', 'BANDEJA', x.id + ' para ' + nx + ' sale en ' + e.n + ' trozos sin la app');
  return 1;
}
function numeros(r, n) { const s = new Set(); String(r || '').split(',').forEach((p) => { const q = p.split('-').map(Number), z = q.length > 1 ? q[1] : q[0]; for (let i = q[0]; i <= Math.min(z, n - 1); i++) s.add(i); }); return s; }
function oye(ph, mac, nx, j) {
  const x = ph.outbox.items.find((y) => y.id === j.m && y.bt && y.nx === nx), m = ph.outTrozos || new Map(), t = Date.now();
  if (!x) return;
  const e = m.get(x.id);
  if (j.t === 'ba' && (!e || j.n !== e.n)) { m.delete(x.id); x.holdUntil = t + 20000; return; }
  if (!e) return;
  const r = numeros(j.r, e.n);
  if (j.t === 'n') { r.forEach((i) => { e.hay.delete(i); if (t - (e.at[i] || 0) >= OTRA_VEZ) e.at[i] = 0; }); if (e.mac === mac) empuja(ph, e, t); return; }
  if (j.f === 1) { m.delete(x.id); if (e.visto) enviado(x, t); return; }
  const antes = e.hay.size; r.forEach((i) => e.hay.add(i));
  if (!e.visto || e.hay.size > antes) { e.visto = true; e.avanceAt = t; x.bleTries = 0; x.bleNextAt = 0; }
  if (e.mac === mac) empuja(ph, e, t);
}
module.exports = { sumaCab, sirve, oye, suma };
