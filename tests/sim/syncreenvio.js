// 02-12 (dueño, diag. 16:24–16:30: su teléfono decía «me faltan 1 suyo» siete veces y el S23 nunca le volvió a mandar «Nada mas me
// levantas falsos»): (1) lo que la sincronía reenvió y el otro SIGUE sin tener se vuelve a mandar al minuto (luego 2, 4… hasta 30 min;
// antes, nada en 6 h); (2) un texto «ya guardado en un relé, espero ✓✓» que el otro demuestra no tener deja de contar como guardado (antes
// la sincronía lo saltaba por «en camino» y la entrega normal no lo republicaba por «ya está en el relé»: nadie lo mandaba);
// (3) con el chat abierto la comparación se pide cada 15 s y al volver a primer plano (antes solo al entrar, una vez por minuto);
// (4) dueño: sin atascar los relés: por internet, con el chat ya igual, cada 2 min, y nada mientras un relé limite.
// Uso: node syncreenvio.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base);
  radio.add(nA); nA.load();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[A] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: nA.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const bi = win.bleInterface, AS = bi.ackSystem;
  const r = { prueba: 'syncreenvio', build: path.basename(buildDir) };
  const peer = 'nx0amigo01', dev = 'net:' + peer;
  const t0 = Date.now() - 5 * 60000;
  const mk = (id, ts) => ({ id, ts, fp: 'f' + id.slice(-7), m: { _own: true, msgId: id, content: 'hola ' + id, status: 'sent' } });
  const a = mk('msg' + t0 + 'aaaaaaa', t0), b = mk('msg' + (t0 + 1000) + 'bbbbbbb', t0 + 1000);
  const S = { items: [a, b] }, day = Math.floor(t0 / 86400000);
  const theirs = {}; theirs[day] = [];
  let out = [];
  AS.sendWithRetry = function (d, txt, mid) { out.push(mid); return Promise.resolve(); };
  AS.sendChunkedMessage = function (d, txt, o, mid) { out.push(mid); return Promise.resolve(); };
  // b va «en camino» con su copia «guardada en un relé»
  const inflight = new Set([b.id]);
  bi._isMsgInFlight = (id) => inflight.has(id);
  AS._netStored = AS._netStored || new Map(); AS._netStored.set(b.id, { at: Date.now(), idx: { 0: Date.now() } });
  const realNow = win.Date.now; let shift = 0; win.Date.now = () => realNow.call(win.Date) + shift;
  const run = async () => { out = []; AS._syncApply(dev, peer, S, [day], theirs); await sleep(50); return out.slice(); };
  const v1 = await run();
  r.s1_reenvia_el_que_falta = v1.length === 1 && v1[0] === a.id;
  r.s1_relay_creencia_olvidada = !AS._netStored.has(b.id);
  r.s1_en_camino_no_duplica = v1.indexOf(b.id) < 0;
  const v2 = await run();
  r.s2_misma_vuelta_no_repite = v2.length === 0;
  shift = 61000; const v3 = await run();
  r.s3_al_minuto_otra_vez = v3.length === 1 && v3[0] === a.id;      // antes: nada en 6 h
  shift = 61000 + 61000; const v4 = await run();
  r.s4_espera_crece = v4.length === 0;                              // ahora espera 2 min
  shift = 61000 + 121000; const v5 = await run();
  r.s5_a_los_dos_min = v5.length === 1;
  win.Date.now = realNow;
  // F-1: la espera entre reenvíos es para lo que SÍ salió. Lo que no salió (sin enlace, sin acuse…) o ni se intentó (pasaba del tope de archivos por
  // vuelta) sale en la comparación siguiente; lo que ya está en su buzón de internet sí salió
  const otro = async (m, falla, S2) => { out = []; AS.sendWithRetry = (d, txt, mid) => { out.push(mid); return falla ? Promise.reject(falla) : Promise.resolve(); }; AS._syncApply(dev, peer, S2 || { items: [m] }, [day], theirs); await sleep(50); return out.slice(); };
  const c = mk('msg' + (t0 + 2000) + 'ccccccc', t0 + 2000), d = mk('msg' + (t0 + 3000) + 'ddddddd', t0 + 3000);
  await otro(c, new Error('ACK timeout')); const w1 = await otro(c); const w2 = await otro(c);
  r.s10_no_salio_no_espera = w1.length === 1 && w2.length === 0;
  await otro(d, Object.assign(new Error('En el buzón'), { code: 'IN_MAILBOX' })); r.s11_en_su_buzon_espera = (await otro(d)).length === 0;
  const fotos = Array.from({ length: 12 }, (x, i) => { const f = mk('msg' + (t0 + 4000 + i) + 'ffffff' + i.toString(36), t0 + 4000 + i); f.m.attachmentType = 'image'; f.m.attachmentPayload = 'big'; return f; });
  const oAtt = AS._syncSendAtt; let at = []; AS._syncSendAtt = (dv, nx, m) => { at.push(m.msgId); return Promise.resolve(true); };
  await otro(null, null, { items: fotos }); await sleep(200); const f1 = at.slice(); at = []; await otro(null, null, { items: fotos }); await sleep(200);
  r.fotos = [f1.length, at.length]; r.s12_lo_que_pasa_del_tope_sale_despues = f1.length === 10 && at.length === 2 && at.every((id) => f1.indexOf(id) < 0);
  // un archivo que no salió ahora (su aviso sigue en su buzón, se está subiendo…) tampoco: el ✓✓ de uno más nuevo lo encontraba «recién reenviado»
  const f13 = [mk('msg' + (t0 + 5000) + 'ggggggg', t0 + 5000)]; f13[0].m.attachmentType = 'image'; f13[0].m.attachmentPayload = 'big';
  AS._syncSendAtt = () => Promise.resolve(false); await otro(null, null, { items: f13 });
  at = []; AS._syncSendAtt = (dv, nx, m) => { at.push(m.msgId); return Promise.resolve(true); }; await otro(null, null, { items: f13 });
  r.s13_archivo_que_no_salio_no_espera = at.length === 1;
  AS._syncSendAtt = oAtt;
  // (3) F-80b (regla 1, dueño 23-12: antes, cada 15 s con el chat abierto): UNA comparación por apertura, y ninguna más aunque el chat siga abierto
  let ss = 0;
  AS.sendSessionSync = function () { ss++; };
  bi._resolveDeviceIdForNexoId = () => dev;
  win.NEXO.app.activeContact = { nexoId: peer, name: 'Amigo' };
  win.document.body.classList.add('chat-view-active');
  AS.aperturaNueva(true);
  await sleep(16000);
  r.s6_una_por_apertura = ss === 1;
  AS._apHecha(peer); ss = 0; // contestó: comparado
  await sleep(16000);
  r.s7_comparado_no_repite = ss === 0;
  // (4) dueño: «no quiero atascar los relés»: con un relé limitando, nada; al soltar, la que faltaba
  bi.net = bi.net || {}; const oLim = bi.net.relayLimitedRecently; bi.net.relayLimitedRecently = () => true;
  AS.aperturaNueva(true); ss = 0;
  await sleep(16000);
  r.s8_rele_limitando_nada = ss === 0;
  bi.net.relayLimitedRecently = oLim;
  await sleep(16000);
  r.s9_al_soltar_sale = ss === 1;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|Assembly timeout|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = Object.keys(r).filter((k) => /^s\d+_/.test(k)).every((k) => r[k] === true) && r.errores.length === 0;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('SYNCREENVIO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('SYNCREENVIO ' + JSON.stringify({ prueba: 'syncreenvio', resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) })); process.exit(1); });
