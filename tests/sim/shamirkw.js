// S #6 / S-2 (dueño 20-12, opción (a); diseño docs/diseños_grandes/s6_shamir_kw.md, APR + CONF v2): lo de Google con guardianes NO se abre con UN
// guardián. W (32 B) se reparte t-de-n (Shamir, GF(2^8)) con t = max(2, t); v4: g.kw sin g.kb; AAD = v4|n|t|ep|nx; i = 0 se rechaza; n = 1 exige
// además el PIN (Argon2id); la migración rota M (un blob v3 viejo + kb de un guardián abre la M vieja, nunca la cuenta nueva).
// API que fija esta prueba (copia_cripto.js): kwReparto(W_hex, n, t) → [{ i, v }]; entradasBS(acc, L, { pin?, kb?, kw: { W, n, t, ep } }, M);
// bsAbrirCandado(info, { a2?, kbs?, kws: [{ i, v, ep }] }). Sin radio. Uso: node shamirkw.js
'use strict';
const { webcrypto } = require('crypto');
const { importSrc } = require('./srcmod');
(async () => {
  global.window = global; if (!global.crypto) global.crypto = webcrypto;
  const CC = await importSrc('fenix/copia_cripto.js'), R = await importSrc('fenix/fenix_regla.js');
  const hx = (u) => Buffer.from(u).toString('hex'), rnd = () => hx(webcrypto.getRandomValues(new Uint8Array(32)));
  const r = { prueba: 'shamirkw' };
  const acc = { nexoId: 'NXABCDEFGH', identity: { x: 1 }, contacts: [{ nexoId: 'nx12345678', name: 'B' }] };
  const sal = hx(webcrypto.getRandomValues(new Uint8Array(16))), PIN = '24681357';
  const a2 = hx(await R.fxPinKey(PIN, sal, R.FX_PIN_A2)), pin = { s: sal, i: R.FX_PIN_A2, a2 };
  const L = CC.llaveNueva(), kb = rnd(), W = rnd();
  const ok = async (f) => { try { return !!(await f()); } catch (e) { return false; } };
  const no = async (f) => !(await ok(f));
  const sellar = async (kw, M, extra) => { const e = await CC.entradasBS(acc, L, Object.assign({ pin, kb, kw }, extra || {}), M); return { e, info: await CC.leerBS(e.entradas) }; };
  const abre = (info, cred) => async () => (await CC.bsAbrirCandado(info, cred)).acc;
  const partes = async (n, t) => { try { return await CC.kwReparto(W, n, t); } catch (e) { return Array.from({ length: n }, (_, k) => ({ i: k + 1, v: '00'.repeat(32) })); } }; // sin kwReparto aún: partes vacías (la roja falla por K1/K2…, no por un TypeError)
  const M = CC.llaveNueva();
  // K1 (PoC #6): con v4 ya NO hay g.kb: la kb de UN guardián (o de todos) no abre nada
  const A = await sellar({ W, n: 3, t: 2, ep: 1 }, M);
  r.K1_sin_gkb = await ok(async () => A.info._v === 4 && !A.info._g.kb && !!A.info._g.kw);
  r.K1_kb_no_abre = await no(abre(A.info, { kbs: [kb, '00'.repeat(32)] }));
  const p = await partes(3, 2);
  // K2 umbral: t−1 no, t distintas sí; repetida ×2 cuenta 1; i = 0 rechazado; t = max(2, t) (t=1 pide 2)
  r.K2_una_no = await no(abre(A.info, { kws: [{ i: p[0].i, v: p[0].v, ep: 1 }] }));
  r.K2_repetida_no = await no(abre(A.info, { kws: [{ i: p[0].i, v: p[0].v, ep: 1 }, { i: p[0].i, v: p[0].v, ep: 1 }] }));
  r.K2_dos_si = await ok(abre(A.info, { kws: [{ i: p[0].i, v: p[0].v, ep: 1 }, { i: p[2].i, v: p[2].v, ep: 1 }] }));
  r.K2_i0_no = await no(abre(A.info, { kws: [{ i: 0, v: W, ep: 1 }, { i: p[1].i, v: p[1].v, ep: 1 }] }));
  const B1 = await sellar({ W, n: 3, t: 1, ep: 1 }, M); const p1 = await partes(3, 1);
  r.K2_t1_pide_2 = (await no(abre(B1.info, { kws: [{ i: p1[0].i, v: p1[0].v, ep: 1 }] }))) && (B1.info._g.kw.t === 2);
  // K3 épocas: partes de otra época no mezclan; AAD con n/t/ep/nx alterado falla
  r.K3_ep_distinta_no = await no(abre(A.info, { kws: [{ i: p[0].i, v: p[0].v, ep: 1 }, { i: p[1].i, v: p[1].v, ep: 2 }] }));
  const h = JSON.parse(Buffer.from(A.e.entradas.nexbeat_l, 'base64').toString());
  const tocar = (campo, val) => { const x = JSON.parse(JSON.stringify(h)); x.g.kw[campo] = val; const en = Object.assign({}, A.e.entradas, { nexbeat_l: Buffer.from(JSON.stringify(x)).toString('base64') }); return CC.leerBS(en); };
  const dos = { kws: [{ i: p[0].i, v: p[0].v, ep: 1 }, { i: p[1].i, v: p[1].v, ep: 1 }] };
  r.K3_aad_n = await no(async () => abre(await tocar('n', 4), dos)());
  r.K3_aad_t = await no(async () => abre(await tocar('t', 3), dos)());
  r.K3_aad_ep = await no(async () => abre(await tocar('ep', 2), dos)());
  // K4 n = 1: sin PIN no abre, con PIN sí; la vía PIN+Google (g.pin) no cambia
  const U = await sellar({ W, n: 1, t: 1, ep: 1 }, M); const pu = await partes(1, 1);
  r.K4_n1_sin_pin_no = await no(abre(U.info, { kws: [{ i: pu[0].i, v: pu[0].v, ep: 1 }] }));
  r.K4_n1_con_pin_si = await ok(abre(U.info, { a2, kws: [{ i: pu[0].i, v: pu[0].v, ep: 1 }] }));
  r.K4_pin_solo_igual = await ok(abre(A.info, { a2 }));
  // K5 rotación: blob v3 VIEJO (M_vieja, sin kw) + kb abre M_vieja, pero la cuenta nueva (M nueva, v4) no se abre con ese kb
  const Mv = CC.llaveNueva(), V3 = await CC.entradasBS(acc, L, { pin, kb }, Mv), vi = await CC.leerBS(V3.entradas);
  const Mn = CC.llaveNueva(), N4 = await sellar({ W, n: 3, t: 2, ep: 2 }, Mn);
  r.K5_v3_viejo_abre_M_vieja = (await ok(abre(vi, { kbs: [kb] }))) && (await CC.bsAbrirCandado(vi, { kbs: [kb] })).M === Mv;
  r.K5_nueva_no_abre_con_kb = await no(abre(N4.info, { kbs: [kb] }));
  r.K5_M_distinta = Mv !== Mn;
  // K6 compat: v3 de un kb solo se rechaza si la lista tiene ≥2 guardianes (higiene): opción { guardianes: 2 }
  r.K6_v3_con_2_rechazada = await no(abre(vi, { kbs: [kb], guardianes: 2 }));
  // Revisora 11:28 + opción C (diseño APR + CONF q1–q5, c6baaf0), lógica pura en copia_kw.js:
  let KQ = null; try { KQ = await importSrc('fenix/copia_kw.js'); } catch (e) { r.sin_copia_kw = String(e.message).substring(0, 60); }
  const f = (fn) => { try { return fn(); } catch (e) { return false; } };
  // K7 (2) las partes de W se filtran por el dueño de la copia antes de combinar: una ajena con ep|i válido no tapa la buena
  r.K7_kws_por_dueno = !!KQ && f(() => { const x = KQ.kwsDeDueno({ nxaaaaaaaa: { '1|1': 'ab'.repeat(32) }, nxbbbbbbbb: { '1|2': 'cd'.repeat(32) } }, 'NXAAAAAAAA'); return x.length === 1 && x[0].i === 1 && x[0].ep === 1 && x[0].v === 'ab'.repeat(32); });
  // K8 (3) el guardián no pisa su parte con una de época menor
  r.K8_kw_no_baja_ep = !!KQ && f(() => { const cur = { kw: { i: 1, v: 'ab'.repeat(32), ep: 3 } }; const a = KQ.kwGuardar(cur, { kw: { i: 1, v: 'cd'.repeat(32), ep: 2 } }), b = KQ.kwGuardar(cur, { kw: { i: 2, v: 'ef'.repeat(32), ep: 4 } }); return a.ep === 3 && a.v === 'ab'.repeat(32) && b.ep === 4 && KQ.kwGuardar(null, { kw: { i: 0, v: 'ab'.repeat(32), ep: 1 } }) === null; });
  // K9 opción C: con W y guardianes vivos, < tw con parte y sin PIN Argon2id → «pendiente» (no se borra ni se sube: la v3 queda congelada);
  // con PIN → 'pin' (sella ya por PIN + Google); ≥ tw con parte → 'kw'; PBKDF2 viejo = sin PIN (q5)
  const est = (con, n, t) => ({ kw: 'ab'.repeat(32), kwEp: 2, n, t, nodes: { a: { kwEp: con > 0 ? 2 : 1 }, b: { kwEp: con > 1 ? 2 : 1 }, c: { kwEp: 1 } } });
  r.K9_pendiente = !!KQ && f(() => KQ.copiaKwEstado(est(1, 3, 2), false) === 'pendiente' && KQ.copiaKwEstado(est(0, 3, 2), false) === 'pendiente');
  r.K9_con_pin = !!KQ && f(() => KQ.copiaKwEstado(est(1, 3, 2), true) === 'pin');
  r.K9_completan = !!KQ && f(() => KQ.copiaKwEstado(est(2, 3, 2), false) === 'kw' && KQ.copiaKwEstado(est(2, 3, 2), true) === 'kw');
  r.K9_sin_guardianes = !!KQ && f(() => KQ.copiaKwEstado({ kw: 'ab'.repeat(32), kwEp: 1, n: 1, t: 1, nodes: {} }, false) === null);
  // K10 el aviso «crea tu PIN» sale 1 vez; «Ahora no» lo calla 7 días; la línea de Ajustes no se apaga al posponer (q4)
  const D = 86400000, t0 = 1797000000000;
  r.K10_aviso = !!KQ && f(() => KQ.kwAvisoToca({}, t0) && !KQ.kwAvisoToca({ pinPideAt: t0 }, t0 + 6 * D) && KQ.kwAvisoToca({ pinPideAt: t0 }, t0 + 7 * D + 1));
  const keys = Object.keys(r).filter((k) => /^K\d/.test(k));
  r.fallan = keys.filter((k) => r[k] !== true);
  r.resultado = r.fallan.length === 0 ? 'OK' : 'FALLO';
  console.log('SHAMIRKW ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
