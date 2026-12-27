// Dueño 27-12: al recuperar la cuenta en otro teléfono, la del teléfono de antes se cierra. Reglas de verdad (FenixEntorno, claves P-256) y la
// pantalla de verdad (cuenta_cerrada.js en jsdom); de mentira, el disco y el Keystore.
//  C1 con las confirmaciones que pide su lista: se cierra, tapa todo, no sale nada, y al abrir otra vez sigue cerrada; nada se borra
//  C2 desde fuera no se puede: pocas, falsas, de quien no está en la lista, con una lista ajena o para otra llave → abierta
//  C3 «No fui yo» antes: esas confirmaciones ya no la cierran; una recuperación nueva, sí
//  C4 cerrada, solo la abre la huella de siempre (nueva o quitada: no; el PIN, tampoco por otro camino); quien nunca tuvo huella, con el PIN
//  C5 el «sí, soy yo» de este teléfono la cierra con una confirmación;  C6 el teléfono nuevo nunca se cierra y avisa al de antes por internet
//  C7 la primera copia traía poca fe y la segunda, toda: se cierra;  C8 sin poder leer lo guardado, no se destapa
// Uso: node cuentacerrada.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { JSDOM } = require('jsdom');
const subtle = globalThis.crypto.subtle, b64 = (u) => Buffer.from(u).toString('base64'), hex = () => Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(16))).toString('hex');
async function phone() {
  const dh = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), sg = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { ik: b64(new Uint8Array(await subtle.exportKey('raw', dh.publicKey))), sk: b64(new Uint8Array(await subtle.exportKey('raw', sg.publicKey))),
    sign: async (x) => b64(new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, sg.privateKey, new TextEncoder().encode(x)))) };
}
(async () => {
  const r = { prueba: 'cuentacerrada' }, mal = [], ok = (k, v, i) => { r[k] = !!v || { MAL: i === undefined ? false : i }; if (!v) mal.push(k); };
  const dom = new JSDOM('<body><div id="app">chats</div></body>', { url: 'https://a.nexo.test/' });
  global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage; global.MutationObserver = dom.window.MutationObserver; global.CustomEvent = dom.window.CustomEvent;
  Object.defineProperty(window, 'crypto', { value: globalThis.crypto, configurable: true });
  const disco = {}; let borra = 0, roto = false;
  window.Capacitor = global.Capacitor = { Plugins: { NexoBLE: { loadFromFile: async ({ filename }) => { if (roto) throw new Error('disco'); return filename in disco ? { exists: true, content: disco[filename] } : { exists: false }; }, saveToFile: async (o) => { disco[o.filename] = o.content; return {}; }, deleteFile: async () => { borra++; return {}; } } } };
  let pregunta = 0; window.confirm = () => { pregunta++; return false; }; window.alert = () => {};
  const cl = console.log; console.log = () => {}; console.warn = () => {};
  const FE = await importSrc('fenix/fenix_entorno.js'), UI = await importSrc('ui/cuenta_cerrada.js').catch(() => null), BL = await importSrc('ui/bloqueo.js');
  const Y = 'nxaaaaaaa1', G = ['nxgggggg01', 'nxgggggg02', 'nxgggggg03', 'nxgggggg04', 'nxgggggg05'], viejo = await phone(), nuevo = await phone(), otro = await phone(), GK = []; for (let i = 0; i < 5; i++) GK.push(await phone());
  if (UI) UI.initCuentaCerrada();
  const tapada = () => !!document.getElementById('nexo-cerrada'), sale = () => BL.puedeSalir(G[0], 'msg1'), espera = (ms) => new Promise((s) => setTimeout(s, ms || 40));
  const T = 4; // 4 de los 5 son de mi lista (hacen falta los 4: fxRule); el quinto es contacto mío, no guardián
  const red = [];
  const tel = (quien, opts) => {
    const o = opts || {}, list = G.map((g, i) => ({ nexoId: g, publicKey: GK[i].ik }));
    const ble = { localNexoId: Y, getBLEContacts: () => list, _sendMessageNative: async () => {}, net: { online: () => true, sendFenix: async (a, b, k) => { red.push({ a, b, k }); } } };
    const e = new FE.FenixEntorno(ble, { cfg: { t: T }, state: { nodes: {} }, _readyDevice: () => null });
    e.signer = quien; e.keys = (nx) => { const i = G.indexOf(nx); return i < 0 ? null : { ik: GK[i].ik, sk: GK[i].sk }; };
    e.pide = []; e.h = o.huella || 'lista';
    e.vkApi = { key: async () => ({ pub: otro.sk }), sign: async (x, ti, solo) => { e.pide.push(solo ? 'huella' : 'pin'); return solo && e.h !== 'lista' ? { ok: false, huella: e.h } : { ok: true, sig: await otro.sign(x) }; } };
    ble.fenix = { ent: e }; window.bleInterface = ble; return e;
  };
  const da = async (n, i, o) => FE.feAttest((o && o.firma) || GK[i].sign, { nx: Y, ep: 1, n, oldIk: viejo.ik, nwIk: (o && o.nw || nuevo).ik, nwSk: (o && o.nw || nuevo).sk, g: G[i], ts: (o && o.ts) || Date.now(), ev: ['nm'] });
  const lista = (quien) => FE.feRoster(quien.sign, Y, viejo.ik, [0, 1, 2, 3].map((i) => [G[i], GK[i].sk]), Date.now() - 1000);
  const reg = async (n, att, o) => FE.feBuildRecord(nuevo.sign, { nx: Y, ep: 1, ts: Date.now(), n, old: { ik: viejo.ik, sk: viejo.sk }, nw: { ik: nuevo.ik, sk: nuevo.sk }, t: 1, att, ros: (o && o.ros) || await lista(viejo) });
  const limpia = () => { Object.keys(disco).forEach((k) => delete disco[k]); localStorage.clear(); const x = document.getElementById('nexo-cerrada'); if (x) x.remove(); pregunta = 0; };
  const cerr = (e) => (typeof e.cerrada === 'function' ? !!e.cerrada() : false);
  const fe = async (n, is, o) => { const l = []; for (const i of is) l.push(await da(n, i, o)); return l; };

  // C1
  let e = tel(viejo); await e.init(); let n = hex(); const bueno = await reg(n, await fe(n, [0, 1, 2, 3]));
  ok('C1_antes_abierta', !tapada() && sale());
  r.C1_dice = await e.onRecord(bueno, 'net:' + Y); await espera(); ok('C1_cierra', cerr(e) && tapada() && !sale(), r.C1_dice); ok('C1_sin_pregunta', pregunta === 0); ok('C1_nada_se_borra', borra === 0);
  const hoja = document.createElement('div'); document.body.appendChild(hoja); await espera(); ok('C1_tapa_arriba', document.body.lastElementChild.id === 'nexo-cerrada'); hoja.remove();
  const cerradaEnDisco = Object.assign({}, disco); { const x = document.getElementById('nexo-cerrada'); if (x) x.remove(); }
  if (UI) UI.initCuentaCerrada(); ok('C1_al_abrir_ya_tapa', tapada()); e = tel(viejo); await e.init(); await espera(); ok('C1_reinicio', cerr(e) && tapada() && !sale());
  // C8
  roto = true; { const x = document.getElementById('nexo-cerrada'); if (x) x.remove(); } if (UI) UI.initCuentaCerrada(); e = tel(viejo); const listo = e.init(); await Promise.race([listo, espera(300)]); ok('C8_sin_leer_sigue', tapada() && !sale()); roto = false;
  // C4
  const abre = async (huella, por) => { limpia(); Object.assign(disco, cerradaEnDisco); const x = tel(viejo, { huella }); await x.init(); await espera(); if (!cerr(x)) return 'no estaba cerrada'; const k = x.cerrada(); red.length = 0;
    if (por) await x.veto(k); else { document.querySelector('.nx-cc-no').click(); } await espera(120); return { abierta: !cerr(x) && !tapada() && sale(), pide: x.pide.join(), dice: ((document.querySelector('.nx-cc-dice') || {}).textContent || ''), veto: red.some((y) => y.b.k === 'fv') || x.out.length > 0 }; };
  if (UI) {
    let a = await abre('lista'); ok('C4_huella_abre', a.abierta && a.pide === 'huella' && a.veto, a);
    a = await abre('espera'); ok('C4_nueva_no', a.abierta === false && a.pide === 'huella' && /3 días/.test(a.dice) && !a.veto, a);
    a = await abre('quitada'); ok('C4_quitada_no', a.abierta === false && a.pide === 'huella' && !a.veto, a);
    a = await abre('espera', true); ok('C4_por_otro_camino_no', a.abierta === false && a.pide === 'huella' && !a.veto, a);
    a = await abre('sin'); ok('C4_nunca_tuvo_pin', a.abierta && a.pide === 'huella,pin', a);
  } else mal.push('C4_no_hay_pantalla');
  // C2
  const nada = async (k, rec) => { limpia(); const x = tel(viejo); await x.init(); const d = await x.onRecord(rec, 'net:' + Y); await espera(); ok('C2_' + k, !cerr(x) && !tapada() && sale() && !localStorage.getItem('nexo_cuenta_cerrada'), d); };
  n = hex(); await nada('una_sola', await reg(n, await fe(n, [0]))); await nada('repetida', await reg(n, [].concat(await fe(n, [0]), await fe(n, [0]), await fe(n, [0]))));
  n = hex(); await nada('falta_una', await reg(n, await fe(n, [0, 1, 2]))); await nada('no_es_guardian', await reg(n, await fe(n, [0, 1, 2, 4])));
  n = hex(); await nada('falsas', await reg(n, [].concat(await fe(n, [0]), await fe(n, [1, 2, 3], { firma: nuevo.sign }))));
  n = hex(); await nada('lista_ajena', await reg(n, await fe(n, [0, 4]), { ros: await FE.feRoster(nuevo.sign, Y, viejo.ik, [[G[0], GK[0].sk]], Date.now() - 1000) }));
  n = hex(); await nada('para_otra_llave', await reg(n, await fe(n, [0, 1, 2, 3], { nw: otro })));
  n = hex(); await nada('de_otra_peticion', await reg(n, await fe(hex(), [0, 1, 2, 3]))); { const m = JSON.parse(JSON.stringify(bueno)); m.ts++; await nada('tocado', m); }
  // C3
  limpia(); e = tel(viejo); await e.init(); n = hex(); const f3 = await fe(n, [0, 1, 2, 3], { ts: Date.now() - 5000 }); await e.onClaim({ nx: Y, ep: 1, n, pk: nuevo.ik, nk: nuevo.sk, a: f3[0] }); await espera();
  await e.veto(Object.keys(e.claims)[0]); await e.onRecord(await reg(n, f3), 'net:' + Y); await espera(); ok('C3_ya_dijo_no', !cerr(e) && !tapada());
  await espera(20); n = hex(); const n3 = await reg(n, await fe(n, [0, 1, 2, 3])); r.C3_dice = await e.onRecord(n3, 'net:' + Y); await espera(); ok('C3_una_nueva_si', cerr(e) && tapada(), r.C3_dice);
  // C5
  limpia(); e = tel(viejo); await e.init(); n = hex(); const f5 = await fe(n, [0]); await e.onClaim({ nx: Y, ep: 1, n, pk: nuevo.ik, nk: nuevo.sk, a: f5[0] }); await espera(); await e.approve(Object.keys(e.claims)[0]); await e.onRecord(await reg(n, f5), 'net:' + Y); await espera(); ok('C5_si_soy_yo', cerr(e) && tapada());
  // C7
  limpia(); e = tel(viejo); await e.init(); n = hex(); const f7 = await fe(n, [0, 1, 2, 3]); await e.onRecord(await reg(n, f7.slice(0, 1)), 'net:' + Y); const antes = cerr(e); await e.onRecord(await reg(n, f7), 'net:' + Y); await espera(); ok('C7_segunda_copia', !antes && cerr(e) && tapada());
  // C6
  limpia(); red.length = 0; e = tel(nuevo); await e.init(); e.mine = bueno; await e.onRecord(bueno, 'net:' + Y); ok('C6_el_nuevo_no', !cerr(e) && !tapada());
  await e.pumpNet(); const alViejo = red.filter((x) => x.a === Y && x.b.k === 'fs'); ok('C6_avisa_al_viejo', alViejo.length === 1 && alViejo[0].k === viejo.ik && alViejo[0].b.p.n === bueno.n, alViejo.length); await e.pumpNet(); ok('C6_una_al_dia', red.filter((x) => x.a === Y).length === 1);
  const REC = await importSrc('fenix/fenix_rec.js'), met = Object.values(REC).find((x) => x && typeof x.onNet === 'function'); let llego = null;
  if (met) { met.onNet.call({ me: () => Y, init: async () => {}, ent: { handle: (p) => { llego = p.type; return true; } } }, { from: Y, k: 'fs', p: bueno }); await espera(); } ok('C6_le_llega', llego === 'fs', String(llego));

  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; cl('CUENTACERRADA ' + JSON.stringify(r)); process.exit(mal.length ? 1 : 0);
})().catch((e) => { process.stdout.write('CUENTACERRADA ' + JSON.stringify({ prueba: 'cuentacerrada', error: String(e && e.stack || e).slice(0, 600), resultado: 'FALLO' }) + '\n'); process.exit(1); });
