// s21-fx-dueños (cola del validador sobre s21-fx-busca): «Agregar» (ble_ui), «Buscar a…» (find_ui) y la recuperación de Fénix
// (fenix_rec) piden el escaneo al nativo con la MISMA llave who:'usuario'; ScanHub.cancel(USUARIO) borra la petición de los tres, así
// que el stopScan de uno le cortaba la búsqueda al otro. Arreglo: src/core/scan_usuario.js lleva los dueños de esa llave y solo deja
// llamar al stopScan nativo cuando se va el último (patrón «un escáner, N clientes» de Android/Nordic Scanner Compat).
//  R12 la recuperación termina (o se cancela, o la app se oculta) con «Agregar» buscando → 0 stopScan nativos.
//  R13 «Buscar a…» suelta con la recuperación viva → 0 stopScan; y su relanzado al minuto no hace stop→start encima de otro.
//  R14 el último dueño que suelta → 1 stopScan who 'usuario' (la recuperación sola sigue soltando como en R7 de fenixbusca).
//  R15 un dueño caducado (pasó la duración que pidió) no retiene: el siguiente que suelta sí para el escaneo.
//  R16 guarda de fuente: nadie en src/ llama stopScan con who 'usuario' fuera de scan_usuario (los 3 sitios pasan por él).
//  R13b (revisora) relanzado de «Buscar a…» con otro dueño vivo → solo start; R15b (d1) caducidad = duración pedida, tope 10 min;
//  R18 (d2) app oculta: la recuperación suelta como hoy y no vuelve a pedir; R19 (d3) el registro no se guarda (arranca vacío).
//  R17 soltar sin haber pedido, sin otro dueño → se para igual (el «parar» de «Agregar» sobre un escaneo que no apuntó nadie).
// Roja: sin src/core/scan_usuario.js falla en R0 (y con él, antes del arreglo de los tres sitios, en R12–R18).
// Uso: node scanusuario.js
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'scanusuario' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const fin = () => { r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos; console.log('SCANUSUARIO ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0); };
  global.window = global; global.Capacitor = { Plugins: { NexoBLE: {} } };
  global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  global.dispatchEvent = () => true; global.addEventListener = () => {};
  global.document = { visibilityState: 'visible' };
  const log0 = console.log; console.log = () => {}; console.warn = () => {};
  const SRC = path.join(__dirname, '..', '..', 'src');
  let S = null;
  try { S = await importSrc('core/scan_usuario.js'); } catch (e) { S = null; }
  console.log = log0;
  ok('R0_existe', !!S && typeof S.scanPedir === 'function' && typeof S.scanSoltar === 'function' && typeof S.scanOtros === 'function');
  if (!S) return fin();
  console.log = () => {};
  const { fenixRecMixin } = await importSrc('fenix/fenix_rec.js');
  let now = 7000000; Date.now = () => now;
  const tick = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
  const mk = () => {
    const x = { scans: [], stops: [], bt: true };
    x.pl = { startScan: async (a) => { x.scans.push(a); return { started: true }; }, isBluetoothEnabled: async () => ({ enabled: x.bt }), stopScan: async (a) => { x.stops.push(a); return {}; } };
    x.relay = { nearby: new Map(), anon: new Map(), transient: new Map(), _scan() {}, _connect() {}, _connectAnon() {}, _isReady() { return false; } };
    x.tab = Object.assign({}, fenixRecMixin, { cfg: { t: 4 }, ble: { relay: x.relay, nativePlugin: x.pl, _identifyNearby() {} }, peers: new Map(), recovery: null, ent: null,
      _readyDevice() { return null; }, _askNetPending() {}, _recoveryEvent() {} });
    x.agregar = () => S.scanPedir('agregar', 15000, () => x.pl.startScan({ filtered: true, who: 'usuario' }));
    x.fin = () => { try { clearTimeout(x.tab.recovery && x.tab.recovery.timer); } catch (e) {} };
    return x;
  };
  const limpia = () => { if (typeof S.scanReinicia === 'function') S.scanReinicia(); };

  // ---------- R12: la recuperación suelta con «Agregar» buscando ----------
  limpia(); let a = mk();
  a.tab.startRecovery('T'); await tick();
  await a.agregar(); now += 2000;
  a.tab.cancelRecovery(); await tick();
  ok('R12_cancelar_no_corta_agregar', a.stops.length === 0 && S.scanOtros('recuperar') === true, a.stops.length);
  limpia(); a = mk();
  a.tab.startRecovery('T'); await tick();
  await a.agregar(); now += 2000;
  a.tab._recFin(a.tab.recovery); await tick();
  ok('R12_terminar_no_corta_agregar', a.stops.length === 0, a.stops.length);
  limpia(); a = mk();
  a.tab.startRecovery('T'); await tick();
  await a.agregar(); now += 2000;
  global.document.visibilityState = 'hidden'; a.tab._recBuscar(); await tick(); global.document.visibilityState = 'visible';
  ok('R12_ocultar_no_corta_agregar', a.stops.length === 0, a.stops.length);
  a.fin();

  // ---------- R13: «Buscar a…» suelta con la recuperación viva ----------
  limpia(); let b = mk();
  b.tab.startRecovery('T'); await tick();
  await S.scanPedir('buscar', 90000, () => b.pl.startScan({ filtered: true, durationMs: 90000, who: 'usuario' }));
  now += 3000;
  await S.scanSoltar('buscar', () => b.pl.stopScan({ who: 'usuario' })); await tick();
  ok('R13_buscar_no_corta_recuperacion', b.stops.length === 0, b.stops.length);
  ok('R13_otros', S.scanOtros('buscar') === true && S.scanOtros('recuperar') === false);
  // ---------- R14: el último que suelta sí para ----------
  b.tab.cancelRecovery(); await tick();
  ok('R14_ultimo_para', b.stops.length === 1 && b.stops[0].who === 'usuario', JSON.stringify(b.stops));
  b.fin();

  // ---------- R15: un dueño caducado no retiene ----------
  limpia(); let c = mk();
  await c.agregar();
  c.tab.startRecovery('T'); await tick();
  now += 15001; // «Agregar» pidió 15 s: ya no cuenta (la recuperación renovó a los 10 s en la vida real; aquí su escaneo sigue apuntado)
  c.tab._recBuscar(); await tick();
  c.tab.cancelRecovery(); await tick();
  ok('R15_caducado_no_retiene', c.stops.length === 1, c.stops.length);
  c.fin();

  // ---------- R13b (revisora): el relanzado de «Buscar a…» al minuto con otro dueño vivo → solo start, 0 stop ----------
  limpia(); let e = mk();
  e.tab.startRecovery('T'); await tick();
  const bStart = () => e.pl.startScan({ filtered: true, durationMs: 90000, who: 'usuario' }), bStop = () => e.pl.stopScan({ who: 'usuario' });
  await S.scanPedir('buscar', 90000, bStart); now += 5000;
  const n0 = e.scans.length;
  ok('R13b_existe', typeof S.scanRelanzar === 'function');
  if (typeof S.scanRelanzar === 'function') {
    await S.scanRelanzar('buscar', 90000, bStop, bStart); await tick();
    ok('R13b_relanza_sin_stop', e.stops.length === 0 && e.scans.length === n0 + 1, e.stops.length + ' ' + (e.scans.length - n0));
    e.tab.cancelRecovery(); await tick(); // la recuperación se va: «buscar» sigue vivo → 0 stop
    await S.scanRelanzar('buscar', 90000, bStop, bStart); await tick();
    ok('R13b_solo_relanza_con_stop', e.stops.length === 1 && e.scans.length === n0 + 2, e.stops.length + ' ' + (e.scans.length - n0));
  }
  e.fin();

  // ---------- R15b (validador d1): la caducidad es la duración pedida con tope de 10 min (el máximo de ScanPlan) ----------
  limpia(); let f = mk();
  await S.scanPedir('buscar', 3600000, () => f.pl.startScan({ who: 'usuario' }));
  now += 600001;
  await S.scanSoltar('agregar', () => f.pl.stopScan({ who: 'usuario' }));
  ok('R15b_tope_10min', f.stops.length === 1, f.stops.length);
  limpia(); f = mk();
  await S.scanPedir('buscar', 0, () => f.pl.startScan({ who: 'usuario' })); // sin duración: los 15 s del nativo
  now += 15001;
  ok('R15b_sin_duracion_15s', S.scanOtros('agregar') === false);

  // ---------- R18 (validador d2): app oculta → la recuperación suelta como hoy; sola, el escaneo 'usuario' se para ----------
  limpia(); let g = mk();
  g.tab.startRecovery('T'); await tick();
  global.document.visibilityState = 'hidden'; g.tab._recBuscar(); await tick();
  ok('R18_oculta_sola_para', g.stops.length === 1 && S.scanOtros('agregar') === false, g.stops.length);
  now += 4000; g.tab._recBuscar(); await tick(); now += 12000; g.tab._recBuscar(); await tick();
  ok('R18_oculta_no_pide_ni_apunta', g.scans.length === 1 && S.scanOtros('agregar') === false, g.scans.length);
  global.document.visibilityState = 'visible'; g.fin();

  // ---------- R19 (validador d3): el registro arranca vacío (estado del módulo, nada guardado) ----------
  const fuente = fs.readFileSync(path.join(SRC, 'core', 'scan_usuario.js'), 'utf8');
  ok('R19_nada_guardado', !/localStorage|sessionStorage|indexedDB|Preferences/.test(fuente));

  // ---------- R17: soltar sin haber pedido y sin otro dueño → se para igual ----------
  limpia(); let d = mk();
  await S.scanSoltar('agregar', () => d.pl.stopScan({ who: 'usuario' }));
  ok('R17_parar_sin_apuntar', d.stops.length === 1, d.stops.length);

  // ---------- R16: guarda de fuente ----------
  const malos = [];
  const anda = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return anda(p);
    if (!/\.js$/.test(e.name) || /scan_usuario\.js$/.test(p)) return;
    const t = fs.readFileSync(p, 'utf8').split('\n');
    t.forEach((l, i) => {
      if (/^\s*\/\//.test(l)) return;
      // un stopScan/startScan del usuario fuera de scanSoltar/scanPedir (la llamada nativa va DENTRO de la función que se les pasa)
      if (/stopScan[^\n]*who:\s*'usuario'/.test(l) && !/scan(Soltar|Relanzar)\(/.test(l)) malos.push(path.relative(SRC, p) + ':' + (i + 1) + ' stop');
      if (/startScan[^\n]*who:\s*'usuario'/.test(l) && !/scan(Pedir|Relanzar)\(/.test(l)) malos.push(path.relative(SRC, p) + ':' + (i + 1) + ' start');
    });
  });
  anda(SRC);
  ok('R16_todos_por_el_modulo', malos.length === 0, malos.join(' · '));
  console.log = log0;
  fin();
})().catch((e) => { console.log('SCANUSUARIO ' + JSON.stringify({ prueba: 'scanusuario', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
