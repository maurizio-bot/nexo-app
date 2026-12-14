// S4 (seguridad 3341: N10 + M5 + P-5 + P-6; diseño 16 E1): el mapeo dirección↔contacto cambiaba por una AFIRMACIÓN sin prueba. Un kx con la
// clave PÚBLICA de un contacto (cualquiera la conoce), aun con firma falsa, reapuntaba la conexión del impostor a ese contacto (y lo del
// dueño anterior de esa dirección se reenviaba); un `ni` de un contacto reapuntaba la conexión a él; el anuncio con NXID en claro
// escribía en la libreta `deviceId` y «en línea». Ahora una dirección solo pasa a ser de un contacto con PRUEBA de la pareja en ese
// enlace (el `lp` firmado del nativo → onContactLink con su NEXO ID); lo demás solo «dice ser» / «visto cerca».
// Un teléfono (A) con dos contactos B y C; X es una dirección desconocida.
//  K1  kx SIN firma con la pk de B desde X → X no queda apuntada como de B, B sigue en su dirección, 0 reenvíos        (roja en la base)
//  K2  kx con firma FALSA con la pk de B desde X → igual                                                               (roja en la base)
//  K3  kx con la pk de B desde la dirección de C → C conserva su dirección y no se le reenvía nada a nadie            (roja en la base)
//  N1  `ni` de C por la dirección de B → la dirección de B no pasa a C                                                 (roja en la base)
//  A1  anuncio con el NXID de B desde X → ni `deviceId` ni «en línea» de B cambian, X no queda apuntada como de B      (roja en la base)
//  P1  control: el nativo PRUEBA X como de B (onContactLink, enlace LISTO, 5.º campo 1) → ahora sí X es de B         (verde siempre)
//  P2  el nativo pone X a nombre de B SIN prueba (5.º campo 0) → X no pasa a ser de B                                 (roja en la base)
//  D1  (CAMBIOS 2 revisora 13-12) X consta como de C (mapeo envenenado o dirección reutilizada) y por X llega el kx de B con su clave:
//      se le pide al nativo que lo pruebe (setLinkIdentity X→B; decide él), sin tocar el mapa de la app hasta la prueba    (roja en 4553515)
//  T1  (CAMBIOS 3) 320 identidades sin clave (TOFU, las crea cualquiera): los dos mapas quedan en ≤ 300, coherentes (par borrado en los
//      dos) y B y C (contactos con clave, los más viejos) siguen                                                        (roja en 4553515)
//  T2  lo mismo con la ráfaga por _kickPeer (rt/rq/rp, kx sin clave)                                                  (roja en 4b6aa03)
// Uso: node enlacefalso.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
const b64 = (u8) => Buffer.from(u8).toString('base64');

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
  const bi = win.bleInterface;
  const r = { prueba: 'enlacefalso', build: path.basename(buildDir) };
  let resent = 0;
  bi._sendMessageNative = function () { return Promise.resolve(); };
  bi._resendPendingMessages = function () { resent++; };

  // claves de identidad (ECDSA P-256, crudas en base64, como las del kx)
  const mkPk = () => { const k = nodeCrypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }); return b64(k.publicKey.export({ format: 'der', type: 'spki' }).slice(-65)); };
  const B = 'nx0amigo0b', C = 'nx0amigo0c', pkB = mkPk(), pkC = mkPk();
  const macB = 'bbbbbbbbbb01', macC = 'cccccccccc01', macX = 'eeeeeeeeee01';
  const colon = (m) => m.replace(/(..)(?=.)/g, '$1:').toUpperCase();
  const reset = () => {
    const list = (win.vaultLoadContacts() || []).filter((c) => [B, C].indexOf(String(c.nexoId || c.deviceUUID).toLowerCase()) < 0);
    list.push({ nexoId: B.toUpperCase(), deviceUUID: B.toUpperCase(), name: 'Bea', publicKey: pkB, deviceId: colon(macB), online: false, lastSeen: 0, proto: 2 });
    list.push({ nexoId: C.toUpperCase(), deviceUUID: C.toUpperCase(), name: 'Ceci', publicKey: pkC, deviceId: colon(macC), online: false, lastSeen: 0, proto: 2 });
    win.vaultSaveContacts(list);
    bi._macToNexoId.clear(); bi._nexoIdToMac.clear();
    if (bi._linkIdFail) bi._linkIdFail.clear();
    bi._macToNexoId.set(macB, B); bi._nexoIdToMac.set(B, macB);
    bi._macToNexoId.set(macC, C); bi._nexoIdToMac.set(C, macC);
    resent = 0;
  };
  const contact = (nx) => win.vaultLoadContacts().find((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === nx) || {};
  const owner = (mac) => String(bi._macToNexoId.get(mac) || '').toLowerCase();
  const macOf = (nx) => String(bi._nexoIdToMac.get(nx) || '').toLowerCase().replace(/:/g, '');
  const devOf = (nx) => String(contact(nx).deviceId || '').toLowerCase().replace(/:/g, '');
  const feed = async (mac, obj) => {
    nA.emit('onPayloadReceived', { deviceId: colon(mac), content: JSON.stringify(obj), source: 'gatt' });
    await sleep(400);
    await bi._payloadChain; await sleep(200);
  };
  const intact = () => owner(macX) !== B && macOf(B) === macB && devOf(B) === macB && owner(macC) === C && macOf(C) === macC && devOf(C) === macC && resent === 0;
  const snap = () => ({ X: owner(macX), B: macOf(B), devB: devOf(B), dirC: owner(macC), C: macOf(C), devC: devOf(C), reenvios: resent });

  // K1: kx sin firma (build vieja o impostor) con la pk pública de B
  reset();
  await feed(macX, { v: 1, type: 'kx', from: B, pk: pkB, nm: 'Bea' });
  r.K1 = { ok: intact(), ...snap() };
  // K2: kx con firma falsa
  reset();
  await feed(macX, { v: 1, type: 'kx', from: B, pk: pkB, ts: Date.now(), nn: b64(nodeCrypto.randomBytes(12)), ks: b64(nodeCrypto.randomBytes(64)) });
  r.K2 = { ok: intact(), ...snap() };
  // K3: el kx con la pk de B llega por la dirección de C (estaba apuntada a C)
  reset();
  await feed(macC, { v: 1, type: 'kx', from: B, pk: pkB });
  r.K3 = { ok: owner(macC) === C && macOf(C) === macC && devOf(C) === macC && macOf(B) === macB && resent === 0, ...snap() };
  // N1: un `ni` de C por la dirección de B («no soy B, soy C»)
  reset();
  await feed(macB, { v: 1, type: 'ni', from: C, x: B });
  r.N1 = { ok: owner(macB) !== C && macOf(C) === macC && devOf(C) === macC, ...snap() };
  // A1: el anuncio con el NXID de B en claro desde X
  reset();
  bi.onDeviceFound({ id: colon(macX), name: 'Bea', rssi: -55, nexoId: B.toUpperCase() });
  await sleep(300);
  r.A1 = { ok: owner(macX) !== B && macOf(B) === macB && devOf(B) === macB && contact(B).online !== true, online: contact(B).online, ...snap() };
  // P1 (control): el nativo PRUEBA X como de B (lp firmado → onContactLink con su NEXO ID y el enlace LISTO)
  reset();
  nA.emit('onContactLink', { nx: B, state: 'LISTO', all: ['c:' + macX + '|LISTO|247|' + Date.now() + '|1'] });
  await sleep(600);
  r.P1 = { ok: owner(macX) === B, ...snap() };

  // P2: el nativo pone X a nombre de B SIN prueba (creído: setLinkIdentity o sin clave en el nativo) → X no pasa a ser de B
  reset();
  nA.emit('onContactLink', { nx: B, state: 'LISTO', all: ['c:' + macX + '|LISTO|247|' + Date.now() + '|0'] });
  await sleep(600);
  r.P2 = { ok: owner(macX) !== B && macOf(B) === macB && devOf(B) === macB, ...snap() };

  // D1: X apuntada a C; por X llega el kx de B (su clave, la que ya tengo) → al nativo se le pide la prueba X→B
  reset();
  bi._macToNexoId.set(macX, C);
  const ident = [], oi = nA.linkFsm.identified.bind(nA.linkFsm);
  nA.linkFsm.identified = (m, n, t) => { ident.push(String(m).toLowerCase().replace(/:/g, '') + '>' + String(n).toLowerCase()); return oi(m, n, t); };
  await feed(macX, { v: 1, type: 'kx', from: B, pk: pkB });
  nA.linkFsm.identified = oi;
  r.D1 = { ok: ident.indexOf(macX + '>' + B) >= 0 && owner(macX) === C && macOf(B) === macB && resent === 0, pedidas: ident.slice(0, 4), ...snap() };
  // T1: ráfaga de 320 identidades sin clave
  reset();
  for (let i = 0; i < 320; i++) bi._remapDevice(colon('dd' + i.toString(16).padStart(10, '0')), 'nxr' + String(i).padStart(7, '0'), 'kx');
  let coh = true;
  bi._macToNexoId.forEach((nx, mac) => { if (String(bi._nexoIdToMac.get(nx) || '').toLowerCase().replace(/:/g, '') !== mac) coh = false; });
  bi._nexoIdToMac.forEach((mac, nx) => { if (String(bi._macToNexoId.get(String(mac).toLowerCase().replace(/:/g, '')) || '') !== nx) coh = false; });
  r.T1 = { ok: bi._nexoIdToMac.size <= 300 && bi._macToNexoId.size <= 300 && coh && owner(macB) === B && macOf(B) === macB && owner(macC) === C && macOf(C) === macC,
    n_id: bi._nexoIdToMac.size, n_mac: bi._macToNexoId.size, coherentes: coh, B: macOf(B), C: macOf(C) };

  // T2 (revisora 14-12, hermano de T1): la misma ráfaga por _kickPeer (rt/rq/rp del Jump o un kx sin clave: lo que DICE el otro)
  reset();
  for (let i = 0; i < 320; i++) bi._kickPeer(colon('dc' + i.toString(16).padStart(10, '0')), 'nxk' + String(i).padStart(7, '0'));
  await sleep(300);
  let coh2 = true;
  bi._macToNexoId.forEach((nx, mac) => { if (String(bi._nexoIdToMac.get(nx) || '').toLowerCase().replace(/:/g, '') !== mac) coh2 = false; });
  r.T2 = { ok: bi._nexoIdToMac.size <= 300 && bi._macToNexoId.size <= 300 && coh2 && owner(macB) === B && macOf(B) === macB && owner(macC) === C && macOf(C) === macC,
    n_id: bi._nexoIdToMac.size, n_mac: bi._macToNexoId.size, coherentes: coh2 };

  const fallas = ['K1', 'K2', 'K3', 'N1', 'A1', 'P1', 'P2', 'D1', 'T1', 'T2'].filter((k) => !r[k].ok);
  r.resultado = fallas.length ? 'FALLA: ' + fallas.join(', ') : 'OK';
  console.log('ENLACEFALSO ' + JSON.stringify(r));
  if (fallas.length) console.log(logs.filter((l) => /SEND|E2E|kx|ADD/.test(l)).slice(-25).join('\n'));
  process.exit(fallas.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
