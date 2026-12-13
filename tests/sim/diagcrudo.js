// D1b (plan de diagnóstico 13-12 §3; revisora 13-12): el pedido del desarrollador (crudo) manda el texto COMPLETO hasta 40 KB.
//   C1 sin crudo, un registro de ~80 KB sale en ≤ 16 KB; C2 con crudo sale > 30 KB y ≤ 40 KB, con ESTADO arriba, lo más reciente del
//      registro y el aviso de recorte; C3 un registro chico con crudo va entero; C4 autodiag pasa `crudo` a armarDiag.
// Uso: node diagcrudo.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const { armarDiag, TOPE_NORMAL, TOPE_CRUDO } = await importSrc('core/diag/compose.js');
  const r = { prueba: 'diagcrudo' };
  const reg = (n) => ['NEXO diagnóstico 2026-12-13T10:00:00.000Z', 'NEXO ID: nx1n36c283', 'Build: 3330', '===== ESTADO =====', 'Zona horaria: UTC-06:00', '',
    '===== SESIÓN ACTUAL (últimos 30 min) ====='].concat(Array.from({ length: n }, (_, i) => '03:10:00.000 [NET] línea de registro número ' + i + ' con algo de texto')).join('\n');
  const o = { kind: 'par:pedido_crudo', info: 'pedido por nx0abcde12', build: '3330', iso: '2026-12-13T10:00:00.000Z', par: true };
  const big = reg(1500), n = armarDiag(big, o), c = armarDiag(big, Object.assign({}, o, { crudo: true })), chico = reg(20), cc = armarDiag(chico, Object.assign({}, o, { crudo: true }));
  r.tam = { original: big.length, normal: n.length, crudo: c.length };
  r.C1_normal = big.length > 70000 && n.length <= TOPE_NORMAL;
  r.C2_crudo = c.length > 30000 && c.length <= TOPE_CRUDO && /===== ESTADO/.test(c) && /recortado: se manda lo más reciente/.test(c) && /número 1499 con/.test(c);
  r.C3_chico_entero = cc.endsWith(chico) && cc.length <= TOPE_CRUDO;
  const ad = fs.readFileSync(path.join(buildDir, 'src/ui/autodiag.js'), 'utf8');
  r.C4_conectado = /crudo: !!crudo/.test(ad) && /function _compose\(kind, info, full, firma, crudo\)/.test(ad);
  const ok = ['C1_normal', 'C2_crudo', 'C3_chico_entero', 'C4_conectado'].every((k) => r[k]);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DIAGCRUDO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DIAGCRUDO ' + JSON.stringify({ prueba: 'diagcrudo', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
