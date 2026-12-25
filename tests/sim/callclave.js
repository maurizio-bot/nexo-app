// SEG-PQ2, uno a uno: la voz y el vídeo van con una clave al azar de esa llamada; lo que la protege (también de un ordenador cuántico) es que
// solo viaja dentro de un mensaje cifrado con el ratchet. Aquí se llama de verdad y se mira TODO lo que sale hacia fuera: la clave solo
// puede pasar por lo que cifra (sendChatMessage y su copia por el buzón), nunca por el enlace directo, el estado de la llamada ni el registro.
// Uso: node callclave.js
'use strict';
const { importSrc } = require('./srcmod');
if (!global.window) global.window = { dispatchEvent() {}, addEventListener() {} };
if (typeof global.CustomEvent !== 'function') global.CustomEvent = function (type, init) { this.type = type; this.detail = init && init.detail; };
const CIFRAN = ['sendChatMessage', '_sendViaNetMailbox'];
const lineas = [], di = console.log; ['log', 'warn', 'error', 'info'].forEach((k) => { console[k] = (...a) => lineas.push(a.map(String).join(' ')); });
(async () => {
  const r = { prueba: 'callclave' };
  const { createCalls } = await importSrc('ui/calls.js'), tel = {}, sale = [];
  const ble = (yo, el) => new Proxy({ localNexoId: yo, _quietOut: new Set(), _callOut: new Set(),
    lan: { canReach: () => true, quality: () => ({ up: true }) }, net: { mailboxOk: () => true, canReach: () => true, torManual: () => false } }, { get(t, k) {
    if (k in t || typeof k !== 'string') return t[k]; if (!CIFRAN.includes(k) && k !== '_sendMessageNative') return undefined;
    return (...a) => { sale.push([k, a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x) || '')).join(' ')]); if (k === 'sendChatMessage') setTimeout(() => { const o = JSON.parse(a[1]); if (o.type === 'nexo_call') tel[el].onSignal(yo, o); }, 0); return Promise.resolve(); };
  } });
  const media = () => ({ start: () => Promise.resolve({ codec: 'ulaw' }), stop() {}, mute() {}, play() {}, wake() {} }), a = 'nxa0000001', b = 'nxb0000002';
  tel[a] = createCalls(ble(a, b), media); tel[b] = createCalls(ble(b, a), media);
  Promise.resolve(tel[a].start(b)).catch(() => {}); await new Promise((s) => setTimeout(s, 400));
  const c = tel[a].call, d = tel[b].call; r.suena = !!d && d.state === 'ringing'; r.clave_ok = !!c && /^[0-9a-f]{64}$/.test(c.key) && d.key === c.key;
  const k = c.key, formas = [k, Buffer.from(k, 'hex').toString('base64').replace(/=+$/, '')], lleva = (s) => formas.some((f) => s.includes(f));
  Promise.resolve(tel[b].accept()).catch(() => {}); await new Promise((s) => setTimeout(s, 300));
  for (let i = 0; i < 20; i++) tel[a]._sendPacket ? tel[a]._sendPacket(new Uint8Array([1, 2, 3, i, 5, 6, 7, 8])) : tel[a]._send(new Uint8Array([1, 2, 3, i, 5, 6, 7, 8]));
  await new Promise((s) => setTimeout(s, 300));
  r.por_donde = Array.from(new Set(sale.filter((x) => lleva(x[1])).map((x) => x[0]))); r.paquetes = sale.filter((x) => x[0] === '_sendMessageNative' && /"vf"/.test(x[1])).length;
  r.solo_cifrado = r.por_donde.length > 0 && r.por_donde.every((x) => CIFRAN.includes(x));
  r.estado_ok = !lleva(JSON.stringify([tel[a].state(), tel[b].state()])); r.registro_ok = !lineas.some(lleva);
  const s0 = sale.length; tel[a].hangup(); await new Promise((s) => setTimeout(s, 200)); // la siguiente llamada, otra clave
  Promise.resolve(tel[a].start(b)).catch(() => {}); await new Promise((s) => setTimeout(s, 300)); r.otra_clave = !!tel[a].call && tel[a].call.key !== k && sale.length > s0;
  r.resultado = r.suena && r.clave_ok && r.paquetes > 0 && r.solo_cifrado && r.estado_ok && r.registro_ok && r.otra_clave ? 'OK' : 'FALLO';
  di('CALLCLAVE ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { di('CALLCLAVE FALLO: ' + (e && e.stack)); process.exit(1); });
