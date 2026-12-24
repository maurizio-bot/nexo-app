// 3020 (C del plan de diagnóstico del dueño 12-11): el analizador tools/diag_analyze.cjs pre-digiere los diagnósticos.
// Con diagnósticos de ejemplo (formato real de la 3020 y uno viejo sin ESTADO) comprueba que:
//   C1: lee la entrada JSON de diag_reader (--json) y el texto pegado a mano;
//   C2: saca zona horaria, teléfono, caminos por contacto y los mensajes con problema (lentos / sin entregar);
//   C3: detecta bucles (líneas compactadas «↳ ×N» y, en uno viejo, las más repetidas);
//   C4: firmas conocidas: con build >= la del arreglo dice REAPARECE y pide aviso; con build anterior, «falta actualizar»;
//   C5: privacidad: no salen NEXO ID completos ni direcciones MAC;
//   C6 (3076, avisos de la tarea de cada hora del 14-11): en una build con el arreglo, «abrir un chat prueba la dirección
//       guardada» (sin otro camino, a propósito desde 3017) y «sin servicio» CON la pausa funcionando solo informan (sin aviso);
//       «sin servicio» sin la pausa sí avisa.
//   C7 (D1b, plan de diagnóstico 13-12 §3): las firmas viven en UN módulo compartido con la app (src/core/diag/firmas.js) y el
//       analizador usa ese mismo arreglo (no una copia que se desfase); cada firma trae {id, re, que, arreglo}.
//   C8 (D1b): `--registro` imprime una línea JSON por diagnóstico lista para diagnosticos.json (dia, hora, nx corto, síntoma,
//       categoría, causa probable, estado conocida-abierta / REAPARECE / nueva) y un resumen de ≤ 25 líneas, sin IDs completos.
// Uso: node diaganalyze.js   (no necesita build)
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const tool = path.join(__dirname, '../../tools/diag_analyze.cjs');
const nuevo = [
  'NEXO diagnóstico AUTOMÁTICO · síntoma: enlace_abre_cierra (nx0abcde12 3 cierres por enlace repetido en 10 min) · build 3028 · 2026-11-12T10:00:00.000Z',
  'NEXO diagnóstico 2026-11-12T10:00:00.000Z (últimos 30 min)', 'NEXO ID: NX1N36C283', 'Build: 3028', 'UA: x', '',
  '===== ESTADO (04:00:00 hora local) =====', 'Zona horaria: UTC-06:00 (America/Mexico_City)',
  'Teléfono: pantalla app visible · batería 55% · red Wi-Fi · relés abiertos 3 (Wi-Fi)',
  'Contactos (2):', '  …de12: camino bluetooth · BT listo MTU 517 · visto 03:59:50 · build 3019', '  …9b3b: camino none · sin internet anunciado · se le busca · build ?',
  'Mensajes propios recientes (línea de tiempo):',
  '  aaaa1111 → …de12 (camino al mandar bluetooth): 03:50:00 sending/bluetooth → 03:50:01 delivered/bluetooth',
  '  bbbb2222 → …de12 (camino al mandar bluetooth): 03:51:00 sending/bluetooth → 03:54:10 delivered/internet  [LENTO]',
  '  cccc3333 → …9b3b (camino al mandar none): 03:52:00 pending',
  '', '===== SESIÓN ACTUAL (últimos 30 min) =====', '--- eventos clave ---',
  '03:40:00.000 [BLEInterface] Dedup: cierro enlace repetido aabbccddeeff de nx0abcde12 (me quedo con el mejor)',
  '03:41:00.000 [BLEInterface] Dedup: cierro enlace repetido aabbccddeeff de nx0abcde12 (me quedo con el mejor)',
  '03:42:00.000 [BLEInterface] Dedup: cierro enlace repetido AA:BB:CC:DD:EE:FF de nx0abcde12 (me quedo con el mejor)',
  '03:43:00.000 [BLEInterface] Re-búsqueda de contactos [nx0zz9b3b3] intento 1', '   ↳ ×30 más iguales hasta 03:58:00',
].join('\n');
const viejo = ['NEXO diagnóstico 2026-11-10T10:00:00.000Z', 'NEXO ID: NX1N36C283', 'Build: 3014', 'UA: x', '===== SESIÓN ACTUAL =====']
  .concat(Array.from({ length: 30 }, (_, i) => '03:' + String(10 + i).padStart(2, '0') + ':00.000 [BLEInterface] openChat: forcing connectToDevice for cc:cc:cc:cc:cc:09 intento ' + i)).join('\n');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diagan-'));
const fj = path.join(dir, 'd.json'), ft = path.join(dir, 'v.txt');
fs.writeFileSync(fj, JSON.stringify({ list: [{ sym: 'enlace_abre_cierra', info: 'nx0abcde12 3 cierres', build: '3028', created_at: 1794480000, text: nuevo }] }));
fs.writeFileSync(ft, viejo);
const run = (f) => execFileSync('node', [tool, f], { encoding: 'utf8' });
const a = run(fj), b = run(ft);
const mk = (lines, build) => ['NEXO diagnóstico 2026-11-14T01:15:00.000Z', 'NEXO ID: NX1N36C283', 'Build: ' + (build || 3710), 'UA: x', '===== SESIÓN ACTUAL ====='].concat(lines).join('\n');
const nosvc = Array.from({ length: 9 }, (_, i) => '14:00:' + String(10 + i).padStart(2, '0') + '.000 [BLEInterface] Enlace nx0g6ef54e (3bc2) desconectado: no_service');
const fc = path.join(dir, 'c.txt'), fd = path.join(dir, 'e.txt');
fs.writeFileSync(fc, mk(Array.from({ length: 3 }, (_, i) => '18:53:0' + i + '.000 [BLEInterface] openChat: forcing connectToDevice for 53a2dd6c656c')
  .concat(nosvc, ['14:00:20.000 W [BLEInterface] nx0g6ef54e sin servicio GATT 4 veces: pauso Bluetooth 30 s (sigo por internet/Wi-Fi/Jump)'])));
