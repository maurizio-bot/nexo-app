// 30-11 (diag. S23 29-11 noche: una foto de 291 KB tardó 59 s detrás del HD de un vídeo de 2,7 MB con el cupo de los relés «uno cada
// 2 s»): las subidas del buzón de archivos se turnaban a la par. Con un «relé» simulado que tarda 100 ms por trozo (un solo turno a la
// vez, como el cupo), se sube un vídeo de 2,7 MB y, ya empezado, una foto de 300 KB:
//  C1  la foto termina en mucho menos de lo que tarda el vídeo (lo chico adelanta a lo grande);
//  C2  el vídeo termina igual, completo (no se queda parado) y los dos se descifran idénticos.
// Contraprueba (build anterior): la foto se turna a la par con el vídeo (~1,5 s en vez de ≤ 1,2 s; en el teléfono, con turnos de 2 s,
// 59 s en vez de ~20 s).
// Uso: node blobchico.js [dir_build]
'use strict';
const crypto = require('crypto');
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'blobchico' };
  const B = await importSrc('net/blob_mailbox.js');
  B.blobCryptoUse(globalThis.crypto);
  const store = new Map();
  // el cupo: un trozo cada 100 ms, en orden de llegada (como _quotaWait)
  let next = 0;
  const net = {
    randomKey: () => crypto.randomBytes(32),
    blobEvent: (sk, content, exp) => ({ id: crypto.createHash('sha256').update(content).digest('hex'), content, exp }),
    publishEach: async (ev) => {
      const now = Date.now(), at = Math.max(now, next); next = at + 100;
      await new Promise((res) => setTimeout(res, at - now));
      store.set(ev.id, ev.content); return ['wss://r1.test', 'wss://r2.test'];
    },
  };
  const mk = (kb, seed) => { const a = new Uint8Array(kb * 1024); let x = seed; for (let i = 0; i < a.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; a[i] = x & 255; } return a; };
  const b64 = (u) => Buffer.from(u).toString('base64');
  const decode = async (st) => {
    const p = st.pointer, parts = p.chunks.map((c) => store.has(c.id) ? new Uint8Array(Buffer.from(store.get(c.id), 'base64')) : null);
    return B.decryptBlob(B.assembleChunks(parts, p), new Uint8Array(Buffer.from(p.k, 'base64')), new Uint8Array(Buffer.from(p.nonce, 'base64')));
  };
  const video = mk(2750, 7), foto = mk(300, 9);
  const t0 = Date.now();
  const pv = B.stageBlob(net, b64(video), {}).then((s) => { r.video_s = (Date.now() - t0) / 1000; return s; });
  await new Promise((res) => setTimeout(res, 1000)); // la foto se manda con el vídeo ya subiendo
  const tf = Date.now();
  const sf = await B.stageBlob(net, b64(foto), {});
  r.foto_s = (Date.now() - tf) / 1000;
  const sv = await pv;
  // lo que tarda la foto sola (8 trozos) más esperar a que acaben los 3 del vídeo ya en el aire y un turno de margen: (8 + 3 + 1) × 100 ms
  r.C1_foto_adelanta = r.foto_s <= 1.2;
  r.C2_video_completo = Buffer.from(await decode(sv)).equals(Buffer.from(video));
  r.C2_foto_identica = Buffer.from(await decode(sf)).equals(Buffer.from(foto));
  const ok = r.C1_foto_adelanta && r.C2_video_completo && r.C2_foto_identica;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BLOBCHICO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('BLOBCHICO ' + JSON.stringify({ prueba: 'blobchico', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
