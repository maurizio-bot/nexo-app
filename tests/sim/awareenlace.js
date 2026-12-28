// F-38 parte 1 (dueño 26-12; encendido el 27-12): enlace sostenido por Wi-Fi Aware. Se apaga con localStorage nexo_aware_enlace = '0'.
//   encendido   sin Wi-Fi, los dos con Aware: el 1.er texto no espera (Bluetooth); se abre el enlace y el siguiente va por él, con acuse
//   apagado     ni se pide el enlace: todo como siempre
//   falla       Aware no se monta: los textos llegan igual por Bluetooth
//   encendido   (sigue) sin uso se cierra solo y lo siguiente llega por Bluetooth; con una llamada no se cierra
//   conwifi     ya hay Wi-Fi local: no se abre
//   wifiluego   aparece Wi-Fi local con el enlace abierto: pasan a él
//   cruce       los dos escriben a la vez: queda un enlace
//   archivo     otro archivo pide la radio de Aware: el enlace se quita y los textos siguen
//   otroviejo   el otro no lo anuncia: ni se le ofrece
//   video       (dueño 27-12) videollamada empezada sin Wi-Fi ni internet: suena ya por Bluetooth, imagen y voz por el enlace en cuanto está, nada por Bluetooth ni
//               repetido, lo de fondo espera, si el enlace muere se vuelve a abrir, al colgar la radio se apaga; videono: no se monta, sigue solo la voz y lo dice
//   grande      (parte 2) un archivo de 24 MB sale ya por Bluetooth, abre el enlace, pasa a él y mientras va no se cierra
//   grandecorte el enlace muere a mitad: sigue por Bluetooth desde lo recibido y llega
//   grandeno    por el enlace no entra otro puerto: el archivo vuelve a Bluetooth y no insiste
//   llamada     (parte 3) al llamar se abre; la voz sale ya por Bluetooth, pasa al enlace en los dos, no se cierra en llamada, y si el
//               enlace muere la llamada sigue por Bluetooth
//   llamadaapagado  apagado: la llamada por Bluetooth, como hoy
//   malwifi     (F-263, dueño 28-12) en llamada, con el Wi-Fi local enlazado pero malo: se abre el enlace y los dos pasan a él sin cortarse; al colgar vuelve el
//               Wi-Fi local; malwifino: no se monta, la llamada sigue y el Wi-Fi local vuelve; buenwifi: con el Wi-Fi bien, no se toca
//   grandeapagado  apagado: por Bluetooth, como hoy
// Uso: node awareenlace.js [dir_build] [--solo=caso]
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const solo = ((process.argv.find((x) => x.startsWith('--solo=')) || '').split('=')[1]) || '';
const base = { wifiDirect: false, readsContentFallback: true, retain: ['onPayloadReceived', 'onCaminoReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
let air = [];
const orig = NativePhone.prototype._processReceivedChunk;
NativePhone.prototype._processReceivedChunk = function (from, chunk, source) { air.push(String(chunk)); return orig.call(this, from, chunk, source); };
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.NEXO_FILE_REVIEW = false;
      win.NEXO_callMediaFactory = (o) => { let t = null, n = 0, tv = null, m = 0; return { start() { const c = { codec: 'opus', video: !!o.video }; if (o.video) tv = setInterval(() => { const f = new Uint8Array(3000).fill(0x33); m++; f[0] = m >> 16; f[1] = m >> 8 & 255; f[2] = m & 255; o.onVideoPacket(f); }, 66); t = setInterval(() => { const f = new Uint8Array(45); f[0] = 1; f[1] = 1; f[2] = 42; f[4] = 65; f[5] = n++ & 255; f.fill(0x5a, 6); o.onPacket(f); }, 100); return Promise.resolve(c); }, play() { win.__voz = (win.__voz || 0) + 1; }, playVideo(f) { win.__img = (win.__img || 0) + 1; (win.__nums = win.__nums || []).push(f[0] * 65536 + f[1] * 256 + f[2]); }, mute() {}, stop() { clearInterval(t); clearInterval(tv); } }; };
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function pickFile(p, file) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(300);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { value: [file], configurable: true });
  fin.dispatchEvent(new p.win.Event('change'));
}
const bytes = (n, k) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * k + 7) & 255; return b; };
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }

