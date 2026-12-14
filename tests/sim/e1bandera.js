// S2 de la cola de seguridad 3341, condición 2 de la revisora (APROBACIONES 13-12 14:35, roja D): la bandera 'c1' del kx («ya hablo el sobre
// de control C1») NO se puede bajar. Hoy la firma del kx cubre solo «nexo-kx-2|from|pk|ts|nn»: cualquier otra bandera se quita de un kx
// FIRMADO de verdad sin romper la firma, y un kx sin firma también llega. Si 'c1' se pudiera bajar así, se reabriría el E1 de control.
//  D  A y B (apps de hoy) ya se hablaron; a A le llegan (a) un kx SIN firma de «B» sin 'c1' y (b) el kx firmado de B con 'c1' QUITADO;
//     después, unas credenciales de Wi-Fi Direct 'wa' en E1 con la llave de pareja A–B (antes del corte) → A NO se une.  (rojo antes: se une)
// Uso: node e1bandera.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { wifiDirect: true, readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChat(p) { click(p.win, p.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(600); }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; } catch (e) {} await sleep(250); } return null; }
const banner = (p) => ((p.win.document.querySelector('#e2e-banner .e2e-text') || {}).textContent || '');

const subtle = globalThis.crypto.subtle;
const b64 = (u) => Buffer.from(u).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
(async () => {
  const r = { prueba: 'e1bandera', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const biA = A.win.bleInterface;
  const kxs = [];
  const preA = biA._prePayload.bind(biA);
  biA._prePayload = function (d) { try { const o = JSON.parse(String((d && (d.content || d.data)) || '')); if (o && o.type === 'kx' && o.ks) kxs.push({ d: Object.assign({}, d), o }); } catch (e) {} return preA(d); };
  biA._setupNativePayloadListener();
  biA.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !biA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(2500);
  biA.togglePanel();
  const idA = biA.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  await openChat(A); sendText(A, 'hola'); await sleep(3000); await closeChat(A);
  r.B_conoce_A_s = await waitFor(() => (B.win.vaultLoadContacts().find((c) => String(c.nexoId).toLowerCase() === idA) || {}).proto === 2, 15000);
  r.kx_firmado_de_B = await waitFor(() => kxs.some((x) => String(x.o.from).toLowerCase() === idB), 15000);
  const k = kxs.filter((x) => String(x.o.from).toLowerCase() === idB).pop();
  A.win.NEXO_E1_CUTOFF = Date.now() + 30 * 86400000; // antes del corte de recibir el 1: no es el corte lo que debe frenarlo
  if (k) {
    const entra = (o) => { const s = JSON.stringify(o); return preA(Object.assign({}, k.d, { content: s, data: s })).then((x) => { if (x) return biA._handlePayload(x); }); };
    const sinFirma = Object.assign({}, k.o); delete sinFirma.c1; delete sinFirma.ks; delete sinFirma.ts; delete sinFirma.nn;
    await entra(sinFirma); await sleep(800);
    const sinC1 = Object.assign({}, k.o); delete sinC1.c1;
    await entra(sinC1); await sleep(800);
  }
  // 'wa' en E1 con la llave de pareja A–B (la misma en los dos sentidos: se arma con la privada de A y parts[1] = la pública de B)
  const cB = A.win.vaultLoadContacts().find((c) => String(c.nexoId).toLowerCase() === idB) || {};
  let c = null;
  try {
    const idf = JSON.parse(nA.files.get('nexo_e2e_identity.json'));
    const priv = await subtle.importKey('jwk', idf.priv, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const peer = await subtle.importKey('raw', unb64(cB.publicKey), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const hk = await subtle.importKey('raw', await subtle.deriveBits({ name: 'ECDH', public: peer }, priv, 256), 'HKDF', false, ['deriveKey']);
    const key = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode('NEXO-E2E-v1|' + [idf.pub, cB.publicKey].sort().join('|')) }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ s: 'DIRECT-ab', p: 'clave1234', o: 8988, t: 'ab'.repeat(16) }))));
    c = 'E1:' + cB.publicKey + ':' + b64(iv) + ':' + b64(ct);
  } catch (e) { r.error_e1 = String(e && e.message); }
  r.armado_E1 = !!c;
  const wd = biA.wifiDirect;
  wd.status = { supported: true, granted: true, wifiOn: true }; wd._statusAt = Date.now() + 3600000; wd.peers.add(idB);
  wd._ensurePermission = () => Promise.resolve(true); wd._refreshStatus = () => Promise.resolve({ wifiOn: true });
  wd._ctl = () => Promise.resolve(); // la oferta no sale: B no contesta con las suyas de verdad
  const dev = k ? k.d.deviceId : null;
  const antes = nA.calls.filter((x) => x.name === 'wifiDirectSend').length;
  if (dev && c) {
    wd.send(dev, 'dban1', 'x'.repeat(300000), {}).catch(() => {});
    await sleep(100);
    wd.handle({ type: 'wa', id: 'dban1', c, from: idB, v: 1 }, dev);
  }
  await sleep(1500);
  r.uniones = nA.calls.filter((x) => x.name === 'wifiDirectSend').length - antes;
  r.D_c1_no_se_baja = r.uniones === 0;
  r.errores = logs.filter((l) => /TypeError|undefined is not/.test(l)).slice(0, 4);
  const ok = r.B_conoce_A_s !== null && r.kx_firmado_de_B !== null && r.armado_E1 && !!dev && r.D_c1_no_se_baja && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('E1BANDERA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_e1bandera.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('E1BANDERA ' + JSON.stringify({ prueba: 'e1bandera', resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(path.join(__dirname, 'last_logs_e1bandera.txt'), logs.join('\n')); process.exit(1); });
