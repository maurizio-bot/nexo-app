// F20 (A19, 16-12; 3464 F4.3/F4.6): la calidad del vídeo de la llamada baja con el calor y el atasco y sube con histéresis (call_video_q.js, lógica pura con reloj falso).
//  V1 calor 2 → nivel 1, calor 3 → nivel 2 al instante · V2 atasco ≥ 2 s baja un nivel, < 2 s no · V3 30 s limpios suben un nivel, 20 s no
//  V4 sin oscilar: atasco/limpio alternando no sube ni baja de más · V5 el calor es piso: no recupera por debajo de lo que pide · V6 niveles exactos (fps/kb/lado)
//  V7 readPower null/falla/colgada no apila lecturas ni sube solo · V8 call_media.js lo usa (tick en encodeTick, fps y kb del nivel) y ≤ 1000 líneas
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'f20vq' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const Q = await importSrc('ui/call_video_q.js');
  const mk = () => { const ev = []; const q = Q.crearVq((n, que) => ev.push(n + que[0])); return { q, ev }; };
  let a = mk(); a.q.setTermico(2); a.q.tick(1000, false);
  ok('V1a_calor2_nivel1', a.q.nivel() === 1 && a.ev.join() === '1d', a.ev);
  a.q.setTermico(3); a.q.tick(1100, false);
  ok('V1b_calor3_nivel2', a.q.nivel() === 2 && a.ev.join() === '1d,2d', a.ev);
  a = mk(); a.q.tick(0, true); a.q.tick(1900, true);
  ok('V2a_atasco_corto_no_baja', a.q.nivel() === 0);
  a.q.tick(2000, true);
  ok('V2b_atasco_2s_baja_uno', a.q.nivel() === 1 && a.ev.join() === '1d', a.ev);
  a.q.tick(4000, true); a.q.tick(9000, true);
  ok('V2c_tope_nivel2', a.q.nivel() === 2, a.q.nivel());
  a = mk(); a.q.tick(0, true); a.q.tick(2000, true); const t0 = 3000; a.q.tick(t0, false);
  a.q.tick(t0 + 20000, false);
  ok('V3a_20s_limpios_no_suben', a.q.nivel() === 1);
  a.q.tick(t0 + 30000, false);
  ok('V3b_30s_limpios_suben_uno', a.q.nivel() === 0 && a.ev.join() === '1d,0r', a.ev);
  a = mk(); let t = 0, cambios = 0; for (let i = 0; i < 400; i++) { a.q.tick(t, i % 2 === 0); t += 1000; }
  ok('V4_sin_oscilar', a.ev.length <= 2, a.ev);
  a = mk(); a.q.setTermico(2); a.q.tick(0, false); a.q.tick(1000, false); a.q.tick(100000, false);
  ok('V5_el_calor_es_piso', a.q.nivel() === 1 && a.ev.join() === '1d', a.ev);
  a.q.setTermico(0); a.q.tick(100001, false); a.q.tick(131000, false);
  ok('V5b_pasado_el_calor_recupera', a.q.nivel() === 0 && a.ev.join() === '1d,0r', a.ev);
  // c3(a): ticks MUY espaciados (el reloj manda, no el número de ticks; el temporizador real puede ir a 5 por segundo o a uno cada 5 s)
  a = mk(); a.q.tick(0, true); a.q.tick(5000, true);
  ok('V9a_dos_ticks_espaciados_con_atasco_bajan_uno', a.q.nivel() === 1 && a.ev.join() === '1d', a.ev);
  a.q.tick(5001, false); a.q.tick(35001, false);
  ok('V9b_un_tick_a_30s_limpios_recupera', a.q.nivel() === 0 && a.ev.join() === '1d,0r', a.ev);
  a = mk(); a.q.tick(0, true); a.q.tick(1500, false); a.q.tick(2500, true); a.q.tick(3000, true);
  ok('V9c_atasco_cortado_reinicia_el_conteo', a.q.nivel() === 0, a.q.nivel());
  a.q.tick(4500, true);
  ok('V9d_y_vuelve_a_contar_desde_el_nuevo_atasco', a.q.nivel() === 1, a.q.nivel());
  const N = Q.VQ_NIVELES;
  ok('V6_niveles', N.length === 3 && N[0].fps === 15 && N[1].fps === 10 && N[1].kbps === 200000 && N[2].fps === 5 && N[2].kbps === 100000 && N[2].lado === 240 && Q.vqPisoTermico(2) === 1 && Q.vqPisoTermico(3) === 2 && Q.vqPisoTermico(1) === 0 && Q.vqPisoTermico(null) === 0);
  // V7: lecturas
  a = mk(); let n = 0; const colgada = () => { n++; return new Promise(() => {}); };
  a.q.sondear(0, colgada); a.q.sondear(20000, colgada); a.q.sondear(40000, colgada);
  ok('V7a_colgada_no_apila', n === 1, n);
  a = mk(); let m = 0; const nula = () => { m++; return Promise.resolve(null); }; a.q.sondear(0, nula); await new Promise((s) => setTimeout(s, 5)); a.q.sondear(5000, nula); a.q.sondear(15000, nula); await new Promise((s) => setTimeout(s, 5));
  ok('V7b_null_no_sube_solo_y_sondea_cada_15s', m === 2 && a.q.nivel() === 0 && (a.q.tick(1, false), a.q.nivel() === 0), m);
  a = mk(); const cae = () => Promise.reject(new Error('x')); const cae2 = () => { throw new Error('y'); };
  a.q.sondear(0, cae); await new Promise((s) => setTimeout(s, 5)); a.q.sondear(15000, cae2); await new Promise((s) => setTimeout(s, 5)); let m2 = 0; a.q.sondear(30000, () => { m2++; return Promise.resolve({ thermal: 2 }); });
  await new Promise((s) => setTimeout(s, 5)); a.q.tick(30001, false);
  ok('V7c_falla_no_bloquea_y_luego_lee', m2 === 1 && a.q.nivel() === 1, [m2, a.q.nivel()]);
  const src = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src', 'ui', 'call_media.js'), 'utf8');
  ok('V8_call_media_lo_usa', /vq\.tick\(Date\.now\(\)/.test(src) && /vq\.sondear\(Date\.now\(\), lee\)/.test(src) && /lee = function\(\) \{ return readPower\(\)/.test(src) && /framerate: vFps/.test(src) && /VQ_NIVELES\[vq\.nivel\(\)\]\.kbps/.test(src) && /un solo codificador/.test(src) && src.split('\n').length <= 1000);
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('F20VQ ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
