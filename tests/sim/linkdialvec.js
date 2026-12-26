// Fase 2 de Bluetooth, paso 3: el RECONECTOR ÚNICO con la máquina del enlace (gemelo tests/sim/link_core.js = link_fsm.js + link_dial.js)
// da lo que dicen los vectores comunes con el nativo (tests/vectores/link_dial.json; LinkDialTest.kt prueba LinkCore.kt con el mismo
// archivo), sus constantes son las de LinkConf.kt y los vectores están al día con el generador.
// CONTRAPRUEBAS (los vectores fallan si se quita la regla): sin memoria de fallos (reintenta al momento, como antes), sin tope, sin
// ceder al de NEXO ID menor, sin «solo a quien está cerca» y sin la regla de un enlace por contacto.
// Y el PEGAMENTO: los nombres de los métodos, avisos, motivos y campos nuevos son los mismos en el Kotlin, la app y el nativo simulado.
'use strict';
const fs = require('fs');
const path = require('path');
const V = require('../vectores/link_dial.json');
const { LinkCore } = require('./link_core.js');
const { LinkDial, CONF } = require('./link_dial.js');
const Cap = require('./link_cap.js');
const { LinkMemory } = require('./link_memory.js');

const outTxt = (a) => (a.t === 'emit' ? 'emit ' + a.nx : a.t === 'lp' ? 'lp ' + a.mac + ' ' + (a.nx || '-') + ' ' + a.id : a.t === 'cut' ? 'cut ' + a.mac + ' ' + a.why : 'connect ' + a.mac + ' ' + a.nx + ' ' + (a.coded ? 1 : 0));
const azarDe = (lista) => { let i = 0; return () => lista[i++ % lista.length]; };

function run(hacer) {
  const fallos = [];
  for (const caso of V.casos) {
    const f = new LinkCore(caso.my, 0, azarDe(caso.azar));
    if (hacer) hacer(f);
    caso.pasos.forEach((p, i) => {
      const [name, ...args] = p.ev;
      const donde = caso.nombre.slice(0, 40) + ' #' + (i + 1) + ' ' + name;
      const res = (f[name](...args) || []).map(outTxt);
      if (JSON.stringify(res) !== JSON.stringify(p.out)) fallos.push(donde + ': sale ' + JSON.stringify(res) + ', esperado ' + JSON.stringify(p.out));
      if (f.nextWake() !== p.wake) fallos.push(donde + ': despertador ' + f.nextWake() + ', esperado ' + p.wake);
      const now = name === 'setWants' || name === 'drop' ? args[2] : args[args.length - 1];
      for (const nx of Object.keys(p.snap || {})) {
        const s = f.snap(nx, now);
        for (const k of Object.keys(p.snap[nx])) if (JSON.stringify(s[k]) !== JSON.stringify(p.snap[nx][k])) fallos.push(donde + ': ' + nx + '.' + k + ' = ' + JSON.stringify(s[k]) + ', esperado ' + JSON.stringify(p.snap[nx][k]));
      }
    });
  }
  return fallos;
}

const fallos = run();
const KT = (f) => fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble', f), 'utf8');
const kt = KT('LinkConf.kt');
const conf_igual = Object.keys(CONF).every((k) => {
  const m = kt.match(new RegExp('const val ' + k + ' = ([0-9_]+)L?'));
  return m && Number(m[1].replace(/_/g, '')) === V.conf[k] && CONF[k] === V.conf[k];
});
// los vectores están al día con el generador (si alguien cambia un caso o el gemelo y no regenera, se nota)
const antes = fs.readFileSync(path.join(__dirname, '../vectores/link_dial.json'), 'utf8');
require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'linkdial_gen.js')], { stdio: 'ignore' });
const al_dia = fs.readFileSync(path.join(__dirname, '../vectores/link_dial.json'), 'utf8') === antes;
if (!al_dia) fs.writeFileSync(path.join(__dirname, '../vectores/link_dial.json'), antes);

