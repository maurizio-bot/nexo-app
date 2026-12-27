// Dueño 27-12: «la segunda copia detrás de la primera: SÍ». Con datos móviles cada trozo de una foto salía a la vez hacia dos relés: con la
// línea lenta las dos copias se la repartían y la foto tardaba el doble en verse (nexo-private docs/F-102_LENTO_26-12.md, causa 3). Aquí,
// con relés simulados que cuentan qué trozo entra en cada uno y cuándo:
//  D1  al terminar la subida (cuando sale el aviso) cada trozo está en UN relé; el puntero ya nombra los dos y es válido;
//  D2  después, detrás, cada trozo queda también en el segundo: dos copias, las mismas de antes;
//  D3  el primer relé no guarda: el segundo sale ya, en el mismo intento; el archivo se arma idéntico y acaba con dos copias donde se pueda;
//      y a los trozos siguientes no se les hace esperar otra vez por el que falló;
//  D4  el otro ya lo tiene (✓✓): la segunda copia se para y no gasta más datos;
//  D5  el segundo relé no guarda la copia: va a un tercero;
//  D6  la primera copia de otro archivo pasa delante de la segunda de este;
//  D7  con Wi-Fi (sin tope de copias), como siempre: a todos a la vez;
//  D8  un archivo que estaba en el teléfono y del que se olvida al dar el aviso: la segunda copia sale igual.
// Uso: node copiadetras.js [dir_build]
'use strict';
const crypto = require('crypto');
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(10); } return false; };

