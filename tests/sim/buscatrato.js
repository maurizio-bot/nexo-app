// F-165/F-166, de punta a punta y solo la app: A busca a B, ve quién es, le manda la solicitud, B acepta y los dos se tienen con la llave de cada uno. Las
// llaves y firmas de la cuenta son las de la app; el nativo, tests/sim/busca_nativo.js; sin relés: nada puede llegar por el buzón de siempre.
//  T1 por número, con la app a la vista; T2 por correo, con el testigo de Google: sin su llave espera y no se pierde; T3 un testigo de otro correo no agrega y se dice;
//  T4 la app de B detrás; T5 la de B cerrada, y la de A cerrada al llegar el sí; T6 si ahora no se puede aceptar, la solicitud se queda;
//  T7 frenada por la bandeja no se da por recogida; T8 un bloqueado no sale; T9 un contacto con otra llave no se pisa; T10 si ya lo tengo, mi sí sale solo;
//  T11 el número elegido, escrito como lo dé el teléfono, sirve para encontrarme.
// Uso: node buscatrato.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { Red, BuscaNativo } = require('./busca_nativo');
const { importSrc } = require('./srcmod');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), logs = [], abiertas = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { fetch(u) { const f = path.join(buildDir, 'dist', decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
// El plazo solo corta un fallo de verdad: con la máquina cargada, lo que tarda no es rojo
const hasta = async (fn, ms) => { const t0 = Date.now(); for (;;) { let v = 0; try { v = await fn(); } catch (e) {} if (v) return v; if (Date.now() - t0 > Math.max(ms || 0, 45000)) return null; await sleep(40); } };

async function abre(p) { // la app de ese teléfono; el localStorage y las llaves de antes siguen
  p.phone.listeners = new Map(); const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${p.name}] ` + a.map(String).join(' ').slice(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: `https://${p.name.toLowerCase()}.nexo.test/index.html`, runScripts: 'dangerously', resources: new DL(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.NEXO_NET_RELAYS = []; w.NEXO_BUSCA_GENTE_ON = true; w.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(w); if (p.idb) Object.defineProperty(w, 'indexedDB', { configurable: true, value: p.idb });
      Object.entries(p.ls || {}).forEach(([k, v]) => w.localStorage.setItem(k, v)); if (!w.localStorage.getItem('nexo_display_name')) w.localStorage.setItem('nexo_display_name', p.name);
      if (!w.TextEncoder) { w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; } w.WebAssembly = w.WebAssembly || WebAssembly;
      w.Capacitor = { Plugins: { NexoBLE: p.phone.plugin() } }; w.HTMLElement.prototype.scrollTo = function () {}; w.HTMLElement.prototype.scrollIntoView = function () {}; } });
  p.win = dom.window; p.win.addEventListener('error', (e) => logs.push('[' + p.name + '] ERROR ' + e.message)); p.idb = p.win.indexedDB; p.vis = 'visible'; p.toasts = [];
  Object.defineProperty(p.win.document, 'visibilityState', { configurable: true, get: () => p.vis }); Object.defineProperty(p.win.document, 'hidden', { configurable: true, get: () => p.vis === 'hidden' });
  await hasta(() => p.win.NEXO && p.win.NEXO.initialized && p.win.bleInterface && p.win.bleInterface.localNexoId); p.bi = p.win.bleInterface; p.id = p.bi.localNexoId.toUpperCase();
  new p.win.MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => p.toasts.push(n.textContent || '')))).observe(p.win.document.body, { childList: true }); abiertas.push(dom.window); return p;
}
function cierra(p) { p.ls = {}; for (let i = 0; i < p.win.localStorage.length; i++) { const k = p.win.localStorage.key(i); p.ls[k] = p.win.localStorage.getItem(k); } p.phone.listeners = new Map(); try { p.win.close(); } catch (e) {} p.win = p.bi = null; }
function pon(p, vis) { p.vis = vis; p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); }
async function telefono(red, name, i) { const phone = new NativePhone(name, 'AA:AA:AA:AA:AA:' + i, { readsContentFallback: true, retain: ['onPayloadReceived'], pace: [5, 5], ioDelay: 5, noTor: true }); new Radio().add(phone); phone.load();
  const p = { name, phone, n: new BuscaNativo(red, phone) }; p.n.vivo = () => !!p.win && p.vis === 'visible'; return abre(p); }

