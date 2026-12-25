// F-88 (dueño 24-12): al entrar en un Wi-Fi con datos móviles, lo de internet sigue por los datos hasta que el Wi-Fi esté estable. Las reglas están en
// NetDatos.kt (NetDatosTest e1–e12); aquí, la parte de la app: con «sigue» no se cierra ni se reabre ningún relé, y al final un solo cambio de red.
// Uso: node wifiestable_unit.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const M = await importSrc('net/net_tor.js'), met = Object.values(M).find((x) => x && typeof x === 'object' && typeof x._onNetDatos === 'function');
  const r = { prueba: 'wifiestable_unit' }, cambios = [], n = Object.assign(Object.create(met), { torAlways: () => false, _onNetChange: (e) => cambios.push(e.prev + '>' + e.type) });
  n._onNetDatos(true, '', true); r.E1_entra_sin_reabrir = n._datos === true && cambios.length === 0;
  n._onNetDatos(true, 'wifi', true); n._onNetDatos(false, '', true); r.E2_se_va_sin_reabrir = n._datos === false && cambios.length === 0;
  n._onNetDatos(true, '', true); n._onNetDatos(false, ''); r.E3_estable_lo_dice_onNetChange = n._datos === false && cambios.length === 0;
  n._onNetDatos(true, 'cell'); n._onNetDatos(false, 'wifi'); r.E4_f86_igual = cambios.join() === 'wifi>cell,cell>wifi';
  r.resultado = r.E1_entra_sin_reabrir && r.E2_se_va_sin_reabrir && r.E3_estable_lo_dice_onNetChange && r.E4_f86_igual ? 'OK' : 'FALLO';
  console.log('WIFIESTABLE ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('WIFIESTABLE ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 400) })); process.exit(1); });