async function caso(nombre, on, extra, red) {
  air = []; logs.length = 0;
  const radio = new Radio(), o = Object.assign({}, base, { aware: true }, extra);
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', o), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, o));
  if (red) { nA.setWifi('casa'); nB.setWifi('casa'); }
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  // De fábrica, encendido (dueño 27-12): aquí solo se apaga
  (on ? (nombre === 'otroviejo' ? [B] : []) : [A, B]).forEach((x) => x.win.localStorage.setItem('nexo_aware_enlace', '0'));
  A.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) throw new Error('no empareja');
  click(A.win, add); await sleep(2500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  click(A.win, A.win.document.querySelector('#main-contacts-list .ble-contact-row'));
  const idA = A.win.bleInterface.localNexoId, nxB = B.win.bleInterface.localNexoId.toLowerCase();
  const anuncia = await waitFor(() => A.win.bleInterface.caminos.aw.peers.has(nxB), 20000);
  const manda = async (t) => { const i = A.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new A.win.Event('input', { bubbles: true })); click(A.win, A.win.document.getElementById('send-btn'));
    return waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => JSON.stringify(m).indexOf(t) >= 0), 30000); };
  const mal = [], chk = (k, v) => { if (!v) mal.push(k); };
  const arriba = (x, nx) => { const l = x.win.bleInterface.lan.links.get(nx); return !!(l && l.routable && l.up); }, enl = (x) => x.win.bleInterface.caminos.enlace;
  if (red) chk('wifi_listo', (await waitFor(() => arriba(A, nxB), 40000)) !== null);
  if (nombre === 'cruce') B.win.bleInterface.sendChatMessage(idA, 'a la vez', 'msg_cruce_1', 1).catch(() => {});
  const s1 = await manda('primero sin esperar');
  const listo = on && !extra && !red && nombre !== 'otroviejo' ? await waitFor(() => { const l = A.win.bleInterface.lan.links.get(nxB); return !!(l && l.routable); }, 20000) : (await sleep(6000), null);
  const antes = nA.stats.awTextos || 0, s2 = await manda('segundo por el enlace'), porAw = (nA.stats.awTextos || 0) - antes, pedidos = (nA.stats.awEnlaces || 0) + (nB.stats.awEnlaces || 0);
  chk('anuncia', anuncia !== null); chk('llega_1', s1 !== null); chk('llega_2', s2 !== null);
  if (nombre === 'encendido') {
    // con una llamada, aunque no se use, no se cierra; al acabar, sí
    // (la llamada de verdad, en el caso «llamada»); una llamada con OTRO contacto no lo sostiene, ni los avisos de fondo (rutas, calidad, claves)
    let hablando = true; [A, B].forEach((x) => { const b = x.win.bleInterface; b._callBusy = () => true; enl(x)._llamadaAqui = () => hablando; enl(x).sinUsoMs = 1200; if (enl(x).act) enl(x)._vigila(enl(x).act); });
    await sleep(5000); chk('en_llamada_no_se_cierra', arriba(A, nxB) && !!enl(A).act && !!enl(B).act);
    hablando = false;
    const fondo = setInterval(() => [[A, nxB], [B, idA.toLowerCase()]].forEach(([x, n]) => { if (enl(x).act) x.win.bleInterface.lan.send(n, '{"type":"rt","v":1}').catch(() => {}); }), 300);
    chk('sin_uso_se_cierra', (await waitFor(() => !enl(A).act && !enl(B).act && !A.win.bleInterface.lan.links.has(nxB) && !B.win.bleInterface.lan.links.has(idA.toLowerCase()), 20000)) !== null);
    clearInterval(fondo);
    const n3 = nA.stats.awTextos || 0; chk('llega_3', (await manda('tercero tras cerrar')) !== null); chk('el_tercero_por_bluetooth', (nA.stats.awTextos || 0) === n3);
  }
  if (nombre === 'wifiluego') { // entran los dos a la misma red con el enlace abierto: pasan al Wi-Fi local, que va antes
    chk('enlace', listo !== null); nA.setWifi('casa'); nB.setWifi('casa');
    const wf = (x, n) => { const l = x.win.bleInterface.lan.links.get(n); return !!(l && l.up && l.routable && !l.aw); };
    chk('pasa_al_wifi', (await waitFor(() => wf(A, nxB) && wf(B, idA.toLowerCase()) && !enl(A).act && !enl(B).act, 40000)) !== null); chk('llega_3', (await manda('tercero por el Wi-Fi')) !== null);
  }
  if (nombre === 'conwifi') { chk('no_se_abre', pedidos === 0 && !enl(A).act && !enl(B).act); chk('sigue_el_wifi', arriba(A, nxB)); }
  if (nombre === 'cruce') { chk('uno_solo', listo !== null && pedidos === 1 && !!enl(A).act && !!enl(B).act && enl(A).act.id === enl(B).act.id); chk('por_aware', porAw > 0); }
  if (nombre === 'archivo') {
    const aw = A.win.bleInterface.caminos.aw; chk('toma_la_radio', listo !== null && aw._tomar('out', 'f1', 'nxotro0001') === true && !enl(A).act);
    chk('se_quita', (await waitFor(() => !A.win.bleInterface.lan.links.has(nxB), 10000)) !== null); chk('llega_3', (await manda('tercero sin enlace')) !== null); chk('no_se_reabre', !enl(A).act); aw._soltar('out', 'f1');
  }
  if (/^grande/.test(nombre)) {
    const gA = A.win.bleInterface.bigFiles, st = () => Object.keys(gA.st).map((k) => gA.st[k])[0] || {}, llego = () => Array.from((nB.big || new Map()).values()).some((x) => x.done);
    if (on) { chk('enlace_primero', (await waitFor(() => arriba(A, nxB) && enl(A).act && enl(A).act.visto, 25000)) !== null); enl(A).cierra('prueba'); await waitFor(() => !arriba(A, nxB) && !enl(B).act, 10000); }
    [A, B].forEach((x) => { enl(x).sinUsoMs = 1500; });
    // «grandeno»: el aviso «recibido» del nativo de B se queda en el puente (lo que hace la carga) hasta que la prueba lo suelta
    let suelta = () => {}; if (nombre === 'grandeno') { const emB = nB.emit, cola = []; nB.emit = function (ev, d) { if (ev === 'onBigDone' && d && d.dir === 'in' && d.ok) { cola.push([ev, d]); return; } return emB.call(this, ev, d); };
      suelta = () => { nB.emit = emB; cola.splice(0).forEach((x) => nB.emit(x[0], x[1])); return true; }; }
    await pickFile(A, new A.win.File([bytes(24 * 1048576, 31)], 'grande.bin', { type: 'application/octet-stream' }));
    const vias = new Set(); let cortado = false;
    const t = await waitFor(() => { const s = st(); if (s.state === 'sending') vias.add(s.via); if (s.via === 'lan' && s.state === 'sending' && s.bytes > 8e6 && nombre === 'grandecorte' && !cortado) { cortado = true; nA.awCorta(); } return llego() && s.state === 'done'; }, 75000);
    chk('grande_llega ' + JSON.stringify(st()), t !== null);
    const n = nA.stats.awGrandes || 0;
    if (nombre === 'grandeapagado') chk('como_hoy', n === 0 && vias.size === 1 && vias.has('l2') && !(nA.stats.awEnlaces || nB.stats.awEnlaces));
    else chk('sale_ya_por_bluetooth', vias.has('l2'));
    if (nombre === 'grande') { chk('pasa_al_enlace', n === 1 && st().via === 'lan'); chk('sin_uso_se_cierra', (await waitFor(() => !enl(A).act && !enl(B).act, 15000)) !== null); }
    { const gB = B.win.bleInterface.bigFiles, id = Object.keys(gB.st)[0], estB = () => (gB.state(id) || {}).state;
      // el nativo de B ya lo tiene, pero su app se entera por el puente: el «recibido» se espera en la app. Con el orden malo (el fallo de otro intento, antes) también acaba en recibido
      if (nombre === 'grandeno') { chk('aviso_en_el_puente ' + estB(), estB() !== 'done'); gB._done({ id, dir: 'in', ok: false, error: 'Accept timed out' }); suelta(); }
      chk('la_app_lo_apunta ' + estB(), (await waitFor(() => estB() === 'done', 60000)) !== null);
      gB._done({ id, dir: 'in', ok: false, error: 'Accept timed out' }); chk('lo_recibido_no_pasa_a_fallido', estB() === 'done'); }
    if (nombre === 'grandecorte') { chk('hubo_corte', cortado); chk('sigue_desde_lo_recibido ' + nA.stats.bigFrom, (nA.stats.bigFrom || []).slice(-1)[0] > 8e6); }
    if (nombre === 'grandeno') { chk('no_por_el_enlace', n === 0 && st().via === 'l2'); chk('no_insiste', logs.filter((l) => /por el enlace.*no pasa/.test(l)).length === 1); }
    chk('llega_3', (await manda('tercero tras el grande')) !== null);
  }
  if (nombre === 'wifivideo') { // la referencia: lo mismo por el Wi-Fi local de siempre
    const cb = B.win.bleInterface.calls, tq = Date.now(); let tS = 0; click(A.win, A.win.document.getElementById('nexo-video-btn'));
    while (!tS && Date.now() - tq < 15000) { if ((cb.call || {}).state === 'ringing') { tS = Date.now() - tq; click(B.win, B.win.document.querySelector('#nexo-call-screen .call-accept')); } await sleep(20); }
    chk('imagen', (await waitFor(() => B.win.__img, 15000)) !== null); console.log('TIEMPOS wifi: suena ' + tS + ' ms, primera imagen ~' + (Date.now() - tq) + ' ms'); click(A.win, A.win.document.querySelector('#nexo-call-screen .call-hangup')); await sleep(1000);
  }
  if (/^video/.test(nombre)) { // F-38 (dueño 27-12): empezar una videollamada sin Wi-Fi ni internet, solo con Wi-Fi Aware, y con el gasto de siempre
    const ca = A.win.bleInterface.calls, cb = B.win.bleInterface.calls, tipo = (l) => l.filter((x) => /"type":"vf"/.test(x)), boton = A.win.document.getElementById('nexo-video-btn');
    const imgs = async (x) => { const v = x.win.__img || 0; return (await waitFor(() => (x.win.__img || 0) > v + 8, 8000)) !== null; };
    if (listo !== null || enl(A).act) { enl(A).cierra('prueba'); await waitFor(() => !arriba(A, nxB) && !enl(B).act && !enl(A).act, 10000); }
    if (nombre === 'videono') nA.opts.awFail = nB.opts.awFail = true;
    chk('sin_otro_camino', !ca.canVideo(nxB) && ca.canCall(nxB));
    const e0 = nA.stats.awEnlaces || 0, e1 = nB.stats.awEnlaces || 0; air = []; let sono = 0;
    const mira = setInterval(() => { if (cb.call) sono++; }, 50);
    click(A.win, boton); click(A.win, boton); // dos toques seguidos: una sola
    // De tocar a sonar y a la primera imagen, con la radio apagada antes. Suena ya por Bluetooth, sin esperar al enlace
    const tq = Date.now(); let tS = 0, tI = 0; const reloj = setInterval(() => { if (!tS && (cb.call || {}).state === 'ringing') { tS = Date.now() - tq; click(B.win, B.win.document.querySelector('#nexo-call-screen .call-accept')); } if (!tI && B.win.__img) { tI = Date.now() - tq; clearInterval(reloj); } }, 20);
    if (nombre === 'videono') {
      chk('lo_dice', (await waitFor(() => /Sin video: los teléfonos no lograron conectarse por Wi-Fi/.test(A.win.document.body.textContent), 30000)) !== null); chk('suena_igual', sono > 0); chk('hablan', (await waitFor(() => (A.win.__voz || 0) > 8 && (B.win.__voz || 0) > 8, 15000)) !== null);
      chk('ni_una_imagen_suelta', !B.win.__img && !ca._camSlidesLinkOk(ca._link(nxB), nxB) && !cb._camSlidesLinkOk(cb._link(idA), idA)); chk('sigue', (ca.call || {}).state === 'active');
      click(A.win, A.win.document.querySelector('#nexo-call-screen .call-hangup')); await waitFor(() => !cb.call, 10000);
    } else {
      chk('suena', (await waitFor(() => tS, 15000)) !== null); chk('es_video', !!(cb.call && cb.call.video)); await waitFor(() => tI, 20000); const tE = Math.round(enl(A).cuenta.montar * 1000);
      console.log('TIEMPOS video: suena ' + tS + ' ms, enlace ' + tE + ' ms, primera imagen ' + tI + ' ms'); chk('suena_sin_esperar_al_enlace ' + tS, tS > 0 && tS < 1500 && tS < tE); chk('imagen_al_estar_el_enlace ' + tI, tI > 0 && tI < tE + 1500);
      chk('imagen_de_verdad', (await imgs(B)) && (await imgs(A))); chk('por_el_enlace', enl(A).va(nxB) && ca.call.camino === 'lan' && cb.call.camino === 'lan');
      chk('un_enlace', (nA.stats.awEnlaces || 0) + (nB.stats.awEnlaces || 0) - e0 - e1 === 1);
      // gasto: nada de la llamada por Bluetooth (ni repetido), y lo de fondo por Bluetooth para él no hace falta que espere
      air = []; const g0 = B.win.__img || 0, r0 = ca.stats.sent; await sleep(4000);
      chk('nada_por_bluetooth ' + tipo(air).length, tipo(air).length === 0); chk('bluetooth_libre', !A.win.bleInterface._callUsesBle());
      // lo que no urge espera a colgar, sin búsquedas de Bluetooth, y para el chip y la calidad es un camino directo como el Wi-Fi local
      const bA = A.win.bleInterface, busca = () => nA.stats.scans || 0, b0 = busca(); chk('lo_de_fondo_espera', bA._frenoEspera('fenix', 'nxotro0001') && bA._frenoEspera('calendario', 'nxotro0001') && !bA._llamadaSinCamino());
      await sleep(3000); chk('sin_busquedas ' + (busca() - b0), busca() === b0); chk('camino_directo', /^lan:/.test(String(ca._link(nxB))) && ca._videoLinkOk(ca._link(nxB), nxB) && !ca._camSlidesLinkOk(ca._link(nxB), nxB));
      chk('una_app_quieta_por_bluetooth ' + air.length, air.length < 12);
      const nums = B.win.__nums || []; chk('ninguna_repetida', new Set(nums).size === nums.length && (B.win.__img || 0) > g0 && ca.stats.sent > r0);
      nA.awCorta(); chk('se_corta', (await waitFor(() => !enl(A).va(nxB) && !enl(B).va(idA.toLowerCase()), 5000)) !== null);
      chk('sin_fotos_sueltas', !ca._camSlidesLinkOk(ca._link(nxB, true), nxB) && !cb._camSlidesLinkOk(cb._link(idA, true), idA) && !!ca._link(nxB, true)); // cayó: sigue la voz, y el video vuelve solo
      chk('se_vuelve_a_abrir', (await waitFor(() => enl(A).va(nxB) && ca.call && ca.call.camino === 'lan', 25000)) !== null); chk('sigue_la_imagen', await imgs(B));
      chk('misma_llamada', (ca.call || {}).state === 'active' && (cb.call || {}).state === 'active');
      const t0 = Date.now(); click(A.win, A.win.document.querySelector('#nexo-call-screen .call-hangup'));
      chk('radio_apagada_al_colgar', (await waitFor(() => !cb.call && !enl(A).act && !enl(B).act && !(nA.awRed && nA.awRed.size), 15000)) !== null); const seg = (Date.now() - t0) / 1000; chk('pronto ' + seg, seg < 12);
      const d = enl(A).resumen(); chk('diagnostico ' + d, /^enlaces \d.*llamadas [\d.]+ MB a [\d.]+ Mb\/s/.test(d) && /mensajes y avisos \d/.test(d));
    }
    clearInterval(mira); chk('llega_3', (await manda('tercero tras la videollamada')) !== null);
  }
  if (/^llamada/.test(nombre)) {
    const cam = (x) => (x.win.bleInterface.calls.call || {}).camino, voz = async (x) => { const v = x.win.__voz || 0; return (await waitFor(() => (x.win.__voz || 0) > v + 8, 8000)) !== null; };
    if (on) { chk('enlace_primero', (await waitFor(() => arriba(A, nxB) && enl(A).act && enl(A).act.visto, 25000)) !== null); enl(A).cierra('prueba'); await waitFor(() => !arriba(A, nxB) && !enl(B).act, 10000); }
    [A, B].forEach((x) => { enl(x).sinUsoMs = 1200; });
        click(A.win, A.win.document.getElementById('nexo-call-btn'));
    chk('suena', (await waitFor(() => (B.win.bleInterface.calls.call || {}).state === 'ringing', 15000)) !== null);
    click(B.win, B.win.document.querySelector('#nexo-call-screen .call-accept'));
    chk('hablan', (await voz(A)) && (await voz(B)));
    if (!on) { chk('como_hoy ' + cam(A), cam(A) === 'ble' && cam(B) === 'ble' && !(nA.stats.awEnlaces || nB.stats.awEnlaces)); }
    else {
      chk('pasa_al_enlace ' + cam(A) + cam(B), (await waitFor(() => cam(A) === 'lan' && cam(B) === 'lan' && enl(A).va(nxB), 20000)) !== null);
      await sleep(3000); chk('no_se_cierra', !!enl(A).act && !!enl(B).act && cam(A) === 'lan'); chk('se_oyen', (await voz(A)) && (await voz(B)));
      const e = A.win.bleInterface.calls, p1 = e.p2p; e.p2p = { ready: () => true }; chk('directa_por_internet_detras', /^lan:/.test(String(e._link(nxB)))); 
      const g = A.win.bleInterface.gcall, gp = g._p2p; g._p2p = { ready: () => true }; e.p2p = null; chk('directa_detras_en_grupo', /^lan:/.test(String(g._link(nxB)))); g._p2p = gp;
      let abre = null; const bA = A.win.bleInterface, nl = bA._netLlego, cr = bA.net && bA.net.canReach; if (bA.net) bA.net.canReach = () => true; bA._netLlego = () => true;
      e.p2p = { enabled: () => true, ready: () => false, trying: () => false, start: (n) => { abre = n; } }; const ra = e.call.p2pRetryAt; e.call.p2pRetryAt = 0; e._p2pTick(e.call); chk('sin_gastar_datos', abre === null); // F-255 (dueño 28-12): con la misma calidad se queda en el enlace
      e.call.p2pRetryAt = ra; bA._netLlego = nl; if (bA.net) bA.net.canReach = cr; e.p2p = p1;
      nA.awCorta(); chk('sigue_por_bluetooth', (await waitFor(() => cam(A) === 'ble' && cam(B) === 'ble', 8000)) !== null && (await voz(A)) && (await voz(B)));
    }
    chk('misma_llamada', (A.win.bleInterface.calls.call || {}).state === 'active' && (B.win.bleInterface.calls.call || {}).state === 'active');
    click(A.win, A.win.document.querySelector('#nexo-call-screen .call-hangup'));
    chk('acaba', (await waitFor(() => !B.win.bleInterface.calls.call && !enl(A).act && !enl(B).act, 15000)) !== null);
    chk('llega_3', (await manda('tercero tras la llamada')) !== null);
  }
  if (/^(mal|buen)wifi/.test(nombre)) {
    const los = [[A, nxB], [B, idA.toLowerCase()]], cam = (x) => (x.win.bleInterface.calls.call || {}).camino, voz = async (x) => { const v = x.win.__voz || 0; return (await waitFor(() => (x.win.__voz || 0) > v + 8, 8000)) !== null; };
    if (nombre !== 'buenwifi') los.forEach(([x, n]) => { const k = x.win.bleInterface.calidad.c, r0 = k.rango.bind(k); k.rango = (q, c) => { const l = x.win.bleInterface.lan.links.get(n); return c === 'lan' && l && !l.aw ? 'm' : r0(q, c); }; });
    if (nombre === 'malwifino') los.forEach(([x]) => { x.win.Capacitor.Plugins.NexoBLE.caminoSend = () => sleep(1500).then(() => Promise.reject(Object.assign(new Error('no se formó el enlace'), { code: 'AW_NDP' }))); }); // se ponen de acuerdo y no se logra unir
    click(A.win, A.win.document.getElementById('nexo-call-btn'));
    chk('suena', (await waitFor(() => (B.win.bleInterface.calls.call || {}).state === 'ringing', 15000)) !== null);
    click(B.win, B.win.document.querySelector('#nexo-call-screen .call-accept')); chk('hablan', (await voz(A)) && (await voz(B)));
    const va = () => los.every(([x, n]) => enl(x).va(n) && cam(x) === 'lan');
    if (nombre === 'malwifi') { chk('pasa_al_enlace', (await waitFor(va, 30000)) !== null); await sleep(4000); chk('se_queda', va()); }
    if (nombre === 'malwifino') { chk('se_intento', (await waitFor(() => logs.some((l) => /AW_NDP/.test(l)), 30000)) !== null); chk('vuelve_el_wifi', (await waitFor(() => los.every(([x, n]) => arriba(x, n)), 20000)) !== null); }
    if (nombre === 'buenwifi') { await sleep(14000); chk('no_se_toca', !enl(A).act && !enl(B).act && !(nA.stats.awEnlaces || nB.stats.awEnlaces) && cam(A) === 'lan' && cam(B) === 'lan'); }
    chk('se_oyen', (await voz(A)) && (await voz(B))); chk('misma_llamada', los.every(([x]) => (x.win.bleInterface.calls.call || {}).state === 'active'));
    click(A.win, A.win.document.querySelector('#nexo-call-screen .call-hangup'));
    chk('acaba', (await waitFor(() => !B.win.bleInterface.calls.call && !enl(A).act && !enl(B).act, 15000)) !== null);
    chk('wifi_al_colgar', (await waitFor(() => los.every(([x, n]) => arriba(x, n) && !enl(x).va(n)), 40000)) !== null); chk('llega_3', (await manda('tercero tras la llamada')) !== null);
  }
  if (nombre === 'otroviejo') chk('ni_se_pide', pedidos === 0 && !air.some((x) => x.indexOf('"k":"ae"') >= 0));
  if (nombre === 'apagado') { const malos = air.filter((x) => /"aw":2|"k":"ae"/.test(x)); chk('kx_igual ' + [enl(A).pares.size, enl(B).pares.size, malos.slice(0, 2)].join(), !enl(A).pares.size && !enl(B).pares.size && !malos.length); }
  if (nombre === 'encendido') { chk('se_abre_el_enlace', listo !== null && pedidos === 1); chk('el_segundo_va_por_aware', porAw > 0); }
  if (nombre === 'apagado') { chk('ni_se_pide', pedidos === 0); chk('nada_por_aware', !nA.stats.awTextos); }
  if (nombre === 'falla') { chk('se_intento', pedidos > 0 || logs.some((l) => /AW_/.test(l))); chk('nada_por_aware', !nA.stats.awTextos); }
  [A, B].forEach((x) => { try { x.win.close(); } catch (e) {} });
  return { caso: nombre, anuncia, s1, listo, s2, porAw, pedidos, fallos: mal, resultado: mal.length ? 'FALLO' : 'OK' };
}
const CASOS = [['video', true, {}], ['videono', true, {}], ['wifivideo', true, null, true], ['encendido', true], ['wifiluego', true], ['apagado', false], ['falla', true, { awFail: true }], ['conwifi', true, null, true], ['cruce', true], ['archivo', true], ['otroviejo', true],
  ['malwifi', true, null, true], ['malwifino', true, null, true], ['buenwifi', true, null, true], ['llamada', true, {}], ['llamadaapagado', false, {}], ['grande', true, { awBps: 4e6 }], ['grandecorte', true, { awBps: 4e6, l2Bps: 3e6 }], ['grandeno', true, { awPuertoNo: true, l2Bps: 3e6 }], ['grandeapagado', false, { l2Bps: 3e6 }]];