async function par(op) { // dos teléfonos; B ya puede ser encontrado
  const red = new Red(), n = String(par.n = (par.n || 0) + 1), A = await telefono(red, 'Ana' + n, n + '1'), B = await telefono(red, 'Beto' + n, n + '2'), D = await importSrc('core/busca_datos.js'), mes = new Date().toISOString().slice(0, 7);
  const base = async (clase, v) => ({ [mes]: Buffer.from(await D.buscaBase(clase, v, mes + '-01')).toString('hex') });
  B.n.disco.mio = { correo: 'beto@gmail.com', numero: '+525512345678' }; B.n.disco.ficha = { nombre: 'Beto' + n, fotos: [] };
  B.n.disco.bases = { [op.clase]: await base(op.clase, B.n.disco.mio[op.clase]) }; return { red, A, B };
}
// La llave pública de esa cuenta, como la da su app
async function llave(p) { p.n.disco.busquedas = [{ rid: '00'.repeat(16), clase: 'numero', valor: '1', base: '', hay: [{ n: 1, nombre: 'X', foto: '', pb: Buffer.alloc(32, 7).toString('base64'), pk: '', bol: '' }] }]; p.n.phone.emit('buscaGente', {}); (await hasta(() => $(p, '.nx-bg-manda'))).click(); return (await hasta(() => p.n.pedidos.find((o) => o.que === 'manda'))).k; }
const $ = (p, s) => p.win.document.querySelector(s);
async function manda(A, valor) { // lo que hace la persona: escribe, busca, ve quién es y toca «Enviar solicitud»
  const i = $(A, '#nx-bg-in'); i.value = valor; i.dispatchEvent(new A.win.Event('input', { bubbles: true })); await hasta(() => !$(A, '#nx-bg-ir').disabled); $(A, '#nx-bg-ir').click();
  const m = await hasta(() => $(A, '.nx-bg-manda')); if (!m) return false; m.click(); return !!(await hasta(() => $(A, '.nx-bg-manda').textContent === 'Solicitud enviada', 5000));
}
const pend = (p, q) => p.bi && p.bi.pendingRequests().find((x) => String(x.id).toUpperCase() === q);
const contacto = (p, q) => JSON.parse(p.win.localStorage.getItem('nexo_ble_contacts') || '[]').concat((p.bi.getContacts && p.bi.getContacts()) || []).find((c) => String(c.nexoId || '').toUpperCase() === q);
const acepta = async (p, id) => { const b = await hasta(() => { p.bi.renderRequests(); p.bi.renderContactsList(); return $(p, '.ble-req-accept'); }, 4000); if (b) b.click(); return !!b; };
const seTienen = (A, B) => hasta(() => { const a = contacto(A, B.id), b = contacto(B, A.id); return a && b && a.publicKey && b.publicKey && a.publicKey !== b.publicKey; }, 8000);