(async () => {
  const r = { prueba: 'copiadetras' };
  const B = await importSrc('net/blob_mailbox.js');
  B.blobCryptoUse(globalThis.crypto);
  const U = ['wss://r1.test', 'wss://r2.test', 'wss://r3.test'];
  const red = (malo) => {
    const n = { copias: 2, store: new Map(), envios: [], en: (id) => U.filter((u) => n.envios.some((e) => e.ok && e.id === id && e.u === u)),
      randomKey: () => crypto.randomBytes(32),
      blobEvent: (sk, content, exp, ca) => { const ev = { pubkey: 'a'.repeat(64), created_at: ca, kind: 1064, tags: [['expiration', String(exp)]], content }; ev.id = B._eventId(ev); return ev; },
      blobCopies: () => n.copias, blobCellUrls: (k, skip) => U.filter((u) => !skip || skip.indexOf(u) < 0).slice(0, k),
      publishEach: async (ev, ms, o) => { const a = (o && o.only) || U; await sleep(5); return a.filter((u) => { const ok = !(malo && malo(u, ev)); n.envios.push({ id: ev.id, u, ok, a: a.length }); if (ok) n.store.set(ev.id, ev.content); return ok; }); } };
    return n;
  };
  const mk = (kb, x) => { const a = new Uint8Array(kb * 1024); for (let i = 0; i < a.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; a[i] = x & 255; } return a; };
  const b64 = (u) => Buffer.from(u).toString('base64'), o = { stallMs: 400, retryMs: 30, detrasMs: 60 };
  const igual = async (n, s, f) => { const p = s.pointer, u8 = (x) => new Uint8Array(Buffer.from(x, 'base64')); return Buffer.from(await B.decryptBlob(B.assembleChunks(p.chunks.map((c) => u8(n.store.get(c.id))), p), u8(p.k), u8(p.nonce))).equals(Buffer.from(f)); };
  const copias = (n, s) => s.pointer.chunks.map((c) => n.en(c.id).length);

  const f = mk(230, 7), n1 = red(), s1 = await B.stageBlob(n1, b64(f), Object.assign({ resumeKey: 'd1' }, o));
  r.D1_una_al_avisar = copias(n1, s1).every((x) => x === 1) && s1.pointer.chunks.length === 6;
  r.D1_puntero_nombra_dos = B.validatePointer(s1.pointer) === null && s1.pointer.relays.join() === U.slice(0, 2).join() && s1.pointer.chunks.every((c) => c.r.join() === '0,1');
  r.D1_identico = await igual(n1, s1, f);
  r.D2_dos_despues = await hasta(() => copias(n1, s1).every((x) => x === 2), 3000);
  await sleep(150); r.D2_ni_una_mas = n1.envios.length === 12;

  const n3 = red((u) => u === U[0]), t3 = Date.now(), s3 = await B.stageBlob(n3, b64(f), Object.assign({ resumeKey: 'd3' }, o));
  r.D3_sale_ya = Date.now() - t3 < 1500 && copias(n3, s3).every((x) => x >= 1) && await igual(n3, s3, f);
  r.D3_no_espera_otra_vez = n3.envios.filter((e) => e.u === U[0]).length <= 3; // solo la primera tanda (3 a la vez) se topa con él
  r.D3_dos_despues = await hasta(() => copias(n3, s3).every((x) => x === 2), 3000);
  r.D3_puntero = B.validatePointer(s3.pointer) === null && s3.pointer.chunks.every((c) => c.r.length === 2 && c.r.every((i) => s3.pointer.relays[i] !== U[0]));

  const n4 = red(), s4 = await B.stageBlob(n4, b64(f), Object.assign({ resumeKey: 'd4' }, o));
  await hasta(() => n4.envios.length >= 7, 2000); if (B.stageDetrasPara) B.stageDetrasPara('d4'); await sleep(300);
  r.D4_se_para = n4.envios.length >= 7 && n4.envios.length <= 8 && copias(n4, s4).every((x) => x >= 1);

  let alUno = 0; const n5 = red((u) => u === U[1] && ++alUno > 0), s5 = await B.stageBlob(n5, b64(f), Object.assign({ resumeKey: 'd5' }, o));
  r.D5_a_un_tercero = await hasta(() => s5.pointer.chunks.every((c) => n5.en(c.id).join() === U[0] + ',' + U[2]), 3000) && alUno === 1;

  const n6 = red(), g = mk(400, 9), s6 = await B.stageBlob(n6, b64(f), Object.assign({ resumeKey: 'd6' }, o)), n0 = n6.envios.length;
  const s6b = await B.stageBlob(n6, b64(g), Object.assign({ resumeKey: 'd6b' }, o, { detrasMs: 5000 })), suyos = new Set(s6.pointer.chunks.map((c) => c.id));
  r.D6_primero_la_otra = n6.envios.slice(n0).filter((e) => suyos.has(e.id)).length <= 1 && copias(n6, s6b).every((x) => x === 1);
  r.D6_y_sigue = await hasta(() => copias(n6, s6).every((x) => x === 2), 3000);

  const n7 = red(); n7.copias = 0; const s7 = await B.stageBlob(n7, b64(f), Object.assign({ resumeKey: 'd7' }, o));
  await sleep(200); r.D7_wifi_igual = copias(n7, s7).every((x) => x === 3) && n7.envios.length === 18;

  const n8 = red(), p8 = await B.stagePrepare(n8, b64(f), 'prep'), ev8 = []; for (let i = 0; i < p8.n; i++) ev8.push(await p8.event(i));
  const st8 = p8.st, ptr8 = { k: B._bytesToB64(st8.enc.k), nonce: B._bytesToB64(st8.enc.nonce), hash: st8.hash, size: st8.size, expires: st8.exp, relays: [U[0]], chunks: ev8.map((e, i) => ({ i, n: st8.pieces[i].length, id: e.id })) };
  let olvidado = false; B.stageFromPtr('d8', b64(f), ptr8, st8.sk, (i) => (olvidado ? null : ev8[i]));
  const s8 = await B.stageBlob(n8, b64(f), Object.assign({ resumeKey: 'd8' }, o)); olvidado = true;
  r.D8_del_telefono = copias(n8, s8).every((x) => x === 1) && await hasta(() => copias(n8, s8).every((x) => x === 2), 3000);

  r.mal = Object.keys(r).filter((k) => /^D\d/.test(k) && r[k] !== true); r.resultado = r.mal.length ? 'FALLO' : 'OK';
  console.log('COPIADETRAS ' + JSON.stringify(r)); process.exit(r.mal.length ? 1 : 0);
})().catch((e) => { console.log('COPIADETRAS ' + JSON.stringify({ prueba: 'copiadetras', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
