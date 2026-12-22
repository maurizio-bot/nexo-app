// Grande 14 E6b (docs/diseños_grandes/14_un_decisor.md §E6; cond. 9 y 10 del validador fc3dad4): `net_link.canReach` solo dice «llego»
// (up + pair + relé suyo abierto); la política internetCuenta pasa a `_rutaHechos` como hecho `h.internetCuenta`. Ningún camino se cierra.
//  (i)   fuente: net_link.js no usa internetCuenta ni _bleReadyFor/servingBt en canReach
//  (ii)  canReach con internet solo PRESTADO (gwOnly) y Bluetooth listo sigue diciendo «llego» (antes false)
//  (iii) _rutaHechos: ese mismo caso → h.internetCuenta=false, h.net=false y h.gw=false (cond. 10: yo de puente por BT sin internet propio
//        del contacto; ni llamada ni archivo cuentan internet), y con su internet propio (est.i 'w') sí cuenta
//  (iv)  sin la política en juego (sin puente) h.internetCuenta=true y h.net sigue a canReach; _netLlego = canReach && cuenta
// Uso: node e6b.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const noop = () => {};
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop; global.window.dispatchEvent = noop;
  const r = { prueba: 'e6b' };
  const ok = (k, v, d) => { r[k] = !!v; if (!v && d !== undefined) r[k + '_det'] = d; };
  const root = buildDir || path.join(__dirname, '..', '..');
  const nl = fs.readFileSync(path.join(root, 'src', 'net', 'net_link.js'), 'utf8');
  const cr = (nl.match(/\n  canReach\(nexoId\) \{[\s\S]*?\n  \}\n/) || [''])[0];
  ok('i_canReach_sin_politica', cr.length > 50 && !/internetCuenta|servingBt|_bleReadyFor/.test(cr.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')), cr.length);
  // (v) E6b, 2.ª pasada (revisora): TODOS los llamadores que veían la política pasan por `_netLlego` (gwOnly + BLE listo: net NO cuenta, como
  //     antes de E6b). En src/ui solo se permiten `net.canReach(` sueltos tras el `: ` de un ternario de respaldo, en lan.js (E6a1) y en
  //     ble_startup (el hecho). Rojo sin el cambio: ble_relay, chat_stream, calidad_live… llamaban canReach a pelo.
  const sueltos = [];
  for (const f of fs.readdirSync(path.join(root, 'src', 'ui')).filter((n) => /\.js$/.test(n) && n !== 'lan.js' && n !== 'ble_startup.js' && n !== 'wifi_direct.js')) {
    fs.readFileSync(path.join(root, 'src', 'ui', f), 'utf8').split('\n').forEach((l, i) => {
      if (/^\s*\/\//.test(l)) return;
      const m = l.replace(/(?:_netLlego|_caminoListo)\([^)]*\) : [\w.]*net\w?\.canReach\([\w.]+\)/g, '').match(/(^|[^\w.])(\w+\.)*net\w?\.canReach\(/);
      if (m && !/typeof \w+\.canReach/.test(m[0])) sueltos.push(f + ':' + (i + 1));
    });
  }
  ok('v_llamadores_por_netLlego', !sueltos.length, sueltos.join(','));
  for (const [f, re] of [['ble_relay.js', /_netLlego/], ['chat_stream.js', /_netLlego/], ['calidad_live.js', /_netLlego/]]) ok('v_' + f, re.test(fs.readFileSync(path.join(root, 'src', 'ui', f), 'utf8')));
  try {
    const NL = (await importSrc('net/net_link.js')).NetLink || Object.values(await importSrc('net/net_link.js')).find((c) => typeof c === 'function' && c.prototype && c.prototype.canReach);
    const BS = (await importSrc('ui/ble_startup.js')).bleStartup;
    const NX = 'nxaaaaaaaa';
    const mk = (o) => {
      const net = Object.create(NL.prototype);
      Object.assign(net, { peers: new Map([[NX, { up: true, lastRx: Date.now() }]]), pairs: new Set([NX]), relays: new Map([['r', { open: true, ws: {}, gw: !!o.gwOnly }]]),
        gw: { servingBt: () => !!o.sirvo }, peerReads: () => null, ble: null });
      net.has = () => true; net.pairs.has = () => true;
      const ble = Object.assign(Object.create(BS), { net, lan: null, _bleReadyFor: () => (o.bt ? 'AA:BB' : null), calidad: { estDe: () => ({ i: o.i }), malo: (n, c) => !!(o.malo && o.malo[c]) },
        _deviceStates: new Map(), _linkView: new Map() });
      net.ble = ble; return { net, ble };
    };
    const a = mk({ gwOnly: true, bt: true });
    ok('ii_canReach_llego_aunque_no_cuente', a.net.canReach(NX) === true, a.net.canReach(NX));
    const ha = a.ble._rutaHechos(NX);
    ok('iii_gw_con_bt_no_cuenta', ha.internetCuenta === false && ha.net === false && ha.gw === false && a.ble._netLlego(NX) === false, JSON.stringify([ha.internetCuenta, ha.net, ha.gw]));
    const b = mk({ sirvo: true, bt: true, i: 'n' }); const hb = b.ble._rutaHechos(NX);
    ok('iii_sirvo_por_bt_sin_internet_propio', b.net.canReach(NX) && hb.internetCuenta === false && hb.net === false && b.ble._netLlego(NX) === false);
    const c = mk({ sirvo: true, bt: true, i: 'w' }); const hc = c.ble._rutaHechos(NX);
    ok('iii_con_su_internet_cuenta', hc.internetCuenta === true && hc.net === true && c.ble._netLlego(NX) === true);
    const d = mk({}); const hd = d.ble._rutaHechos(NX);
    ok('iv_sin_puente_cuenta', d.net.canReach(NX) && hd.internetCuenta === true && hd.net === true && d.ble._netLlego(NX) === true);
    // (vi) CAMBIOS 0b6ac0d (revisora): filesOk se quedó sin la política → _netArchivo contaba como internet el que sale por BT («sirvo por
    //      BT», cond. 10). Ahora _netArchivo = _netLlego && filesOk. Rojo sin el cambio: b daba true.
    const { _netArchivo } = await importSrc('ui/ble_ack_shared.js');
    b.net.bothWifi = () => true; d.net.bothWifi = () => true; b.net.mailboxFilesOk = () => false; d.net.mailboxFilesOk = () => false;
    ok('vi_archivo_sirvo_por_bt_no_cuenta', _netArchivo(b.net, NX, { soloEnLinea: true }) === false && b.net.filesOk(NX) === true);
    ok('vi_archivo_sin_puente_cuenta', _netArchivo(d.net, NX, { soloEnLinea: true }) === true);
    // (vii) 14 E6a2 (diseño fe1c256): los llamadores que DECIDEN enviar preguntan _caminoListo: internet MALO con el Bluetooth bueno → el
    //       acuse sale por Bluetooth; internet MALO y ÚNICO camino → sale por internet (nunca se cierra el único). Rojo con _netLlego.
    const { ackRcpt } = await importSrc('ui/ble_ack_rcpt.js');
    const e1 = mk({ bt: true, malo: { net: true } }), e2 = mk({ bt: false, malo: { net: true } });
    const p1 = ackRcpt._rcptPath.call({ ble: e1.ble }, NX), p2 = ackRcpt._rcptPath.call({ ble: e2.ble }, NX);
    ok('vii_acuse_net_malo_sale_por_bt', p1 && p1.via === 'Bluetooth', JSON.stringify(p1));
    ok('vii_acuse_net_malo_unico_sale', p2 && p2.via === 'internet', JSON.stringify(p2));
    //       Wi-Fi local degradado (MALO) y ÚNICO camino → el acuse sale por Wi-Fi; con el Bluetooth bueno → por Bluetooth.
    const conLan = (x, deg) => { x.ble.lan = { canReach: () => true, llego: () => true, estado: () => ({ degradado: deg }) }; x.net.peers = new Map(); x.net.relays = new Map(); return x; };
    const l1 = conLan(mk({ bt: false }), true), l2 = conLan(mk({ bt: true }), true);
    const q1 = ackRcpt._rcptPath.call({ ble: l1.ble }, NX), q2 = ackRcpt._rcptPath.call({ ble: l2.ble }, NX);
    ok('vii_acuse_lan_malo_unico_sale', q1 && q1.via === 'Wi-Fi', JSON.stringify(q1));
    ok('vii_acuse_lan_malo_sale_por_bt', q2 && q2.via === 'Bluetooth', JSON.stringify(q2));
    //       Internet solo PRESTADO (gwOnly) y sin Bluetooth con él: el acuse sale por internet (h.gw; antes _caminoListo('net') daba false).
    const g1 = mk({ gwOnly: true, bt: false }); const r1 = ackRcpt._rcptPath.call({ ble: g1.ble }, NX);
    ok('vii_acuse_gw_sin_bt_sale_por_internet', r1 && r1.via === 'internet', JSON.stringify(r1));
  } catch (e) { ok('exc', false, String(e && e.stack || e).slice(0, 400)); }
  const fallos = Object.keys(r).filter((k) => r[k] === false);
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('E6B ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
