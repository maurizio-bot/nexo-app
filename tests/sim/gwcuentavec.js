// F-178: la cuenta del internet prestado parejo en archivos (src/net/gw_cuenta.js) contra los vectores compartidos con el nativo
// (tests/vectores/gw_cuenta.json, GwCuentaTest). Si se cambia una sin la otra, falla una de las dos.
// Uso: node gwcuentavec.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc } = require('./srcmod');
const fin = (o) => { console.log('GWCUENTAVEC ' + JSON.stringify(Object.assign({ prueba: 'gwcuentavec' }, o))); process.exit(o.resultado === 'OK' ? 0 : 1); };
(async () => {
  const m = await importSrc('net/gw_cuenta.js'), v = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vectores', 'gw_cuenta.json'), 'utf8')), malos = [];
  let pasos = 0;
  for (const k of ['REGALO', 'FAVOR_MAX', 'DATOS_MES', 'BOLSA_DIA', 'ABIERTOS']) if (m.GW_CUENTA[k] !== v[k]) malos.push({ n: k, dio: m.GW_CUENTA[k], toca: v[k] });
  for (const c of v.casos) {
    let r = new m.GwCuenta('');
    c.pasos.forEach((p, i) => {
      pasos++;
      const [op, ...a] = p;
      if (op === 'guarda') { r = new m.GwCuenta(r.texto()); return; }
      if (['mes', 'cierra', 'quedan', 'presta'].includes(op)) { r[op](...a); return; }
      const toca = a.pop(), dio = r[op](...a);
      if (dio !== toca) malos.push({ n: c.n, paso: i, op: p, dio });
    });
  }
  for (const t of ['{', 'null', '[]', '{"g":"x","f":-3,"a":[1,["x"],[2,3]]}', undefined]) if (new m.GwCuenta(t).tiene() !== v.REGALO) malos.push({ n: 'guardado roto', t });
  fin({ casos: v.casos.length, pasos, malos, resultado: malos.length ? 'FALLO' : 'OK' });
})().catch((e) => fin({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 300) }));
