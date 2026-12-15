// F6 r2(a) (revisora 15-12): dueño único del reenvío. Un mensaje que la bandeja NATIVA ya tiene a su cargo no lo repite el JS por
// relé/internet (duplicaba sobres); pero NUNCA se quita un camino directo (BLE/Wi-Fi/LAN): con enlace directo el JS manda igual.
// Rojas: «dos caminos» (enlace directo + bandeja → el JS sigue mandando) y «carrera» (el ✓✓/drop llega entre la vuelta y la
// bandeja: ya no es dueño; un id nuevo que la bandeja toma justo ahora tampoco se manda dos veces). Uso: node outboxdueno.js
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'outboxdueno' };
  const { BLE_OUTBOX_METHODS: M } = await importSrc('ui/ble_outbox.js');
  const mk = (sig) => Object.assign(Object.create(M), { _outboxSig: sig });
  const m = (id) => ({ id });
  const filtra = (b, list, direct, t, oc) => b._sinDuplicarBandeja(list, direct, t === undefined ? 1000 : t, oc === undefined ? false : oc);
  // relé/NET sin enlace directo: lo que tiene la bandeja se omite, el resto sale
  const a = mk('x1,x2');
  r.net_omite_lo_de_la_bandeja = JSON.stringify(filtra(a, [m('x1'), m('y9')], false).map((z) => z.id)) === '["y9"]';
  // DOS CAMINOS: con enlace directo (BLE/LAN) no se quita nada
  r.dos_caminos_no_quita_directo = filtra(a, [m('x1'), m('x2')], true).length === 2;
  // CARRERA: el drop (✓✓) saca el id → vuelve a ser del JS; sin bandeja no se omite nada
  a._outboxSig = 'x2';
  r.carrera_tras_drop_ya_no_es_dueno = filtra(a, [m('x1')], false).length === 1;
  r.sin_bandeja_no_omite = filtra(mk(''), [m('x1')], false).length === 1 && filtra(mk(undefined), [m('x1')], false).length === 1;
  // un id que contiene a otro no cuenta (coma exacta)
  r.id_parcial_no_cuenta = filtra(mk('x10'), [m('x1')], false).length === 1;
  // (1) app VISIBLE, sin directo, id en la bandeja: cede 20 s y luego SALE por internet (el JS retoma)
  const v = mk('x1');
  r.visible_cede_al_inicio = filtra(v, [m('x1')], false, 1000, false).length === 0;
  r.visible_retoma_a_los_20s = filtra(v, [m('x1')], false, 21000, false).length === 1;
  // (2) nativo atascado/rendido (app oculta): cede, y pasado el plazo de 120 s el JS retoma aunque _outboxSig siga igual
  const h = mk('x1');
  r.oculta_cede_60s = filtra(h, [m('x1')], false, 1000, true).length === 0 && filtra(h, [m('x1')], false, 61000, true).length === 0;
  r.oculta_retoma_a_los_120s = filtra(h, [m('x1')], false, 121001, true).length === 1;
  // (3) ✓✓/drop/borrado: _outboxDrop limpia sig y plazo; un id confirmado no queda bloqueado ni se reenvía
  const d = mk('x1,x2'); d.nativePlugin = null;
  filtra(d, [m('x1')], false, 1000);
  d._outboxDrop('x1');
  r.drop_limpia_sig_y_plazo = d._outboxSig === 'x2' && !d._outboxCedido.has('x1');
  r.id_nuevo_tras_drop_plazo_nuevo = filtra(d, [m('x2')], false, 500000, true).length === 0; // x2 sigue siendo de la bandeja, plazo propio desde su primera vista
  // cableado: _resendPendingMessages usa el filtro
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'src/ui/ble_messages.js'), 'utf8');
  r.cableado = /_sinDuplicarBandeja\(/.test(src);
  // CI 3504: un salto por vecino (rh) o un puente Jump NO es internet puro: el JS conserva el reenvío (la suelta de puente/buzón)
  r.cede_solo_en_internet_puro = /_sinDuplicarBandeja\(list, direct \|\| !!rh \|\| bridgedNet/.test(src);
  // CI 3501 (rev/faba0f0): las pruebas montan BLEInterface sin BLE_OUTBOX_METHODS (PUENTECOLA, JUMPDEAD): toda llamada a un método
  // _outbox*/_sinDuplicarBandeja fuera de ble_outbox.js va protegida (typeof … === 'function' o try) y sin él la lista pasa igual
  const fs = require('fs'), path = require('path');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const huecos = [];
  walk(path.join(__dirname, '..', '..', 'src')).filter((f) => f.endsWith('.js') && !/ble_outbox\.js$/.test(f)).forEach((f) => {
    fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
      const re = /\.(_outbox\w+|_sinDuplicarBandeja)\(/g; let mm;
      while ((mm = re.exec(l))) { const n = mm[1]; if (!(new RegExp("typeof [\\w.]+\\." + n + " === 'function'").test(l) || /try\s*\{/.test(l.slice(0, mm.index)))) huecos.push(path.basename(f) + ':' + (i + 1) + ' ' + n); }
    });
  });
  r.sin_huecos_de_metodo = huecos.length === 0;
  if (huecos.length) r.huecos = huecos;
  const ok = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('OUTBOXDUENO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('OUTBOXDUENO FALLO:', e && e.stack); process.exit(1); });