// contrapruebas: reconectores a los que se les quita UNA regla
const contra = {
  sin_memoria: run((f) => { f.dial.mem.nextAt = () => 0; }).length,
  sin_tope: run((f) => { f.dial._capOff = true; }).length,
  sin_ceder_al_menor: run((f) => { f.fsm.dialView = ((orig) => function (now) { const v = orig.call(this, now); v.my = ''; return v; })(f.fsm.dialView); }).length,
  sin_mirar_si_esta_cerca: run((f) => { f.fsm.dialView = ((orig) => function (now) { const v = orig.call(this, now); v.contacts.forEach((c) => { c.near = true; }); return v; })(f.fsm.dialView); }).length,
  sin_llamar_ya_al_que_vuelve: run((f) => { f.dial.back.add = () => {}; }).length,
  sin_respetar_al_dueno: (() => { CONF.SUELTA_CUALQUIERA = true; try { return run().length; } finally { delete CONF.SUELTA_CUALQUIERA; } })(),
  sin_un_enlace_por_contacto: run((f) => { f.fsm.cutReq = ((orig) => function (mac, why, now) { return why === 'repetido' ? [] : orig.call(this, mac, why, now); })(f.fsm.cutReq); }).length,
};
// «sin tope»: el plan siempre deja pasar y el repaso no suelta a nadie
const planReal = Cap.plan, trimReal = Cap.trim;
Cap.plan = () => ({ allow: true, close: [], why: '', hold: false }); Cap.trim = () => [];
contra.sin_tope = run().length;
Cap.plan = planReal; Cap.trim = trimReal;

