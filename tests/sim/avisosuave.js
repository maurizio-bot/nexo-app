// F-202 (dueño 26-12: «un sonido corto y muy leve… que no sea seguido… si estoy activo en un chat no… la aplicación abierta, pero no se está
// usando… no demasiado uso del procesador»). El reloj lo mueve la prueba; notify.js y aviso_suave.js de verdad.
//  S1 a la vista y 30 s sin tocar: suena · S2 recién tocada o escribiendo: no · S3 otro enseguida: no repite; pasado el minuto, sí · S4 silenciado,
//  informativo u oculto: nunca (una mención sí) · S5 en llamada u oyendo una nota: no · S6 vibración, silencio o No molestar: no · S7 detrás: el
//  aviso de siempre, sin este sonido · S8 recién abierta: lo atrasado no suena · S9 el chat abierto sin usarse también · S11 el latigazo que ya truena: no suma otro sonido · S10 sin relojes: nada puesto
//  mientras no llega un mensaje
// Uso: node zona.js avisosuave.js
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
let ahora = 1798268686000, relojes = 0; const oyen = {};
Date.now = () => ahora;
const setReal = global.setTimeout; const pon = global.setInterval;
global.document = { visibilityState: 'visible', addEventListener(n, f) { (oyen[n] = oyen[n] || []).push(f); } };
global.window = { addEventListener() {}, Capacitor: { Plugins: { NexoBLE: { notifyMessage: async () => { avisos++; return { count: 1 }; } } } } };
let avisos = 0;
const pasa = (n) => (oyen[n] || []).forEach((f) => f({}));
const ver = (si) => { document.visibilityState = si ? 'visible' : 'hidden'; pasa('visibilitychange'); };
const deja = () => new Promise((z) => setReal(z, 5));
(async () => {
  const { creaSuave } = await importSrc('ui/aviso_suave.js'), { createNotifier } = await importSrc('ui/notify.js');
  let suenan = 0, mudo = false, ocupado = false, modo = { mode: 'normal', dnd: false }, abierto = null, k = 0;
  global.setTimeout = (f, ms) => { relojes++; return setReal(f, ms); }; global.setInterval = (f, ms) => { relojes++; return pon(f, ms); };
  const suave = creaSuave({ toca: () => { suenan++; }, modo: async () => modo, ocupado: () => ocupado });
  const n = createNotifier({ suave, ble: () => null, currentChat: () => abierto, muted: () => mudo, sendRead() {} });
  await deja(); relojes = 0;
  const llega = async (extra) => { const a = suenan; n.incoming(Object.assign({ cid: 'nx1e50c95d', name: 'Beto', msgId: 'm' + (++k), preview: 'hola' }, extra)); await deja(); return suenan - a; };
  const sola = () => { ahora += 10 * 60000; }; // mucho rato sin tocarla
  const r = { prueba: 'avisosuave', build: path.basename(buildDir) };
  ahora += 31000; pasa('nada'); r.S10 = relojes === 0; r.S1 = await llega() === 1;
  sola(); pasa('pointerdown'); ahora += 5000; const t = await llega(); sola(); pasa('input'); ahora += 29000; r.S2 = t === 0 && await llega() === 0;
  sola(); const a1 = await llega(); ahora += 10000; const a2 = await llega(); ahora += 51000; r.S3 = a1 === 1 && a2 === 0 && await llega() === 1;
  sola(); mudo = true; const b1 = await llega(), b2 = await llega({ mencion: true }); mudo = false; sola(); r.S4 = b1 === 0 && b2 === 1 && await llega({ quiet: true }) === 0;
  sola(); ocupado = true; r.S5 = await llega() === 0; ocupado = false;
  r.S6 = true; for (const m of [{ mode: 'vibrate' }, { mode: 'silent' }, { mode: 'normal', dnd: true }]) { sola(); modo = m; if (await llega() !== 0) r.S6 = false; } modo = { mode: 'normal', dnd: false };
  sola(); ver(false); sola(); const v = avisos; r.S7 = await llega() === 0 && avisos === v + 1;
  ver(true); r.S8 = await llega() === 0;
  sola(); abierto = 'nx1e50c95d'; r.S9 = await llega() === 1; abierto = null;
  sola(); r.S11 = await llega({ yaSuena: true }) === 0; // un latigazo a la vista: suena él
  const ok = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'S11'].every((x) => r[x] === true); r.resultado = ok ? 'OK' : 'FALLO';
  console.log('AVISOSUAVE ' + JSON.stringify(r)); setReal(() => process.exit(ok ? 0 : 1), 10);
})().catch((e) => { console.log('AVISOSUAVE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 300) })); process.exit(1); });
