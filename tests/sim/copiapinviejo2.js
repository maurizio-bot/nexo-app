// S7b · P-21 decisión D, caso P5 de copiapinviejo.js (módulo limpio, con Google): al poner el PIN nuevo (Argon2id) el aviso se calla,
// copiaEstado().pinViejo pasa a false y la copia vuelve sola a Google con g.pin (con guardianes, el aviso dice guardianes:true).
// Uso: node copiapinviejo2.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'copiapinviejo2' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  let clock = Date.now(); Date.now = () => clock;
  const files = new Map([['nexo_e2e_identity.json', '{"pub":"x","priv":"y"}']]); let bs = {}; const avisos = [];
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  global.dispatchEvent = (e) => { if (e && e.type === 'nexo:copia:pinviejo') avisos.push(e.detail); return true; };
  global.addEventListener = () => {};
  global.Capacitor = { Plugins: { NexoBLE: {
    loadFromFile: async ({ filename }) => (files.has(filename) ? { exists: true, content: files.get(filename) } : { exists: false }),
    saveToFile: async ({ filename, content }) => { files.set(filename, content); return {}; },
    bsLeer: async () => ({ disponible: true, entradas: Object.assign({}, bs) }),
    bsGuardar: async ({ entradas, borrar }) => { (borrar || []).forEach((k) => delete bs[k]); Object.assign(bs, entradas || {}); return { ok: true }; },
  } } };
  const regla = await importSrc('fenix/fenix_regla.js');
  const cuenta = await importSrc('fenix/copia_cuenta.js');
  const fenix = { pz: { s: 'cd'.repeat(16), i: regla.FX_PIN_ITERS, kp: 'ab'.repeat(32) }, state: { kb: '9f'.repeat(32), nodes: { nxg1111111: {} } }, recovery: null };
  global.bleInterface = { localNexoId: 'nxaaaaaaaa', localDeviceName: 'A', getBLEContacts: () => [], fenix };
  await cuenta.copiaSync();
  ok('P5_con_guardianes_avisa', avisos.length === 1 && avisos[0].guardianes === true, JSON.stringify(avisos));
  fenix.pz = { s: 'ef'.repeat(16), i: regla.FX_PIN_A2, kdf: 'argon2id', v: 2, kp: '12'.repeat(32) };
  clock += 25 * 3600e3; await cuenta.copiaSync();
  const hdr = bs.nexbeat_l ? JSON.parse(Buffer.from(bs.nexbeat_l, 'base64').toString('utf8')) : null;
  ok('P5_pin_nuevo_calla', avisos.length === 1, 'avisos=' + avisos.length);
  ok('P5_estado_false', cuenta.copiaEstado().pinViejo === false);
  ok('P5_copia_vuelve_con_pin', !!(hdr && hdr.g && hdr.g.pin && hdr.g.pin.i === regla.FX_PIN_A2), JSON.stringify(hdr && hdr.g && Object.keys(hdr.g)));
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('COPIAPINVIEJO2 ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('COPIAPINVIEJO2 ' + JSON.stringify({ prueba: 'copiapinviejo2', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
