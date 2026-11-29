// Fase 2 de Bluetooth, paso 1: el gemelo del simulador de la máquina del enlace por contacto (tests/sim/link_fsm.js) da lo que dicen
// los vectores comunes con el nativo (tests/vectores/link_fsm.json; LinkFsmTest.kt prueba LinkFsm.kt con el mismo archivo), y sus
// constantes son las de LinkConf.kt. CONTRAPRUEBA: con la clave cruda (sin normalizar la dirección) el último caso falla.
'use strict';
const fs = require('fs');
const path = require('path');
const V = require('../vectores/link_fsm.json');
const { LinkFsm, CONF } = require('./link_fsm.js');

function run(Fsm) {
  const fallos = [];
  for (const caso of V.casos) {
    const f = new Fsm(caso.my);
    caso.pasos.forEach((p, i) => {
      const [name, ...args] = p.ev;
      const out = f[name](...(name === 'setMy' ? args.slice(0, 1) : args)).map((a) => a.nx);
      const donde = caso.nombre.slice(0, 50) + ' #' + (i + 1) + ' ' + name;
      if (JSON.stringify(out) !== JSON.stringify(p.emit)) fallos.push(donde + ': avisa ' + JSON.stringify(out) + ', esperado ' + JSON.stringify(p.emit));
      const now = p.at != null ? p.at : args[args.length - 1];
      for (const nx of Object.keys(p.snap || {})) {
        const s = f.snap(nx, now);
        s.all = s.all.join(',');
        for (const k of Object.keys(p.snap[nx])) if (JSON.stringify(s[k]) !== JSON.stringify(p.snap[nx][k])) fallos.push(donde + ': ' + nx + '.' + k + ' = ' + JSON.stringify(s[k]) + ', esperado ' + JSON.stringify(p.snap[nx][k]));
      }
    });
  }
  return fallos;
}

const fallos = run(LinkFsm);
// las constantes: el archivo de vectores y LinkConf.kt dicen lo mismo que el gemelo
const kt = fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/LinkConf.kt'), 'utf8');
const conf_igual = Object.keys(V.conf).every((k) => {
  const m = kt.match(new RegExp('const val ' + k + ' = ([0-9_]+)L?'));
  return m && Number(m[1].replace(/_/g, '')) === V.conf[k] && CONF[k] === V.conf[k];
});
// contraprueba: una máquina que NO normaliza la dirección al buscar el enlace
class SinNorm extends LinkFsm { subscribed(role, mac, on, now) { const l = this.links.get((role === 's' ? 's:' : 'c:') + mac); if (!l || !l.connected) return []; return super.subscribed(role, mac, on, now); } }
const contra = run(SinNorm);

const R = { casos: V.casos.length, pasos: V.casos.reduce((n, c) => n + c.pasos.length, 0), fallos, conf_igual, contraprueba_falla: contra.length > 0 };
console.log('LINKVEC ' + JSON.stringify(R));
process.exit(fallos.length || !conf_igual || !contra.length ? 1 : 0);
