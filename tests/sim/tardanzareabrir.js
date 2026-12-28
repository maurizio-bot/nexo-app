// F-245 (diagnóstico 27-12, APK 3964): «texto hasta ✓✓: Wi-Fi máx 2798,4 s» y, el mismo día y en el mismo teléfono, la entrega por camino decía
// 12,2 s de máximo por Wi-Fi. Los dos libros miran los mismos cuatro textos; la diferencia es uno que esperaba su ✓✓ con la app CERRADA: la
// entrega por camino lo aparta («con la app dormida»), y el cuadre contaba las horas cerrada como tardanza de la red.
//  T1  sale un texto, Android mata la app, 46 min después se abre y llega su ✓✓: cuenta como llegado y NO como tardanza;
//  T2  con la app abierta todo el rato, 46 min sin ✓✓ sí se apuntan: lo que de verdad tarda se sigue viendo.
// Uso: node tardanzareabrir.js [dir_build]
'use strict';
const path = require('path');
const S = require('./sim_base');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const MIN46 = 46 * 60000;
(async () => {
  const r = { prueba: 'tardanzareabrir' }, fallos = [];
  const ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + ' ' + String(info || '').slice(0, 400)); };
  const w = await S.mundo(buildDir);
  const espera = async (fn, ms) => (await w.waitFor(fn, ms)) !== null; // (0 s también es que llegó)
  const doce = new Date(); doce.setHours(12, 0, 0, 0); w.reloj.saltar((doce.getTime() - Date.now() + 86400000) % 86400000); // a mediodía: 46 min no cambian de día
  try {
    const { A, B, llaves } = await w.pareja(); ok('pareja', llaves !== null);
    const fila = () => { const c = (A.win.__nexoCuadre.state().c || {})[B.id] || {}; return { ok: c.ok || 0, tv: JSON.parse(JSON.stringify(c.tv || {})) }; };
    const lentos = (f) => Object.values(f.tv).reduce((n, e) => n + e[3], 0);
    const abiertos = () => Object.keys(A.win.__nexoCuadre.state().open).length;
    const manda = async (t) => { await w.openChatWith(A, ['B', 'A']); w.sendText(A, t); const s = await espera(() => abiertos() === 1, 8000); await w.closeChat(A); return s; };
    ok('vacio', await espera(() => abiertos() === 0, 10000), abiertos());
    // T1
    let f0 = fila(); w.offline(B);
    ok('T1_sale', await manda('uno'));
    ok('T1_guardado', await espera(() => Object.keys(JSON.parse(A.win.localStorage.getItem('nexo_cuadre') || '{}').open || {}).length === 1, 10000));
    w.cerrar(A); w.reloj.saltar(MIN46); await w.boot(A);
    ok('T1_sigue_abierto', abiertos() === 1, abiertos());
    w.online(B);
    ok('T1_llega', await espera(() => fila().ok === f0.ok + 1, 60000), JSON.stringify(fila()));
    ok('T1_no_es_tardanza', lentos(fila()) === lentos(f0), JSON.stringify(fila().tv));
    // T2
    f0 = fila(); w.offline(B);
    ok('T2_sale', await manda('dos'));
    w.reloj.saltar(MIN46); w.online(B);
    ok('T2_llega', await espera(() => fila().ok === f0.ok + 1, 60000), JSON.stringify(fila()));
    ok('T2_si_es_tardanza', lentos(fila()) === lentos(f0) + 1, JSON.stringify(fila().tv));
  } catch (e) { fallos.push('error ' + String((e && e.stack) || e).slice(0, 400)); }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('TARDANZAREABRIR ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
