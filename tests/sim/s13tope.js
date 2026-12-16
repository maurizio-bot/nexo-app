// S13 (P-11, 3464): los mapas del relé que un atacante llena con NXID/ids inventados tienen tope GLOBAL (antes solo TTL).
//  T1 inundación de 5000 NXID falsos: nearby queda ≤ NEARBY_MAX y TODOS los contactos siguen · T2 cae la entrada falsa más vieja, no una nueva
//  T3 clave que ya está se reemplaza sin expulsar a nadie · T4 todo contactos y lleno: cae el más viejo (no se cuelga) · T5 sin protege: cae el más viejo
//  T6 ble_relay.js usa setTope en nearby/discoveries/rqFrom y ya no hace .set directo sobre ellos
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 's13tope' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const Q = await importSrc('ui/ble_relay_rq.js');
  const contactos = new Set(Array.from({ length: 20 }, (_, i) => 'nxc' + String(i).padStart(5, '0')));
  const relay = { ble: { _isKnownSender: (k) => contactos.has(k) } };
  const nb = new Map(); let t = 1;
  contactos.forEach((c) => Q.setTope(nb, c, { ts: t++ }, Q.NEARBY_MAX, Q.esContacto, relay)); // contactos MUY viejos
  for (let i = 0; i < 5000; i++) Q.setTope(nb, 'nxf' + String(i).padStart(5, '0'), { ts: t++ }, Q.NEARBY_MAX, Q.esContacto, relay);
  ok('T1_tope_y_contactos_siguen', nb.size <= Q.NEARBY_MAX && [...contactos].every((c) => nb.has(c)), 'n=' + nb.size);
  ok('T2_caen_las_falsas_mas_viejas', !nb.has('nxf00000') && nb.has('nxf04999'));
  const antes = nb.size; Q.setTope(nb, 'nxf04999', { ts: t++ }, Q.NEARBY_MAX, Q.esContacto, relay);
  ok('T3_reemplazo_sin_expulsar', nb.size === antes && [...contactos].every((c) => nb.has(c)));
  const solo = new Map(); contactos.forEach((c) => Q.setTope(solo, c, { ts: 5 + solo.size }, 20, Q.esContacto, relay));
  Q.setTope(solo, 'nxc99999', { ts: 100 }, 20, Q.esContacto, relay);
  ok('T4_todo_contactos_cae_el_mas_viejo', solo.size === 20 && solo.has('nxc99999') && !solo.has('nxc00000'));
  const sp = new Map(); for (let i = 0; i < 12; i++) Q.setTope(sp, 'q' + i, { ts: i }, 10);
  ok('T5_sin_protege_cae_el_mas_viejo', sp.size === 10 && !sp.has('q0') && !sp.has('q1') && sp.has('q11'));
  const src = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src', 'ui', 'ble_relay.js'), 'utf8');
  ok('T6_ble_relay_usa_setTope', /setTope\(this\.nearby/.test(src) && (src.match(/setTope\(self\.discoveries/g) || []).length === 3 && /setTope\(self\.rqFrom/.test(src) && !/\.(nearby|discoveries|rqFrom)\.set\(/.test(src), src.match(/\.(nearby|discoveries|rqFrom)\.set\(/));
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('S13TOPE ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
