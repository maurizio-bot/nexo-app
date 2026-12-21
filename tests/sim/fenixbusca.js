// s21-fx-busca (casos reales #40/#41 del dueño, 17-12: tablet reinstalada → «Recuperar cuenta» → no ve a nadie y la tarjeta no dice nada).
// Causas raíz (código): (1) la recuperación buscaba con relay._scan → who 'puente' (ScanPlan: 4 s cada 30 s) aunque la pidió el
// usuario con la app a la vista; (2) con el Bluetooth apagado el escaneo no salía y nadie lo decía; (3) la tarjeta no mostraba nada
// mientras buscaba o preguntaba.
//  R1 recuperación a la vista → startScan who 'usuario' (no 'puente'), con filtro; se renueva a los 10 s, no antes.
//  R2 Bluetooth apagado → ningún startScan, evento 'bt_off' UNA vez; al encenderse → 'searching' y escanea sin esperar.
//  R3 app oculta → vuelve al escaneo de 'puente' (el de siempre) y no pide el del usuario.
//  R4 los eventos dicen cuántos Nexbeat se ven cerca; 20 s sin ver ninguno → 'searching' con lento (la tarjeta dice qué hacer).
//  R5 sin startScan en el plugin (o plugin que falla) → puente, sin tirar.
//  R7 (revisora, cond. 1) el escaneo del usuario se SUELTA (stopScan who 'usuario') al cancelar, al terminar y al ocultarse la app; sin
//     escaneo propio en marcha no se suelta nada (no se le corta «Agregar» a nadie).
//  R8 (cond. 3) app muerta a media recuperación → al volver a abrir se retoma sola: la marca de «Ya tengo cuenta» se queda hasta
//     cancelar o recuperar (antes se borraba al arrancar y la tarjeta desaparecía sin decir nada).
//  R9 (validador x1) renovar cada 10 s ALARGA el escaneo en marcha (ScanPlan, gemelo scan_plan.js): 2 min de recuperación con un DESEO
//     pidiendo a la vez = 1 solo arranque; nunca más de 5 en 30 s.
//  R7b/R10/R11 (CAMBIOS de la revisora) al recuperar se suelta en ese momento (_recFin, único cierre); si la app se oculta mientras se
//     pregunta por el Bluetooth no se pide el escaneo; al volver el Bluetooth con contactos ya preguntados sale 'asking'.
//  R6 la tarjeta («Ya tengo cuenta») muestra cada estado y sus textos están en los 18 idiomas.
// Uso: node fenixbusca.js
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'fenixbusca' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  global.window = global; global.Capacitor = { Plugins: { NexoBLE: {} } };
  global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  global.dispatchEvent = () => true; global.addEventListener = () => {};
  global.document = { visibilityState: 'visible' };
  const log0 = console.log, warn0 = console.warn; const logs = [];
  console.log = (...a) => logs.push(a.join(' ')); console.warn = (...a) => logs.push(a.join(' '));
  const { fenixRecMixin } = await importSrc('fenix/fenix_rec.js');
  let now = 5000000; const dn0 = Date.now; Date.now = () => now;
  const tick = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  const mk = (o) => {
    o = o || {};
    const x = { scans: [], stops: [], events: [], bt: true };
    x.pl = o.sinScan ? {} : { startScan: async (a) => { x.scans.push(a); if (o.falla) throw new Error('x'); return { started: true }; }, isBluetoothEnabled: async () => ({ enabled: x.bt }), stopScan: async (a) => { x.stops.push(a); return {}; } };
    x.relay = { nearby: new Map(), anon: new Map(), puente: 0, transient: new Map(), _scan() { this.puente++; }, _connect() {}, _connectAnon() {}, _isReady() { return false; } };
    x.tab = Object.assign({}, fenixRecMixin, { cfg: { t: 4 }, ble: { relay: x.relay, nativePlugin: x.pl, _identifyNearby() {} }, peers: new Map(), recovery: null, ent: null,
      _readyDevice() { return null; }, _askNetPending() {}, _recoveryEvent(s, e) { x.events.push(Object.assign({ state: s }, e || {})); } });
    // el bucle de 4 s se da a mano (sin reloj real)
    x.vuelta = async () => { if (typeof x.tab._recBuscar === 'function') x.tab._recBuscar(); await tick(); };
    x.fin = () => { try { clearTimeout(x.tab.recovery && x.tab.recovery.timer); } catch (e) {} };
    return x;
  };
  ok('R0_existe', typeof fenixRecMixin._recBuscar === 'function');

  // ---------- R1 ----------
  let a = mk();
  a.tab.startRecovery('T'); await tick();
  ok('R1_usuario', a.scans.length === 1 && a.scans[0].who === 'usuario' && a.scans[0].filtered === true && a.relay.puente === 0, JSON.stringify(a.scans) + ' p' + a.relay.puente);
  now += 4000; await a.vuelta(); now += 4000; await a.vuelta();
  ok('R1_no_antes_de_10s', a.scans.length === 1, a.scans.length);
  now += 4000; await a.vuelta();
  ok('R1_renueva', a.scans.length === 2 && a.scans[1].who === 'usuario', a.scans.length);
  a.fin();

  // ---------- R2 ----------
  let b = mk(); b.bt = false;
  b.tab.startRecovery('T'); await tick();
  now += 4000; await b.vuelta(); now += 4000; await b.vuelta();
  const off = b.events.filter((e) => e.state === 'bt_off').length;
  ok('R2_apagado_no_escanea', b.scans.length === 0 && b.relay.puente === 0, b.scans.length + ' p' + b.relay.puente);
  ok('R2_bt_off_una_vez', off === 1, off);
  b.bt = true; const antes = b.events.length; now += 1000; await b.vuelta();
  ok('R2_al_encender_sigue', b.scans.length === 1 && b.events.slice(antes).some((e) => e.state === 'searching'), b.scans.length + ' ' + JSON.stringify(b.events.slice(antes)));
  b.fin();

  // ---------- R3 ----------
  let c = mk(); global.document.visibilityState = 'hidden';
  c.tab.startRecovery('T'); await tick();
  ok('R3_oculta_puente', c.scans.length === 0 && c.relay.puente === 1, c.scans.length + ' p' + c.relay.puente);
  global.document.visibilityState = 'visible'; now += 4000; await c.vuelta();
  ok('R3_vuelve_usuario', c.scans.length === 1 && c.scans[0].who === 'usuario', c.scans.length);
  c.fin();

  // ---------- R4 ----------
  let d = mk();
  d.tab.startRecovery('T'); await tick();
  now += 12000; await d.vuelta();
  ok('R4_aun_no_lento', !d.events.some((e) => e.lento), JSON.stringify(d.events));
  now += 9000; await d.vuelta();
  const le = d.events.filter((e) => e.state === 'searching' && e.lento === true && e.seen === 0).length;
  ok('R4_lento_a_20s', le === 1, JSON.stringify(d.events));
  now += 4000; await d.vuelta();
  ok('R4_lento_una_vez', d.events.filter((e) => e.lento === true).length === 1, JSON.stringify(d.events));
  d.relay.nearby.set('nxaaaaaaaa', { ts: now, deviceId: 'AA:01' }); d.relay.anon.set('BB:02', { ts: now, deviceId: 'BB:02', tok: 't' });
  d.relay.anon.set('CC:03', { ts: now - 300000, deviceId: 'CC:03', tok: 'v' }); // visto hace 5 min: ya no cuenta
  now += 4000; await d.vuelta();
  const ult = d.events[d.events.length - 1] || {};
  ok('R4_vistos', ult.state === 'searching' && ult.seen === 2 && !ult.lento, JSON.stringify(ult));
  const nEv = d.events.length; now += 4000; await d.vuelta();
  ok('R4_sin_repetir', d.events.length === nEv, d.events.length - nEv);
  d.fin();

  // ---------- R5 ----------
  let tiro = false;
  let e = mk({ sinScan: true });
  try { e.tab.startRecovery('T'); await tick(); } catch (x) { tiro = true; }
  ok('R5_sin_plugin_puente', !tiro && e.relay.puente === 1, 'p' + e.relay.puente);
  e.fin();
  let f = mk({ falla: true });
  try { f.tab.startRecovery('T'); await tick(); now += 11000; await f.vuelta(); } catch (x) { tiro = true; }
  ok('R5_fallo_no_tira', !tiro && f.scans.length === 2, f.scans.length);
  f.fin();

  // ---------- R7 ----------
  const su = (x) => x.stops.filter((q) => q && q.who === 'usuario').length;
  let g = mk(); g.tab.startRecovery('T'); await tick();
  g.tab.cancelRecovery(); await tick();
  ok('R7_cancelar_suelta', su(g) === 1 && g.tab.recovery === null, su(g));
  let h = mk(); h.tab.startRecovery('T'); await tick();
  global.document.visibilityState = 'hidden'; now += 4000; await h.vuelta();
  ok('R7_oculta_suelta', su(h) === 1 && h.relay.puente === 1, su(h) + ' p' + h.relay.puente);
  now += 4000; await h.vuelta();
  ok('R7_oculta_una_vez', su(h) === 1, su(h));
  global.document.visibilityState = 'visible'; h.fin();
  let k = mk(); k.tab.startRecovery('T'); await tick();
  k.tab.recovery.done = true; now += 4000; await k.vuelta();
  ok('R7_terminar_suelta', su(k) === 1, su(k));
  k.fin();
  // CAMBIOS de la revisora (21-12): (1) por el camino REAL: al recuperar, _recFin (done + fin del bucle + soltar), sin esperar otra vuelta
  const srcRec = fs.readFileSync(path.join(__dirname, '../../src/fenix/fenix_rec.js'), 'utf8');
  let k2 = mk(); k2.tab.startRecovery('T'); await tick();
  const r2 = k2.tab.recovery; let tiro7 = false;
  try { k2.tab._recFin(r2); } catch (x) { tiro7 = true; }
  await tick();
  ok('R7_recuperar_suelta_ya', !tiro7 && r2.done === true && su(k2) === 1, su(k2));
  ok('R7_un_solo_cierre', (srcRec.match(/\.done = true/g) || []).length === 1 && /this\._recFin\(r\);/.test(srcRec) && /_recFin\(r\) \{[^}]*_recSoltar\(r\)/.test(srcRec));
  k2.fin();
  // (2) la app se oculta mientras se pregunta por el Bluetooth: ya no se pide el escaneo del usuario
  let n2 = mk(); n2.pl.isBluetoothEnabled = async () => { global.document.visibilityState = 'hidden'; return { enabled: true }; };
  n2.tab.startRecovery('T'); await tick();
  ok('R10_oculta_a_medias_no_escanea', n2.scans.length === 0, n2.scans.length);
  global.document.visibilityState = 'visible'; n2.fin();
  // (3) vuelve el Bluetooth con contactos ya preguntados: la tarjeta sale de «Bluetooth apagado» con 'asking'
  let q2 = mk(); q2.tab.startRecovery('T'); await tick();
  q2.bt = false; now += 4000; await q2.vuelta();
  q2.tab.recovery.asked = { nxaaaaaaaa: now };
  const ev0 = q2.events.length; q2.bt = true; now += 4000; await q2.vuelta();
  ok('R11_vuelve_bt_con_preguntados', q2.events.slice(ev0).some((e) => e.state === 'asking') && !q2.events.slice(ev0).some((e) => e.state === 'searching'), JSON.stringify(q2.events.slice(ev0)));
  q2.fin();
  let m = mk(); m.bt = false; m.tab.startRecovery('T'); await tick();
  m.tab.cancelRecovery(); await tick();
  ok('R7_sin_escaneo_no_suelta', su(m) === 0, su(m));

  // ---------- R8 ----------
  const ui0 = fs.readFileSync(path.join(__dirname, '../../src/ui/cuenta_inicio.js'), 'utf8');
  const tras = (ui0.match(/export function cuentaTrasArrancar[\s\S]*?\n}\n/) || [''])[0];
  const arr = (ui0.match(/function _fenixArranca[\s\S]*?\n}\n/) || [''])[0];
  ok('R8_marca_se_queda', tras.length > 0 && !/_del\(K_FENIX\)/.test(tras) && /_get\(K_FENIX\) === '1'/.test(tras));
  ok('R8_se_quita_al_cancelar_o_recuperar', (arr.match(/_del\(K_FENIX\)/g) || []).length >= 2 && /state === 'cancelled'\) \{[^\n]*_del\(K_FENIX\)/.test(arr) && /nexo:fenix:restored'[^\n]*_del\(K_FENIX\)/.test(arr));

  // ---------- R9 ----------
  const { ScanPlan } = require('./scan_plan');
  const sp = new ScanPlan(() => 0.5), arr9 = [];
  const haz = (as, t) => { (as || []).forEach((q) => { if (q.t === 'start') { arr9.push(t); sp.started(t); } }); };
  for (let t = 1000; t <= 121000; t += 1000) {
    if (t === 1000) haz(sp.request('DESEO', 0, t), t);
    if ((t - 1000) % 10000 === 0) haz(sp.request('USUARIO', 0, t), t);
    haz(sp.tick(t), t);
  }
  let max30 = 0; arr9.forEach((t0) => { max30 = Math.max(max30, arr9.filter((t) => t >= t0 && t < t0 + 30000).length); });
  ok('R9_renovar_alarga', arr9.length === 1, JSON.stringify(arr9));
  ok('R9_cupo', max30 <= 5, max30);

  // ---------- R6 ----------
  const ui = fs.readFileSync(path.join(__dirname, '../../src/ui/cuenta_inicio.js'), 'utf8');
  const claves = ['ci_fenix_btoff', 'ci_fenix_nadie', 'ci_fenix_veo', 'ci_fenix_espera'];
  ok('R6_tarjeta', /state === 'bt_off'/.test(ui) && /!d\.net/.test(ui) && claves.every((k) => ui.indexOf("'" + k + "'") >= 0) && /btOffAviso\(/.test(ui));
  const dir = path.join(__dirname, '../../src/ui/i18n');
  const faltan = [];
  fs.readdirSync(dir).filter((n) => /_b\.js$/.test(n)).forEach((n) => { const s = fs.readFileSync(path.join(dir, n), 'utf8'); claves.forEach((k) => { if (!new RegExp('^\\s*' + k + ':', 'm').test(s)) faltan.push(n + ':' + k); }); });
  ok('R6_idiomas', faltan.length === 0, faltan.slice(0, 6).join(','));

  Date.now = dn0; console.log = log0; console.warn = warn0;
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXBUSCA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXBUSCA ' + JSON.stringify({ prueba: 'fenixbusca', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