// Cada caso en su proceso (cada uno tiene su aire y sus teléfonos), de cuatro en cuatro
const MALOS = [];
const aparte = (n) => new Promise((ok) => { let out = ''; const h = require('child_process').spawn(process.execPath, [__filename, buildDir, '--solo=' + n]);
  h.stdout.on('data', (d) => { out += d; }); h.stderr.on('data', (d) => { out += d; }); h.on('close', (c) => { console.log(out.trim()); const m = /"fallos":(\[.+?\]),"resultado"/.exec(out); if (c !== 0) MALOS.push(n + ' ' + (m ? m[1] : 'sin resultado').slice(0, 300)); ok(c !== 0); }); });
(async () => {
  let mal = 0;
  if (solo) {
    const c = CASOS.find((x) => x[0] === solo), r = await caso(...c); console.log('CASO ' + JSON.stringify(r));
    if (r.resultado !== 'OK') { mal = 1; console.log(logs.filter((l) => /AWARE|WIFI|Error/.test(l)).slice(-25).join('\n')); }
    process.exit(mal);
  }
  const cola = CASOS.map((c) => c[0]).filter((n) => !process.env.CASOS || process.env.CASOS.split(',').indexOf(n) >= 0);
  await Promise.all([0, 1, 2, 3].map(async () => { while (cola.length) if (await aparte(cola.shift())) mal++; }));
  MALOS.forEach((m) => console.log('MAL ' + m)); console.log('AWAREENLACE ' + JSON.stringify({ resultado: mal ? 'FALLO' : 'OK' })); process.exit(mal ? 1 : 0);
})().catch((e) => { console.log('FALLO ' + (e && e.stack)); process.exit(1); });