// ── pegamento: los nombres del paso 3 son LOS MISMOS en el Kotlin, en la app y en el nativo simulado ──
const mock = fs.readFileSync(path.join(__dirname, 'native_mock.js'), 'utf8');
const view = fs.readFileSync(path.join(__dirname, '../../src/ui/ble_link_view.js'), 'utf8');
const ktLinks = KT('PluginLinks.kt'), ktPlugin = KT('NexoBlePlugin.kt'), ktHost = KT('LinkHost.kt'), ktDial = KT('LinkDial.kt'), ktCore = KT('LinkCore.kt');
const pegamento = [];
const igual = (x, y) => JSON.stringify(x.slice().sort()) === JSON.stringify(y.slice().sort());
// 1. métodos app → nativo y sus parámetros
const METODOS = { setLinkWants: ['wants', 'addOpenUntil'], dropLink: ['nx', 'why'], linkSeen: ['deviceId', 'nx', 'rssi', 'coded'] };
for (const m of Object.keys(METODOS)) {
  const params = METODOS[m];
  if (ktPlugin.indexOf('@PluginMethod fun ' + m + '(call: PluginCall) = ' + m + 'Impl(call)') < 0) pegamento.push('NexoBlePlugin.kt no declara @PluginMethod ' + m);
  const body = (ktLinks.match(new RegExp('fun NexoBlePlugin\\.' + m + 'Impl\\(call: PluginCall\\) \\{([\\s\\S]*?)\\n\\}')) || [])[1];
  if (body == null) pegamento.push('PluginLinks.kt no tiene ' + m + 'Impl');
  else { const leidos = [...new Set([...body.matchAll(/call\.get\w+\("(\w+)"/g)].map((x) => x[1]))]; if (!igual(leidos, params)) pegamento.push(m + ': el Kotlin lee [' + leidos + '] y la app manda [' + params + ']'); }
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
// 2. los campos de cada deseo: los que manda la app = los que lee el Kotlin = los del gemelo
const wantKt = [...new Set([...((ktLinks.match(/fun NexoBlePlugin\.setLinkWantsImpl[\s\S]*?\n\}/) || [''])[0]).matchAll(/o\.opt\w+\("(\w+)"/g)].map((x) => x[1]))];
const wantApp = [...new Set([...((view.match(/_linkWantOf\([\s\S]*?\n  \},/) || [''])[0]).matchAll(/\b(nx|prio|why|manual|alive):/g), ...((view.match(/_linkPassOf\([\s\S]*?\n  \},/) || [''])[0]).matchAll(/\bw\.(\w+) =/g)].map((x) => x[1]))];
const WANT = ['nx', 'prio', 'why', 'manual', 'alive', 'carga', 'eq'];
if (!igual(wantKt, WANT)) pegamento.push('campos de un deseo: el Kotlin lee [' + wantKt + '] y se esperaba [' + WANT + ']');
if (!igual(wantApp, WANT)) pegamento.push('campos de un deseo: la app manda [' + wantApp + '] y se esperaba [' + WANT + ']');
// 3. los campos de la foto: los que manda el Kotlin (LinkHost.snapMap) = los del gemelo (V.campos) ⊇ los que lee la app
const mapa = (ktHost.match(/fun snapMap\([\s\S]*?linkedMapOf\(([\s\S]*?)\n    \)/) || [])[1] || '';
const delKotlin = [...mapa.matchAll(/"(\w+)" to/g)].map((x) => x[1]);
if (!igual(delKotlin, V.campos)) pegamento.push('campos de la foto: el Kotlin manda [' + delKotlin + '] y el simulador [' + V.campos + ']');
const leeLaApp = [...new Set([...view.matchAll(/\bs\.(\w+)/g)].map((x) => x[1]))];
const deMas = leeLaApp.filter((k) => !V.campos.includes(k));
if (deMas.length) pegamento.push('la app lee de la foto campos que el nativo no manda: ' + deMas);
if (!['frozenUntil', 'state', 'want'].every((k) => leeLaApp.includes(k))) pegamento.push('la app no lee de la foto lo del paso 3 (frozenUntil, state, want): ' + leeLaApp);
// 4. los estados nuevos y los motivos de corte del reconector existen en el Kotlin y el simulado los ejecuta igual
for (const st of ['EN_PAUSA', 'CONGELADO']) { if (ktCore.indexOf('"' + st + '"') < 0) pegamento.push('LinkCore.kt no da el estado ' + st); if (view.indexOf("'" + st + "'") < 0 && st === 'CONGELADO') pegamento.push('la app no conoce el estado ' + st); }
for (const why of ['conexion', 'a_medias', 'repetido', 'tope', 'cede', 'suelta']) if (ktDial.indexOf('"' + why + '"') < 0) pegamento.push('LinkDial.kt no usa el motivo de corte ' + why);
for (const [quien, txt, pat] of [['PluginLinks.kt', ktLinks, 'is LinkCore.Out.Connect'], ['el nativo simulado', mock, "a.t === 'connect'"]]) if (txt.indexOf(pat) < 0) pegamento.push(quien + ' no ejecuta la llamada que manda el reconector');
// la app a la vista o detrás la dice el Kotlin en los dos sitios donde cambia (y el simulado en el suyo): sin eso el nativo llamaría de paso sin nada que llevar
for (const [on, seg] of [[true, 'false'], [false, 'true']]) if (!new RegExp('appInBackground = ' + seg + ';[^\\n]*LinkHost\\.visible\\(' + on).test(ktPlugin)) pegamento.push('NexoBlePlugin.kt no dice al reconector que la app ' + (on ? 'volvió' : 'está detrás'));
if (!/linkFsm\.visible\(!!active/.test(mock)) pegamento.push('el nativo simulado no dice al reconector si la app está a la vista');
if (view.indexOf("'agregar'") < 0 || ktDial.indexOf('"agregar"') < 0) pegamento.push('«agregar»: la app y el Kotlin no usan la misma palabra');
// 5. lo que el paso 3 QUITA no vuelve: la app no conecta ni corta por su cuenta y el nativo no reconecta solo
const src = (f) => fs.readFileSync(path.join(__dirname, '../../src/ui', f), 'utf8');
const quitado = [];
for (const f of fs.readdirSync(path.join(__dirname, '../../src/ui')).filter((x) => /\.js$/.test(x))) {
  const t = src(f).replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const w of ["'connectToDevice'", "'disconnectDevice'", 'pl.connectToDevice', 'pl.disconnectDevice', '_attemptAutoReconnect', '_dedupBleLinks', '_rebindOutgoing', '_peerCutUntil', '_noServiceStreak', '_bleCooldownUntil', '_linkLostAt', '_lastPongTime', '_linkRoom', '_linkTrimTick']) if (t.indexOf(w) >= 0) quitado.push(f + ': ' + w);
}
if (fs.existsSync(path.join(__dirname, '../../src/ui/ble_linkmgr.js'))) quitado.push('ble_linkmgr.js sigue existiendo');
for (const w of ['startAutoReconnect', 'forceReconnectImpl', 'reconnectDeviceImpl', 'connectToDeviceImpl', 'disconnectDeviceImpl', 'reconnectTimers']) for (const f of ['PluginGatt.kt', 'NexoBlePlugin.kt', 'PluginBtState.kt', 'PluginLinks.kt']) if (KT(f).replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').indexOf(w) >= 0) quitado.push(f + ': ' + w);

const R = { casos: V.casos.length, pasos: V.casos.reduce((n, c) => n + c.pasos.length, 0), fallos: fallos.slice(0, 12), conf_igual, al_dia, pegamento, quitado, contra, contraprueba_falla: Object.values(contra).every((n) => n > 0) };
console.log('LINKDIALVEC ' + JSON.stringify(R));
process.exit(fallos.length || !conf_igual || !al_dia || pegamento.length || quitado.length || !R.contraprueba_falla ? 1 : 0);
