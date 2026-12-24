// F-100 (dueño 23-12): un solo servicio despierta la app cerrada. ¿Cuánto tarda en salir el toque de un mensaje pendiente cuando ese
// servicio se cae un rato y vuelve? Código real: el repaso de pendientes (_tickWakePending), _wakeSleepingPeer, wakeFor/_wake y
// wakePost; son de mentira solo el servicio (fetch) y el reloj. Antes el toque fallido contaba como dado: el siguiente esperaba 30 min,
// 2 h o 6 h aunque el servicio hubiera vuelto a los 45 min.
// Uso: node toquecaido.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'toquecaido' };
  const { BLE_CONNECTION_METHODS } = await importSrc('ui/ble_connections.js');
  const L = await importSrc('ui/ble_links.js');
  const { netWake } = await importSrc('net/net_wake.js');
  const enlaces = Object.values(L).find((o) => o && typeof o._wakeSleepingPeer === 'function');
  const S = 1000, M = 60 * S, H = 60 * M, NX = 'nxbbbbbbbb', T0 = 1e12;
  const realNow = Date.now, realRandom = Math.random, realLog = console.log, realWarn = console.warn;
  let clock = T0;
  // estado(ms desde el inicio) → número de estado HTTP, 'red' (no conecta) u 'opaca' (contesta algo que el navegador no deja leer)
  async function corre(estado, hasta, o) {
    o = o || {}; clock = T0;
    const toques = [];
    const peer = { fcmToken: 's1.' + 'B'.repeat(60) };
    const net = Object.assign(Object.create(netWake), {
      peers: new Map([[NX, peer]]), state: {}, _saveState() {}, senderUrl: () => 'https://sender.test/wake', gwOnly: () => false, online: () => true,
      wakeFetch: () => (url, op) => {
        const e = estado(clock - T0), opaco = op && op.mode === 'no-cors';
        if (!opaco) toques.push({ t: clock - T0, ok: e === 200 });
        if (e === 'red' || (e === 'opaca' && !opaco)) return Promise.reject(new TypeError('Failed to fetch'));
        return Promise.resolve({ status: opaco ? 0 : e });
      },
    });
    const ble = Object.assign(Object.create(Object.assign({}, enlaces, BLE_CONNECTION_METHODS)), {
      net, linkOf: () => 'none', _wakeStillPending: () => Promise.resolve(!(o.entregado && clock - T0 >= o.entregado)),
    });
    Date.now = () => clock; Math.random = () => (typeof o.rnd === 'number' ? o.rnd : 0.5); console.log = console.warn = () => {};
    try {
      ble._noteWakePending(NX);
      for (; clock - T0 < hasta; clock += 6 * S) { ble._tickWakePending(); await new Promise((x) => setImmediate(x)); }
    } finally { Date.now = realNow; Math.random = realRandom; console.log = realLog; console.warn = realWarn; }
    return toques;
  }
  const tras = (tq, vuelve) => { const x = tq.find((q) => q.t >= vuelve); return x ? Math.round((x.t - vuelve) / S) : null; };

  // 1) Caído y vuelve: el primer toque bueno, como mucho 6 min y pico después (5 min + 20 % + un repaso de 30 s)
  r.medida_s = {}; r.tras_caida = true;
  for (const [nombre, malo] of [['503', 503], ['429', 429], ['red', 'red']])
    for (const caido of [4 * M, 13 * M, 50 * M, 3.5 * H]) {
      const s = tras(await corre((t) => (t < caido ? malo : 200), caido + 7 * H, { rnd: 1 }), caido);
      r.medida_s[nombre + '_' + caido / M + 'min'] = s;
      if (s === null || s > 6.5 * 60) r.tras_caida = false;
    }
  // 2) Mientras está caído no se le ametralla: 45 min de caída, como mucho 14 peticiones y nunca dos en menos de 24 s
  const c45 = (await corre(() => 503, 45 * M, { rnd: 0 })).map((q) => q.t);
  r.caido_45min_peticiones = c45.length;
  r.sin_ametrallar = c45.length <= 14 && c45.every((t, i) => !i || t - c45[i - 1] >= 24 * S);
  // 3) Con el servicio sano, el calendario de siempre: 30 s, 2 min, 8 min, 30 min, 2 h (ni un toque de más)
  const sano = (await corre(() => 200, 8 * H)).map((q) => q.t);
  const toca = [0, 30 * S, 150 * S, 630 * S, 2430 * S, 9630 * S];
  r.sano = sano.map((t) => Math.round(t / S));
  r.sano_igual = sano.length === toca.length && toca.every((t, i) => Math.abs(sano[i] - t) <= 90 * S);
  // 4) Vuelve: se retoma el calendario, no se sigue cada 5 min
  const v = await corre((t) => (t < 12 * M ? 503 : 200), 12 * M + 2 * H);
  r.tras_volver_toques = v.filter((q) => q.ok).length;
  r.tras_volver_calendario = r.tras_volver_toques >= 1 && r.tras_volver_toques <= 4;
  // 5) Respuesta que no se puede leer (página del proveedor: quizá no salió): se repite, pero con tope, porque quizá sí salió
  const op = await corre(() => 'opaca', 8 * H);
  r.opaca_toques = op.length; r.opaca_con_tope = op.length > sano.length && op.length <= sano.length + 3;
  // 6) Un toque rechazado a propósito (403: boleto que no vale) no se repite
  r.rechazado_no_insiste = (await corre(() => 403, 8 * H)).length === sano.length;
  // 7) Ya entregado por otro lado: se acaba, aunque el servicio siga caído
  r.entregado_para = (await corre(() => 503, 3 * H, { entregado: 5 * M })).every((q) => q.t < 5 * M);
  r.resultado = Object.values(r).every((x) => x !== false) ? 'OK' : 'FAIL';
  console.log('TOQUECAIDO ' + JSON.stringify(r)); process.exit(0);
})().catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
