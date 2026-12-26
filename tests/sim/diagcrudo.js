// F-92, B10 (24-12): el pedido del diagnóstico COMPLETO (40 KB) se quitó: nunca pudo funcionar (faltaba la pregunta al probador).
//   C1 un registro de ~80 KB sale en ≤ 16 KB; C2/C3 pidiéndolo (crudo) sale lo mismo, grande o chico; C4 autodiag ni lo pide ni lo atiende.
//   C5–C7 (26-12): con una anomalía vieja en el registro, el crudo lleva TAMBIÉN las últimas líneas (lo de justo antes del síntoma), sin perder
//   la línea de la anomalía y sin que el diagnóstico crezca. Antes, un error de hacía rato dejaba fuera lo que se quería ver.
// Uso: node diagcrudo.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const { armarDiag, TOPE_NORMAL } = await importSrc('core/diag/compose.js');
  const r = { prueba: 'diagcrudo' };
  const reg = (n) => ['NEXO diagnóstico 2026-12-13T10:00:00.000Z', 'NEXO ID: nx1n36c283', 'Build: 3330', '===== ESTADO =====', 'Zona horaria: UTC-06:00', '',
    '===== SESIÓN ACTUAL (últimos 30 min) ====='].concat(Array.from({ length: n }, (_, i) => '03:10:00.000 [NET] línea de registro número ' + i + ' con algo de texto')).join('\n');
  const o = { kind: 'par:pedido_crudo', info: 'pedido por nx0abcde12', build: '3330', iso: '2026-12-13T10:00:00.000Z', par: true };
  const big = reg(1500), n = armarDiag(big, o), c = armarDiag(big, Object.assign({}, o, { crudo: true })), chico = reg(20), cc = armarDiag(chico, Object.assign({}, o, { crudo: true }));
  r.tam = { original: big.length, normal: n.length, pidiendolo: c.length };
  r.C1_normal = big.length > 70000 && n.length <= TOPE_NORMAL;
  r.C2_pedirlo_no_cambia = c === n;
  r.C3_chico = cc === armarDiag(chico, o);
  const ad = fs.readFileSync(path.join(buildDir, 'src/ui/autodiag.js'), 'utf8');
  r.C4_nadie_lo_pide = !/crudo: 1|k\.crudo|_crudoConsentido/.test(ad);
  const linea = (i, x) => '03:10:00.000 [NET] línea de registro número ' + i + ' ' + x, malas = { v2: '03:10:00.123 ANOM tipo=lento ctc=…ab12', error: '[ERROR] algo falló' };
  r.C5_lo_ultimo_va = r.C6_la_anomalia_sigue = r.C7_no_crece = true; r.crudo = {};
  for (const m of Object.keys(malas)) for (const largo of [0, 90, 400]) for (const total of [130, 900]) {
    const L = Array.from({ length: total }, (_, i) => linea(i, 'x'.repeat(largo))); L[45] = malas[m];
    const cab = reg(0) + '\n', sint = { kind: 'zombi', info: 'prueba', build: '3330', iso: '2026-12-13T10:00:00.000Z' };
    const crudo = (t) => t.slice(t.indexOf('===== SESIÓN ACTUAL')), v = m === 'v2' ? 20 : 40, t = crudo(armarDiag(cab + L.join('\n'), sint)), k = m + '/' + largo + '/' + total;
    // lo de antes: solo la ventana de la anomalía, con el mismo tope de 6.000
    const ventana = Math.min(6000, L.slice(45 - v, 46 + v).join('\n').length + 2), cuerpo = t.slice(t.indexOf('\n') + 1).length; r.crudo[k] = [ventana, cuerpo];
    if (!t.includes('número ' + (total - 1) + ' ')) r.C5_lo_ultimo_va = false;
    if (!t.includes(malas[m])) r.C6_la_anomalia_sigue = false;
    if (cuerpo > ventana + 1) r.C7_no_crece = false;
  }
  const ok = ['C1_normal', 'C2_pedirlo_no_cambia', 'C3_chico', 'C4_nadie_lo_pide', 'C5_lo_ultimo_va', 'C6_la_anomalia_sigue', 'C7_no_crece'].every((k) => r[k]);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DIAGCRUDO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DIAGCRUDO ' + JSON.stringify({ prueba: 'diagcrudo', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
