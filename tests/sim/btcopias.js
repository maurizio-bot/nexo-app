// 02-12 (diag. vivo 23:38–23:39 y S24 00:27:27: casi todo texto por Bluetooth necesitaba 3 reintentos, «ACK timeout reintento 1/5» ×3,
// «entregado en 4,5–5,7 s reintentos 3»; resumen S24: Bluetooth media 45 s hasta ✓✓). El nativo dice «enviado» al ENCOLAR y la app
// esperaba el acuse 1 s desde ahí: con un enlace lento (MTU 23, sobre cifrado de ~2 KB = ~100 escrituras) el texto aún no había salido y
// la app encolaba OTRA copia entera detrás, y otra: el enlace se llenaba de copias y el acuse llegaba más tarde todavía. Ahora el nativo
// no encola otra copia de un texto que aún sale (WritePacing.textKey) y la app no gasta un reintento por eso: espera lo que le falta.
// A y B solo por Bluetooth, MTU 23, ritmo de radio real (40/80 ms por escritura). A manda 3 textos cortos:
//  C1  llegan los 3;
//  C2  cada texto se encola UNA vez en la radio de A (antes, ~3–4 copias cada uno);
//  C4  los 3 acuses (✓✓) vuelven en ≤ 12 s (≤ 10 s con el protocolo 1; ver abajo): la espera del acuse aprende lo que tarda por ese enlace (antes, fija en 1 s) y el acuse va
//      delante en la cola (antes, detrás de los textos enteros).
// Contraprueba: --copias (el nativo de antes; la app es la de la build): decenas de copias (medido: 40) y solo 1 acuse en 60 s.
// 03-12 (pendiente del TRASPASO, MTU 23): además el EMPAREJADO tiene que terminar a la primera (C0 «no empareja»), y tras él el enlace
// tiene que quedar en calma (sin el bucle de kx completos entre los dos ni la foto de B agotando sus 5 reintentos).
// Uso: node btcopias.js <dir_build> [--copias]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const ANTES = process.argv.includes('--copias');
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [40, 80], ioDelay: 25, asymmetric: true, noL2: true, mtu: 23, noTor: true, copiasRepetidas: ANTES };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: (function(pl){ const o=pl.sendMessage; pl.sendMessage=function(a){ let t='?'; try{const j=JSON.parse(a.message); t=j.type+(j.c1?'/c1':'')+(j.kf?'/kf':'')+(j.rq?'/rq':'')+(j.id?'/id':'')+(j.rp?'/rp':'')+(j.lt?'/lt':'')+(j.k2?'/k2:'+String(j.k2).length:'')+(j.b2?'/b2:'+JSON.stringify(j.b2).length:''); if(j.type==='kx') t+=' @'+String(new Error().stack).split('\n').slice(2,9).map(x=>x.trim().replace(/^at /,'').replace(/\(.*\//,'(')).join(' < ');}catch(e){} logs.push(new Date().toISOString().substring(14,23)+' ['+name+'] DIAGSEND '+t+' len='+String(a.message||'').length+' dev='+a.deviceId); return o.apply(this,arguments); }; return pl; })(native.plugin()) } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 1000 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(10);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
(async () => {
  const r = { prueba: 'btcopias', build: path.basename(buildDir), antes: ANTES };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('BTCOPIAS ' + JSON.stringify({ prueba: 'btcopias', resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  // 02-12: el emparejado a veces tarda (el enlace se rehace una vez): se espera a que el contacto EXISTA antes de escribirle, y
  // a que no quede nada del arranque esperando acuse antes de medir. PORQUÉ: los 3 textos medidos salían mientras un mensaje del
  // emparejado aún se reintentaba y, según el azar, se pisaban (fallaba 3 de 4 veces sin que la app tuviera nada que ver).
  const fila = (p, n) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).some((r) => (r.querySelector('.ble-contact-name') || {}).textContent === n);
  // 03-12: el emparejado con MTU 23 TIENE que terminar (antes se repetía el escenario hasta 3 veces: ~2 de 5 corridas no emparejaban).
  // Las causas, ya arregladas: la aceptación llegaba antes que su kx y se iba a la bandeja; el mensaje largo que tardaba > 10 s se tiraba
  // a medias; la prueba de vida cortaba enlaces vivos (6 s, solo mensajes enteros); y los dos se mandaban el kx completo en bucle.
  if (await waitFor(() => fila(A, 'B'), 90000) === null) {
    fs.writeFileSync(path.join(__dirname, 'last_logs_btcopias.txt'), logs.join('\n'));
    console.log('BTCOPIAS ' + JSON.stringify({ prueba: 'btcopias', resultado: 'FALLO', error: 'no empareja' })); process.exit(1);
  }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(3000);
  await waitFor(() => fila(B, 'A'), 60000); await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(3000);
  r.enlace = await waitFor(() => !!A.win.bleInterface._bleReadyFor(idB), 60000) !== null;
  await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 30000);
  const calma = (p) => { const k = p.win.bleInterface.ackSystem; return !k || !k.pendingAcks || k.pendingAcks.size === 0; };
  // …y además 10 s seguidos sin reintentos ni reenvíos de lo pendiente en ninguno de los dos (lo del emparejado que B aún reintenta
  // —su foto, 112 trozos— se metía justo delante de los acuses medidos: 8 copias y 12 s sin que el envío medido tuviera culpa)
  const ruido = /ACK timeout|Reenviando \d+ pending|Pending fallo|aún sale por Bluetooth/;
  const quieto = () => { const t = new Date(Date.now() - 10000).toISOString().substring(14, 23); return !logs.slice(-200).some((l) => ruido.test(l) && l.substring(0, 9) >= t); };
  r.calma = await waitFor(() => calma(A) && calma(B) && quieto(), 150000) !== null;
  await sleep(2000);
  const enc0 = nA.stats.textosEncolados || 0, nlog0 = logs.length;
  await openChatWith(A, 'B');
  const textos = ['uno por bluetooth lento', 'dos por bluetooth lento', 'tres por bluetooth lento'];
  for (const t of textos) { sendText(A, t); await sleep(400); }
  r.C1_llegan_s = await waitFor(async () => { const ms = await B.win.vaultLoadMessages(idA); return textos.every((t) => ms.some((m) => m.content === t)); }, 90000);
  const tEnv = Date.now();
  r.C4_tres_acuses_s = await waitFor(() => logs.slice(nlog0).filter((l) => /\[A\]/.test(l) && /Texto entregado en/.test(l)).length >= 3, 60000);
  if (r.C4_tres_acuses_s !== null) r.C4_tres_acuses_s = Math.round((Date.now() - tEnv) / 100) / 10 + (r.C1_llegan_s || 0);
  r.copias_encoladas = (nA.stats.textosEncolados || 0) - enc0;
  r.copias_evitadas = nA.stats.copiasEvitadas || 0;
  const ent = logs.slice(nlog0).filter((l) => /\[A\]/.test(l) && /Texto entregado en/.test(l));
  r.entregas = ent.map((l) => (/entregado en (\d+) ms.*reintentos (\d+)/.exec(l) || []).slice(1).join(' ms, reintentos ')).slice(0, 6);
  r.reintentos = ent.reduce((s, l) => s + Number((/reintentos (\d+)/.exec(l) || [])[1] || 0), 0);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch|WebSocket/.test(l)).slice(0, 5);
  // los 3 textos salen una vez cada uno (≤ 4: uno de margen) y sus 3 acuses vuelven en ≤ 10 s; antes, decenas de copias y acuses perdidos
  r.C2_una_copia_por_texto = r.copias_encoladas <= 4;
  // 09-12: tope 12 s (antes 10). Con el protocolo 2 obligatorio (decisión A del dueño 08-12, f1d82b3: ya no se cifra con el 1) cada sobre
  // es más grande y con MTU 23 tarda más: medido, la build f1d82b3 sola da 10,2–10,4 s (su base 85d1eff9, 6,4 s); la de esta APK, 4,2–10,2 s.
  // Pendiente (AREAS §2): acuses más compactos con el protocolo 2 por MTU 23 para volver a ≤ 10 s.
  r.C4_acuses_a_tiempo = r.C4_tres_acuses_s !== null && r.C4_tres_acuses_s <= 12;
  const ok = r.enlace && r.C1_llegan_s !== null && (ANTES ? r.copias_encoladas > 10 : (r.C2_una_copia_por_texto && r.C4_acuses_a_tiempo)) && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BTCOPIAS ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_btcopias.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('BTCOPIAS ' + JSON.stringify({ prueba: 'btcopias', resultado: 'FALLO', error: String(e && e.message) })); console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_btcopias.txt'), logs.join('\n')); process.exit(1); });
