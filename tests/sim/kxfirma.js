// Seguridad 07-12 (punto 1, aprobado por el dueño): el kx va FIRMADO con la clave de identidad. PRUEBA «ROJA ANTES».
// ANTES el kx no llevaba firma ni marca de tiempo: cualquiera cerca mandaba un kx con el NEXO ID de un contacto y OTRA clave y se proponía
// un «cambio de clave» (o se repetía uno viejo). AHORA (firma ECDSA sobre «nexo-kx-2|from|pk|ts|nonce», ±10 min, nonce no repetido):
//  F1 A y B se agregan de cerca: el kx de cada uno lleva firma (ks/ts/nn) y A deja a B con kxSig (sin «sin firma»); la tarjeta del
//     nativo (setKxCard) también va firmada;
//  F2 un kx «de B» SIN firma con otra clave (alguien cerca) NO propone el cambio (antes: pendingKey);
//  F3 un kx «de B» con una firma falsa NO propone nada;
//  F4 uno firmado pero de hace 20 min NO propone (viejo); uno firmado y reciente SÍ (el flujo de «clave cambiada» de siempre) y, tras
//     rechazarlo, el MISMO paquete repetido ya no lo vuelve a proponer (nonce visto);
//  F5 compatibilidad con la build anterior: un contacto sin clave recibe un kx SIN firma → primera clave (TOFU) marcada «sin firma»
//     (pkNoSig); al llegar uno firmado con esa clave se quita la marca;
//  F6 lo de verdad sigue: B escribe y A lo lee.
//  --old=<dir_build_anterior>: B con la build anterior (sin firma): se agregan igual, B queda «sin firma» en A y los mensajes van y vienen.
// Uso: node kxfirma.js <dir_build> [--old=<dir_build_anterior>]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const oldArg = process.argv.find((x) => x.startsWith('--old='));
const oldDir = oldArg ? path.resolve(oldArg.split('=')[1]) : null;
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const air = {};
const orig = NativePhone.prototype._processReceivedChunk;
NativePhone.prototype._processReceivedChunk = function (from, chunk, source) { (air[this.name] = air[this.name] || []).push(String(chunk)); return orig.call(this, from, chunk, source); };
const logs = [];
const cards = {};
async function boot(name, native, dir) {
  dir = dir || buildDir;
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(dir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(dir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin();
      pl.setKxCard = async (o) => { cards[name] = o && o.card; return { ok: true }; };
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(600); return !!row;
}
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(250); } return false; }
const b64 = (u) => Buffer.from(u).toString('base64');

