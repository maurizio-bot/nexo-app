// S26-mapas (A19, 16-12): los mapas de ble_relay.js que llenan vecinos o destinos inventados tienen tope (antes solo TTL o nada).
//  T1 inundación en _discoverAt/_discoverWait/direct/wantTok/routes/_connecting ≤ tope · T2 ruta de un contacto sobrevive a la inundación (c3)
//  T3 connect en vuelo (fresco) no se expulsa: sin doble conexión (c2) · T4 capable (Set) ≤ tope y los contactos se quedan
//  T5 espera expulsada = se olvida (se busca de nuevo, «sin ruta»), no queda colgada (c1) · T6 ble_relay.js usa setTope/setAddTope y ≤ 1000 líneas
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 's26mapas' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const Q = await importSrc('ui/ble_relay_rq.js');
  const M = Q.MAPAS_MAX, N = 5000;
  const contactos = new Set(Array.from({ length: 10 }, (_, i) => 'nxc' + String(i).padStart(5, '0')));
  const relay = { ble: { _isKnownSender: (k) => contactos.has(k) } };
  const fal = (i) => 'nxf' + String(i).padStart(5, '0');
  let t = 1;
  const flood = (map, max, mk, prot) => { for (let i = 0; i < N; i++) Q.setTope(map, fal(i), mk(t++), max, prot, relay); };
  const da = new Map(), dw = new Map(), di = new Map(), wt = new Map();
  flood(da, M.disc, (x) => x); flood(dw, M.disc, () => 90000); flood(di, M.direct, (x) => ({ ts: x }), Q.esContacto); flood(wt, M.want, (x) => ({ ts: x }));
  ok('T1_topes', da.size <= M.disc && dw.size <= M.disc && di.size <= M.direct && wt.size <= M.want, [da.size, dw.size, di.size, wt.size]);
  const rt = new Map(); contactos.forEach((c) => Q.setTope(rt, c, { via: c, hops: 1, ts: t++ }, M.routes, Q.esContacto, relay));
  flood(rt, M.routes, (x) => ({ via: 'x', hops: 3, ts: x }), Q.esContacto);
  ok('T2_ruta_de_contacto_sobrevive', rt.size <= M.routes && [...contactos].every((c) => rt.has(c)), rt.size);
  const cn = new Map(), now = Date.now(); for (let i = 0; i < 5; i++) Q.setTope(cn, 'nxv' + i, now, M.conn, (k, v) => Date.now() - v < 10000);
  for (let i = 0; i < M.conn + 20; i++) Q.setTope(cn, fal(i), now - 60000 - i, M.conn, (k, v) => Date.now() - v < 10000);
  ok('T3_connect_en_vuelo_no_se_expulsa', cn.size <= M.conn && [0, 1, 2, 3, 4].every((i) => cn.has('nxv' + i)), cn.size);
  const cp = new Set(); contactos.forEach((c) => Q.setAddTope(cp, c, M.capable, Q.esContacto, relay));
  for (let i = 0; i < N; i++) Q.setAddTope(cp, fal(i), M.capable, Q.esContacto, relay);
  ok('T4_capable_tope_y_contactos', cp.size <= M.capable && [...contactos].every((c) => cp.has(c)), cp.size);
  ok('T5_espera_expulsada_se_olvida', !dw.has(fal(0)) && !da.has(fal(0)) && (dw.get(fal(0)) || 0) < 1 && dw.has(fal(N - 1)));
  const src = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src', 'ui', 'ble_relay.js'), 'utf8');
  const sin = !/self\._discoverAt\.set\(|self\._discoverWait\.set\(|self\._connecting\.set\(|self\.direct\.set\(|self\.wantTok\.set\(|[sh]\w*\.routes\.set\(|\.capable\.add\(/.test(src);
  ok('T6_ble_relay_usa_topes', sin && /setAddTope\(/.test(src) && /setTope\(self\._connecting/.test(src) && src.split('\n').length <= 1000, 'sin=' + sin);
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('S26MAPAS ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
