// F13a-2 tubería (diseño v2 726c372, APR 06:20 c1–c2 + CONF 06:25 n1–n4), lado JS. El nativo tiene sus pruebas en BigTailTest.kt.
//  T1  c1: tope = 2048 registros (1 GB); uno más ya no va por tubería (va en serie como siempre).
//  T2  la oferta sellada: largo = size + registros·33, registros = ceil(size/512 K) (mín. 1), corrida de 128 bits al azar y distinta cada vez.
//  T3  n1: el receptor solo arma la tubería desde la meta E2E y la rechaza si largo/registros no cuadran o la corrida es corta.
//  T4  c2: con un par viejo (sin bp en el kx) o sin bigSetH en el nativo: en serie (pipeWith false); el kx solo anuncia bp si puede.
//  T5  'gq' con ms:1 y sin la oferta sellada → «sin oferta» (no abre canal); sin ms (build vieja) → como antes.
//  T6  'gq' con tubería: el largo del aviso distinto del sellado → «tamaño»; igual → el nativo recibe pipe {key,len,recs,run}.
//  T7  todos los registros y falta el h → «falta h», «incompleto», sin canal; onBigDone con esperaH → «incompleto», nunca 'got'.
//  T8  emisor: «falta h» = entregado (el h va por 'bh'); «sin oferta» = espera y reintenta (no falla).
//  T9  'bh': solo del emisor, solo archivo de tubería, el primer h gana; mensaje propio o sin bp → nada; siempre al nativo (bigSetH).
//      F-7b: T8 llama al bf.transfer real (avisos y respuestas 'gn'); el despacho de T9 va de A a B por el camino real (dos teléfonos).
//  T10 abrir un archivo de tubería pasa el largo sellado (el AD lo lleva); uno en serie no.
//  T11 F-7c: un grande de GRUPO tampoco se recibe a ciegas: el h de su mensaje, en el chat del grupo, pasa al nativo; con ms:1 no se
//      contesta «sin oferta»; solo vale el mensaje de quien lo sirve: ni el de otro con el mismo id, ni uno mío, ni el de otro grupo.
// Uso: node bigtuberia.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
const fs = require('fs'), path = require('path');

const calls = [];
const plugin = {
  addListener() {}, l2Info: () => Promise.resolve({ ok: true }), loadFromFile: () => Promise.resolve({}), saveToFile: () => Promise.resolve({}),
  bigServe: (a) => { calls.push(['bigServe', a]); return Promise.resolve(plugin._serveRes || { port: 4000, have: 0 }); },
  bigSetH: (a) => { calls.push(['bigSetH', a]); return Promise.resolve({ ok: true }); },
  bigBegin: () => Promise.resolve({ ok: true }),
};
global.window = { Capacitor: { Plugins: { NexoBLE: plugin } }, crypto: globalThis.crypto, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
global.CustomEvent = global.CustomEvent || function CustomEvent(n, o) { this.type = n; this.detail = o && o.detail; };
try { if (!global.localStorage) global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; } catch (e) {}

const NX = 'nxaaaaaaaa', KEY = 'ab'.repeat(32), H = 'cd'.repeat(32);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// T9: dos teléfonos de la build (jsdom + native_mock) emparejados por Bluetooth
async function despachoReal() {
  const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
  const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
  const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
  const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, wifi: null };
  class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
  const boot = async (name, native) => {
    native.listeners = new Map();
    const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
      url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
      beforeParse(win) { win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
    });
    const win = dom.window;
    for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await espera(100);
    await espera(800);
    return win;
  };
  const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch (e) {} await espera(250); } return false; };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const wA = await boot('A', nA), wB = await boot('B', nB);
  const idA = wA.bleInterface.localNexoId.toLowerCase(), idB = wB.bleInterface.localNexoId.toLowerCase();
  wA.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) {
    await espera(100);
    const row = Array.from(wA.document.querySelectorAll('#ble-new-device > div')).find((x) => (x.querySelector('span') || {}).textContent === 'B');
    add = row && row.querySelector('button');
    if (!add && !wA.bleInterface.isScanning) click(wA, wA.document.getElementById('ble-scan-btn'));
  }
  click(wA, add); await espera(2000); wA.bleInterface.togglePanel();
  if (!add) return { ok: false, error: 'no empareja' };
  const conoce = await waitFor(async () => (wB.vaultLoadContacts() || []).some((c) => String(c.nexoId || '').toLowerCase() === idA), 20000);
  const setH = [];
  wB.Capacitor.Plugins.NexoBLE.bigSetH = (a) => { setH.push(a); return Promise.resolve({ ok: true }); };
  const idM = 'msg' + Date.now() + 'bhprueba';
  await wA.bleInterface.sendChatMessage(idB, JSON.stringify({ type: 'nexo_act', act: 'bh', id: idM, h: H }), 'act_' + Date.now()).catch(() => {});
  const llego = await waitFor(() => setH.length > 0, 20000);
  const a = setH[0] || {};
  const visible = (await wB.vaultLoadMessages(idA).catch(() => [])).some((m) => /nexo_act|"bh"/.test(String(m.content || m.text || '')));
  try { wA.close(); wB.close(); } catch (e) {}
  return { ok: conoce && llego && a.id === idM && a.h === H && a.from === idA && !visible, conoce, llego, a, visible };
}

