// 06-12 (diag. S24 3229 19:09–19:34): «bajado de los relés … 10 MB, 9616 eventos, 9090 ya vistos (9,2 MB)». Con envíos sin ✓✓ (grupo a
// contactos ausentes) cada 15–30 s salía «Sin confirmación de …: vuelvo a pedir a 6 relé(s)» y CADA vez se pedía de nuevo lo de los
// últimos 2,5 min (tope RESYNC_MAX_BACK_MS + 30 s) a cada relé: lo ya pedido en la vuelta anterior bajaba otra vez, ~5 veces por relé.
// Lo guardado que ya trajo una vuelta no se pierde; lo que pudo perderse es lo repartido EN VIVO DESPUÉS de esa vuelta: basta pedir desde
// la vuelta anterior (con 10 s de margen). Contraprueba: la primera vuelta y un relé que no se pidió antes piden como siempre.
// P7c (10-12, diag. 3278): sin hora de envío («deslizar abajo») el registro decía «el envío salió hace NaN s».
// Uso: node resyncrepetido.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'resyncrepetido' };
  const { netRelays } = await importSrc('net/net_relays.js');
  const reqs = [];
  const mkRelay = (url) => ({ url, open: true, ws: {}, sub: 'nxold' });
  const net = Object.assign(Object.create(netRelays), {
    relays: new Map([['wss://a', mkRelay('wss://a')], ['wss://b', mkRelay('wss://b')]]),
    state: { lastSeen: Date.now() - 3600000 }, inTags: new Map([['t', 1]]), reqTags: new Map(),
    relayUrls() { return Array.from(this.relays.keys()); }, _saveState() {}, // F-25: en la app son de NetLink (marca «visto hasta» por relé)
    _viejasFiltro: () => null, _viejasEose() {}, _oidoEspera: () => false, _atrMas() {}, _oidaMargen() { return this._sinceMarginS(); }, // F-176, F-215 y F-212: en la app vienen de net_req, net_relevo y net_oida
    _subWanted: () => true, _cellUnread() {}, _cellMode: () => false, _sinceMarginS: () => 120,
    _tagsOn() { return { p: Array.from(this.inTags.keys()), keys: [] }; }, // SEG-3: en la app viene de net_publish (reparto por relé)
    _send(rel, msg) { if (msg[0] === 'REQ') reqs.push({ url: rel.url, since: msg[2].since }); },
  });
  const realNow = Date.now; let now = realNow();
  Date.now = () => now;
  const start = now - 10 * 60000;   // el envío sin ✓✓ salió hace 10 min
  net.resync('m1', start);
  const first = reqs.slice(); reqs.length = 0;
  r.primera_pide_tope = first.length === 2 && first.every((q) => q.since === Math.floor((now - 120000) / 1000));
  const t1 = now;
  now += 30000; net.resync('m1', start);
  const second = reqs.slice(); reqs.length = 0;
  // LA PRUEBA: la 2.ª vuelta pide desde la 1.ª (−10 s), no otra vez 2 min
  r.segunda_desde_la_anterior = second.length === 2 && second.every((q) => q.since === Math.floor(t1 / 1000) - 10);
  // contraprueba: un relé que no se pidió en las vueltas anteriores (abrió después) pide el tope de siempre
  net.relays.set('wss://c', mkRelay('wss://c'));
  now += 30000; net.resync('m1', start);
  const third = reqs.slice(); reqs.length = 0;
  const c = third.find((q) => q.url === 'wss://c');
  r.relé_nuevo_pide_tope = !!c && c.since === Math.floor((now - 120000) / 1000);
  // contraprueba: el freno de 15 s sigue
  now += 5000; r.freno_sigue = net.resync('m1', start) === 0;
  // contraprueba: una suscripción normal (sin resync) no cambia: desde lastSeen − margen
  net._subscribe(net.relays.get('wss://a'));
  r.normal_no_cambia = reqs.length === 1 && reqs[0].since === Math.floor(net.state.lastSeen / 1000) - 120;
  // P7c (diag. 3278): «deslizar abajo» llama sin hora de envío: el registro no dice «hace NaN s»
  const logs = [], log0 = console.log; console.log = (m) => logs.push(String(m));
  now += 20000; net.resync('deslizar abajo en el chat');
  console.log = log0;
  r.sin_hora_sin_nan = logs.some((l) => /deslizar abajo/.test(l)) && !logs.some((l) => /NaN/.test(l));
  Date.now = realNow;

  const ok = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('RESYNCREPETIDO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('RESYNCREPETIDO FALLO:', e && e.stack); process.exit(1); });
