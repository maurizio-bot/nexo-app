// Diag. 06-12 (resumen de la 3236): archivos RECIBIDOS por el buzón a 2,7 KB/s de mediana contra 54 KB/s al enviar. La velocidad ya
// se medía desde que empieza la bajada (3232), así que lo lento era la bajada misma: fetchBlob ABRÍA los relés del puntero DE UNO EN
// UNO (hasta 6 s cada uno) antes de pedir el primer trozo. Con relés del puntero caídos o lentos, una nota de voz de 30 KB esperaba
// 12 s o más sin bajar nada. Ahora se abren a la vez y se baja del primero que abre (el orden del puntero se respeta entre los abiertos).
//  B1  puntero con 2 relés que no abren (tardan 6 s en fallar) y 1 sano: llega idéntico en < 3 s (antes ≥ 12 s);
//  B2  sin relés caídos, igual que siempre (llega idéntico);
//  B3  un relé que abre TARDE pero es el único con los trozos: se espera a que abra y llega (no se rinde antes).
// Uso: node blobabrir.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');

(async () => {
  const r = { prueba: 'blobabrir' };
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const relay = new NostrRelay();
  const U1 = await relay.start();
  global.window = { NEXO_NET_RELAYS: [U1] };
  const { NetLink } = await importSrc('net/net_link.js');
  const B = await importSrc('net/blob_mailbox.js');
  B.blobCryptoUse(globalThis.crypto);
  const mkNet = async (id) => {
    const net = new NetLink({ localNexoId: id, getBLEContacts: () => [] });
    net._connect(U1);
    for (let i = 0; i < 100 && !net.openRelayUrls().length; i++) await sleep(50);
    return net;
  };
  const netA = await mkNet('nxa0000001'), netB = await mkNet('nxb0000002');
  const N = 30 * 1024, raw = new Uint8Array(N); for (let i = 0; i < N; i++) raw[i] = (i * 17 + 3) & 255;
  const b64 = Buffer.from(raw).toString('base64');
  const ptr = (await B.stageBlob(netA, b64)).pointer;
  const D1 = 'wss://caido-uno.invalid', D2 = 'wss://caido-dos.invalid';
  const origEnsure = netB.ensureRelay.bind(netB);
  netB.isMyRelay = () => true;
  const withDead = (p, dead) => Object.assign({}, p, { relays: dead.concat(p.relays), chunks: p.chunks.map((c) => Object.assign({}, c, { r: (c.r || [0]).map((x) => x + dead.length) })) });

  // B1: dos relés del puntero que no abren (6 s cada uno) delante del sano
  netB.ensureRelay = (u, ms, f) => (u === D1 || u === D2) ? sleep(ms || 6000).then(() => false) : origEnsure(u, ms, f);
  let t0 = Date.now();
  let got = await B.fetchBlob(netB, withDead(ptr, [D1, D2]), { log: () => {} });
  r.B1_ms = Date.now() - t0;
  r.B1_ok = !!got && got.b64 === b64 && r.B1_ms < 3000;

  // B2: sin relés caídos
  netB.ensureRelay = origEnsure;
  t0 = Date.now();
  got = await B.fetchBlob(netB, ptr, { log: () => {} });
  r.B2_ms = Date.now() - t0;
  r.B2_ok = !!got && got.b64 === b64;

  // B3: el único relé con los trozos abre tarde (2 s); los otros dos fallan al momento. No se rinde antes de tiempo.
  const L = 'wss://tarde.invalid';
  netB.ensureRelay = (u, ms, f) => (u === D1 || u === D2) ? Promise.resolve(false) : (u === L ? sleep(2000).then(() => true) : origEnsure(u, ms, f));
  const openSave = netB.openRelayUrls.bind(netB);
  let lateOpen = false;
  netB.openRelayUrls = () => (lateOpen ? openSave() : []);
  const fetchSave = netB.fetchEvents.bind(netB);
  netB.fetchEvents = (url, ids, ms) => fetchSave(url === L ? U1 : url, ids, ms);
  const p3 = Object.assign({}, ptr, { relays: [D1, D2, L], chunks: ptr.chunks.map((c) => Object.assign({}, c, { r: [2] })) });
  t0 = Date.now();
  try { got = await B.fetchBlob(netB, p3, { log: () => {} }); } catch (e) { got = null; r.B3_err = e && e.message; }
  r.B3_ms = Date.now() - t0;
  r.B3_ok = !!got && got.b64 === b64;

  const ok = r.B1_ok && r.B2_ok && r.B3_ok;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BLOBABRIR ' + JSON.stringify(r));
  try { netA.stop && netA.stop(); netB.stop && netB.stop(); } catch (e) {}
  await relay.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
