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
const { LinkFsm, CONF, dialTxt, actTxt } = require('./link_fsm.js');
const Lp = require('./link_lp.js');


function run(Fsm) {
  const fallos = [];
  for (const caso of V.casos) {
    const f = new Fsm(caso.my, 0);
    caso.pasos.forEach((p, i) => {
      const [name, ...args] = p.ev;
      const donde = caso.nombre.slice(0, 50) + ' #' + (i + 1) + ' ' + name;
      if (name === 'lpTarget') { const r = f.lpTarget(...args); if (r !== p.ret) fallos.push(donde + ': devuelve ' + JSON.stringify(r) + ', esperado ' + JSON.stringify(p.ret)); return; }
      if (name === 'dialView') { const r = dialTxt(f.dialView(...args)); if (r !== p.ret) fallos.push(donde + ': ve ' + r + ', esperado ' + p.ret); return; }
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

// ── pegamento: los nombres de esta capa son LOS MISMOS en el Kotlin, en la app y en el nativo simulado ──
// PORQUÉ (29-11): en el paso 1 el plugin armaba a mano la foto que cruza a la app y se dejó el campo «all»; el nativo simulado copia
// la foto entera, así que la batería pasó y en el teléfono ningún enlace habría quedado listo. El Kotlin del plugin no se puede
// ejecutar aquí; lo que sí se puede es comparar, leyendo los tres códigos, los nombres que tienen que coincidir.
const KT = (f) => fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble', f), 'utf8');
const mock = fs.readFileSync(path.join(__dirname, 'native_mock.js'), 'utf8');
const view = fs.readFileSync(path.join(__dirname, '../../src/ui/ble_link_view.js'), 'utf8');
const ktLinks = KT('PluginLinks.kt'), ktPlugin = KT('NexoBlePlugin.kt'), ktHost = KT('LinkHost.kt'), ktFsm = KT('LinkFsm.kt');
const pegamento = [];
const igual = (x, y) => JSON.stringify(x.slice().sort()) === JSON.stringify(y.slice().sort());
// 1. métodos app → nativo y sus parámetros
const METODOS = { getLinkSnapshot: ['my'], setLinkIdentity: ['deviceId', 'nx'], linkBeat: [] };
for (const m of Object.keys(METODOS)) {
  const params = METODOS[m];
  if (ktPlugin.indexOf('@PluginMethod fun ' + m + '(call: PluginCall) = ' + m + 'Impl(call)') < 0) pegamento.push('NexoBlePlugin.kt no declara @PluginMethod ' + m);
  const body = (ktLinks.match(new RegExp('fun NexoBlePlugin\\.' + m + 'Impl\\(call: PluginCall\\) \\{([\\s\\S]*?)\\n\\}')) || [])[1];
  if (body == null) pegamento.push('PluginLinks.kt no tiene ' + m + 'Impl');
  else { const leidos = [...body.matchAll(/call\.get\w+\("(\w+)"/g)].map((x) => x[1]); if (!igual(leidos, params)) pegamento.push(m + ': el Kotlin lee [' + leidos + '] y la app manda [' + params + ']'); }
  const llamada = (view.match(new RegExp("_safeNativeCall\\([\\w.]+, '" + m + "', \\{([^}]*)\\}")) || [])[1];
  if (llamada == null) pegamento.push('la app (ble_link_view.js) no llama a ' + m);
  else { const enviados = [...llamada.matchAll(/(\w+)\s*:/g)].map((x) => x[1]); if (!igual(enviados, params)) pegamento.push(m + ': la app manda [' + enviados + '] y se esperaba [' + params + ']'); }
  const i0 = mock.indexOf(m + ": wrap('" + m + "'");
  if (i0 < 0) pegamento.push('el nativo simulado no tiene ' + m);
  else {
    const resto = mock.slice(i0), fin = resto.slice(10).search(/\n      \w+: wrap\('/), cuerpo = resto.slice(0, fin < 0 ? 600 : fin + 10);
    const arg = (cuerpo.match(/wrap\('\w+', \(\w+(?:, (\w+))?\)/) || [])[1];
    const leidos = arg ? [...new Set([...cuerpo.matchAll(new RegExp('\\b' + arg + '\\.(\\w+)', 'g'))].map((x) => x[1]))] : [];
    if (!igual(leidos, params)) pegamento.push(m + ': el nativo simulado lee [' + leidos + '] y el Kotlin [' + params + ']');
  }
}
// 2. el aviso nativo → app
for (const [quien, txt, pat] of [['PluginLinks.kt', ktLinks, '"onContactLink"'], ['la app', view, "addListener('onContactLink'"], ['el nativo simulado', mock, "emit('onContactLink'"]]) if (txt.indexOf(pat) < 0) pegamento.push(quien + ' no nombra el aviso onContactLink');
// 3. los campos de la foto: los que manda el Kotlin (LinkHost.snapMap) = los del gemelo (V.campos) ⊇ los que lee la app
const mapa = (ktHost.match(/fun snapMap\([\s\S]*?linkedMapOf\(([\s\S]*?)\n    \)/) || [])[1] || '';
const delKotlin = [...mapa.matchAll(/"(\w+)" to/g)].map((x) => x[1]);
const CAMPOS = require('../vectores/link_dial.json').campos; // paso 3: la foto que cruza es la de la máquina + lo del reconector (link_core.js)
if (!igual(delKotlin, CAMPOS)) pegamento.push('campos de la foto: el Kotlin manda [' + delKotlin + '] y el simulador [' + CAMPOS + ']');
if (ktLinks.indexOf('LinkHost.snapMap(s)') < 0) pegamento.push('PluginLinks.linkJson no arma la foto con LinkHost.snapMap');
const leeLaApp = [...new Set([...view.matchAll(/\bs\.(\w+)/g)].map((x) => x[1]))];
const deMas = leeLaApp.filter((k) => !CAMPOS.includes(k));
if (deMas.length) pegamento.push('la app lee de la foto campos que el nativo no manda: ' + deMas);
if (!['nx', 'all', 'state', 'awake', 'lostWhy', 'lostAt', 'idFail', 'rttMs'].every((k) => leeLaApp.includes(k))) pegamento.push('no se reconocen las lecturas de la foto en ble_link_view.js (¿cambió el nombre de la variable?): ' + leeLaApp);
// 4. los avisos tras los que se repasan las tablas
const evKt = [...((ktLinks.match(/LINK_EVENTS = setOf\(([\s\S]*?)\)/) || [])[1] || '').matchAll(/"(\w+)"/g)].map((x) => x[1]);
const evMock = [...((mock.match(/NativePhone\.LINK_EVENTS = new Set\(\[([^\]]*)\]/) || [])[1] || '').matchAll(/'(\w+)'/g)].map((x) => x[1]);
if (!evKt.length || !igual(evKt, evMock)) pegamento.push('LINK_EVENTS: el Kotlin [' + evKt + '] y el simulador [' + evMock + ']');
// 5. los motivos de pérdida que decide la máquina tienen su texto en la app
for (const why of ['medio_muerto', 'sin_respuesta', 'identidad']) {
  if (ktFsm.indexOf('"' + why + '"') < 0) pegamento.push('LinkFsm.kt no usa el motivo ' + why);
  if (!new RegExp('\\b' + why + ':').test((view.match(/var LOST_TXT = \{([^}]*)\}/) || [])[1] || '')) pegamento.push('la app no tiene texto para el motivo ' + why);
}

const R = { casos: V.casos.length, pasos: V.casos.reduce((n, c) => n + c.pasos.length, 0), casos_lp: VL.casos.length, fallos: fallos.slice(0, 20), conf_igual, pegamento, contra, contraprueba_falla: Object.values(contra).every((n) => n > 0) };
console.log('LINKVEC ' + JSON.stringify(R));
process.exit(fallos.length || !conf_igual || pegamento.length || !R.contraprueba_falla ? 1 : 0);
