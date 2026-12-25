// F-150: la regla del internet prestado recíproco de la app (src/net/gw_recip.js) contra los vectores compartidos con el nativo
// (tests/vectores/gw_recip.json, GwRecipTest). Si se cambia una sin la otra, falla una de las dos.
// Uso: node gwrecipvec.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc } = require('./srcmod');
const fin = (o) => { console.log('GWRECIPVEC ' + JSON.stringify(Object.assign({ prueba: 'gwrecipvec' }, o))); process.exit(o.resultado === 'OK' ? 0 : 1); };
(async () => {
  const m = await importSrc('net/gw_recip.js');
  const v = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vectores', 'gw_recip.json'), 'utf8'));
  const malos = [];
  let pasos = 0;
  for (const k of ['FALLAS', 'VENTANA_DIAS', 'SEMANAS_MAX', 'BYTES_DIA', 'LEVANTA_DIAS', 'NUEVA_DIAS']) if (m.GW_RECIP[k] !== v[k]) malos.push({ n: k, dio: m.GW_RECIP[k], toca: v[k] });
  for (const c of v.casos) {
    let r = new m.GwRecip('');
    c.pasos.forEach((p, i) => {
      pasos++;
      const [op, ...a] = p;
      if (op === 'guarda') { r = new m.GwRecip(r.texto()); return; }
      if (op === 'bt' || op === 'presto' || op === 'visto' || op === 'nace' || op === 'fija' || op === 'soy') { r[op](...a); return; }
      const toca = a.pop();
      const dio = r[op](...a);
      if (dio !== toca) malos.push({ n: c.n, paso: i, op: p, dio });
    });
  }
  // Lo guardado roto o de otra versión no tumba nada: empieza de cero.
  for (const t of ['{', 'null', '[]', '{"f":"x","h":{},"s":-3}', undefined]) { const r = new m.GwRecip(t); if (r.recortado(100) || r.semanas() !== 0) malos.push({ n: 'guardado roto', t }); }
  fin({ casos: v.casos.length, pasos, malos, resultado: malos.length ? 'FALLO' : 'OK' });
})().catch((e) => fin({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 300) }));
