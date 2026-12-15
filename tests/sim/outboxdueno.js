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
  const filtra = (b, list, direct) => b._sinDuplicarBandeja(list, direct);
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
  // cableado: _resendPendingMessages usa el filtro
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'src/ui/ble_messages.js'), 'utf8');
  r.cableado = /_sinDuplicarBandeja\(/.test(src);
  const ok = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('OUTBOXDUENO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('OUTBOXDUENO FALLO:', e && e.stack); process.exit(1); });
