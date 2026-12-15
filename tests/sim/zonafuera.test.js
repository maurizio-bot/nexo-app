// ZONA: PRUEBAS FUERA DEL MAPA y MAPA VIEJO/AUSENTE (dueño 15-12, arreglo de raíz de dos huecos de prepush.js):
//  (1) mapa viejo o ausente: la zona caía en silencio a elegir «por nombre» y dejaba fuera lo que ejecuta la función cambiada;
//  (2) ~53 pruebas añadidas después de que el CI generó el mapa no están en él, así que ninguna regla del mapa las elige jamás.
//  F1 una prueba que el mapa no conoce, de Bluetooth, entra a la zona cuando cambia el transporte BT (regla D solo para ellas).
//  F2 una prueba que el mapa SÍ conoce no entra por D (el mapa manda; la zona no se infla).
//  F3 una prueba fuera del mapa que importa (grafo) un archivo cambiado entra aunque su nombre no diga nada (lo hace el grafo, E).
//  F4 mapa viejo (> 24 h) o ausente: avisos visibles (no silencio) y, sin mapa, todas las pruebas son «desconocidas».
//  F5 prepush.js usa esta elección (respaldoFuera) en lugar del «if (!cob)» solo.
// Uso: node tests/sim/zonafuera.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const SIM = __dirname;
const r = { prueba: 'zonafuera' };
let ZM = null; try { ZM = require('./zona_mapa'); } catch (e) { r.error = e.message; }
const scen = [
  { name: 'Bluetooth enlace nuevo del puente', file: 'zz_nueva_bt.js' },
  { name: 'Bluetooth enlace viejo', file: 'conocida_bt.js' },
  { name: 'pantalla de ajustes', file: 'zz_nueva_ui.js' },
];
const mapa = { pruebas: { 'conocida_bt.js': {} } };
const f = ZM && ZM.respaldoFuera ? ZM.respaldoFuera({ scen, mapa, zoneBt: true, zoneNet: false, edadH: 1 }) : null;
r.F1_desconocida_bt_entra = !!f && f.elegidas.has('zz_nueva_bt.js');
r.F2_conocida_no_entra_por_D = !!f && !f.elegidas.has('conocida_bt.js') && !f.elegidas.has('zz_nueva_ui.js');
r.F2b_cuenta = !!f && f.fuera.length === 2;
const sinMapa = ZM && ZM.respaldoFuera ? ZM.respaldoFuera({ scen, mapa: null, zoneBt: true, zoneNet: false, edadH: null }) : null;
r.F4_sin_mapa_todas_desconocidas = !!sinMapa && sinMapa.fuera.length === 3 && sinMapa.elegidas.has('conocida_bt.js') && /SIN MAPA/.test(sinMapa.aviso || '');
const viejo = ZM && ZM.respaldoFuera ? ZM.respaldoFuera({ scen, mapa, zoneBt: false, zoneNet: false, edadH: 30 }) : null;
r.F4b_viejo_avisa = !!viejo && /VIEJO/.test(viejo.aviso || '');
const fresco = f && !f.aviso;
r.F4c_fresco_sin_aviso_de_viejo = !!fresco || !!(f && !/VIEJO/.test(f.aviso || ''));
// F3: el grafo (E) ya elige por imports sin mirar el mapa; se comprueba que prepush.js lo aplica a todas, también a las desconocidas
const pp = fs.readFileSync(path.join(SIM, 'prepush.js'), 'utf8');
r.F3_grafo_para_todas = /GI\.elige\(changed, files\)/.test(pp) && !/if \(cob\)[^\n]*GI\.elige/.test(pp);
r.F5_prepush_usa_respaldoFuera = /ZM\.respaldoFuera\(/.test(pp);
r.resultado = ['F1_desconocida_bt_entra', 'F2_conocida_no_entra_por_D', 'F2b_cuenta', 'F4_sin_mapa_todas_desconocidas', 'F4b_viejo_avisa', 'F4c_fresco_sin_aviso_de_viejo', 'F3_grafo_para_todas', 'F5_prepush_usa_respaldoFuera'].every((k) => r[k] === true) ? 'OK' : 'FALLA';
console.log('ZONAFUERA ' + JSON.stringify(r));
process.exit(r.resultado === 'OK' ? 0 : 1);
