// Fase 2 de Bluetooth, paso 3: el gemelo del simulador del tope de enlaces (tests/sim/link_cap.js: 6 enlaces, 4 por cercanía, a quién
// se desaloja y el repaso) da lo que dicen los vectores comunes con el nativo (tests/vectores/link_cap.json, con todos los casos de
// enlacestope.js; LinkCapTest.kt prueba LinkCap.kt con el mismo archivo), y sus constantes y prioridades son las del Kotlin.
// CONTRAPRUEBA: un tope que no respeta los enlaces recién abiertos falla.
'use strict';
const fs = require('fs');
const path = require('path');
const V = require('../vectores/link_cap.json');
const Cap = require('./link_cap.js');

// comparar sin depender del orden de los campos
const orden = (x) => (Array.isArray(x) ? x.map(orden) : x && typeof x === 'object' ? Object.keys(x).sort().reduce((o, k) => { o[k] = orden(x[k]); return o; }, {}) : x);
const igual = (a, b) => JSON.stringify(orden(a)) === JSON.stringify(orden(b));

function run(C) {
  const fallos = [];
  for (const caso of V.casos) {
    const antes = JSON.stringify(caso.enlaces);
    caso.pasos.forEach((p, i) => {
      const donde = caso.nombre.slice(0, 50) + ' #' + (i + 1) + ' ' + p.op;
      let got;
      if (p.op === 'plan') got = C.plan(caso.enlaces, p.want, p.opts);
      else if (p.op === 'trim') got = C.trim(caso.enlaces, p.now, p.opts);
      else if (p.op === 'link') { const l = C.link(...p.args); got = { fresh: l.fresh, lastAt: l.lastAt }; }
      else if (p.op === 'prio') got = C.prio(...p.args);
      else if (p.op === 'trimDue') got = C.trimDue(...p.args);
      else { fallos.push(donde + ': operación desconocida en los vectores'); return; }
      if (!igual(got, p.sale)) fallos.push(donde + ': sale ' + JSON.stringify(got) + ', esperado ' + JSON.stringify(p.sale));
    });
    if (JSON.stringify(caso.enlaces) !== antes) fallos.push(caso.nombre.slice(0, 50) + ': decidir cambió la lista de enlaces');
  }
  return fallos;
}

const fallos = run(Cap);

// las constantes y las prioridades: el archivo de vectores, el Kotlin y el gemelo dicen lo mismo
const dir = path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/');
const num = (txt, k) => { const m = txt.match(new RegExp('const val ' + k + ' = ([0-9_]+)L?')); return m ? Number(m[1].replace(/_/g, '')) : null; };
const conf = fs.readFileSync(dir + 'LinkConf.kt', 'utf8'), cap = fs.readFileSync(dir + 'LinkCap.kt', 'utf8');
const conf_igual = Object.keys(Cap.CONF).every((k) => k in V.conf) && Object.keys(V.conf).every((k) => num(conf, k) === V.conf[k] && Cap.CONF[k] === V.conf[k])
  && Object.keys(Cap.PRIO).every((k) => k in V.prio) && Object.keys(V.prio).every((k) => num(cap, k) === V.prio[k] && Cap.PRIO[k] === V.prio[k]);

// contraprueba: un tope que no mira si el enlace está recién abierto (desalojaría a uno que aún se está identificando)
const SinRecientes = Object.assign({}, Cap, {
  plan: (links, want, opts) => Cap.plan(links.map((l) => Object.assign({}, l, { fresh: false })), want, opts),
  trim: (links, now, opts) => Cap.trim(links.map((l) => Object.assign({}, l, { fresh: false })), now, opts),
});
const contra = run(SinRecientes);

// el JSON de los vectores es lo que sale de su fuente (tests/vectores/link_cap.gen.cjs): no se cambió uno sin el otro
const vectores_al_dia = JSON.stringify(require('../vectores/link_cap.gen.cjs')) === JSON.stringify(V);

const R = { casos: V.casos.length, pasos: V.casos.reduce((n, c) => n + c.pasos.length, 0), fallos, conf_igual, vectores_al_dia, contraprueba_falla: contra.length > 0 };
console.log('LINKCAPVEC ' + JSON.stringify(R));
process.exit(fallos.length || !conf_igual || !vectores_al_dia || !contra.length ? 1 : 0);
