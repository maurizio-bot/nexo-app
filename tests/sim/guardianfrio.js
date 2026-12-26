// SEG-M2 (dueño 25-12; el porqué, en el repo privado): quién guarda el respaldo con pregunta personal puesta. El motor del dueño, sin radio; la app entera va en
// guardianborrado.js. Cada caso: contactos de antes con su parte y la pregunta puesta; se mira qué partes tiene cada teléfono y quiénes juntan las que hacen falta.
//  L1 otro agrega 2 y borra a todos: los suyos no reciben nada en 30 días; L2 agrega 10 y pasan los días: algunos guardan parte, pero nunca bastan entre ellos, ni con uno de antes;
//  L3 adelantar la fecha no acorta nada; L4 el ID de un amigo con otra clave es alguien nuevo: 7 días, y no recibe nada antes; L5 contestar lo hace al momento; mal contestada, no
//  P1 queda uno: hasta los 7 días el PIN del respaldo pide la respuesta, después no (tampoco la pantalla), y el respaldo sale con él; P2 borrar y bloquear con 1 a 5 contactos: 4 o 3 al momento, menos a los
//  7 días, sin nadie de antes hasta contestar; P3 desbloquear: vuelve sin esperar y sin copia nueva; P4 durante la espera los de antes juntan lo que hace falta; P5 apartar a dos seguidos
//  con una parte a medio entregar: la copia que espera se acaba de entregar; P6 apartar a otro no alarga ni acorta el plazo del primero.
//  U1 «Contestar» en la tarjeta: mal contestada no cambia nada, bien contestada cambia ya; U2 lo mismo desde Ajustes; U3 sin nadie de antes, lo que dice y lo que hace; U4 los contactos nuevos en Ajustes;
//  U5 y U6 «Contesta ahora…» en la tarjeta: sale si durante la espera no habría partes suficientes (dos seguidos, o quien llevaba más de 7 días sin aparecer), y no si las hay.
// El tiempo es el que cuenta el teléfono (tel.ms); la fecha va aparte. Uso: node guardianfrio.js [caso]
'use strict';
const { JSDOM } = require('jsdom');
const { importSrc } = require('./srcmod');
const Q = '¿Qué rompí en casa de Lola?', A = 'El jarrón azul', DIA = 86400000, solo = process.argv.slice(2).filter((a) => /^[LPU]\d/.test(a));
(async () => {
  const lg = console.log; if (!process.argv.includes('--ver')) { console.log = () => {}; console.warn = () => {}; }
  const realNow = Date.now; let salto = 0; Date.now = () => realNow() + salto;
  const w = new JSDOM('<!doctype html><body></body>', { url: 'https://g.nexo.test/' }).window; global.window = w; global.document = w.document; global.CustomEvent = w.CustomEvent; global.localStorage = w.localStorage;
  w.NEXO_FORCE_LANG = 'es';
  Object.defineProperty(w, 'crypto', { value: globalThis.crypto, configurable: true });
  const tel = { ms: 1000, arranque: 1 }, files = new Map();
  w.Capacitor = { Plugins: { NexoBLE: { fxTiempo: async () => Object.assign({}, tel), loadFromFile: async ({ filename: f }) => (files.has(f) ? { exists: true, content: files.get(f) } : { exists: false }), saveToFile: async ({ filename: f, content }) => { files.set(f, content); return {}; }, deleteFile: async ({ filename: f }) => { files.delete(f); return {}; } } } };
  global.Capacitor = w.Capacitor;
  const F = await importSrc('fenix/fenix.js'), B = await importSrc('ui/bloqueo.js'), U = await importSrc('ui/fenix_pregunta_ui.js'), ME = 'nxzzzzzzzz', nx = (l) => 'nx' + l.repeat(8), ok = {}, info = {};
  const con = (l, k) => ({ nexoId: nx(l), publicKey: 'pk-' + (k || l), proto: 2, fx: 9, pg: 1, name: l });
  // El dueño con `letras` de contactos; tl = lo que guarda cada teléfono; lejos = sin conexión
  const monta = async (letras) => {
    B.blockedIds().forEach((id) => B.setBlocked(id, false)); salto = 0; tel.ms = 1000; files.clear();
    const m = { cs: letras.split('').map((l) => con(l)), tl: {}, lejos: {} };
    const f = m.f = F.createFenix({ localNexoId: ME, localDeviceName: 'Ana', _foreground: false, getBLEContacts: () => m.cs, ackSystem: { sendFile: async (dev, id, data) => {
      const o = JSON.parse(Buffer.from(data, 'base64').toString('utf8')), g = dev.slice(3); if (o.share) m.tl[g] = { ep: o.ep, idx: o.idx, t: o.t, pg: !!o.pg }; } } });
    f.roto = {}; f.ent = null; f._ros = async () => null; f._account = async () => ({ identity: { x: 1 }, contacts: m.cs.map((c) => c.nexoId + c.publicKey) }); f.tick = () => {}; f._msgTick = async () => {};
    f._devArchivo = f._readyDevice = (g) => (m.cs.some((c) => c.nexoId === g) && !m.lejos[g] ? 'BT:' + g : null); f._esPar = () => true;
    f._ping = (g, dev, n) => { n.lastPing = n.lastPingBt = Date.now(); if (m.tl[g] && m.tl[g].ep === n.ep) n.lastProof = Date.now(); };
    f._ctlSigned = async (dev, g, o) => { if (o.type === 'fd') { const h = /^hasta:(\d+)/.exec(o.n || ''); if (m.tl[g] && (!h || m.tl[g].ep <= Number(h[1]))) delete m.tl[g]; } };
    letras.split('').forEach((l) => { f.opPeers.set(nx(l), 1); f.notaPg(nx(l), 1); });
    m.v = async (n) => { for (let i = 0; i < (n || 3); i++) { f.cfg.rebuildMs = 0; f._pgUlt = {}; await f._ownerTick(); await new Promise((r) => setTimeout(r, 0)); } };
    m.pasa = async (dias, fecha) => { for (let i = 0; i < Math.ceil(dias); i++) { const d = Math.min(1, dias - i) * DIA; tel.ms += d; if (fecha !== false) salto += d; await m.v(2); } };
    m.borra = async (l) => { m.cs = m.cs.filter((c) => c.nexoId !== nx(l)); await f.onContactRemoved(nx(l)); await m.v(); };
    m.bloquea = async (l, si) => { B.setBlocked(nx(l), si !== false); await m.v(); };
    m.agrega = async (l, k) => { m.cs = m.cs.concat(con(l, k)); f.opPeers.set(nx(l), 1); f.notaPg(nx(l), 1); await m.v(); };
    // ¿Estos teléfonos juntan las partes de una misma copia?
    m.juntan = (letras2) => { const e = {}; letras2.split('').forEach((l) => { const g = m.tl[nx(l)]; if (g) { (e[g.ep] = e[g.ep] || { t: g.t, i: {} }).i[g.idx] = 1; } }); return Object.keys(e).some((x) => Object.keys(e[x].i).length >= e[x].t); };
    m.foto = () => [f.state.ep, f.state.t, f.state.n, f.state.k, f.state.redo || ''].join('|'); m.quien = () => Object.keys(m.tl).filter((g) => m.tl[g].ep === f.state.ep).map((g) => g[2]).sort().join('');
    await m.v(); const e = await f.setPregunta(Q, A); if (!f.state) return m; for (let i = 0; i < 40 && m.quien() !== letras; i++) await m.v(1); await m.v(2); m.F0 = m.foto(); if (letras.length > 1 && (e || !f.state.pg || m.quien() !== letras)) info['monta_' + letras] = [e, m.quien(), m.foto().slice(0, 9)];
    return m;
  };
  const caso = async (n, fn) => { if (solo.length && !solo.some((s) => n.indexOf(s) === 0)) return; try { const x = await fn(); ok[n] = x === true; if (x !== true) info[n] = x; } catch (e) { ok[n] = false; info[n] = String((e && e.stack) || e).slice(0, 300); } };

  await caso('L1_agrega_2_y_borra_a_todos', async () => {
    const m = await monta('bcd'); await m.agrega('x'); await m.agrega('y'); m.F0 = m.foto(); for (const l of 'bcd') await m.borra(l); await m.pasa(30);
    return (m.foto() === m.F0 && !m.tl[nx('x')] && !m.tl[nx('y')] && m.juntan('bcd') && !m.juntan('xy')) || [m.F0.slice(0, 9), m.foto().slice(0, 9), m.tl];
  });
  await caso('L2_agrega_10_y_pasan_los_dias', async () => {
    const m = await monta('bcd'), N = 'efghijkmnp'; for (const l of N) await m.agrega(l); const antes = N.split('').some((l) => m.tl[nx(l)]); await m.pasa(6.5); const seis = N.split('').some((l) => m.tl[nx(l)]); await m.pasa(1); const guardan = N.split('').filter((l) => m.tl[nx(l)]).length; let solos = m.juntan(N);
    for (const l of 'bcd') { await m.borra(l); await m.pasa(8); solos = solos || m.juntan(N); } await m.pasa(30);
    return (!antes && !seis && guardan > 0 && !solos && !m.juntan(N)) || [antes, seis, guardan, solos, m.tl, m.foto().slice(0, 9)];
  });
  await caso('L3_adelantar_la_fecha', async () => {
    const m = await monta('bcd'); await m.agrega('x'); await m.agrega('y'); salto += 400 * DIA; await m.v(); const x1 = !!m.tl[nx('x')]; await m.borra('d'); salto += 400 * DIA; await m.v(4); const F1 = m.foto(); m.lejos[nx('b')] = 1; salto += 400 * DIA; await m.v(4);
    return (!x1 && !m.tl[nx('x')] && m.foto() === F1 && m.f.state.t === 3 && m.juntan('bcd')) || [x1, m.F0.slice(0, 9), F1.slice(0, 9), m.foto().slice(0, 9), m.tl];
  });
  await caso('L4_ID_de_un_amigo_con_otra_clave', async () => {
    const m = await monta('bcd'); delete m.tl[nx('d')]; m.cs[2] = con('d', 'otra'); m.f.state.accHash = null; await m.v(4); const luego = !!m.tl[nx('d')], F1 = m.foto() === m.F0; await m.pasa(6.5); const seis = !!m.tl[nx('d')]; await m.pasa(1);
    return (!luego && F1 && !seis && m.f.state.t === 3 && m.quien() === 'bcd') || [luego, F1, seis, m.foto().slice(0, 9), m.tl];
  });
  await caso('L5_contestar_durante_la_espera', async () => {
    const m = await monta('bcd'); await m.agrega('x'); m.F0 = m.foto(); await m.borra('d'); await m.borra('c'); await m.f.puertaPregunta('un plato'); await m.v(); const mala = m.foto() === m.F0; salto += 3600000; const p = await m.f.puertaPregunta(A); await m.v(4);
    return (mala && p.ok === true && m.f.state.t === 2 && m.f.state.n === 2 && m.quien() === 'bx' && m.foto() !== m.F0) || [mala, p, m.foto().slice(0, 9), m.quien()];
  });
  await caso('P1_PIN_con_uno_solo', async () => {
    const m = await monta('bc'); await m.borra('c'); const ya = await m.f.puertaPin(); await m.pasa(6.5); const seis = await m.f.puertaPin(); await m.pasa(1); w.bleInterface = { fenix: m.f, getBLEContacts: () => m.cs }; const pant = await Promise.race([U.fenixPuerta('pin'), new Promise((r) => setTimeout(() => r('pregunta'), 1500))]); const luego = await m.f.puertaPin(), pide = m.f.status ? m.f.status().needPin : null;
    await m.f.setPin('48392071'); await m.v(5); const s = m.f.state; await m.pasa(1);
    return (!ya && !seis && pant === true && luego && pide === true && s.pin === true && s.t === 1 && m.quien() === 'b') || [ya, seis, pant, luego, pide, m.foto().slice(0, 9), m.tl];
  });
  for (const via of ['borra', 'bloquea']) await caso('P2_' + via + '_con_1_a_5', async () => {
    const r = {};
    for (const L of ['b', 'bc', 'bcd', 'bcde', 'bcdef']) {
      const m = await monta(L); if (L === 'b') { await m.f.setPin('48392071'); await m.v(6); m.F0 = m.foto(); }
      const u = L.slice(-1); await m[via](u); await m.v(4); const ya = m.foto() !== m.F0; await m.pasa(7.5); await m.v(3); r[L.length] = [ya, m.foto() !== m.F0, m.f.state.t, m.quien().indexOf(u) < 0 || !m.foto || m.foto() === m.F0];
    }
    const t = (k) => r[k].slice(0, 3).join(); // con 5, el último no guardaba parte; con 2, a los 7 días falta el PIN y la copia de los dos sigue
    return (t(1) === 'true,true,1' && t(2) === 'false,true,2' && t(3) === 'false,true,2' && t(4) === 'true,true,3' && r[5][2] === 4 && r[3][3] && r[4][3] && r[5][3]) || r;
  });
  await caso('P3_desbloquear_vuelve_sin_esperar', async () => {
    const m = await monta('bcd'); await m.bloquea('d'); await m.pasa(3); const para = m.f._gdPara(m.f._eligible()); await m.bloquea('d', false); const libre = !m.f._gdPara(m.f._eligible()) && m.f._eligible().length === 3; await m.pasa(5);
    return (para && libre && m.f.state.t === 3 && m.f.state.k === m.F0.split('|')[3] && m.quien() === 'bcd') || [para, libre, m.F0.slice(0, 9), m.foto().slice(0, 9), m.tl];
  });
  await caso('P4_recuperar_durante_la_espera', async () => {
    const m = await monta('bcd'); await m.borra('d'); await m.pasa(3); await m.agrega('x'); await m.pasa(3);
    return (m.juntan('bcd') && m.quien() === 'bcd' && !m.juntan('bc')) || [m.foto().slice(0, 9), m.tl];
  });
  await caso('P5_dos_seguidos_a_medio_entregar', async () => {
    const r = [];
    for (const via of ['bloquea', 'borra']) { // al bloqueado le falta su parte de la copia que espera: se le entrega (no lo nota, ya guardaba una); al borrado ya no se puede, y contestar lo arregla
      const m = await monta('bcde'); m.lejos[nx('c')] = m.lejos[nx('d')] = 1; await m[via]('e'); r.push(m.quien()); await m[via]('d'); m.lejos = {}; await m.v(4); r.push(via === 'borra' || m.juntan('bcd'));
      if (via === 'borra') { await m.f.puertaPregunta(A); await m.v(4); } else await m.pasa(7.5); r.push(m.f.state.t, m.juntan('bc'));
    }
    return JSON.stringify(r) === '["b",true,2,true,"b",true,2,true]' || r;
  });
  await caso('P6_cada_uno_con_su_plazo', async () => {
    const m = await monta('bcd'); await m.borra('d'); await m.pasa(4); await m.agrega('x'); await m.bloquea('x'); await m.pasa(3.5); const uno = m.f.state.t;
    return uno === 2 || [uno, m.foto().slice(0, 9), JSON.stringify(m.f.state.gd)];
  });

  // Un teléfono que dice ser un amigo y no guarda nada contesta al pingeo «no lo tengo» (como _onPong), y entonces se le vuelve a entregar
  const sinParte = (m) => { const p0 = m.f._ping; m.f._ping = (g, dev, n) => { p0(g, dev, n); if (!m.tl[g] || m.tl[g].ep !== n.ep) n.ep = -1; }; m.f._tocaPrueba = () => true; };
  await caso('L7_borra_a_todos_y_vuelven_con_otra_clave', async () => {
    const m = await monta('bcd'); for (const l of 'bcd') { await m.borra(l); delete m.tl[nx(l)]; } sinParte(m); for (const l of 'bcd') await m.agrega(l, l + '2'); await m.v(4); const ya = Object.keys(m.tl); await m.pasa(30);
    return (!ya.length && !Object.keys(m.tl).length) || [ya, m.tl];
  });
  await caso('L8_uno_vuelve_con_otra_clave_y_no_guarda_nada', async () => {
    const r = {}; for (const L of ['bcd', 'bcdef', 'bcdefg']) { const m = await monta(L); await m.borra('d'); delete m.tl[nx('d')]; sinParte(m); await m.agrega('d', 'otra'); await m.v(4); await m.pasa(6.5); const seis = !!m.tl[nx('d')]; await m.pasa(8); r[L] = [seis, m.juntan(L)]; }
    return JSON.stringify(Object.values(r)) === '[[false,true],[false,true],[false,true]]' || r;
  });
  await caso('P7_uno_de_antes_vuelve_durante_la_espera', async () => {
    const m = await monta('bcd'); m.f.state.nodes[nx('d')].lost = true; m.f.state.nodes[nx('d')].ep = -1; delete m.tl[nx('d')]; await m.borra('c'); const para = m.f._gdPara(m.f._eligible()); await m.v(4);
    return (para && m.f.state.t === 3 && !m.f.state.nodes[nx('d')].lost && m.tl[nx('d')] && m.tl[nx('d')].ep === m.f.state.ep && m.juntan('bcd')) || [para, m.f.state.nodes, m.tl];
  });
  await caso('P8_contestada_con_uno_solo_y_sin_poner_el_PIN', async () => { // vale para ese rato, no para siempre
    const m = await monta('bc'); await m.borra('c'); await m.f.puertaPregunta(A); m.f._pase = null; await m.v(); const ya = await m.f.puertaPin(); tel.ms += 3600000; await m.v(); const hora = await m.f.puertaPin(); await m.pasa(7.5); const siete = await m.f.puertaPin();
    return (ya && !hora && siete) || [ya, hora, siete, m.f.state.gd];
  });
  await caso('P9_los_de_antes_se_guardan_al_momento', async () => {
    const m = await monta('bcd'); delete m.f.state.gd; m.f._eligible(); let g = 0; const s0 = m.f._saveState; m.f._saveState = async function () { g++; return s0.apply(this, arguments); }; await m.f._gdMira();
    return (g > 0 && !!m.f.state.gd) || g;
  });

  await caso('P10_el_aviso_que_espera_no_caduca_con_la_app_cerrada', async () => { // el aviso al borrado espera a que su parte no haga falta: los 7 días para mandarlo cuentan desde ahí
    const E = await importSrc('ui/eliminados.js'), S = await importSrc('ui/sin_mi.js'), pend = (l) => E.removedPending().some((x) => x.nx === nx(l)), r = []; salto = 0; let falta = true, sale = [];
    w.bleInterface = { getBLEContacts: () => [] }; const ble = { fenix: { _gdFalta: () => falta }, net: { online: () => true, sendRemoved: async (n) => { sale.push(n); return true; } } };
    await E.loadRemoved(); E.noteRemoved(nx('p'), 'pk-p'); E.noteRemoved(nx('q'), 'pk-q'); E.removedSent(nx('q')); S.avisaPendientes(ble); r.push(pend('p')); salto += 20 * DIA; r.push(pend('p')); falta = false;
    const E2 = await import(require('url').pathToFileURL(require('path').join(require('./srcmod').buildDir, 'src/ui/eliminados.js')).href + '?reabre'); await E2.loadRemoved(); r.push(E2.removedPending().some((x) => x.nx === nx('p'))); // la app se cierra y se abre
    try { S.avisaPendientes(ble); } catch (e) {} r.push(pend('p')); salto += 8 * DIA; r.push(pend('p'), pend('q'));
    return JSON.stringify(r) === '[true,true,true,true,false,false]' || r;
  });

  // Por la pantalla: se pulsa lo que pulsa la persona, y detrás está el motor de verdad
  const d = w.document, hasta = async (fn) => { for (let i = 0; i < 400; i++) { const x = fn(); if (x) return x; await new Promise((r) => setTimeout(r, 25)); } return null; };
  const pulsa = (sel) => { const e = d.querySelector(sel); if (e) e.click(); return !!e; }, lineas = () => Array.from(d.querySelectorAll('.guarda-linea')).map((e) => e.textContent).join('|');
  const conPantalla = async (letras) => { const m = await monta(letras); d.body.innerHTML = '<div id="aj"></div>'; w.bleInterface = { fenix: m.f, getBLEContacts: () => m.cs }; return m; };
  const tarjeta = (l) => { w.dispatchEvent(new w.CustomEvent('nexo:fenix:apartado', { detail: { nexoId: nx(l), name: 'Dani' } })); return hasta(() => d.querySelector('#nexo-fenix-guarda')); };
  const ajustes = () => { U.fenixPreguntaAjustes(d.getElementById('aj')); return lineas(); };
  const escribe = async (txt) => { const a = await hasta(() => d.querySelector('.preg-a')); if (!a) return false; a.value = txt; a.dispatchEvent(new w.Event('input', { bubbles: true })); const antes = d.body.textContent; pulsa('.preg-ok'); return !!(await hasta(() => !d.querySelector('.preg-a') || (d.body.textContent !== antes && !d.querySelector('.preg-a').disabled))); };
  await caso('U1_contestar_en_la_tarjeta', async () => {
    const m = await conPantalla('bcd'); await m.borra('d'); const c = await tarjeta('d'), dice = c && c.textContent; pulsa('.guarda-si'); await escribe('un plato'); await m.v(); const mala = m.foto() === m.F0 && /Esa respuesta no es/.test(d.body.textContent); salto += 3600000;
    d.body.innerHTML = '<div id="aj"></div>'; await tarjeta('d'); pulsa('.guarda-si'); await escribe(A); const cerrada = !d.querySelector('.preg-a') && !d.querySelector('#nexo-fenix-guarda'), avisa = !!(await hasta(() => /Listo: tu respaldo cambia ahora/.test(d.body.textContent))); await m.v(4);
    return (/Tu respaldo cambia en 7 días/.test(dice) && mala && cerrada && avisa && !m.f._pase && m.f.state.t === 2 && m.quien() === 'bc') || [dice, mala, cerrada, avisa, !!m.f._pase, m.foto().slice(0, 9), m.quien()];
  });
  await caso('U2_contestar_en_Ajustes', async () => {
    const m = await conPantalla('bcd'); await m.borra('d'); await m.pasa(2); const antes = ajustes(); pulsa('#nexo-fenix-guarda-si'); await escribe(A); await hasta(() => !d.querySelector('.preg-a')); await m.v(4); const luego = ajustes();
    return (antes === 'Cambio pendiente: 5 días' && luego === '' && !d.querySelector('#nexo-fenix-guarda-si') && m.f.state.t === 2 && m.quien() === 'bc') || [antes, luego, m.foto().slice(0, 9), m.quien()];
  });
  await caso('U3_sin_nadie_de_antes', async () => {
    const m = await conPantalla('bcd'); await m.agrega('x'); await m.agrega('y'); m.F0 = m.foto(); for (const l of 'bcd') await m.borra(l); const c = await tarjeta('d'), dice = c && c.textContent; pulsa('.guarda-no'); const quita = !d.querySelector('#nexo-fenix-guarda'); await m.pasa(9); const igual = m.foto() === m.F0, aj = ajustes();
    pulsa('#nexo-fenix-guarda-si'); await escribe(A); await hasta(() => !d.querySelector('.preg-a')); await m.v(4);
    return (/Tu respaldo sigue como estaba/.test(dice) && /cambiará cuando contestes/.test(dice) && quita && igual && /^Cambio pendiente: cuando contestes tu pregunta/.test(aj) && m.f.state.t === 2 && m.quien() === 'xy') || [dice, quita, igual, aj, m.foto().slice(0, 9), m.quien()];
  });
  await caso('U4_contactos_nuevos_en_Ajustes', async () => {
    const m = await conPantalla('bcd'); await m.agrega('x'); await m.agrega('y'); const antes = ajustes(), nadie = m.quien() === 'bcd'; pulsa('#nexo-fenix-guarda-si'); await escribe(A); await hasta(() => !d.querySelector('.preg-a')); await m.v(6); const luego = ajustes();
    return (antes === 'Contactos nuevos que pueden guardar tu respaldo: 2' && nadie && luego === '' && m.f.state.n === 4 && /^bcd[xy]$/.test(m.quien())) || [antes, nadie, luego, m.foto().slice(0, 9), m.quien()];
  });

  // La frase «Contesta ahora…» de la tarjeta: solo si durante la espera no habría partes suficientes
  const FRASE = 'Contesta ahora para no quedarte sin respaldo estos días.', dice = async (l) => { const c = await tarjeta(l), x = c ? c.textContent : ''; pulsa('.guarda-no'); return /Tu respaldo cambia en 7 días/.test(x) ? (x.includes(FRASE) ? 'frase' : 'sin frase') : x; };
  await caso('U5_la_frase_sale_si_no_alcanzan_las_partes', async () => {
    const r = {}; let m = await conPantalla('bcde'); m.lejos[nx('c')] = m.lejos[nx('d')] = 1; await m.borra('e'); await m.borra('d'); r.dos_borrados = await dice('d') + ' ' + m.juntan('bcde');
    m = await conPantalla('bcde'); m.lejos[nx('d')] = 1; await m.bloquea('c'); await m.bloquea('d'); r.dos_bloqueados = await dice('d') + ' ' + m.juntan('bcde');
    m = await conPantalla('bcd'); m.lejos[nx('d')] = 1; await m.pasa(8); await m.borra('d'); r.ausente = await dice('d') + ' ' + m.juntan('bcd');
    m = await conPantalla('bcd'); m.lejos[nx('d')] = 1; salto += 8 * DIA; m.cs = m.cs.filter((c) => c.nexoId !== nx('d')); await m.f.onContactRemoved(nx('d')); r.ausente_con_la_app_cerrada = (await dice('d')) + ' ' + m.juntan('bc');
    return Object.values(r).every((x) => x === 'frase false') || r;
  });
  await caso('U6_la_frase_no_sale_si_alcanzan', async () => {
    const r = {}; let m = await conPantalla('bcd'); await m.borra('d'); r.uno = await dice('d') + ' ' + m.juntan('bcd');
    m = await conPantalla('bcd'); await m.borra('c'); await m.borra('d'); r.dos_con_su_parte = await dice('d') + ' ' + m.juntan('bcd');
    m = await conPantalla('bcd'); m.lejos[nx('d')] = 1; await m.pasa(5); await m.borra('d'); r.cinco_dias_sin_aparecer = await dice('d') + ' ' + m.juntan('bcd');
    m = await conPantalla('bcd'); await m.bloquea('d'); r.bloqueado = await dice('d') + ' ' + m.juntan('bcd');
    m = await conPantalla('bcd'); await m.agrega('x'); m.lejos[nx('d')] = 1; await m.pasa(5); await m.borra('d'); const otro = m.f.gdResumen(nx('x')); r.quien_no_guardaba = (otro.fue ? 'guardaba' : 'sin frase') + ' ' + m.juntan('bcd');
    return Object.values(r).every((x) => x === 'sin frase true') || r;
  });

  const FALLOS = Object.keys(ok).filter((k) => !ok[k]); console.log = lg;
  console.log('GUARDIANFRIO ' + JSON.stringify({ prueba: 'guardianfrio', ok, FALLOS, info })); process.exit(FALLOS.length ? 1 : 0);
})().catch((e) => { process.stdout.write('GUARDIANFRIO ' + JSON.stringify({ prueba: 'guardianfrio', FALLOS: ['error'], error: String((e && e.stack) || e).slice(0, 600) }) + '\n'); process.exit(1); });
