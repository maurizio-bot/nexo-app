// diag_cuadre_13-12 (revisora; diag. nxx48te5xl, resumen 12-12, build 3341): el resumen no cuadra consigo mismo. Arriba «enviados 9 ·
// llegaron (✓✓) 9», pero en «entrega por camino» Bluetooth 6 (2 «sin ✓✓ aún: …c283 hace 21 h») + internet 1 = 7 de 9; y «chats con
// actividad: 3 de 2 contactos». Dos libros que no se cierran con el mismo hecho: `day.d` sube con el estado del mensaje en el almacén
// (usage_stats _hook) y el libro por camino (`pd`) solo lo cierra diag_state._onStatus con su traza o con `_dlp` (que se pierde).
//  Q1 sale un texto (traza), se reabre la app (sin traza) y `_dlp` se perdió; llega la ✓✓ al almacén → el camino lo cuenta con ✓✓ y no
//     queda «sin ✓✓» (un solo hecho cierra los dos libros)
//  Q2 la ✓✓ que llega por los dos lados (almacén y _onStatus con traza) cuenta UNA vez en el camino
//  Q3 Σ «salieron» por camino = enviados; si falta camino apuntado, el resumen lo dice («sin camino apuntado: N»)
//  Q4 el denominador de «chats con actividad» cuenta los chats (contactos + grupos): nunca «3 de 2»
// Uso: node diagcuadre.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'diagcuadre' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 300) : '')); };
  const noop = () => {}, mem = {}, L = {};
  global.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  global.window = global;
  window.addEventListener = (n, f) => { (L[n] = L[n] || []).push(f); }; window.removeEventListener = noop; window.dispatchEvent = noop;
  global.CustomEvent = global.CustomEvent || function CE(n, o) { this.type = n; this.detail = o && o.detail; };
  global.document = global.document || { visibilityState: 'visible', addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  const realSI = global.setInterval, realST = global.setTimeout; global.setInterval = () => 0; // (sin relojes de fondo)
  const logs = []; const ol = console.log; console.log = (...a) => { logs.push(a.join(' ')); };
  try {
    const us = await importSrc('ui/usage_stats.js');
    const ds = await importSrc('ui/diag_state.js');
    global.setTimeout = () => 0; ds.diagStateInit(); global.setTimeout = realST;
    const tB = await new Promise((res) => realST(() => res(1), 0)); void tB;
    const H = window.__nexoUsage.hook, st = (id, s) => (L['nexo:ble:ackStatus'] || []).forEach((f) => f({ detail: { msgId: id, status: s } }));
    const now = Date.now(), key = window.__nexoUsage.key();
    const msg = (id, cid) => ({ msgId: id, _own: true, timestamp: now, status: 'sent', text: 'hola', cid });
    const dlNum = () => { const d = window.__nexoUsage.load()[key] || {}, dl = d.dl || {}; let n = 0, okk = 0, pend = 0; Object.keys(dl).forEach((v) => { n += dl[v].n; okk += dl[v].ok; pend += Object.keys(dl[v].pd || {}).length; }); return { n, ok: okk, pend, d: d.d, s: d.s }; };
    // Q1
    const m1 = msg('m_q1_000001', 'c1'); H('msg', 'c1', m1); st('m_q1_000001', 'sent');
    ds._diagTraceResetForTest(); delete mem['nexo_diag_dlpend']; // se reabrió la app y el respaldo ya no lo tiene
    m1.status = 'delivered'; H('status', 'c1', m1, 'sent'); st('m_q1_000001', 'delivered');
    await new Promise((res) => realST(res, 2300)); // (la ✓✓ del almacén cierra a los 2 s si diag_state no la cerró antes)
    const q1 = dlNum();
    ok('Q1_un_hecho_cierra_los_dos', q1.d === 1 && q1.ok === 1 && q1.pend === 0, JSON.stringify(q1));
    // Q2
    const m2 = msg('m_q2_000002', 'c2'); H('msg', 'c2', m2); st('m_q2_000002', 'sent');
    m2.status = 'delivered'; H('status', 'c2', m2, 'sent'); st('m_q2_000002', 'delivered'); st('m_q2_000002', 'read');
    await new Promise((res) => realST(res, 2300));
    const q2 = dlNum();
    ok('Q2_una_sola_vez', q2.d === 2 && q2.ok === 2 && q2.pend === 0, JSON.stringify(q2));
    // Q3: un envío que no pasó por _onStatus (sin estado «sent» visto): enviados 3, por camino 2 → el resumen lo dice
    const m3 = msg('m_q3_000003', 'c3'); H('msg', 'c3', m3);
    const txt = us.usageSummaryText(key) || '';
    const q3 = dlNum();
    ok('Q3_suma_por_camino', q3.s === q3.n || /sin camino apuntado: ?\d/.test(txt), JSON.stringify(q3) + ' ' + txt.split('\n').filter((l) => /salieron|enviados/.test(l)).join(' | '));
    // Q4: 3 chats con actividad (c1, c2, c3), 2 contactos → «de 2 contactos» es falso
    const q4 = /chats con actividad: (\d+) de (\d+)/.exec(txt);
    ok('Q4_denominador_chats', !!q4 && +q4[1] <= +q4[2], (txt.match(/chats con actividad[^\n]*/) || [''])[0]);
  } catch (e) { fallos.push('error ' + String(e && e.stack || e).slice(0, 400)); }
  console.log = ol; global.setInterval = realSI;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('DIAGCUADRE ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