(async () => {
  const radio = new Radio();
  const nat = {}, P = {};
  [['A', 'AA'], ['B', 'BB']].forEach(([n, h], i) => { nat[n] = new NativePhone(n, Array(5).fill(h).join(':') + ':0' + (i + 1), opts); radio.add(nat[n]); nat[n].load(); });
  for (const n of ['A', 'B']) P[n] = await boot(n, nat[n], n === 'B' && oldDir ? oldDir : null);
  P.A.win.bleInterface.togglePanel(); const paired = await addFound(P.A, 'B'); P.A.win.bleInterface.togglePanel();
  if (!paired) { console.log('KXFIRMA ' + JSON.stringify({ prueba: 'kxfirma', resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  await openChatWith(P.A, 'B'); await sendText(P.A, 'hola B'); await sleep(4000);
  const bi = P.A.win.bleInterface;
  const idB = P.B.win.bleInterface.localNexoId.toLowerCase();
  const cB = () => bi.getBLEContacts().find((c) => (c.nexoId || '').toLowerCase() === idB) || {};
  const r = { prueba: 'kxfirma', build: path.basename(buildDir) };
  const pkB = cB().publicKey;
  if (oldDir) { // B con la build anterior
    r.M_clave = !!pkB && cB().pkNoSig === 1 && !cB().kxSig;
    await openChatWith(P.B, 'A'); await sendText(P.B, 'respuesta de B vieja'); await sleep(4000);
    r.M_B_a_A = await waitFor(async () => (await P.A.win.vaultLoadMessages(idB.toUpperCase())).concat(await P.A.win.vaultLoadMessages(idB)).some((m) => /respuesta de B vieja/.test(m.content || '')), 8000);
    const idA = bi.localNexoId.toLowerCase();
    r.M_A_a_B = await waitFor(async () => (await P.B.win.vaultLoadMessages(idA.toUpperCase())).concat(await P.B.win.vaultLoadMessages(idA)).some((m) => /hola B/.test(m.content || '')), 8000);
    r.resultado = r.M_clave && r.M_B_a_A && r.M_A_a_B ? 'OK' : 'FALLO';
    console.log('KXFIRMA ' + JSON.stringify(r));
    process.exit(r.resultado === 'OK' ? 0 : 1);
  }
  // F1
  const allA = (air.A || []).join('\n'), nKx = (allA.match(/"type":"kx"/g) || []).length, nKs = (allA.match(/"ks":"/g) || []).length;
  r.F1_kx = [nKx, nKs];
  r.F1_kx_firmados = nKx > 0 && nKs >= nKx;
  r.F1_kxSig = cB().kxSig === pkB && !cB().pkNoSig;
  r.F1_tarjeta = /"ks":"/.test(cards.A || '') && /"nk":1/.test(cards.A || '');
  r.F1_ok = !!pkB && r.F1_kx_firmados && r.F1_kxSig && r.F1_tarjeta;
  // El atacante: su propia clave (ECDSA P-256: la pública en bruto vale igual que la ECDH)
  const S = P.A.win.crypto.subtle;
  const km = await S.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pkM = b64(new Uint8Array(await S.exportKey('raw', km.publicKey)));
  const sign = async (from, pk, ts, nn) => b64(new Uint8Array(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, km.privateKey, new TextEncoder().encode('nexo-kx-2|' + from + '|' + pk + '|' + ts + '|' + nn))));
  const feed = async (o) => { bi._prePayload({ deviceId: 'EE:EE:EE:EE:EE:09', content: JSON.stringify(Object.assign({ v: 1, type: 'kx', j: 1, rp: 1 }, o)) }); await sleep(700); };
  // F2: sin firma, otra clave
  await feed({ from: idB, pk: pkM });
  r.F2_ok = !cB().pendingKey && cB().publicKey === pkB;
  // F3: firma falsa
  await feed({ from: idB, pk: pkM, ts: Date.now(), nn: 'AAAAAAAAAAAAAAAA', ks: b64(new Uint8Array(64).fill(7)) });
  r.F3_ok = !cB().pendingKey && cB().publicKey === pkB;
  // F4: firmada y vieja; firmada y reciente; la misma repetida tras rechazar
  const tOld = Date.now() - 20 * 60 * 1000;
  await feed({ from: idB, pk: pkM, ts: tOld, nn: 'BBBBBBBBBBBBBBBB', ks: await sign(idB, pkM, tOld, 'BBBBBBBBBBBBBBBB') });
  r.F4_vieja_no = !cB().pendingKey;
  const tNow = Date.now();
  const fresh = { from: idB, pk: pkM, ts: tNow, nn: 'CCCCCCCCCCCCCCCC', ks: await sign(idB, pkM, tNow, 'CCCCCCCCCCCCCCCC') };
  await feed(fresh);
  // S9 (validador n2): el ID de B sale de su llave: otra llave de la que no sale es un impostor seguro → ni «clave cambiada»
  r.F4_reciente_propone = !cB().pendingKey && cB().publicKey === pkB;
  bi.rejectContactKey(idB);
  await feed(fresh);
  r.F4_repetida_no = !cB().pendingKey;
  r.F4_ok = r.F4_vieja_no && r.F4_reciente_propone && r.F4_repetida_no;
  // F5: compatibilidad (contacto sin clave + kx sin firma de una build anterior)
  const idX = 'nx7k3m9q2w';
  bi.addSharedContacts([{ nexoId: idX.toUpperCase(), name: 'Equis' }], null, { quiet: true });
  const cX = () => bi.getBLEContacts().find((c) => (c.nexoId || '').toLowerCase() === idX) || {};
  await feed({ from: idX, pk: pkM });
  r.F5_tofu = cX().publicKey === pkM && cX().pkNoSig === 1;
  // 3247: el chat de un contacto con la clave sin firma lo avisa (y deja de avisarlo al llegar un kx firmado)
  const aviso = () => Array.from(P.A.win.document.querySelectorAll('.e2e-text')).map((e) => e.textContent).join(' | ');
  cX().proto = 2; // (una build con el protocolo 2 y el kx aún sin firma: el aviso de «versión vieja» no lo tapa)
  await openChatWith(P.A, 'Equis'); r.F5_aviso_sin_firma = /No se pudo comprobar la llave de este contacto/.test(aviso());
  const t5 = Date.now();
  await feed({ from: idX, pk: pkM, ts: t5, nn: 'DDDDDDDDDDDDDDDD', ks: await sign(idX, pkM, t5, 'DDDDDDDDDDDDDDDD') });
  // S9: firmado con su MISMA llave pero su ID (viejo, al azar) no sale de ella: sigue «sin verificar» (número de seguridad/QR)
  r.F5_firmado_quita = !cX().kxSig && cX().pkNoSig === 1;
  await openChatWith(P.A, 'Equis'); r.F5_aviso_se_quita = /No se pudo comprobar la llave/.test(aviso());
  r.F5_ok = r.F5_tofu && r.F5_firmado_quita && r.F5_aviso_sin_firma && r.F5_aviso_se_quita;
  // F6: lo de verdad sigue
  await openChatWith(P.B, 'A'); await sendText(P.B, 'respuesta de B'); await sleep(4000);
  r.F6_ok = await waitFor(async () => (await P.A.win.vaultLoadMessages(idB.toUpperCase())).concat(await P.A.win.vaultLoadMessages(idB)).some((m) => /respuesta de B/.test(m.content || '')), 8000);
  const okAll = r.F1_ok && r.F2_ok && r.F3_ok && r.F4_ok && r.F5_ok && r.F6_ok;
  r.resultado = okAll ? 'OK' : 'FALLO';
  console.log('KXFIRMA ' + JSON.stringify(r));
  if (!okAll) console.log(logs.filter((l) => /E2E|kx/.test(l)).slice(-30).join('\n'));
  process.exit(okAll ? 0 : 1);
})().catch((e) => { console.log('KXFIRMA ' + JSON.stringify({ prueba: 'kxfirma', resultado: 'FALLO', error: String(e && e.stack) })); console.log(logs.slice(-20).join('\n')); process.exit(1); });
