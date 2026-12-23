// F-82 (dueño 23-12, dos resúmenes diarios con consumo alto sin saber en qué): los datos móviles del día, repartidos por uso.
//  U1  con datos: trozos de verdad (los arma ChatStream) de un respaldo, un archivo y un texto, y un paquete de voz → cada uno en su línea;
//  U2  el resto hasta el total que da Android se dice aparte; U3  por Wi-Fi no se cuenta nada.
// Uso: node usodatos_unit.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const ls = new Map(), MB = 1048576; let power = { level: 80, charging: false, rx: 0, tx: 0, net: 'datos móviles' };
  global.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
  const net = { wifi: false, _metered: true };
  global.window = { localStorage: global.localStorage, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, bleInterface: { net }, Capacitor: { Plugins: { NexoBLE: { getPowerStatus: async () => Object.assign({}, power) } } } };
  const { ChatStream } = await importSrc('ui/chat_stream.js'), U = await importSrc('core/diag/uso_datos.js'); await importSrc('ui/usage_power.js');
  const P = global.window.__nexoPower, r = { prueba: 'usodatos' };
  const trozo = (id, tipo, n) => { const st = new ChatStream({ peerBin: () => false, ble: { localNexoId: 'nxaaaaaaaa' } }, 'net:nxbbbbbbbb', id, 'x'.repeat(n), { type: tipo === 'chat' ? undefined : 'file' }, tipo); st._splitChunks(); let b = 0; for (let i = 0; i < st.total; i++) { const c = st._buildChunk(i); b += c.length; U.usoPaquete(c); } return b; };
  await P.sample();
  trozo('fxs_s123_ab12', 'file', 4 * MB); trozo('msg1798000000000abc', 'file', 2 * MB); trozo('msg1798000000000txt', 'chat', 300000);
  for (let i = 0; i < 500; i++) U.usoPaquete(JSON.stringify({ type: 'vf', c: 'c1', s: i, d: 'x'.repeat(300) }));
  power = Object.assign({}, power, { rx: 6 * MB, tx: 4 * MB }); await P.sample();
  const l = P.lines().find((x) => /por uso/.test(x)) || ''; r.linea = l;
  r.U1 = /respaldo 4[,.]?\d* MB · archivos 2[,.]?\d* MB · mensajes \d+ KB · llamadas \d+ KB/.test(l);
  r.U2 = /resto \(red, copias y avisos\) 3[,.]?\d* MB/.test(l);
  net.wifi = true; U.usoPaquete('x'.repeat(5 * MB)); power = Object.assign({}, power, { rx: 20 * MB, net: 'Wi-Fi' }); await P.sample();
  r.U3 = (P.lines().find((x) => /por uso/.test(x)) || '') === l;
  const ok = r.U1 && r.U2 && r.U3; r.resultado = ok ? 'OK' : 'FALLO'; console.log('USODATOS ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('USODATOS ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) })); process.exit(1); });
