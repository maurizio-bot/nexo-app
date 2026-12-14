// S7b · P-21 (prueba destructiva 3341; APROBACIONES c25b8ea cond. 2): el PIN de Fénix se podía atacar FUERA DE LÍNEA desde lo que sube a
// Google Block Store: la cabecera v2 (`nexbeat_l`) lleva la llave L EN CLARO junto a la envoltura del PIN (copia_cripto.js entradasBS), y
// con el perfil viejo PBKDF2 (600 000 vueltas, PIN de 6 cifras) cae en ~5 h con 8 núcleos. Arreglo (decisiones D y E del dueño): L nunca
// en claro; con el perfil PBKDF2 la envoltura del PIN no sube (se fuerza el cambio de PIN) y LO YA SUBIDO con ese perfil se BORRA de
// Google; al poner el PIN nuevo (Argon2id) se reescribe todo. Como Signal SVR / WhatsApp E2EE backup: lo que sale del teléfono no deja
// probar PINs sin un límite de intentos.
//  L1 la cabecera v2 no lleva L en claro (ni `l` ni la L en ningún campo).
//  L2 perfil PBKDF2 → entradasBS no arma la envoltura del PIN (g.pin).
//  L3 (cond. 2) copiaSync con perfil PBKDF2 y una copia vieja en Google → la BORRA (nada de nexbeat_* con g.pin queda) y no sube g.pin.
//  L4 al cambiar a PIN Argon2id → copiaSync sube la copia nueva (g.pin con el perfil nuevo) y no queda ninguna entrada vieja.
// Uso: node fenixpin21.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'fenixpin21' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const files = new Map([['nexo_e2e_identity.json', '{"pub":"x","priv":"y"}']]);
  let bs = {}; const guardados = [];
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  global.dispatchEvent = () => true; global.addEventListener = () => {};
  global.Capacitor = { Plugins: { NexoBLE: {
    loadFromFile: async ({ filename }) => (files.has(filename) ? { exists: true, content: files.get(filename) } : { exists: false }),
    saveToFile: async ({ filename, content }) => { files.set(filename, content); return {}; },
    bsLeer: async () => ({ disponible: true, entradas: Object.assign({}, bs) }),
    bsGuardar: async ({ entradas, borrar }) => { (borrar || []).forEach((k) => delete bs[k]); Object.assign(bs, entradas || {}); guardados.push({ entradas: Object.keys(entradas || {}), borrar: borrar || [] }); return { ok: true }; },
  } } };
  const cc = await importSrc('fenix/copia_cripto.js');
  const regla = await importSrc('fenix/fenix_regla.js');
  const cuenta = await importSrc('fenix/copia_cuenta.js');
  const hdr = (e) => { try { return JSON.parse(Buffer.from(e.nexbeat_l, 'base64').toString('utf8')); } catch (x) { return null; } };
  const acc = { v: 1, nexoId: 'nxaaaaaaaa', name: 'A', identity: '{"pub":"x","priv":"y"}', ratchet: null, contacts: [] };
  const L = cc.llaveNueva(), M = cc.llaveNueva();
  const a2 = 'ab'.repeat(32), sal = 'cd'.repeat(16);

  // L1
  let e1 = null; try { e1 = await cc.entradasBS(acc, L, { pin: { s: sal, i: regla.FX_PIN_A2, a2 } }, M); } catch (x) { r.L1_err = String(x && x.message); }
  const h1 = e1 && hdr(e1.entradas);
  ok('L1_sin_L_en_claro', !!h1 && h1.l == null && JSON.stringify(h1).indexOf(L) < 0, h1 ? Object.keys(h1).join(',') : 'sin cabecera');
  // L2
  let e2 = null; try { e2 = await cc.entradasBS(acc, L, { pin: { s: sal, i: regla.FX_PIN_ITERS, a2 } }, M); } catch (x) { r.L2_err = String(x && x.message); }
  const h2 = e2 && hdr(e2.entradas);
  ok('L2_pbkdf2_no_sube_pin', !h2 || !(h2.g && h2.g.pin), JSON.stringify(h2 && h2.g && Object.keys(h2.g)));

  // L3: perfil PBKDF2 y una copia vieja en Google (la que subió una versión anterior con ese perfil)
  const vieja = await cc.entradasBS(acc, L, { pin: { s: sal, i: regla.FX_PIN_ITERS, a2 } }, M).catch(() => null);
  bs = vieja ? Object.assign({}, vieja.entradas) : { nexbeat_l: Buffer.from(JSON.stringify({ v: 2, nx: 'nxaaaaaaaa', l: L, n: 0, g: { pin: { s: sal, i: regla.FX_PIN_ITERS, w: {} } } })).toString('base64') };
  const fenix = { pz: { s: sal, i: regla.FX_PIN_ITERS, kp: a2 }, state: null, recovery: null };
  global.bleInterface = { localNexoId: 'nxaaaaaaaa', localDeviceName: 'A', getBLEContacts: () => [], fenix };
  await cuenta.copiaSync();
  const hb3 = bs.nexbeat_l ? hdr(bs) : null;
  ok('L3_borra_lo_viejo_pbkdf2', !hb3 || !(hb3.g && hb3.g.pin), JSON.stringify({ quedan: Object.keys(bs), g: hb3 && hb3.g && Object.keys(hb3.g), i: hb3 && hb3.g && hb3.g.pin && hb3.g.pin.i }));

  // L4: PIN nuevo con Argon2id → sube la copia nueva y no queda nada viejo
  fenix.pz = { s: 'ef'.repeat(16), i: regla.FX_PIN_A2, kdf: 'argon2id', v: 2, kp: '12'.repeat(32) };
  try { global.dispatchEvent(new CustomEvent('nexo:copia:cambio')); } catch (x) {}
  await cuenta.copiaSync();
  const hb4 = bs.nexbeat_l ? hdr(bs) : null;
  ok('L4_pin_nuevo_reescribe', !!hb4 && !!(hb4.g && hb4.g.pin) && hb4.g.pin.i === regla.FX_PIN_A2 && hb4.l == null, JSON.stringify({ quedan: Object.keys(bs), i: hb4 && hb4.g && hb4.g.pin && hb4.g.pin.i, l: !!(hb4 && hb4.l) }));
  r.guardados = guardados.length;

  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXPIN21 ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXPIN21 ' + JSON.stringify({ prueba: 'fenixpin21', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
