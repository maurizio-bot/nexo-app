// F-17 S5 (diagnóstico real: nostr.bg y wellorder «no abrió (intento N seguido)» sin fin): un relé de la lista que NUNCA abre se
// reintentaba en cada vuelta de la app a primer plano (la vuelta ponía su espera a cero) y, como nunca llegó a abrir, jamás se apartaba
// (solo se aparta el que abre y se cae): conexiones y batería para nada. Ahora se aparta con espera creciente (5 → 30 min) mientras
// queden relés abiertos de sobra; no se quita de la lista ni se cierra el camino: se vuelve a probar a su hora y, si los abiertos
// bajan del mínimo, pronto.
// NetLink real (init, tick, _connect, cierres, visibilitychange), reloj y temporizadores falsos (como traficoreles.js: 10 min simulados
// sin esperar), relés simulados por `_newSocket` (los sanos abren y contestan EOSE; el muerto falla siempre a los 30 ms).
//  N1  el muerto es uno de RESERVA (como nostr.bg: solo se escucha), 4 de siempre + 1 de reserva sanos; la app va a 2.º plano y vuelve
//      cada 30 s durante 10 min: ≤ 4 intentos de conexión al muerto en esos 10 min (hoy ≥ 11);
//  N2  lo mismo con el muerto entre los de SIEMPRE: ≤ 4;
//  N3  los sanos siguen abiertos y no se reconectan de más (nada se recortó);
//  N4  camino no recortado: caen los sanos hasta quedar 1 abierto (menos del mínimo) → el apartado se vuelve a intentar en ≤ 35 s y se
//      sigue intentando como siempre (≥ 2 intentos en 5 min);
//  N5  un cambio de red real le da UNA oportunidad nueva (1 intento en el minuto siguiente), no otra ráfaga;
//  N6  si el relé revive, vuelve a usarse solo: abierto en ≤ 6 min desde que se apartó (sin tocar nada).
//  N7  (revisión) los PUENTES Bluetooth no cuentan como «quedan abiertos de sobra»: sin internet propio y con 2 puentes abiertos, los
//      relés reales fallan 20 min; vuelve internet (cambio de red) → todos los reales se reintentan y abren en ≤ 15 s (hoy: apartados
//      5 → 30 min, y ni el cambio de red ni el latido los adelantan);
//  N8  lo mismo sin aviso de cambio de red (la señal vuelve sola): algún relé real abierto en ≤ 20 s.
//      Los puentes de N7/N8 son entradas `gw` en net.relays montadas como lo hace gw_link.js (_addBridge: r.gw, r.realUrl, r.factory y
//      _connect), con un socket simulado que abre; GwLink real (Bluetooth) no corre en esta prueba.
// Imprime RELENUNCAABRE {json}. Uso: node relenuncaabre.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

// ── reloj y temporizadores falsos ──
let NOW = Date.UTC(2026, 11, 22, 15, 0, 0);
const realNow = Date.now, realSetTimeout = setTimeout;
let timers = [], tid = 1;
function fakeTimers() {
  Date.now = () => NOW;
  global.setTimeout = (fn, ms) => { const t = { id: tid++, at: NOW + (ms || 0), fn, unref() {} }; timers.push(t); return t; };
  global.clearTimeout = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
  global.setInterval = (fn, ms) => { const t = { id: tid++, at: NOW + ms, every: ms, fn, unref() {} }; timers.push(t); return t; };
  global.clearInterval = global.clearTimeout;
}
const flush = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r)); await new Promise((r) => realSetTimeout(r, 1)); };
async function advance(ms) {
  const end = NOW + ms;
  for (;;) {
    timers.sort((a, b) => a.at - b.at || a.id - b.id);
    const t = timers[0];
    if (!t || t.at > end) break;
    NOW = Math.max(NOW, t.at);
    if (t.every) t.at += t.every; else timers.shift();
    try { t.fn(); } catch (e) {}
    await flush();
  }
  NOW = end; await flush();
}

