// S7b · P-21 decisión D (dueño 13-12, tarjeta APROBADA tal cual por la revisora/coordinador): con el PIN de Fénix de perfil PBKDF2 la copia
// de Google se borra (fenixpin21 L3) y la vía PIN + Google se pierde; el dueño pide que se diga y que se pueda cambiar el PIN (las dos vías
// siempre). Contrato: copiaSync lanza 'nexo:copia:pinviejo' { guardianes } como mucho 1 vez cada 24 h mientras el PIN siga viejo y haya
// Google; copiaEstado().pinViejo lo dice para Ajustes; con el PIN nuevo (Argon2id) se calla y la copia vuelve sola.
//  P1 PIN viejo sin guardianes → aviso con guardianes:false y copiaEstado().pinViejo.
//  P2 otra sincronización en menos de 24 h → sin aviso (no cada minuto).
//  P3 a las 24 h + 1 min → otra vez (hasta cambiarlo).
//  P4 sin Google → ni aviso ni pinViejo (no hay nada que recuperar por esa vía).
//  P5 PIN nuevo Argon2id → sin aviso, pinViejo false y la copia vuelve a Google con g.pin.
//  P6 la tarjeta (fenix_aviso_ui) con el texto aprobado: con guardianes «…con tus guardianes.»; sin ellos «…con el PIN.»; botones
//     «Cambiar PIN» y «Ahora no».
// Uso: node copiapinviejo.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'copiapinviejo' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  let clock = Date.now(); Date.now = () => clock;
  const files = new Map([['nexo_e2e_identity.json', '{"pub":"x","priv":"y"}']]); let bs = {}, google = true; const avisos = [];
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  global.dispatchEvent = (e) => { if (e && e.type === 'nexo:copia:pinviejo') avisos.push(e.detail); return true; };
  global.addEventListener = () => {};
  global.Capacitor = { Plugins: { NexoBLE: {
    loadFromFile: async ({ filename }) => (files.has(filename) ? { exists: true, content: files.get(filename) } : { exists: false }),
    saveToFile: async ({ filename, content }) => { files.set(filename, content); return {}; },
    bsLeer: async () => (google ? { disponible: true, entradas: Object.assign({}, bs) } : { disponible: false }),
    bsGuardar: async ({ entradas, borrar }) => { (borrar || []).forEach((k) => delete bs[k]); Object.assign(bs, entradas || {}); return { ok: true }; },
  } } };
  const regla = await importSrc('fenix/fenix_regla.js');
  const cuenta = await importSrc('fenix/copia_cuenta.js');
  const fenix = { pz: { s: 'cd'.repeat(16), i: regla.FX_PIN_ITERS, kp: 'ab'.repeat(32) }, state: null, recovery: null };
  global.bleInterface = { localNexoId: 'nxaaaaaaaa', localDeviceName: 'A', getBLEContacts: () => [], fenix };
  await cuenta.copiaSync();
  ok('P1_aviso', avisos.length === 1 && avisos[0] && avisos[0].guardianes === false, JSON.stringify(avisos));
  ok('P1_estado', cuenta.copiaEstado().pinViejo === true);
  clock += 3600e3; await cuenta.copiaSync();
  ok('P2_no_repite', avisos.length === 1, 'avisos=' + avisos.length);
  clock += 23 * 3600e3 + 60e3; await cuenta.copiaSync();
  ok('P3_otra_vez_a_las_24h', avisos.length === 2, 'avisos=' + avisos.length);
  // P5 antes que P4 no: P4 con un módulo nuevo no se puede (estado del módulo); se mide con el mismo, sin Google desde aquí
  google = false; clock += 25 * 3600e3;
  // (sin Google el nativo dice disponible:false; la app lo recuerda en esta sesión)
  await cuenta.copiaSync();
  ok('P4_sin_google_sin_aviso', avisos.length === 2 && cuenta.copiaEstado().pinViejo === false, 'avisos=' + avisos.length + ' pv=' + cuenta.copiaEstado().pinViejo);
  r.P5_nota = 'P5 en módulo aparte (sin Google queda recordado en la sesión)';

  // P6: la tarjeta
  let card = null;
  try {
    const { JSDOM } = require('jsdom');
    const dom = new JSDOM('<!doctype html><body></body>');
    global.document = dom.window.document;
    const ui = await importSrc('ui/fenix_aviso_ui.js');
    if (typeof ui.copiaPinViejoAviso !== 'function') throw new Error('falta copiaPinViejoAviso');
    ui.copiaPinViejoAviso({ guardianes: true });
    card = document.body.textContent || '';
    ok('P6_texto_con_guardianes', /Cambia tu PIN de Fénix/.test(card) && /ya no protege la copia de tu cuenta en Google/.test(card) && /Mientras, puedes recuperar tu cuenta con tus guardianes\./.test(card) && /Cambiar PIN/.test(card) && /Ahora no/.test(card), card.slice(0, 200));
    ui.copiaPinViejoAviso({ guardianes: false });
    card = document.body.textContent || '';
    ok('P6_texto_sin_guardianes', /Mientras, si cambias de teléfono no podrás recuperar tu cuenta con el PIN\./.test(card) && !/con tus guardianes/.test(card), card.slice(0, 200));
    ok('P6_una_sola_tarjeta', document.querySelectorAll('#nexo-copia-pinviejo').length === 1);
  } catch (e) { ok('P6_tarjeta', false, String(e && e.message)); }

  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('COPIAPINVIEJO ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('COPIAPINVIEJO ' + JSON.stringify({ prueba: 'copiapinviejo', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
