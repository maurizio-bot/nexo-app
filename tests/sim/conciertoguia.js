// F-250 (dueño 28-12, prueba real: «demasiado variable y llega a contradecirse… no ayuda, al contrario, confunde»): «Buscar a…» por el camino
// real (openFind; la señal por ble_native_events._onScanFound, el aviso del nativo; la brújula, los pasos y la posición por los avisos del navegador). Se lee lo
// que se ve: círculo, frase grande, frase chica y flecha. Mentira: la señal con ruido, el reloj y los sensores.
// Uso: node conciertoguia.js [dir_build]
//  A  quieto, señal ruidosa 5 min: ni la frase ni el color van y vienen, y no hay flecha
//  B  girar despacio: la flecha sale, apunta a la persona y gira con el teléfono; mientras se gira no dice «te acercas» ni «te alejas»
//  C  la vuelta sin que se distinga nada: sin flecha, y lo dice
//  D  caminar hacia ella y en contra: lo que se dice va con lo que pasa; la flecha y las frases nunca se contradicen
//  E  GPS con señal de Bluetooth: la flecha del GPS sale; con la señal fuerte y un GPS que la pone lejos, manda la señal
//  F  sin brújula no hay flecha: se dice el rumbo
//  G  el anuncio de largo alcance, que llega con otra fuerza, no se mezcla con el normal
//  I  el nativo manda la media de los anuncios del último segundo: se usa esa y no el anuncio suelto
//  H  con la pantalla apagada no gasta: ni escaneo, ni GPS, ni brújula, ni reloj; al volver sigue la misma búsqueda; al cerrar, nada
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/', pretendToBeVisual: true });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'MutationObserver', 'screen']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
global.CustomEvent = dom.window.CustomEvent; global.Event = dom.window.Event;
let oculta = false; Object.defineProperty(document, 'hidden', { get: () => oculta, configurable: true }); Object.defineProperty(document, 'visibilityState', { get: () => (oculta ? 'hidden' : 'visible'), configurable: true });
const yo = 'nx1aaaaaaa', el = 'nx1bbbbbbb', G = 'gr1';
const vuelta = async () => { for (let i = 0; i < 6; i++) await new Promise((x) => setImmediate(x)); };
let sem = 7; const azar = () => { sem = (sem * 16807) % 2147483647; return sem / 2147483647; }; const gauss = () => Math.sqrt(-2 * Math.log(azar())) * Math.cos(2 * Math.PI * azar());
const giro = (d) => ((d % 360) + 540) % 360 - 180;
(async () => {
  let oidas = 0; const r_ = {}, r = { prueba: 'conciertoguia', build: path.basename(buildDir) }, olog = console.log; console.log = () => {}; console.warn = () => {};
  let t = Date.now(); Date.now = () => t;
  const cada = new Map(); let nT = 0; const si = global.setInterval, ci = global.clearInterval;
  global.setInterval = window.setInterval = (f) => { cada.set(++nT, f); return nT; }; global.clearInterval = window.clearInterval = (n) => cada.delete(n);
  const oyen = { deviceorientation: 0, deviceorientationabsolute: 0, devicemotion: 0 }, ae = window.addEventListener.bind(window), re = window.removeEventListener.bind(window);
  window.addEventListener = (n, f, o) => { if (n in oyen) oyen[n]++; return ae(n, f, o); }; window.removeEventListener = (n, f, o) => { if (n in oyen) oyen[n]--; return re(n, f, o); };
  let gps = null; Object.defineProperty(global.navigator, 'geolocation', { value: { watchPosition: (ok) => { gps = ok; return 1; }, clearWatch() { gps = null; } }, configurable: true });
  const lejos = t + 11 * 3600000, grupo = { id: G, members: [yo, el], cc: { me: lejos, mem: { [el]: lejos } } }, radio = [];
  window.NEXO_FORCE_LANG = 'es';
  window.vaultLoadContacts = () => [{ nexoId: el, name: 'Ana', status: 'online' }]; window.vaultSaveContacts = () => {};
  try {
    const N = await importSrc('ui/find_near.js'), F = await importSrc('ui/find_ui.js'), S = await importSrc('ui/ble_conn_scan.js'), V = await importSrc('ui/ble_native_events.js');
    const plug = { startScan: () => { radio.push('si'); return Promise.resolve({ started: true }); }, stopScan: () => { radio.push('no'); return Promise.resolve({}); } };
    window.bleInterface = { localNexoId: yo, nativePlugin: plug, updateScanButton() {}, groups: { get: (g) => (g === G ? grupo : null), all: () => [grupo], _save() {}, memberName: () => 'Ana' }, sendChatMessage: () => Promise.resolve() };
    // la señal entra por donde la deja el escaneo de verdad
    const bi = Object.assign(Object.create(window.bleInterface), S.BLE_CONN_SCAN, V.bleNativeEvents, { _ridFound: (d) => d.nexoId, _linkSeenTell() {}, _macToNexoId: new Map([['AA:BB:CC:DD:EE:01', el]]), _nexoIdToMac: new Map([[el, 'AA:BB:CC:DD:EE:01']]), _contactKey: () => 'k', _pairSet() {}, _dormidoVida() {} });
    const nota = (r, largo) => { try { bi._onScanFound({ deviceId: largo ? 'AA:BB:CC:DD:EE:02' : 'AA:BB:CC:DD:EE:01', nexoId: el.toUpperCase(), name: 'Ana', rssi: r, coded: largo ? true : undefined, _codedOk: true }); oidas++; if (!N.nearInfo(el).lastAt) r_.scan = 'la señal no llegó'; } catch (e) { r_.scan = String(e.message); } };
    const v = (c) => document.querySelector('#nexo-find .find-' + c), tx = (c) => (v(c) ? v(c).textContent : '');
    const flecha = () => { const f = v('arrow'); if (!f || f.style.display === 'none') return null; return giro(parseFloat((/rotate\((-?[\d.]+)/.exec(f.style.transform) || [0, 0])[1])); };
    const ve = () => ({ col: v('dot').dataset.color, dist: tx('dist'), frase: tx('level'), chica: tx('geo') + ' ' + tx('trend'), fl: flecha() });
    // la brújula de Android (teléfono acostado): alpha crece al girar a la izquierda
    const brujula = (h) => { const e = new Event('deviceorientationabsolute'); Object.assign(e, { absolute: true, alpha: (360 - h + 360) % 360, beta: 20, gamma: 0 }); window.dispatchEvent(e); };
    const pisa = (k, anda) => { const e = new Event('devicemotion'); e.accelerationIncludingGravity = { x: 0, y: 0, z: 9.8 + (anda ? 3 * Math.sin(k * 1.3) : 0.05 * Math.sin(k)) }; window.dispatchEvent(e); };
    const abre = () => { F.closeFind(); N._nearReset(); gps = null; F.openFind(el, 'Ana', G); };
    // s segundos; o.r(T): la señal sin ruido; o.h(T): rumbo o null; o.anda; o.pos(): mi posición y la suya
    const corre = async (s, o) => {
      const out = []; let ar = 0;
      for (let k = 1; k <= s * 10; k++) {
        t += 100; const T = k / 10, h = o.h ? o.h(T) : null;
        if (h !== null && k % 2 === 0) brujula(((h % 360) + 360) % 360);
        if (k % 1 === 0) pisa(k, o.anda);
        if (k % 10) continue;
        ar = 0.3 * ar + 0.95 * gauss();
        if (o.r && azar() > 0.1) nota(Math.round(o.r(T, h) + (o.ruido === undefined ? 4 : o.ruido) * ar));
        if (o.largo) nota(o.largo, true);
        if (o.gps) { N.locNote(el, { la: o.gps[0], lo: o.gps[1], ac: 8, ts: t }, t); if (gps) gps({ coords: { latitude: 19.4326, longitude: -99.1332, accuracy: 6 } }); }
        [...cada.values()].forEach((f) => f()); await vuelta();
        out.push(Object.assign(ve(), { T, h }));
      }
      return out;
    };
    const cambios = (o, k) => o.reduce((n, x, i) => n + (i && x[k] !== o[i - 1][k] ? 1 : 0), 0);
    const choca = (x) => { const a = x.fl === null ? null : Math.abs(x.fl), todo = x.frase + ' ' + x.chica;
      return a === null ? /Hacia tu|Adelante|De frente|Detrás/.test(x.frase) : (a < 80 && /alejando|Detrás/.test(todo)) || (a > 100 && /acercando|Adelante|De frente/.test(todo)) || (x.fl > 55 && /izquierda/.test(todo)) || (x.fl < -55 && /derecha/.test(todo)) || /vuelta/.test(x.frase); };
    const choques = [];

    // A: quieto, a distintas señales (también justo en el corte de «Cerca» e «Intermedio»)
    const A = [];
    for (const c of [-70, -74, -80]) { abre(); const o = (await corre(300, { r: () => c, ruido: 5, h: () => 10 + 3 * gauss() })).slice(8); choques.push(...o.filter(choca)); A.push([cambios(o, 'frase') + cambios(o, 'chica'), cambios(o, 'col'), o.filter((x) => x.fl !== null).length]); }
    r.a = JSON.stringify(A); r.A_quieto_no_baila = A.every((x) => x[0] <= 1 && x[1] <= 1 && x[2] === 0);

    // B: una vuelta y media despacio; ella está hacia los 120°
    abre(); const cuerpo = (T, h) => -76 + 8 * Math.cos((h - 120) / 180 * Math.PI);
    const b = await corre(30, { r: cuerpo, ruido: 3, h: (T) => T * 18 }), con = b.filter((x) => x.fl !== null); choques.push(...b.filter(choca));
    r.b = con.length + ' ' + con.map((x) => Math.round(giro(x.h + x.fl - 120))).join();
    r.B_sale_y_apunta = con.length >= 5 && con.every((x) => Math.abs(giro(x.h + x.fl - 120)) <= 40);
    r.B_girar_no_es_acercarse = b.every((x) => !/acercando|alejando/.test(x.chica));
    { const f0 = flecha(); t += 200; brujula(270); const f1 = flecha(); r.B_gira_contigo = f1 !== null && Math.abs(giro(f1 - f0 + (270 - 180))) <= 6 && !choca(ve()); } // entre un segundo y otro, sin esperar al reloj

    // C: la vuelta sin cuerpo que tape
    abre(); const c = await corre(45, { r: () => -76, ruido: 1, h: (T) => Math.min(720, T * 18) }); r.c = c[c.length - 1].frase;
    r.C_sin_distinguir_no_hay_flecha = c.every((x) => x.fl === null) && /vuelta/.test(c[5].frase) && /Camina/.test(r.c);

    // D: hacia ella de 40 m a 5 m, y al revés
    for (const [k, m] of [['D_hacia', (T) => Math.max(4, 40 - 1.2 * T)], ['D_en_contra', (T) => 4 + 1.2 * T]]) {
      abre(); const d = await corre(30, { r: (T) => -59 - 25 * Math.log10(m(T)), ruido: 2.5, anda: true, h: () => 90 + 5 * gauss() }); choques.push(...d.filter(choca));
      const bien = k === 'D_hacia' ? /acercando/ : /alejando/, mal = k === 'D_hacia' ? /alejando|Detrás/ : /acercando|Adelante|De frente/;
      r['_' + k] = [...new Set(d.map((x) => x.frase + '/' + x.chica.trim()))].join('|'); r[k] = d.some((x) => bien.test(x.chica)) && !d.some((x) => mal.test(x.frase + x.chica));
    }

    // E: ella a ~100 m al este, con señal floja; después señal muy fuerte y el mismo GPS
    abre(); const e = await corre(12, { r: () => -89, ruido: 2, h: () => 0, gps: [19.4326, -99.13225] }), eu = e[e.length - 1]; choques.push(...e.filter(choca)); r.e = JSON.stringify(eu);
    r.E_gps_con_senal = eu.fl !== null && Math.abs(eu.fl - 90) <= 5 && /1?[09][05]? m/.test(eu.dist) && /derecha/.test(eu.frase);
    abre(); const e2 = await corre(12, { r: () => -52, ruido: 2, h: () => 0, gps: [19.4326, -99.13225] }), eu2 = e2[e2.length - 1]; r.E_manda_la_senal = eu2.fl === null && eu2.dist === 'Juntos' && !/ m\b/.test(eu2.frase + eu2.chica);

    // F: sin brújula
    abre(); const f = await corre(6, { gps: [19.4326, -99.13225] }), fu = f[f.length - 1]; r.f = fu.frase; r.F_sin_brujula = f.every((x) => x.fl === null) && /A unos \d+ m hacia el este/.test(fu.frase);

    // G: primero solo se oye el de largo alcance (flojo); luego el normal, fuerte. La señal de uno no arrastra la del otro
    abre(); await corre(20, { largo: -92, h: () => 0 }); const g0 = ve(), g = await corre(5, { r: () => -70, ruido: 0, h: () => 0 }); r.g = g0.dist + '>' + g.map((x) => x.dist).join();
    r.G_largo_no_mezcla = g0.dist === 'Intermedio' && g[1].dist === 'Cerca' && g[4].dist === 'Cerca' && N.nearInfo(el).rssi === -70;

    // I
    abre(); for (let i = 0; i < 6; i++) { t += 1000; bi._onScanFound({ deviceId: 'AA:BB:CC:DD:EE:01', nexoId: el.toUpperCase(), name: 'Ana', rssi: i % 2 ? -95 : -50, media: -70 }); }
    r.I_media = N.nearInfo(el).rssi === -70;

    // H
    abre(); await corre(3, { r: () => -70, h: () => 0, gps: [19.4326, -99.13225] }); const antes = [cada.size, oyen.devicemotion, oyen.deviceorientationabsolute, !!gps, radio[radio.length - 1]].join();
    const ve2 = async (x) => { oculta = x; document.dispatchEvent(new Event('visibilitychange')); await vuelta(); };
    await ve2(true); const dorm = [cada.size, oyen.devicemotion, oyen.deviceorientationabsolute, !!gps, radio[radio.length - 1]].join();
    t += 60000; await ve2(false); await corre(6, { r: () => -70, h: () => 0, gps: [19.4326, -99.13225] }); const vuelve = [cada.size, oyen.devicemotion, oyen.deviceorientationabsolute, !!gps, radio[radio.length - 1]].join(), sigue = !!document.getElementById('nexo-find');
    F.closeFind(); await vuelta(); const cierra = [cada.size, oyen.devicemotion, oyen.deviceorientationabsolute, !!gps, radio[radio.length - 1]].join();
    r.h = [antes, dorm, vuelve, cierra].join(' | '); r.H_no_gasta = /,1,1,true,si$/.test(antes) && /,0,0,false,no$/.test(dorm) && parseInt(dorm, 10) === parseInt(antes, 10) - 2 && vuelve === antes && sigue && cierra === dorm; // los dos relojes que quedan son los del modo (concierto.js), no de la pantalla
    r.D_nada_se_contradice = choques.length === 0; if (choques.length) r.choque = choques.length + ' ' + JSON.stringify(choques[0]);
  } catch (e) { r.error = String(e && e.stack || e).slice(0, 400); }
  global.setInterval = si; global.clearInterval = ci; console.log = olog; if (r_.scan || !oidas) r.scan = r_.scan;
  const pru = Object.keys(r).filter((k) => /^[A-I]_/.test(k)), ok = !r.error && pru.length === 14 && pru.every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('CONCIERTOGUIA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})();
