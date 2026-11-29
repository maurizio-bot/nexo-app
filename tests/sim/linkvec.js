// Fase 2 de Bluetooth: los gemelos del simulador de la máquina del enlace por contacto (tests/sim/link_fsm.js) y de la prueba de vida
// (tests/sim/link_lp.js) dan lo que dicen los vectores comunes con el nativo (tests/vectores/link_fsm.json y link_lp.json; LinkFsmTest.kt
// y LinkLpTest.kt prueban el Kotlin con los mismos archivos), y sus constantes son las de LinkConf.kt.
// CONTRAPRUEBAS (los vectores fallan si se quita la regla): sin normalizar la dirección; sin la regla del reloj que salta (3340: un
// plazo vencido con retraso contaría como «sin respuesta»); dando por listo un enlace de contacto sin verificar (como el paso 1); y
// una prueba de vida que no mira la firma.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const V = require('../vectores/link_fsm.json');
const VL = require('../vectores/link_lp.json');
const { LinkFsm, CONF } = require('./link_fsm.js');
const Lp = require('./link_lp.js');

const actTxt = (a) => (a.t === 'lp' ? 'lp ' + a.mac + ' ' + (a.nx || '-') + ' ' + a.id : 'cut ' + a.mac + ' ' + a.why);

function run(Fsm) {
  const fallos = [];
  for (const caso of V.casos) {
    const f = new Fsm(caso.my, 0);
    caso.pasos.forEach((p, i) => {
      const [name, ...args] = p.ev;
      const donde = caso.nombre.slice(0, 50) + ' #' + (i + 1) + ' ' + name;
      if (name === 'lpTarget') { const r = f.lpTarget(...args); if (r !== p.ret) fallos.push(donde + ': devuelve ' + JSON.stringify(r) + ', esperado ' + JSON.stringify(p.ret)); return; }
      const res = f[name](...(name === 'setMy' ? args.slice(0, 1) : args));
      const emit = res.filter((a) => a.t === 'emit').map((a) => a.nx), acts = res.filter((a) => a.t !== 'emit').map(actTxt);
      if (JSON.stringify(emit) !== JSON.stringify(p.emit)) fallos.push(donde + ': avisa ' + JSON.stringify(emit) + ', esperado ' + JSON.stringify(p.emit));
      if (JSON.stringify(acts) !== JSON.stringify(p.acts)) fallos.push(donde + ': manda ' + JSON.stringify(acts) + ', esperado ' + JSON.stringify(p.acts));
      if (f.nextWake() !== p.wake) fallos.push(donde + ': despertador ' + f.nextWake() + ', esperado ' + p.wake);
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

function runLp(L) {
  const fallos = [];
  const sign = (set) => (nx, fields) => { const k = VL.llaves[set][nx]; return k ? crypto.createHmac('sha256', Buffer.from(k, 'base64')).update('nexo-ack|' + fields).digest().subarray(0, 12).toString('base64') : null; };
  VL.casos.forEach((c, i) => {
    let r;
    if (c.op === 'build') r = L.build(c.id, c.me, c.to, c.awake, sign(c.llaves));
    else if (c.op === 'read') r = L.read(c.json);
    else if (c.op === 'proof') r = L.proofOf(L.read(c.json), c.me, sign(c.llaves));
    else if (c.op === 'answer') r = L.answer(L.read(c.json), c.me, c.awake, c.keysLoaded, sign(c.llaves));
    else if (c.op === 'check') r = L.check(L.read(c.json), c.me, c.to, sign(c.llaves));
    if (JSON.stringify(r) !== JSON.stringify(c.out)) fallos.push('lp #' + (i + 1) + ' ' + c.op + ' (' + c.nota + '): ' + JSON.stringify(r) + ', esperado ' + JSON.stringify(c.out));
  });
  return fallos;
}

const fallos = run(LinkFsm).concat(runLp(Lp));
// las constantes: el archivo de vectores y LinkConf.kt dicen lo mismo que el gemelo
const kt = fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/LinkConf.kt'), 'utf8');
const conf_igual = Object.keys(CONF).every((k) => {
  const m = kt.match(new RegExp('const val ' + k + ' = ([0-9_]+)L?'));
  return m && Number(m[1].replace(/_/g, '')) === V.conf[k] && CONF[k] === V.conf[k];
});
// contrapruebas: máquinas a las que se les quita UNA regla
class SinNorm extends LinkFsm { subscribed(role, mac, on, now) { const l = this.links.get((role === 's' ? 's:' : 'c:') + mac); if (!l || !l.connected) return []; return super.subscribed(role, mac, on, now); } }
class SinReloj extends LinkFsm { tick(now) { const j = CONF.T_JUMP_MS; CONF.T_JUMP_MS = 1e15; try { return super.tick(now); } finally { CONF.T_JUMP_MS = j; } } }
class SinVerificar extends LinkFsm { _advance(now) { super._advance(now); for (const l of this.links.values()) if (this._setUp(l) && !l.ok) { l.ok = true; l.okAt = now; } } }
const LpSinFirma = Object.assign({}, Lp, { check: (p, me, to) => (p.ack ? 'OK' : 'MALA'), proofOf: (p) => (p.fr ? 'FIRMADO' : 'ANONIMO') });
const contra = { sin_normalizar: run(SinNorm).length, sin_reloj_que_salta: run(SinReloj).filter((x) => /^S23/.test(x)).length, sin_verificar: run(SinVerificar).length, sin_firma: runLp(LpSinFirma).length };

const R = { casos: V.casos.length, pasos: V.casos.reduce((n, c) => n + c.pasos.length, 0), casos_lp: VL.casos.length, fallos: fallos.slice(0, 20), conf_igual, contra, contraprueba_falla: Object.values(contra).every((n) => n > 0) };
console.log('LINKVEC ' + JSON.stringify(R));
process.exit(fallos.length || !conf_igual || !R.contraprueba_falla ? 1 : 0);
