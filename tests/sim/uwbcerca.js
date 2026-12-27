// D-19 (UWB en el modo concierto; encendido, dueño 27-12): cómo se ponen de acuerdo los dos teléfonos, por las acciones ocultas de siempre
// (ccOnAction y sendChatMessage de verdad; mentira solo el plugin y el grupo). Uso: node uwbcerca.js [dir_build]
//  A  nace encendido; el permiso se pide al ENTRAR al modo, después del de ubicación; sin permiso: ni un mensaje y todo como antes
//  B  quien busca: solo cuando ya hay señal cerca; un mensaje; arranca con la respuesta de ESA sesión y de ESA persona
//  C  el buscado: solo si lo buscan; contesta con su dirección; ocupado, sin UWB u oculto, dice que no y no enciende
//  D  la medida se lee fresca y se olvida sola; al terminar, la app oculta o el fin del nativo, se apaga y se avisa al otro
//     quien ya midió y se separó o apagó la pantalla vuelve a intentarlo sin tope; el fin del nativo también apaga
//  G  una línea en el diagnóstico: si midió, los metros, si hubo ángulo, o por qué no
//  E  un teléfono sin UWB o que no contesta: tres intentos como mucho y todo sigue igual
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
global.CustomEvent = dom.window.CustomEvent; global.Event = dom.window.Event; // los de Node no valen en esta ventana
const yo = 'nx1aaaaaaa', el = 'nx1bbbbbbb', otro = 'nx1ccccccc', G = 'gr1';
let oculta = false; Object.defineProperty(document, 'hidden', { get: () => oculta, configurable: true });
const vuelta = async () => { for (let i = 0; i < 20; i++) await new Promise((x) => setImmediate(x)); };
(async () => {
  const r = { prueba: 'uwbcerca', build: path.basename(buildDir) };
  const olog = console.log; console.log = () => {};
  const mandado = [], nativo = []; let oye = null, puede = { ok: false, why: 'permiso' };
  const ahora0 = Date.now(); let t = ahora0; const dn = Date.now; Date.now = () => t; // reloj a mano
  const grupo = { id: G, members: [yo, el, otro], cc: { me: t + 3600000, mem: { [el]: t + 3600000, [otro]: t + 3600000 } } };
  window.bleInterface = { localNexoId: yo, groups: { get: (g) => (g === G ? grupo : null), all: () => [grupo], _save() {} },
    sendChatMessage: (nx, txt) => { const o = JSON.parse(txt); if (o.op === 'uwb') mandado.push([nx, o]); return Promise.resolve(); } };
  window.Capacitor = { Plugins: { NexoBLE: { uwb: (a) => { nativo.push(a); return Promise.resolve(a.op === 'puede' ? puede : { ok: true }); }, addListener: (n, f) => { if (n === 'onUwb') oye = f; return Promise.resolve({ remove() {} }); } } } };
  const C = await importSrc('ui/concierto.js'), U = await importSrc('ui/uwb_cerca.js').catch((e) => ({ _falta: e.code || String(e) }));
  const limpia = () => { mandado.length = 0; nativo.length = 0; };
  const ops = () => nativo.map((a) => a.op).join(',');
  try {
    if (U._falta) throw new Error('falta ui/uwb_cerca.js');
    // A
    const orden = []; let suelta; C.ccSetGeo(() => () => {}, () => { orden.push('ubicacion'); return new Promise((x) => { suelta = x; }); });
    C.ccStart(G); await vuelta(); r.A_primero_ubicacion = orden.length === 1 && nativo.length === 0; suelta(false); await vuelta();
    r.A_entrar_pide = ops() === 'permiso'; C.ccAccept(G); suelta(true); await vuelta(); r.A_aceptar_pide = ops() === 'permiso,permiso'; grupo.cc.mem = { [el]: t + 3600000, [otro]: t + 3600000 }; mandado.length = nativo.length = 0;
    C.installConcierto(); const diag = () => window.__nexoCCDiag();
    C.ccSeek(el, G); U.uwbTick(el, G, true); C.ccOnAction(otro, { act: 'cc', g: G, op: 'seek', u: t + 600000 }); await vuelta(); t += 40000; U.uwbTick(el, G, true); await vuelta();
    r.A_sin_permiso = U.UWB_ON === true && mandado.length === 0 && ops() === 'puede' && U.uwbNow(el) === null; r.G_sin_permiso = / · metros: no \(permiso\)$/.test(diag());
    puede = { ok: true, c: [9, 5], q: [10, 11], az: true }; U._uwbReset(); limpia();
    // B
    U.uwbTick(el, G, false); await vuelta(); r.B_sin_senal_nada = mandado.length === 0;
    U.uwbTick(el, G, true); U.uwbTick(el, G, true); await vuelta(); U.uwbTick(el, G, true); await vuelta();
    const p1 = mandado[0] && mandado[0][1];
    r.B_un_mensaje = mandado.length === 1 && mandado[0][0] === el && p1.p === 1 && p1.s > 0 && /^[0-9a-f]{4}$/.test(p1.a) && /^[0-9a-f]{32}$/.test(p1.k) && p1.c === 9 && [10, 11].includes(p1.q) && ops() === 'puede';
    C.ccOnAction(el, { act: 'cc', g: G, op: 'uwb', p: 2, s: p1.s + 1, a: 'aabb' }); C.ccOnAction(otro, { act: 'cc', g: G, op: 'uwb', p: 2, s: p1.s, a: 'aabb' }); await vuelta();
    r.B_respuesta_ajena_no = ops() === 'puede';
    C.ccOnAction(el, { act: 'cc', g: G, op: 'uwb', p: 2, s: p1.s, a: 'aabb' }); C.ccOnAction(el, { act: 'cc', g: G, op: 'uwb', p: 2, s: p1.s, a: 'aabb' }); await vuelta();
    const ab = nativo.filter((a) => a.op === 'abrir');
    r.B_arranca = ab.length === 1 && ab[0].inicia === true && ab[0].s === p1.s && ab[0].mia === p1.a && ab[0].suya === 'aabb' && ab[0].k === p1.k && ab[0].c === 9 && ab[0].q === p1.q;
    // C: ocupado con el, otro me busca
    limpia(); const pide = (de, s) => C.ccOnAction(de, { act: 'cc', g: G, op: 'uwb', p: 1, s, a: '0102', k: '000102030405060708090a0b0c0d0e0f', c: 9, q: 11 });
    pide(otro, 50); await vuelta(); r.C_ocupado = ops() === '' && mandado.length === 1 && mandado[0][1].p === 0 && mandado[0][1].s === 50;
    // D
    oye({ s: p1.s, m: 4.2, az: 80 }); r.D_medida = JSON.stringify(U.uwbNow(el)) === JSON.stringify({ m: 4.2, az: 80, at: t }) && U.uwbNow(otro) === null;
    oye({ s: 999, m: 1 }); oye({ s: p1.s, m: -3 }); r.D_ajena_no = U.uwbNow(el).m === 4.2; r.G_midio = / · metros: midió, 4\.2 m, con ángulo$/.test(diag()) && diag().length < 330;
    t += 4000; r.D_vieja_no = U.uwbNow(el) === null;
    limpia(); C.ccUnseek(el); await vuelta(); r.D_termina = ops() === 'cerrar' && mandado.length === 1 && mandado[0][1].p === 0;
    // C: libre ya
    limpia(); pide(el, 60); await vuelta(); r.C_no_me_busca = nativo.length === 0 && mandado.length === 0;
    oculta = true; pide(otro, 61); await vuelta(); r.C_oculta = !/abrir/.test(ops()) && mandado.length === 1 && mandado[0][1].p === 0; oculta = false;
    limpia(); C.ccOnAction(otro, { act: 'cc', g: G, op: 'uwb', p: 1, s: 62, a: 'ffff', k: 'xx', c: 9, q: 11 }); await vuelta(); r.C_mal_hecho = nativo.length === 0;
    limpia(); pide(otro, 63); await vuelta(); const a2 = nativo.find((a) => a.op === 'abrir'), m2 = mandado[0] && mandado[0][1];
    r.C_contesta = !!a2 && a2.inicia === false && a2.suya === '0102' && m2 && m2.p === 2 && m2.s === 63 && m2.a === a2.mia && mandado.length === 1 && !('k' in m2);
    limpia(); C.ccOnAction(otro, { act: 'cc', g: G, op: 'unseek' }); await vuelta(); r.C_ya_no_me_busca = ops() === 'cerrar';
    // E
    puede = { ok: false, why: 'no_tiene' }; t += 3600; U._uwbReset(); grupo.cc.mem[el] = t + 3600000; C.ccSeek(el, G); limpia();
    U.uwbTick(el, G, true); await vuelta(); t += 40000; U.uwbTick(el, G, true); await vuelta(); r.E_sin_uwb = mandado.length === 0 && ops() === 'puede';
    puede = { ok: true, c: [9], q: [11], az: false }; U._uwbReset(); limpia();
    for (let i = 0; i < 400; i++) { U.uwbTick(el, G, true); await vuelta(); t += 1000; }
    r.E_no_contesta = mandado.filter((m) => m[1].p === 1).length === 3 && !/abrir/.test(ops());
    U._uwbReset(); limpia(); U.uwbTick(el, G, true); await vuelta(); C.ccOnAction(el, { act: 'cc', g: G, op: 'uwb', p: 0, s: mandado[0][1].s }); t += 60000; U.uwbTick(el, G, true); await vuelta();
    r.E_dijo_que_no = mandado.length === 1;
    C.ccUnseek(el); await vuelta(); t += 1000; C.ccSeek(el, G); limpia(); U.uwbTick(el, G, true); await vuelta(); r.E_otra_busqueda = mandado.length === 1 && mandado[0][1].p === 1; // buscarlo de nuevo empieza de cero
    // D: midió, se separó (el nativo se apaga solo) y vuelve, cinco veces: siempre se intenta otra vez
    let veces = 0; for (let i = 0; i < 5; i++) { limpia(); t += 31000; U.uwbTick(el, G, true); await vuelta(); const m = mandado.filter((x) => x[1].p === 1).pop(); if (!m && i) break; const s = m ? m[1].s : 0; if (!s) { U._uwbReset(); continue; }
      C.ccOnAction(el, { act: 'cc', g: G, op: 'uwb', p: 2, s, a: 'aabb' === m[1].a ? 'aabc' : 'aabb' }); await vuelta(); oye({ s, m: 9 }); oye({ s, fin: 'sin_nadie' }); if (U.uwbNow(el) === null) veces++; }
    r.D_vuelve = veces >= 4; r.G_sin_angulo = / · metros: midió, 9\.0 m, sin ángulo$/.test(diag());
  } catch (e) { r.error = String(e && e.message || e).slice(0, 200); }
  Date.now = dn; console.log = olog;
  const pru = Object.keys(r).filter((k) => /^[A-G]_/.test(k)), ok = !r.error && pru.length === 26 && pru.every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('UWBCERCA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})();