// ── relés simulados ──
const SANOS = ['wss://a.example', 'wss://b.example', 'wss://c.example', 'wss://d.example'];
const RESERVA = 'wss://r.example', MUERTO = 'wss://muerto.example';
function mundo() {
  const m = { caidos: new Set([MUERTO]), intentos: {}, vivos: new Set() };
  m.socket = (url) => {
    m.intentos[url] = (m.intentos[url] || 0) + 1;
    const ws = { url, readyState: 0, send(d) {
      let x; try { x = JSON.parse(d); } catch (e) { return; }
      if (x[0] === 'REQ') setTimeout(() => { if (ws.readyState === 1 && ws.onmessage) ws.onmessage({ data: JSON.stringify(['EOSE', x[1]]) }); }, 20);
      if (x[0] === 'EVENT') setTimeout(() => { if (ws.readyState === 1 && ws.onmessage) ws.onmessage({ data: JSON.stringify(['OK', x[1].id, true, '']) }); }, 20);
    }, close() { if (ws.readyState === 3) return; ws.readyState = 3; m.vivos.delete(ws); setTimeout(() => { if (ws.onclose) ws.onclose({ code: 1000 }); }, 0); } };
    setTimeout(() => {
      if (ws.readyState !== 0) return;
      if (m.caidos.has(url)) { ws.readyState = 3; if (ws.onerror) ws.onerror({}); if (ws.onclose) ws.onclose({ code: 1006 }); }
      else { ws.readyState = 1; m.vivos.add(ws); if (ws.onopen) ws.onopen({}); }
    }, 30);
    return ws;
  };
  // el relé se cae de verdad: sus conexiones se cierran y las nuevas no abren
  m.caer = (url) => { m.caidos.add(url); [...m.vivos].filter((w) => w.url === url).forEach((w) => { w.readyState = 3; m.vivos.delete(w); if (w.onclose) w.onclose({ code: 1006 }); }); };
  return m;
}

async function telefono(NetLink, base, reserva, caidos) {
  timers = [];
  const doc = { visibilityState: 'visible', _l: [], addEventListener(ev, fn) { if (ev === 'visibilitychange') this._l.push(fn); } };
  global.document = doc;
  global.window = { NEXO_NET_RELAYS: base.slice(), NEXO_SPARE_RELAYS: reserva.slice(), addEventListener() {}, dispatchEvent() {} };
  global.CustomEvent = function (n, o) { this.type = n; this.detail = o && o.detail; };
  const m = mundo(); (caidos || []).forEach((u) => m.caidos.add(u));
  const contactos = [{ nexoId: 'nxb0000002', nt: 1, publicKey: 'pk', lastSeen: NOW }];
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => contactos });
  net._newSocket = m.socket;
  // lo que no es de los relés (contactos, saludos, presencia, calendario, parte nativa) no hace falta: un contacto por internet y nada más
  net._saveState = () => {}; net._refreshTags = async () => false; net.inTags = new Map([['ab'.repeat(32), 'nxb0000002']]); net.reqTags = new Map();
  net.gw = { tick() {} }; net._bgConfig = () => {}; net._drainBg = () => {}; net._hello = () => {}; net._helloAll = () => {};
  net._presInit = () => {}; net._presTick = () => {}; net._presPublish = () => Promise.resolve();
  net.calCheck = () => {}; net.calReparto = () => {}; net.calRespaldoTick = () => {}; net._torTick = () => {}; net._readsChanged = () => false; net._theirsTick = () => {};
  await net.init(); // pone el manejador real de visibilitychange y el latido (tick cada 15 s)
  const vis = (v) => { doc.visibilityState = v; doc._l.forEach((fn) => { try { fn(); } catch (e) {} }); };
  const abiertos = () => [...net.relays.entries()].filter(([, r]) => r.open).map(([u]) => u);
  return { net, m, vis, abiertos };
}
// un puente Bluetooth abierto (entrada `gw` de net.relays, como gw_link.js)
function puente(t, nx) {
  const key = 'gw:' + nx, r = t.net.relays.get(key) || { backoff: 2000, waits: new Map() };
  r.gw = nx; r.realUrl = 'wss://p.example'; r.factory = () => t.m.socket(key); r.retryAt = 0;
  t.net.relays.set(key, r); t.net._connect(key);
}
const reales = (t) => [...t.net.relays.entries()].filter(([, x]) => x.open && !x.gw).map(([u]) => u);
async function sinInternetConPuentes(NetLink) {
  const t = await telefono(NetLink, SANOS, [RESERVA], SANOS.concat(RESERVA));
  puente(t, 'nxp0000001'); puente(t, 'nxp0000002');
  await advance(20 * 60000);
  const o = { puentes: t.abiertos().filter((u) => /^gw:/.test(u)).length, reales: reales(t).length,
    apartados: [...t.net.relays.values()].filter((x) => !x.gw && x._sidelined).length, antes: SANOS.map((u) => t.m.intentos[u] || 0) };
  t.m.caidos.clear(); // vuelve internet
  return { t, o };
}
// la app va a 2.º plano y vuelve cada 30 s durante `min` minutos
async function alternar(t, min) { for (let i = 0; i < min; i++) { await advance(30000); t.vis('hidden'); await advance(30000); t.vis('visible'); } }