fs.writeFileSync(fd, mk(nosvc));
const fg = path.join(dir, 'g.txt'); fs.writeFileSync(fg, mk(nosvc, 3500)); // F-92: el último arreglo es el de la 3704: con la 3500 no «reaparece», falta actualizar
const c = run(fc), e = run(fd), g = run(fg);
const r = { prueba: 'diaganalyze' };
r.C1_json_y_texto = /DIAGNÓSTICOS: 1 · enlace_abre_cierra ×1/.test(a) && /■ manual · build 3014/.test(b);
r.C2_estado = /zona UTC-06:00/.test(a) && /teléfono: .*batería 55%/.test(a) && /…de12: camino bluetooth · BT listo MTU 517/.test(a) && /mensajes: 3 recientes, 2 con problema/.test(a) && /bbbb2222.*\[LENTO\]/.test(a) && /cccc3333.*pending/.test(a);
r.C3_bucles = /BUCLE ×31 \(hasta 03:58:00\): .*Re-búsqueda/.test(a) && /BUCLE ×30: .*openChat: forcing/.test(b);
r.C4_firmas = /firma enlace_repetido_bucle ×3: .*REAPARECE: arreglado en 3027 y este teléfono tiene la 3028/.test(a) && /firma sin_internet ×1: .*informativo/.test(a) && /AVISAR: sí \(enlace_repetido_bucle reaparece en 3028\)/.test(a) &&
  /firma openchat_mac_vieja ×30: .*ya arreglado en 3017: este teléfono tiene la 3014 \(falta actualizar\)/.test(b) && /AVISAR: no/.test(b);
r.C5_privacidad = !/nx0abcde12|nx0zz9b3b3|NX1N36C283|aa:bb:cc|cc:cc:cc/i.test(a + b);
r.C6_sin_falsas_alarmas = /firma openchat_mac_vieja ×3: .*informativo: desde 3017/.test(c) && /firma no_service_bucle ×9: .*informativo: la pausa funciona/.test(c) && /AVISAR: no/.test(c) &&
  /firma no_service_bucle ×9: .*REAPARECE/.test(e) && /AVISAR: sí \(no_service_bucle reaparece en 3710\)/.test(e) &&
  /firma no_service_bucle ×9: .*ya arreglado en 3704: este teléfono tiene la 3500/.test(g) && /AVISAR: no/.test(g);
// C7: un solo arreglo de firmas
let comp = null; try { comp = require(path.join(__dirname, '../../src/core/diag/firmas.js')); } catch (er) { comp = null; }
const an = require(tool);
r.C7_firmas_compartidas = !!(comp && Array.isArray(comp.FIRMAS) && comp.FIRMAS.length >= 15 && an.FIRMAS === comp.FIRMAS &&
  comp.FIRMAS.every((f) => typeof f.id === 'string' && f.re instanceof RegExp && typeof f.que === 'string' && 'arreglo' in f));
// C8: --registro
const fr = path.join(dir, 'r.json');
fs.writeFileSync(fr, JSON.stringify({ list: [
  { sym: 'enlace_abre_cierra', info: 'nx0abcde12 3 cierres', build: '3028', created_at: 1794480000, text: nuevo },
  { sym: 'zombi', info: '', build: '3014', created_at: 1794483600, text: viejo },
  { sym: 'pendiente_viejo', info: 'nx0zz9b3b3', build: '3047', created_at: 1794487200, text: mk(['14:00:00.000 [BLEInterface] nada conocido']) },
] }));
let g = ''; try { g = execFileSync('node', [tool, '--registro', fr], { encoding: 'utf8' }); } catch (er) { g = String(er.stdout || ''); }
const regs = g.split('\n').filter((l) => /^\{/.test(l)).map((l) => { try { return JSON.parse(l); } catch (er) { return null; } });
const campos = ['dia', 'hora', 'nx', 'sintoma', 'categoria', 'causa', 'estado'];
const resumen = g.split('\n').filter((l) => l.trim() && !/^\{/.test(l));
r.C8_registro = regs.length === 3 && regs.every((x) => x && campos.every((k) => typeof x[k] === 'string' && x[k])) &&
  regs[0].dia === '2026-11-12' && regs[0].hora === '04:40' && regs[0].nx === '…c283' && regs[0].estado === 'REAPARECE' && /enlace_repetido_bucle/.test(regs[0].causa) &&
  regs[1].estado === 'conocida-abierta' && regs[2].estado === 'nueva' && resumen.length >= 1 && resumen.length <= 25 && !/nx[0-9a-z]{8}/i.test(g);
fs.rmSync(dir, { recursive: true, force: true });
const ok = r.C1_json_y_texto && r.C2_estado && r.C3_bucles && r.C4_firmas && r.C5_privacidad && r.C6_sin_falsas_alarmas && r.C7_firmas_compartidas && r.C8_registro;
r.resultado = ok ? 'OK' : 'FALLO';
if (!ok) { console.error(a); console.error(b); }
console.log('DIAGANALYZE ' + JSON.stringify(r));
process.exit(ok ? 0 : 1);
