// F-92, B10 (24-12): el pedido del diagnóstico COMPLETO (40 KB) se quitó: nunca pudo funcionar (faltaba la pregunta al probador).
//   C1 un registro de ~80 KB sale en ≤ 16 KB; C2/C3 pidiéndolo (crudo) sale lo mismo, grande o chico; C4 autodiag ni lo pide ni lo atiende.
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
  const ok = ['C1_normal', 'C2_pedirlo_no_cambia', 'C3_chico', 'C4_nadie_lo_pide'].every((k) => r[k]);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DIAGCRUDO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DIAGCRUDO ' + JSON.stringify({ prueba: 'diagcrudo', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
