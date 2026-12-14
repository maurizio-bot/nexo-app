// S7a (seguridad 3341: fq/H4 + P-23; diseño 16 E2, LISTO 9c752d7; APROBACIONES c25b8ea): la petición de recuperación ('fq') no está atada
// a quien está en persona: gana la primera (fenix_rec.js «una a la vez»), su `pk` no se comprueba y el trozo va cifrado a esa `pk`. Un
// atacante cerca que pide 1 s antes que la víctima recibe el trozo. Arreglo (como Bluetooth SSP «Numeric Comparison» y ZRTP RFC 6189
// §4.4.1.1: la clave queda fija ANTES de conocer el número): por cada petición el guardián saca un número al azar NUEVO (Ng, 16 bytes),
// se lo manda (fqn) solo después de fijar su `pk`, y los dos muestran SAS = 6 cifras de HMAC-SHA256(Ng, "NEXO-FQSAS-v1|"‖rid‖pk‖guardián).
// Sin «el código coincide» no sale nada.
//  A  (a del diseño) atacante pide 1 s antes con otra pk → el guardián ve LAS DOS peticiones, cada una con su código; el trozo solo sale a
//     la que el usuario confirma y cifrado a SU pk.
//  B  (b) Ng distinto por petición (contar Ng distintos = peticiones), de 16 bytes, mandado DESPUÉS de fijar la pk (ningún fqn sin su fq).
//  C  (c) mismo rid con otra pk → no reemplaza la guardada.
//  D  (d) dos pendientes con el MISMO código (forzado) → se anulan las dos: no sale nada.
//  I  (cond. 1 de la revisora) intermediario que cambia la pk de la víctima → el código del guardián ≠ el que ve la víctima, y sin
//     confirmación no hay entrega.
//  N  el teléfono nuevo calcula y muestra el mismo código al recibir fqn (recovery.sas[guardián]).
//  P  (P-23) el nombre que trae la petición se muestra como «dice llamarse» (unverified), no como identidad.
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
  const { fenixRecMixin } = await importSrc('fenix/fenix_rec.js');
  const pure = await importSrc('fenix/fenix_pure.js');
  const fxSas = pure.fxSas;
  ok('U_fxSas_existe', typeof fxSas === 'function');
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
  const sasEv = (rid) => { const d = evReq().filter((x) => String(x.rid).indexOf(rid) === 0).pop(); return d && d.sas; };

  // A + B + P + I: atacante 1 s antes (rid ATK, pk PA); víctima (rid VIC); la víctima pasa por un intermediario que cambia su pk por PX
  let G = mkGuard();
  eventos.length = 0;
  G.g._onRecoveryRequest({ type: 'fq', rid: 'atk1', pk: PA, nm: 'Ana' }, 'nxbbbbbbbb', 'BB:01', {});
  await sleep(1000);
  G.g._onRecoveryRequest({ type: 'fq', rid: 'vic1', pk: PX, nm: 'Ana' }, 'nxcccccccc', 'CC:01', {});
  await sleep(300);
  const reqs = evReq();
  ok('A_ve_las_dos', reqs.some((x) => String(x.rid).indexOf('atk1') === 0) && reqs.some((x) => String(x.rid).indexOf('vic1') === 0), JSON.stringify(reqs.map((x) => x.rid)));
  const ngA = fqnDe(G.ctl, 'atk1'), ngV = fqnDe(G.ctl, 'vic1');
  ok('B_ng_por_peticion', ngA.length === 1 && ngV.length === 1 && ngA[0] !== ngV[0] && Buffer.from(String(ngA[0]), 'base64').length === 16, JSON.stringify({ ngA, ngV }));
  ok('B_ng_tras_la_pk', G.ctl.filter((c) => c.o.type === 'fqn').every((c) => G.g.requests.has(String(c.o.rid)) || [...G.g.requests.keys()].some((k) => k.indexOf(String(c.o.rid)) === 0)));
  let sA = null, sVguard = null, sVvict = null;
  if (fxSas && ngA[0] && ngV[0]) { sA = await fxSas(ngA[0], 'atk1', PA, ME); sVguard = await fxSas(ngV[0], 'vic1', PX, ME); sVvict = await fxSas(ngV[0], 'vic1', PV, ME); }
  ok('A_codigos_distintos', !!sA && /^\d{6}$/.test(sA) && sasEv('atk1') === sA && sasEv('vic1') === sVguard && sA !== sVguard, JSON.stringify({ sA, sVguard, ev: [sasEv('atk1'), sasEv('vic1')] }));
  ok('I_intermediario_codigo_distinto', !!sVguard && sVguard !== sVvict);
  ok('P_nombre_dice_llamarse', reqs.every((x) => x.nmUnverified === true || x.claimed === true), JSON.stringify(reqs.map((x) => Object.keys(x))));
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
  const kV2 = [...H.g.requests.keys()].find((k) => k.indexOf('vic2') === 0) || 'vic2';
  await H.g.answerRecovery(kV2, OWNER, true);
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
  for (const k of [...D.g.requests.keys()]) await D.g.answerRecovery(k, OWNER, true);
  ok('D_mismo_codigo_no_sale_nada', D.g.requests.size === 2 && D.files.length === 0, 'reqs=' + D.g.requests.size + ' files=' + D.files.length);

  // N: el teléfono nuevo muestra el mismo código al recibir fqn
  const nuevo = Object.assign({}, fenixRecMixin, { recovery: { rid: 'vic9', pk: PV, sas: {}, pieces: {}, asked: {} }, _recoveryEvent() {} });
  const ng9 = Buffer.from(nodeCrypto.randomBytes(16)).toString('base64');
  if (typeof nuevo._onRecoveryNonce === 'function') await nuevo._onRecoveryNonce({ type: 'fqn', rid: 'vic9', ng: ng9 }, ME);
  const s9 = fxSas ? await fxSas(ng9, 'vic9', PV, ME) : null;
  ok('N_nuevo_mismo_codigo', !!s9 && nuevo.recovery.sas[ME] === s9, JSON.stringify({ s9, tiene: nuevo.recovery.sas[ME] }));

  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXFQ ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXFQ ' + JSON.stringify({ prueba: 'fenixfq', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
