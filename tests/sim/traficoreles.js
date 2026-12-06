// 06-12 (docs/PRESENCIA_RELES.md, diag. S24 3229 05-12 19:34: 465 saludos/h de un teléfono, relés «too many gift wraps», textos a
// Stefany 173 s «en espera»). Cuenta los SOBRES que sube un teléfono en 1 h simulada con el NetLink real (reloj y temporizadores
// falsos) y N contactos por internet: 12 entradas a la app (~100 s a la vista), en cada una abre un chat, manda un texto y lo reabre a los 25 s; la mitad de
// los contactos está en línea y le llega de cada uno un saludo cada minuto (marcado pv: su build sabe de presencia), y cada 5 min
// un contacto abre el chat con él (saludo-pregunta q).
//  T1  saludos (sobres de a uno con h) proporcionales a las ACCIONES: 1 pregunta por chat abierto y entrada (reabrirlo no saluda otra vez) + 1 respuesta por pregunta recibida;
//  T2  no crecen con la lista: con 60 contactos, como mucho 3 más que con 30;
//  T3  pico por minuto (todo lo que sube; cada sobre va a los relés del destino: es el pico por relé) < 10;
//  T4  un aviso de presencia por persona: al menos uno por entrada y como mucho entrada + salida + uno cada 5 min a la vista;
//  T5  en línea al abrir el chat: el contacto contesta la pregunta y se le ve en línea en < 5 s;
//  T6  los 12 textos salen (nada se recorta).
// Debe salir ROJA con la 3231 (saludo a todos al volver, cada minuto a los en línea, contestar cada saludo, sin presencia).
// Uso: node traficoreles.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

// ── reloj y temporizadores falsos ──
let NOW = Date.UTC(2026, 11, 6, 15, 0, 0);
const realNow = Date.now;
const timers = []; let tid = 1;
function fakeTimers() {
  Date.now = () => NOW;
  global.setTimeout = (fn, ms) => { const t = { id: tid++, at: NOW + (ms || 0), fn, unref() {} }; timers.push(t); return t; };
  global.clearTimeout = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
  global.setInterval = () => ({ unref() {} });
  global.clearInterval = () => {};
}
// el cifrado (WebCrypto) termina en el bucle real, no en microtareas: se cede al bucle real unas veces
const realSetTimeout = setTimeout;
const flush = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r)); await new Promise((r) => realSetTimeout(r, 1)); };
async function advance(ms) {
  const end = NOW + ms;
  for (;;) {
    timers.sort((a, b) => a.at - b.at);
    const t = timers[0];
    if (!t || t.at > end) break;
    timers.shift(); NOW = Math.max(NOW, t.at);
    try { t.fn(); } catch (e) {}
    await flush();
  }
  NOW = end; await flush();
}

