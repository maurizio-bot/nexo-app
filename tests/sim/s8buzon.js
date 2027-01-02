// S8 (cola de seguridad, privado seguridad/COLA_3341.md: E-7 + P-12 + P-13 + P-16) — el buzón de solicitudes por NEXO ID.
// Un teléfono en jsdom; se prueba la LÓGICA de net_req / net_link / ble_links (la cripto es la real de webcrypto):
//  B1 (reqpelada, P-12)  una 'req' por ID a secas (sin clave del otro) va cifrada con una clave que sale del ID (cualquiera la abre):
//                        solo puede llevar v/t/from/pk/name/ts/to/sl/sg; tel/correo enmascarados, código y secreto del enlace (ph/em/ic/is) NO;
//  B2 (sellarplantada, P-13) _sealKeyFor solo sella a la clave de un CONTACTO: una clave solo oída de cerca (kx) o la de una solicitud
//                        de la bandeja (sin aceptar) no sirve (quien la plantó leería lo sellado y el dueño del ID no);
//  B3 (invitacosecha, P-16) el código de mi enlace NO se gasta al llegar una solicitud: se gasta al ACEPTARLA; y solo cuenta como
//                        «aceptó tu invitación» si llegó SELLADA y con el secreto (is) del enlace; sin sellar o con otro secreto, normal;
//  B4 (E-7)              un ID que sale de su clave (cuenta nueva) con la firma mala o sin firma se DESCARTA (no «Sin firma»: eso
//                        dejaría reenviar a otro una solicitud firmada); «Sin firma» queda solo para las cuentas viejas (ID al azar);
//  B6 (validador 1) aceptar una sellada de un ID nuevo → el «sí» sale sellado; B7 (validador 2) «aceptó tu invitación» no se hereda con otra clave;
//  B5                    la bandeja guarda si llegó sellada; aceptar re-verifica la firma guardada (una entrada con firma que ya no
//                        verifica no se agrega).
// Contraprueba: NEXOCHAT antes de S8 falla B1–B5. Uso: node s8buzon.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KEY1 = 'A'.repeat(88), KEY2 = 'B'.repeat(88);
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(600);
  return { name, win, bi: win.bleInterface };
}

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { closeOnNoService: true });
  radio.add(nA); nA.load();
  const A = await boot('A', nA);
  const bi = A.bi, net = bi.net, w = A.win;
  w.NEXO_REQ_FLOOD = { min: 0, max: 100 };
  const r = { build: path.basename(buildDir) };
  const inbox = () => bi.pendingRequests();
  const inIn = (id) => inbox().find((x) => x.id === id);

  // B1: lo que va con la clave del ID (AES) no lleva ph/em/ic/is
  const plains = [];
  const enc = w.crypto.subtle.encrypt.bind(w.crypto.subtle);
  w.crypto.subtle.encrypt = function (alg, key, data) { try { if (alg && alg.name === 'AES-GCM') plains.push(new TextDecoder().decode(new Uint8Array(data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data))); } catch (e) {} return enc(alg, key, data); };
  net.online = () => true; net._publish = async () => true;
  let b1err = '';
  try { await net.sendRequest('nx2a4a6a8a', 'req', 'Juan', { ph: '•••• 12', em: 'ju•••', ic: 'K7F3Q9WZ', is: '1'.repeat(39) }); } catch (e) { b1err = String(e && e.message); }
  w.crypto.subtle.encrypt = enc;
  const req1 = plains.map((p) => { try { return JSON.parse(p); } catch (e) { return null; } }).find((o) => o && o.t === 'req' && o.to === 'nx2a4a6a8a');
  r.B1 = { err: b1err, salio: !!req1, campos: req1 ? Object.keys(req1).sort().join(',') : '' };
  r.B1_ok = !!(req1 && ['ph', 'em', 'ic', 'is'].every((k) => !(k in req1)) && !!req1.sg && req1.pk && req1.from);

  // B2: clave solo oída de cerca / de la bandeja → no se sella con ella; la de un contacto sí
  const idK = 'nx3k5k7k9k', idQ = 'nx4q6q8q2q', idC = 'nx5c7c9c3c';
  bi._kxPeers = bi._kxPeers || new Map(); bi._kxPeers.set(idK, { pk: KEY1, name: 'Ka', at: Date.now() });
  bi._onNetRequest({ id: idQ, pk: KEY2, name: 'Qu', kind: 'req', sgOk: true });
  bi.addSharedContacts([{ nexoId: idC, name: 'Ce', publicKey: KEY1, ss: 1, nt: 1 }], null, { quiet: true });
  await sleep(200);
  // (validador 1) la oída de cerca SÍ vale si el ID sale de esa clave: mi propia clave con mi ID (no se puede plantar)
  const myPk0 = (req1 && req1.pk) || '';
  bi._kxPeers.set(net.me(), { pk: myPk0, name: 'Yo', at: Date.now() });
  r.B2 = { kx: await net._sealKeyFor(idK), bandeja: await net._sealKeyFor(idQ), contacto: (await net._sealKeyFor(idC)) === KEY1, derivada: !!myPk0 && (await net._sealKeyFor(net.me())) === myPk0 };
  bi._kxPeers.delete(net.me());
  r.B2_ok = r.B2.kx === null && r.B2.bandeja === null && r.B2.contacto && r.B2.derivada;

  A.win.NEXO_INV_A_MANO = true; // aquí, las reglas de la bandeja (B3 y B7); que la primera buena se acepta sola y las demás no (dueño 2-01), en invitacion.js I2 e I9
  // B3: el código no se gasta al llegar; «aceptó tu invitación» solo sellada + secreto bueno; se gasta al aceptar
  const inv = w.__nexoInvite, myPk = (req1 && req1.pk) || ''; // mi clave de identidad real (la del enlace)
  const c3 = inv.create(net.me(), 'Ana', myPk), e3 = Object.assign({}, inv.entry(c3.code) || {}, { s: (/&2\.\d{80}\.(\d{39})/.exec(c3.link) || [])[1] }); // S19: el secreto ya no se guarda: sale del enlace compartido
  const idP = 'nx6p8p2p4p', idS = 'nx7s9s3s5s', idG = 'nx8g2g4g6g';
  bi._onNetRequest({ id: idP, pk: KEY2, name: 'Pelada', kind: 'req', sgOk: true, ic: c3.code, sealed: false, is: e3.s || '' });
  await sleep(150);
  const sigue1 = inv.take(c3.code, false);
  bi._onNetRequest({ id: idS, pk: KEY2, name: 'OtroSecreto', kind: 'req', sgOk: true, ic: c3.code, sealed: true, is: '9'.repeat(39) });
  await sleep(150);
  const sigue2 = inv.take(c3.code, false);
  bi._onNetRequest({ id: idG, pk: KEY2, name: 'Bueno', kind: 'req', sgOk: true, ic: c3.code, sealed: true, is: e3.s || '' });
  await sleep(150);
  const sigue3 = inv.take(c3.code, false);
  const gP = inIn(idP), gS = inIn(idS), gG = inIn(idG);
  try { await bi.acceptRequest(idG); } catch (e) {}
  await sleep(200);
  const gastado = !inv.take(c3.code, false);
  r.B3 = { secreto: !!e3.s, sigue1, sigue2, sigue3, peladaInv: !!(gP && gP.inv), otroInv: !!(gS && gS.inv), buenoInv: !!(gG && gG.inv), gastado };
  r.B3_ok = !!e3.s && sigue1 && sigue2 && sigue3 && !!gP && !gP.inv && !!gS && !gS.inv && !!gG && gG.inv && gastado;

  // B4: ID que sale de la clave (idk) sin firma válida → descartada; ID viejo sin firma → bandeja «Sin firma»
  const idN = 'nx9n3n5n7n', idV = 'nx2v4v6v8v';
  bi._onNetRequest({ id: idN, pk: KEY2, name: 'Nueva', kind: 'req', idk: true, sgOk: false, sealed: true });
  // (validador 3) sin firma y sin esa clave guardada (un impostor con el ID de otro y SU clave, o una cuenta vieja desconocida) → fuera;
  // sin firma pero con ESA clave ya guardada (mi solicitud saliente con la clave de su enlace) → bandeja «Sin firma»
  bi._onNetRequest({ id: idV, pk: KEY2, name: 'Vieja', kind: 'req', idk: false, sgOk: false, sealed: true });
  const idW = 'nx4w6w8w2w';
  bi._reqSave('nexo_req_out', [{ id: idW, name: 'Conocida', k: KEY2, at: Date.now() }].concat(bi._reqStore('nexo_req_out')));
  bi._onNetRequest({ id: idW, pk: KEY2, name: 'Conocida', kind: 'acc', idk: false, sgOk: false, sealed: true, keepOut: true });
  await sleep(200);
  r.B4 = { nuevaFuera: !inIn(idN), desconocidaFuera: !inIn(idV), conocidaSinFirma: !!(inIn(idW) && !inIn(idW).sg) };
  r.B4_ok = r.B4.nuevaFuera && r.B4.desconocidaFuera && r.B4.conocidaSinFirma;

  // B5: la bandeja guarda «sellada»; una entrada con firma que no verifica no se agrega al aceptar
  const idF = 'nx3f5f7f9f';
  bi._onNetRequest({ id: idF, pk: KEY2, name: 'Firmada', kind: 'req', idk: true, sgOk: true, sealed: true, sgv: 'AAAA', ts: Date.now() });
  await sleep(150);
  const eF = inIn(idF);
  let aceptoMala = false;
  try { await bi.acceptRequest(idF); aceptoMala = !!(w.vaultLoadContacts() || []).find((c) => (c.nexoId || '').toLowerCase() === idF); } catch (e) { aceptoMala = false; }
  r.B5 = { guardaSellada: !!(eF && eF.sealed === 1), aceptoMala };
  r.B5_ok = r.B5.guardaSellada && !aceptoMala;

  // B6 (validador 1): aceptar una solicitud sellada de un ID nuevo → mi «sí» sale SELLADO (S1:) a su clave
  const pubs = [];
  net._publish = async (ev) => { pubs.push(ev); return true; };
  const idA6 = 'nx5a7a9a3a';
  bi._onNetRequest({ id: idA6, pk: myPk0, name: 'Seis', kind: 'req', idk: true, sgOk: true, sealed: true });
  await sleep(150);
  const plains6 = [];
  w.crypto.subtle.encrypt = function (alg, key, data) { try { if (alg && alg.name === 'AES-GCM' && !alg.additionalData) plains6.push(new TextDecoder().decode(new Uint8Array(data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data))); } catch (e) {} return enc(alg, key, data); };
  const sr0 = net.sendRequest, envios = [];
  net.sendRequest = function (to, t, n, x) { const e = { to, t, sealTo: !!(x && x.sealTo) }; envios.push(e); return sr0.apply(this, arguments).catch((er) => { e.err = String(er && er.message); throw er; }); };
  let accErr = '';
  try { await bi.acceptRequest(idA6); } catch (e) { accErr = String(e && e.message); }
  await sleep(600);
  net.sendRequest = sr0;
  w.crypto.subtle.encrypt = enc;
  // (el sellado también usa AES-GCM, pero con additionalData = la clave del destino; sin ella = la clave que sale del ID)
  const accAes = plains6.some((p) => { try { const o = JSON.parse(p); return o && o.t === 'acc' && o.to === idA6; } catch (e) { return false; } });
  r.B6 = { accErr, envios, enBandeja: !!inIn(idA6), sellada: pubs.some((ev) => ev && typeof ev.content === 'string' && ev.content.indexOf('S1:') === 0), accPorAes: accAes, pubs: pubs.length };
  r.B6_ok = r.B6.sellada && !accAes;
  // B7 (validador 2): «aceptó tu invitación» no se hereda si el mismo ID vuelve con OTRA clave
  const c7 = inv.create(net.me(), 'Ana', myPk), e7 = Object.assign({}, inv.entry(c7.code) || {}, { s: (/&2\.\d{80}\.(\d{39})/.exec(c7.link) || [])[1] }), idH = 'nx6h8h2h4h';
  bi._onNetRequest({ id: idH, pk: KEY1, name: 'Hache', kind: 'req', sgOk: true, ic: c7.code, sealed: true, is: e7.s || '' });
  await sleep(150);
  const h1 = !!(inIn(idH) && inIn(idH).inv);
  bi._onNetRequest({ id: idH, pk: KEY2, name: 'Hache2', kind: 'req', sgOk: true, sealed: true });
  await sleep(150);
  r.B7 = { primera: h1, segundaSinInv: !!(inIn(idH) && !inIn(idH).inv) };
  r.B7_ok = r.B7.primera && r.B7.segundaSinInv;

  // B8 (revisora 932ce962): una build vieja firma su 'req' SIN sellar con el código (ic) dentro: el código no cuenta (no da «aceptó tu
  // invitación») pero la firma se re-comprueba con lo que firmó → aceptarla la agrega
  const S = w.crypto.subtle, nodeCrypto = require('crypto');
  const k8 = await S.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pk8 = Buffer.from(new Uint8Array(await S.exportKey('raw', k8.publicKey))).toString('base64');
  const h8 = nodeCrypto.createHash('sha256').update('NEXO-ID-v1|' + pk8).digest();
  let v8 = 0n; for (let i = 0; i < 6; i++) v8 = (v8 << 8n) | BigInt(h8[i]);
  let s8 = ''; for (let k = 0; k < 8; k++) { s8 = '0123456789abcdefghijklmnopqrstuvwxyz'.charAt(Number(v8 % 36n)) + s8; v8 = v8 / 36n; }
  const id8 = 'nx' + s8, me8 = net.me(), ts8 = Date.now(), ic8 = 'K7F3Q9WZ';
  const sg8 = Buffer.from(new Uint8Array(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, k8.privateKey, new TextEncoder().encode('nexo-req-2|req|' + id8 + '|' + me8 + '|' + pk8 + '|' + ts8 + '|' + ic8 + '|')))).toString('base64');
  const body8 = JSON.stringify({ v: 1, t: 'req', from: id8, pk: pk8, name: 'Vieja8', ts: ts8, sl: 1, ic: ic8, sg: sg8, to: me8 });
  const iv8 = nodeCrypto.randomBytes(12), key8 = nodeCrypto.createHash('sha256').update('NEXO-REQ-ENC-v1|' + me8).digest();
  const ci8 = nodeCrypto.createCipheriv('aes-256-gcm', key8, iv8), ct8 = Buffer.concat([ci8.update(body8, 'utf8'), ci8.final(), ci8.getAuthTag()]);
  await net._onReq(Buffer.concat([iv8, ct8]).toString('base64'));
  await sleep(200);
  const e8 = inIn(id8);
  try { await bi.acceptRequest(id8); } catch (e) {}
  await sleep(300);
  r.B8 = { enBandeja: !!e8, firmada: !!(e8 && e8.sg), sinInv: !!(e8 && !e8.inv), agregada: !!(w.vaultLoadContacts() || []).find((c) => (c.nexoId || '').toLowerCase() === id8) };
  r.B8_ok = r.B8.enBandeja && r.B8.firmada && r.B8.sinInv && r.B8.agregada;

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.B1_ok && r.B2_ok && r.B3_ok && r.B4_ok && r.B5_ok && r.B6_ok && r.B7_ok && r.B8_ok && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('S8BUZON ' + JSON.stringify(r));
  if (!ok) console.log(logs.slice(-30).join('\n'));
  fs.writeFileSync(path.join(__dirname, 'last_logs_s8buzon.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('S8BUZON {"resultado":"FALLO","error":"' + String(e && e.message) + '"}'); console.log(logs.slice(-30).join('\n')); process.exit(1); });
