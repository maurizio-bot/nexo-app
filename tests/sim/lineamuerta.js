// F-102 (lectura en frío): «la línea está ocupada» no puede tapar una conexión muerta ni al revés. NetLink y stageBlob de verdad, con sus
// conexiones reales (_connect, _dropDead); de mentira solo el WebSocket, la subida común de 1400 en 1400 bytes y el reloj.
//  M1 todas las conexiones muertas y una foto de 300 KB a medias: un texto y una llamada llegan por una conexión nueva en 5 s;
//  M2 los relés que lee el otro, muertos, mientras otro relé trae un poco de todo: el texto llega por una conexión nueva en 5 s;
//  M3 con datos y los dos primeros relés muertos, el primer trozo de una foto pasa a los otros dos en unos 11 s;
//  M4 subida lenta y sana: volver a la app (pregunta mínima a todos) no corta la conexión ni sube el trozo otra vez;
//  M5 las conexiones se cierran y vuelven con el trozo a medias: la espera acaba al cerrarse, y al terminar no queda nada apuntado como «subiendo»;
//  M6 una foto de 300 KB por 2G (6 KB/s): cada trozo, dos copias (la segunda, detrás: 27-12).   M7 dos archivos a la vez con un relé que se cierra: nada queda apuntado.
// Uso: node lineamuerta.js
'use strict';
const { importSrc } = require('./srcmod'); const { relojMentira } = require('./reloj_mentira');
const salida = console.log, espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
(async () => {
  const r = { prueba: 'lineamuerta' }; console.log = console.warn = () => {};
  const { NetLink } = await importSrc('net/net_link.js'), B = await importSrc('net/blob_mailbox.js'); B.blobCryptoUse(globalThis.crypto); const R = relojMentira();
  const mk = async (bps) => {
    const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] }), urls = [1, 2, 3, 4].map((i) => 'wss://r' + i + '.test');
    const linea = { t0: 0, turno: [], reloj: null }, muerto = new Set(), trozos = [], guardado = new Map(), abre = {}, ws = {}, todas = {}, cortes = [];
    const saca = () => {
      linea.turno = linea.turno.filter((c) => c.ws.readyState === 1);
      let b = (Date.now() - linea.t0) * bps / 1000;
      while (linea.turno.length && b >= Math.min(1400, linea.turno[0][0].b)) { const c = linea.turno.shift(), n = Math.min(1400, c[0].b); b -= n; linea.t0 += n * 1000 / bps; c[0].b -= n; const x = c[0].b ? null : c.shift(); if (c.length) linea.turno.push(c); if (x) x.f(); }
      linea.reloj = linea.turno.length ? setTimeout(saca, 10) : null;
    };
    net._metered = true; net.relayUrls = () => urls; net._sparePool = () => []; net._nip11 = () => {}; net._helloAll = () => {}; net.tick = () => {}; net.relays.clear();
    net._newSocket = (u) => {
      const w = { readyState: 0, muerta: false, close() { this.readyState = 3; }, di(m) { if (this.readyState === 1 && this.onmessage) this.onmessage({ data: JSON.stringify(m) }); } }, cola = []; cola.ws = w; ws[u] = w; (todas[u] = todas[u] || []).push(w); abre[u] = (abre[u] || 0) + 1;
      w.send = (s) => {
        const m = JSON.parse(s); if (m[0] === 'EVENT' && m[1].kind !== 1059) trozos.push(u);
        if (w.muerta || w.readyState !== 1) return;
        if (!cola.length) linea.turno.push(cola);
        if (!linea.reloj) { linea.t0 = Date.now(); linea.reloj = setTimeout(saca, 10); }
        cola.push({ b: s.length, f: () => { if (w.muerta) return; if (m[0] === 'REQ') w.di(['EOSE', m[1]]); if (m[0] === 'EVENT') { guardado.set(m[1].id, 1); w.di(['OK', m[1].id, true, '']); } } });
      };
      setTimeout(() => { if (w.readyState) return; w.readyState = 1; if (w.onopen) w.onopen(); }, 20);
      return w;
    };
    const dd = net._dropDead; net._dropDead = function(u, rl, why) { cortes.push(u); return dd.call(net, u, rl, why); };
    urls.forEach((u) => net._connect(u)); await espera(300);
    // Todas las que haya con ese relé (la de siempre y la de al lado), en orden o al revés
    const cierra = (u, alReves) => { const l = todas[u].filter((w) => w.readyState === 1); (alReves ? l.reverse() : l).forEach((w) => { w.readyState = 3; if (w.onclose) w.onclose(); }); return l.length; };
    const corto = (prio, nx) => {
      const ev = { id: (prio ? 'b' : 'c').repeat(64), kind: 1059, pubkey: 'd'.repeat(64), tags: [['p', 'e'.repeat(64)]], content: 'hola', created_at: Math.floor(Date.now() / 1000), sig: 'f'.repeat(128) };
      (net._evPrio || (net._evPrio = new WeakMap())).set(ev, prio || 'alta');
      return net._publish(ev, null, nx).then(() => 'llega', () => 'no');
    };
    return { net, urls, ws, trozos, guardado, cortes, corto, cierra, abre };
  };
  const b64 = (kb, x) => { const a = new Uint8Array(kb * 1024); for (let i = 0; i < a.length; i++) { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; a[i] = x >> 8; } return Buffer.from(a).toString('base64'); };
  const sube = (T, kb, x) => B.stageBlob(T.net, b64(kb, x || 7), {}).then((s) => s, (e) => ({ error: e.code || String(e) }));
  const tope = (p, ms) => Promise.race([p, espera(ms).then(() => 'tope')]);
  const casos = await R.corre(Promise.all([
    ...['', 'llamada'].map(async (prio) => { const T = await mk(100000); T.urls.forEach((u) => { T.ws[u].muerta = true; }); void sube(T, 300); await espera(300); const t0 = Date.now(), c = await T.corto(prio); return { corto: c, ms: Date.now() - t0, cortes: T.cortes.length }; }),
    (async () => {
      const T = await mk(1e6); T.net.peerReads = () => T.urls.slice(0, 2); T.net._repToV = () => false; T.ws[T.urls[0]].muerta = T.ws[T.urls[1]].muerta = true;
      const iv = setInterval(() => T.ws[T.urls[2]].di(['EVENT', 'x', { id: String(Date.now()).padStart(64, '0'), kind: 1059, content: 'x'.repeat(1500) }]), 500);
      const t0 = Date.now(), c = await T.corto('', 'nxb0000002'); clearInterval(iv); return { corto: c, ms: Date.now() - t0, cortes: T.cortes.length };
    })(),
    (async () => { const T = await mk(100000); T.ws[T.urls[0]].muerta = T.ws[T.urls[1]].muerta = true; const t0 = Date.now(); void sube(T, 300); let ms = null; while (Date.now() - t0 < 100000 && ms === null) { await espera(100); if (T.guardado.size) ms = Date.now() - t0; } return { ms }; })(),
    (async () => { const T = await mk(6000), v = sube(T, 38); await espera(1000); T.net._probeRelays('al volver a la app'); const s = await v; await T.net._blobDetras; return { copias: T.trozos.length, cortes: T.cortes.length, relés: s.pointer ? s.pointer.relays.length : s.error }; })(),
    ...[false, true].map(async (alReves) => { const T = await mk(6000), ev = T.net.blobEvent(T.net.randomKey(), b64(38, 3), Math.floor(Date.now() / 1000) + 9e5), p = T.net.publishEach(ev, 1000, { only: T.urls.slice(0, 2), enough: 1 }); await espera(3000); const t0 = Date.now(); const cerradas = T.cierra(T.urls[0], alReves) + T.cierra(T.urls[1], alReves); const ok = await tope(p, 5000); await espera(3000); return { cerradas, ok: Array.isArray(ok) ? ok.length : ok, ms: Date.now() - t0 - 3000, subeB: T.net._subeB, subiendo: T.net._subiendo && T.net._subiendo() }; }),
    (async () => { const T = await mk(6000), s = await sube(T, 300); await T.net._blobDetras; return { copias: T.trozos.length, trozos: s.pointer ? s.pointer.chunks.length : s.error, cortes: T.cortes.length }; })(),
    (async () => { const T = await mk(60000), a = sube(T, 200, 5), b = sube(T, 90, 9); await espera(1500); T.cierra(T.urls[0]); const x = await Promise.all([a, b]); return { bien: x.every((s) => !!s.pointer), subeB: T.net._subeB }; })(),
  ]), 600000);
  ['m1', 'm1ll', 'm2', 'm3', 'm4', 'm5', 'm5r', 'm6', 'm7'].forEach((k, i) => { r[k] = casos[i]; });
  r.M1 = [r.m1, r.m1ll].every((c) => c.corto === 'llega' && c.ms < 6000);
  r.M2 = r.m2.corto === 'llega' && r.m2.ms < 6000;
  r.M3 = r.m3.ms !== null && r.m3.ms < 15000;
  r.M4 = r.m4.cortes === 0 && r.m4.copias === 2 && r.m4.relés === 2;
  r.M5 = [r.m5, r.m5r].every((x) => x.cerradas > 2 && x.ok === 0 && x.ms < 1000 && x.subeB === 0 && x.subiendo === false);
  r.M6 = r.m6.copias === 2 * r.m6.trozos && r.m6.cortes === 0;
  r.M7 = r.m7.bien && r.m7.subeB === 0;
  r.FALLOS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7'].filter((k) => !r[k]).length; r.resultado = r.FALLOS ? 'FALLO' : 'OK';
  salida('LINEAMUERTA ' + JSON.stringify(r)); process.exit(r.FALLOS ? 1 : 0);
})().catch((e) => { salida('LINEAMUERTA ' + JSON.stringify({ prueba: 'lineamuerta', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
