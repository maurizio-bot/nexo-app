// F-255 (dueño 28-12): cerca y por Bluetooth, la llamada y la videollamada suben solas a Wi-Fi Aware o, si alguno no lo tiene, a Wi-Fi Direct
//   video      sin Aware, con Direct y sin red: suena ya por Bluetooth y la imagen entra por el grupo; al colgar se apaga la radio
//   corte      voz: el grupo cae a mitad: sigue por Bluetooth sin quedarse callada y vuelve cuando está estable; si cae seguido, cada vez espera más
//   awfalla    los dos con Aware, pero no se monta: la misma llamada pasa a Direct
//   apagado    el Wi-Fi de B está apagado: aviso solo a B, con botón al Wi-Fi del sistema, una vez por llamada; al encenderlo sube solo
//   internet   con Direct bueno no se usa la conexión directa por internet (no gasta datos); si Direct va mal, sí
//   textos     sin llamada, escribir no monta ningún grupo (radio apagada sin uso)
//   ocupado    al contestar, la radio la tenía un archivo: al quedar libre sube sola, sin que nadie escriba ni toque nada
//   cuelga     colgar mientras se monta el grupo: la radio se apaga ya, no a los 60 s
//   ajeno      un contacto pide el grupo sin que haya llamada: no se monta
//   grande     un archivo grande al mismo contacto en la llamada va por el enlace (Wi-Fi Direct lo tiene la llamada: por él no saldría hasta colgar)
//   propio     la dirección del otro en NUESTRO grupo (192.168.49.x) no es «hay Wi-Fi local»: el enlace no se cierra por ella; la de un Wi-Fi de verdad, sí cuenta
//   tarde      la llamada baja a Bluetooth más tarde, con el Wi-Fi ya apagado: también se dice
//   espera     la llamada que vuelve de «en espera» no repite el aviso ya cerrado ni perdona un fallo reciente
// Uso: node llamadadirecto.js [dir_build] [--solo=caso]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] && process.argv[2][0] !== '-' ? process.argv[2] : path.join(__dirname, 'builds/wip'));
const solo = ((process.argv.find((x) => x.startsWith('--solo=')) || '').split('=')[1]) || '';
const base = { wifiDirect: true, readsContentFallback: true, retain: ['onPayloadReceived', 'onCaminoReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${Date.now() % 1e6} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.NEXO_FILE_REVIEW = false; win.__vozAt = [];
      win.NEXO_callMediaFactory = (o) => { let t = null, n = 0, tv = null; return { start() { const c = { codec: 'opus', video: !!o.video }; if (o.video) tv = setInterval(() => o.onVideoPacket(new Uint8Array(3000).fill(0x33)), 66); t = setInterval(() => { const f = new Uint8Array(45); f[0] = 1; f[1] = 1; f[2] = 42; f[4] = 65; f[5] = n++ & 255; f.fill(0x5a, 6); o.onPacket(f); }, 100); return Promise.resolve(c); }, play() { win.__voz = (win.__voz || 0) + 1; win.__vozAt.push(Date.now()); }, playVideo() { win.__img = (win.__img || 0) + 1; }, mute() {}, stop() { clearInterval(t); clearInterval(tv); } }; };
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.max(0.1, Math.round((Date.now() - t0) / 100) / 10); await sleep(50); } return null; }