(async () => {
  const r = { prueba: 'relenuncaabre', build: require('path').basename(require('./srcmod').buildDir) };
  fakeTimers();
  const { NetLink } = await importSrc('net/net_link.js');

  // N1: el muerto es de reserva
  let t = await telefono(NetLink, SANOS, [RESERVA, MUERTO]);
  await alternar(t, 10);
  r.intentos_reserva_10min = t.m.intentos[MUERTO] || 0;
  r.N1 = r.intentos_reserva_10min >= 1 && r.intentos_reserva_10min <= 4;
  // N3: los sanos, abiertos y sin reconexiones de más
  r.abiertos = t.abiertos().length; r.intentos_sanos = SANOS.concat(RESERVA).map((u) => t.m.intentos[u] || 0);
  r.N3 = r.abiertos === 5 && r.intentos_sanos.every((n) => n >= 1 && n <= 2);
  // N4: quedan menos abiertos que el mínimo → el apartado se intenta pronto y se sigue intentando
  const antes = t.m.intentos[MUERTO] || 0;
  SANOS.forEach((u) => t.m.caer(u));
  await advance(35000);
  r.abiertos_tras_caida = t.abiertos().length;
  r.intentos_pronto = (t.m.intentos[MUERTO] || 0) - antes;
  await advance(265000);
  r.intentos_5min_con_pocos = (t.m.intentos[MUERTO] || 0) - antes;
  r.N4 = r.abiertos_tras_caida === 1 && r.intentos_pronto >= 1 && r.intentos_5min_con_pocos >= 2;

  // N2: el muerto es de los de siempre
  t = await telefono(NetLink, SANOS.concat(MUERTO), [RESERVA]);
  await alternar(t, 10);
  r.intentos_siempre_10min = t.m.intentos[MUERTO] || 0;
  r.N2 = r.intentos_siempre_10min >= 1 && r.intentos_siempre_10min <= 4 && t.abiertos().length === 5;

  // N5: cambio de red real → una oportunidad nueva, sin ráfaga
  t = await telefono(NetLink, SANOS, [RESERVA, MUERTO]);
  await advance(120000);
  const a5 = t.m.intentos[MUERTO] || 0;
  t.net._onNetChange({ type: 'cell', prev: 'wifi' });
  await advance(60000);
  r.intentos_tras_cambio_red = (t.m.intentos[MUERTO] || 0) - a5;
  r.N5 = r.intentos_tras_cambio_red === 1 && t.abiertos().length === 5;

  // N6: revive → vuelve a usarse solo
  t = await telefono(NetLink, SANOS, [RESERVA, MUERTO]);
  await advance(120000);
  t.m.caidos.delete(MUERTO);
  const t6 = NOW; let abre = null;
  for (let i = 0; i < 80 && abre == null; i++) { await advance(15000); if (t.abiertos().indexOf(MUERTO) >= 0) abre = Math.round((NOW - t6) / 1000); }
  r.revive_abre_s = abre;
  r.N6 = abre != null && abre <= 360;

  // N7: sin internet propio + 2 puentes; vuelve internet con cambio de red
  let s7 = await sinInternetConPuentes(NetLink); t = s7.t;
  t.net._onNetChange({ type: 'cell', prev: 'wifi' });
  await advance(15000);
  r.N7_num = { puentes: s7.o.puentes, apartados_antes: s7.o.apartados, reales_abiertos_15s: reales(t).length,
    reintentados_15s: SANOS.filter((u, i) => (t.m.intentos[u] || 0) > s7.o.antes[i]).length };
  r.N7 = s7.o.puentes === 2 && s7.o.reales === 0 && r.N7_num.reintentados_15s === SANOS.length && r.N7_num.reales_abiertos_15s >= SANOS.length; // los de siempre (y el de reserva, si entró)
  // N8: lo mismo sin aviso de cambio de red
  s7 = await sinInternetConPuentes(NetLink); t = s7.t;
  await advance(20000);
  r.N8_num = { puentes: s7.o.puentes, apartados_antes: s7.o.apartados, reales_abiertos_20s: reales(t).length };
  r.N8 = s7.o.puentes === 2 && s7.o.reales === 0 && r.N8_num.reales_abiertos_20s >= 1;

  Date.now = realNow;
  r.resultado = ['N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7', 'N8'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('RELENUNCAABRE ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('RELENUNCAABRE {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); process.exit(1); });
