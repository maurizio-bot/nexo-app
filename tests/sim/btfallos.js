// M9b (03-12, CALIDAD_CAMINOS; contrato A.6): los fallos del Bluetooth se TIPIFICAN en un solo sitio (bt_fallos.js → motivos.deBluetooth).
//  F1  cada situación del Bluetooth cae en su causa de la lista cerrada: medio muerto → APP_CALLA (DORMIDO: esperar), escritura soltada →
//      SIN_AVANCE (FALLO), MTU 23 → MTU_MINIMA, sin alcance → SIN_RUTA y radio apagada → RADIO_APAGADA (SIN_CAMINO: cambiar ya)
//  F2  algo desconocido → DESCONOCIDO (un fallo a tipificar, no se inventa)
//  F3  por contacto: el mismo motivo seguido (< 10 s) cuenta una vez; como mucho 20; lo de hace > 24 h no cuenta
//  F4  avisa con nexo:ruta:error {nx, camino:'ble', error} y el diagnóstico lo resume («SIN_AVANCE ×2, APP_CALLA ×1»)
//  F5  los tres sitios que ven el fallo lo apuntan (ble_link_view _linkLost, ble_links _markBleDead, ble_send aviso de MTU 23)
// Uso: node btfallos.js [dir_build]
'use strict';
const fs = require('fs'); const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const r = { prueba: 'btfallos' };
  const noop = () => {}; const evs = [];
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop;
  global.window.dispatchEvent = (e) => { evs.push(e); return true; };
  global.CustomEvent = class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  const olog = console.log; console.log = noop;
  try {
    const mo = await importSrc('core/ruta/motivos.js');
    const bf = await importSrc('ui/bt_fallos.js');
    const c = (s) => mo.deBluetooth(s);
    r.F1 = c('medio_muerto').causa === 'APP_CALLA' && c('medio_muerto').tipo === 'DORMIDO' && c('escritura_soltada').causa === 'SIN_AVANCE' &&
      c('escritura_soltada').tipo === 'FALLO' && c('mtu_minima').causa === 'MTU_MINIMA' && c('conexion').causa === 'SIN_RUTA' &&
      c('conexion').tipo === 'SIN_CAMINO' && c('radio_apagada').tipo === 'SIN_CAMINO';
    r.F2 = c('algo_raro').causa === 'DESCONOCIDO';
    const bi = {}, nx = 'nx1234abcd', t0 = 1e12;
    bf.btFalla(bi, nx, 'escritura_soltada', t0); bf.btFalla(bi, nx, 'escritura_soltada', t0 + 3000); // seguido: una
    bf.btFalla(bi, nx, 'escritura_soltada', t0 + 20000); bf.btFalla(bi, nx, 'medio_muerto', t0 + 21000);
    r.F3_seguido = bf.btFallosTxt(bi, nx, t0 + 22000) === 'SIN_AVANCE ×2, APP_CALLA ×1';
    for (let i = 0; i < 30; i++) bf.btFalla(bi, nx, i % 2 ? 'caida' : 'conexion', t0 + 30000 + i * 20000);
    r.F3_tope = bi._btFallos.get(nx).length === 20;
    r.F3_viejo = bf.btFallosTxt(bi, nx, t0 + 2 * 86400000) === '';
    r.F3_noNx = bf.btFalla(bi, 'aa:bb:cc', 'caida', t0) === null;
    const e = evs.find((x) => x.type === 'nexo:ruta:error');
    r.F4 = !!e && e.detail.nx === nx && e.detail.camino === 'ble' && e.detail.error.causa === 'SIN_AVANCE';
    const src = (f) => fs.readFileSync(path.join(buildDir, 'src/ui', f), 'utf8');
    r.F5 = /btFalla\(this, nx, why\)/.test(src('ble_link_view.js')) && /btFalla\(this, nx, 'escritura_soltada'\)/.test(src('ble_links.js')) &&
      /'mtu_minima'/.test(src('ble_send.js')) && /btFallosTxt\(bi, nx, now\)/.test(src('diag_state.js'));
  } finally { console.log = olog; }
  const ok = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BTFALLOS ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('BTFALLOS {"resultado":"FALLO","error":"' + String(e && e.stack || e).replace(/"/g, "'").slice(0, 500) + '"}'); process.exit(1); });
