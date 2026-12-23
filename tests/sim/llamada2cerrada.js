// F-29 (dueño 22-12): SEGUNDA llamada o videollamada con la app cerrada por el sistema (o abierta detrás, en otra llamada). A, B y C por
// Bluetooth y el mismo Wi-Fi; B y C son contactos de A.
//  S1 A cerrada: llama B y, sin contestar, llama C → suenan las DOS en el teléfono y la de B no queda «perdida» (sigue llamando);
//  S2 A toca «Contestar» en la de C: se abre la app y se contesta la de C, no la de B, que sigue sonando y se puede contestar;
//  S3 lo mismo en videollamada (A congelada: el mismo aviso del nativo; por Wi-Fi, que cerrada no hay en el simulador), y rechazando la primera desde el aviso: B ve «Rechazada» y la de C sigue sonando y se contesta con video;
//  S4 A hablando con B y la app oculta: llama C → aviso de LLAMADA (Contestar / Rechazar), no de mensaje; «Contestar» la descuelga y
//     B pasa a en espera;
//  S5 igual, «Rechazar»: C ve «Rechazada» y la llamada con B sigue;
//  S6 A cerrada y sin camino para el rechazo del nativo: rechaza las dos desde el aviso y abre la app → ninguna vuelve a sonar;
//  S7 suenan a la vez una de grupo (de C) y la de B: «Contestar» en la de B no contesta la de grupo; la de grupo acaba y solo se calla la suya.
// Uso: node llamada2cerrada.js <dir_build> [--case=cerrada|video|detras|rechazos|grupo]   (S1 y S2 | S3 | S4 y S5 | S6 | S7; sin --case, todos a la vez)
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const CASO = (process.argv.find((a) => a.startsWith('--case=')) || '').split('=')[1] || '';
const LOG = path.join(__dirname, 'last_logs_llamada2cerrada_' + CASO + '.txt');
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, supervisionMs: 3000, wifi: 'casa' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [], vis = {}, T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] || 'visible' });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis[name] === 'hidden' });
      win.NEXO_CALL_RING_MS = 60000;
      win.NEXO_callMediaFactory = (o) => {
        let t = null;
        return {
          opts: o,
          start() { t = setInterval(() => { const p = new Uint8Array(46); p[0] = 1; p[1] = 1; p[3] = 42; p.fill(0x5a, 4); o.onPacket(p); }, 200); return Promise.resolve({ codec: 'opus', mic: true, video: !!o.video }); },
          play() {}, playVideo() {}, mute() {}, requestKey() {}, remoteLive() { return true; }, stop() { clearInterval(t); t = null; }
        };
      };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const wait = async (fn, s) => { const t0 = Date.now(); while (Date.now() - t0 < s * 1000) { if (await fn()) return true; await sleep(150); } return !!(await fn()); };

