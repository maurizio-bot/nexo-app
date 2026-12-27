// F-224 (dueño 27-12): pasar la cuenta desde un teléfono que nunca tuvo huella. La app real en tres teléfonos por Bluetooth (A pasa su cuenta a N; B, su
// contacto, confirma en su pantalla); el nativo, su gemelo (paso_contacto_mock.js; las mismas reglas en PasoContactoTest.kt).
//  P1 con el PIN solo no sale nada: ni con el botón ni llamando directo.   P2 el contacto lo ve con el nombre que él le puso; «No»: no pasa nada
//  P3 «Cancelar» quita la pregunta al contacto y gasta el permiso.         P4 un contacto reciente no se puede elegir
//  P5 abusos: contesta otro, falsificada, tocada, de otra petición, vencida, y repetida: nada pasa
//  P6 «Sí»: cuenta atrás con «Cancelar» y la cuenta pasa.                  P7 con huella no se pide contacto, y también sale el aviso con «Cancelar»
// Uso: node pasarcontacto.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), subtle = globalThis.crypto.subtle;
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onMoveDone'], closeOnNoService: true, pace: [15, 15], ioDelay: 5, asymmetric: true, supervisionMs: 3000, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), logs = [];
class DL extends ResourceLoader { fetch(u) { const f = path.join(buildDir, 'dist', decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
async function boot(name, native) {
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().slice(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').slice(0, 250))));
  const win = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(w); w.NEXO_NET_RELAYS = []; w.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; w.HTMLElement.prototype.scrollTo = function () {}; w.confirm = () => true; w.localStorage.setItem('nexo_welcome_done', '1'); w.localStorage.setItem('nexo_display_name', name); } }).window;
  for (let i = 0; i < 150 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(600); return { name, native, win, $: (q) => win.document.querySelector(q) };
}
const click = (p, el) => el && el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
const wait = async (c, s) => { for (let i = 0; i < s * 10; i++) { const v = await c(); if (v) return v; await sleep(100); } return null; };
(async () => {
  const r = { prueba: 'pasarcontacto' }, mal = [], ok = (k, v, i) => { r[k] = !!v; if (!v) mal.push(k + ' ' + String(i === undefined ? '' : JSON.stringify(i)).slice(0, 400)); };
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, opts, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts), nN = new NativePhone('N', 'EE:0E:0E:0E:0E:09', Object.assign({}, opts, { wifi: 'casa' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); }); nN.load(); radio.add(nN); radio.block(nN, nA); radio.block(nN, nB);
  const [A, B, N] = await Promise.all([boot('A', nA), boot('B', nB), boot('N', nN)]);
  A.win.bleInterface.togglePanel(); const add = await wait(() => { const b = A.$('#ble-new-device > div button'); if (!b && !A.win.bleInterface.isScanning) click(A, A.$('#ble-scan-btn')); return b; }, 40); click(A, add);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase(), fA = A.win.bleInterface.fenix, eA = fA.ent, eB = B.win.bleInterface.fenix.ent;
  const lista = () => { fA.tick = () => {}; const st = fA.state = fA.state || { v: 1, ep: 1, t: 1, n: 1, nodes: {}, segs: [], msgs: {} }; st.nodes = st.nodes || {}; if (!st.nodes[idB]) st.nodes[idB] = { idx: 1, ep: 1, via: 'bt', assignedAt: 1 }; return eA.confiables ? eA.confiables().length === 1 : true; }; // B guarda mi cuenta
  ok('listos', await wait(() => lista() && fA._readyDevice(idB) && eB._bundle(idA), 40), [!!fA.state, eA.confiables && eA.confiables().length, fA._readyDevice(idB), !!eB._bundle(idA)]); await sleep(500);
  const qr = () => N.win.NEXO_moveReceive().then((q) => { r.qr = !!q; return q; }), puerta = async () => { const x = A.$('#qr-scan-overlay'); if (x) x.remove(); A.win.dispatchEvent(new A.win.CustomEvent('nexo:ui:settings')); const b = await wait(() => A.$('#nexo-move-send'), 5); click(A, b); await wait(() => A.$('#qr-scan-overlay'), 5); const y = A.$('#qr-scan-overlay'); if (y) y.remove(); return !!y; };
  const vacia = () => !(nA.stats.moveFiles > 0), texto = (p, q) => (p.$(q) || {}).textContent || '', cierraA = async () => { click(A, A.$('.nx-pasar-no')); await sleep(100); const m = A.$('#nexo-move-screen'); if (m) m.remove(); };
  const pasa = (q) => { const x = { fin: null }; x.p = A.win.NEXO_moveSendTo(q).then((v) => { x.fin = v; }); return x; };
  const pideA = async () => { ok('puerta', await puerta()); const x = pasa(codigo); const b = await wait(() => A.$('.nx-pasar-q:not([disabled])'), 5); click(A, b); return x; };
  const codigo = await qr(), dato = codigo.split('|'), directo = () => A.win.Capacitor.Plugins.NexoBLE.moveSend({ ip: dato[1], port: +dato[2], id: dato[3], token: dato[4], key: dato[5] }).then(() => 'mandó', (e) => e && e.code);

  // P1
  nA.huella = 'sin'; await puerta(); let x = pasa(codigo); await sleep(2500);
  ok('P1_pin_solo_no', vacia() && x.fin !== true, { fin: x.fin, archivos: nA.stats.moveFiles }); if (!vacia()) throw new Error('la cuenta salió con el PIN solo');
  ok('P1_directo_no', (await directo()) === 'MOVE_PERMISO' && vacia()); await cierraA();
  // P4
  nA._paso = null; nA.confiaDesde = 86400000; await puerta(); x = pasa(codigo); await wait(() => A.$('.nx-pasar-q'), 5); ok('P4_reciente_no', A.$('.nx-pasar-q') && A.$('.nx-pasar-q').disabled && /2 días/.test(texto(A, '.nx-pasar-q')), texto(A, '#nx-pasar'));
  click(A, A.$('.nx-pasar-q')); await sleep(800); ok('P4_no_sale', !B.$('#nx-pasar-q') && vacia()); await cierraA(); nA.confiaDesde = undefined; nA._paso = null;
  // P2
  x = await pideA(); ok('P2_lo_ve', await wait(() => B.$('.nx-pasar-q-si'), 15), logs.slice(-6)); ok('P2_nombre', /^A quiere pasar su cuenta/.test(texto(B, '#nx-pasar-q .nx-ask-title')), texto(B, '#nx-pasar-q'));
  ok('P2_espera_con_cancelar', /B lo confirme/.test(texto(A, '#nx-pasar')) && A.$('.nx-pasar-no')); click(B, B.$('.nx-pasar-q-no')); ok('P2_no', await wait(() => /B dijo que no/.test(texto(A, '#nx-pasar')), 10) && vacia() && (await directo()) === 'MOVE_PERMISO', texto(A, '#nx-pasar')); await cierraA();
  // P3
  x = await pideA(); await wait(() => B.$('.nx-pasar-q-si'), 15); click(A, A.$('.nx-pasar-no')); ok('P3_se_quita', await wait(() => !B.$('#nx-pasar-q') && /canceló/.test(texto(B, '#nx-pasar-dice')), 10), texto(B, 'body').slice(-200)); await sleep(200); ok('P3_no_pasa', x.fin === false && vacia() && (await directo()) === 'MOVE_PERMISO'); click(B, B.$('#nx-pasar-dice button'));
  // P5: B calla; se le mete a A de todo por la entrada de verdad
  const manda = nB.paso; void manda; const eva = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), b64 = (u) => Buffer.from(u).toString('base64');
  const firmaEva = async (t) => b64(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, eva.privateKey, new TextEncoder().encode(t))), cuerpo = (q) => ['NEXO-FE-PASAR', 1, q.q, q.nx, q.g, q.n, q.h, q.ts].join('|');
  x = await pideA(); await wait(() => B.$('.nx-pasar-q-si'), 15); const pd = nA.paso().pide, bien = { q: 'si', nx: idA, g: idB, n: pd.n, h: pd.h, ts: Date.now() };
  const mete = async (o, firma) => { const m = Object.assign({}, bien, o); if (!m.sig) m.sig = await firma(cuerpo(m)); eA._wins = new Map(); A.win.bleInterface.fenix.handle({ v: 1, type: 'ft', from: idB, r: m }, 'x'); await sleep(200); return /B lo confirme/.test(texto(A, '#nx-pasar')) && vacia() && !!nA.paso().pide && (await A.win.Capacitor.Plugins.NexoBLE.movePaso({ op: 'si', n: m.n, ts: String(m.ts), sig: m.sig })).ok === false; }, deB = (t) => eB._sign(t);
  ok('P5_falsificada', await mete({}, firmaEva)); ok('P5_de_otro', await mete({ g: 'nxcccc3333' }, firmaEva)); ok('P5_otra_peticion', await mete({ n: 'f'.repeat(32) }, deB)); ok('P5_otro_codigo', await mete({ h: 'e'.repeat(64) }, deB));
  ok('P5_un_no_por_si', await mete({ sig: await deB(cuerpo(Object.assign({}, bien, { q: 'no' }))) })); ok('P5_tocada', await mete({ ts: bien.ts + 1, sig: await deB(cuerpo(bien)) }));
  { const mal2 = Object.assign({}, bien, { q: 'no' }); mal2.sig = await firmaEva(cuerpo(mal2)); fA.handle({ v: 1, type: 'ft', from: idB, r: mal2 }, 'x'); await sleep(200); ok('P5_no_falso', /B lo confirme/.test(texto(A, '#nx-pasar'))); } // nadie de fuera puede frenarla
  { const real = nA.paso().ahora; nA.paso().ahora = () => Date.now() + 11 * 60000; const s = await deB(cuerpo(bien)); ok('P5_vencida', (await A.win.Capacitor.Plugins.NexoBLE.movePaso({ op: 'si', n: bien.n, ts: String(bien.ts), sig: s })).ok === false); nA.paso().ahora = real; }
  // P6
  click(B, B.$('.nx-pasar-q-si')); ok('P6_cuenta_atras', await wait(() => /Se van tus contactos/.test(texto(A, '#nx-pasar')) && A.$('.nx-pasar-no'), 10) && vacia(), texto(A, '#nx-pasar')); ok('P6_a_B_se_le_dice', /ya puede seguir/.test(texto(B, '#nx-pasar-dice')));
  click(A, A.$('.nx-pasar-no')); await sleep(300); ok('P6_cancelar_al_final', x.fin === false && (await directo()) === 'MOVE_PERMISO' && vacia());
  const vieja = await deB(cuerpo(bien)); x = await pideA(); const nueva = await wait(() => nA.paso().pide, 5); ok('P5_repetida', (await A.win.Capacitor.Plugins.NexoBLE.movePaso({ op: 'si', n: nueva.n, ts: String(bien.ts), sig: vieja })).ok === false && (await A.win.Capacitor.Plugins.NexoBLE.movePaso({ op: 'si', n: bien.n, ts: String(bien.ts), sig: vieja })).ok === false);
  await cierraA(); click(B, B.$('#nx-pasar-dice button'));
  // P7
  nA.huella = 'lista'; await puerta(); x = pasa(codigo); await sleep(600); ok('P7_con_huella_aviso', /Se van tus contactos/.test(texto(A, '#nx-pasar')) && !A.$('.nx-pasar-q') && vacia()); await cierraA(); ok('P7_cancelar', (await directo()) === 'MOVE_PERMISO' && vacia());
  // P6: y ahora pasa de verdad
  nA.huella = 'sin'; x = await pideA(); await wait(() => B.$('.nx-pasar-q-si'), 15); click(B, B.$('.nx-pasar-q-si')); await wait(() => x.fin !== null, 25); ok('P6_pasa', x.fin === true && nA.stats.moveFiles > 0 && nN.restartWanted, { fin: x.fin, n: nA.stats.moveFiles });
  fin();
  function fin() { r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; console.log('PASARCONTACTO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_pasarcontacto.txt'), logs.join('\n')); process.exit(mal.length ? 1 : 0); }
})().catch((e) => { fs.writeFileSync(path.join(__dirname, 'last_logs_pasarcontacto.txt'), logs.join('\n')); console.log('PASARCONTACTO ' + JSON.stringify({ prueba: 'pasarcontacto', error: String(e && e.stack || e).slice(0, 600), resultado: 'FALLO' })); process.exit(1); });