(async () => {
  const r = { prueba: 'buscatrato' }, fallos = [], ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + (info === undefined ? '' : ': ' + JSON.stringify(info).slice(0, 700))); };
  const solo = process.env.BUSCA_SOLO, toca = (k) => !solo || solo.split(',').includes(k), casos = {
    async T1() { const { A, B } = await par({ clase: 'numero' }); ok('T1_manda', await manda(A, '55 1234 5678'), A.n.pedidos.map((o) => o.que));
      const s = await hasta(() => pend(B, A.id), 5000); ok('T1_llega', s && s.bc === 'numero' && /Ana/.test(s.name), s); if (!s) return; ok('T1_por_donde', await hasta(() => { B.bi.renderContactsList(); return /por tu número/.test(($(B, '.ble-req-busca') || {}).textContent); }, 3000));
      await acepta(B); ok('T1_se_tienen', await seTienen(A, B), [contacto(A, B.id), contacto(B, A.id)]); ok('T1_recogido', !(await A.n.pide({ que: 'llegadas' })).l.length && !(await B.n.pide({ que: 'llegadas' })).l.length); ok('T1_sin_bandeja', !pend(A, B.id) && !pend(B, A.id)); },
    async T2() { const { red, A, B } = await par({ clase: 'correo' }); red.google.da = false; await manda(A, 'Beto@gmail.com'); await hasta(() => pend(B, A.id), 5000); await acepta(B);
      await hasta(() => A.n.pedidos.some((o) => o.que === 'google'), 5000); await sleep(200); ok('T2_espera', !contacto(A, B.id) && (await A.n.pide({ que: 'llegadas' })).l.length === 1);
      red.google.da = true; pon(A, 'hidden'); pon(A, 'visible'); ok('T2_se_tienen', await seTienen(A, B)); },
    async T3() { const { A, B } = await par({ clase: 'correo' }); B.n.mienteCorreo = 'otro@gmail.com'; await manda(A, 'beto@gmail.com'); await hasta(() => pend(B, A.id), 5000); await acepta(B);
      ok('T3_se_dice', await hasta(() => A.toasts.some((x) => /No se pudo comprobar que este correo sea suyo/.test(x)), 6000), A.toasts); ok('T3_no_agrega', !contacto(A, B.id) && !(await A.n.pide({ que: 'llegadas' })).l.length); },
    async T4() { const { A, B } = await par({ clase: 'numero' }); pon(B, 'hidden'); await manda(A, '5512345678'); ok('T4_aviso', await hasta(() => B.n.avisos.length === 1 && /^pide Ana/.test(B.n.avisos[0]), 5000), B.n.avisos); ok('T4_dormida', !pend(B, A.id));
      pon(A, 'hidden'); pon(B, 'visible'); ok('T4_entra', await hasta(() => pend(B, A.id), 5000)); await acepta(B); ok('T4_aviso_si', await hasta(() => /^acepta Beto/.test(A.n.avisos[0] || ''), 5000)); pon(A, 'visible'); ok('T4_se_tienen', await seTienen(A, B)); },
    async T5() { const { A, B } = await par({ clase: 'numero' }); cierra(B); await manda(A, '5512345678'); ok('T5_aviso', await hasta(() => B.n.avisos.length === 1, 5000)); cierra(A); await abre(B); ok('T5_entra', await hasta(() => pend(B, A.id), 8000)); await acepta(B);
      ok('T5_aviso_si', await hasta(() => A.n.avisos.length === 1, 5000)); await abre(A); ok('T5_se_tienen', await seTienen(A, B)); },
    async T6() { const { A, B } = await par({ clase: 'correo' }); B.n.sinTestigo = true; await manda(A, 'beto@gmail.com'); await hasta(() => pend(B, A.id), 5000); B.toasts.length = 0; await acepta(B);
      ok('T6_se_dice', await hasta(() => B.toasts.some((x) => /no se pudo/i.test(x)), 4000), B.toasts); ok('T6_se_queda', pend(B, A.id) && !contacto(B, A.id)); B.n.sinTestigo = false; await acepta(B); ok('T6_se_tienen', await seTienen(A, B)); },
    async T7() { const { A, B } = await par({ clase: 'numero' }); B.win.NEXO_REQ_FLOOD = { max: 0 }; await manda(A, '5512345678'); await hasta(() => B.n.pedidos.some((o) => o.que === 'llegadas') && B.n.avisos.length, 5000); await sleep(300);
      ok('T7_espera', !pend(B, A.id) && (await B.n.pide({ que: 'llegadas' })).l.length === 1); B.win.NEXO_REQ_FLOOD = null; pon(B, 'hidden'); pon(B, 'visible'); ok('T7_entra', await hasta(() => pend(B, A.id), 5000)); },
    async T8() { const { A, B } = await par({ clase: 'numero' }); B.win.__nexoBlock.set(A.id, true); await manda(A, '5512345678'); ok('T8_recogido', await hasta(async () => B.n.avisos.length && !(await B.n.pide({ que: 'llegadas' })).l.length, 5000)); ok('T8_no_sale', !pend(B, A.id)); },
    async T9() { const { A, B } = await par({ clase: 'numero' }), C = await telefono(new Red(), 'Otra', '99'), k2 = await llave(C); B.bi.addSharedContacts([{ nexoId: A.id, name: 'Ana', publicKey: k2, nt: 1 }], null); ok('T9_puesto', (contacto(B, A.id) || {}).publicKey === k2);
      await manda(A, '5512345678'); ok('T9_recogido', await hasta(async () => B.n.avisos.length && !(await B.n.pide({ que: 'llegadas' })).l.length, 5000)); ok('T9_no_pisa', contacto(B, A.id).publicKey === k2 && !pend(B, A.id)); },
    // Lo que da la hoja del número viene como esté en la SIM: la app lo pone en su forma única, y uno que no se entiende no cuenta como elegido
    async T11() { const { A, B } = await par({ clase: 'numero' }); B.n.disco.mio = {}; B.n.disco.bases = {}; B.n.elige = { numero: '12' }; B.n.por = 'dominio'; B.win.localStorage.removeItem('nexo_busca_bases'); cierra(B); await abre(B);
      const b = await hasta(() => $(B, '#nx-bg-tarjeta .nx-bg-elige')); if (b) b.click(); await sleep(6000); ok('T11_no_se_entiende', !!$(B, '#nx-bg-tarjeta .nx-bg-elige') && !Object.keys(B.n.disco.bases.numero || {}).length, B.n.disco.bases);
      ok('T11_dominio', /solo sirve Gmail/.test(($(B, '#nx-bg-tarjeta .nx-bg-dominio') || {}).textContent)); B.n.por = '';
      B.n.elige = { numero: '55 1234 5678', correo: 'beto@gmail.com' }; const b2 = await hasta(() => $(B, '#nx-bg-tarjeta .nx-bg-elige')); if (b2) b2.click(); ok('T11_bases', await hasta(() => Object.keys(B.n.disco.bases.numero || {}).length === 5)); ok('T11_lo_encuentran', await manda(A, '5512345678')); },
    async T10() { const { A, B } = await par({ clase: 'numero' }); await manda(A, '5512345678'); const s = await hasta(() => pend(B, A.id), 5000); B.bi.addSharedContacts([{ nexoId: A.id, name: 'Ana', publicKey: s.pk, nt: 1 }], null); B.bi.rejectRequest(A.id);
      A.n.disco.busquedas = []; A.n.phone.emit('buscaGente', {}); await hasta(() => !$(A, '.nx-bg-manda')); await manda(A, '5512345678'); ok('T10_solo', await seTienen(A, B)); },
  };
  // De tres en tres: cada uno tiene sus teléfonos
  const van = Object.keys(casos).filter(toca), uno = async () => { for (let k; (k = van.shift());) try { await casos[k](); } catch (e) { fallos.push(k + ' error: ' + String(e && e.stack || e).slice(0, 400)); } }; await Promise.all([uno(), uno(), uno()]);
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLA' : 'OK'; try { fs.writeFileSync(path.join(__dirname, 'last_logs_buscatrato.txt'), logs.join('\n')); } catch (e) {} if (process.env.VER) console.log(logs.filter((l) => new RegExp(process.env.VER, 'i').test(l)).slice(-60).join('\n'));
  console.log('BUSCATRATO ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
