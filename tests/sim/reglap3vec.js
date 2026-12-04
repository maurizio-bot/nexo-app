// P3: la regla común de la app (calidad_live.reglaP3) contra los vectores compartidos con el nativo (tests/vectores/regla_p3.json,
// EstReglaTest). Si se cambia una sin la otra, falla una de las dos.
// Uso: node reglap3vec.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const { reglaP3 } = await importSrc('ui/calidad_live.js');
  const v = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vectores', 'regla_p3.json'), 'utf8'));
  const est = (e) => (e ? Object.assign({ v: 1, i: 'd', t: Date.now() }, e) : null);
  const malos = [];
  for (const c of v.casos) {
    const r = reglaP3(est(c.mio), est(c.suyo), { netOk: c.netOk, enlace: c.enlace });
    if (r.pedirBt !== c.pedirBt || r.wd !== c.wd) malos.push({ n: c.n, pedirBt: r.pedirBt, wd: r.wd });
  }
  const out = { prueba: 'reglap3vec', casos: v.casos.length, malos, resultado: malos.length ? 'FALLO' : 'OK' };
  console.log('REGLAP3VEC ' + JSON.stringify(out));
  process.exit(malos.length ? 1 : 0);
})().catch((e) => { console.log('REGLAP3VEC ' + JSON.stringify({ prueba: 'reglap3vec', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 300) })); process.exit(1); });
