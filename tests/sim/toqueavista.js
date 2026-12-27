// F-161 (resto, 27-12): con la app a la vista quien escucha es ella, no el nativo, y el toque no quedaba como atendido: a los 200 s el toque guardado
// despertaba al teléfono otra vez sin nada nuevo. Ahora la app, un rato después del toque, le dice al nativo que lo atendió, solo si desde entonces oyó
// de verdad a algún relé. Ante la duda no dice nada, y el guardado despierta como siempre.
//  oye     el toque trae su número y los relés contestan: lo dice una vez, con ese número
//  sordo   los relés dejaron de contestar (la conexión parece abierta): no lo dice
//  viejo   un toque sin número (el guardado, o un servicio de antes): no lo dice
// Uso: node toqueavista.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('toqueavista', async ({ r, relays, B, sleep, waitFor }) => {
  const dichos = []; B.win.Capacitor.Plugins.NexoBLE.toqueOido = (a) => { dichos.push(Number(a && a.n)); return Promise.resolve({}); };
  B.win.NEXO_TOQUE_OIDO_MS = 4000;
  const toque = (n) => B.native.emit('onWakeTouch', Object.assign({ ts: Date.now(), deg: false }, n ? { n } : {}));
  toque(0); await sleep(6000); r.viejo_callado = dichos.length === 0;
  toque(1001); r.oye_lo_dice = (await waitFor(() => dichos.length > 0, 15000)) !== null;
  await sleep(1500); r.oye_una_vez_y_el_suyo = dichos.join() === '1001';
  relays.forEach((x) => x.sleepTag('p=B_')); await sleep(300); const antes = dichos.length;
  toque(1002); await sleep(7000); r.sordo_callado = dichos.length === antes;
  return r.viejo_callado && r.oye_lo_dice && r.oye_una_vez_y_el_suyo && r.sordo_callado;
});