(async () => {
  const r = { prueba: 'bigtuberia' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const P = await importSrc('ui/big_pipe.js');
  const B = await importSrc('ui/big_file.js');
  const RX = await importSrc('ui/big_pipe_rx.js');
  const R = 512 * 1024, MAX = 1024 * 1024 * 1024;

  // T1 / T2
  const o = P.bigPipeOffer(MAX), o2 = P.bigPipeOffer(MAX);
  ok('T1_tope_2048_registros', !!o && o.recs === 2048 && P.bigPipeOffer(MAX + 1) === null);
  ok('T2_largo_y_registros', P.bigEncLen(0) === 33 && P.bigRecs(0) === 1 && P.bigEncLen(R) === R + 33 && P.bigEncLen(R + 1) === R + 1 + 66 && o.len === MAX + 2048 * 33);
  ok('T2_corrida_128_bits_al_azar', /^[0-9a-f]{32}$/.test(o.run) && o.run !== o2.run && o.bp === 1 && o.hf === 1);
  // T3
  const big = Object.assign({ id: 'msg1', size: 3 * R, key: KEY }, P.bigPipeOffer(3 * R));
  const a = P.bigPipeArgs(big);
  ok('T3_args_de_la_meta', !!a && a.key === KEY && a.len === 3 * R + 99 && a.recs === 3 && a.run === big.run);
  ok('T3_rechaza_lo_que_no_cuadra', P.bigPipeArgs(Object.assign({}, big, { len: big.len + 1 })) === null && P.bigPipeArgs(Object.assign({}, big, { recs: 4 })) === null &&
    P.bigPipeArgs(Object.assign({}, big, { run: 'ab' })) === null && P.bigPipeArgs(Object.assign({}, big, { bp: 0 })) === null && P.bigPipeArgs(null) === null);

  // T4
  const sent = [];
  const ble = { localNexoId: 'nxbbbbbbbb', _contactKey: () => 'A'.repeat(88), _macToNexoId: new Map(), _bleReadyFor: () => null, lan: { canReach: () => true },
    _sendMessageNative: (dev, s) => { sent.push({ dev, p: JSON.parse(s) }); return Promise.resolve(); } };
  const bf = new B.BigFiles(ble); bf.peers.add(NX);
  ok('T4_par_viejo_en_serie', bf.pipeWith(NX) === false);
  bf.markPipe(NX, true);
  ok('T4_par_nuevo_tuberia', bf.pipeWith(NX) === true);
  const sinSetH = plugin.bigSetH; delete plugin.bigSetH;
  ok('T4_nativo_viejo_en_serie', bf.pipeWith(NX) === false && bf.pipeOk() === false);
  plugin.bigSetH = sinSetH;
  const keysSrc = fs.readFileSync(path.join(__dirname, '../../src/ui/ble_keys.js'), 'utf8');
  ok('T4_kx_anuncia_bp_solo_si_puede', /pipeOk\(\)\) pkt\.bp = 1/.test(keysSrc));
  const sendSrc = fs.readFileSync(path.join(__dirname, '../../src/ui/send.js'), 'utf8');
  ok('T4_envio_elige_por_par', /!inGroup && typeof bigs\.pipeWith === 'function' && bigs\.pipeWith\(contactId\) \? bigPipeOffer\(file\.size\) : null/.test(sendSrc));

  const gq = (id, extra) => Object.assign({ type: 'gq', id: id, size: big.len, via: 'lan', from: NX }, extra || {});
  const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 3000)) { if (fn()) return true; await espera(10); } return false; }; // espera al hecho, no a un tiempo fijo
  const nuevo = async (fn) => { const n0 = sent.length; fn(); await hasta(() => sent.length > n0); };
  const ultimo = () => sent[sent.length - 1] && sent[sent.length - 1].p;
  // T5
  bf._ofertaDe = () => Promise.resolve(null);
  calls.length = 0; await nuevo(() => bf.handle(gq('m5', { ms: 1 }), 'lan:' + NX));
  ok('T5_sin_oferta_no_abre_canal', ultimo().type === 'gn' && ultimo().why === 'sin oferta' && !calls.some((c) => c[0] === 'bigServe'), JSON.stringify(ultimo()));
  calls.length = 0; await nuevo(() => bf.handle(gq('m5b'), 'lan:' + NX));
  ok('T5_build_vieja_como_antes', calls.some((c) => c[0] === 'bigServe' && !c[1].pipe && !c[1].sha) && ultimo().type === 'ga');
  bf._done({ id: 'm5b', dir: 'in', ok: false, error: 'prueba' }); // F-7a: cerrar m5b («receiving»); si no, lo siguiente del mismo par da «ocupado»
  // T6
  bf._ofertaDe = () => Promise.resolve(big);
  calls.length = 0; await nuevo(() => bf.handle(gq('m6', { ms: 1, size: big.len + 33 }), 'lan:' + NX));
  ok('T6_largo_distinto_rechaza', ultimo().type === 'gn' && ultimo().why === 'tamaño' && !calls.some((c) => c[0] === 'bigServe'));
  calls.length = 0; await nuevo(() => bf.handle(gq('m6b', { ms: 1 }), 'lan:' + NX));
  const sv = calls.find((c) => c[0] === 'bigServe');
  ok('T6_nativo_recibe_tuberia_sellada', !!sv && sv[1].pipe && sv[1].pipe.key === KEY && sv[1].pipe.len === big.len && sv[1].pipe.recs === 3 && sv[1].pipe.run === big.run && !sv[1].sha && ultimo().type === 'ga');
  bf._done({ id: 'm6b', dir: 'in', ok: false, error: 'prueba' }); // F-7a: idem m6b antes de T7
  // T7
  plugin._serveRes = { falta: 'h', have: 0 };
  await nuevo(() => bf.handle(gq('m7', { ms: 1 }), 'lan:' + NX));
  ok('T7_falta_h_sin_canal', ultimo().type === 'gn' && ultimo().why === 'falta h' && (bf.st.m7 || {}).state === 'incompleto');
  plugin._serveRes = null;
  bf._done({ id: 'm8', dir: 'in', ok: true, esperaH: true });
  ok('T7_esperaH_incompleto_nunca_got', (bf.st.m8 || {}).state === 'incompleto' && bf.saved.m8 !== 'got');
  bf._done({ id: 'm8', dir: 'in', ok: true });
  ok('T7_con_h_ya_es_got', bf.saved.m8 === 'got');

  // T8 (emisor, F-7b: por conducta, con bf.transfer real): «falta h» = entregado; «sin oferta» = espera y reintenta solo;
  // 1-a-1 pide la oferta sellada (ms:1) y un grande de grupo no (F-7a), también por Wi-Fi Direct.
  const aviso = (id) => sent.filter((x) => x.p.type === 'gq' && x.p.id === id);
  const gnA = (id, why) => bf.handle({ type: 'gn', id: id, why: why, v: 1, from: NX }, 'lan:' + NX);
  plugin.bigStatus = () => Promise.resolve({ have: true, bytes: 4096 });
  const fin = (pr) => pr.then(() => 'ok', (e) => 'error:' + ((e && e.code) || (e && e.message)));
  const e1 = fin(bf.transfer(NX, 'o1')); await hasta(() => aviso('o1').length > 0);
  gnA('o1', 'falta h');
  const e1r = await Promise.race([e1, espera(3000).then(() => 'colgado')]);
  ok('T8_falta_h_es_entregado', e1r === 'ok' && (bf.st.o1 || {}).state === 'done' && bf.saved.o1 === 'sent' && (aviso('o1')[0] || { p: {} }).p.ms === 1, e1r + ' ' + JSON.stringify(bf.st.o1));
  global.window.NEXO_BIG_WAIT_MS = 60;
  const e2 = fin(bf.transfer(NX, 'o2')); await hasta(() => aviso('o2').length > 0);
  gnA('o2', 'sin oferta');
  const e2r = await Promise.race([e2, espera(3000).then(() => 'colgado')]);
  const esperando = (bf.st.o2 || {}).state === 'waitwifi';
  await hasta(() => aviso('o2').length >= 2); // el reloj de espera vuelve a mandar el aviso solo
  const reintentos = aviso('o2').length;
  gnA('o2', 'falta h'); await hasta(() => (bf.st.o2 || {}).state === 'done');
  ok('T8_sin_oferta_espera_y_reintenta', e2r === 'error:BIG_NO_OFFER' && esperando && reintentos >= 2 && (bf.st.o2 || {}).state === 'done', e2r + ' avisos=' + reintentos + ' ' + JSON.stringify(bf.st.o2));
  delete global.window.NEXO_BIG_WAIT_MS;
  // F-7a: un grande de GRUPO nunca lleva ms:1 (su oferta no va sellada en el 1-a-1): marca en memoria o meta persistida de group_sync
  bf._grp = { o3: 'g1' };
  const e3 = fin(bf.transfer(NX, 'o3')); await hasta(() => aviso('o3').length > 0);
  const sinMs = !!aviso('o3')[0] && !('ms' in aviso('o3')[0].p);
  gnA('o3', 'falta h'); await e3;
  const wdCalls = [];
  ble.wifiDirect = { canReach: () => true, sendBig: (dev, id, bytes, grp) => { wdCalls.push({ id, grp }); return Promise.reject(Object.assign(new Error('falta h'), { code: 'WDP_FALTA_H' })); } };
  ble._bleReadyFor = () => 'BB:01'; ble.lan.canReach = () => false; // solo Wi-Fi Direct (se negocia por el BT directo)
  bf._grp.o4 = 'g1';
  const e4 = await fin(bf.transfer(NX, 'o4')), e5 = await fin(bf.transfer(NX, 'o5'));
  ok('T8_grupo_sin_ms', sinMs && B.bigEsDeGrupo({ ble: { groups: { st: { gy: { g: 'g1', m: {} } } } } }, 'gy') === true && B.bigEsDeGrupo({ ble: { groups: { st: {} } } }, 'gz') === false &&
    e4 === 'ok' && e5 === 'ok' && wdCalls.length === 2 && wdCalls[0].grp === true && wdCalls[1].grp === false && (bf.st.o4 || {}).state === 'done', JSON.stringify({ sinMs, e4, e5, wdCalls }));
  delete ble.wifiDirect; ble.lan.canReach = () => true; ble._bleReadyFor = () => null;

  // T11
  {
    const oferta0 = bf._ofertaDe; delete bf._ofertaDe; delete plugin._serveRes;
    const OTRO = 'nxcccccccc', msg = (id, de, h, own) => ({ msgId: id, senderNexoId: de, _own: !!own, content: JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: 'big', meta: { big: { id, size: big.len, key: KEY, from: de, h } } }) });
    const chats = { grgrupo001: [msg('gm1.' + NX, NX, H), msg('gm1', OTRO, 'ee'.repeat(32)), msg('gm2', OTRO, H), msg('gm3', 'nxbbbbbbbb', H, true)], grajeno001: [msg('gm4', OTRO, H)] };
    global.window.vaultLoadMessages = (c) => Promise.resolve(chats[c] || []);
    ble.groups = { list: { grgrupo001: { id: 'grgrupo001', members: [NX, OTRO, 'nxbbbbbbbb'] }, grajeno001: { id: 'grajeno001', members: [OTRO, 'nxbbbbbbbb'] } } };
    global.window.bleInterface = ble;
    const pide = async (id, extra) => { calls.length = 0; await nuevo(() => bf.handle(gq(id, extra), 'lan:' + NX)); const c = calls.find((x) => x[0] === 'bigServe'); bf._done({ id, dir: 'in', ok: false, error: 'prueba' }); return { sha: c && c[1].sha, pipe: c && c[1].pipe, r: ultimo() }; };
    const p1 = await pide('gm1'), p1m = await pide('gm1', { ms: 1 }), p2 = await pide('gm2'), p3 = await pide('gm3'), p4 = await pide('gm4');
    ok('T11_grupo_con_su_h', p1.sha === H && !p1.pipe, JSON.stringify(p1));
    ok('T11_grupo_con_ms_no_es_sin_oferta', p1m.r.type === 'ga' && p1m.sha === H, JSON.stringify(p1m));
    ok('T11_el_h_de_otro_no_vale', !p2.sha, JSON.stringify(p2));
    ok('T11_mio_o_de_otro_grupo_no', !p3.sha && !p4.sha, JSON.stringify([p3, p4]));
    delete global.window.vaultLoadMessages; delete global.window.bleInterface; delete ble.groups; bf._ofertaDe = oferta0;
  }

  // T9
  const saves = []; calls.length = 0;
  const d = (resp) => ({ lookup: () => Promise.resolve(resp), save: (f, i, pch) => { saves.push(pch); return Promise.resolve(); }, plugin: plugin });
  const r1 = await RX.bigOnActH(NX, { act: 'bh', id: 'msg1', h: H }, d({ big: big, own: false }));
  ok('T9_guarda_y_pasa_al_nativo', r1 === 'guardado' && saves[0].metaMerge.big.h === H && saves[0].metaMerge.big.run === big.run && calls.some((c) => c[0] === 'bigSetH' && c[1].h === H && c[1].from === NX));
  saves.length = 0;
  const r2 = await RX.bigOnActH(NX, { act: 'bh', id: 'msg1', h: 'ef'.repeat(32) }, d({ big: Object.assign({}, big, { h: H }), own: false }));
  const r3 = await RX.bigOnActH(NX, { act: 'bh', id: 'msg1', h: H }, d({ big: big, own: true }));
  const r4 = await RX.bigOnActH(NX, { act: 'bh', id: 'msg1', h: H }, d({ big: { id: 'msg1', key: KEY }, own: false }));
  const r5 = await RX.bigOnActH(NX, { act: 'bh', id: 'msg1', h: 'no-hex' }, d({ big: big, own: false }));
  ok('T9_primero_gana_propio_y_serie_nada', r2 === 'ya tenía h' && r3 === 'propio' && r4 === 'no es de tubería' && r5 === 'no válido' && saves.length === 0);
  calls.length = 0;
  const r6 = await RX.bigOnActH(NX, { act: 'bh', id: 'msg9', h: H }, d(null));
  ok('T9_antes_de_la_oferta_lo_guarda_el_nativo', r6 === 'sin oferta aún' && calls.some((c) => c[0] === 'bigSetH' && c[1].id === 'msg9'));

  // T10
  const opens = []; plugin.bigOpen = (x) => { opens.push(x); return Promise.resolve({ opened: true }); };
  await bf.open('msg1', KEY, 'a.bin', 'application/octet-stream', big.len); await bf.open('msg2', KEY, 'b.bin', 'application/octet-stream', 0);
  ok('T10_abrir_con_largo_sellado', opens[0].len === big.len && !('len' in opens[1]) &&
    /b\.open\(id, big\.key, name, mime, big\.bp === 1 \? big\.len : 0\)/.test(fs.readFileSync(path.join(__dirname, '../../src/ui/file_card.js'), 'utf8')));


  // T9 despacho (F-7b, por conducta): A manda la acción 'bh' por el camino real (E2E por Bluetooth); en B entra por
  // main_chats → _applyChatAction → bigOnActH y llega al nativo (bigSetH) con el emisor autenticado; no se muestra en el chat.
  const d9 = await despachoReal();
  ok('T9_despacho_en_acciones', d9.ok === true, JSON.stringify(d9));
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('BIGTUBERIA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('BIGTUBERIA ' + JSON.stringify({ prueba: 'bigtuberia', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
