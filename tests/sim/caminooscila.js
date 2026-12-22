// F-17 S3 «el camino oscila» (diagnóstico real del dueño, build 3592: el camino elegido entre dos contactos sube y baja varias veces
// en pocos minutos). Dos causas, por el camino real (dos apps enteras, Wi-Fi local + Bluetooth, el nativo simulado):
//  T  subir desde MALO solo contaba LECTURAS (8): con la ráfaga de lecturas de 1 s (la abre el aviso «cq» del otro) las 8 se juntan en
//     ~8–15 s con UNA sola medida buena del latido repetida, y el Wi-Fi recién caído vuelve a mandar enseguida (y vuelve a caer).
//     Regla: de MALO no se sube antes de 30 s seguidos de lecturas buenas (lo que ya tardan 8 lecturas al ritmo normal de 5 s).
//  G1 al volver a la app: una lectura mala suelta de ANTES de irse (el latido aún sin contestar, rtt −1) + la primera de después
//     (el dato viejo, aún sin latido nuevo) sumaban «2 lecturas en más de 8 s» y el Wi-Fi bajaba a MALO en la primera medida.
//     Regla: en los 15 s tras volver, una lectura del Wi-Fi sin ida y vuelta medida (rtt −1) no cuenta.
//  G2 lo mismo cuando los temporizadores atrasados corren ANTES del aviso de visibilidad (el orden en Android no está garantizado).
// Se espera a HECHOS (líneas del registro, estado medido, número de lecturas), no a tiempos fijos; lo único con reloj es el estímulo
// (cuánto dura el congelado del JS: 12 s, más que la espera de 8 s para bajar).
// Uso: node caminooscila.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const mkOpts = () => ({ readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, wifi: 'casa', noTor: true, lanRtt: 5 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const LOGF = path.join(__dirname, 'last_logs_caminooscila.txt');
const vuelca = () => { try { fs.writeFileSync(LOGF, logs.map((l) => new Date(l.t).toISOString().substring(14, 23) + ' [' + l.n + '] ' + l.s).join('\n')); } catch (e) {} };
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push({ t: Date.now(), n: name, s: l + ': ' + a.map(String).join(' ').substring(0, 250) })));
  let vis = 'visible';
  const hielo = { on: false, q: [] }; // JS congelado (WebView detrás): los temporizadores no corren; al volver corren los atrasados, en orden
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
      const sI = win.setInterval.bind(win), sT = win.setTimeout.bind(win);
      win.setInterval = (fn, ms, ...a) => sI(() => { if (hielo.on) { if (hielo.q.indexOf(fn) < 0) hielo.q.push(fn); return; } fn(...a); }, ms);
      win.setTimeout = (fn, ms, ...a) => sT(() => { if (hielo.on) { hielo.q.push(fn); return; } fn(...a); }, ms);
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const p = { name, native, win };
  p.visible = (v) => { vis = v ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); native.setAppActive(v); };
  p.congelar = () => { hielo.on = true; native.setFrozen(true); };
  p.descongelar = () => { hielo.on = false; native.setFrozen(false); const q = hielo.q; hielo.q = []; q.forEach((fn) => { try { fn(); } catch (e) {} }); };
  return p;
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
// Espera a un HECHO (mira cada 50 ms); devuelve los segundos que tardó o null
const wait = async (c, s) => { const t0 = Date.now(); while (Date.now() - t0 < s * 1000) { if (await c()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(50); } return null; };
const s1 = (ms) => Math.round(ms / 100) / 10;

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', mkOpts()), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', mkOpts());
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const biA = A.win.bleInterface, biB = B.win.bleInterface;
  const idA = biA.localNexoId.toLowerCase(), idB = biB.localNexoId.toLowerCase();
  const r = { prueba: 'caminooscila', build: path.basename(buildDir) }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info !== undefined ? ' ' + String(info).slice(0, 160) : '')); };
  biA.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !biA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(1500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) biA.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola'); await sleep(2500);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2500);
  const calA = biA.calidad, calB = biB.calidad;
  const entA = () => calA.c.m.get(idB + '|lan');
  const camA = () => calA.caminoAhora(idB);
  const logA = (re, desde) => logs.find((l) => l.n === 'A' && l.t >= desde && re.test(l.s));
  const reMalo = new RegExp('\\[CALIDAD\\] ' + idB + ' lan [bi]→m'), reBueno = new RegExp('\\[CALIDAD\\] ' + idB + ' lan m→b'), reCamBaja = new RegExp('\\[CAMINO\\] ' + idB + ' lan→');
  let nTick = 0; const tick0 = calA.tick; calA.tick = function (now) { nTick++; return tick0.call(this, now); }; // cuenta las lecturas de A (no las cambia)
  const plA = A.win.Capacitor.Plugins.NexoBLE, status0 = plA.lanStatus;
  // El latido del Wi-Fi de A aún sin contestar (lo que da el nativo justo al irse y al volver): rtt −1 y 13 s sin oír
  const sinLatido = () => { plA.lanStatus = async function () { const st = await status0.apply(this, arguments); return Object.assign({}, st, { peers: (st.peers || []).map((p) => Object.assign({}, p, { rtt: -1, idle: 13000 })) }); }; };
  const conLatido = () => { plA.lanStatus = status0; };
  const estable = () => wait(() => biA.linkOf(idB) === 'wifi' && biB.linkOf(idA) === 'wifi' && camA() === 'lan' && !!entA() && entA().rango === 'b' && !entA().cand && calB.c.rango(idA, 'lan') === 'b', 150);
  r.wifi_s = await wait(() => biA.linkOf(idB) === 'wifi' && biB.linkOf(idA) === 'wifi', 60);
  r.bt_listo = !!biA._bleReadyFor(idB) && !!biB._bleReadyFor(idA);
  ok('inicio_por_wifi', (await estable()) !== null && r.bt_listo, 'camino=' + camA());

  // ===== G1 / G2: una lectura mala suelta, la app se va 12 s (JS congelado) y vuelve =====
  async function vuelta(k, avisoPrimero) {
    ok(k + '_estable_antes', (await estable()) !== null, 'camino=' + camA());
    const t0 = Date.now();
    sinLatido();
    const visto = await wait(() => { const e = entA(); return !!e && e.cand === 'm' && e.racha === 1; }, 30); // HECHO: una sola lectura mala anotada
    A.visible(false); A.congelar();
    await sleep(12000); // estímulo: lo que dura el congelado (más que la espera de 8 s para bajar a MALO)
    const n0 = nTick, tVuelve = Date.now();
    if (avisoPrimero) { A.visible(true); A.descongelar(); } else { A.descongelar(); A.visible(true); }
    r[k + '_backAt'] = !!(biA.net && biA.net._backAt >= tVuelve);
    const leyo = await wait(() => nTick > n0, 20);                 // HECHO: la primera lectura tras volver ya pasó (con el dato viejo)
    conLatido();
    await wait(() => { const q = biA.lan.quality(idB); return !!q && q.rtt >= 0 && q.rtt < 300; }, 30); // HECHO: llegó un latido nuevo
    const n1 = nTick; await wait(() => nTick >= n1 + 3, 40);       // HECHO: 3 lecturas más con el latido bueno
    const baja = logA(reMalo, t0), cam = logA(reCamBaja, t0);
    r[k + '_lectura_suelta_s'] = visto; r[k + '_primera_lectura_tras_volver_s'] = leyo;
    ok(k + '_volver_no_baja_el_wifi', visto !== null && leyo !== null && !baja, baja ? 'bajó a MALO ' + s1(baja.t - tVuelve) + ' s tras volver' : 'sin lectura');
    ok(k + '_volver_no_cambia_el_camino', !cam && camA() === 'lan', cam ? cam.s.slice(0, 80) : 'camino=' + camA());
  }
  await vuelta('G1', true);
  await vuelta('G2', false);

  // ===== G3 (revisión de F-17 S3): la app DETRÁS con los temporizadores frenados (una lectura cada 12 s, sostenido, sin volver nunca)
  // y el Wi-Fi mudo (sin latido, 13 s sin oír). La gracia de «recién vuelto» es UNA ventana de 15 s por vuelta: no se renueva en cada
  // lectura lenta. El Wi-Fi mudo tiene que acabar en MALO y el camino dejarlo (antes: ninguna lectura contaba y no bajaba nunca).
  ok('G3_estable_antes', (await estable()) !== null, 'camino=' + camA());
  {
    const t3 = Date.now(), n3 = nTick; let ciclos = 0;
    A.visible(false); sinLatido(); A.congelar();
    while (ciclos < 10 && !logA(reMalo, t3)) {            // HECHO esperado: A mide MALO; tope 10 lecturas lentas (~2 min)
      await sleep(12000);                                  // estímulo: el hueco entre lecturas con la app detrás (más de 2 ticks)
      A.descongelar(); ciclos++;                           // corren los temporizadores atrasados (una lectura) y se vuelve a frenar
      await wait(() => !!logA(reMalo, t3), 0.4);
      A.congelar();
    }
    const baja3 = logA(reMalo, t3);
    r.G3_lecturas_lentas = ciclos; r.G3_lecturas = nTick - n3; r.G3_baja_a_malo_s = baja3 ? s1(baja3.t - t3) : null;
    conLatido(); A.descongelar(); A.visible(true);
    ok('G3_wifi_mudo_con_lecturas_lentas_baja_a_malo', !!baja3 && r.G3_baja_a_malo_s <= 90, baja3 ? 'bajó a los ' + r.G3_baja_a_malo_s + ' s' : 'no bajó en ' + ciclos + ' lecturas lentas (' + s1(Date.now() - t3) + ' s)');
    r.G3_camino_deja_wifi_s = await wait(() => !!logA(reCamBaja, t3), 30);
    ok('G3_camino_deja_el_wifi_mudo', r.G3_camino_deja_wifi_s !== null, 'camino=' + camA());
  }

  // ===== T: el Wi-Fi malo de verdad (ida y vuelta de 2 s) baja a MALO; al mejorar, no sube antes de 30 s =====
  ok('T_estable_antes', (await estable()) !== null, 'camino=' + camA());
  const tT = Date.now();
  nA.opts.lanRtt = 2000;
  r.T_baja_a_malo_s = await wait(() => !!logA(reMalo, tT), 90);                       // HECHO: A midió MALO (2 lecturas y ≥ 8 s)
  r.T_camino_deja_wifi_s = await wait(() => camA() !== 'lan', 30);
  ok('T_malo_si_baja', r.T_baja_a_malo_s !== null && r.T_camino_deja_wifi_s !== null && camA() !== 'ninguno', 'camino=' + camA()); // tope: lo malo de verdad sí baja, y hay otro camino
  const raf0 = calA._rafagas || 0;
  nB.opts.lanRtt = 2000;                                                             // B también lo mide malo → su aviso «cq» abre la ráfaga de A
  r.T_rafaga_s = await wait(() => (calA._rafagas || 0) > raf0, 90);                   // HECHO: ráfaga de lecturas de 1 s en A
  nA.opts.lanRtt = 5; nB.opts.lanRtt = 5;                                            // el Wi-Fi mejora
  await wait(() => { const q = biA.lan.quality(idB); return !!q && q.rtt >= 0 && q.rtt < 300; }, 30); // HECHO: A ya tiene un latido bueno
  const tBien = Date.now();
  await wait(() => !!logA(reBueno, tBien), 120);                                      // HECHO: A lo da por bueno otra vez
  const sube = logA(reBueno, tBien);
  r.T_sube_desde_malo_s = sube ? s1(sube.t - tBien) : null;
  ok('T_rafaga_abierta', r.T_rafaga_s !== null);
  ok('T_no_sube_antes_de_30_s', r.T_sube_desde_malo_s !== null && r.T_sube_desde_malo_s >= 30, 'subió a los ' + r.T_sube_desde_malo_s + ' s');
  ok('T_sube_sin_tardar_de_mas', r.T_sube_desde_malo_s !== null && r.T_sube_desde_malo_s <= 60, 'subió a los ' + r.T_sube_desde_malo_s + ' s'); // el camino no se cierra: vuelve
  r.T_camino_vuelve_al_wifi_s = await wait(() => camA() === 'lan', 150);
  ok('T_camino_vuelve_al_wifi', r.T_camino_vuelve_al_wifi_s !== null, 'camino=' + camA());
  // y sigue entregando por ahí
  const hasB = async (t) => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === t);
  await openChatWith(A, 'B'); sendText(A, 'tras oscilar');
  r.texto_llega_s = await wait(() => hasB('tras oscilar'), 30);
  ok('texto_llega', r.texto_llega_s !== null);
  r.cambios_calidad_lan_A = logs.filter((l) => l.n === 'A' && new RegExp('\\[CALIDAD\\] ' + idB + ' lan [bim]→').test(l.s)).length;
  r.errores = logs.filter((l) => /^error: /.test(l.s) && !/JSDOMERROR|styles\.css|Not implemented/.test(l.s)).map((l) => l.s).slice(0, 5);
  r.fallos = fallos;
  r.resultado = !fallos.length && !r.errores.length ? 'OK' : 'FALLO';
  console.log('CAMINOOSCILA ' + JSON.stringify(r));
  vuelca();
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('CAMINOOSCILA {"prueba":"caminooscila","resultado":"FALLO","error":"' + String(e && e.message).replace(/"/g, "'") + '"}'); console.error(e); vuelca(); process.exit(1); });
