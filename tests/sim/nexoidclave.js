// Seguridad 07-12 (punto 3, aprobado por el dueño): el NEXO ID de una cuenta NUEVA sale de la clave pública de identidad. PRUEBA «ROJA ANTES».
// ANTES _generateNexoId usaba Math.random y la hora: el ID no dependía de la clave (nadie podía comprobar que un ID «es» de una clave) y
// _generateUUID también salía de Math.random.
//  K1 cuenta nueva (sin archivo ni copia): el NEXO ID es 'NX' + 8 base36 de SHA-256('NEXO-ID-v1|' + clave pública) y se guarda;
//  K2 nexoIdMatchesPk: true para su clave, false para otra; un ID viejo (al azar) da false pero NO se rechaza (se sigue usando);
//  K3 cuenta existente: conserva su NEXO ID (no se rehace a partir de la clave);
//  K4 _generateUUID / _generateNexoId sin Math.random (con Math.random fijo salen distintos) y con el formato de siempre.
// Uso: node nexoidclave.js [dir_build]
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { buildDir } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const F = 'nexo_advertising_id.json';
(async () => {
  const r = { prueba: 'nexoidclave' };
  const disk = new Map();
  const plugin = {
    saveToFile(o) { disk.set(o.filename, o.content); return Promise.resolve({ ok: true }); },
    loadFromFile(o) { return Promise.resolve(disk.has(o.filename) ? { exists: true, content: disk.get(o.filename) } : { exists: false, content: '' }); },
    deleteFile(o) { disk.delete(o.filename); return Promise.resolve({}); },
  };
  global.window = { Capacitor: { Plugins: { NexoBLE: plugin } }, crypto: globalThis.crypto, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  global.CustomEvent = global.CustomEvent || class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  global.document = global.document || { addEventListener() {}, getElementById() { return null; }, hidden: false };
  const lsm = new Map(); global.localStorage = { getItem: (k) => (lsm.has(k) ? lsm.get(k) : null), setItem: (k, v) => lsm.set(k, String(v)), removeItem: (k) => lsm.delete(k) };
  const quiet = console.log; console.log = () => {}; console.warn = () => {};
  const E = await import(pathToFileURL(path.join(buildDir, 'src', 'vault/e2e_crypto.js')).href);
  const H = await import(pathToFileURL(path.join(buildDir, 'src', 'ui/ble_helpers.js')).href);
  const ok = {};
  const id = await Promise.race([H._getOrCreateNexoId(), sleep(10000).then(() => 'PENDIENTE')]);
  await E.initE2E();
  const pk = E.e2eMyPublicKey();
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('NEXO-ID-v1|' + pk)));
  let v = 0n; for (let i = 0; i < 6; i++) v = (v << 8n) | BigInt(h[i]);
  const want = 'NX' + (v % (36n ** 8n)).toString(36).toUpperCase().padStart(8, '0');
  await sleep(100);
  let saved = null; try { saved = JSON.parse(disk.get(F)).nexoId; } catch (e) {}
  r.k1 = { id, want, saved };
  ok.K1 = !!pk && id === want && saved === want;
  const m1 = H.nexoIdMatchesPk ? await H.nexoIdMatchesPk(id, pk) : false;
  const m2 = H.nexoIdMatchesPk ? await H.nexoIdMatchesPk('NXAB12CD34', pk) : true;
  ok.K2 = m1 === true && m2 === false;
  // K3: otro arranque con un ID viejo guardado
  disk.set(F, JSON.stringify({ nexoId: 'NXAB12CD34', createdAt: 1 }));
  const H2 = await import(pathToFileURL(path.join(buildDir, 'src', 'ui/ble_helpers.js')).href + '?r=2');
  ok.K3 = (await H2._getOrCreateNexoId()) === 'NXAB12CD34';
  const mr = Math.random; Math.random = () => 0.5;
  const u1 = H._generateUUID(), u2 = H._generateUUID(), n1 = H._generateNexoId(), n2 = H._generateNexoId();
  Math.random = mr;
  r.k4 = { u1, n1 };
  ok.K4 = u1 !== u2 && n1 !== n2 && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(u1) && /^NX[0-9A-Z]{8}$/.test(n1);
  r.ok = ok;
  r.resultado = Object.values(ok).every(Boolean) ? 'OK' : 'FALLO';
  console.log = quiet;
  console.log('NEXOIDCLAVE ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('NEXOIDCLAVE ' + JSON.stringify({ prueba: 'nexoidclave', resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
