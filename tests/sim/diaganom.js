// D1 resto (DIAGNOSTICO.md §2.3 y §2.5; diseño 13-12 08:32, revisora de acuerdo con 2 notas; PENDIENTE del APROBADO del coordinador):
//   T1 flujoT: UNA línea al cerrar el flujo, «HH:MM:SS.mmm T flujo=conn id=<8> total=<ms> scan=… hallado=… conectar=… enlace=… kx=…»
//      (ms por etapa, en el orden del flujo; las etapas que no llegaron no salen y el flujo cerrado a medias lleva fin=<etapa>);
//   T2 lento: un flujo sobre su umbral (constantes en foco.js, FOCO.lento) da además «ANOM tipo=lento flujo=conn etapa=<la más larga>»;
//   A1 anomalías puras sobre los hechos: bucle (≥ 4 ENL± del mismo camino y contacto en 2 min), noack (> 30 s sin confirmación con
//      camino arriba), dup (recibido duplicado), hueco (> 20 s sin ningún camino con mensajes en cola);
//   A2 tope: 1 ANOM por tipo y contacto cada 5 min (dup o bucle no llenan la capa de eventos);
//   A3 la capa de eventos del diagnóstico lleva T y ANOM y, por cada ANOM, ±20 líneas del crudo alrededor (y las últimas del registro, sin crecer).
// Contraprueba: el código de antes no tiene flujoT ni anomalias → FALLO.
// Uso: node diaganom.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'diaganom' };
  const dv = await importSrc('core/ruta/diag_v2.js');
  const { FOCO } = await importSrc('core/diag/foco.js');
  const t = Date.UTC(2026, 11, 13, 17, 30, 0, 250);
  const fn = (k) => typeof dv[k] === 'function';
  r.api = ['flujoT', 'anomalias'].filter(fn).join(',');
  // T1
  if (fn('flujoT')) {
    const et = [['scan', t - 9000], ['hallado', t - 7000], ['conectar', t - 6500], ['enlace', t - 4000], ['kx', t - 1000], ['listo', t]];
    const l = dv.flujoT('conn', 'f1797156573793abcdefgh', et, t);
    r.T1_linea = l && l.lineas && l.lineas[0];
    r.T1 = r.T1_linea === '11:30:00.250 T flujo=conn id=abcdefgh total=9000 hallado=2000 conectar=500 enlace=2500 kx=3000 listo=1000';
    const mitad = dv.flujoT('conn', 'f2', [['scan', t - 3000], ['hallado', t - 2000]], t, 'conectar');
    r.T1_mitad = mitad && mitad.lineas && mitad.lineas[0];
    r.T1 = r.T1 && /T flujo=conn id=f2 total=3000 hallado=1000 fin=conectar$/.test(r.T1_mitad || '');
    // T2: umbral de foco.js
    const um = FOCO && FOCO.lento && FOCO.lento.conn;
    const lento = dv.flujoT('conn', 'f3', [['scan', t - (um || 1) - 5000], ['hallado', t - 5000], ['listo', t]], t);
    r.T2 = typeof um === 'number' && lento.lineas.length === 2 && /ANOM ctc=|ANOM tipo=lento flujo=conn etapa=hallado/.test(lento.lineas[1]);
  }
  // A1/A2
  if (fn('anomalias')) {
    const st = {}, nx = 'nx0abcde12';
    const enl = (ms, s) => ({ tipo: 'ENL', nx, cam: 'BT', up: s, ms });
    let out = [];
    [0, 20e3, 40e3, 60e3, 80e3].forEach((d, i) => { out = out.concat(dv.anomalias(st, enl(t + d, i % 2 === 0), t + d)); });
    r.A1_bucle = out.filter((l) => /ANOM .*tipo=bucle/.test(l)).length;
    const noack = dv.anomalias(st, { tipo: 'NOACK', nx, id: 'm1', esperaMs: 31000, camino: 'WL', ms: t + 90e3 }, t + 90e3);
    const dup = dv.anomalias(st, { tipo: 'DUP', nx, id: 'm2', ms: t + 91e3 }, t + 91e3);
    const hueco = dv.anomalias(st, { tipo: 'HUECO', nx, sinCaminoMs: 21000, cola: 2, ms: t + 92e3 }, t + 92e3);
    r.A1 = r.A1_bucle === 1 && noack.length === 1 && /tipo=noack/.test(noack[0]) && dup.length === 1 && /tipo=dup/.test(dup[0]) && hueco.length === 1 && /tipo=hueco/.test(hueco[0]);
    const dup2 = dv.anomalias(st, { tipo: 'DUP', nx, id: 'm3', ms: t + 120e3 }, t + 120e3); // < 5 min: no sale
    const dup3 = dv.anomalias(st, { tipo: 'DUP', nx, id: 'm4', ms: t + 91e3 + 301e3 }, t + 91e3 + 301e3); // > 5 min: sí
    r.A2 = dup2.length === 0 && dup3.length === 1;
  }
  // A3: la capa de eventos lleva T y ANOM, y el crudo ±20 líneas alrededor de cada ANOM
  const { armarDiag } = await importSrc('core/diag/compose.js');
  const crudo = []; for (let i = 0; i < 60; i++) crudo.push('11:29:' + String(i).padStart(2, '0') + '.000 [BLE] línea ' + i);
  crudo.splice(30, 0, '11:29:30.500 [DIAG] 11:29:30.500 ANOM ctc=…de12 tipo=bucle cam=BT n=4');
  crudo.push('11:30:00.250 [DIAG] 11:30:00.250 T flujo=conn id=abcdefgh total=9000');
  const full = ['NEXO diagnóstico x', 'NEXO ID: nx1n36c283', 'Build: 3333', '', '===== SESIÓN ACTUAL (últimos 30 min) ====='].concat(crudo).join('\n');
  const d = armarDiag(full, { kind: 'zombi', build: '3333' });
  r.A3 = /EVENTOS v2[\s\S]*ANOM ctc=…de12 tipo=bucle[\s\S]*T flujo=conn/.test(d);
  // ventana que llega al final del registro: las ±20 enteras. Con más registro después (26-12): lo último va también, en el sitio de las líneas más
  // viejas de la ventana (el diagnóstico no crece); la anomalía y lo que la rodea de cerca se quedan
  const hasta50 = armarDiag(full.split('\n').slice(0, 5 + 51).join('\n'), { kind: 'zombi', build: '3333' }), cr = d.slice(d.indexOf('===== SESIÓN ACTUAL')), crAntes = hasta50.slice(hasta50.indexOf('===== SESIÓN ACTUAL'));
  r.A3_mas_menos_20 = /línea 10\b/.test(hasta50) && /línea 49\b/.test(hasta50);
  r.A3_y_lo_ultimo = /ANOM ctc=…de12/.test(cr) && /línea 29\b/.test(cr) && /línea 30\b/.test(cr) && /línea 59\b/.test(cr) && cr.length <= crAntes.length + 2;
  const ok = !!(r.T1 && r.T2 && r.A1 && r.A2 && r.A3 && r.A3_mas_menos_20 && r.A3_y_lo_ultimo);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DIAGANOM ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DIAGANOM ' + JSON.stringify({ prueba: 'diaganom', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
