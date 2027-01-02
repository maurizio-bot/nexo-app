// S9 (cola de seguridad, privado seguridad/COLA_3341.md: E-11 + P-14 + P-15) — primer contacto DE CERCA. Un teléfono en jsdom:
//  K1 (kxprimera) la primera llave por un kx directo: firmada Y con un ID que sale de ella → verificada; si no (ID ajeno/viejo) se guarda
//     (los mensajes siguen) pero «sin verificar» (pkNoSig: aviso en el chat hasta el número de seguridad/QR) — mismo listón que por puente;
//  K2 (validador n2) contacto de ID derivado + kx fresco con OTRA llave → nada de «clave cambiada» (impostor seguro);
//  K3 (revisora 3) contacto viejo (ID al azar) ya verificado: su misma llave no lo degrada; otra → aviso retenido de siempre;
//  N1 (cercaplanta) nq sin firma / redirigido no agrega solo (bandeja); firmado para mí con ID de su llave sí;
//  N4 el nonce del nq se guarda: tras reiniciar, el mismo nq repetido no agrega; N5 mi nq sale firmado (to/ts/nn/qs).
//  W (23-12) agregado por internet: el chat dice que falta verificarlo (no «Solo él y tú»), nada se frena; se va al verificar, o cuando el nativo
//     prueba de cerca (enlace probado con la llave de pareja) que es su llave. Uno que ya estaba de antes no estrena aviso.
// Contraprueba: NEXOCHAT antes de S9 falla. Uso: node s9cerca.js <dir_build>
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
  const bi = A.bi, w = A.win, S = w.crypto.subtle, nodeCrypto = require('crypto');
  w.NEXO_REQ_FLOOD = { min: 0, max: 100 };
  const r = { build: path.basename(buildDir) };
  const me = String(bi.localNexoId || '').toLowerCase();
  const b64 = (u) => Buffer.from(u).toString('base64');
  const idOf = (pk) => { const h = nodeCrypto.createHash('sha256').update('NEXO-ID-v1|' + pk).digest(); let v = 0n; for (let i = 0; i < 6; i++) v = (v << 8n) | BigInt(h[i]); let s = ''; for (let k = 0; k < 8; k++) { s = '0123456789abcdefghijklmnopqrstuvwxyz'.charAt(Number(v % 36n)) + s; v = v / 36n; } return 'nx' + s; };
  const llave = async () => { const k = await S.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); const pk = b64(new Uint8Array(await S.exportKey('raw', k.publicKey))); return { k, pk, id: idOf(pk) }; };
  const firma = async (L, txt) => b64(new Uint8Array(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, L.k.privateKey, new TextEncoder().encode(txt))));
  let nnN = 0; const nn = () => 'N' + String(++nnN).padStart(15, '0');
  const kx = async (L, from) => { const ts = Date.now(), n = nn(); const ks = await firma(L, 'nexo-kx-2|' + from + '|' + L.pk + '|' + ts + '|' + n); bi._prePayload({ deviceId: 'EE:EE:EE:EE:EE:09', content: JSON.stringify({ v: 1, type: 'kx', j: 1, rp: 1, from, pk: L.pk, ts, nn: n, ks }) }); await sleep(700); };
  const nq = async (L, k, to, extra) => { const p = Object.assign({ v: 1, type: 'nq', k, from: L.id, pk: L.pk, nm: 'Cerca', to, ts: Date.now(), nn: nn() }, extra || {}); p.qs = await firma(L, 'nexo-nq-1|' + p.k + '|' + p.from + '|' + p.to + '|' + p.pk + '|' + p.ts + '|' + p.nn + '|' + p.nm + '|' + (p.ph || '') + '|' + (p.em || '')); return p; };
  const cOf = (id) => bi.getBLEContacts().find((c) => (c.nexoId || '').toLowerCase() === id) || null;
  const enBandeja = (id) => bi.pendingRequests().some((x) => x.id === id);
  const deCerca = (id) => bi._reqSave('nexo_req_out', [{ id, name: 'Cerca', near: 1, pk: '', at: Date.now() }].concat(bi._reqStore('nexo_req_out').filter((x) => x.id !== id)));

  // K1 (kxprimera, E-11): primera llave por kx DIRECTO firmado pero con un ID que no sale de ella → se guarda (los mensajes siguen) pero
  // «sin verificar»; con ID que sale de ella → verificada
  const M = await llave(), idX = 'nx7k3m9q2w';
  bi.addSharedContacts([{ nexoId: idX.toUpperCase(), name: 'Equis' }], null, { quiet: true });
  await kx(M, idX);
  const G = await llave();
  bi.addSharedContacts([{ nexoId: G.id.toUpperCase(), name: 'Ge' }], null, { quiet: true });
  await kx(G, G.id);
  await kx(M, idX); // otra vez, firmado con la MISMA llave: sigue sin verificar (su ID no sale de ella)
  r.K1 = { ajenaGuardada: (cOf(idX) || {}).publicKey === M.pk, ajenaSinVerificar: (cOf(idX) || {}).pkNoSig === 1 && !(cOf(idX) || {}).kxSig, propiaVerificada: (cOf(G.id) || {}).kxSig === G.pk && !(cOf(G.id) || {}).pkNoSig };
  r.K1_ok = r.K1.ajenaGuardada && r.K1.ajenaSinVerificar && r.K1.propiaVerificada;

  // K2 (validador n2): contacto con ID que sale de su llave; kx fresco firmado con OTRA llave → nada de «clave cambiada»
  await kx(M, G.id);
  r.K2 = { sinPendiente: !(cOf(G.id) || {}).pendingKey, misma: (cOf(G.id) || {}).publicKey === G.pk };
  r.K2_ok = r.K2.sinPendiente && r.K2.misma;

  // K3 (revisora 3): contacto VIEJO (ID al azar) ya agregado y verificado: un kx con su misma llave no lo degrada; otra llave → aviso
  // retenido de siempre (pendingKey, sin aceptarla sola)
  const O = await llave(), idO = 'nx2o4o6o8o';
  bi.addSharedContacts([{ nexoId: idO.toUpperCase(), name: 'Viejo', publicKey: O.pk, ss: 1 }], null, { quiet: true });
  bi._kxSigMark(idO, O.pk, true); // (verificado de antes)
  await kx(O, idO);
  const noDegrada = (cOf(idO) || {}).kxSig === O.pk && !(cOf(idO) || {}).pkNoSig;
  await kx(M, idO);
  r.K3 = { noDegrada, otraRetenida: (cOf(idO) || {}).pendingKey === M.pk && (cOf(idO) || {}).publicKey === O.pk };
  r.K3_ok = r.K3.noDegrada && r.K3.otraRetenida;

  // N1 (cercaplanta, P-14): mi solicitud de cerca sin llave aún; llega un nq SIN firma con la llave de otro → no se agrega solo (bandeja)
  const P1 = await llave();
  deCerca(P1.id);
  bi._onNearReq('EE:EE:EE:EE:EE:21', { v: 1, type: 'nq', k: 'req', from: P1.id, pk: M.pk, nm: 'Plantado' });
  await sleep(600);
  r.N1 = { noAgregado: !cOf(P1.id), aBandeja: enBandeja(P1.id) };
  // N2: firmado bien (para mí, ID de su llave) → agregado solo
  const P2 = await llave();
  deCerca(P2.id);
  const p2 = await nq(P2, 'req', me);
  bi._onNearReq('EE:EE:EE:EE:EE:22', p2);
  await sleep(900);
  r.N1.firmadoAgrega = !!cOf(P2.id);
  // N3: firmado para OTRO destino (redirigido) → no
  const P3 = await llave();
  deCerca(P3.id);
  bi._onNearReq('EE:EE:EE:EE:EE:23', await nq(P3, 'req', 'nx9z9z9z9z'));
  await sleep(600);
  r.N1.redirigidoNo = !cOf(P3.id);
  r.N1_ok = r.N1.noAgregado && r.N1.aBandeja && r.N1.firmadoAgrega && r.N1.redirigidoNo;
  // N6 (S-6, R-3): esa solicitud SIN prueba de posesión, aceptada a mano en la bandeja → se agrega (lo eligió la persona) pero NO
  // como «de cerca»: sin nearPk el chat sigue avisando «Agregado sin prueba de cerca»
  try { await bi.acceptRequest(P1.id); } catch (e) {}
  await sleep(600);
  r.N6 = { agregado: !!cOf(P1.id), sinNearPk: !!cOf(P1.id) && (cOf(P1.id) || {}).nearPk !== M.pk };
  r.N6_ok = r.N6.agregado && r.N6.sinNearPk;
  // N7 (S-6, frío): solicitud de cerca FIRMADA bien (para mí, ID de su llave) sin que yo le pidiera → a la bandeja; aceptada a mano
  // SÍ es de cerca: nearPk = su llave (sin aviso «Agregado sin prueba de cerca»)
  // como en el teléfono (sin simNearAutoAccept): nada se acepta solo; si no, la batería la agrega sola y nunca llega a la bandeja
  nA.opts.nearAutoAccept = false; bi._nearAutoP = null;
  const P7 = await llave();
  bi._onNearReq('EE:EE:EE:EE:EE:27', await nq(P7, 'req', me));
  await sleep(900);
  const p7Bandeja = enBandeja(P7.id);
  try { await bi.acceptRequest(P7.id); } catch (e) {}
  await sleep(600);
  r.N7 = { aBandeja: p7Bandeja, agregado: !!cOf(P7.id), conNearPk: (cOf(P7.id) || {}).nearPk === P7.pk };
  r.N7_ok = r.N7.aBandeja && r.N7.agregado && r.N7.conNearPk;
  nA.opts.nearAutoAccept = true; bi._nearAutoP = null;

  // N4 (revisora 1 / validador n3): el nonce visto se GUARDA: tras «reiniciar» (memoria limpia) el mismo nq repetido no agrega
  const P4 = await llave();
  deCerca(P4.id);
  const p4 = await nq(P4, 'req', me);
  bi._onNearReq('EE:EE:EE:EE:EE:24', p4);
  await sleep(900);
  const prim = !!cOf(P4.id);
  try { bi.removeContact(P4.id.toUpperCase(), 'prueba', { quiet: true }); } catch (e) {}
  if (cOf(P4.id)) { try { bi.removeContact(P4.id, 'prueba', { quiet: true }); } catch (e) {} }
  await sleep(300);
  r.N4b = { borrado: !cOf(P4.id) };
  bi._kxNonces = null; // reinicio: lo de memoria se pierde
  deCerca(P4.id);
  bi._onNearReq('EE:EE:EE:EE:EE:24', p4);
  await sleep(900);
  r.N4 = { primera: prim, guardado: /nq\|/.test((w.localStorage.getItem('nexo_kx_nonces') || '')), repetidaNo: !cOf(P4.id) };
  r.N4_ok = r.N4.primera && r.N4.guardado && r.N4.repetidaNo;

  // N5: lo que yo mando de cerca va firmado (to, ts, nn, qs)
  const sent = [];
  const sm0 = bi._sendMessageNative;
  bi._sendMessageNative = function (dev, txt) { sent.push(txt); return Promise.resolve(true); };
  bi._resolveDeviceIdForNexoId = () => 'EE:EE:EE:EE:EE:31';
  await bi._sendNear('nx3s5s7s9s', 'req', 'EE:EE:EE:EE:EE:31');
  bi._sendMessageNative = sm0;
  let o5 = null; try { o5 = JSON.parse(sent[0] || 'null'); } catch (e) {}
  r.N5_ok = !!(o5 && o5.to === 'nx3s5s7s9s' && o5.ts && o5.nn && typeof o5.qs === 'string');

  // W: la persona acepta en la bandeja una solicitud que llegó por internet
  const aviso = async (id) => { bi.openChat(id.toUpperCase()); await sleep(900); const t = ((w.document.querySelector('#e2e-banner .e2e-text') || {}).textContent) || ''; return t; };
  const porNet = async (nom, extra) => { const L = await llave(); bi._reqSave('nexo_req_in', [Object.assign({ id: L.id, name: nom, pk: L.pk, at: Date.now() }, extra)].concat(bi._reqStore('nexo_req_in'))); try { await bi.acceptRequest(L.id); } catch (e) {} await sleep(300);
    const cs = bi.getBLEContacts(), c = cs.find((x) => (x.nexoId || '').toLowerCase() === L.id); if (c) { c.proto = 2; w.vaultSaveContacts(cs); } return L; }; // proto 2: ya cambió su paquete de llaves (si no, manda el aviso de versión vieja)
  const W1 = await porNet('Lejana'), W2 = await porNet('Escribio', { msg: 1 }), W3 = await porNet('Vecina');
  const falta = (t) => /Cuando se vean, se comprueba solo/.test(t), t1 = await aviso(W1.id), t2 = await aviso(W2.id), c1 = cOf(W1.id) || {};
  bi.setContactVerified(W1.id, true); const t1b = await aviso(W1.id);
  const t3 = await aviso(W3.id); bi._linkProof('EE:EE:EE:EE:EE:77', W3.id, 'probado'); const t3b = await aviso(W3.id);
  // con el chat abierto se va sin salir de él; una llave ACEPTADA después no hereda la prueba de la anterior; una tarjeta sin clave también avisa
  const W4 = await porNet('Abierta'); const t4 = await aviso(W4.id); bi._linkProof('EE:EE:EE:EE:EE:78', W4.id, 'probado'); await sleep(200); const t4b = ((w.document.querySelector('#e2e-banner .e2e-text') || {}).textContent) || '';
  const W5 = await porNet('Cambiada'), K5 = await llave(); { const cs = bi.getBLEContacts(), c = cs.find((x) => (x.nexoId || '').toLowerCase() === W5.id); c.pendingKey = K5.pk; w.vaultSaveContacts(cs); } bi.acceptContactKey(W5.id); bi._linkProof('EE:EE:EE:EE:EE:79', W5.id, 'probado'); const c5 = cOf(W5.id) || {};
  const W6 = await llave(); bi.addSharedContacts([{ nexoId: W6.id.toUpperCase(), name: 'Tarjeta', publicKey: '' }], W1.id); await kx(W6, W6.id); { const cs = bi.getBLEContacts(), c = cs.find((x) => (x.nexoId || '').toLowerCase() === W6.id); c.proto = 2; w.vaultSaveContacts(cs); } const t6 = await aviso(W6.id);
  const V = await llave(); { const cs = bi.getBLEContacts(); cs.push({ nexoId: V.id, deviceUUID: V.id, name: 'Antigua', publicKey: V.pk, proto: 2, addedAt: Date.now() - 9e8 }); w.vaultSaveContacts(cs); }
  r.W = { abierto: falta(t4) && !falta(t4b), otraLlave: c5.publicKey === K5.pk && c5.nearPk !== K5.pk, tarjeta: falta(t6), internet: falta(t1), escribio: falta(t2), sinFreno: !!c1.publicKey && !c1.pkHearsay && !c1.netHold, verificado: /Verificaste/.test(t1b), antesDeCerca: falta(t3), deCerca: !falta(t3b) && /Solo Vecina/.test(t3b), antiguaIgual: !falta(await aviso(V.id)), t1: t1.slice(0, 80) };
  r.W_ok = ['abierto', 'otraLlave', 'tarjeta', 'internet', 'escribio', 'sinFreno', 'verificado', 'antesDeCerca', 'deCerca', 'antiguaIgual'].every((k) => r.W[k] === true);

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.K1_ok && r.K2_ok && r.K3_ok && r.N1_ok && r.N6_ok && r.N7_ok && r.N4_ok && r.N5_ok && r.W_ok && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('S9CERCA ' + JSON.stringify(r));
  if (!ok) console.log(logs.slice(-30).join('\n'));
  fs.writeFileSync(path.join(__dirname, 'last_logs_s9cerca.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('S9CERCA {"resultado":"FALLO","error":"' + String(e && e.message) + '"}'); console.log(logs.slice(-30).join('\n')); process.exit(1); });
