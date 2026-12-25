// F-142 (dueño 24-12: «pendientes 1 (el más viejo 18 h)» con un chat donde TODO tiene ✓✓). Causa: lo que la sincronía reenvía va «callado»
// (bleInterface._quietOut) y diag_state._onStatus soltaba el aviso de estado de todo lo callado: la ✓✓ de un mensaje reenviado no cerraba
// nunca su cuenta. Y, aprobado por el dueño, las reacciones y demás acciones ocultas van en su propia línea, sin mezclarse con los mensajes.
//  O1  sale un texto, la sincronía lo reenvía callado y llega su ✓✓ → ni pendiente ni ⚠, ✓✓ 1;
//  O2  una reacción no cuenta como mensaje; sale en su línea, pendiente hasta su ✓✓;
//  O3  lo abierto se cuadra con el almacén: ya tenía ✓✓ → se cierra; borrado → se cierra; era una acción oculta → pasa a su línea;
//  O4  uno pendiente de verdad sigue saliendo, con su id, su tipo y lo que dice el almacén;
//  O5  el resumen del día lleva las ocultas aparte y no cambian lo que llegó de los mensajes.
// Uso: node cuadreocultos.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'cuadreocultos' }, fallos = [];
  const ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + ' ' + String(info || '').slice(0, 500)); };
  const noop = () => {}, mem = {}, L = {};
  global.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  global.window = global;
  window.addEventListener = (n, f) => { (L[n] = L[n] || []).push(f); }; window.removeEventListener = noop; window.dispatchEvent = noop;
  global.CustomEvent = global.CustomEvent || function CE(n, o) { this.type = n; this.detail = o && o.detail; };
  global.document = global.document || { visibilityState: 'visible', addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop }) };
  const realSI = global.setInterval; global.setInterval = () => 0;
  const ol = console.log; console.log = noop;
  try {
    const C = await importSrc('ui/diag_cuadre.js'), ds = await importSrc('ui/diag_state.js'), us = await importSrc('ui/usage_stats.js');
    const nx = 'nxaaaa1111', nz = 'nxbbbb2222', dest = new Map(), quiet = new Set();
    window.bleInterface = { _quietOut: quiet, _msgDest: dest, linkOf: () => 'bluetooth' };
    const st = (id, s, a) => { dest.set(id, a || nx); (L['nexo:ble:ackStatus'] || []).forEach((f) => f({ detail: { msgId: id, status: s } })); };
    if (!(L['nexo:ble:ackStatus'] || []).length) ds.diagStateInit();
    C._cuadreReset();
    const lin = (a) => { const x = C.cuadreLines().lines.filter((l) => l.indexOf(a) >= 0).join('\n'); return { todo: x, msj: x.split('\n')[0] || '', oc: x.split('\n').filter((l) => /ocultas/.test(l)).join() }; };
    // O1
    st('msg_uno', 'sent'); quiet.add('msg_uno'); st('msg_uno', 'sending'); st('msg_uno', 'delivered');
    let l = lin(nx); ok('O1', /salieron 1 · ✓✓ 1/.test(l.msj) && !/pendientes/.test(l.todo), l.todo);
    // O2
    quiet.add('msg_react'); st('msg_react', 'sent');
    l = lin(nx); ok('O2_aparte', /salieron 1 · ✓✓ 1/.test(l.msj) && !/pendientes/.test(l.msj) && /salieron 1 · ✓✓ 0 · pendientes 1/.test(l.oc), l.todo);
    st('msg_react', 'delivered'); l = lin(nx); ok('O2_cierra', /salieron 1 · ✓✓ 1/.test(l.oc) && !/pendientes/.test(l.oc), l.todo);
    // O3 y O4: cuatro abiertos de hace 18 h, tras reabrir la app
    const h = Date.now() - 18 * 3600000, S = window.__nexoCuadre ? window.__nexoCuadre.state() : null;
    ['m_llego', 'm_borrado', 'm_oculto', 'm_de_verdad'].forEach((id) => { st(id, 'sent', nz); if (S && S.open[id]) S.open[id][1] = h; });
    window.vaultLoadMessages = async (a) => (a === nz ? [{ msgId: 'm_llego', _own: true, status: 'read', text: 'x' }, { msgId: 'm_oculto', _own: true, hidden: true, status: 'pending', text: 'x' }, { msgId: 'm_de_verdad', _own: true, status: 'pending', text: 'x' }] : []);
    await window.NEXO_cuadreCuadrar();
    l = lin(nz);
    ok('O3', !!S && /✓✓ 1/.test(l.msj) && /pendientes 1 \(el más viejo 18 h\)/.test(l.msj) && /pendientes 1/.test(l.oc), l.todo);
    ok('O4', /e_verdad/.test(l.todo) && /texto/.test(l.todo) && /almacén: pendiente/.test(l.todo) && !/m_llego|_borrado/.test(l.todo), l.todo);
    // O5
    const H = window.__nexoUsage.hook, t = Date.now();
    H('msg', nx, { msgId: 'v1', _own: true, timestamp: t, status: 'sent', text: 'hola' });
    const m2 = { msgId: 'v2', _own: true, hidden: true, timestamp: t, status: 'sent', text: 'r' }; H('msg', nx, m2); m2.status = 'delivered'; H('status', nx, m2, 'sent');
    const txt = us.usageSummaryText(window.__nexoUsage.key()) || '';
    ok('O5', /^llegó el 0 % de lo mandado$/m.test(txt) && /acciones ocultas[^\n]*llegó el 100 %/.test(txt), txt.slice(0, 400)); // (F-92: en porcentaje)
  } catch (e) { fallos.push('error ' + String((e && e.stack) || e).slice(0, 400)); }
  console.log = ol; global.setInterval = realSI;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('CUADREOCULTOS ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
