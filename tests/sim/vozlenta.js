// F-102: con la subida muy lenta (2G), un archivo por el buzón de archivos con datos móviles sube DOS copias, no cuatro ni más.
// Aquí, stageBlob y NetLink de verdad; los relés son de mentira detrás de UNA subida común y lenta (todo a 1/10: 60 KB/s y tope de 1 s).
//  V1 una voz de 40 KB: sube una copia, sale el aviso y detrás la segunda (dueño 27-12), y no se sube a nadie más; quedan dos copias y el archivo se arma igual;
//  V2 los dos relés reciben el trozo y callan: se pasa a los otros dos en cuanto se sabe, sin esperar el tope largo;
//  V3 las dos conexiones se cierran a mitad: se pasa a los otros dos;  V4 dos que no contestan nada: hay un tope y se pasa a los otros.
//  V5 a ritmo real (6 KB/s): un mensaje corto que sale detrás de la voz tarda, y eso no prueba que la conexión esté muerta: no se corta la
//  subida, van dos copias y el corto llega;  V6 con la subida muerta de verdad el corto se da por no enviado en 8 s, para que salga por otro camino.
//  V7 mientras sube un archivo grande, un texto y una llamada cuyos primeros relés no contestan se los lleva otro relé vivo en segundos.
// Uso: node vozlenta.js
'use strict';
const { importSrc } = require('./srcmod'); const { relojMentira } = require('./reloj_mentira');
const BPS = 60000, TOPE = 1000;
const salida = console.log;
(async () => {
  const r = { prueba: 'vozlenta' }; console.log = console.warn = () => {};
  const { NetLink } = await importSrc('net/net_link.js'), B = await importSrc('net/blob_mailbox.js'); B.blobCryptoUse(globalThis.crypto); const R = relojMentira();
  const mk = (bps) => {
    const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] }), urls = [1, 2, 3, 4].map((i) => 'wss://r' + i + '.test');
    const T0 = { sub: 0 }, linea = { t0: 0, turno: [] }, que = {}, trozos = [], mata = { n: 0, quien: [] }, guardado = new Map();
    // La subida, como en un teléfono: cada conexión en su orden y la línea repartida entre las que tienen algo, de 1400 en 1400 bytes
    const saca = () => {
      let b = (Date.now() - linea.t0) * (bps || BPS) / 1000;
      while (linea.turno.length && b >= Math.min(1400, linea.turno[0][0].b)) { const c = linea.turno.shift(), n = Math.min(1400, c[0].b); b -= n; linea.t0 += n * 1000 / (bps || BPS); c[0].b -= n; const x = c[0].b ? null : c.shift(); if (c.length) linea.turno.push(c); if (x) x.f(); }
      linea.reloj = linea.turno.length ? setTimeout(saca, 10) : null;
    };
    net._metered = true; net.relayUrls = () => urls; net.relays.clear();
    urls.forEach((u) => {
      que[u] = 'bien';
      const cola = [], rl = { url: u, open: true, waits: new Map(), fetches: new Map(), seen: new Set() }; net.relays.set(u, rl);
      const di = (m) => { if (rl.open) net._onRelayMsg(u, rl, JSON.stringify(m)); };
      rl.ws = { readyState: 1, bufferedAmount: 0, close() {}, send: (s) => {
        const m = JSON.parse(s); if (m[0] === 'EVENT' && m[1].kind !== 1059) trozos.push(u);
        if (m[0] === 'EVENT' && m[1].kind === 1059 && mata.n > 0) { mata.n--; que[u] = 'muerto'; mata.quien.push(u.slice(6, 8)); }
        if (!cola.length) linea.turno.push(cola);
        if (!linea.reloj) { linea.t0 = Date.now(); linea.reloj = setTimeout(saca, 10); }
        T0.sub += s.length; cola.push({ b: s.length, f: () => {
          if (!rl.open || que[u] === 'muerto') return;
          if (m[0] === 'REQ') di(['EOSE', m[1]]);
          if (m[0] === 'EVENT' && que[u] === 'bien') { guardado.set(m[1].id, m[1].content); di(['OK', m[1].id, true, '']); }
        } });
      } };
    });
    // otra conexión al mismo relé (abre a los 150 ms si el relé vive), por la misma línea
    net._newSocket = (u) => {
      const cola = [], w = { readyState: 0, close() { this.readyState = 3; }, send: (s) => {
        const m = JSON.parse(s); if (!cola.length) linea.turno.push(cola); if (!linea.reloj) { linea.t0 = Date.now(); linea.reloj = setTimeout(saca, 10); }
        T0.sub += s.length; cola.push({ b: s.length, f: () => { if (w.readyState !== 1 || !w.onmessage) return; if (m[0] === 'REQ') w.onmessage({ data: JSON.stringify(['EOSE', m[1]]) }); if (m[0] === 'EVENT' && que[u] === 'bien') w.onmessage({ data: JSON.stringify(['OK', m[1].id, true, '']) }); } });
      } };
      setTimeout(() => { if (que[u] !== 'muerto' && !w.readyState) { w.readyState = 1; if (w.onopen) w.onopen(); } }, 150); return w;
    };
    const corta = (u) => { const rl = net.relays.get(u); rl.open = false; rl.waits.forEach((f) => f(false)); rl.waits.clear(); };
    const cortes = []; net._dropSilent = (desde, por, cuales) => { (cuales || urls).forEach((u) => { if (net.relays.get(u).open) { cortes.push(u); corta(u); } }); };
    const corto = (prio) => {
      const ev = { id: (prio ? 'b' : 'c').repeat(64), kind: 1059, pubkey: 'd'.repeat(64), tags: [['p', 'e'.repeat(64)]], content: 'hola', created_at: Math.floor(Date.now() / 1000), sig: 'f'.repeat(128) };
      if (prio) (net._evPrio || (net._evPrio = new WeakMap())).set(ev, prio);
      return net._publish(ev).then(() => 'llega', () => 'no');
    };
    return { T0, net, urls, que, trozos, guardado, corta, cortes, corto, mata };
  };
  const datos = (kb) => { const a = new Uint8Array(kb * 1024); let x = 7; for (let i = 0; i < a.length; i++) { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; a[i] = x >> 8; } return a; };
  const sube = async (T, kb, tope) => {
    const f = datos(kb), t0 = Date.now(), s = await B.stageBlob(T.net, Buffer.from(f).toString('base64'), { publishTimeoutMs: tope || TOPE, stallMs: 5000, retryMs: 500 }), ms = Date.now() - t0, p = s.pointer, alAviso = T.trozos.length; await T.net._blobDetras; // la segunda copia, detrás (dueño 27-12)
    const ct = B.assembleChunks(p.chunks.map((c) => new Uint8Array(Buffer.from(T.guardado.get(c.id) || '', 'base64'))), p), k = (x) => new Uint8Array(Buffer.from(x, 'base64'));
    return { alAviso, copias: T.trozos.length, kb: Math.round(T.T0.sub / 1024), a: Array.from(new Set(T.trozos)).map((u) => u.slice(6, 8)).join(), quedan: p.relays.map((u) => u.slice(6, 8)).sort().join(), ms, igual: Buffer.from(await B.decryptBlob(ct, k(p.k), k(p.nonce))).equals(Buffer.from(f)) };
  };
  const casos = await R.corre(Promise.all([
    (async () => sube(mk(), 38))(),
    (async () => { const T = mk(); T.que[T.urls[0]] = T.que[T.urls[1]] = 'calla'; return sube(T, 38); })(),
    (async () => { const T = mk(); T.que[T.urls[0]] = T.que[T.urls[1]] = 'muerto'; setTimeout(() => { T.corta(T.urls[0]); T.corta(T.urls[1]); }, TOPE * 1.5); return sube(T, 38); })(),
    (async () => { const T = mk(); T.que[T.urls[0]] = T.que[T.urls[1]] = 'muerto'; return sube(T, 6); })(),
    (async () => { const T = mk(6000), v = sube(T, 38, 10000).catch((e) => ({ error: e.code, copias: T.trozos.length })); await new Promise((ok) => setTimeout(ok, 500)); const c = T.corto(); return Object.assign(await v, { corto: await c, cortes: T.cortes.length }); })(),
    (async () => { const T = mk(); T.urls.forEach((u) => { T.que[u] = 'muerto'; }); const v = sube(T, 6, 40000).catch(() => null), t0 = Date.now(), c = await T.corto(); void v; return { corto: c, cortes: T.cortes.length, ms: Date.now() - t0 }; })(),
    ...['', 'llamada'].map(async (prio) => { const T = mk(20000); T.mata.n = 2; void sube(T, 300, 10000).catch(() => null); await new Promise((ok) => setTimeout(ok, 300)); const t0 = Date.now(), c = await T.corto(prio); return { corto: c, ms: Date.now() - t0, muertos: T.mata.quien.join() }; }),
  ]), 600000);
  casos.forEach((c, i) => { r['v' + (i + 1)] = c; });
  r.V1 = casos[0].alAviso === 1 && casos[0].copias === 2 && casos[0].kb <= 125 && casos[0].ms <= 12000 && casos[0].quedan === 'r1,r2' && casos[0].igual;
  r.V2 = casos[1].copias === 4 && casos[1].quedan === 'r3,r4' && casos[1].igual && casos[1].ms < 15000;
  r.V3 = casos[2].copias === 3 && /* al r2, cerrado antes de tocarle, ya no se le sube */ casos[2].quedan === 'r3,r4' && casos[2].igual;
  r.V4 = casos[3].copias === 4 && casos[3].quedan === 'r3,r4' && casos[3].igual;
  r.V5 = casos[4].copias === 2 && casos[4].igual && casos[4].cortes === 0 && casos[4].corto === 'llega';
  r.V6 = casos[5].corto === 'no' && casos[5].ms < 8000;
  r.V7 = [casos[6], casos[7]].every((c) => c.corto === 'llega' && c.muertos.length === 5 && c.ms < 10000);
  r.FALLOS = ['V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7'].filter((k) => !r[k]).length; r.resultado = r.FALLOS ? 'FALLO' : 'OK';
  salida('VOZLENTA ' + JSON.stringify(r)); process.exit(r.FALLOS ? 1 : 0);
})().catch((e) => { salida('VOZLENTA ' + JSON.stringify({ prueba: 'vozlenta', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