async function caso(nombre, extra) {
  logs.length = 0;
  const radio = new Radio(), o = Object.assign({}, base, extra);
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', o), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, o));
  if (nombre === 'apagado' || nombre === 'espera') nB.opts.wifiOff = true;
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  A.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) throw new Error('no empareja');
  click(A.win, add); await sleep(2500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  click(A.win, A.win.document.querySelector('#main-contacts-list .ble-contact-row'));
  const bA = A.win.bleInterface, bB = B.win.bleInterface, nxA = bA.localNexoId.toLowerCase(), nxB = bB.localNexoId.toLowerCase();
  const mal = [], chk = (k, v) => { if (!v) mal.push(k); };
  chk('se_conocen', (await waitFor(() => bA.wifiDirect.peers.has(nxB) && bB.wifiDirect.peers.has(nxA), 20000)) !== null); await sleep(1500);
  const cam = (x) => (x.win.bleInterface.calls.call || {}).camino, grupos = () => (nA.stats.wdEnlaces || 0) + (nB.stats.wdEnlaces || 0);
  const mas = async (x, k, n) => { const v = x.win[k] || 0; return (await waitFor(() => (x.win[k] || 0) > v + n, 10000)) !== null; };
  const arriba = () => cam(A) === 'lan' && cam(B) === 'lan' && nA.stats.enlPor === 'wd';
  const llama = async (id) => {
    click(A.win, A.win.document.getElementById(id));
    chk('suena', (await waitFor(() => (bB.calls.call || {}).state === 'ringing', 15000)) !== null);
    click(B.win, B.win.document.querySelector('#nexo-call-screen .call-accept'));
    chk('hablan', (await waitFor(() => (A.win.__voz || 0) > 5 && (B.win.__voz || 0) > 5, 15000)) !== null);
  };
  const cuelga = async () => { click(A.win, A.win.document.querySelector('#nexo-call-screen .call-hangup'));
    chk('radio_apagada_al_colgar', (await waitFor(() => !bB.calls.call && !bA.caminos.enlace.act && !bB.caminos.enlace.act && !(nA.awRed && nA.awRed.size), 15000)) !== null); };

  if (nombre === 'textos') {
    const i = A.win.document.getElementById('message-input'); i.value = 'hola'; i.dispatchEvent(new A.win.Event('input', { bubbles: true })); click(A.win, A.win.document.getElementById('send-btn'));
    chk('llega', (await waitFor(async () => (await B.win.vaultLoadMessages(bA.localNexoId)).some((m) => JSON.stringify(m).indexOf('hola') >= 0), 20000)) !== null);
    await sleep(4000); chk('sin_grupo', grupos() === 0);
  }
  if (nombre === 'video') {
    await waitFor(() => A.win.document.getElementById('nexo-video-btn'), 5000);
    await llama('nexo-video-btn');
    chk('imagen', (await waitFor(() => (A.win.__img || 0) > 5 && (B.win.__img || 0) > 5, 20000)) !== null);
    chk('por_direct ' + cam(A) + cam(B), arriba()); chk('un_grupo ' + grupos(), grupos() === 1);
    const d = bA.caminos.enlace.resumen(); chk('diagnostico ' + d, /Wi-Fi Direct 1/.test(d) && /Direct en ms: acuerdo \d+ · montar el otro 1500/.test(d) && /entrar 1900 · conectar 100/.test(d) && /total \d+/.test(d) && /imagen \d+/.test(d));
    await cuelga();
  }
  if (nombre === 'awfalla') { await llama('nexo-call-btn'); chk('pasa_a_direct', (await waitFor(arriba, 25000)) !== null); await cuelga(); }
  if (nombre === 'corte') {
    await llama('nexo-call-btn');
    chk('sube', (await waitFor(arriba, 20000)) !== null); await sleep(1500);
    const hueco = (x, t0) => { const v = x.win.__vozAt.filter((t) => t >= t0 - 300); let m = 0; for (let i = 1; i < v.length; i++) m = Math.max(m, v[i] - v[i - 1]); return m; };
    const t1 = Date.now(); nA.awCorta();
    chk('baja', (await waitFor(() => cam(A) === 'ble' && cam(B) === 'ble', 5000)) !== null);
    const v1 = await waitFor(arriba, 25000); chk('vuelve', v1 !== null); await sleep(1500);
    const hA = hueco(A, t1), hB = hueco(B, t1); chk('sin_corte_de_voz ' + hA + ' ' + hB, hA < 1500 && hB < 1500);
    // cae otra vez enseguida: la siguiente vuelta espera más
    const t2 = Date.now(); nA.awCorta(); chk('baja_2', (await waitFor(() => cam(A) === 'ble' && cam(B) === 'ble', 5000)) !== null);
    chk('vuelve_2', (await waitFor(arriba, 30000)) !== null); const v2 = (Date.now() - t2) / 1000; chk('cada_vez_espera_mas ' + v1 + ' ' + v2, v2 > v1 + 3);
    chk('misma_llamada', (bA.calls.call || {}).state === 'active' && (bB.calls.call || {}).state === 'active'); chk('grupos ' + grupos(), grupos() === 3);
    const cc = bA.calls.call.cambiosCamino; chk('sin_ir_y_venir ' + cc, cc <= 5); // sube, baja, sube, baja, sube
    await cuelga();
  }
  if (nombre === 'apagado') {
    const tarj = (x) => x.win.document.getElementById('nx-wifi-llamada');
    await llama('nexo-call-btn');
    chk('aviso_en_B', (await waitFor(() => tarj(B), 12000)) !== null); chk('nada_en_A', !tarj(A)); chk('sin_grupo', grupos() === 0);
    const b = tarj(B); chk('dentro_de_la_llamada', !!(b && b.closest('#nexo-call-screen'))); chk('dice_que', !!(b && /Wi-Fi está apagado/.test(b.textContent)));
    click(B.win, b && b.querySelector('.si')); chk('abre_el_wifi', (nB.alertOpened || []).indexOf('wifi') >= 0);
    click(B.win, tarj(B) && tarj(B).querySelector('.no')); await sleep(4000); chk('una_vez', !tarj(B));
    nB.opts.wifiOff = false; nB.emit('onWifiStateChanged', { wifiOn: true });
    chk('sube_solo', (await waitFor(arriba, 25000)) !== null); await cuelga();
  }
  if (nombre === 'ocupado') {
    [bA, bB].forEach((b) => { b.wifiDirect.turno = { dir: 'in', id: 'otro', at: Date.now(), nx: 'nxotro0001' }; });
    await llama('nexo-call-btn'); await sleep(5000); chk('espera', grupos() === 0 && cam(A) === 'ble');
    [bA, bB].forEach((b) => { b.wifiDirect.turno = null; }); chk('sube_al_quedar_libre', (await waitFor(arriba, 25000)) !== null); await cuelga();
  }
  if (nombre === 'cuelga') {
    await llama('nexo-call-btn'); chk('montando', (await waitFor(() => bA.caminos.enlace.act && bB.caminos.enlace.act && !bA.caminos.enlace.act.visto, 8000)) !== null);
    click(A.win, A.win.document.querySelector('#nexo-call-screen .call-hangup')); await waitFor(() => !bA.calls.call && !bB.calls.call, 8000);
    chk('radio_apagada_ya', (await waitFor(() => !bA.caminos.enlace.act && !bB.caminos.enlace.act, 9000)) !== null); await sleep(4000); chk('sigue_apagada', !bA.caminos.enlace.act && !bB.caminos.enlace.act && !(nA.awRed && nA.awRed.size));
  }
  if (nombre === 'ajeno') {
    const e = bA.caminos.enlace; e._ctl(bA._bleReadyFor(nxB), { type: 'yq', id: 'ae0123456789abcdef', m: 'wd' }); await sleep(9000); chk('sin_grupo ' + grupos(), grupos() === 0 && !bB.caminos.enlace.act);
  }
  if (nombre === 'grande') {
    await llama('nexo-call-btn'); chk('sube', (await waitFor(arriba, 20000)) !== null);
    chk('conoce_grandes', (await waitFor(() => bA.bigFiles.peers.has(nxB), 10000)) !== null); chk('por_el_enlace ' + bA.bigFiles.route(nxB), bA.bigFiles.route(nxB) === 'lan'); await cuelga();
  }
  if (nombre === 'propio') {
    await llama('nexo-call-btn'); chk('sube', (await waitFor(arriba, 20000)) !== null); const e = bA.caminos.enlace, a = e.act;
    await bA.lan.refreshTokens(); const tk = Array.from(bA.lan.tokens.entries()).find((x) => x[1] === nxB); chk('marca', !!tk); if (tk) {
      await bA.lan._onPeer({ token: tk[0], host: '192.168.49.1', port: 41000 }); chk('sigue_sin_wifi', e.act === a && !a.wifi);
      await bA.lan._onPeer({ token: tk[0], host: '192.168.1.20', port: 41000 }); chk('uno_de_verdad', !!a.wifi); }
    await cuelga();
  }
  if (nombre === 'tarde') {
    const cB = bB.calls, nota = cB._notaCamino; cB._notaCamino = function (c) { c.camino = 'lan'; }; // de momento, no va por Bluetooth
    await llama('nexo-call-btn'); await waitFor(() => bA.calls.call.camino === 'lan', 15000);
    nB.opts.wifiOff = true; nB.emit('onWifiStateChanged', { wifiOn: false }); await sleep(4000); chk('aun_no', !B.win.document.getElementById('nx-wifi-llamada'));
    cB._notaCamino = nota; nA.awCorta(); chk('se_dice', (await waitFor(() => B.win.document.getElementById('nx-wifi-llamada'), 16000)) !== null); await cuelga();
  }
  if (nombre === 'espera') {
    await llama('nexo-call-btn'); const tj = () => B.win.document.getElementById('nx-wifi-llamada'), e = bB.caminos.enlace;
    chk('aviso', (await waitFor(tj, 12000)) !== null); click(B.win, tj() && tj().querySelector('.no')); await sleep(3500); e.failUntil['wd:' + nxA] = Date.now() + 60000;
    const c = bB.calls.state(); B.win.dispatchEvent(new B.win.CustomEvent('nexo:call', { detail: Object.assign({}, c, { id: 'clotra1', nx: 'nxotro0001' }) })); await sleep(300);
    B.win.dispatchEvent(new B.win.CustomEvent('nexo:call', { detail: c })); await sleep(5500);
    chk('no_se_repite', !tj()); chk('sigue_el_castigo', (e.failUntil['wd:' + nxA] || 0) > Date.now()); await cuelga();
  }
  if (nombre === 'internet') {
    await llama('nexo-call-btn'); chk('sube', (await waitFor(arriba, 20000)) !== null);
    const ca = bA.calls, p0 = ca.p2p; let abre = 0, lista = false; ca.p2p = { enabled: () => true, ready: () => lista, trying: () => false, start: () => { abre++; }, close() {}, send: () => Promise.resolve() };
    bA._netLlego = () => true; if (bA.net) bA.net.canReach = () => true; ca.call.p2pRetryAt = 0; ca._p2pTick(ca.call);
    chk('no_gasta_datos', abre === 0); lista = true; chk('se_queda_en_direct', /^lan:/.test(String(ca._link(nxB))));
    const cal = bA.calidad, m0 = cal.malo; cal.malo = (n, k) => k === 'lan'; chk('si_va_mal_internet', /^p2p:/.test(String(ca._link(nxB)))); cal.malo = m0; ca.p2p = p0; await cuelga();
  }
  [A, B].forEach((x) => { try { x.win.close(); } catch (e) {} });
  return { caso: nombre, fallos: mal, resultado: mal.length ? 'FALLO' : 'OK' };
}
const CASOS = [['corte', {}], ['video', {}], ['awfalla', { aware: true, awFail: true }], ['apagado', {}], ['internet', {}], ['textos', {}], ['ocupado', {}], ['cuelga', {}], ['ajeno', {}], ['grande', {}], ['propio', {}], ['tarde', {}], ['espera', {}]];
const MALOS = [];
const aparte = (n) => new Promise((ok) => { let out = ''; const h = require('child_process').spawn(process.execPath, [__filename, buildDir, '--solo=' + n]);
  h.stdout.on('data', (d) => { out += d; }); h.stderr.on('data', (d) => { out += d; }); h.on('close', (c) => { console.log(out.trim()); const m = /"fallos":(\[.+?\]),"resultado"/.exec(out); if (c !== 0) MALOS.push(n + ' ' + (m ? m[1] : 'sin resultado').slice(0, 300)); ok(c !== 0); }); });
(async () => {
  let mal = 0;
  if (solo) {
    const c = CASOS.find((x) => x[0] === solo), r = await caso(...c); console.log('CASO ' + JSON.stringify(r));
    if (r.resultado !== 'OK') { mal = 1; console.log(logs.filter((l) => /AWARE|DIRECTO|CALL\]|Error/.test(l)).slice(-25).join('\n')); }
    process.exit(mal);
  }
  const cola = CASOS.map((c) => c[0]);
  await Promise.all([0, 1, 2, 3, 4].map(async () => { while (cola.length) if (await aparte(cola.shift())) mal++; }));
  MALOS.forEach((m) => console.log('MAL ' + m)); console.log('LLAMADADIRECTO ' + JSON.stringify({ resultado: mal ? 'FALLO' : 'OK' })); process.exit(mal ? 1 : 0);
})().catch((e) => { console.log('FALLO ' + (e && e.stack)); process.exit(1); });
