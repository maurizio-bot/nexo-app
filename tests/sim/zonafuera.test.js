// ZONA: PRUEBAS FUERA DEL MAPA y MAPA VIEJO/AUSENTE (dueño 15-12, arreglo de raíz de dos huecos de prepush.js):
//  (1) mapa viejo o ausente: la zona caía en silencio a elegir «por nombre» y dejaba fuera lo que ejecuta la función cambiada;
//  (2) ~53 pruebas añadidas después de que el CI generó el mapa no están en él, así que ninguna regla del mapa las elige jamás.
//  F1 una prueba que el mapa no conoce, de Bluetooth, entra a la zona cuando cambia el transporte BT (regla D solo para ellas).
//  F2 una prueba que el mapa SÍ conoce no entra por D (el mapa manda; la zona no se infla).
//  F3 una prueba fuera del mapa que importa (grafo) un archivo cambiado entra aunque su nombre no diga nada (lo hace el grafo, E).
//  F4 mapa viejo (> 24 h) o ausente: avisos visibles (no silencio) y, sin mapa, todas las pruebas son «desconocidas».
//  F6 prueba desconocida SIN import estático ni nombre de transporte que carga el bundle/src/ (fs+new Function, dist/, argv[2]) entra con src/ o plugins/ cambiado; sin cambio de src/ no.
//  F7 el tope de la zona (ci.js) nombra las pruebas que dejó sin correr; la regla E del mapa (cobertura_hook.js) reconoce los src/ importados por ruta del repo.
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
const dinFalsa = (f) => f === 'zz_dinamica.js';
const sc6 = scen.concat([{ name: 'ajuste de volumen del eco', file: 'zz_dinamica.js' }]);
const d1 = ZM && ZM.respaldoFuera ? ZM.respaldoFuera({ scen: sc6, mapa, zoneBt: false, zoneNet: false, edadH: 1, dinamica: dinFalsa, srcCambiado: true }) : null;
const d0 = ZM && ZM.respaldoFuera ? ZM.respaldoFuera({ scen: sc6, mapa, zoneBt: false, zoneNet: false, edadH: 1, dinamica: dinFalsa, srcCambiado: false }) : null;
r.F6_dinamica_entra_con_src_cambiado = !!d1 && d1.elegidas.has('zz_dinamica.js') && !d1.elegidas.has('zz_nueva_ui.js');
r.F6b_sin_src_cambiado_no_entra = !!d0 && !d0.elegidas.has('zz_dinamica.js');
let GI = null; try { GI = require('./grafo_imports'); } catch (e) { /* */ }
const tmp = path.join(require('os').tmpdir(), 'zf_' + process.pid + '.js');
fs.writeFileSync(tmp, "const fs=require('fs');const t=fs.readFileSync(require('path').join(process.argv[2],'src','ui','x.js'),'utf8');new Function(t)();");
// Control ESTÁTICO propio (rojo #3548, 20-12): antes era candadopaq.js, que al nombrar patrones de candado («plugins/», K6/K10) casa con
// DIN_RE y pasa a «dinámica» (conservador: entra más a zona, no es fallo del grafo). Un archivo del repo que cambia no sirve de control.
const tmp0 = path.join(require('os').tmpdir(), 'zf0_' + process.pid + '.js');
fs.writeFileSync(tmp0, "const fs=require('fs');module.exports=fs.existsSync('x');");
r.F6c_detecta_carga_dinamica = !!(GI && GI.cargaDinamica) && GI.cargaDinamica(tmp) === true && GI.cargaDinamica(tmp0) === false;
try { fs.unlinkSync(tmp); fs.unlinkSync(tmp0); } catch (e) { /* */ }
const ciTxt = fs.readFileSync(path.join(SIM, 'ci.js'), 'utf8');
r.F7_tope_nombra = /TOPE DE LA ZONA: sin correr[^\n]*\.map\(/.test(ciTxt);
const hk = fs.readFileSync(path.join(SIM, 'cobertura_hook.js'), 'utf8');
r.F7b_hook_src_del_repo = /\(\?:builds\\\/\[\^\/\]\+\\\/\)\?\(src/.test(hk);
const pp = fs.readFileSync(path.join(SIM, 'prepush.js'), 'utf8');
r.F3_grafo_para_todas = /GI\.elige\(changed, files\)/.test(pp) && !/if \(cob\)[^\n]*GI\.elige/.test(pp);
r.F5_prepush_usa_respaldoFuera = /ZM\.respaldoFuera\(/.test(pp);
r.resultado = ['F1_desconocida_bt_entra', 'F2_conocida_no_entra_por_D', 'F2b_cuenta', 'F4_sin_mapa_todas_desconocidas', 'F4b_viejo_avisa', 'F4c_fresco_sin_aviso_de_viejo', 'F3_grafo_para_todas', 'F6_dinamica_entra_con_src_cambiado', 'F6b_sin_src_cambiado_no_entra', 'F6c_detecta_carga_dinamica', 'F7_tope_nombra', 'F7b_hook_src_del_repo', 'F5_prepush_usa_respaldoFuera'].every((k) => r[k] === true) ? 'OK' : 'FALLA';
console.log('ZONAFUERA ' + JSON.stringify(r));
process.exit(r.resultado === 'OK' ? 0 : 1);