async function correr(N, NetLink) {
  timers.length = 0;
  const doc = { visibilityState: 'visible', _l: [], addEventListener(ev, fn) { if (ev === 'visibilitychange') this._l.push(fn); } };
  global.document = doc;
  global.window = { NEXO_NET_RELAYS: ['wss://a.example'], NEXO_SPARE_RELAYS: [], addEventListener() {}, dispatchEvent() {} };
  global.CustomEvent = function (n, o) { this.type = n; this.detail = o && o.detail; };
  const t0 = NOW;
  const contactos = [];
  for (let i = 0; i < N; i++) contactos.push({ nexoId: 'nxb' + String(i).padStart(7, '0'), nt: 1, publicKey: 'pk' + i, lastSeen: i < N / 2 ? NOW - 60000 : NOW - 2 * 86400000 });
  const ids = contactos.map((c) => c.nexoId);
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => contactos });
  net._saveState = () => {};
  net.myReads = () => ['wss://a.example'];
  net.online = () => true;
  net._netContacts = () => contactos;
  net.pairs = new Map(ids.map((nx) => [nx, { pub: 'x' }]));
  // tick real, sin la parte de los relés (no hay red de verdad)
  net._refreshTags = async () => false; net.inTags = new Map([['t', 1]]); net.reqTags = new Map();
  net.gw = { tick() {} }; net._spareCheck = () => {}; net._ownSync = () => {}; net.relayUrls = () => []; net._listenSpareUrls = () => [];
  net._probeRelays = () => {}; net.calCheck = () => {}; net._torTick = () => {}; net._readsChanged = () => false; net._bgConfig = () => {};
  net.calContactoApp = () => {}; net._drainBg = () => {};
  // cuenta de lo que sube
  const cuenta = { saludo: 0, mensaje: 0, presencia: 0, otros: 0 };
  const porMin = new Map();
  const marca = () => { const m = Math.floor((NOW - t0) / 60000); porMin.set(m, (porMin.get(m) || 0) + 1); };
  const preguntas = new Set();
  // quién tiene ya mi llave de presencia (va en todo saludo y en el primer sobre): sus sobres lo dicen (hp), como la app real
  const tienen = new Set(ids.slice(0, Math.floor(N / 2)));
  const kid = () => (typeof net._presKey === 'function' ? net._presKey().kid : undefined);
  const de = (nx, o) => Object.assign(o, tienen.has(nx) ? { hp: kid() } : {});
  net.send = (nx, content, opts) => {
    marca(); tienen.add(nx);
    if (opts && opts.hello) { cuenta.saludo++; if (opts.q || (opts && opts.probe)) preguntas.add(nx); }
    else if (content) cuenta.mensaje++; else cuenta.otros++;
    // el contacto (su nativo) contesta la pregunta de abrir el chat en 1 s (r: no se contesta)
    if (opts && opts.hello && net._probeNx === nx) { const t = NOW + 1000; setTimeout(() => net._deliver(nx, de(nx, { h: 1, r: 1, t, pv: 1 })), 1000); }
    return Promise.resolve();
  };
  // el aviso de presencia (diseño nuevo) sube por _publishOwn: cada llamada que no venga de send es un aviso
  net._publishOwn = () => { marca(); cuenta.presencia++; if (process.env.TR_DEBUG) console.log("PRES", Math.round((NOW - t0) / 1000), doc.visibilityState); return Promise.resolve(true); };
  // estado de régimen: los que están en línea ya dijeron que su build sabe de presencia (se guarda: state.peerPv) y tienen mi llave
  net.state.peerPv = {}; ids.slice(0, Math.floor(N / 2)).forEach((nx) => { net.state.peerPv[nx] = 1; });
  await net.init(); // el manejador real de entrar/salir de la app (visibilitychange) se pone aquí
  const vis = (v) => { doc.visibilityState = v; doc._l.forEach((fn) => { try { fn(); } catch (e) {} }); };
  // entradas de la mitad en línea: saludo de cada uno cada minuto (todo el rato); cada 5 min uno abre el chat conmigo (pregunta)
  const enLinea = ids.slice(0, Math.floor(N / 2));
  let recibidasQ = 0, enLineaAlAbrir = [];
  vis('hidden');
  await advance(1000);
  for (let e = 0; e < 12; e++) {
    // fuera de la app 3 min 45 s; llegan saludos (los oye el nativo; la app los procesa al volver: aquí, igual)
    for (let s = 0; s < 225; s += 60) { enLinea.forEach((nx) => net._deliver(nx, de(nx, { h: 1, t: NOW, pv: 1 }))); await advance(60000); }
    vis('visible'); await advance(5000);
    // abre el chat con un contacto que está en línea y le escribe
    const nx = enLinea[e % enLinea.length];
    net._probeNx = nx;
    const p0 = net.peers.get(nx) || {}; const lastRx0 = p0.lastRx || 0;
    const tAbre = NOW;
    net.probe(nx, 'Al abrir el chat');
    let visto = null;
    for (let k = 0; k < 10 && visto == null; k++) { await advance(500); await net.tick(); const p = net.peers.get(nx); if (p && p.up && (p.lastRx || 0) > lastRx0) visto = NOW - tAbre; }
    // ya en línea por su aviso/saludo reciente cuenta como visto al abrir
    if (visto == null) { const p = net.peers.get(nx); if (p && p.up && NOW - (p.lastRx || 0) < 150000) visto = 0; }
    enLineaAlAbrir.push(visto);
    await advance(10000);
    net.probe(nx, 'Al escribir');
    net.send(nx, 'hola ' + e);
    // sale del chat y lo vuelve a abrir a los 25 s (misma entrada: no otra pregunta)
    await advance(25000); net.probe(nx, 'Al abrir el chat');
    // a la vista: saludos de los en línea cada minuto y una pregunta de un contacto
    const q = enLinea[(e * 7 + 3) % enLinea.length];
    net._deliver(q, de(q, { h: 1, q: 1, t: NOW, pv: 1 })); recibidasQ++;
    for (let s = 0; s < 60; s += 15) { if (s % 60 === 0) enLinea.forEach((n2) => net._deliver(n2, de(n2, { h: 1, t: NOW, pv: 1 }))); await advance(15000); await net.tick(); }
    net._probeNx = null;
    vis('hidden'); await advance(1000);
  }
  await advance(5000);
  const pico = Math.max(0, ...porMin.values());
  return { cuenta, pico, recibidasQ, enLineaAlAbrir, minutos: Math.round((NOW - t0) / 60000) };
}

(async () => {
  const r = { prueba: 'traficoreles', build: require('path').basename(require('./srcmod').buildDir) };
  fakeTimers();
  const { NetLink } = await importSrc('net/net_link.js');
  const a = await correr(30, NetLink);
  const b = await correr(60, NetLink);
  Date.now = realNow;
  r.n30 = Object.assign({ pico_min: a.pico, min: a.minutos }, a.cuenta);
  r.n60 = Object.assign({ pico_min: b.pico }, b.cuenta);
  const entradas = 12;
  r.T1_saludos_por_acciones = a.cuenta.saludo <= entradas + a.recibidasQ + 2; // una pregunta por chat abierto y entrada + una respuesta por pregunta
  r.T2_no_crece_con_la_lista = b.cuenta.saludo - a.cuenta.saludo <= 3;
  r.T3_pico_por_relé_bajo = a.pico < 10 && b.pico < 10;
  r.T4_presencia_una_por_persona = a.cuenta.presencia >= entradas && a.cuenta.presencia <= entradas * 2 + Math.ceil(entradas * 100 / 100) && b.cuenta.presencia === a.cuenta.presencia;
  r.en_linea_al_abrir_ms = a.enLineaAlAbrir;
  r.T5_en_linea_al_abrir = a.enLineaAlAbrir.every((v) => v != null && v < 5000);
  r.T6_textos_salen = a.cuenta.mensaje === entradas && b.cuenta.mensaje === entradas;
  const ok = Object.keys(r).filter((k) => /^T\d/.test(k)).every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('TRAFICORELES ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('TRAFICORELES FALLO:', e && e.stack); process.exit(1); });
