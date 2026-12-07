// SEG-3 (07-12, revisión «APK release delay»): el ÚLTIMO RECURSO del reparto (net_cal.calReparto). Un texto guardado solo en el par de
// relés de su etiqueta, sin ✓✓, sale UNA vez a todos los relés donde lee el contacto solo si: lleva ≥ 3 min guardado Y el contacto se oye
// AHORA (en línea y no lo recibe). Antes (a306796) salía a todos a los 8 s sin ✓✓, casi siempre (contacto desconectado): el reparto no
// servía. Y lo de «quedó solo en el par» vivía en memoria: tras reiniciar la app ya no salía nunca.
//  U1  contacto callado 10 min: nada sale;
//  U2  contacto oyéndose pero con < 3 min guardado: nada;
//  U3  ≥ 3 min y oyéndose: sale una vez, como REPARTO (a todos los suyos); otra vuelta del latido no lo repite;
//  U4  tras reiniciar (calendario guardado y vuelto a cargar) se sigue sabiendo que quedó en el par: sale; y una vez salido, no otra;
//  U5  publicado a todos sus relés (sin reparto): nunca;
//  U6  con su ✓✓: nunca.
// Uso: node repartoultimo.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const r = { prueba: 'repartoultimo' };
  global.window = global;
  const { netCal } = await importSrc('net/net_cal.js');
  const NX = 'nxbbbbbbbb', T0 = Date.now(), MIN = 60000;
  const nuevo = (state) => {
    const sends = [];
    const o = Object.assign({}, netCal, { state: state || {}, _saveState() {}, peers: new Map(), _repEvs: new Set(), send(nx, p, opts) { sends.push({ nx, p, opts }); return Promise.resolve(true); } });
    o._cal();
    return { o, sends };
  };
  const guardar = (o, id, ev, rep) => { o.calSale(NX, id, 10, T0); if (rep) o._repEvs.add(ev); o.calGuardado(NX, id, T0, ev, JSON.stringify({ type: 'chat', msgId: id, t: 'hola' })); };
  const oir = (o, t) => o.peers.set(NX, { lastRx: t });
  const vuelta = async (o, t) => { const n = o.calReparto(t); await sleep(80); return n; };
  if (typeof netCal.calReparto !== 'function') { r.resultado = 'FALLO'; r.fallan = ['sin calReparto']; console.log('REPARTOULTIMO ' + JSON.stringify(r)); process.exit(1); }

  // U1–U3
  const a = nuevo();
  guardar(a.o, 'm1', 'ev1', true);
  const guardado = JSON.parse(JSON.stringify(a.o.state.cal)); // lo que hay en disco antes de salir (para U4)
  await vuelta(a.o, T0 + 10 * MIN);
  r.U1_callado = a.sends.length;
  oir(a.o, T0 + 2 * MIN); await vuelta(a.o, T0 + 2.5 * MIN);
  r.U2_antes_de_3_min = a.sends.length;
  oir(a.o, T0 + 3.4 * MIN); await vuelta(a.o, T0 + 3.5 * MIN);
  r.U3_sale = a.sends.length; r.U3_causa = a.sends[0] && a.sends[0].opts && a.sends[0].opts.calCausa;
  oir(a.o, T0 + 3.9 * MIN); a.o.calGuardado(NX, 'm1', T0 + 3.6 * MIN, 'ev1', a.sends[0] && a.sends[0].p); await vuelta(a.o, T0 + 4 * MIN);
  r.U3_una_vez = a.sends.length;
  const tras = JSON.parse(JSON.stringify(a.o.state.cal));
  // U4: reinicio
  const b = nuevo({ cal: guardado });
  oir(b.o, T0 + 3.4 * MIN); await vuelta(b.o, T0 + 3.5 * MIN);
  r.U4_tras_reiniciar = b.sends.length;
  const c = nuevo({ cal: tras });
  oir(c.o, T0 + 5 * MIN); await vuelta(c.o, T0 + 5.5 * MIN);
  r.U4_ya_salido_tras_reiniciar = c.sends.length;
  // U5, U6
  const d = nuevo();
  guardar(d.o, 'm2', 'ev2', false);
  guardar(d.o, 'm3', 'ev3', true); d.o.calAcuse('m3');
  oir(d.o, T0 + 3.4 * MIN); await vuelta(d.o, T0 + 3.5 * MIN);
  r.U5_U6 = d.sends.map((x) => JSON.parse(x.p).msgId).join(',') || 'nada';

  const ok = { U1: r.U1_callado === 0, U2: r.U2_antes_de_3_min === 0, U3: r.U3_sale === 1 && r.U3_causa === 'REPARTO' && r.U3_una_vez === 1, U4: r.U4_tras_reiniciar === 1 && r.U4_ya_salido_tras_reiniciar === 0, U5_U6: r.U5_U6 === 'nada' };
  const fallan = Object.keys(ok).filter((k) => !ok[k]);
  r.resultado = fallan.length ? 'FALLO' : 'OK';
  if (fallan.length) r.fallan = fallan;
  console.log('REPARTOULTIMO ' + JSON.stringify(r));
  process.exit(fallan.length ? 1 : 0);
})().catch((e) => { console.log('REPARTOULTIMO ' + JSON.stringify({ prueba: 'repartoultimo', error: String(e && e.stack || e).slice(0, 400), resultado: 'FALLO' })); process.exit(1); });
