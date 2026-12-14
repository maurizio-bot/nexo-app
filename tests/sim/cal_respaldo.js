// Grande 14 E3 (docs/diseños_grandes/14_un_decisor.md §5 E3; APROBADO revisora bc2ec8c con cond. 1–3): la red de seguridad de entrega
// (buzón + toque a los 10 s sin ✓✓ de un texto que salió por un camino local) deja de ser un setTimeout suelto por mensaje
// (ble_send.js `_armDeliverySafetyNet`) y pasa a ser un PASO del calendario: `respaldo(o, now)` lo apunta, `respaldos(now)` da los
// vencidos UNA vez (en el diario), `proximo()` lo cuenta (el único temporizador) y sobrevive al reinicio.
//  R_a  reinicio: lo guardable (cond. 1: SOLO id/contacto/seq/respaldoAt, sin el sobre) se carga en un calendario nuevo y sale igual
//  R_b  con ✓✓ antes de los 10 s no sale
//  R_c  oculto (react/edit/estado) y oferta de llamada no se apuntan
//  R_d  dos `respaldos()` seguidos dan uno solo; el diario lo lleva y otro ejecutor que lo une no lo repite
//  R_e  cond. 2: los vencidos al arrancar respetan el cupo por contacto (≤ SOBRES_MIN por minuto); el resto, en el minuto siguiente
//  R_f  cond. 3: buzón fallido → reintento normal (espera creciente de texto) y queda en el diario
//  R_g  `proximo()` cuenta el respaldo
// Uso: node cal_respaldo.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  global.window = global;
  const { Calendario, CAL } = await importSrc('core/ruta/calendario.js');
  const r = { prueba: 'cal_respaldo' };
  const fn = (c, k) => typeof c[k] === 'function';
  const nuevo = () => new Calendario({ rnd: () => 0.5 });
  const c = nuevo();
  r.R0_api = fn(c, 'respaldo') && fn(c, 'respaldos') && fn(c, 'respaldoResultado') && fn(c, 'respaldosGuardables') && fn(c, 'respaldosCargar')
    && typeof CAL.RESPALDO_MS === 'number';
  if (!r.R0_api) {
    r.resultado = 'FALLO'; r.falta = 'Calendario.respaldo/respaldos/respaldoResultado/respaldosGuardables/respaldosCargar y CAL.RESPALDO_MS';
    console.log('CAL_RESPALDO ' + JSON.stringify(r)); process.exit(1);
  }
  const T = CAL.RESPALDO_MS, t0 = 1000000;
  // R_a: reinicio
  c.respaldo({ msgId: 'm1', nx: 'nxa', seq: 7 }, t0);
  const g = c.respaldosGuardables();
  const c2 = nuevo(); c2.respaldosCargar(JSON.parse(JSON.stringify(g)));
  const sal = c2.respaldos(t0 + T);
  r.R_a_reinicio = Array.isArray(g) && g.length === 1 && Object.keys(g[0]).sort().join(',') === 'msgId,nx,respaldoAt,seq'
    && c2.respaldos(t0 + T - 1).length === 0 && sal.length === 1 && sal[0].msgId === 'm1' && sal[0].nx === 'nxa' && sal[0].seq === 7;
  // R_b: ✓✓ antes
  const cb = nuevo(); cb.respaldo({ msgId: 'm2', nx: 'nxa', seq: 1 }, t0); cb.acuse('m2', t0 + 3000);
  r.R_b_acuse_antes = cb.respaldos(t0 + T + 1).length === 0;
  // R_c: oculto y llamada
  const cc = nuevo();
  const a1 = cc.respaldo({ msgId: 'q1', nx: 'nxa', seq: 1, oculto: true }, t0), a2 = cc.respaldo({ msgId: 'k1', nx: 'nxa', seq: 2, llamada: true }, t0);
  r.R_c_oculto_llamada = a1 === false && a2 === false && cc.respaldos(t0 + T).length === 0 && cc.respaldosGuardables().length === 0;
  // R_d: una sola vez, en el diario, y el otro ejecutor no lo repite
  const cd = nuevo(); cd.respaldo({ msgId: 'm3', nx: 'nxa', seq: 1 }, t0);
  const d1 = cd.respaldos(t0 + T), d2 = cd.respaldos(t0 + T + 5);
  const otro = new Calendario({ quien: 'nativo', rnd: () => 0.5 }); otro.respaldosCargar([{ msgId: 'm3', nx: 'nxa', seq: 1, respaldoAt: t0 + T }]);
  otro.unir(cd.diario);
  r.R_d_una_vez = d1.length === 1 && d2.length === 0 && cd.diario.some((e) => e.msgId === 'm3' && e.ev === 'respaldo')
    && otro.respaldos(t0 + T + 10).length === 0;
  // R_e: cupo por contacto al arrancar
  const ce = nuevo(); const lista = [];
  for (let i = 0; i < 10; i++) lista.push({ msgId: 'e' + i, nx: 'nxb', seq: i, respaldoAt: t0 - 60000 });
  ce.respaldosCargar(lista);
  const e1 = ce.respaldos(t0), e2 = ce.respaldos(t0 + 1000), e3 = ce.respaldos(t0 + 61000);
  r.R_e_cupo = e1.length === CAL.SOBRES_MIN && e2.length === 0 && e3.length === 10 - CAL.SOBRES_MIN;
  // R_f: buzón fallido → reintento normal + diario
  const cf = nuevo(); cf.respaldo({ msgId: 'm4', nx: 'nxa', seq: 1 }, t0);
  const f1 = cf.respaldos(t0 + T); cf.respaldoResultado('m4', false, t0 + T + 100);
  const f2 = cf.respaldos(t0 + T + 101), f3 = cf.respaldos(t0 + T + 100 + CAL.TECHO_MS);
  r.R_f_fallo = f1.length === 1 && f2.length === 0 && f3.length === 1 && cf.diario.some((e) => e.msgId === 'm4' && e.ev === 'respaldo_fallo');
  // R_g: proximo()
  const cg = nuevo(); cg.respaldo({ msgId: 'm5', nx: 'nxa', seq: 1 }, t0);
  r.R_g_proximo = cg.proximo() === t0 + T;
  r.resultado = Object.keys(r).filter((k) => /^R/.test(k)).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('CAL_RESPALDO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { process.stdout.write('CAL_RESPALDO ' + JSON.stringify({ prueba: 'cal_respaldo', resultado: 'FALLO', error: String(e && e.stack || e) }) + '\n'); process.exit(1); });
