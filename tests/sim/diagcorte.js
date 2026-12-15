// S6 cond. 4 (validador 13-12): lo escrito por builds anteriores al primer arranque de la build S6 no sale en ningún diagnóstico.
//   K1 una línea nativa vieja «[KX] … Pedro Gómez» (no contacto) de antes del corte no aparece; K2 las de después sí, con su
//   continuación sin hora; K3 cambio de año (una línea de 12-31 vista el 01-01 es de ayer, no del futuro); K4 diag.js lo conecta y no
//   usa la SESIÓN ANTERIOR del arranque del corte.
// Uso: node diagcorte.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const { nativeDesde } = await importSrc('ui/diag_native.js');
  const r = { prueba: 'diagcorte' };
  const ahora = new Date(2026, 11, 15, 10, 0, 0).getTime(), corte = new Date(2026, 11, 15, 9, 0, 0).getTime();
  const log = ['12-15 08:59:00.100 [INFO][KX] intercambio con Pedro Gómez', '  sigue la línea vieja', '12-15 09:00:01.000 [INFO][NET] red nueva', '  continuación nueva'].join('\n');
  const o = nativeDesde(log, corte, ahora);
  r.K1_vieja_fuera = !/Pedro|sigue la línea vieja/.test(o);
  r.K2_nueva_dentro = /red nueva/.test(o) && /continuación nueva/.test(o);
  const a2 = new Date(2027, 0, 1, 0, 5, 0).getTime(), c2 = new Date(2026, 11, 31, 23, 0, 0).getTime();
  r.K3_cambio_de_anio = nativeDesde('12-31 23:30:00.000 [INFO] ayer\n12-31 22:00:00.000 [INFO] antes', c2, a2) === '12-31 23:30:00.000 [INFO] ayer';
  const d = fs.readFileSync(path.join(buildDir, 'src', 'ui', 'diag.js'), 'utf8');
  r.K4_conectado = /nativeDiagText\(nativeDesde\(_nativeLog, _diagCorte\)\)/.test(d) && /_diagPrevVieja \? '' : _lastHourText/.test(d);
  const ok = ['K1_vieja_fuera', 'K2_nueva_dentro', 'K3_cambio_de_anio', 'K4_conectado'].every((k) => r[k]);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DIAGCORTE ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DIAGCORTE ' + JSON.stringify({ prueba: 'diagcorte', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
