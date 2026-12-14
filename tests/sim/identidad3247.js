// Prueba destructiva 3247, zona 3 (IDENTIDAD: la que más reputación arriesga; bitchat y Bridgefy cayeron por suplantación). «ROJA ANTES».
//  I1 (decisión A) un mensaje CIFRADO y SIN id de alguien que no es contacto va a Solicitudes; antes lo agregaba solo con su nombre.
//  I2 una 'acc' a MI solicitud con el código de la invitación pero con una clave que NO es la de su enlace y sin firma se DESCARTA (S8);
//     antes agregaba sola. Contraprueba: con la clave de su enlace sigue agregando sola (invitacion.js I8).
//  I3 una solicitud firmada por SU clave (auto-certificada) cuyo NEXO ID no sale de esa clave: sgOk = false (antes true: «clave
//     cambiada» propuesta por cualquiera que conozca el ID). Contraprueba: con un ID que sí sale de la clave, sgOk = true.
//  I4 (decisión B) una 'acc' SIN sellar por el buzón se descarta (una 'req' por ID a secas sigue entrando).
//  I5 un kx por un PUENTE no fija la primera clave de un contacto si su ID no sale de esa clave (antes la fijaba); con un ID que sí
//     sale de ella, sí (contraprueba).
//  I6 un kx firmado y reciente ya visto NO vuelve a ser «reciente» tras reiniciar la app (nonces guardados; antes solo en memoria).
// Uso: node identidad3247.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
let RELAYS = [];
const { NostrRelay } = require('./nostr_relay');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k)); if (!a) return d; const v = a.split('=')[1]; return v === undefined ? true : Number(v); };
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } };
      win.HTMLElement.prototype.scrollTo = function () {}; if (!win.URL.createObjectURL) { win.URL.createObjectURL = () => 'blob:nexo-test'; win.URL.revokeObjectURL = () => {}; } Object.defineProperty(win.navigator, 'clipboard', { value: { writeText: async (t) => { win.__copied = t; } } }); 
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const wc = require('crypto').webcrypto;
const b64 = (u) => Buffer.from(u).toString('base64');
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
async function idFromPk(pk) { const h = new Uint8Array(await wc.subtle.digest('SHA-256', new TextEncoder().encode('NEXO-ID-v1|' + pk))); let v = 0n; for (let i = 0; i < 6; i++) v = (v << 8n) | BigInt(h[i]); let s = ''; for (let k = 0; k < 8; k++) { s = B36.charAt(Number(v % 36n)) + s; v = v / 36n; } return 'nx' + s; }
async function idKey() { const k = await wc.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); const pk = b64(new Uint8Array(await wc.subtle.exportKey('raw', k.publicKey))); return { k, pk, sign: async (txt) => b64(new Uint8Array(await wc.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, new TextEncoder().encode(txt)))) }; }
async function reqBox(me, o) { const key = await wc.subtle.importKey('raw', await wc.subtle.digest('SHA-256', new TextEncoder().encode('NEXO-REQ-ENC-v1|' + me)), 'AES-GCM', false, ['encrypt']); const iv = wc.getRandomValues(new Uint8Array(12)); const ct = new Uint8Array(await wc.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(o)))); return b64(Buffer.concat([Buffer.from(iv), Buffer.from(ct)])); }
const reqSigText = (o, to) => 'nexo-req-2|' + o.t + '|' + o.from + '|' + to + '|' + o.pk + '|' + Number(o.ts) + '|' + (o.ic || '') + '|' + (o.is || '');
const kxSigText = (p) => 'nexo-kx-2|' + p.from + '|' + p.pk + '|' + Number(p.ts) + '|' + p.nn;
async function kx(K, from) { const p = { type: 'kx', from, pk: K.pk, ts: Date.now(), nn: b64(wc.getRandomValues(new Uint8Array(12))) }; p.ks = await K.sign(kxSigText(p)); return p; }
(async () => {
  const r = { prueba: 'identidad3247', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base));
  radio.add(nA); nA.load();
  const A = await boot('A', nA);
  const bi = A.win.bleInterface, me = bi.localNexoId.toLowerCase();
  A.win.NEXO_REQ_FLOOD = { min: 0, max: 100 };
  const isContact = (id) => A.win.vaultLoadContacts().some((c) => String(c.nexoId || c.deviceUUID || '').toLowerCase() === id);
  const inBox = (id) => bi.pendingRequests().find((x) => x.id === id);
  // I1
  const M = await idKey(), idM = 'nxmal0ry01';
  bi._handlePayload({ deviceId: 'MM:MM:MM:MM:MM:01', content: JSON.stringify({ v: 1, type: 'chat', payload: { text: 'hola, soy tu banco', senderName: 'Banco', senderNexoId: idM } }), e2eSenderKey: M.pk, e2eProto: 2, e2eOk: true });
  await sleep(600);
  r.I1 = { contacto_creado: isContact(idM), en_solicitudes: !!(inBox(idM) && inBox(idM).msg) };
  // I2
  const X = await idKey(), idX = 'nx7q2w4e6r';
  A.win.localStorage.setItem('nexo_req_out', JSON.stringify([{ id: idX, at: Date.now(), ic: 'K7F3Q9WZ' }]));
  bi._onNetRequest({ id: idX, pk: X.pk, name: 'Falso', kind: 'acc', ic: 'K7F3Q9WZ' });
  await sleep(400);
  r.I2 = { agregado_solo: isContact(idX), en_bandeja: !!inBox(idX) };
  // I3 / I4: por el buzón de solicitudes (net_link._onReq), espiando lo que pasa a la app
  const seen = []; const orig = bi._onNetRequest.bind(bi); bi._onNetRequest = (info) => { seen.push(info); };
  const S = await idKey(), idS = 'nxs0lic1t0';
  const o3 = { v: 1, t: 'req', from: idS, pk: S.pk, name: 'Sin ID de su clave', ts: Date.now(), sl: 1 }; o3.sg = await S.sign(reqSigText(o3, me));
  await bi.net._onReq(await reqBox(me, o3)); await sleep(200);
  const D = await idKey(), idD = await idFromPk(D.pk);
  const o3b = { v: 1, t: 'req', from: idD, pk: D.pk, name: 'ID de su clave', ts: Date.now(), sl: 1 }; o3b.sg = await D.sign(reqSigText(o3b, me));
  await bi.net._onReq(await reqBox(me, o3b)); await sleep(200);
  const f3 = seen.find((x) => x.id === idS), f3b = seen.find((x) => x.id === idD);
  r.I3 = { llega: !!f3, sgOk_sin_id: f3 ? f3.sgOk : null, sgOk_con_id: f3b ? f3b.sgOk : null };
  const o4 = { v: 1, t: 'acc', from: idD, pk: D.pk, name: 'acc en claro', ts: Date.now() + 1 }; o4.sg = await D.sign(reqSigText(o4, me));
  const n4 = seen.length; await bi.net._onReq(await reqBox(me, o4)); await sleep(200);
  r.I4 = { acc_sin_sellar_pasa: seen.length > n4, req_sin_sellar_pasa: !!f3 };
  bi._onNetRequest = orig;
  // I5: contactos sin clave; kx por un puente
  const K5 = await idKey(), id5 = 'nxpuente05', K5b = await idKey(), id5b = await idFromPk(K5b.pk);
  const list = A.win.vaultLoadContacts().slice();
  [id5, id5b].forEach((id) => list.push({ nexoId: id, deviceUUID: id, name: id, addedAt: Date.now(), lastSeen: 0, online: false, unreadCount: 0, lastMessage: '' }));
  A.win.vaultSaveContacts(list); await sleep(200);
  await bi._kxKeyStep(await kx(K5, id5), true); await bi._kxKeyStep(await kx(K5b, id5b), true); await sleep(200);
  r.I5 = { fija_sin_id: bi._contactKey(id5) === K5.pk, fija_con_id: bi._contactKey(id5b) === K5b.pk };
  // I6
  const K6 = await idKey(), p6 = await kx(K6, 'nxnonce006');
  const a6 = await bi._kxCheck(p6); bi._kxNonces = null; delete bi._kxNonces; // «reinicio»: lo de memoria se va
  const b6 = await bi._kxCheck(p6);
  r.I6 = { primera: a6, tras_reiniciar: b6 };
  const ok = { I1: !r.I1.contacto_creado && r.I1.en_solicitudes, I2: !r.I2.agregado_solo && !r.I2.en_bandeja, /* S8 (validador 3): sin firma ni esa clave guardada → descartada, ni a la bandeja */ I3: r.I3.llega && r.I3.sgOk_sin_id === false && r.I3.sgOk_con_id === true,
    I4: !r.I4.acc_sin_sellar_pasa && r.I4.req_sin_sellar_pasa, I5: !r.I5.fija_sin_id && r.I5.fija_con_id, I6: r.I6.primera === 'fresh' && r.I6.tras_reiniciar === 'valid' };
  r.ok = ok;
  r.resultado = Object.values(ok).every(Boolean) ? 'OK' : 'FALLO';
  console.log('IDENTIDAD3247 ' + JSON.stringify(r));
  if (r.resultado !== 'OK') fs.writeFileSync(path.join(__dirname, 'last_logs_identidad3247.txt'), logs.join('\n'));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('IDENTIDAD3247 ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
