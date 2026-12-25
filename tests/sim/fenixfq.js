// S7a (seguridad 3341: fq/H4 + P-23; diseño 16 E2, LISTO 9c752d7; APROBACIONES c25b8ea): la petición de recuperación ('fq') no está atada
// a quien está en persona: gana la primera (fenix_rec.js «una a la vez»), su `pk` no se comprueba y el trozo va cifrado a esa `pk`. Un
// atacante cerca que pide 1 s antes que la víctima recibe el trozo. Arreglo (como Bluetooth SSP «Numeric Comparison» y ZRTP RFC 6189
// §4.4.1.1). CAMBIOS del validador (APROBACIONES 4f72bd2): el azar del guardián sin compromiso deja igualar el código desde en medio →
// orden de Bluetooth SSP Numeric Comparison (Core Spec Vol 3 Part H §2.3.5.6.2): (1) el guardián fija la pk y manda SOLO el compromiso
// `fqc {rid, c = HMAC-SHA256(Ng, "NEXO-FQC-v1|"‖rid‖"|"‖pk‖"|"‖guardián)}` (atado a la petición, como pide 4f72bd2); (2) el teléfono nuevo contesta su azar `fqr {rid, nn}`; (3) el guardián revela `fqn {rid, ng}` y el
// teléfono comprueba c con su rid y su pk. SAS = 6 cifras de HMAC-SHA256(Ng, "NEXO-FQSAS-v2"‖rid‖pk‖Nn‖guardián) (4f72bd2; campos con prefijo de largo). Ninguna punta puede
// elegir su azar después de ver el del otro. Sin «el código coincide» no sale nada.
//  A  (a del diseño) atacante pide 1 s antes con otra pk → el guardián ve LAS DOS peticiones, cada una con su código; el trozo solo sale a
//     la que el usuario confirma y cifrado a SU pk.
//  B  (b) Ng distinto por petición, de 16 bytes; primero solo el compromiso (fqc), y el fqn (revelar) solo DESPUÉS del fqr del teléfono.
//  C  (c) mismo rid con otra pk → no reemplaza la guardada.
//  D  (d) dos pendientes con el MISMO código (forzado) → se anulan las dos: no sale nada.
//  I  (cond. 1 de la revisora) intermediario que cambia la pk de la víctima → el código del guardián ≠ el que ve la víctima, y sin
//     confirmación no hay entrega.
//  N  el teléfono nuevo contesta el compromiso con su azar (fqr), comprueba el Ng revelado contra el compromiso y muestra el mismo código;
//     un Ng que no casa con el compromiso → sin código.
//  I2 intermediario con sus dos aportes: solo acierta por azar (cada punta se queda con el primer aporte del otro; 10^4 intentos).
//  Hermanos fc/fy (fenix_entorno.js): no comparan código; el «sí» del teléfono viejo va FIRMADO con su identidad (fy), así que el orden
//  compromiso→azar→revelar no aplica (nadie en medio puede igualar una firma).
//  F  (CAMBIOS de la revisora 13-12 23:58, (4); 14-12) si mandar el compromiso falla (q.cP se rechaza), nada queda sin atender: el
//     guardián lo reintenta él mismo y, si no sale, olvida la petición para que el mismo 'fq' (mismo rid y pk) vuelva a entrar; antes
//     la promesa rechazada quedaba suelta y la petición no podía reintentar hasta caducar (1 h).
//  P  (P-23; S18) el nombre que trae la petición NO se muestra ni se guarda (suplantación «Mamá»); S18 resto: el guardián ve solo SU nombre guardado.
//  Contrato: fxSas(ng, nn, rid, pk, guardián) en fenix_pure; guardián _onRecoveryCommitReply (fqr); teléfono nuevo _onRecoveryCommit (fqc)
//  y _onRecoveryNonce (fqn); gancho _sasFor; answerRecovery(rid, dueño, código escrito).
// Uso: node fenixfq.js <dir_build>
'use strict';
const nodeCrypto = require('crypto');
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const r = { prueba: 'fenixfq' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const eventos = [];
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  global.dispatchEvent = (e) => { eventos.push(e); return true; }; global.addEventListener = () => {};
  const fenixRecMixin = Object.assign({}, (await importSrc('fenix/fenix_rec.js')).fenixRecMixin, (await importSrc('fenix/fenix_pregunta.js')).fenixPreguntaMixin, (await importSrc('fenix/fenix_firma.js')).fenixFirmaMixin); // las tres piezas juntas, como en la app (SEG-M2)
  const pure = await importSrc('fenix/fenix_pure.js');
  const fxSas = pure.fxSas;
  // Codificación INEQUÍVOCA (revisora, ajuste 1): cada campo con prefijo de largo de 2 bytes (big-endian) + sus bytes UTF-8; la misma en
  // el compromiso y en el SAS. C = HMAC-SHA256(Ng, lp("NEXO-FQC-v1")‖lp(rid)‖lp(pk)‖lp(guardián)) (validador 4f72bd2, atado a la petición);
  // SAS = 6 cifras de HMAC-SHA256(Ng, lp("NEXO-FQSAS-v2")‖lp(rid)‖lp(pk)‖lp(Nn)‖lp(guardián)): los 4 primeros bytes como entero sin signo
  // big-endian, módulo 10^6, con ceros a la izquierda.
  const lp = (...xs) => Buffer.concat(xs.map((x) => { const b = Buffer.from(String(x), 'utf8'); const h = Buffer.alloc(2); h.writeUInt16BE(b.length); return Buffer.concat([h, b]); }));
  const cmt = (ng, rid, pk) => nodeCrypto.createHmac('sha256', Buffer.from(String(ng), 'base64')).update(lp('NEXO-FQC-v1', rid, pk, 'nxgggggggg')).digest('base64');
  const sasRef = (ng, nn, rid, pk, g) => String(nodeCrypto.createHmac('sha256', Buffer.from(String(ng), 'base64')).update(lp('NEXO-FQSAS-v2', rid, pk, nn, g)).digest().readUInt32BE(0) % 1000000).padStart(6, '0');
  ok('U_fxSas_existe', typeof fxSas === 'function');
  const pk0 = 'cGs=';
  ok('U_fxSas_formula', typeof fxSas === 'function' && (await fxSas('AAAAAAAAAAAAAAAAAAAAAA==', 'AQEBAQEBAQEBAQEBAQEBAQ==', 'r1', pk0, 'nxgggggggg')) === sasRef('AAAAAAAAAAAAAAAAAAAAAA==', 'AQEBAQEBAQEBAQEBAQEBAQ==', 'r1', pk0, 'nxgggggggg'));
  // campos corridos («ab|c» frente a «a|bc») no pueden dar el mismo código: con prefijo de largo son entradas distintas
  ok('U_fxSas_inequivoco', typeof fxSas === 'function' && (await fxSas('AAAAAAAAAAAAAAAAAAAAAA==', 'AQEBAQEBAQEBAQEBAQEBAQ==', 'ab', 'c', 'nxgggggggg')) !== (await fxSas('AAAAAAAAAAAAAAAAAAAAAA==', 'AQEBAQEBAQEBAQEBAQEBAQ==', 'a', 'bc', 'nxgggggggg')));
  const pkNew = async () => { const k = await nodeCrypto.webcrypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); return Buffer.from(await nodeCrypto.webcrypto.subtle.exportKey('raw', k.publicKey)).toString('base64'); };
  const PV = await pkNew(), PA = await pkNew(), PX = await pkNew();
  const OWNER = 'nxaaaaaaaa', ME = 'nxgggggggg';
  const mkGuard = () => {
    const ctl = [], files = [];
    const g = Object.assign({}, fenixRecMixin, {
      store: { owners: { [OWNER]: { name: 'Ana', ep: 1, n: 2, t: 2, idx: 1, share: 'c2hhcmU=', bh: 'aa' } } },
      cfg: {}, requests: new Map(), ent: null,
      me: () => ME, _contacts: () => [{ nexoId: OWNER, name: 'Ana' }],
      _ctl(dev, o) { ctl.push({ dev, o: JSON.parse(JSON.stringify(o)) }); },
      _ensureLink: async (nx, dev) => dev,
      ble: { ackSystem: { sendFile: async (dev, id, data) => { files.push({ dev, id, data }); } }, net: { sendFenix: async () => {} }, _getDeviceState: () => ({ state: 'ready_to_chat' }) },
    });
    return { g, ctl, files };
  };
  const evReq = () => eventos.filter((e) => e.type === 'nexo:fenix:request').map((e) => e.detail);
  const fqnDe = (ctl, rid) => ctl.filter((c) => c.o.type === 'fqn' && String(c.o.rid) === rid).map((c) => c.o.ng);
  const fqcDe = (ctl, rid) => ctl.filter((c) => c.o.type === 'fqc' && String(c.o.rid) === rid).map((c) => c.o.c);
  const NN = {}; // azar del teléfono nuevo por rid
  // el teléfono nuevo (o el intermediario) contesta el compromiso con su azar
  const contesta = async (G, rid, from, dev) => { NN[rid] = Buffer.from(nodeCrypto.randomBytes(16)).toString('base64'); if (typeof G.g._onRecoveryCommitReply === 'function') await G.g._onRecoveryCommitReply({ type: 'fqr', rid, nn: NN[rid] }, from, dev); };
  const sasEv = (rid, X) => { const g = (X || G).g, k = [...g.requests.keys()].find((x) => x.indexOf(rid) === 0); return k && g.requests.get(k).sas; }; // SEG-M2: el evento ya no lleva el código

  // A + B + P + I: atacante 1 s antes (rid ATK, pk PA); víctima (rid VIC); la víctima pasa por un intermediario que cambia su pk por PX
  let G = mkGuard();
  eventos.length = 0;
  G.g._onRecoveryRequest({ type: 'fq', rid: 'atk1', pk: PA, nm: 'Ana' }, 'nxbbbbbbbb', 'BB:01', {});
  await sleep(1000);
  G.g._onRecoveryRequest({ type: 'fq', rid: 'vic1', pk: PX, nm: 'Ana' }, 'nxcccccccc', 'CC:01', {});
  await sleep(300);
  const reveladoAntes = G.ctl.some((c) => c.o.type === 'fqn');
  await contesta(G, 'atk1', 'nxbbbbbbbb', 'BB:01'); await contesta(G, 'vic1', 'nxcccccccc', 'CC:01');
  await sleep(300);
  const reqs = evReq();
  ok('A_ve_las_dos', reqs.some((x) => String(x.rid).indexOf('atk1') === 0) && reqs.some((x) => String(x.rid).indexOf('vic1') === 0), JSON.stringify(reqs.map((x) => x.rid)));
  const ngA = fqnDe(G.ctl, 'atk1'), ngV = fqnDe(G.ctl, 'vic1');
  ok('B_ng_por_peticion', ngA.length === 1 && ngV.length === 1 && ngA[0] !== ngV[0] && Buffer.from(String(ngA[0]), 'base64').length === 16, JSON.stringify({ ngA, ngV }));
  const cA = fqcDe(G.ctl, 'atk1'), cV = fqcDe(G.ctl, 'vic1');
  ok('B_compromiso_antes_y_revela_despues', !reveladoAntes && cA.length === 1 && cV.length === 1 && cA[0] === cmt(ngA[0], 'atk1', PA) && cV[0] === cmt(ngV[0], 'vic1', PX), JSON.stringify({ reveladoAntes, cA, cV }));
  let sA = null, sVguard = null, sVvict = null;
  if (fxSas && ngA[0] && ngV[0]) { sA = await fxSas(ngA[0], NN.atk1, 'atk1', PA, ME); sVguard = await fxSas(ngV[0], NN.vic1, 'vic1', PX, ME); sVvict = await fxSas(ngV[0], NN.vic1, 'vic1', PV, ME); }
  ok('A_codigos_distintos', !!sA && /^\d{6}$/.test(sA) && sasEv('atk1') === sA && sasEv('vic1') === sVguard && sA !== sVguard, JSON.stringify({ sA, sVguard, ev: [sasEv('atk1'), sasEv('vic1')] }));
  ok('I_intermediario_codigo_distinto', !!sVguard && sVguard !== sVvict);
  // S18 (P-23): el nombre que escribe quien pide NO se muestra (suplantación «Mamá»): el guardián lo descarta y la tarjeta dice «teléfono nuevo»
  ok('P_nombre_no_llega_a_la_tarjeta', reqs.length > 0 && reqs.every((x) => !x.name && !x.nmUnverified), JSON.stringify(reqs.map((x) => x.name)));
  // y el teléfono nuevo ya no lo manda (ni por Bluetooth ni por internet): se mira el código que arma el 'fq'
  const srcRec = require('fs').readFileSync(require('path').join(__dirname, '../../src/fenix/fenix_rec.js'), 'utf8');
  ok('P_fq_sin_nm_al_pedir', !/type: 'fq'[^\n]*\bnm:/.test(srcRec) && !/k: 'fq'[^\n]*\bnm:/.test(srcRec));
  // S18 resto (s2 del validador): el guardián solo ve SU nombre guardado; nada del fq, nunca el id (rojas a, c, d + la tarjeta f/e en el código de la UI)
  ok('S18a_req_sin_campo_nm', [...G.g.requests.values()].length > 0 && [...G.g.requests.values()].every((r) => !('nm' in r)));
  const eleccion = async (setup, rid, nmFq) => { const X = mkGuard(); setup(X.g); eventos.length = 0; X.g._onRecoveryRequest({ type: 'fq', rid: rid, pk: PV, nm: nmFq }, 'nxcccccccc', 'CC:90', {}); const r = [...X.g.requests.values()][0]; return r && r.choices; };
  const chA = await eleccion((g) => { g._contacts = () => []; g.store.owners[OWNER].name = ''; }, 'sa1', 'Mamá');
  ok('S18c_sin_nombre_guardado_queda_vacio_ni_id_ni_fq', !!chA && chA.length === 1 && chA[0].name === '' && JSON.stringify(chA).indexOf('Mamá') < 0 && chA[0].name !== OWNER.toUpperCase(), JSON.stringify(chA));
  const chB = await eleccion((g) => { g._contacts = () => []; g.store.owners[OWNER].name = 'Ana'; }, 'sb1', 'Mamá');
  ok('S18d_el_nombre_guardado_del_deposito_gana_al_del_fq', !!chB && chB[0].name === 'Ana', JSON.stringify(chB));
  const chC = await eleccion((g) => { g._contacts = () => [{ nexoId: OWNER, name: 'Anita' }]; }, 'sc1', 'Mamá');
  ok('S18d2_el_contacto_gana', !!chC && chC[0].name === 'Anita', JSON.stringify(chC));
  const srcUi = require('fs').readFileSync(require('path').join(__dirname, '../../src/ui/fenix_aviso_ui.js'), 'utf8');
  // S18 r1 (validador 06:45): un depósito posterior (época nueva / pk nueva tras recuperar) con otro nombre NO cambia el guardado, y un fq
  // de esa pk con otro nm tampoco: la tarjeta sigue con el nombre previo. El primer depósito sí fija el nombre.
  try {
    const { Fenix } = await importSrc('fenix/fenix.js');
    const put = (st, o, ep, name) => Fenix.prototype._onPut.call({ store: st, cfg: { maxBlob: 1e6, maxOwners: 50 }, _saveStore: async () => {} }, { o, share: 'ab'.repeat(32), blob: 'x', ep, name, idx: 1, n: 2, t: 2 }, o);
    const st = { owners: { [OWNER]: { name: 'Ana', ep: 1, n: 2, t: 2, idx: 1, share: 'c2hhcmU=', bh: 'aa' } } };
    await put(st, OWNER, 2, 'Mamá');
    const nuevo = 'nxdddddddd'; await put(st, nuevo, 1, 'Beto');
    const chR = await eleccion((g) => { g._contacts = () => []; g.store = st; }, 'sr1', 'Mamá');
    ok('S18r1_redeposito_no_cambia_nombre', st.owners[OWNER].name === 'Ana' && st.owners[OWNER].ep === 2 && st.owners[nuevo].name === 'Beto' && !!chR && chR[0].name === 'Ana', JSON.stringify({ o: st.owners[OWNER].name, n: st.owners[nuevo].name, chR }));
  } catch (e) { ok('S18r1_redeposito_no_cambia_nombre', false, String(e && e.message)); }
  // S18 c2 (revisora 06:40): ≥ 2 cuentas guardadas sin nombre → la tarjeta REAL dice «Alguien…» y «Es Persona 1/2», nunca el id ni el nm del fq
  try {
    const { JSDOM } = require('jsdom');
    global.document = new JSDOM('<!doctype html><body></body>').window.document;
    const oyentes = {}, addPrev = global.addEventListener;
    global.addEventListener = (n, f) => { oyentes[n] = f; };
    await importSrc('ui/fenix_aviso_ui.js');
    global.addEventListener = addPrev;
    global.bleInterface = { fenix: { answerRecovery: () => {} } };
    // conducta (revisora 06:40): esperando el código, 2 cuentas sin nombre → la tarjeta ya dice «Persona 1 / Persona 2»
    oyentes['nexo:fenix:request']({ detail: { rid: 'c2e', from: 'nxcccccccc', name: 'Mamá', choices: [{ nx: OWNER, name: '' }, { nx: 'nxbbbbbbbb', name: '' }] } });
    const espera = document.body.textContent || '';
    ok('S18c2_espera_dos_anonimas_persona1_persona2', /Persona 1 \/ Persona 2/.test(espera) && !/Alguien pide/.test(espera) && espera.indexOf('Mamá') < 0 && !/undefined/.test(espera), espera.slice(0, 160));
    oyentes['nexo:fenix:request']({ detail: { rid: 'c2e', done: true, choices: [] } });
    oyentes['nexo:fenix:request']({ detail: { rid: 'c2u', from: 'nxcccccccc', name: 'Mamá', choices: [{ nx: OWNER, name: '' }] } });
    const una = document.body.textContent || '';
    ok('S18c2_una_anonima_alguien', /Alguien pide recuperar una cuenta que guardas/.test(una) && una.indexOf('Mamá') < 0 && !/Persona/.test(una), una.slice(0, 160));
    oyentes['nexo:fenix:request']({ detail: { rid: 'c2u', done: true, choices: [] } });
    oyentes['nexo:fenix:request']({ detail: { rid: 'c2a', from: 'nxcccccccc', name: 'Mamá', choices: [{ nx: OWNER, name: '' }, { nx: 'nxbbbbbbbb', name: '' }], code: true } });
    const tarjeta = document.body.textContent || '', bot = [...document.querySelectorAll('#nexo-fenix-ask button')].map((b) => b.textContent);
    ok('S18c2_dos_anonimas_etiquetas_neutras', /Persona 1 \/ Persona 2/.test(tarjeta) && bot.includes('Es Persona 1') && bot.includes('Es Persona 2')
      && tarjeta.indexOf('Mamá') < 0 && tarjeta.toUpperCase().indexOf(OWNER.toUpperCase()) < 0 && tarjeta.toUpperCase().indexOf('NXBBBBBBBB') < 0 && !/undefined/.test(tarjeta), JSON.stringify({ bot, tarjeta: tarjeta.slice(0, 160) }));
  } catch (e) { ok('S18c2_dos_anonimas_etiquetas_neutras', false, String(e && e.message)); }
  ok('S18f_tarjeta_anonima_y_etiquetas_neutras', /fxq_req_anon/.test(srcUi) && /fxq_person/.test(srcUi) && /lab\(x, i\)/.test(srcUi) && !/fxq_claims/.test(srcUi) && !/dice llamarse/.test(srcUi));
  // sin «el código coincide» no sale nada (ni para la víctima con su código cambiado)
  const keyV = [...G.g.requests.keys()].find((k) => k.indexOf('vic1') === 0) || 'vic1';
  const keyA = [...G.g.requests.keys()].find((k) => k.indexOf('atk1') === 0) || 'atk1';
  await G.g.answerRecovery(keyV, OWNER);
  ok('I_sin_confirmar_no_sale', G.files.length === 0, 'files=' + G.files.length);
  // el usuario confirma el código de la del atacante por error de dedo NO es el caso: confirma la víctima real (sin intermediario)
  const H = mkGuard(); eventos.length = 0;
  H.g._onRecoveryRequest({ type: 'fq', rid: 'atk2', pk: PA, nm: 'Ana' }, 'nxbbbbbbbb', 'BB:02', {});
  await sleep(1000);
  H.g._onRecoveryRequest({ type: 'fq', rid: 'vic2', pk: PV, nm: 'Ana' }, 'nxcccccccc', 'CC:02', {});
  await sleep(300);
  await contesta(H, 'atk2', 'nxbbbbbbbb', 'BB:02'); await contesta(H, 'vic2', 'nxcccccccc', 'CC:02'); await sleep(200);
  const kV2 = [...H.g.requests.keys()].find((k) => k.indexOf('vic2') === 0) || 'vic2';
  await H.g.answerRecovery(kV2, OWNER, H.g.requests.get(kV2).sas);
  ok('A_trozo_solo_a_la_confirmada', H.files.length === 1 && H.files[0].dev === 'CC:02', JSON.stringify(H.files.map((f) => f.dev)));
  void keyA;

  // C: mismo rid con otra pk → no reemplaza
  const C = mkGuard(); eventos.length = 0;
  C.g._onRecoveryRequest({ type: 'fq', rid: 'rc1', pk: PV, nm: 'Ana' }, 'nxcccccccc', 'CC:03', {});
  await sleep(1100);
  C.g._onRecoveryRequest({ type: 'fq', rid: 'rc1', pk: PA, nm: 'Ana' }, 'nxbbbbbbbb', 'BB:03', {});
  await sleep(200);
  const kc = [...C.g.requests.entries()].filter(([k]) => k.indexOf('rc1') === 0);
  ok('C_no_reemplaza', kc.length >= 1 && kc[0][1].pk === PV && !kc.some(([, v]) => v.pk === PA && v.deviceId === 'CC:03'), JSON.stringify(kc.map(([k, v]) => [k, v.pk === PV ? 'PV' : 'PA', v.deviceId])));

  // D: dos pendientes con el MISMO código forzado → no sale nada
  const D = mkGuard(); eventos.length = 0;
  D.g._sasFor = async () => '123456'; // código forzado (gancho de prueba del diseño: el guardián calcula el código por aquí)
  D.g._onRecoveryRequest({ type: 'fq', rid: 'rd1', pk: PV, nm: 'Ana' }, 'nxcccccccc', 'CC:04', {});
  await sleep(1100);
  D.g._onRecoveryRequest({ type: 'fq', rid: 'rd2', pk: PA, nm: 'Ana' }, 'nxbbbbbbbb', 'BB:04', {});
  await sleep(300);
  await contesta(D, 'rd1', 'nxcccccccc', 'CC:04'); await contesta(D, 'rd2', 'nxbbbbbbbb', 'BB:04'); await sleep(200);
  for (const k of [...D.g.requests.keys()]) await D.g.answerRecovery(k, OWNER, '123456');
  ok('D_mismo_codigo_no_sale_nada', D.g.requests.size === 2 && D.files.length === 0, 'reqs=' + D.g.requests.size + ' files=' + D.files.length);

  // N: el teléfono nuevo contesta el compromiso con su azar, comprueba el Ng revelado y muestra el mismo código
  const nctl = [];
  const nuevo = Object.assign({}, fenixRecMixin, { recovery: { rid: 'vic9', pk: PV, sas: {}, pieces: {}, asked: {}, askedDev: { [ME]: 'GG:09' } }, _recoveryEvent() {}, _ctl(dev, o) { nctl.push(JSON.parse(JSON.stringify(o))); } });
  const ng9 = Buffer.from(nodeCrypto.randomBytes(16)).toString('base64');
  if (typeof nuevo._onRecoveryCommit === 'function') await nuevo._onRecoveryCommit({ type: 'fqc', rid: 'vic9', c: cmt(ng9, 'vic9', PV) }, ME, 'GG:09');
  const fqr = nctl.find((o) => o.type === 'fqr' && o.rid === 'vic9');
  ok('N_contesta_su_azar', !!fqr && Buffer.from(String(fqr.nn), 'base64').length === 16, JSON.stringify(nctl));
  // un Ng que no casa con el compromiso: sin código
  const otro = Buffer.from(nodeCrypto.randomBytes(16)).toString('base64');
  if (typeof nuevo._onRecoveryNonce === 'function') await nuevo._onRecoveryNonce({ type: 'fqn', rid: 'vic9', ng: otro }, ME);
  ok('N_ng_falso_sin_codigo', typeof nuevo._onRecoveryNonce === 'function' && !nuevo.recovery.sas[ME]);
  if (typeof nuevo._onRecoveryNonce === 'function') await nuevo._onRecoveryNonce({ type: 'fqn', rid: 'vic9', ng: ng9 }, ME);
  const s9 = fxSas && fqr ? await fxSas(ng9, fqr.nn, 'vic9', PV, ME) : null;
  ok('N_nuevo_mismo_codigo', !!s9 && nuevo.recovery.sas[ME] === s9, JSON.stringify({ s9, tiene: nuevo.recovery.sas[ME] }));

  // I2 (encargo de la revisora): intermediario con SUS DOS aportes (frente al guardián pone su pk y su Nn; frente a la víctima hace de
  // guardián con su propio compromiso). Con el orden SSP cada código queda fijado antes de que él vea el azar de la otra punta, así que
  // solo acierta por azar (1 en 10^6). Lo único que le daría control es CAMBIAR su aporte después de ver el del otro; se prueba que no
  // puede: (a) el guardián se queda con el PRIMER fqr (64 fqr más tras ver Ng no cambian ni el código ni el Ng revelado); (b) el
  // teléfono nuevo se queda con el PRIMER compromiso (un fqc nuevo tras mandar su Nn no se acepta: el Ng de ese otro compromiso no da
  // código); (c) un fqn sin compromiso previo no da código; (d) 10^4 vueltas del ataque completo con fxSas (validador 4f72bd2): ≤ 1 acierto (esperado 0,01;
  // con 0 exacto fallaría 1 vez de cada 100).
  const I = mkGuard(); eventos.length = 0;
  I.g._onRecoveryRequest({ type: 'fq', rid: 'mi1', pk: PX, nm: 'Ana' }, 'nxmmmmmmmm', 'MM:01', {});
  await sleep(300);
  await contesta(I, 'mi1', 'nxmmmmmmmm', 'MM:01'); await sleep(200);
  const ngI = fqnDe(I.ctl, 'mi1'), sasI0 = sasEv('mi1', I);
  for (let k = 0; k < 64; k++) { const nnK = Buffer.from(nodeCrypto.randomBytes(16)).toString('base64'); if (typeof I.g._onRecoveryCommitReply === 'function') await I.g._onRecoveryCommitReply({ type: 'fqr', rid: 'mi1', nn: nnK }, 'nxmmmmmmmm', 'MM:01'); }
  await sleep(200);
  const sasI1 = sasEv('mi1', I), ngI1 = fqnDe(I.ctl, 'mi1');
  const sasIok = fxSas && ngI[0] ? await fxSas(ngI[0], NN.mi1, 'mi1', PX, ME) : null;
  ok('I2_guardian_primer_fqr', !!sasIok && sasI0 === sasIok && sasI1 === sasIok && ngI1.length === 1, JSON.stringify({ sasI0, sasI1, sasIok, fqn: ngI1.length }));
  const vctl = [];
  const vict = Object.assign({}, fenixRecMixin, { recovery: { rid: 'mv1', pk: PV, sas: {}, pieces: {}, asked: {}, askedDev: { [ME]: 'GG:10' } }, _recoveryEvent() {}, _ctl(dev, o) { vctl.push(JSON.parse(JSON.stringify(o))); } });
  // (c) fqn sin compromiso previo
  const ngSuelto = Buffer.from(nodeCrypto.randomBytes(16)).toString('base64');
  if (typeof vict._onRecoveryNonce === 'function') await vict._onRecoveryNonce({ type: 'fqn', rid: 'mv1', ng: ngSuelto }, ME);
  ok('I2_fqn_sin_compromiso_sin_codigo', typeof vict._onRecoveryNonce === 'function' && !vict.recovery.sas[ME]);
  const ngM1 = Buffer.from(nodeCrypto.randomBytes(16)).toString('base64'), ngM2 = Buffer.from(nodeCrypto.randomBytes(16)).toString('base64');
  if (typeof vict._onRecoveryCommit === 'function') { await vict._onRecoveryCommit({ type: 'fqc', rid: 'mv1', c: cmt(ngM1, 'mv1', PV) }, ME, 'GG:10'); await vict._onRecoveryCommit({ type: 'fqc', rid: 'mv1', c: cmt(ngM2, 'mv1', PV) }, ME, 'GG:10'); }
  const fqrV = vctl.filter((o) => o.type === 'fqr' && o.rid === 'mv1');
  if (typeof vict._onRecoveryNonce === 'function') await vict._onRecoveryNonce({ type: 'fqn', rid: 'mv1', ng: ngM2 }, ME);
  ok('I2_nuevo_primer_compromiso', fqrV.length === 1 && !vict.recovery.sas[ME], JSON.stringify({ fqr: fqrV.length, sas: vict.recovery.sas[ME] }));
  let aciertos = 0, vueltas = 0;
  if (fxSas) {
    for (let k = 0; k < 10000; k++) {
      const rid = 'mz' + k, r16 = () => Buffer.from(nodeCrypto.randomBytes(16)).toString('base64');
      const ngG = r16(), nnM = r16(), ngM = r16(), nnV = r16(); // cada aporte fijado antes de ver el del otro (orden SSP)
      const sG = await fxSas(ngG, nnM, rid, PX, ME), sV = await fxSas(ngM, nnV, rid, PV, ME);
      vueltas++; if (sG === sV) aciertos++;
    }
  }
  ok('I2_solo_por_azar', vueltas === 10000 && aciertos <= 1, 'aciertos=' + aciertos + '/' + vueltas);

  // F: el compromiso no sale (q.cP rechazada)
  const sueltas = []; const alSoltar = (e) => sueltas.push(String(e && e.message || e)); process.on('unhandledRejection', alSoltar);
  const Fq = mkGuard(); eventos.length = 0;
  let fallar = 1; const ctlF = Fq.g._ctl;
  Fq.g._ctl = function (dev, o) { if (o.type === 'fqc' && fallar > 0) { fallar--; throw new Error('enlace caído'); } return ctlF.call(this, dev, o); };
  Fq.g._onRecoveryRequest({ type: 'fq', rid: 'rf1', pk: PV, nm: 'Ana' }, 'nxcccccccc', 'CC:05', {});
  await sleep(2500);
  ok('F_reintenta_el_compromiso', fqcDe(Fq.ctl, 'rf1').length === 1 && sueltas.length === 0, JSON.stringify({ fqc: fqcDe(Fq.ctl, 'rf1').length, sueltas }));
  // nunca sale: la petición se olvida y el MISMO fq vuelve a entrar (con su compromiso)
  const Fz = mkGuard(); eventos.length = 0;
  let siempre = true; const ctlZ = Fz.g._ctl;
  Fz.g._ctl = function (dev, o) { if (o.type === 'fqc' && siempre) throw new Error('enlace caído'); return ctlZ.call(this, dev, o); };
  Fz.g._onRecoveryRequest({ type: 'fq', rid: 'rf2', pk: PV, nm: 'Ana' }, 'nxcccccccc', 'CC:06', {});
  await sleep(4000);
  const olvidada = ![...Fz.g.requests.keys()].some((k) => k.indexOf('rf2') === 0) && evReq().some((x) => String(x.rid).indexOf('rf2') === 0 && x.done === true);
  siempre = false;
  Fz.g._onRecoveryRequest({ type: 'fq', rid: 'rf2', pk: PV, nm: 'Ana' }, 'nxcccccccc', 'CC:06', {});
  await sleep(300);
  ok('F_sin_salir_se_olvida_y_reintenta', olvidada && fqcDe(Fz.ctl, 'rf2').length === 1 && sueltas.length === 0, JSON.stringify({ olvidada, fqc: fqcDe(Fz.ctl, 'rf2').length, sueltas }));
  process.removeListener('unhandledRejection', alSoltar);

  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXFQ ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXFQ ' + JSON.stringify({ prueba: 'fenixfq', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
