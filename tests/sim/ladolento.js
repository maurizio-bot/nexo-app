// F-102: ante la duda (¿lenta o muerta?), lo urgente sale por OTRA conexión al lado y la vieja se deja terminar. NetLink y stageBlob de verdad, con
// _connect, _publish y publishEach reales; de mentira, el WebSocket, la línea común (de 1400 en 1400 bytes) y el reloj (reloj_mentira.js).
//  L1/L2 todas las conexiones muertas y un archivo recién empezado: un texto y una llamada llegan por una conexión nueva en 5 s;
//  L3 los dos relés que lee el otro, muertos, y uno vivo trayendo poco: el texto llega en 5 s;   L4 lo mismo, y además con un archivo a medias;
//  L5 primer trozo con los dos primeros relés muertos: otro relé lo tiene en 11,5 s (con Wi-Fi y con datos);
//  L6 subida de 38 KB por 2G (6 KB/s) con textos en medio: ni un corte, ni un trozo de más, y cada texto llega en 6 s;
//  L7 un relé que manda mucho pero ya no recibe lo mío: el texto le llega en 5 s y lo que trae no se corta;
//  L8 subida sana de 38 KB a 4 KB/s por Wi-Fi (cuatro copias a la vez, unos 50 s) con textos a los 30 s: ni cortes ni copias de más;
//  L9 freno: diez textos seguidos con todo muerto abren como mucho una conexión de más por relé, y al acabar no queda ninguna de más;
//  L10 sin red de ninguna clase (nada abre): el texto se da por no enviado en 8 s, para que salga por otro camino;
//  L12 cuarenta vueltas de cortes barajados (siempre los mismos): conexiones que mueren, se cierran o vuelven, también la de al lado y a medio abrir, con
//      un archivo a medias y ocho textos: cada envío termina diciendo qué pasó, ninguno se da por enviado sin estarlo, los que no salieron salen al
//      repetirlos, y al final no queda conexión de más, espera ni archivo apuntado;
//  L13/L14 la BAJADA ocupada por lo atrasado (una sola cola para todas las conexiones, a 6 KB/s y a 1,5 KB/s) y los relés sanos: tres textos llegan,
//      ni un corte, ni un relé en pausa, ni conexión de más al acabar;  L15 lo mismo, con dos relés muertos de verdad: el texto llega en 5 s;
//  L16 la vieja se cierra con la de al lado aún abriendo y el reintento abre otra: gane quien gane, queda una por relé y la buena no se corta;
//  L17 cambio de red con la vieja ya cerrada y la de al lado abriendo: no queda ninguna de la red de antes;   L18 un relé que sale de la lista no deja nada;
//  L19 volver a la app con una subida lenta y sana: ni cortes ni más de dos conexiones de más en total;
//  L20 todo muerto con un archivo a medias: tras escribir un texto se vuelve a OÍR: una llamada que entra a los 6 s se oye;
//  L21 bajada ocupada y sana, y los relés no admiten otra conexión: no se corta la que hay y los textos quedan guardados;
//  L22 pasar a «siempre Tor» con la vieja ya cerrada y la de al lado aún abriendo (y la nueva, por Tor, tarda): la de antes, directa, no ocupa el sitio;
//  L11 en todos: cada texto que se dio por enviado está guardado en un relé, y nadie recibe dos veces lo mismo.
// Uso: node ladolento.js
'use strict';
const { importSrc } = require('./srcmod'); const { relojMentira } = require('./reloj_mentira');
const salida = console.log;
(async () => {
  const r = { prueba: 'ladolento' }; console.log = console.warn = () => {};
  const { NetLink } = await importSrc('net/net_link.js'), B = await importSrc('net/blob_mailbox.js'); B.blobCryptoUse(globalThis.crypto);
  const R = relojMentira(), espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const mk = async (bps, wifi) => {
    const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] }), urls = [1, 2, 3, 4].map((i) => 'wss://r' + i + '.test');
    const T = { net, urls, ws: {}, abre: {}, trozos: [], guardado: new Map(), cortes: 0, porque: [], vivas: new Set(), maxPorRele: 0, sinRed: false, repetidos: 0, vistos: new Set() };
    const linea = { t0: 0, turno: [], reloj: null };
    const saca = () => {
      linea.turno = linea.turno.filter((c) => c.ws.readyState === 1);
      let b = (Date.now() - linea.t0) * bps / 1000;
      while (linea.turno.length && b >= Math.min(1400, linea.turno[0][0].b)) { const c = linea.turno.shift(), n = Math.min(1400, c[0].b); b -= n; linea.t0 += n * 1000 / bps; c[0].b -= n; const x = c[0].b ? null : c.shift(); if (c.length) linea.turno.push(c); if (x) x.f(); }
      linea.reloj = linea.turno.length ? setTimeout(saca, 10) : null;
    };
    net._metered = !wifi; net.relayUrls = () => urls; net._sparePool = () => []; net._nip11 = () => {}; net._helloAll = () => {}; net.tick = () => {}; net.relays.clear();
    const ev0 = net._onEvent; net._onEvent = function(e, rl) { if (T.vistos.has(e.id)) T.repetidos++; T.vistos.add(e.id); return ev0 && 0; };
    net._newSocket = (u) => {
      const w = { u, readyState: 0, muerta: false, soloBaja: false, close() { this.readyState = 3; T.vivas.delete(this); }, di(m) { const s = JSON.stringify(m), f = () => { if (this.readyState === 1 && this.onmessage) this.onmessage({ data: s }); }; if (!T.baja) { f(); return; } T.bajaLibre = Math.max(Date.now(), T.bajaLibre || 0) + s.length * 1000 / T.baja; setTimeout(f, T.bajaLibre - Date.now()); } }, cola = [];
      cola.ws = w; T.ws[u] = w; T.abre[u] = (T.abre[u] || 0) + 1; T.vivas.add(w);
      T.maxPorRele = Math.max(T.maxPorRele, Array.from(T.vivas).filter((x) => x.u === u).length);
      w.send = (s) => {
        const m = JSON.parse(s); if (m[0] === 'REQ' && m[2] && m[2]['#p'] && !w.muerta) (w.subs = w.subs || new Set()).add(m[1]); if (m[0] === 'EVENT' && m[1].kind !== 1059) T.trozos.push(u);
        if (w.muerta || w.soloBaja || w.readyState !== 1) return;
        if (!cola.length) linea.turno.push(cola);
        if (!linea.reloj) { linea.t0 = Date.now(); linea.reloj = setTimeout(saca, 10); }
        cola.push({ b: s.length, f: () => setTimeout(() => { if (w.muerta) return; if (m[0] === 'REQ') w.di(['EOSE', m[1]]); if (m[0] === 'EVENT') { if (!T.guardado.has(m[1].id)) T.guardado.set(m[1].id, Date.now()); w.di(['OK', m[1].id, true, '']); } }, 60) });
      };
      w.nace = Date.now(); setTimeout(() => { if (w.readyState || T.sinRed) return; if (T.niega && Array.from(T.vivas).some((x) => x !== w && x.u === u)) { w.readyState = 3; T.vivas.delete(w); if (w.onclose) w.onclose(); return; } w.readyState = 1; if (w.onopen) w.onopen(); }, T.tarda ? T.tarda(u) : 150);
      return w;
    };
    const dd = net._dropDead; net._dropDead = function(...a) { T.cortes++; T.porque.push(a[0].slice(6, 8) + ' ' + a[2] + ' ' + (Date.now() - T.t0)); return dd.apply(net, a); };
    urls.forEach((u) => net._connect(u)); await espera(3000); T.t0 = Date.now();
    let n = 0;
    T.corto = (prio, nx) => {
      const id = (++n).toString(16).padStart(64, '0'), t0 = Date.now();
      const ev = { id, kind: 1059, pubkey: 'd'.repeat(64), tags: [['p', 'e'.repeat(64)]], content: 'hola', created_at: Math.floor(t0 / 1000), sig: 'f'.repeat(128) };
      (net._evPrio || (net._evPrio = new WeakMap())).set(ev, prio || 'alta');
      return net._publish(ev, null, nx).then(() => 'llega', () => 'no').then((que) => { const g = T.guardado.get(id); if (que === 'llega' && !g) T.perdido = true; return { que, ms: Date.now() - t0, guardado: g ? g - t0 : null }; });
    };
    T.mata = (us) => us.forEach((u) => { T.ws[u].muerta = true; });
    T.deMas = () => T.vivas.size - urls.length;
    return T;
  };
  const b64 = (kb, x) => { const a = new Uint8Array(kb * 1024); for (let i = 0; i < a.length; i++) { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; a[i] = x >> 8; } return Buffer.from(a).toString('base64'); };
  const sube = (T, kb, x) => B.stageBlob(T.net, b64(kb, x || 7), {}).then((s) => s, (e) => ({ error: e.code || String(e) }));
  const todos = [];
  const caso = async (k, bps, wifi, f) => { const x = await R.corre((async () => { const T = await mk(bps, wifi); todos.push(T); return f(T); })().catch((e) => ({ error: String(e && e.stack || e).slice(0, 300) })), 400000); R.vacia(); r[k] = x; return x; };
  const enLlega = (c, ms) => !!c && c.que === 'llega' && c.ms <= ms;
  for (const [k, prio] of [['l1', ''], ['l2', 'llamada']]) await caso(k, 100000, false, async (T) => { T.mata(T.urls); void sube(T, 300); await espera(300); return T.corto(prio); });
  const trae = (T, u, cada) => setInterval(() => T.ws[u].di(['EVENT', 'x', { id: String(Date.now()).padStart(64, '0'), kind: 1059, content: 'x'.repeat(1500) }]), cada);
  const lee2 = (T) => { T.net.peerReads = () => T.urls.slice(0, 2); T.net._repToV = () => false; T.mata(T.urls.slice(0, 2)); };
  await caso('l3', 1e6, false, async (T) => { lee2(T); trae(T, T.urls[2], 500); return T.corto('', 'nxb0000002'); });
  await caso('l4', 1e6, false, async (T) => { lee2(T); trae(T, T.urls[2], 500); void sube(T, 300); await espera(300); return T.corto('', 'nxb0000002'); });
  for (const [k, wifi] of [['l5', false], ['l5w', true]]) await caso(k, 100000, wifi, async (T) => { T.mata(T.urls.slice(0, 2)); const t0 = Date.now(); void sube(T, 300); while (!T.guardado.size && Date.now() - t0 < 60000) await espera(50); return { ms: Date.now() - t0 }; });
  const sana = (kb, bps, cuando) => async (T) => { const t0 = Date.now(), v = sube(T, kb), cs = []; for (const c of cuando) { await espera(c - (Date.now() - t0)); cs.push(await T.corto('')); } const s = await v; await espera(20000); return { copias: T.trozos.length, relés: s.pointer ? s.pointer.relays.length : s.error, cortes: T.cortes, textos: cs.map((c) => c.que === 'llega' ? c.ms : c.que), deMas: T.deMas(), porque: T.porque }; };
  await caso('l6', 6000, false, sana(38, 6000, [1000, 9000, 14000]));
  await caso('l8', 4000, true, sana(38, 4000, [1000, 30000]));
  await caso('l7', 1e6, false, async (T) => { T.net.peerReads = () => T.urls.slice(0, 1); T.net._repToV = () => false; const w = T.ws[T.urls[0]]; w.soloBaja = true; const iv = setInterval(() => w.di(['EVENT', 'x', { id: String(Date.now()).padStart(64, '0'), kind: 1059, content: 'x'.repeat(3000) }]), 300); const c = await T.corto('', 'nxb0000002'); await espera(8000); c.porque = T.porque; c.sigueTrayendo = w.readyState === 1; clearInterval(iv); return c; });
  await caso('l9', 100000, false, async (T) => { T.mata(T.urls); void sube(T, 300); await espera(300); const cs = []; for (let i = 0; i < 10; i++) { cs.push(T.corto('')); await espera(200); } const x = await Promise.all(cs); await espera(30000); return { ms: x.map((c) => c.que + ' ' + c.ms), trozos: T.trozos.length, porque: T.porque, llegan: x.filter((c) => enLlega(c, 5000)).length, maxPorRele: T.maxPorRele, abre: Math.max(...T.urls.map((u) => T.abre[u])), deMas: T.deMas() }; });
  await caso('l10', 100000, false, async (T) => { T.mata(T.urls); T.sinRed = true; void sube(T, 300); await espera(300); return T.corto(''); });
  const baja = (bps, kb, muertos) => async (T) => {
    T.baja = bps; if (muertos) T.mata(T.urls.slice(0, 2));
    for (let i = 0; i < kb; i++) T.ws[T.urls[muertos ? 2 + i % 2 : i % 4]].di(['EVENT', 'x', { id: ('a' + i).padStart(64, '0'), kind: 1059, content: 'x'.repeat(900) }]);
    const cs = []; for (let i = 0; i < 3; i++) { cs.push(T.corto('')); await espera(400); } const x = await Promise.all(cs); await espera(60000);
    return { textos: x.map((c) => c.que), llegan: x.map((c) => c.guardado), ms: x.map((c) => c.ms), cortes: T.cortes, porque: T.porque.slice(0, 4), pausas: Array.from(T.net.relays.values()).filter((q) => (q.coolUntil || 0) > 0).length, deMas: T.deMas(), max: T.maxPorRele };
  };
  await caso('l13', 1e6, false, baja(6000, 66)); await caso('l14', 1e6, false, baja(1500, 30)); await caso('l15', 1e6, false, baja(6000, 66, true));
  await caso('l21', 1e6, false, async (T) => { T.niega = true; return baja(6000, 66)(T); });
  const latido = (T) => setInterval(() => T.urls.forEach((u) => { const q = T.net.relays.get(u); if (q && !q.ws && Date.now() >= (q.retryAt || 0)) T.net._connect(u); }), 500);
  const cierra = (T, w) => { w.readyState = 3; T.vivas.delete(w); if (w.onclose) w.onclose(); };
  const fin = (T) => ({ cortes: T.cortes, porque: T.porque.slice(0, 4), deMas: T.deMas(), max: T.maxPorRele, lados: Array.from(T.net.relays.values()).filter((q) => q.lado).length, abiertas: Array.from(T.net.relays.values()).filter((q) => q.open && q.ws && q.ws.readyState === 1).length });
  // Un relé con la vieja muerta y la de al lado tardando 8 s en abrir; a los 4 s se cierra la vieja
  const abriendo = (otra, luego) => async (T) => {
    T.net.peerReads = () => T.urls.slice(0, 1); T.net._repToV = () => false; T.mata([T.urls[0]]); trae(T, T.urls[2], 300); T.net._linea = () => () => true;
    T.tarda = () => 8000; const vieja = T.ws[T.urls[0]], c = T.corto('', 'nxb0000002'); await espera(3600); const habia = !!T.net.relays.get(T.urls[0]).lado;
    T.tarda = () => otra; latido(T); cierra(T, vieja); const x = await luego(T, c); await espera(60000); return Object.assign({ habia }, x, fin(T));
  };
  await caso('l16', 1e6, false, abriendo(20000, async () => ({}))); await caso('l16b', 1e6, false, abriendo(150, async () => ({})));
  await caso('l17', 1e6, false, abriendo(150, async (T) => { const t = Date.now(); T.net._netBurst = null; T.net._applyNetChange('wifi', ['cell']); await espera(15000); return { deAntes: Array.from(T.vivas).filter((w) => w.nace < t).length }; }));
  await caso('l22', 1e6, false, abriendo(20000, async (T) => { const t = Date.now(); T.net.setTor(true); await espera(15000); return { deAntes: Array.from(T.vivas).filter((w) => w.u === T.urls[0] && w.nace < t).length, tor: T.net.state.tor }; }));
  await caso('l18', 1e6, false, abriendo(150, async (T) => { const u = T.urls[0]; T.urls.shift(); Object.assign(T.net, { _sparePool: () => [u], _baseRelayUrls: () => T.urls, _listenSpares: () => false, _spareOn: [u], _ownSync: () => {} }); T.net._spareCheck(); await espera(15000); return { deEse: Array.from(T.vivas).filter((w) => w.u === u).length, vuelve: T.net.relays.has(u) }; }));
  await caso('l19', 4000, true, async (T) => { const v = sube(T, 38); await espera(1500); const n = () => Object.values(T.abre).reduce((a, b) => a + b, 0), a = n(); T.net._probeRelays('al volver a la app'); const s = await v; await espera(30000); return Object.assign({ nuevas: n() - a, relés: s.pointer ? s.pointer.relays.length : s.error }, fin(T)); });
  // Entra una llamada a los 6 s de todo muerto: el relé la reparte a toda suscripción viva que pida sobres; se apunta cuándo la oye la app
  for (const [k, bps] of [['l20', 100000], ['l20b', 6000]]) await caso(k, bps, false, async (T) => {
    T.urls.forEach((u) => { const q = T.net.relays.get(u); q.sub = 'nx1'; q.subPs = ['mia']; q.liveSub = q.sub; }); T.net._subscribe = function(q) { q.sub = 'nx2'; q.subPs = ['mia']; q.liveSub = q.sub; q.ws.subs = new Set(['nx2']); };
    let oyo = null, veces = 0; T.net._onEvent = (e) => { if (/^f+$/.test(e.id)) { oyo = oyo || Date.now(); veces++; } };
    T.mata(T.urls); void sube(T, 300); await espera(300); const c = await T.corto(''); await espera(2500); const t0 = Date.now();
    for (let i = 0; i < 100 && !oyo; i++) { T.vivas.forEach((w) => { if (!w.muerta && w.readyState === 1 && w.subs) w.subs.forEach((x) => w.di(['EVENT', x, { id: 'f'.repeat(64), kind: 1059 }])); }); await espera(100); }
    return { ms: c.ms, oye: oyo && oyo - t0, veces };
  });
  const mal = []; let noSalio = 0, lados = 0;
  for (let v = 1; v <= 40; v++) {
    let x = v * 7919; const az = (n) => { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; return (x >> 12) % n; };
    const T = await R.corre(mk([4000, 20000, 1e6][v % 3], v % 2), 5000); todos.push(T);
    setInterval(() => T.net.relays.forEach((q, u) => { if (!q.ws && Date.now() >= (q.retryAt || 0)) T.net._connect(u); }), 15000); // el latido de la app, que aquí está apagado
    const de = T.net._alLado; T.net._alLado = function(...a) { const habia = a[0].lado, si = de.apply(T.net, a); if (!habia && a[0].lado) lados++; return si; };
    const dicho = await R.corre((async () => {
      void sube(T, 40 + az(120), v);
      const cs = [], corta = (async () => { for (let k = 0; k < 10; k++) { await espera(200 + az(1500)); const l = Array.from(T.vivas).filter((w) => !w.muerta), w = l[az(Math.max(1, l.length))]; if (!w) continue; if (az(3)) w.muerta = true; else { w.readyState = 3; T.vivas.delete(w); if (w.onclose) w.onclose(); } } })();
      for (let k = 0; k < 8; k++) { await espera(az(2500)); cs.push(T.corto(k % 4 ? '' : 'llamada')); }
      const a = await Promise.all(cs); await corta; noSalio += a.filter((c) => c.que === 'no').length;
      const b = []; for (const c of a) if (c.que === 'no') { let y = null; for (let k = 0; k < 6 && (!y || y.que === 'no'); k++) { y = await T.corto(''); if (y.que === 'no') await espera(5000); } b.push(y); }
      await espera(150000); await T.net._blobDetras; await espera(20000); return { a, b }; // 27-12: la segunda copia del archivo va detrás y a 4 KB/s puede acabar después
    })(), 600000);
    const cola = Array.from(T.net.relays.values()), bien = dicho !== 'tope' && dicho.a.length === 8 && !T.perdido && dicho.a.every((c) => c.ms <= 62000) && dicho.b.every((c) => c.que === 'llega')
      && T.maxPorRele <= 2 && T.deMas() <= 0 && cola.every((q) => !q.lado && q.waits.size === 0) && !(T.net._subeB > 0);
    if (!bien) mal.push({ v, tope: dicho === 'tope', perdido: !!T.perdido, max: T.maxPorRele, deMas: T.deMas(), lado: cola.filter((q) => q.lado).length, esperas: cola.reduce((n, q) => n + q.waits.size, 0), subeB: T.net._subeB, ms: dicho.a && Math.max(...dicho.a.map((c) => c.ms)), b: dicho.b && dicho.b.map((c) => c.que).join() });
    R.vacia();
  }
  r.l12 = { mal: mal.length, porque: mal.slice(0, 3), noSalio, lados }; r.L12 = mal.length === 0 && lados > 20;
  r.L1 = enLlega(r.l1, 5000); r.L2 = enLlega(r.l2, 5000); r.L3 = enLlega(r.l3, 5000); r.L4 = enLlega(r.l4, 5000);
  r.L5 = r.l5.ms <= 11500 && r.l5w.ms <= 11500;
  r.L6 = r.l6.copias === 2 && r.l6.relés === 2 && r.l6.cortes === 0 && r.l6.deMas === 0 && r.l6.textos.every((x) => x <= 6000);
  r.L7 = enLlega(r.l7, 5000) && r.l7.sigueTrayendo;
  r.L8 = r.l8.copias === 4 && r.l8.relés >= 2 && r.l8.cortes === 0 && r.l8.deMas === 0 && r.l8.textos.every((x) => typeof x === 'number');
  const bajaBien = (x) => !!x.textos && x.textos.every((q) => q === 'llega') && x.llegan.every((m) => m !== null && m <= 5000) && x.deMas <= 0 && x.max <= 2;
  r.L13 = bajaBien(r.l13) && r.l13.cortes === 0 && r.l13.pausas === 0; r.L14 = bajaBien(r.l14) && r.l14.cortes === 0 && r.l14.pausas === 0; r.L15 = bajaBien(r.l15);
  const una = (x) => x.habia && x.deMas <= 0 && x.max <= 2 && x.lados === 0;
  r.L16 = [r.l16, r.l16b].every((x) => una(x) && x.abiertas === 4 && x.cortes === 0); r.L17 = una(r.l17) && r.l17.deAntes === 0; r.L22 = una(r.l22) && r.l22.tor === true && r.l22.deAntes === 0; r.L18 = r.l18.habia && r.l18.deEse === 0 && !r.l18.vuelve;
  r.L19 = r.l19.nuevas <= 2 && r.l19.cortes === 0 && r.l19.deMas <= 0; r.L20 = [r.l20, r.l20b].every((x) => x.oye !== null && x.oye <= 1500);
  r.L21 = !!r.l21.llegan && r.l21.llegan.every((m) => m !== null && m <= 5000) && r.l21.cortes === 0 && r.l21.deMas <= 0;
  r.L9 = r.l9.llegan === 10 && r.l9.maxPorRele <= 2 && r.l9.abre <= 3 && r.l9.deMas === 0;
  r.L10 = r.l10.que === 'no' && r.l10.ms <= 8000;
  r.L11 = todos.every((T) => !T.perdido && T.repetidos === 0);
  const K = Array.from({ length: 22 }, (_, i) => 'L' + (i + 1));
  r.FALLOS = K.filter((k) => !r[k]).length; r.rojas = K.filter((k) => !r[k]).join(); r.resultado = r.FALLOS ? 'FALLO' : 'OK';
  salida('LADOLENTO ' + JSON.stringify(r)); process.exit(r.FALLOS ? 1 : 0);
})().catch((e) => { salida('LADOLENTO ' + JSON.stringify({ prueba: 'ladolento', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
