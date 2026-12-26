// SEG-M2 parte 1 (regla final del dueño 23-12, en el repo privado): recuperar la cuenta con guardianes a distancia.
//  E  el guardián ESCRIBE el código del teléfono nuevo en la tarjeta real; la app no se lo enseña ni lo lleva en el evento, y no hay botón que
//     lo dé por bueno. E1 aviso «llámale tú»; E2 sin código a la vista; E3 un «sí» sin código (el botón de antes) no entrega nada; E4 un
//     código equivocado no entrega y deja reintentar; E5 el bueno entrega; E6 a la 3.ª mala la petición se cierra y ya ni el bueno vale.
//  F  «No fue él» sigue vivo después de entrar: F1 el guardián lo dice 20 días después y F2 otro contacto lo acepta; F3 pasados 61, no (el guardián pudo ver el aviso hasta 30 días después que él);
//     F4 el aviso sigue saliendo a diario para el guardián que estuvo días sin abrir la app; F5 lleva cuándo se recuperó; F6 el botón dice «No fue Ana» o, sin nombre, «No fue esta persona».
//  V  el teléfono de siempre (Entorno): V1 cerró la pregunta y su «No fui yo» sigue en la lista de avisos; V2 al tocarlo sale el veto.
//  M  un guardián malo no deja fuera al dueño para siempre: M1 su primer «no» frena; M2 al volver con llave nueva se quita la pausa de internet;
//     M3 su segundo «no» ya no frena si otros 2 guardianes de la lista dieron fe EN PERSONA después del primero; M4 sin ellos, sí frena;
//     M5 el «no» de OTRO guardián sí frena; M6 el teléfono rechazado sigue fuera.
//  Lectura en frío: L1 su segundo «no» llega ANTES que el registro nuevo (con él dentro): tampoco frena, y el registro entra después; L2 el teléfono
//     nuevo sigue mandando su registro y su aviso si 2 guardianes más lo confirmaron en persona; L3 el primer «no» me llegó tarde (vale su hora, no la de
//     llegada); L4 el teléfono de siempre deshace: vuelve la pausa; L5 una llave con fe de ANTES del «no» no quita la pausa; L6 la pausa se repasa sola
//     (quien actualiza la app); L7 el ladrón borra lo del guardián: su botón sigue; L8 «No fui yo» sin red sale luego a TODOS; L9 leer tarde el archivo no
//     olvida quién dijo que no ni lo ya decidido; L10 el registro que entra mientras se pide el desbloqueo; L11 lo decidido con la versión de antes;
//     L12 el campo no pierde el foco cuando llega otra petición.
//  Segunda lectura: L13 el ladrón SUSTITUYE la lista que guarda el guardián (también antes de su aviso): el «no» sale con la buena; L14 un registro con
//     `dec` puesto por el ladrón no apaga el «No fui yo»; L15 un segundo intento el mismo día vuelve a tener botón; L16 el «no» repetido con un registro
//     recortado dentro espera al bueno; L17 un «no fui yo» viejo no pone en rojo la recuperación siguiente, y tras un «sí» deja de salir; L18 el «sí»
//     que llega después del registro quita la pausa, y sale por internet a todos.
//  Tercera lectura: L19 un «no fui yo» dado entre la fe de los guardianes y el registro no se pierde aunque llegue después; L20 el «sí» a una petición
//     no calla el «no» a otra; L21 el «no» repetido con razón, en espera, se resuelve ANTES de aceptar la llave (ni un mensaje a ella); L22 otra copia
//     del registro no recupera fe que el veto anuló; L23 en el segundo intento, la lista buena sigue siendo la buena.
//  Cuarta lectura: L24 un guardián con el reloj adelantado no hace perder el «no fui yo»; L25 el «no» en espera de un guardián que el dueño ya quitó no
//     cierra el paso; L26 ni a lo que el teléfono de siempre confirmó con su «sí»; L27 un «no» anterior a ese «sí» no deshace, y el «sí» sale primero.
//  Quinta lectura: L19 ahora deshace (el mismo final que si llega antes); L28 una lista de guardianes alterada por el camino no calla el «no»; L29 un reclamo con
//     la época falsa no gasta el «No fui yo»; L30 con su lista firmada solo cuentan los de la lista; L31 el «sí» posterior rescata lo que frenó un guardián, L32 y un
//     «no» anterior a ese «sí» no frena (uno posterior, sí); L33 «no» y «sí» acaban igual en cualquier orden; L34 el «no» a otra petición no deshace la del «sí»;
//     L35 el «sí» vale solo para la llave que nombra.
//  Sexta lectura: L36 (dueño 23-12) solo confirman los guardianes de la lista firmada: sin lista, nadie; L37 misma petición con otras llaves: el «no»
//     a esas no deshace la del «sí»; L38 registro, «sí» y «no» a otra, en los seis órdenes, mismo final; L39 el «no» a OTRO teléfono no tapa el «sí»; L40 «sí» y «no»
//     de un guardián, mismo final en cualquier orden; L41 un registro aceptado con la versión anterior también sabe quién dejó de ser guardián;
//     L42 la copia repartida lleva la lista de los guardianes de ahora (cuenta nueva, guardián añadido, cuenta de antes); L43 sin leer aún mi llave no se
//     reparte una copia sin lista; L44 conocer la llave de un guardián no abre otra época (los trozos no se juntarían); L45 ni a medio rehacer los pedazos; L46 el
//     único guardián, dado por perdido, vuelve y recibe la copia; L47 la copia que tuvo que salir sin lista se cambia en cuanto se lee mi llave.
// Uso: node escribecodigo.js
'use strict';
const nodeCrypto = require('crypto');
const { JSDOM } = require('jsdom');
const { importSrc } = require('./srcmod');
const subtle = globalThis.crypto.subtle, b64 = (u) => Buffer.from(u).toString('base64'), espera = (ms) => new Promise((r) => setTimeout(r, ms));
const DIA = 86400000;
async function persona(nx) {
  const k = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { nx, pk: b64(await subtle.exportKey('raw', k.publicKey)), firma: async (t) => b64(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, new TextEncoder().encode(t))) };
}
(async () => {
  const lg = console.log; console.log = () => {}; console.warn = () => {};
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://g.nexo.test/', pretendToBeVisual: true }), w = dom.window;
  const eventos = [], realNow = Date.now; let salto = 0; Date.now = () => realNow() + salto;
  global.window = w; global.document = w.document; global.CustomEvent = w.CustomEvent; global.localStorage = w.localStorage;
  Object.defineProperty(w, 'crypto', { value: globalThis.crypto, configurable: true });
  ['nexo:fenix:request', 'nexo:fenix:aviso', 'nexo:fenix:vetoed'].forEach((n) => w.addEventListener(n, (e) => eventos.push({ n, d: e.detail })));
  const ok = {}, info = {};
  const fenixRecMixin = Object.assign({}, (await importSrc('fenix/fenix_rec.js')).fenixRecMixin, (await importSrc('fenix/fenix_pregunta.js')).fenixPreguntaMixin, (await importSrc('fenix/fenix_firma.js')).fenixFirmaMixin), P = await importSrc('fenix/fenix_pure.js'), R = await importSrc('fenix/fenix_regla.js');
  const { FenixAviso } = await importSrc('fenix/fenix_aviso.js'), V = await importSrc('fenix/fenix_rev.js'), FE = await importSrc('fenix/fenix_entorno.js');
  const E2E = await importSrc('vault/e2e_crypto.js'); await E2E.initE2E();
  await importSrc('ui/fenix_aviso_ui.js');

  // ---------- E: la tarjeta real del guardián con el motor real ----------
  const DUENO = 'nxaaaaaaaa', YO = 'nxgggggggg', NUEVO = 'nxcccccccc';
  const PK = b64(await subtle.exportKey('raw', (await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])).publicKey));
  const peticion = async (rid) => {
    const ctl = [], out = [];
    const g = Object.assign({}, fenixRecMixin, { store: { owners: { [DUENO]: { name: 'Ana', ep: 1, n: 2, t: 2, idx: 1, share: 'c2hhcmU=', bh: 'aa', blob: 'x' } } }, cfg: {}, requests: new Map(), ent: null,
      me: () => YO, _contacts: () => [{ nexoId: DUENO, name: 'Ana' }], ble: { net: { sendFenix: async (to, o) => { (o.k === 'rec' ? out : ctl).push(o); } } } });
    w.bleInterface = { fenix: g };
    g._onRecoveryRequest({ k: 'fq', rid, pk: PK, o: DUENO }, NUEVO, 'net:' + NUEVO, { net: true });
    await espera(60);
    const nn = b64(nodeCrypto.randomBytes(16));
    await g._onRecoveryCommitReply({ rid, nn }, NUEVO, 'net:' + NUEVO, { net: true }); await espera(60);
    const fqn = ctl.find((o) => o.k === 'fqn');
    return { g, out, key: rid + ':n', sas: await P.fxSas(fqn.ng, nn, rid, PK, YO) }; // el código, como lo calcula el teléfono nuevo
  };
  const tarjeta = (key) => w.document.querySelector('#nexo-fenix-ask .fenix-req[data-rid="' + key + '"]');
  const escribe = async (key, cod) => { const c = tarjeta(key), i = c && c.querySelector('input.fenix-codigo'), b = c && c.querySelector('.fenix-yes'); if (!i || !b) return false;
    i.value = cod; i.dispatchEvent(new w.Event('input', { bubbles: true })); b.click(); await espera(150); return true; };
  const malo = (s) => String((Number(s) + 1) % 1000000).padStart(6, '0');
  let q = await peticion('e1'), c = tarjeta(q.key), txt = (c && c.textContent) || '';
  ok.E1_llamale_tu = /No confíes en quien te llamó: llámale tú a su número de siempre/.test(txt);
  const ev = JSON.stringify(eventos.filter((e) => e.n === 'nexo:fenix:request').map((e) => e.d));
  ok.E2_no_ensena_el_codigo = !!c && txt.replace(/\s/g, '').indexOf(q.sas) < 0 && ev.indexOf(q.sas) < 0;
  { const b = c && c.querySelector('.fenix-yes'); if (b) b.click(); await espera(100); await q.g.answerRecovery(q.key, DUENO, true).catch(() => {}); await espera(100); }
  ok.E3_boton_sin_codigo_no_entrega = q.out.length === 0;
  q = await peticion('e4');
  const e4 = await escribe(q.key, malo(q.sas)); ok.E4_equivocado_no_entrega_y_reintenta = e4 && q.out.length === 0 && !!tarjeta(q.key) && /no es/i.test(tarjeta(q.key).textContent);
  await escribe(q.key, q.sas.slice(0, 3) + ' ' + q.sas.slice(3)); ok.E5_el_bueno_entrega = q.out.length === 1 && !tarjeta(q.key);
  q = await peticion('e6');
  for (let i = 0; i < 3; i++) await escribe(q.key, malo(q.sas));
  const cerrada = !tarjeta(q.key); await q.g.answerRecovery(q.key, DUENO, q.sas).catch(() => {});
  ok.E6_a_la_tercera_se_cierra = e4 && cerrada && q.out.length === 0;

  // ---------- F: «No fue él» después de entrar ----------
  const D = await persona('nxduenno01'), G = await persona('nxguarda01'), G2 = await persona('nxguarda02'), G3 = await persona('nxguarda03'), H = await persona('nxguarda04');
  const YOG = 'nxyosoyyo1', miPk = E2E.e2eMyPublicKey(), hex = (ch) => ch.repeat(32);
  const lista = async () => { const ros = { nx: D.nx, ts: Date.now() - 9e6, g: [G, G2, G3, H].map((p) => [p.nx, p.pk]).concat([[YOG, miPk]]), cs: [G.nx] }; ros.sig = await D.firma(R.fxRosBody(ros)); return ros; };
  const ros = await lista();
  const aviso = async (id, quien) => { const a = { nx: D.nx, rs: Date.now() - 60000, rd: id, ms: DIA }; a.sig = await (quien || D).firma(R.fxAvisoBody(a)); return a; };
  const noFue = async (g, id) => { const v = { o: D.nx, rs: Date.now() - 60000, rd: id, by: g.nx, ts: Date.now(), k: 'g', ros }; v.sig = await g.firma(R.fxVetoBody(v)); return v; };
  const movil = (contacto) => { const cs = [contacto || { nexoId: D.nx, publicKey: D.pk, name: 'Ana' }].concat([G, G2, G3, H].map((p) => ({ nexoId: p.nx, publicKey: p.pk, name: p.nx })));
    const e = new FenixAviso({ localNexoId: YOG, getBLEContacts: () => cs }, { store: { owners: { [D.nx]: { ros } } } }); e.cs = cs;
    e.llega = async (p) => { e.handle(p, 'net:x'); await espera(150); }; e.fuera = (id) => ((e.d.rev[D.nx] || {}).rd || []).includes(id); return e; };
  let e = movil(); eventos.length = 0; await e.llega({ type: 'fa', a: await aviso(hex('a')) });
  const av = eventos.find((x) => x.n === 'nexo:fenix:aviso'), caja = w.document.getElementById('nexo-fenix-aviso');
  ok.F5_dice_cuando = !!av && av.d.rs > 0 && !!caja && /Fue a las \d\d:\d\d/.test(caja.textContent);
  { const b = caja && caja.querySelector('.fenix-nofue'), con = b && b.textContent; w.dispatchEvent(new w.CustomEvent('nexo:fenix:aviso', { detail: { nx: 'nxsinnombr', name: 'nxsinnombr', rd: hex('0'), rs: Date.now(), until: Date.now() + DIA, canVeto: true } }));
    const c2 = w.document.getElementById('nexo-fenix-aviso'), sin = c2.querySelector('.fenix-nofue').textContent; info.F6 = [con, sin];
    ok.F6_el_boton_dice_el_nombre = con === 'No fue Ana' && /toca «No fue Ana»/.test(caja.textContent) && sin === 'No fue esta persona' && /toca «No fue esta persona»/.test(c2.textContent); }
  salto = 20 * DIA; const enLista = e.list().some((x) => x.rd === hex('a') && x.canVeto);
  info.F1 = await e.veto(D.nx, hex('a')); ok.F1_guardian_a_los_20_dias = enLista && info.F1 === 'sent' && e.fuera(hex('a'));
  salto = 0; e = movil(); await e.llega({ type: 'fa', a: await aviso(hex('b')) }); salto = 20 * DIA; await e.llega({ type: 'fn', v: await noFue(G, hex('b')) }); ok.F2_otro_lo_acepta_a_los_20 = e.fuera(hex('b'));
  salto = 0; e = movil(); await e.llega({ type: 'fa', a: await aviso(hex('c')) }); salto = 61 * DIA; await e.llega({ type: 'fn', v: await noFue(G, hex('c')) }); ok.F3_a_los_61_no = !e.fuera(hex('c'));
  salto = 0;
  { const van = [], n = new FenixAviso({ localNexoId: YOG, getBLEContacts: () => [{ nexoId: G.nx, publicKey: G.pk }], net: { sendFenix: async (a, o) => { van.push(a + o.k); } } }, { store: { owners: {} } });
    await n.onRestored({ nexoId: YOG, contacts: [] }, Date.now(), DIA, miPk); await n._pump(); const uno = van.filter((x) => x === G.nx + 'fa').length;
    salto = 6 * DIA; await n._pump(); ok.F4_sigue_avisando_a_los_6_dias = uno === 1 && van.filter((x) => x === G.nx + 'fa').length === 2; salto = 0; }

  // ---------- V: el teléfono de siempre con Entorno ----------
  { const ent = new FE.FenixEntorno({ localNexoId: YOG, getBLEContacts: () => [] }, {}); ent.ready = Promise.resolve(); let vetado = null; ent.veto = async (n) => { vetado = n; return 'sent:lock'; };
    const n1 = hex('9'); ent.claims[n1] = { v: 1, k: 'fs', nx: YOG, ep: 1, n: n1, ts: Date.now() - DIA, at: Date.now() - DIA, nw: { ik: 'x', sk: 'y' } };
    const a = new FenixAviso({ localNexoId: YOG, getBLEContacts: () => [] }, { store: { owners: {} }, ent }), fila = a.list().find((x) => x.self && x.canVeto);
    ok.V1_no_fui_yo_sigue_en_la_lista = !!fila; info.V2 = fila ? await a.veto(YOG, fila.rd) : ''; ok.V2_sale_el_veto = info.V2 === 'sent' && vetado === n1; }

  // ---------- M: un guardián malo ----------
  // El contacto acepta con su registro una llave nueva (N2) en la que dieron fe los de `cerca` en persona
  const caso = async (malo2, cerca) => {
    const N1 = await persona('x'), N2 = await persona('x'), con = { nexoId: D.nx, publicKey: N1.pk, name: 'Ana', fe: { ep: 1, st: 'ok', prevIk: D.pk, prevSk: D.pk, rec: { nw: { ik: N1.pk }, ros } } };
    const m = movil(con); m.fx.ent = { rechazar: async () => { con.publicKey = D.pk; con.fe.st = 'vetoed'; }, on: () => true, conRegistro: async () => {} };
    await m.llega({ type: 'fa', a: await aviso(hex('d'), N1) }); await m.llega({ type: 'fn', v: await noFue(H, hex('d')) });
    const frena = m.fuera(hex('d')) && V.fxRevHas(D.nx) && con.publicKey === D.pk; await espera(20);
    // vuelve con otra recuperación: lo que hace el registro aceptado (feCheckRecord de verdad y feApplyRecord)
    const at = []; for (const g of [G, G2, G3]) at.push(await FE.feAttest(g.firma, { nx: D.nx, ep: 2, n: hex('7'), oldIk: D.pk, nwIk: N2.pk, nwSk: N2.pk, g: g.nx, ts: Date.now(), ev: cerca.includes(g) ? ['sh', 'cp'] : ['sh'] }));
    at.push(await FE.feAttest(H.firma, { nx: D.nx, ep: 2, n: hex('7'), oldIk: D.pk, nwIk: N2.pk, nwSk: N2.pk, g: H.nx, ts: Date.now(), ev: ['sh'] }));
    const ros2 = await FE.feRoster(D.firma, D.nx, D.pk, [G, G2, G3, H].map((p) => [p.nx, p.pk]), Date.now() - 9e6);
    const rec = await FE.feBuildRecord(N2.firma, { nx: D.nx, ep: 2, ts: Date.now(), n: hex('7'), old: { ik: D.pk, sk: D.pk }, nw: { ik: N2.pk, sk: N2.pk }, t: 4, att: at, ros: ros2 });
    const res = await FE.feCheckRecord(rec, con, { now: Date.now(), oldSk: D.pk, keyOf: () => null });
    if (!res.ok) return { error: res.why };
    FE.feApplyRecord(con, rec, { prevIk: D.pk, prevSk: D.pk, now: Date.now(), rank: res.rank, cerca: res.cerca, desde: res.desde });
    await m.trasRegistro(D.nx); const pausa = V.fxRevHas(D.nx);
    await m.llega({ type: 'fa', a: await aviso(hex('e'), N2) }); await m.llega({ type: 'fn', v: await noFue(malo2, hex('e')) });
    return { frena, pausa, otra: m.fuera(hex('e')), viejo: m.fuera(hex('d')) && m.llaveFuera(D.nx, N1.pk) };
  };
  // La app de un contacto con el Entorno DE VERDAD: A dijo que no a N1; la cuenta vuelve con N2
  const nx2 = async (cerca, cuando) => {
    const N2 = await persona('x'), con = { nexoId: D.nx, publicKey: D.pk, name: 'Ana', fe: { ep: 0 } }, m = movil(con), ent = new FE.FenixEntorno(m.ble, m.fx); ent.ready = Promise.resolve(); ent.keys = (nx) => (nx === D.nx ? { ik: D.pk, sk: D.pk } : null); ent.signer = { ik: 'yo', sk: 'yo', sign: async () => null };
    w.vaultSaveContacts = () => {}; m.fx.ent = ent; m.fx.aviso = m; const ts = Date.now() + (cuando || 0), at = [];
    for (const g of [G, G2, G3, H]) at.push(await FE.feAttest(g.firma, { nx: D.nx, ep: 1, n: hex('6'), oldIk: D.pk, nwIk: N2.pk, nwSk: N2.pk, g: g.nx, ts, ev: cerca.includes(g) ? ['sh', 'cp'] : ['sh'] }));
    const ros2 = await FE.feRoster(D.firma, D.nx, D.pk, [G, G2, G3, H].map((p) => [p.nx, p.pk]), Date.now() - 9e6);
    const rec = await FE.feBuildRecord(N2.firma, { nx: D.nx, ep: 1, ts: ts + 5, n: hex('6'), old: { ik: D.pk, sk: D.pk }, nw: { ik: N2.pk, sk: N2.pk }, t: 4, att: at, ros: ros2 });
    return { N2, con, m, ent, rec };
  };
  const dijo = (m, hace) => { m.d.rev[D.nx] = { rd: [hex('d')], at: Date.now(), by: H.nx, de: { [H.nx]: Date.now() - (hace || 0) } }; V.fxRevLoad(m.d.rev); };
  { const x = await nx2([G, G2]); dijo(x.m, 60000); const v = await noFue(H, hex('e')); v.a = await aviso(hex('e'), x.N2); v.r = x.rec; await x.m.llega({ type: 'fn', v }); const antes = x.m.fuera(hex('e')) || x.m.llaveFuera(D.nx, x.N2.pk);
    await x.ent.onRecord(x.rec, 'net:x'); await espera(60); ok.L1_no_antes_que_el_registro = !antes && x.con.publicKey === x.N2.pk && !V.fxRevHas(D.nx); }
  { const n = movil(); n.fx.ent = { mine: { att: [{ g: G.nx, ev: ['sh', 'cp'] }, { g: G2.nx, ev: ['sh', 'cp'] }, { g: H.nx, ev: ['sh'] }], old: { ik: miPk } }, init: async () => {}, on: () => true };
    const van = async (cp) => { n.fx.ent.mine.att[1].ev = cp ? ['sh', 'cp'] : ['sh']; n.d.mine = { nx: YOG, rs: Date.now(), rd: hex('8'), ms: DIA, pk: miPk, done: {} }; V.fxRevLoad({});
      const rosY = { nx: YOG, ts: Date.now() - 9e6, g: [[H.nx, H.pk]], cs: [] }; rosY.sig = b64(await E2E.e2eSign(new TextEncoder().encode(R.fxRosBody(rosY)))); const v = { o: YOG, rs: Date.now(), rd: hex('8'), by: H.nx, ts: Date.now(), k: 'g', ros: rosY }; v.sig = await H.firma(R.fxVetoBody(v));
      await n.llega({ type: 'fn', v }); return { dicho: !!n.d.mine.vetoed, sigue: !!(await n._aviso()), ent: FE.FenixEntorno.prototype._meRechazaron.call({ fx: { aviso: n } }) }; };
    const a = await van(true), b = await van(false); info.L2 = { a, b }; ok.L2_el_nuevo_no_se_rinde = a.dicho && a.sigue && a.ent === false && b.dicho && !b.sigue && b.ent === true; }
  { const m = movil({ nexoId: D.nx, publicKey: D.pk, name: 'Ana' }); await m.llega({ type: 'fa', a: await aviso(hex('d')) }); const v = await noFue(H, hex('d')); v.ts -= 1800000; v.sig = await H.firma(R.fxVetoBody(v)); await m.llega({ type: 'fn', v }); const r = m.d.rev[D.nx]; ok.L3_vale_la_hora_del_no = !!r && !!r.de && r.de[H.nx] === v.ts; }
  { const x = await nx2([G, G2]); dijo(x.m, 60000); await x.ent.onRecord(x.rec, 'net:x'); await espera(60); const sinPausa = !V.fxRevHas(D.nx); const fv = await FE.feBuildVeto(D.firma, { nx: D.nx, ep: 1, old: D.pk, ts: Date.now() + 50, au: 'lock' }); await x.ent.onVeto(fv, 'net:x'); await espera(60);
    ok.L4_deshacer_devuelve_la_pausa = sinPausa && x.con.publicKey === D.pk && V.fxRevHas(D.nx); }
  { const x = await nx2([G, G2], -3600000); dijo(x.m, 60000); await x.ent.onRecord(x.rec, 'net:x'); await espera(60); ok.L5_fe_de_antes_no_quita_la_pausa = x.con.publicKey === x.N2.pk && V.fxRevHas(D.nx); }
  { const x = await nx2([G, G2]); await x.ent.onRecord(x.rec, 'net:x'); delete x.con.fe.desde; delete x.con.fe.cerca; x.m.d.rev[D.nx] = { rd: [hex('d')], at: Date.now() - 60000, by: H.nx }; V.fxRevLoad(x.m.d.rev); const antes = V.fxRevHas(D.nx); await x.m._pump(); ok.L6_se_repasa_sola = antes && !V.fxRevHas(D.nx); }
  { const m = movil(); await m.llega({ type: 'fa', a: await aviso(hex('a')) }); m.fx.store.owners = {}; const f = m.list().find((x) => x.rd === hex('a')); ok.L7_el_boton_sigue = !!f && f.canVeto && (await m.veto(D.nx, hex('a'))) === 'sent'; }
  { const van = []; let red = false; const ent = new FE.FenixEntorno({ localNexoId: YOG, getBLEContacts: () => [G, G2].map((p) => ({ nexoId: p.nx, publicKey: p.pk })), net: { online: () => red, sendFenix: async (a, o) => { if (!red) throw new Error('sin red'); van.push(a + o.k); } } }, { state: { nodes: { [G.nx]: {} } } }); ent.ready = Promise.resolve();
    const n1 = hex('9'); ent.signer = { ik: D.pk, sk: D.pk, sign: D.firma }; ent.gate = async () => ({ ok: true }); ent.claims[n1] = { v: 1, k: 'fs', nx: YOG, ep: 1, n: n1, ts: Date.now(), at: Date.now(), nw: { ik: 'x', sk: 'y' } };
    const s = await ent.veto(n1); red = true; await ent.pumpNet(); await ent.pumpNet(); info.L8 = [s, van]; ok.L8_no_fui_yo_sale_a_todos = s === 'sent:lock' && van.sort().join() === [G.nx + 'fv', G2.nx + 'fv'].join(); }
  { const disco = { 'nexo_fenix_aviso.json': { rev: { [D.nx]: { rd: [hex('d')], at: 5, by: H.nx, de: { [H.nx]: 5 } } } }, 'nexo_fenix_entorno.json': { claims: { [hex('9')]: { k: 'fs', n: hex('9'), dec: 'si', ts: Date.now() } } } };
    w.Capacitor = { Plugins: { NexoBLE: { loadFromFile: async ({ filename }) => (disco[filename] ? { exists: true, content: JSON.stringify(disco[filename]) } : { exists: false }), saveToFile: async () => ({}) } } };
    const m = movil(); m.d.rev[D.nx] = { rd: [hex('e')], at: 9, by: G.nx, de: { [G.nx]: 9 } }; await m.init(); const ent = new FE.FenixEntorno({ localNexoId: YOG, getBLEContacts: () => [] }, {}); ent.claims[hex('9')] = { k: 'fs', n: hex('9'), ts: Date.now(), at: Date.now() }; await ent.init(); clearInterval(m._timer); delete w.Capacitor;
    const de = m.d.rev[D.nx].de || {}; ok.L9_leido_tarde = de[H.nx] === 5 && de[G.nx] === 9 && ent.claims[hex('9')].dec === 'si'; }
  { const n1 = hex('9'), ent = new FE.FenixEntorno({ localNexoId: YOG, getBLEContacts: () => [] }, {}); ent.ready = Promise.resolve(); ent.signer = { ik: D.pk, sk: D.pk, sign: D.firma }; const c = { k: 'fc', nx: YOG, ep: 1, n: n1, ts: Date.now(), nw: { ik: G.pk, sk: G.pk } }; ent.claims[n1] = c;
    ent.vkApi = { key: async () => ({ pub: D.pk }), sign: async (txt) => { ent.claims[n1] = Object.assign({}, c, { k: 'fs', at: Date.now() }); return { ok: true, sig: await D.firma(txt) }; } }; await ent.approve(n1); ok.L10_decide_durante_el_desbloqueo = ent.reclamos().length === 0;
    const e2 = new FE.FenixEntorno({ localNexoId: YOG, getBLEContacts: () => [] }, {}); e2.claims[n1] = { k: 'fs', nx: YOG, ep: 1, n: n1, ts: Date.now() }; const uno = e2.reclamos().length; e2.yes = [{ n: n1, ts: Date.now() }]; const dos = e2.reclamos().length; e2.yes = []; e2.out = [{ ep: 1, ts: Date.now() }]; ok.L11_lo_decidido_antes = uno === 1 && dos === 0 && e2.reclamos().length === 0; }
  { const malaRos = Object.assign({}, ros, { g: [], cs: [], sig: 'x' }), m = movil(); await m.llega({ type: 'fa', a: await aviso(hex('a')) }); m.fx.store.owners[D.nx] = { ros: malaRos }; const s1 = await m.veto(D.nx, hex('a')), o1 = (m.d.out[0] || { v: {} }).v.ros;
    const x = await nx2([G, G2]); await x.ent.onRecord(x.rec, 'net:x'); await espera(40); x.m.fx.store.owners[D.nx] = { ros: malaRos }; await x.m.llega({ type: 'fa', a: await aviso(hex('b'), x.N2) }); const s2 = await x.m.veto(D.nx, hex('b')), o2 = (x.m.d.out[0] || { v: {} }).v.ros;
    info.L13 = [s1, s2]; ok.L13_sale_con_la_lista_buena = s1 === 'sent' && o1 === ros && s2 === 'sent' && o2 === ros; }
  { const mio = await nx2([G]), ent = new FE.FenixEntorno({ localNexoId: D.nx, getBLEContacts: () => [] }, {}); ent.ready = Promise.resolve(); ent.signer = { ik: D.pk, sk: D.pk, sign: D.firma }; ent._guardianSays = async () => true; ent._askClaim = () => {};
    await ent.onRecord(Object.assign({}, mio.rec, { dec: 'si', at: 1 }), 'net:x'); ok.L14_dec_ajeno_no_vale = ent.reclamos().length === 1;
    ent.gate = async () => ({ ok: true }); await ent.veto(mio.rec.n); const cero = ent.reclamos().length; await ent.onRecord(Object.assign({}, mio.rec, { n: hex('5') }), 'net:x'); ok.L15_segundo_intento_con_boton = cero === 0 && ent.reclamos().length === 1; }
  { const x = await nx2([G, G2]); dijo(x.m, 60000); const corto = await FE.feBuildRecord(x.N2.firma, Object.assign({}, x.rec, { t: 1, att: x.rec.att })); corto.att = corto.att.map((z) => (z.g === G2.nx ? Object.assign({}, z, { ev: ['sh'] }) : z));
    const v = await noFue(H, hex('e')); v.a = await aviso(hex('e'), x.N2); v.r = corto; await x.m.llega({ type: 'fn', v }); const antes = x.m.llaveFuera(D.nx, x.N2.pk); await x.ent.onRecord(x.rec, 'net:x'); await espera(80); ok.L16_espera_al_registro_bueno = !antes && !x.m.fuera(hex('e')) && x.con.publicKey === x.N2.pk; }
  { const x = await nx2([G, G2]); await x.ent.onRecord(x.rec, 'net:x'); const viejo = await FE.feBuildVeto(D.firma, { nx: D.nx, ep: 1, old: D.pk, ts: Date.now() - 2 * DIA, au: 'lock' }); await x.ent.onVeto(viejo, 'net:x'); const rojo = !!x.con.feWarn;
    const van = [], ent = new FE.FenixEntorno({ localNexoId: YOG, getBLEContacts: () => [{ nexoId: G.nx, publicKey: G.pk }], net: { online: () => true, sendFenix: async (a, o) => { van.push(o.k + o.p.ts); } } }, {}); ent.ready = Promise.resolve(); const t0 = Date.now(); ent.out = [{ ep: 1, vn: hex('1'), ts: t0 - 9 }]; ent.yes = [{ ep: 1, n: hex('2'), ts: t0 }]; await ent.pumpNet();
    ent.to = {}; const vA = van.slice(); van.length = 0; ent.claims[hex('2')] = { vn: hex('1') }; await ent.pumpNet(); info.L20 = vA.map((z) => z.slice(0, 2)); ok.L20_el_si_no_calla_otro_no = vA.sort().join() === ['fv' + (t0 - 9), 'fy' + t0].sort().join();
    info.L17 = [rojo, van.map((z) => z.slice(0, 2))]; ok.L17_el_no_viejo_no_estorba = !rojo && van.join() === 'fy' + t0; }
  { const x = await nx2([G, G2], -3600000); dijo(x.m, 60000); await x.ent.onRecord(x.rec, 'net:x'); await espera(40); const antes = V.fxRevHas(D.nx); const y = await FE.feBuildYes(D.firma, { nx: D.nx, ep: 1, n: x.rec.n, old: D.pk, nik: x.N2.pk, nsk: x.N2.pk, ts: Date.now() }); info.L18 = await x.ent.onYes(y); await espera(40); ok.L18_el_si_quita_la_pausa = antes && info.L18 === 'upgraded' && !V.fxRevHas(D.nx); }
  { const x = await nx2([G, G2], -3600000); const reg = await FE.feBuildRecord(x.N2.firma, Object.assign({}, x.rec, { ts: Date.now() })); await x.ent.onRecord(reg, 'net:x'); const v = await FE.feBuildVeto(D.firma, { nx: D.nx, ep: 1, old: D.pk, ts: Date.now() - 1800000, au: 'lock' }); info.L19 = await x.ent.onVeto(v, 'net:x'); ok.L19_no_se_pierde = info.L19 === 'rollback' && x.con.publicKey === D.pk && !!x.con.feWarn && !!(x.con.fe.vt || {})[1]; }
  { const x = await nx2([G]); dijo(x.m, 60000); let puesta = false; w.vaultSaveContacts = () => { if (x.con.publicKey === x.N2.pk) puesta = true; }; const v = await noFue(H, hex('e')); v.a = await aviso(hex('e'), x.N2); v.r = x.rec; await x.m.llega({ type: 'fn', v }); info.L21 = await x.ent.onRecord(x.rec, 'net:x'); await espera(100); w.vaultSaveContacts = () => {};
    ok.L21_se_resuelve_antes = info.L21 === 'rechazado' && !puesta && x.con.publicKey === D.pk && x.m.fuera(hex('e')) && x.m.llaveFuera(D.nx, x.N2.pk) && !(x.m.d.vpend[D.nx] || []).length; }
  { const x = await nx2([G, G2]); await x.ent.onRecord(x.rec, 'net:x'); x.con.fe.cerca = {}; x.con.fe.vt = { 1: { ts: Date.now() + 1000, rk: 1 } }; await x.ent.onRecord(x.rec, 'net:x'); const con = Object.keys(x.con.fe.cerca).length; delete x.con.fe.vt; await x.ent.onRecord(x.rec, 'net:x'); info.L22 = [con, Object.keys(x.con.fe.cerca).length]; ok.L22_lo_anulado_sigue_anulado = info.L22.join() === '0,2'; }
  { const mala = Object.assign({}, ros, { g: [], cs: [], sig: ros.sig }), vale = async (borra) => { const x = await nx2([G, G2]), rec = x.m.fx.store.owners[D.nx]; await x.ent.onRecord(x.rec, 'net:x'); await espera(40); if (borra) delete x.m.fx.store.owners[D.nx]; else rec.ros = mala;
      x.con.publicKey = D.pk; x.con.fe = { ep: 0 }; const y = await nx2([G, G2]); y.ent.ble = x.ent.ble; y.ent.fx = x.ent.fx; const nk = y.N2; await y.ent.onRecord(y.rec, 'net:x'); await espera(40); await x.m.llega({ type: 'fa', a: await aviso(hex('b'), nk) }); const s = await x.m.veto(D.nx, hex('b')), o = x.m.d.out[0]; return s === 'sent' && !!o && o.v.ros.g.length === ros.g.length; };
    info.L23 = [await vale(false), await vale(true)]; ok.L23_la_buena_en_el_segundo = info.L23.every(Boolean); }
  { const x = await nx2([G, G2], 240000); const reg = await FE.feBuildRecord(x.N2.firma, Object.assign({}, x.rec, { ts: Date.now() })); info.L24a = await x.ent.onRecord(reg, 'net:x'); const v = await FE.feBuildVeto(D.firma, { nx: D.nx, ep: 1, old: D.pk, ts: Date.now() + 1000, au: 'lock' }); info.L24 = await x.ent.onVeto(v, 'net:x'); ok.L24_reloj_adelantado = info.L24a === 'accepted' && info.L24 === 'rollback'; }
  const espera2 = async (conSi, quitado) => { const x = await nx2([G]); dijo(x.m, 60000); let reg = x.rec; const M = H;
    if (quitado) { const ros3 = await FE.feRoster(D.firma, D.nx, D.pk, [G, G2, G3].map((p) => [p.nx, p.pk]), Date.now() - 1000); reg = await FE.feBuildRecord(x.N2.firma, Object.assign({}, x.rec, { t: 3, ros: ros3, att: x.rec.att.filter((z) => z.g !== H.nx) })); }
    if (conSi) { x.con.fe = { ep: 0, ap: { ep: 1, n: reg.n, nik: x.N2.pk, nsk: x.N2.pk, ts: Date.now() - 120000 } }; }
    const v = await noFue(M, hex('e')); v.ros = Object.assign({}, ros, { ts: Date.now() - 5 * DIA }); v.ros.sig = await D.firma(R.fxRosBody(v.ros)); v.sig = await M.firma(R.fxVetoBody(v)); v.a = await aviso(hex('e'), x.N2); v.r = reg; await x.m.llega({ type: 'fn', v }); const q0 = (x.m.d.vpend[D.nx] || []).length, s = await x.ent.onRecord(reg, 'net:x'); await espera(100); return [q0, s, x.con.publicKey === x.N2.pk]; };
  info.L25 = await espera2(false, true); ok.L25_guardian_quitado_no_cierra = info.L25.join() === '1,accepted,true';
  info.L26 = await espera2(true, false); ok.L26_con_su_si_entra = info.L26.join() === '1,accepted,true';
  { const x = await nx2([G, G2]); await x.ent.onRecord(x.rec, 'net:x'); const t = Date.now(), y = await FE.feBuildYes(D.firma, { nx: D.nx, ep: 1, n: x.rec.n, old: D.pk, nik: x.N2.pk, nsk: x.N2.pk, ts: t + 2000 }); await x.ent.onYes(y); x.con.fe.ap.ts = t + 2000; const v = await FE.feBuildVeto(D.firma, { nx: D.nx, ep: 1, old: D.pk, ts: t + 1000, au: 'lock' }); info.L27 = await x.ent.onVeto(v, 'net:x');
    const van = [], e2 = new FE.FenixEntorno({ localNexoId: YOG, getBLEContacts: () => [{ nexoId: G.nx, publicKey: G.pk }], net: { online: () => true, sendFenix: async (a, o) => { van.push(o.k); } } }, {}); e2.ready = Promise.resolve(); e2.out = [{ ep: 1, vn: hex('1'), ts: t }]; e2.yes = [{ ep: 1, n: hex('2'), ts: t + 5 }]; await e2.pumpNet(); info.L27b = van; ok.L27_el_si_manda = x.con.publicKey === x.N2.pk && !x.con.feWarn && van.join() === 'fy,fv'; }
  // Quinta lectura
  const siDe = (x, ts, quien) => FE.feBuildYes(D.firma, { nx: D.nx, ep: 1, n: x.rec.n, old: D.pk, nik: (quien || x.N2).pk, nsk: (quien || x.N2).pk, ts });
  { const deTodos = (z) => { const de = z.ent.keys; z.ent.keys = (nx) => { const p = [G, G2, G3, H].find((q) => q.nx === nx); return p ? { ik: p.pk, sk: p.pk } : de(nx); }; }, x = await nx2([G, G2]), rep = JSON.parse(JSON.stringify(x.rec)); rep.ros.g = []; rep.ros.ts = Date.now() + 30 * DIA; deTodos(x); const s = await x.ent.onRecord(rep, 'net:x'); await espera(40); const v = await noFue(H, hex('e')); v.a = await aviso(hex('e'), x.N2); v.r = x.rec; await x.m.llega({ type: 'fn', v });
    const y = await nx2([G]); deTodos(y); dijo(y.m, 60000); const rep2 = JSON.parse(JSON.stringify(y.rec)); rep2.ros.g = []; rep2.ros.ts = Date.now() + 30 * DIA; const w2 = await noFue(H, hex('e')); w2.a = await aviso(hex('e'), y.N2); w2.r = y.rec; await y.m.llega({ type: 'fn', v: w2 }); const s2 = await y.ent.onRecord(rep2, 'net:x'); await espera(100);
    info.L28 = [s, x.con.publicKey === D.pk, s2, y.con.publicKey === D.pk]; ok.L28_lista_alterada_no_calla_el_no = x.m.fuera(hex('e')) && x.con.publicKey === D.pk && y.con.publicKey === D.pk; }
  { const x = await nx2([G]), M = await persona('nxmalooo01'), cs = [G, G2, G3, H, M], o = new FE.FenixEntorno({ localNexoId: D.nx, getBLEContacts: () => cs.map((p) => ({ nexoId: p.nx, publicKey: p.pk })) }, {}); o.ready = Promise.resolve(); o._askClaim = () => {}; o.signer = { ik: D.pk, sk: D.pk, sign: D.firma }; o.gate = async () => ({ ok: true });
    o.keys = (nx) => { const p = cs.find((z) => z.nx === nx); return p ? { ik: p.pk, sk: p.pk } : null; }; const fa = await FE.feAttest(M.firma, { nx: D.nx, ep: 999, n: x.rec.n, oldIk: D.pk, nwIk: x.N2.pk, nwSk: x.N2.pk, g: M.nx, ts: Date.now(), ev: ['sh'] });
    const c = await o.onClaim({ nx: D.nx, ep: 999, n: x.rec.n, pk: x.N2.pk, nk: x.N2.pk, a: fa }), v1 = await o.veto(x.rec.n), f = await o.onRecord(x.rec, 'net:x'), rs = o.reclamos(); const v2 = rs[0] ? await o.veto(rs[0].n) : ''; await x.ent.onRecord(x.rec, 'net:x'); const r = await x.ent.onVeto(o.out[o.out.length - 1], 'net:x');
    info.L29 = [c, v1, f, rs.length, v2, r, o.reclamos().length]; ok.L29_epoca_falsa_no_gasta_el_no = rs.length === 1 && r === 'rollback' && x.con.publicKey === D.pk && o.reclamos().length === 0; }
  const fe1 = async (g, x, n, N) => FE.feAttest(g.firma, { nx: D.nx, ep: 1, n: n || x.rec.n, oldIk: D.pk, nwIk: (N || x.N2).pk, nwSk: (N || x.N2).pk, g: g.nx, ts: Date.now(), ev: ['sh'] });
  { const x = await nx2([G, G2]), Z = [await persona('nxajenoo01'), await persona('nxajenoo02')], ve = { now: Date.now() + 50, oldSk: D.pk, keyOf: (g) => (Z.concat([G, G2, G3]).find((z) => z.nx === g) || {}).pk || null };
    const con = async (lista, dan, t) => { const at = []; for (const g of dan) at.push(await fe1(g, x)); const l = await FE.feRoster(D.firma, D.nx, D.pk, lista.map((p) => [p.nx, p.pk]), Date.now() - 9e6); return (await FE.feCheckRecord(await FE.feBuildRecord(x.N2.firma, Object.assign({}, x.rec, { att: at, ros: l, t, ts: Date.now() })), x.con, ve)).why; };
    info.L30 = await con([G, G2], Z, 2); ok.L30_solo_los_de_su_lista = info.L30 === 'too_few'; const ajenos = Z.concat([await persona('nxajenoo03'), await persona('nxajenoo04')]); ve.keyOf = (g) => (ajenos.concat([G, G2, G3, H]).find((z) => z.nx === g) || {}).pk || null; const sinK = [G, G2, G3, { nx: H.nx, pk: '' }];
    const sinLista = async (dan) => { const at = []; for (const g of dan) at.push(await fe1(g, x)); return (await FE.feCheckRecord(await FE.feBuildRecord(x.N2.firma, Object.assign({}, x.rec, { att: at, ros: null, t: 4, ts: Date.now() })), x.con, ve)).why; };
    info.L36 = [await sinLista(ajenos), await con([G, G2, G3, H], ajenos, 4), await con([G, G2, G3, H], [G, G2, G3, H], 4), await con(sinK, [G, G2, G3, H], 4)]; ok.L36_sin_lista_firmada_nadie_confirma = info.L36.join() === 'too_few,too_few,ok,ok'; }
  { const x = await nx2([G, G2]); await x.ent.onRecord(x.rec, 'net:x'); await espera(40); const v = await noFue(H, hex('e')); v.a = await aviso(hex('e'), x.N2); await x.m.llega({ type: 'fn', v }); await espera(60); const fr = x.con.publicKey === D.pk && V.fxRevHas(D.nx); await espera(5); const y = await siDe(x, Date.now()); await x.ent.onYes(y); await espera(80);
    const vuelve = x.con.publicKey === x.N2.pk && !V.fxRevHas(D.nx); await x.m.llega({ type: 'fn', v }); info.L31 = [fr, vuelve, x.con.publicKey === x.N2.pk, V.fxRevHas(D.nx)]; ok.L31_el_si_rescata = info.L31.join() === 'true,true,true,false'; }
  { const x = await nx2([G, G2]); await x.ent.onRecord(x.rec, 'net:x'); await espera(40); const v = await noFue(H, hex('e')); v.a = await aviso(hex('e'), x.N2); await espera(5); await x.ent.onYes(await siDe(x, Date.now())); await x.m.llega({ type: 'fn', v }); await espera(60); const antes = [x.con.publicKey === x.N2.pk, V.fxRevHas(D.nx)];
    const z = await noFue(H, hex('e')); z.a = v.a; await x.m.llega({ type: 'fn', v: z }); info.L32 = antes.concat(V.fxRevHas(D.nx)); ok.L32_un_no_anterior_al_si = info.L32.join() === 'true,false,true'; }
  { const x = await nx2([G, G2]); await x.ent.onRecord(x.rec, 'net:x'); const t = Date.now(), no = await FE.feBuildVeto(D.firma, { nx: D.nx, ep: 1, old: D.pk, ts: t, au: 'lock' }), si = await siDe(x, t + 5); const a = await x.ent.onVeto(no, 'net:x'); await espera(20); await x.ent.onYes(si); await espera(40); const puesta = x.con.publicKey === x.N2.pk; await x.ent.onVeto(no, 'net:x'); const sigue = x.con.publicKey === x.N2.pk;
    const no2 = await FE.feBuildVeto(D.firma, { nx: D.nx, ep: 1, old: D.pk, ts: t + 1000, au: 'lock' }); const b = await x.ent.onVeto(no2, 'net:x'); await x.ent.onYes(si); await espera(40);
    const q = [], e2 = new FE.FenixEntorno({ localNexoId: YOG, getBLEContacts: () => [] }, {}); e2.ready = Promise.resolve(); e2._send = (d, o) => { q.push(o.type); }; e2.out = [{ ep: 1, vn: hex('1'), ts: t }, { ep: 1, vn: hex('3'), ts: t }]; e2.yes = [{ ep: 1, n: hex('2'), ts: t + 5 }]; e2.claims[hex('2')] = { vn: hex('1') }; e2.onPeer(G.nx, 'd');
    info.L33 = [a, puesta, sigue, b, x.con.publicKey === D.pk, q.join('+')]; ok.L33_mismo_final_en_cualquier_orden = info.L33.join() === 'rollback,true,true,rollback,true,fy+fv'; }
  { const x = await nx2([G, G2]); await x.ent.onRecord(x.rec, 'net:x'); const t = Date.now(); await x.ent.onYes(await siDe(x, t)); const cual = (n, dt) => FE.feBuildVeto(D.firma, { nx: D.nx, ep: 1, n, nik: G.pk, nsk: G.pk, old: D.pk, ts: t + dt, au: 'lock' }); const otra = await x.ent.onVeto(await cual(hex('5'), 1000), 'net:x'), sigue = x.con.publicKey === x.N2.pk; const mal = await cual(hex('6'), 2000); mal.n = hex('5');
    const falsa = await x.ent.onVeto(mal, 'net:x'); info.L34 = [otra, sigue, falsa]; ok.L34_el_no_a_otra_no_deshace_la_del_si = sigue && falsa === 'rollback'; }
  { const x = await nx2([G, G2]); await x.ent.onRecord(x.rec, 'net:x'); const K = await persona('x'), t = Date.now(); const s = await x.ent.onYes(await siDe(x, t + 2000, K)), v = await FE.feBuildVeto(D.firma, { nx: D.nx, ep: 1, old: D.pk, ts: t + 1000, au: 'lock' }); info.L35 = [s, x.con.fe.rk, await x.ent.onVeto(v, 'net:x')]; ok.L35_el_si_es_para_esa_llave = s === 'no_match' && info.L35[1] !== 1 && info.L35[2] === 'rollback'; }
  // Sexta lectura
  const nueva = (x) => x.con.publicKey === x.N2.pk, noA = (n, N, ts) => FE.feBuildVeto(D.firma, { nx: D.nx, ep: 1, n, nik: N.pk, nsk: N.sk || N.pk, old: D.pk, ts, au: 'lock' });
  const noDe = async (g, id, x, ts, r) => { const v = await noFue(g, hex(id)); v.ts = ts; v.sig = await g.firma(R.fxVetoBody(v)); v.a = await aviso(hex(id), x.N2); v.r = r || x.rec; return v; };
  { const x = await nx2([G, G2]), t = Date.now(); await x.ent.onRecord(x.rec, 'net:x'); await x.ent.onYes(await siDe(x, t)); const a = await x.ent.onVeto(await noA(x.rec.n, G, t + 1000), 'net:x'), a2 = await x.ent.onVeto(await noA(x.rec.n, { pk: x.N2.pk, sk: G.pk }, t + 1500), 'net:x'), b = nueva(x), c = await x.ent.onVeto(await noA(x.rec.n, x.N2, t + 2000), 'net:x'); info.L37 = [a, a2, b, c]; ok.L37_misma_peticion_otras_llaves = info.L37.join() === 'otra,otra,true,rollback'; }
  { const fin = []; for (const orden of ['rsn', 'srn', 'snr', 'nsr', 'rns', 'nrs']) { const x = await nx2([G, G2]), t = Date.now(), si = await siDe(x, t + 5), no = await noA(hex('5'), G, t + 1000); for (const q of orden) await (q === 'r' ? x.ent.onRecord(x.rec, 'net:x') : q === 's' ? x.ent.onYes(si) : x.ent.onVeto(no, 'net:x')); await x.ent.onYes(si); await x.ent.onRecord(x.rec, 'net:x'); fin.push(nueva(x)); }
    const x = await nx2([G, G2]), t = Date.now(); await x.ent.onVeto(await noA(hex('5'), G, t + 1000), 'net:x'); const solo = await x.ent.onRecord(x.rec, 'net:x'); info.L38 = [fin, solo]; ok.L38_seis_ordenes_mismo_final = fin.every(Boolean) && solo === 'vetoed'; }
  { const x = await nx2([G, G2]), t = Date.now(); await x.ent.onRecord(x.rec, 'net:x'); await x.m.llega({ type: 'fn', v: await noDe(H, 'e', x, t) }); const B = { N2: await persona('x') }, at = []; for (const g of [G, G2, G3, H]) at.push(await fe1(g, x, hex('4'), B.N2));
    const otro = await FE.feBuildRecord(B.N2.firma, Object.assign({}, x.rec, { n: hex('4'), nw: { ik: B.N2.pk, sk: B.N2.pk }, att: at, ts: Date.now() })); const si = await siDe(x, Date.now()); await espera(10); await x.m.llega({ type: 'fn', v: await noDe(G, 'f', B, Date.now(), otro) }); const dos = x.m.fuera(hex('f')) && x.m.llaveFuera(D.nx, B.N2.pk);
    await x.ent.onYes(si); await espera(60); info.L39 = [dos, nueva(x), x.m.llaveFuera(D.nx, B.N2.pk), V.fxRevHas(D.nx)]; ok.L39_el_no_a_otro_telefono_no_tapa_el_si = info.L39.join() === 'true,true,true,false'; }
  { const fin = []; for (const orden of ['sn', 'ns']) { const x = await nx2([G, G2]), t = Date.now(); await x.ent.onRecord(x.rec, 'net:x'); const si = await siDe(x, t); await espera(20); const no = await noDe(H, 'e', x, Date.now()); for (const q of orden) await (q === 's' ? x.ent.onYes(si) : x.m.llega({ type: 'fn', v: no })); await espera(80); fin.push(nueva(x) + '' + V.fxRevHas(D.nx)); }
    const x = await nx2([G, G2]), t = Date.now(); await espera(10); await x.ent.onYes(await siDe(x, Date.now())); await x.m.llega({ type: 'fn', v: await noDe(H, 'e', x, t) }); await x.ent.onRecord(x.rec, 'net:x'); await espera(80); fin.push(nueva(x) + '' + V.fxRevHas(D.nx)); info.L40 = fin; ok.L40_si_y_no_de_guardian_en_cualquier_orden = fin.join() === 'truetrue,truetrue,truefalse'; }
  { const x = await nx2([G]), ros3 = await FE.feRoster(D.firma, D.nx, D.pk, [G, G2, G3].map((p) => [p.nx, p.pk]), Date.now() - 1000), reg = await FE.feBuildRecord(x.N2.firma, Object.assign({}, x.rec, { t: 3, ros: ros3, att: x.rec.att.filter((z) => z.g !== H.nx) })); await x.ent.onRecord(reg, 'net:x'); delete x.con.fe.ros; const v = await noFue(H, hex('e'));
    v.ros = Object.assign({}, ros, { ts: Date.now() - 5 * DIA }); v.ros.sig = await D.firma(R.fxRosBody(v.ros)); v.sig = await H.firma(R.fxVetoBody(v)); v.a = await aviso(hex('e'), x.N2); v.r = reg; await x.m.llega({ type: 'fn', v }); ok.L41_aceptado_con_la_version_anterior = nueva(x) && !x.m.fuera(hex('e')); }
  // La copia que se reparte lleva SIEMPRE la lista de los guardianes de ahora (si no, con solo la lista nadie en ese estado podría recuperar)
  { const F = await importSrc('fenix/fenix.js'), L = (...p) => p.map((z) => z.nx).join();
    const nuevo = (cfg, conLlave) => { const o = { cs: [], llaves: {}, dado: [], cerca: true, ult: null }, f = o.f = F.createFenix({ localNexoId: YOG, localDeviceName: 'Yo', _foreground: false, getBLEContacts: () => o.cs, ackSystem: { sendFile: async () => {} } }); f.roto = {}; f.ready = Promise.resolve(); f.cfg = Object.assign({}, f.cfg, cfg || {});
      f.ent = new FE.FenixEntorno({ localNexoId: YOG, getBLEContacts: () => o.cs }, f); f.ent.ready = Promise.resolve(); f.ent.keys = (nx) => o.llaves[nx] || null; o.firma = { ik: D.pk, sk: D.pk, sign: D.firma }; f.ent.signer = conLlave === false ? { ik: D.pk, sk: null, sign: async () => null } : o.firma;
      f._account = async () => ({ nexoId: YOG, identity: JSON.stringify({ v: 1, pub: D.pk }), ratchet: { ik: D.pk, sign: { pub: D.pk } }, contacts: [] }); f._saveState = async () => {}; f._msgTick = async () => {}; f._ping = () => {}; f._readyDevice = (nx) => (o.cerca ? 'dev-' + nx : null); f._devArchivo = f._readyDevice; f._esPar = () => true;
      const de = f.ent.decorateAccount.bind(f.ent); f.ent.decorateAccount = async (acc) => { await de(acc); o.ult = acc.ros ? acc.ros.g.map((z) => z[0]).sort().join() : 'NINGUNA'; }; f._put = async (nx) => { if (!f.state.blob) return; f.state.nodes[nx].ep = f.state.ep; o.dado.push(nx + '=' + o.ult); };
      o.con = (p, sinLlave) => { o.cs.push({ nexoId: p.nx, publicKey: p.pk, proto: 2, fx: 3 }); if (!sinLlave) o.llaves[p.nx] = { ik: p.pk, sk: p.pk }; }; o.vuelta = async () => { await f._ownerTick(); return o.dado.splice(0); }; return o; };
    const todos = (d, n, l) => d.length === n && d.every((z) => z.endsWith('=' + l));
    { const o = nuevo({ n: 2, t: 2, mirror: 3 }); o.con(G); o.con(G2); const a = await o.vuelta(), quieto = await o.vuelta(); o.con(G3); const b = await o.vuelta(); delete o.f.state.gs; const c = await o.vuelta(); info.L42 = { a, quieto, b, c };
      ok.L42_la_copia_lleva_la_lista_de_ahora = todos(a, 2, L(G, G2)) && !quieto.length && todos(b, 3, L(G, G2, G3)) && todos(c, 3, L(G, G2, G3)); }
    { const o = nuevo(null, false); [G, G2, G3, H].forEach((p) => o.con(p)); const a = await o.vuelta(); o.f.ent.signer = o.firma; const b = await o.vuelta(); o.f.ent.signer = { ik: D.pk, sk: null, sign: async () => null }; delete o.f.state.accHash; o.f.state.backupAt = 1; const c = await o.vuelta(); info.L43 = { a, b, c }; ok.L43_sin_mi_llave_no_reparte_sin_lista = !a.length && todos(b, 4, L(G, G2, G3, H)) && !c.length; }
    { const o = nuevo(); [G, G2, G3, H].forEach((p) => o.con(p)); await o.vuelta(); const f = o.f; f.ent.signer = { ik: D.pk, sk: null, sign: async () => null }; await f._resplit(f._eligible(), 'prueba'); const a = await o.vuelta(); salto = 11 * 60000; const b = await o.vuelta(); f.ent.signer = o.firma; const c = await o.vuelta(), d = await o.vuelta(); f.ent.signer = { ik: D.pk, sk: null, sign: async () => null }; await f._resplit(f._eligible(), 'otra'); const e = await o.vuelta(); salto = 0;
      info.L47 = [a.length, b, c, d.length, e.length]; ok.L47_la_que_sale_sin_lista_se_cambia = !a.length && todos(b, 4, 'NINGUNA') && todos(c, 4, L(G, G2, G3, H)) && !d.length && !e.length; }
    { const o = nuevo(); [G, G2, G3, H].forEach((p) => o.con(p, true)); await o.vuelta(); const ep = o.f.state.ep; let n = 0; for (const p of [G, G2, G3, H]) { o.llaves[p.nx] = { ik: p.pk, sk: p.pk }; n += (await o.vuelta()).length; } info.L44 = [ep, o.f.state.ep, n]; ok.L44_llegar_su_llave_no_cambia_la_copia = info.L44.join() === '1,1,0'; }
    { const o = nuevo(); o.con(G); o.con(G2); await o.vuelta(); o.cs[1].pendingKey = 'x'; const d = await o.vuelta(); info.L45 = [o.f.state.ep, d.length, !!o.f.state.redo]; ok.L45_a_medio_rehacer_no_toca_la_copia = info.L45.join() === '1,0,true'; }
    { const o = nuevo({ n: 1, t: 1 }); o.con(G); await o.vuelta(); const nd = o.f.state.nodes[G.nx]; nd.lastProof = nd.assignedAt = Date.now() - 8 * DIA; o.cerca = false; await o.vuelta(); const perdido = nd.lost; await o.vuelta(); o.cerca = true; const d = await o.vuelta(); info.L46 = [perdido, d, o.f.state.nodes[G.nx] && !!o.f.state.nodes[G.nx].lost]; ok.L46_el_unico_guardian_vuelve = perdido === true && todos(d, 1, G.nx) && info.L46[2] === false; } }
  { q = await peticion('f1'); const i = tarjeta(q.key).querySelector('.fenix-codigo'); i.focus(); i.value = '12'; i.dispatchEvent(new w.Event('input', { bubbles: true })); w.dispatchEvent(new w.CustomEvent('nexo:fenix:request', { detail: { rid: 'otra', choices: [{ nx: DUENO, name: 'Ana' }], net: true, code: true } }));
    const a = w.document.activeElement; ok.L12_no_pierde_el_foco = !!a && a.className.indexOf('fenix-codigo') >= 0 && a.value === '12' && tarjeta(q.key).contains(a); }
  const m1 = await caso(H, [G, G2]), m2 = await caso(H, [G]), m3 = await caso(G3, [G, G2]); Object.assign(info, { m1, m2, m3 });
  ok.M1_el_primero_frena = m1.frena === true; ok.M2_llave_nueva_quita_la_pausa = m1.pausa === false; ok.M3_el_segundo_no_frena = m1.otra === false;
  ok.M4_sin_dos_en_persona_frena = m2.otra === true; ok.M5_otro_guardian_si_frena = m3.otra === true; ok.M6_el_rechazado_sigue_fuera = m1.viejo === true;

  const fallan = Object.keys(ok).filter((k) => ok[k] !== true);
  lg('ESCRIBECODIGO ' + JSON.stringify({ prueba: 'escribecodigo', ok, info, fallan, resultado: fallan.length ? 'FALLO' : 'OK' }));
  process.exit(fallan.length ? 1 : 0);
})().catch((e) => { process.stdout.write('ESCRIBECODIGO ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 700) }) + '\n'); process.exit(1); });
