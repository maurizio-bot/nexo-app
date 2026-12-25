// 29-11 (contrato G.3; diag. S24 28-11 16:44: 1 h sin internet propio y el puente por el S23 contestando «no pudo abrir la sesión (relé
// desconocido)»; 3 fotos esperaron 1 h). El puente ofrecía los relés abiertos en ese momento y al pedir la sesión exigía que el relé
// siguiera abierto AHORA, aunque la sesión abre su propia conexión al relé.
//  O1  el puente abre la sesión con un relé que ofreció hace poco aunque ya no lo tenga abierto;
//  O2  y con uno de su lista de siempre aunque no esté abierto;
//  O3  a un relé que no conoce dice que no, y el «no» lleva su lista de relés de ahora;
//  O4  el que pide sigue con esa lista nueva por el mismo puente (antes se quedaba sin oferta a los 3 «no»).
// Contraprueba (build anterior): O1 falla («relé desconocido»).
// Uso: node puenteoferta.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'puenteoferta' };
  global.window = global.window || {};
  const { GwLink } = await importSrc('net/gw_link.js'), { GwPresta } = await importSrc('net/gw_presta.js');
  const A = 'wss://a.example', B = 'wss://b.example', C = 'wss://c.example', X = 'wss://x.example';
  const mk = (abiertos, lista) => {
    const relays = new Map(); abiertos.forEach((u) => relays.set(u, { open: true }));
    const tx = [], socks = [];
    const g = Object.create(GwLink.prototype);
    Object.assign(g, { net: { relays, relayUrls: () => lista, wifi: true, _newSocket: (u) => { const ws = { url: u, close() {} }; socks.push(ws); return ws; } },
      askedBy: new Map(), blobBytes: new Map(), totals: new Map(), sess: new Map(), stats: { rejected: 0, sessions: 0, up: 0 }, _canShare: () => 'ok', _wdCan: () => false, _sameLink: () => false, pre: new GwPresta(),
      _tx: (dev, o) => tx.push(o) });
    return { g, tx, socks, relays };
  };

  // O1
  let w = mk([A, B], [A, B, C]);
  w.g._srvAsk('nxc0000001', 'dev1');
  r.oferta = w.tx[0] && w.tx[0].u;
  w.relays.delete(A); // el relé A se me cierra
  try { w.g._srvOpen('nxc0000001', 'dev1', { s: '0123456789ab', u: A }); } catch (e) { r.error_O1 = String(e).slice(0, 200); }
  const no1 = w.tx.find((o) => o.op === 'k' && o.ok === 0);
  r.O1 = !no1 && w.socks.length === 1 && w.socks[0].url === A;
  if (process.env.CONTRA) { console.log('PUENTEOFERTA_CONTRA ' + JSON.stringify({ no: no1 || null, O1: r.O1 })); process.exit(r.O1 ? 1 : 0); }

  // O2
  w = mk([A], [A, B, C]);
  try { w.g._srvOpen('nxc0000002', 'dev2', { s: '0123456789ac', u: C }); } catch (e) { r.error_O2 = String(e).slice(0, 200); }
  r.O2 = !w.tx.some((o) => o.op === 'k' && o.ok === 0) && w.socks.length === 1 && w.socks[0].url === C;

  // O3
  w = mk([A, B], [A, B]);
  w.g._srvOpen('nxc0000003', 'dev3', { s: '0123456789ad', u: X });
  const no3 = w.tx.find((o) => o.op === 'k' && o.ok === 0) || {};
  r.no = no3;
  r.O3 = no3.why === 'relé desconocido' && Array.isArray(no3.u) && no3.u.join() === [A, B].join() && w.socks.length === 0 && w.g.stats.rejected === 1;

  // O4 (lado del que pide)
  const c = Object.create(GwLink.prototype);
  let ticks = 0;
  const vs = { br: { nx: 'nxp0000001', key: 'gw:nxp0000001' }, url: X, _end() {} };
  Object.assign(c, { socks: new Map([['0123456789ae', vs]]), offers: new Map([['nxp0000001', { dev: 'd', urls: [X], at: Date.now(), bad: 3 }]]), bridges: new Map([['nxp0000001', {}]]),
    net: { relays: new Map() }, tick: () => { ticks++; } });
  c._cliOpened({ s: '0123456789ae', ok: 0, why: 'relé desconocido', u: [A, B, X, 'http://malo', 5] });
  await new Promise((res) => setTimeout(res, 120));
  const of = c.offers.get('nxp0000001');
  r.oferta_nueva = of ? of.urls : null;
  r.O4 = !!of && of.urls.join() === [A, B].join();

  r.resultado = ['O1', 'O2', 'O3', 'O4'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('PUENTEOFERTA ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('PUENTEOFERTA {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); process.exit(1); });
