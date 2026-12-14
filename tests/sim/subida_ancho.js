// Grande 14 (docs/diseños_grandes/14_un_decisor.md §3; condición 2 de la revisora 13-12 22:20): ROJA (viii) de la SUBIDA DE ANCHO.
// Al estilo Nearby (LAST_WRITE_TO_PRIOR_CHANNEL / SAFE_TO_CLOSE_PRIOR_CHANNEL): lo EN VUELO se MUEVE al camino mejor (no se reenvía por
// todos). Lo que se prueba: el mensaje/archivo en trozos llega UNA vez, sin hueco ni doble, también si el camino viejo cae a mitad.
// Módulo puro nuevo `core/ruta/subida.js` (hoy no existe: ROJA):
//   planSubida({ total, confirmados, enVuelo }, { cae }) → { viejo: [idx], nuevo: [idx] }
//     viejo = lo que el camino viejo aún termina (último escrito: solo lo en vuelo si NO cae; nada nuevo) · nuevo = lo que va por el
//     mejor, desde el primer trozo sin confirmar; si el viejo cae, lo en vuelo sin confirmar también va por el nuevo
//   receptor() → { tomar(idx) → true solo la PRIMERA vez (entrega a la app), completo(total), entregados }
//  V1 sin caída: 20 trozos, 5 confirmados, 3 en vuelo → llegan los 20 una vez; el nuevo no repite los 3 en vuelo (no por todos)
//  V2 caída a mitad: lo en vuelo se pierde → el nuevo lo manda; llegan los 20, sin hueco
//  V3 caída tras entregar parte de lo en vuelo (llegó al otro pero sin ✓): el nuevo lo repite y el receptor no lo entrega dos veces
//  V4 subida al trozo 0 (nada confirmado) y al último (todo confirmado: nuevo vacío)
// Uso: node subida_ancho.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'subida_ancho' };
  const fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  let S = null;
  try { S = await importSrc('core/ruta/subida.js'); } catch (e) { S = null; }
  ok('V0_modulo_subida', !!(S && typeof S.planSubida === 'function' && typeof S.receptor === 'function'));
  if (S) {
    const rango = (a, b) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);
    // Simula: el receptor ya tiene `llegados`; lo que manda cada camino según el plan llega (salvo el viejo si cae)
    const correr = (total, confirmados, enVuelo, cae, llegadosVuelo) => {
      const rx = S.receptor();
      confirmados.forEach((i) => rx.tomar(i));
      (llegadosVuelo || []).forEach((i) => rx.tomar(i));
      const p = S.planSubida({ total, confirmados, enVuelo }, { cae });
      if (!cae) p.viejo.forEach((i) => rx.tomar(i));
      p.nuevo.forEach((i) => rx.tomar(i));
      return { rx, p };
    };
    let x = correr(20, rango(0, 5), rango(5, 8), false);
    ok('V1_sin_caida_llegan_todos_una_vez', x.rx.completo(20) && x.rx.entregados === 20, 'entregados=' + x.rx.entregados);
    ok('V1b_no_repite_lo_en_vuelo', x.p.nuevo.every((i) => i >= 8) && x.p.viejo.join() === '5,6,7', JSON.stringify(x.p));
    x = correr(20, rango(0, 5), rango(5, 8), true);
    ok('V2_caida_sin_hueco', x.rx.completo(20) && x.rx.entregados === 20, 'entregados=' + x.rx.entregados);
    ok('V2b_viejo_caido_no_lleva_nada', x.p.viejo.length === 0 && x.p.nuevo[0] === 5, JSON.stringify(x.p));
    x = correr(20, rango(0, 5), rango(5, 8), true, [5, 6]);
    ok('V3_sin_doble_al_repetir', x.rx.completo(20) && x.rx.entregados === 20, 'entregados=' + x.rx.entregados);
    x = correr(10, [], [], false);
    ok('V4_desde_cero', x.rx.completo(10) && x.p.nuevo.join() === rango(0, 10).join(), JSON.stringify(x.p));
    x = correr(10, rango(0, 10), [], false);
    ok('V4b_todo_confirmado_nuevo_vacio', x.p.nuevo.length === 0 && x.rx.entregados === 10, JSON.stringify(x.p));
  }
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('SUBIDA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('SUBIDA {"resultado":"FALLO","error":"' + String(e && e.stack || e).replace(/"/g, "'").slice(0, 600) + '"}'); process.exit(1); });
