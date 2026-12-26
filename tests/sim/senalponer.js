// F-104, paso 5: señalar y quitar la señal desde el teléfono, contra el servicio de verdad. Sin pantalla (la pantalla: senalpantalla.js).
//  N1 al señalar no sale nada hasta pasada una espera al azar de 1 a 24 h, y sale una vez · N2 lo que sale no dice quién ni para quién era
//  N3 desbloquear antes de que salga: no sale nunca · N4 desbloquear después: se quita en el servicio y no queda nada en el teléfono
//  N5 el servicio no contesta: se guarda y sale luego, sin insistir · N6 con la cuenta recuperada se puede quitar · N7 con «Usar Tor siempre» sale por Tor
//  N8 «señalada» se pregunta una vez al recibirla, no en cada repintado, y sin respuesta no se dice nada · N12 otra señalada cuya huella empieza igual (14 letras) no la marca
//  N13 volver a señalar tras quitarla vale, y la petición vieja no · N14 si una petición se cuelga, las demás salen · N15 varias pendientes a la vez no salen juntas
//  N16 señalada, desbloqueada sin red y vuelta a señalar y desbloquear: se quita · N17 con una copia vieja se quita la de ahora
//  N18 vuelve a contar aunque la vez anterior llevara un número de más adelante · N19 desbloquear mientras se firma la anula
//  N20 y también con la copia hecha antes de salir y otra identidad · N22 si se borra la memoria de la vista web vuelve del archivo
//  N23 señalarla otra vez con otra pareja no deja puesta la primera · N21 por Tor se espera más
//  N9 sin servicio no se puede señalar
//  N10 si no se sabe si llegó, al desbloquear se manda quitarla · N11 quitarla quedó pendiente y se cambia de teléfono: con la cuenta recuperada se quita
'use strict';
const { importSrc } = require('./srcmod'), nube = require('./_senalnube');
const LOG = console.log, { cuenta, vale: deA } = nube;
(async () => {
  const r = { prueba: 'senalponer' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info !== undefined ? ' ' + String(info).slice(0, 300) : '')); };
  const disk = {}, ls = {}, H1 = 3600000, DIA = 24 * H1; let ahora = Date.UTC(2027, 0, 10, 12); Date.now = () => ahora;
  const plug = { loadFromFile: async ({ filename }) => (filename in disk ? { exists: true, content: disk[filename] } : { exists: false, content: '' }), saveToFile: async ({ filename, content }) => { disk[filename] = content; return {}; } };
  global.localStorage = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } };
  const oyen = {}; global.CustomEvent = class { constructor(t, o) { this.type = t; this.detail = (o || {}).detail; } };
  global.window = { crypto: globalThis.crypto, Capacitor: { Plugins: { NexoBLE: plug } }, addEventListener(t, f) { (oyen[t] = oyen[t] || []).push(f); }, removeEventListener() {}, dispatchEvent(e) { (oyen[e.type] || []).forEach((f) => f(e)); return true; }, vaultLoadContacts: () => [], vaultSaveContacts() {} };
  if (!process.env.DBG) { console.log = () => {}; console.warn = () => {}; }
  try {
    const C = await importSrc('vault/e2e_crypto.js'); await C.initE2E(); const PK = C.e2eMyPublicKey();
    const S = await importSrc('core/senal/servicio.js'), Z = await importSrc('core/senal/senalar.js'), BK = await importSrc('ui/bloqueo.js'), CD = await importSrc('fenix/cuenta_datos.js');
    const YO = 'nx5r0000aa', vale = (c) => deA(c, { k: PK });
    const n = await nube(); let modo = 'bien', sale = [], porTor = 0;
    const va = async (url, init) => { sale.push(JSON.parse(init.body)); if (modo === 'viejo') return new Response('{}', { status: 400 }); if (modo === 'sinred') throw new Error('red'); const x = await n.pide(init.body); if (modo === 'corta') throw new Error('se cortó'); return x; };
    global.fetch = va; let tor = false;
    const net = { senderUrl: () => 'https://w.test/', torAlways: () => tor, wakeFetch: () => (tor ? async (u, i) => { porTor++; const x = await va(u, i); return { status: x.status }; } : undefined) };
    const pasa = async (ms, paso) => { const fin = ahora + ms; while (ahora < fin) { ahora = Math.min(fin, ahora + (paso || H1 / 2)); await Z.senalRepasa(net); } };
    const hay = (c) => n.guardado().includes(c.h), bloquea = async (c, va) => { await Z.senala(c.nx, va); BK.setBlocked(c.nx, true, 'X'); };
    const A = await cuenta('nxaaaaaaa1'), vA = await vale(A);
    ok('N9_sin_servicio_no_se_ofrece', Z.puedeSenalar(vA) === false && Z.puedeSenalar(null) === false);
    await S.pideFecha(net, PK); ok('N9b_con_servicio_y_vale_si', Z.puedeSenalar(vA) === true && Z.puedeSenalar(null) === false); sale = [];

    await bloquea(A, vA); await pasa(0.98 * H1); const antes = sale.length; await S.reiniciaSenal(); await pasa(24 * H1);
    ok('N1_espera_al_azar_y_una_vez', antes === 0 && sale.length === 1 && hay(A) && Z.senalado(A.nx), [antes, sale.length]);
    await pasa(5 * DIA, DIA); ok('N1b_no_se_repite', sale.length === 1, sale.length);
    const horas = []; for (let i = 0; i < 40; i++) { const q = 'nxbbbbbb' + String(i).padStart(2, '0'); await Z.senala(q, vA); horas.push(Z.senalCuando(q) - ahora); Z.quitaSenal(q); }
    ok('N1c_entre_1_y_24_h', horas.every((x) => x >= H1 && x <= DIA) && new Set(horas).size > 30, horas.slice(0, 5));
    const t1 = JSON.stringify(sale[0]); ok('N2_no_dice_quien', Object.keys(sale[0]).sort().join() === 'g,senal' && Object.keys(sale[0].senal).sort().join() === 'f,k,n,q' && !t1.includes(vA.s) && !t1.includes(PK) && !t1.toLowerCase().includes(YO), t1);
    BK.setBlocked(A.nx, false); await pasa(H1); ok('N4_desbloquear_la_quita', !hay(A) && !Z.senalado(A.nx) && sale.length === 2 && !ls.nexo_senal.includes(A.k), [hay(A), sale.length]);
    sale = []; const B = await cuenta('nxccccccc1'), vB = await vale(B); await bloquea(B, vB); BK.setBlocked(B.nx, false); await pasa(2 * DIA); ok('N3_antes_de_salir_no_sale', sale.length === 0 && !Z.senalado(B.nx), sale.length);
    modo = 'sinred'; await bloquea(B, vB); await pasa(DIA); const s1 = sale.length; modo = 'viejo'; await pasa(3 * DIA); const s2 = sale.length; modo = 'bien'; await pasa(2 * DIA);
    ok('N5_sin_respuesta_sale_luego', s1 >= 1 && s1 <= 24 && s2 - s1 <= 4 && hay(B), [s1, s2]);
    // N6: la cuenta en otro teléfono
    disk['nexo_e2e_identity.json'] = disk['nexo_e2e_identity.json'] || '{}'; const acc = JSON.parse(JSON.stringify(await CD.cuentaLeer({ localNexoId: YO, localDeviceName: 'X' }, [])));
    for (const k in ls) delete ls[k]; delete disk['nexo_senal.json']; await S.reiniciaSenal(); const vacio = !Z.senalado(B.nx); await CD.cuentaEscribirLlaves(acc, async () => {}, { sinLlaves: true });
    const vuelve = Z.senalado(B.nx); BK.setBlocked(B.nx, true, 'X'); BK.setBlocked(B.nx, false); await pasa(H1); ok('N6_recuperada_se_puede_quitar', vacio && vuelve && !hay(B), [vacio, vuelve, hay(B)]);
    const D = await cuenta('nxddddddd1'), vD = await vale(D); await S.pideFecha(net, PK); await bloquea(D, vD); modo = 'corta'; for (let i = 0; i < 60 && !hay(D); i++) await pasa(H1 / 2); modo = 'bien'; const lleg = hay(D); BK.setBlocked(D.nx, false); await pasa(2 * H1);
    ok('N10_no_se_sabe_si_llego', lleg && !hay(D), [lleg, hay(D)]);
    await bloquea(D, vD); await pasa(DIA); const puso = hay(D); modo = 'sinred'; BK.setBlocked(D.nx, false); await pasa(H1); const acc2 = JSON.parse(JSON.stringify(await CD.cuentaLeer({ localNexoId: YO, localDeviceName: 'X' }, [])));
    for (const k in ls) delete ls[k]; delete disk['nexo_senal.json']; await S.reiniciaSenal(); modo = 'bien'; await CD.cuentaEscribirLlaves(acc2, async () => {}, { sinLlaves: true }); const dice = Z.senalado(D.nx); await pasa(25 * H1);
    ok('N11_pendiente_de_quitar_en_la_copia', puso && !dice && !hay(D) && !ls.nexo_senal.includes(D.k), [puso, dice, hay(D)]); await S.pideFecha(net, PK);
    tor = true; await bloquea(D, vD); await pasa(DIA); ok('N7_por_tor', porTor === 1 && hay(D), porTor);
    BK.setBlocked(D.nx, false); await pasa(H1); tor = false;
    sale = []; await bloquea(D, vD); await pasa(DIA); const pone1 = sale[0]; BK.setBlocked(D.nx, false); await pasa(H1); const fuera = !hay(D); await n.pide(pone1); const sigue = !hay(D); await bloquea(D, vD); await pasa(DIA); const otra = hay(D); BK.setBlocked(D.nx, false); await pasa(H1);
    ok('N13_volver_a_senalar', !!pone1 && fuera && sigue && otra && !hay(D), [fuera, sigue, otra, hay(D)]);
    const copia = async () => JSON.parse(JSON.stringify(await CD.cuentaLeer({ localNexoId: YO, localDeviceName: 'X' }, []))), otroTel = async (c) => { for (const k in ls) delete ls[k]; delete disk['nexo_senal.json']; await S.reiniciaSenal(); await CD.cuentaEscribirLlaves(c, async () => {}, { sinLlaves: true }); await S.pideFecha(net, PK); };
    const G = await cuenta('nxhhhhhhh1'), vG = await vale(G); await bloquea(G, vG); await pasa(DIA); const g1 = hay(G), cg = await copia(); modo = 'sinred'; BK.setBlocked(G.nx, false); await Z.senalRepasa(net); modo = 'bien'; await bloquea(G, vG); BK.setBlocked(G.nx, false); await pasa(26 * H1);
    ok('N16_se_quita_tambien_la_de_antes', g1 && !hay(G), [g1, hay(G)]);
    await bloquea(G, vG); await pasa(DIA); const g2 = hay(G); await otroTel(cg); BK.setBlocked(G.nx, true, 'X'); BK.setBlocked(G.nx, false); await pasa(26 * H1); ok('N17_con_la_copia_vieja_se_quita', g2 && !hay(G), [g2, hay(G)]);
    ahora += 60 * DIA; await bloquea(G, vG); await pasa(DIA); BK.setBlocked(G.nx, false); await pasa(H1); const g3 = hay(G); ahora -= 60 * DIA; await bloquea(G, vG); await pasa(DIA); const g4 = hay(G); BK.setBlocked(G.nx, false); await pasa(H1);
    ok('N18_reloj_adelantado_antes', !g3 && g4 && !hay(G), [g3, g4, hay(G)]);
    const fi = Z.senala(G.nx, vG); Z.quitaSenal(G.nx); await fi; const g5 = Z.senalado(G.nx); await pasa(26 * H1); ok('N19_desbloquear_mientras_firma', !g5 && !hay(G), [g5, hay(G)]);
    // N20: la copia se hizo antes de que saliera, salió tarde, y la cuenta vuelve con otra identidad (solo queda la firma guardada)
    const J = await cuenta('nxjjjjjjj1'); await bloquea(J, await vale(J)); const cj = await copia(); cj.sq.forEach((a) => { if (a[0] === J.nx) a[5] = 'AAAAAAAAAAAAAAAAAAAAAA=='; }); ahora += 9 * DIA; await Z.senalRepasa(net); const j1 = hay(J);
    await otroTel(cj); BK.setBlocked(J.nx, true, 'X'); BK.setBlocked(J.nx, false); await pasa(26 * H1); ok('N20_con_otra_identidad_se_quita', j1 && !hay(J), [j1, hay(J)]);
    await bloquea(J, await vale(J)); await pasa(DIA); const j2 = hay(J); delete ls.nexo_senal; const lee = S.reiniciaSenal(); await Promise.all([lee, Z.senalRepasa(net)]); const j3 = Z.senalado(J.nx); BK.setBlocked(J.nx, false); await pasa(H1); ok('N22_borrada_la_memoria_queda_el_archivo', j2 && j3 && !hay(J), [j2, j3, hay(J)]); await S.pideFecha(net, PK);
    const cuantasJ = () => n.guardado().split(J.h).length - 1; await bloquea(J, await vale(J)); await pasa(DIA); const j4 = hay(J); modo = 'sinred'; BK.setBlocked(J.nx, false); await Z.senalRepasa(net); modo = 'bien'; await bloquea(J, await deA(J, { k: PK }, 7)); await otroTel(await copia()); await pasa(3 * DIA); const j5 = cuantasJ(); BK.setBlocked(J.nx, true, 'X'); BK.setBlocked(J.nx, false); await pasa(H1);
    ok('N23_otra_pareja_no_pisa_la_de_antes', j4 && j5 === 2 && !hay(J), [j4, j5, hay(J)]);
    // N21: por Tor, que tarda en estar listo, el tope es mayor
    const st1 = global.setTimeout, topes = []; global.setTimeout = (f, ms, ...a) => { topes.push(ms || 0); return st1(f, ms, ...a); }; tor = true; await bloquea(D, vD); await pasa(DIA); tor = false; global.setTimeout = st1; BK.setBlocked(D.nx, false); await pasa(H1); ok('N21_por_tor_se_espera_mas', Math.max(0, ...topes) >= 150000 && !hay(D), topes.slice(0, 5));
    // N14: una que no contesta nunca (los topes de tiempo se acortan)
    const st0 = global.setTimeout; global.setTimeout = (f, ms, ...a) => st0(f, ms >= 1000 ? 5 : ms, ...a); let cuelga = true; const f0 = global.fetch;
    global.fetch = (u, i) => (cuelga ? new Promise(() => {}) : f0(u, i)); await bloquea(D, vD); ahora += 25 * H1; let salio = 0; await Promise.race([Z.senalRepasa(net).then(() => { salio = 1; }), new Promise((s) => st0(s, 1500))]);
    cuelga = false; await pasa(2 * H1); ok('N14_colgada_no_atasca', salio === 1 && hay(D), [salio, hay(D)]); global.setTimeout = st0; global.fetch = f0; BK.setBlocked(D.nx, false); await pasa(H1);
    // N15: seis pendientes con el teléfono apagado dos días, con el servicio caído, y al recuperar la cuenta
    const seis = []; for (let i = 0; i < 6; i++) { const c = await cuenta('nxgggggg' + String(i).padStart(2, '0')); seis.push([c, await vale(c)]); } const cuando = [], v0 = global.fetch; global.fetch = (u, i) => { cuando.push(ahora); return v0(u, i); };
    const juntas = () => { let m = 0; const c = cuando.splice(0); c.forEach((x) => { m = Math.max(m, c.filter((y) => y >= x && y - x < H1 / 4).length); }); return [c.length, m]; };
    for (const [c, v] of seis) await bloquea(c, v); ahora += 2 * DIA; await pasa(3 * H1, 60000); const a1 = juntas(); modo = 'viejo'; await pasa(3 * DIA, 15 * 60000); const a2 = juntas();
    const acc3 = JSON.parse(JSON.stringify(await CD.cuentaLeer({ localNexoId: YO, localDeviceName: 'X' }, []))); for (const k in ls) delete ls[k]; delete disk['nexo_senal.json']; await S.reiniciaSenal(); modo = 'bien'; await CD.cuentaEscribirLlaves(acc3, async () => {}, { sinLlaves: true });
    const horas3 = seis.map(([c]) => Z.senalCuando(c.nx)); ahora += H1; await pasa(3 * DIA, 15 * 60000); const a3 = juntas(), quedo = seis.every(([c]) => hay(c));
    ok('N15_no_salen_juntas', a1[0] >= 1 && a1[1] <= 3 && a2[1] <= 3 && new Set(horas3).size > 3 && horas3.every((x) => x > 0) && a3[1] <= 3 && quedo, [a1, a2, a3, new Set(horas3).size, quedo]);
    global.fetch = v0; await S.pideFecha(net, PK); await bloquea(D, vD); await pasa(DIA); tor = true;
    // N8
    sale = []; const E = await cuenta('nxeeeeeee1'), e = { id: E.nx, pk: E.k }; let supo = 0; const mira = () => Z.senalada(net, e, () => { supo++; });
    ok('N8_con_tor_nada', mira() === false && (await Z.senalLista(), mira() === false) && sale.length === 0); tor = false;
    for (let i = 1; i <= 3; i++) await n.pide((await deA(E, await cuenta(), i)).pon);
    modo = 'viejo'; mira(); await Z.senalLista(); const nn = mira(); for (let i = 0; i < 20; i++) mira(); ok('N8b_sin_respuesta_nada', nn === false && sale.length === 1, [nn, sale.length]);
    modo = 'bien'; ahora += DIA + 1; mira(); await Z.senalLista(); const si = mira(); for (let i = 0; i < 20; i++) mira(); ok('N8c_si_y_una_pregunta', si === true && sale.length === 2 && sale[1].mira === E.h.slice(0, 2) && Object.keys(sale[1]).length === 1 && supo >= 1, [si, sale.length, supo]);
    await S.reiniciaSenal(); ok('N8d_reabrir_no_pregunta', mira() === true && sale.length === 2, sale.length);
    const F = await cuenta('nxfffffff1'), gemela = 'a:' + F.h.slice(0, 14) + F.h.slice(14).replace(/./g, (l) => (l === '0' ? '1' : '0')); await n.pide({ mira: F.h.slice(0, 2) }); n.objs.get('nexo-senal-g|' + F.h.slice(0, 2)).m.set(gemela, 1); ahora += H1;
    const f = { id: F.nx, pk: F.k }; Z.senalada(net, f); await Z.senalLista(); const lst = (await (await n.pide({ mira: F.h.slice(0, 2) })).json()).l; ok('N12_huella_parecida_no', lst.length >= 1 && lst.some((q) => gemela.startsWith(q, 4)) && Z.senalada(net, f) === false, lst);
  } catch (e) { ok('sin_excepcion', false, (e && e.stack) || e); }
  console.log = LOG;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  LOG('SENALPONER ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
