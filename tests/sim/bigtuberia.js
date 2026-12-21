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
//  T10 abrir un archivo de tubería pasa el largo sellado (el AD lo lleva); uno en serie no.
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
  const ultimo = () => sent[sent.length - 1] && sent[sent.length - 1].p;
  // T5
  bf._ofertaDe = () => Promise.resolve(null);
  calls.length = 0; bf.handle(gq('m5', { ms: 1 }), 'lan:' + NX); await espera(20);
  ok('T5_sin_oferta_no_abre_canal', ultimo().type === 'gn' && ultimo().why === 'sin oferta' && !calls.some((c) => c[0] === 'bigServe'), JSON.stringify(ultimo()));
  calls.length = 0; bf.handle(gq('m5b'), 'lan:' + NX); await espera(20);
  ok('T5_build_vieja_como_antes', calls.some((c) => c[0] === 'bigServe' && !c[1].pipe && !c[1].sha) && ultimo().type === 'ga');
  bf._done({ id: 'm5b', dir: 'in', ok: false, error: 'prueba' }); // F-7a: cerrar m5b («receiving»); si no, lo siguiente del mismo par da «ocupado»
  // T6
  bf._ofertaDe = () => Promise.resolve(big);
  calls.length = 0; bf.handle(gq('m6', { ms: 1, size: big.len + 33 }), 'lan:' + NX); await espera(20);
  ok('T6_largo_distinto_rechaza', ultimo().type === 'gn' && ultimo().why === 'tamaño' && !calls.some((c) => c[0] === 'bigServe'));
  calls.length = 0; bf.handle(gq('m6b', { ms: 1 }), 'lan:' + NX); await espera(20);
  const sv = calls.find((c) => c[0] === 'bigServe');
  ok('T6_nativo_recibe_tuberia_sellada', !!sv && sv[1].pipe && sv[1].pipe.key === KEY && sv[1].pipe.len === big.len && sv[1].pipe.recs === 3 && sv[1].pipe.run === big.run && !sv[1].sha && ultimo().type === 'ga');
  bf._done({ id: 'm6b', dir: 'in', ok: false, error: 'prueba' }); // F-7a: idem m6b antes de T7
  // T7
  plugin._serveRes = { falta: 'h', have: 0 };
  bf.handle(gq('m7', { ms: 1 }), 'lan:' + NX); await espera(20);
  ok('T7_falta_h_sin_canal', ultimo().type === 'gn' && ultimo().why === 'falta h' && (bf.st.m7 || {}).state === 'incompleto');
  plugin._serveRes = null;
  bf._done({ id: 'm8', dir: 'in', ok: true, esperaH: true });
  ok('T7_esperaH_incompleto_nunca_got', (bf.st.m8 || {}).state === 'incompleto' && bf.saved.m8 !== 'got');
  bf._done({ id: 'm8', dir: 'in', ok: true });
  ok('T7_con_h_ya_es_got', bf.saved.m8 === 'got');

  // T8 (emisor): «falta h» resuelve, «sin oferta» espera
  const src = fs.readFileSync(path.join(__dirname, '../../src/ui/big_file.js'), 'utf8');
  ok('T8_falta_h_es_entregado', /if \(why === 'falta h'\) \{ resolve\(\); return; \}/.test(src) && /WDP_FALTA_H'\) return;/.test(src));
  ok('T8_sin_oferta_espera_y_reintenta', /e\.code === 'BIG_NO_OFFER'\) \{ self\._esperaWifi\(/.test(src) && /type: 'gq', id: id, size: s\.bytes, via: via \}, grp \? \{\} : \{ ms: 1 \}\)/.test(src));
  // F-7a: un grande de GRUPO nunca lleva ms:1 (su oferta no va sellada en el 1-a-1): marca en memoria o meta persistida de group_sync
  ok('T8_grupo_sin_ms', B.bigEsDeGrupo({ _grp: { gx: 'g1' } }, 'gx') === true && B.bigEsDeGrupo({ ble: { groups: { st: { gy: { g: 'g1', m: {} } } } } }, 'gy') === true && B.bigEsDeGrupo({ ble: { groups: { st: {} } } }, 'gz') === false && /sendBig\(self\._dev\(nx, 'wd'\), id, s\.bytes, grp\)/.test(src));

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
  ok('T9_despacho_en_acciones', /act\.act === 'bh'\) \{ bigOnActH\(senderId, act\)/.test(fs.readFileSync(path.join(__dirname, '../../src/ui/chat_actions.js'), 'utf8')));

  // T10
  const opens = []; plugin.bigOpen = (x) => { opens.push(x); return Promise.resolve({ opened: true }); };
  await bf.open('msg1', KEY, 'a.bin', 'application/octet-stream', big.len); await bf.open('msg2', KEY, 'b.bin', 'application/octet-stream', 0);
  ok('T10_abrir_con_largo_sellado', opens[0].len === big.len && !('len' in opens[1]) &&
    /b\.open\(id, big\.key, name, mime, big\.bp === 1 \? big\.len : 0\)/.test(fs.readFileSync(path.join(__dirname, '../../src/ui/file_card.js'), 'utf8')));

  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('BIGTUBERIA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('BIGTUBERIA ' + JSON.stringify({ prueba: 'bigtuberia', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
