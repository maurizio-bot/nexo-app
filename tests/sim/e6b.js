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
  ok('i_canReach_sin_politica', cr.length > 50 && !/internetCuenta|servingBt|_bleReadyFor|gwOnly\(\)/.test(cr), cr.length);
  try {
    const NL = (await importSrc('net/net_link.js')).NetLink || Object.values(await importSrc('net/net_link.js')).find((c) => typeof c === 'function' && c.prototype && c.prototype.canReach);
    const BS = (await importSrc('ui/ble_startup.js')).bleStartup;
    const NX = 'nxaaaaaaaa';
    const mk = (o) => {
      const net = Object.create(NL.prototype);
      Object.assign(net, { peers: new Map([[NX, { up: true }]]), pairs: new Set([NX]), relays: new Map([['r', { open: true, ws: {}, gw: !!o.gwOnly }]]),
        gw: { servingBt: () => !!o.sirvo }, peerReads: () => null, ble: null });
      net.has = () => true; net.pairs.has = () => true;
      const ble = Object.assign(Object.create(BS), { net, lan: null, _bleReadyFor: () => (o.bt ? 'AA:BB' : null), calidad: { estDe: () => ({ i: o.i }), malo: () => false },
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
  } catch (e) { ok('exc', false, String(e && e.stack || e).slice(0, 400)); }
  const fallos = Object.keys(r).filter((k) => r[k] === false);
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('E6B ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