// Sin --case: todos los casos a la vez, cada uno en su proceso
function todos() {
  const casos = ['cerrada', 'video', 'detras', 'rechazos', 'grupo'], out = { prueba: 'llamada2cerrada', build: path.basename(buildDir) }; let faltan = casos.length, bien = true;
  casos.forEach((c) => {
    const h = require('child_process').spawn(process.execPath, [__filename, buildDir, '--case=' + c], { cwd: __dirname, stdio: ['ignore', 'pipe', 'inherit'] }); let txt = '';
    h.stdout.on('data', (d) => { txt += d; });
    h.on('close', (cod) => {
      const m = txt.match(/^LLAMADA2CERRADA (.*)$/m); out[c] = m ? JSON.parse(m[1]) : 'sin resultado'; if (cod !== 0) bien = false;
      if (--faltan) return;
      fs.writeFileSync(path.join(__dirname, 'last_logs_llamada2cerrada.txt'), casos.map((x) => { try { return '== ' + x + '\n' + fs.readFileSync(path.join(__dirname, 'last_logs_llamada2cerrada_' + x + '.txt'), 'utf8'); } catch (e) { return '== ' + x + ' (sin registro)'; } }).join('\n'));
      out.resultado = bien ? 'OK' : 'FALLO'; console.log('LLAMADA2CERRADA ' + JSON.stringify(out)); process.exit(bien ? 0 : 1);
    });
  });
}
if (!CASO) todos(); else (async () => {
  const r = {}, radio = new Radio(), nat = {}, P = {};
  const fin = (ok, error) => {
    fs.writeFileSync(LOG, logs.join('\n'));
    console.log('LLAMADA2CERRADA ' + JSON.stringify(Object.assign({ prueba: 'llamada2cerrada', caso: CASO, build: path.basename(buildDir) }, r, { resultado: ok ? 'OK' : 'FALLO' }, error ? { error } : {})));
    process.exit(ok ? 0 : 1);
  };
  ['A', 'B', 'C'].forEach((n, i) => { const h = n.repeat(2); nat[n] = new NativePhone(n, [h, h, h, h, h, '0' + (i + 1)].join(':'), Object.assign({}, opts)); radio.add(nat[n]); nat[n].load(); });
  for (const n of ['A', 'B', 'C']) P[n] = await boot(n, nat[n]);
  const id = {}; ['A', 'B', 'C'].forEach((n) => { id[n] = P[n].win.bleInterface.localNexoId.toLowerCase(); });
  const doc = (n) => P[n].win.document;
  const rowOf = (n, name) => Array.from(doc(n).querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent === name);
  const chat = async (n, name) => { await wait(() => rowOf(n, name), 15); click(P[n].win, rowOf(n, name)); await sleep(500); };
  // B y C agregan a A
  for (const n of ['B', 'C']) {
    const o = n === 'B' ? 'C' : 'B';
    radio.block(nat[n], nat[o]);
    P[n].win.bleInterface.togglePanel();
    const boton = () => { const f = Array.from(doc(n).querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === 'A'); return f && f.querySelector('button'); };
    if (!(await wait(() => { if (!boton() && !P[n].win.bleInterface.isScanning) click(P[n].win, doc(n).getElementById('ble-scan-btn')); return !!boton(); }, 40))) return fin(false, n + ' no encuentra a A');
    click(P[n].win, boton()); await sleep(2000); P[n].win.bleInterface.togglePanel();
    await chat(n, 'A');
    const hola = () => { const i = doc(n).getElementById('message-input'); i.value = 'hola'; i.dispatchEvent(new P[n].win.Event('input', { bubbles: true })); click(P[n].win, doc(n).getElementById('send-btn')); };
    const tarde = CASO === 'detras' && n === 'C'; // el «hola» de C sale tarde (en el CI, con carga, llegaba con A ya oculta: su aviso de mensaje es de verdad, no de la llamada)
    if (!tarde) hola();
    const llave = (a, b) => !!(P[a].win.vaultLoadContacts().find((c) => c.name === b) || {}).publicKey;
    if (!(await wait(() => llave(n, 'A') && llave('A', n), 40))) return fin(false, 'sin llave ' + n);
    if (tarde) wait(() => vis.A === 'hidden', 3).then(() => sleep(400)).then(hola); // justo al ocultarse A, o a los 3 s
    radio.unblock(nat[n], nat[o]);
    // el «hola» ya está en A antes de seguir (su aviso, si llega con la app oculta, es de un mensaje de verdad)
    if (!(await wait(() => ((rowOf('A', n) || {}).textContent || '').includes('hola'), 40))) return fin(false, 'el hola de ' + n + ' no llega');
  }
  const lineas = (n) => [P[n].win.bleInterface.calls, P[n].win.bleInterface.calls2];
  const con = (n, otro) => { const c = lineas(n).map((x) => x.call).find((x) => x && String(x.nx).toLowerCase() === id[otro]); return c ? c.state : null; };
  const acaba = () => fin(Object.keys(r).every((k) => r[k] === true));
  const motivo = { B: '', C: '' };
  ['B', 'C'].forEach((n) => P[n].win.addEventListener('nexo:call', (e) => { const d = e.detail || {}; if (d.state === 'ended') motivo[n] = d.reason; }));
  const cierra = async () => { P.A.win.close(); nat.A.destroyActivity(); await sleep(2000); };
  const abre = async () => { nat.A.load(); P.A = await boot('A', nat.A); };
  const oculta = (on) => { vis.A = on ? 'hidden' : 'visible'; nat.A.setAppActive(!on); doc('A').dispatchEvent(new P.A.win.Event('visibilitychange')); };
  const llama = async (n, video) => {
    motivo[n] = '';
    const cs = P[n].win.bleInterface.calls;
    if (!(await wait(() => video ? cs.canVideo(id.A) : cs.canCall(id.A), 40))) return false;
    click(P[n].win, doc(n).getElementById(video ? 'nexo-video-btn' : 'nexo-call-btn'));
    return wait(() => cs.call && cs.call.state === 'calling', 5);
  };
  const suena = (n) => { const h = nat.A._avisoDe(id[n]); return h ? nat.A[h] : null; };
  const perdidas = (n) => nat.A.notifLog.filter((x) => x.missedCall && x.chatId === id[n]).length;

  // Un paso que falla acaba la prueba ahí (sin esperar a los siguientes)
  const paso = (k, v) => { r[k] = v; if (v !== true) fin(false, 'falla ' + k); };
  // S1 y S2: dos de voz con la app cerrada
  if (CASO === 'cerrada') {
  await cierra();
  paso('S1_llama_B', await llama('B')); paso('S1_suena_B', await wait(() => !!suena('B'), 20));
  paso('S1_llama_C', await llama('C')); paso('S1_suena_C', await wait(() => !!suena('C'), 20));
  paso('S1_B_sigue_sonando', !!suena('B') && perdidas('B') === 0);
  nat.A.answerFromNotification(id.C);
  paso('S2_B_aun_suena', !!suena('B'));
  await abre();
  paso('S2_contesta_C', await wait(() => con('A', 'C') === 'active' && con('C', 'A') === 'active', 25));
  paso('S2_B_sin_contestar', await wait(() => con('A', 'B') === 'ringing', 15) && con('B', 'A') === 'calling');
  const n1 = lineas('A')[0].call && String(lineas('A')[0].call.nx).toLowerCase() === id.B ? '#nexo-call-screen' : '#nexo-call2-screen';
  click(P.A.win, doc('A').querySelector(n1 + ' .call-accept'));
  paso('S2_B_se_contesta', await wait(() => con('A', 'B') === 'active' && con('B', 'A') === 'active', 15));
  paso('S2_sin_avisos', !suena('B') && !suena('C') && perdidas('B') === 0 && perdidas('C') === 0);
  return acaba();
  }

  // S3: dos videollamadas con la app congelada; la primera se rechaza desde el aviso
  if (CASO === 'video') {
  nat.A.setWifi('casa'); // el simulador solo se anuncia al arrancar (aún no eran contactos)
  if (!(await wait(() => ['B', 'C'].every((n) => P[n].win.bleInterface.calls.canVideo(id.A)), 40))) return fin(false, 'sin Wi-Fi para el video');
  oculta(true); nat.A.setFrozen(true); await sleep(500);
  paso('S3_llama_B', await llama('B', true)); paso('S3_suena_B', await wait(() => !!suena('B'), 20));
  paso('S3_llama_C', await llama('C', true)); paso('S3_suenan_video', await wait(() => !!(suena('B') && suena('C') && suena('B').video && suena('C').video), 20));
  nat.A.declineFromNotification(id.B);
  paso('S3_B_rechazada', await wait(() => motivo.B === 'rejected', 12));
  paso('S3_C_aun_suena', !!suena('C'));
  nat.A.answerFromNotification(id.C);
  nat.A.setFrozen(false); oculta(false);
  paso('S3_contesta_C', await wait(() => con('A', 'C') === 'active' && con('C', 'A') === 'active', 25));
  paso('S3_con_video', !!((lineas('A').map((x) => x.call).find((x) => x && String(x.nx).toLowerCase() === id.C) || {}).video));
  return acaba();
  }

  // S6: las dos rechazadas con la app cerrada; el rechazo del nativo no salió: lo da la app al abrirse
  if (CASO === 'rechazos') {
  await cierra(); nat.A._callNo = () => {};
  paso('S6_llama_B', await llama('B')); paso('S6_llama_C', await llama('C'));
  paso('S6_suenan', await wait(() => !!(suena('B') && suena('C')), 20));
  nat.A.declineFromNotification(id.B); nat.A.declineFromNotification(id.C);
  await abre();
  paso('S6_C_rechazada', await wait(() => motivo.C === 'rejected', 20));
  paso('S6_B_rechazada', await wait(() => motivo.B === 'rejected', 8));
  return acaba();
  }

  // S7: una de grupo (la pone C; aquí solo su estado) y la de B sonando a la vez
  if (CASO === 'grupo') {
  const g = P.A.win.bleInterface.gcall; let si = 0, no = 0;
  g.state = () => ({ state: 'ringing', host: id.C, gid: 'gr00000001', members: [id.A, id.C], video: false }); g.accept = () => { si++; }; g.reject = () => { no++; };
  oculta(true); await sleep(300);
  P.A.win.dispatchEvent(new P.A.win.CustomEvent('nexo:gcallRing', { detail: { from: id.C, gid: 'gr00000001' } }));
  paso('S7_suena_grupo', await wait(() => !!suena('C'), 5));
  paso('S7_llama_B', await llama('B')); paso('S7_suena_B', await wait(() => !!suena('B') && con('A', 'B') === 'ringing', 20));
  nat.A.answerFromNotification(id.B);
  paso('S7_contesta_B', await wait(() => con('A', 'B') === 'active', 10)); await sleep(1000);
  paso('S7_grupo_sin_contestar', si === 0 && no === 0 && !!suena('C'));
  nat.A.declineFromNotification(id.C);
  paso('S7_rechaza_grupo', await wait(() => no === 1, 3) && si === 0 && con('A', 'B') === 'active');
  P.B.win.bleInterface.calls.hangup(); await wait(() => !con('A', 'B') && !P.B.win.bleInterface.calls.call, 15);
  // el aviso del grupo lo puso el nativo y la app ya está a la vista: al acabar el grupo se calla el suyo y no el de B
  oculta(false); nat.A._incomingCall(id.C, 'C', false, 'gr00000002', {});
  P.A.win.dispatchEvent(new P.A.win.CustomEvent('nexo:gcallRing', { detail: { from: id.C, gid: 'gr00000002' } }));
  paso('S7_B_otra_vez', await llama('B')); paso('S7_B_suena', await wait(() => con('A', 'B') === 'ringing', 20));
  nat.A._incomingCall(id.B, 'B', false, 'csprueba', {});
  P.A.win.dispatchEvent(new P.A.win.CustomEvent('nexo:gcallEnded', { detail: { why: 'rejected' } })); await sleep(500);
  paso('S7_se_calla_el_grupo', !suena('C') && !!suena('B'));
  return acaba();
  }

  // S4 y S5: hablando con B y la app detrás
  await llama('B'); await wait(() => con('A', 'B') === 'ringing', 20);
  click(P.A.win, doc('A').querySelector('#nexo-call-screen .call-accept'));
  paso('S4_con_B', await wait(() => con('A', 'B') === 'active', 15));
  oculta(true); await sleep(500);
  const n0 = nat.A.notifLog.length;
  paso('S4_llama_C', await llama('C')); paso('S4_aviso_de_llamada', await wait(() => !!suena('C'), 20));
  await wait(() => con('A', 'C') === 'ringing', 10); await sleep(300);
  const deMas = nat.A.notifLog.slice(n0).filter((x) => x.chatId === id.C && !x.call);
  if (deMas.length) r.S4_avisos_de_mas = deMas.map((x) => (x.missedCall ? 'perdida' : x.callEnd ? 'fin' : x.drop ? 'quitado' : String(x.msgId).substring(0, 3) + ':' + x.text));
  paso('S4_sin_aviso_de_mensaje', !deMas.length);
  P.A.win.bleInterface.calls.mute(true); await sleep(400); // algo cambia en la primera: la segunda sigue sonando
  paso('S4_sigue_sonando', !!suena('C'));
  nat.A.answerFromNotification(id.C);
  paso('S4_contesta_C', await wait(() => con('A', 'C') === 'active' && con('C', 'A') === 'active', 15));
  paso('S4_B_en_espera', await wait(() => (P.A.win.bleInterface.calls.call || {}).userHold === true, 8));
  P.C.win.bleInterface.calls.hangup(); await wait(() => !con('A', 'C') && !P.C.win.bleInterface.calls.call, 15);
  paso('S5_llama_C', await llama('C')); paso('S5_aviso_de_llamada', await wait(() => !!suena('C'), 20));
  nat.A.declineFromNotification(id.C);
  paso('S5_C_rechazada', await wait(() => motivo.C === 'rejected', 12));
  paso('S5_B_sigue', con('A', 'B') === 'active' && con('B', 'A') === 'active' && perdidas('C') === 0);
  acaba();
})().catch((e) => { console.error(e); fs.writeFileSync(LOG, logs.join('\n')); process.exit(1); });
