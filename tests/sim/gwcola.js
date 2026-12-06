// Auditoría 06-12, hallazgo 9: la fila del puente (gw_link._tx/_txPump) TIRABA trozos: con la fila llena (400) el trozo nuevo se descartaba,
// y tras un error que no es de «fila llena» (3 intentos) se saltaba al siguiente. El relé recibía el flujo con un hueco y la sesión quedaba
// rota en silencio. Ahora la sesión se cierra y se reabre:
//  Q1 quien presta, error al enviar un trozo «e»: su sesión se cierra (sin conexión al relé), sale «x» con r:1 y los trozos que quedaban
//     de esa sesión salen de la fila (rojo antes: se seguía mandando el resto con el hueco).
//  Q2 quien presta, fila llena: el trozo 401 no se tira en silencio: misma salida (x con r:1). Otra sesión no se toca.
//  Q3 quien pide, error al enviar un trozo «f» hacia el puente: le dice «c» al puente, cierra el socket y pide reabrir (_cliReopen).
//  Q4 lo de control no se pierde con la fila llena.
// Uso: node gwcola.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } }; global.dispatchEvent = () => true; global.addEventListener = () => {};
  const { GwLink } = await importSrc('net/gw_link.js');
  const r = { prueba: 'gwcola' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const R = 'wss://relay.snort.social';
  const mk = (me, mode) => {
    const out = [], socks = [];
    const ble = { _sendMessageNative: (dev, str) => {
      const o = JSON.parse(str);
      if (mode.hang) return new Promise(() => {});
      if (mode.failOn && mode.failOn(o)) return Promise.reject(Object.assign(new Error('fallo de escritura'), { code: 'BLE_WRITE' }));
      out.push(o); return Promise.resolve();
    } };
    const net = { me: () => me, ble, relays: new Map([[R, { open: true }]]), relayUrls: () => [R], _newSocket: () => { const w = { closed: false, close() { this.closed = true; }, send() {} }; socks.push(w); return w; } };
    const g = new GwLink(net);
    g._neighbors = () => new Map([['nxaaaaaaaa', 'AA:00']]);
    return { g, out, socks, mode };
  };
  // Q1
  const a = mk('nxcccccccc', { failOn: (o) => o.op === 'e' && o.d === 'T3' });
  a.g.handle({ type: 'ig', op: 'o', from: 'nxaaaaaaaa', s: '0123456789ab', u: R }, 'AA:00');
  a.socks[0].onopen(); await sleep(50);
  for (let i = 1; i <= 6; i++) a.socks[0].onmessage({ data: 'T' + i });
  await sleep(1500);
  const es = a.out.filter((o) => o.op === 'e').map((o) => o.d);
  ok('Q1_sale_reabre_ya', a.out.some((o) => o.op === 'x' && o.r === 1 && o.s === '0123456789ab'), JSON.stringify(a.out.map((o) => o.op)));
  ok('Q1_sin_hueco', JSON.stringify(es) === '["T1","T2"]', JSON.stringify(es));
  ok('Q1_sesion_cerrada', !a.g.sess.has('nxaaaaaaaa|0123456789ab') && a.socks[0].closed === true);
  // Q2
  const b = mk('nxcccccccc', { hang: true });
  b.g.handle({ type: 'ig', op: 'o', from: 'nxaaaaaaaa', s: '0123456789ac', u: R }, 'AA:00');
  b.socks[0].onopen();
  for (let i = 0; i < 405; i++) b.socks[0].onmessage({ data: 'F' + i });
  const q = b.g.txq.get('AA:00');
  const xs = q ? q.items.filter((it) => /"op":"x"/.test(it.str) && /"r":1/.test(it.str)).length : 0;
  ok('Q2_fila_llena_reabre_ya', xs >= 1, 'x=' + xs + ' fila=' + (q && q.items.length));
  ok('Q2_sesion_cerrada', !b.g.sess.has('nxaaaaaaaa|0123456789ac'));
  // Q4
  b.g._tx('AA:00', { op: 'k', s: '0123456789ff', ok: 0 });
  ok('Q4_control_no_se_pierde', b.g.txq.get('AA:00').items.some((it) => /"op":"k"/.test(it.str)));
  // Q3
  const c = mk('nxdddddddd', { failOn: (o) => o.op === 'f' && o.d === 'U2' });
  let reabre = 0; c.g._cliReopen = () => { reabre++; };
  const br = { nx: 'nxbbbbbbbb', dev: 'BB:00', key: 'gw:nxbbbbbbbb', url: R };
  let ended = 0;
  const vs = { br, s: '0123456789ae', _closed: false, _end() { this._closed = true; ended++; } };
  c.g.socks.set('0123456789ae', vs);
  ['U1', 'U2', 'U3', 'U4'].forEach((d) => c.g._tx('BB:00', { op: 'f', s: '0123456789ae', d }));
  await sleep(1500);
  const fs = c.out.filter((o) => o.op === 'f').map((o) => o.d);
  ok('Q3_avisa_y_reabre', c.out.some((o) => o.op === 'c' && o.s === '0123456789ae') && ended === 1 && reabre === 1, JSON.stringify(c.out.map((o) => o.op)) + ' end=' + ended + ' re=' + reabre);
  ok('Q3_sin_hueco', JSON.stringify(fs) === '["U1"]', JSON.stringify(fs));
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('GWCOLA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('GWCOLA ' + JSON.stringify({ prueba: 'gwcola', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
