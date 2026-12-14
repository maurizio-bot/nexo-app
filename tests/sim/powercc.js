// D2 batería (plan del privado docs/PLAN_DIAGNOSTICO_2026-12-13.md, cab129d): el gasto se mide hoy SOLO con el nivel en % (usage_power.powerAccount):
// pasos de 1 % (~40–50 mAh en 4000–5000 mAh) → un tramo de 15–30 min sin bajar un 1 % entero da gasto 0 y uno que cruza el escalón da
// el doble; la llamada de 62 min del dueño (diag. de videollamada) solo pudo dar «~0,36 %/min». Android da el contador de carga
// (BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER, µAh) con resolución ~1000× mejor; Battery Historian/batterystats lo usan para mAh.
//  P1 con `cc` (µAh) en las dos muestras y sin cargar: el tramo da mAh (fgMah + bgMah = Δcc/1000) y fuente 'cc', aunque el % no cambie
//  P2 `cc` que SUBE (cargó entre medio) o que vuelve a cero (reinicio del contador) → se vuelve al % (fuente 'pct', como hoy), no null:
//     null perdería el tramo entero (revisora 13-12)
//  P3 sin `cc` (o ≤ 0 / Int.MIN_VALUE) → como hoy por % y fuente 'pct'. Hoy está roja SOLO porque exige el campo nuevo `fuente`:
//     el cálculo por % no cambia
//  P4 `cur` (CURRENT_NOW) con el signo al revés no cambia nada (solo apoyo: unidad y signo cambian por fabricante)
//  P5 (hermano, revisora 10:38) fabricante con el contador en mAh o con valores locos: en un tramo largo (≥ 3 %) Δcc que no cuadra con
//     el % (más del doble o menos de la mitad de lo esperado por cc/nivel) o un gasto imposible (> 5 A de media) → % con fuente 'pct' y motivo
// Uso: node powercc.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'powercc' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  global.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const { powerAccount } = await importSrc('ui/usage_power.js');
  const t0 = 1797170000000, M = 60000;
  // 20 min, 10 a la vista: 4 200 000 → 4 130 000 µAh = 70 mAh; el % sigue en 80
  const a = { at: t0, level: 80, charging: false, cc: 4200000, cur: -350000 }, b = { at: t0 + 20 * M, level: 80, charging: false, cc: 4130000, cur: -360000 };
  const p1 = powerAccount(a, b, 10 * M);
  const mah = p1 ? (p1.fgMah || 0) + (p1.bgMah || 0) : null;
  ok('P1_mAh_por_contador', !!p1 && p1.fuente === 'cc' && Math.abs(mah - 70) < 0.01, JSON.stringify(p1));
  ok('P1_reparto_por_vista', !!p1 && Math.abs((p1.fgMah || 0) - 35) < 0.01, JSON.stringify(p1));
  const sube = powerAccount(a, Object.assign({}, b, { cc: 4300000 }), 10 * M);
  const cero = powerAccount(a, Object.assign({}, b, { cc: 1000 }), 10 * M);
  ok('P2_cc_sube_vuelve_al_pct', !!sube && sube.fuente === 'pct' && sube.fgDrop === 0 && sube.bgDrop === 0, JSON.stringify(sube));
  ok('P2_cc_reinicio_vuelve_al_pct', !!cero && cero.fuente === 'pct' && cero.fgDrop === 0 && cero.bgDrop === 0, JSON.stringify(cero));
  const sinCc = powerAccount({ at: t0, level: 80, charging: false }, { at: t0 + 20 * M, level: 79, charging: false }, 10 * M);
  const malo = powerAccount({ at: t0, level: 80, charging: false, cc: -2147483648 }, { at: t0 + 20 * M, level: 79, charging: false, cc: 0 }, 10 * M);
  ok('P3_sin_cc_por_porcentaje', !!sinCc && sinCc.fuente === 'pct' && Math.abs(sinCc.fgDrop + sinCc.bgDrop - 1) < 1e-9, JSON.stringify(sinCc));
  ok('P3_cc_invalido_por_porcentaje', !!malo && malo.fuente === 'pct', JSON.stringify(malo));
  const p4 = powerAccount(Object.assign({}, a, { cur: 350000 }), Object.assign({}, b, { cur: 360000 }), 10 * M);
  ok('P4_signo_de_cur_no_importa', JSON.stringify(p4) === JSON.stringify(p1), JSON.stringify(p4));
  // 2 h, de 80 a 70 % (≈ 525 mAh con 4 200 000 µAh al 80 %): el contador dice 52,5 mAh (en mAh, 10× menos) → no cuadra
  const t2 = t0 + 120 * M;
  const noCuadra = powerAccount({ at: t0, level: 80, charging: false, cc: 4200000 }, { at: t2, level: 70, charging: false, cc: 4147500 }, 60 * M);
  ok('P5_no_cuadra_vuelve_al_pct', !!noCuadra && noCuadra.fuente === 'pct' && noCuadra.motivo === 'cc_no_cuadra' && Math.abs(noCuadra.fgDrop + noCuadra.bgDrop - 10) < 1e-9, JSON.stringify(noCuadra));
  const cuadra = powerAccount({ at: t0, level: 80, charging: false, cc: 4200000 }, { at: t2, level: 70, charging: false, cc: 3680000 }, 60 * M);
  ok('P5_cuadra_por_contador', !!cuadra && cuadra.fuente === 'cc' && Math.abs(cuadra.fgMah + cuadra.bgMah - 520) < 0.01, JSON.stringify(cuadra));
  const loco = powerAccount(a, Object.assign({}, b, { cc: 2000000 }), 10 * M); // 2 200 mAh en 20 min = 6,6 A
  ok('P5_gasto_imposible_vuelve_al_pct', !!loco && loco.fuente === 'pct' && loco.motivo === 'cc_imposible', JSON.stringify(loco));
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('POWERCC ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('POWERCC ' + JSON.stringify({ prueba: 'powercc', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
