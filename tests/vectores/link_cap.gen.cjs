// De aquí sale tests/vectores/link_cap.json (los vectores comunes del tope de enlaces: LinkCap.kt y su gemelo).
// PORQUÉ este archivo: el JSON tiene miles de líneas; aquí cada caso son unas pocas, y cambiar o añadir uno es barato.
// Los casos son los de tests/sim/enlacestope.js (los puros P_/T_ y las decisiones de la app A_, con su nombre) con la prioridad ya en
// número, más los bordes. Los resultados esperados están ESCRITOS A MANO (de linkPlan / linkTrim de ble_linkmgr.js), no calculados
// con el gemelo.
// Tras cambiar algo:  node tests/vectores/link_cap.gen.cjs   (reescribe el JSON; linkcapvec.js falla si uno y otro no dicen lo mismo)
'use strict';
const fs = require('fs');
const path = require('path');
const now = 10000000;
const OCUPADO = 4, PENDIENTE = 3, CHAT = 2, CERCA = 1, PASO = 0;
// un enlace: por defecto un contacto «por estar cerca», abierto hace rato y oído hace 5 s (como L() de enlacestope.js)
const L = (key, o) => Object.assign({ key, prio: CERCA, lastAt: now - 5000 }, o || {});
const paso = (key, lastAt) => ({ key, prio: PASO, contact: false, lastAt });
const casos = [];
const caso = (nombre, enlaces, pasos) => casos.push({ nombre, enlaces, pasos });
const plan = (want, sale, opts) => ({ op: 'plan', want, opts: opts || {}, sale });
const trim = (sale, opts) => ({ op: 'trim', now, opts: opts || {}, sale });
const si = (close, why) => ({ allow: true, close: close || [], why: why || 'hay sitio', hold: false });
const no = (why, hold) => ({ allow: false, close: [], why, hold: !!hold });
const OCUPADOS = 'todos los enlaces están ocupados', SIN_PASO = 'sin hueco para conexiones de paso';
const CALLADO = 'desaloja a un contacto callado', DE_PASO = 'desaloja a una conexión de paso';

// ── enlacestope.js, parte 1: linkPlan / linkTrim ──
const pocos = [L('a'), L('b')];
caso('P_pocos_como_siempre: con pocos enlaces entra cualquiera (un contacto, uno de paso, uno con pendientes) sin cerrar a nadie', pocos, [
  plan({ prio: CERCA }, si()), plan({ prio: PASO }, si()), plan({ prio: PENDIENTE }, si()), plan({ prio: CHAT }, si()), trim([]),
]);
const cuatro = [L('a'), L('b'), L('c'), L('d')];
caso('P_quinto_contacto_a_demanda / P_quinto_con_pendientes_entra / P_quinto_con_chat_abierto_entra / P_de_paso_con_dos_huecos / T_pocos_nada: con 4 contactos enlazados', cuatro, [
  plan({ prio: CERCA }, no('ya hay 4 contactos enlazados: a demanda')),
  plan({ prio: PENDIENTE }, si()),
  plan({ prio: CHAT }, si()),
  plan({ prio: PASO }, si()),
  trim([]),
]);
caso('P_de_paso_con_dos_huecos (2): con 5 enlaces el hueco que queda no es para uno de paso ni para un contacto más', cuatro.concat([L('e', { prio: PENDIENTE })]), [
  plan({ prio: PASO }, no(SIN_PASO)),
  plan({ prio: CERCA }, no('ya hay 5 contactos enlazados: a demanda')),
  plan({ prio: PENDIENTE }, si()),
]);
caso('El último hueco es para quien tenga pendientes: 3 contactos y 2 de paso', [L('a'), L('b'), L('c'), paso('p1', now - 1000), paso('p2', now - 2000)], [
  plan({ prio: CERCA }, no('el hueco libre es para quien tenga pendientes')),
  plan({ prio: CHAT }, si()),
]);
caso('P_de_paso_no_si_alguien_espera: mientras un contacto con prisa espera sitio no entra nadie de paso (a un contacto no le afecta)', pocos, [
  plan({ prio: PASO }, no('hay un contacto esperando enlace'), { waiting: true }),
  plan({ prio: CERCA }, si(), { waiting: true }),
  plan({ prio: PENDIENTE }, si(), { waiting: true }),
]);
const lleno = [L('a', { lastAt: now - 300000 }), L('b', { lastAt: now - 9000 }), L('c', { prio: OCUPADO, lastAt: now - 900000 }), L('d', { prio: CHAT, lastAt: now - 800000 }), L('e', { prio: PENDIENTE }), paso('paso', now - 1000)];
caso('P_lleno_pendientes_desaloja_el_de_paso: con los 6 llenos, quien tiene pendientes saca primero a la conexión de paso', lleno, [
  plan({ prio: PENDIENTE }, si(['paso'], DE_PASO)),
  plan({ prio: CHAT }, si(['paso'], DE_PASO)),
  plan({ prio: CERCA }, no('ya hay 5 contactos enlazados: a demanda')),
  plan({ prio: PASO }, no(SIN_PASO)),
  trim([]),
]);
const lleno2 = lleno.filter((l) => l.key !== 'paso').concat([L('f', { lastAt: now - 60000 })]);
caso('P_luego_el_contacto_mas_callado / P_chat_abierto_tambien_desaloja / P_nunca_ocupado_ni_chat_ni_pendiente / P_agregar_a_mano_entra: sin conexiones de paso sale el contacto más callado, nunca el ocupado, el del chat ni el que tiene pendientes', lleno2, [
  plan({ prio: PENDIENTE }, si(['a'], CALLADO)),
  plan({ prio: CHAT }, si(['a'], CALLADO)),
  plan({ prio: PASO, manual: true }, si(['a'], CALLADO)),
  plan({ prio: CERCA, manual: true }, si(['a'], CALLADO)),
  plan({ prio: OCUPADO }, si(['a'], CALLADO)),
  plan({ prio: CERCA }, no('ya hay 6 contactos enlazados: a demanda')),
  plan({ prio: PASO }, no(SIN_PASO)),
]);
caso('P_todos_ocupados_no_entra: con los 6 ocupados no entra ni quien tiene pendientes (y queda esperando: nadie de paso en 30 s)', [1, 2, 3, 4, 5, 6].map((i) => L('x' + i, { prio: OCUPADO })), [
  plan({ prio: PENDIENTE }, no(OCUPADOS, true)),
  plan({ prio: CHAT }, no(OCUPADOS, true)),
  plan({ prio: PASO, manual: true }, no(OCUPADOS, false)),
  plan({ prio: CERCA, manual: true }, no(OCUPADOS, false)),                                      // a mano sin pendientes ni chat: no deja a nadie «esperando»
  trim([]),
]);
caso('P_recien_abierto_no_se_toca: un enlace recién abierto (aún identificándose) no se desaloja', [1, 2, 3, 4, 5, 6].map((i) => L('y' + i, { fresh: true })), [
  plan({ prio: PENDIENTE }, no(OCUPADOS, true)),
  trim([]),
]);
caso('T_sobra_un_contacto_callado: con 5 contactos por cercanía, el que lleva más de 2 min callado (el más callado) suelta su enlace', [L('a', { lastAt: now - 120001 }), L('b'), L('c'), L('d'), L('e', { lastAt: now - 129000 })], [
  trim(['e']),
]);
caso('T_sobra_pero_todos_recientes: sobran contactos pero ninguno lleva 2 min callado: no se suelta nada (a 2 min justos tampoco)', [L('a'), L('b'), L('c'), L('d'), L('e', { lastAt: now - 120000 })], [
  trim([]),
]);
caso('T_por_encima_del_tope_el_menos_importante: con 7 enlaces sale el de paso, nunca el ocupado, el del chat ni el de pendientes', lleno.concat([L('g', { lastAt: now - 50000 })]), [
  trim(['paso']),
]);
caso('P_siempre_a_demanda_con_un_numero: con el máximo de contactos por cercanía en 1, el segundo queda a demanda y con pendientes entra', [L('a')], [
  plan({ prio: CERCA }, no('ya hay 1 contactos enlazados: a demanda'), { near: 1 }),
  plan({ prio: PENDIENTE }, si(), { near: 1 }),
  plan({ prio: CERCA }, si()),
]);

// ── enlacestope.js, parte 2: las decisiones que tomaba la app (los mismos enlaces, ya en limpio) ──
const m = (i, calladoMs, extra) => L('c0ffee0000' + String(i).padStart(2, '0'), Object.assign({ lastAt: now - calladoMs }, extra || {}));
caso('A_pocos_conecta_como_siempre: dos contactos enlazados y llega un tercero', [m(1, 5000), m(2, 5000)], [
  plan({ prio: CERCA }, si()),
]);
caso('A_quinto_no_conecta / A_quinto_con_pendientes_conecta: cuatro contactos enlazados (uno entró como servidor)', [m(1, 5000), m(2, 5000), m(3, 200000), m(4, 400000, { role: 's' })], [
  plan({ prio: CERCA }, no('ya hay 4 contactos enlazados: a demanda')),
  plan({ prio: PENDIENTE }, si()),
]);
const seis = [m(1, 5000), m(2, 5000), m(3, 200000), m(4, 400000, { role: 's' }), m(5, 3000), m(6, 3000)];
caso('A_lleno_desaloja_al_mas_callado / A_de_paso_no_entra / A_agregar_abierto… / A_repaso_suelta_callados: seis contactos enlazados', seis, [
  plan({ prio: PENDIENTE }, si(['c0ffee000004'], CALLADO)),
  plan({ prio: PASO }, no(SIN_PASO)),
  plan({ prio: PASO }, si([], '«Agregar» abierto: las reparte el relevo'), { addOpen: true }),   // 3277: con «Agregar» abierto las de paso las reparte el relevo
  plan({ prio: PASO }, si([], '«Agregar» abierto: las reparte el relevo'), { addOpen: true, waiting: true }), // …aunque haya un contacto esperando
  plan({ prio: CERCA }, no('ya hay 6 contactos enlazados: a demanda'), { addOpen: true }),       // …solo las de paso
  trim([], { addOpen: true }),                                                                   // …y el repaso no suelta nada
  plan({ prio: PASO }, no(SIN_PASO), { addOpen: false }),                                        // cerrado «Agregar», vuelve el tope
  trim(['c0ffee000004', 'c0ffee000003']),                                                        // sobran 2 por cercanía: salen los dos que llevan > 2 min callados, el más callado primero
]);
caso('A_chat_abierto_no_se_suelta: el repaso no toca al contacto con el chat abierto', seis.map((l) => (l.key === 'c0ffee000003' ? Object.assign({}, l, { prio: CHAT }) : l)), [
  trim(['c0ffee000004']),
]);

// ── bordes ──
caso('A igual prioridad e igual de callados sale el primero de la lista', [1, 2, 3, 4, 5, 6].map((i) => L('i' + i, { lastAt: now - 60000 })), [
  plan({ prio: PENDIENTE }, si(['i1'], CALLADO)),
  trim([]),
]);
caso('El más callado está recién abierto: sale el siguiente', [L('a', { lastAt: now - 900000, fresh: true }), L('b', { lastAt: now - 800000 }), L('c'), L('d'), L('e'), L('f')], [
  plan({ prio: PENDIENTE }, si(['b'], CALLADO)),
  trim(['b']),
]);
caso('Quien tiene pendientes sí saca al del chat abierto si no hay nadie menos importante; el del chat abierto no saca a otro igual', [1, 2, 3, 4, 5].map((i) => L('x' + i, { prio: OCUPADO })).concat([L('ch', { prio: CHAT })]), [
  plan({ prio: PENDIENTE }, si(['ch'], CALLADO)),
  plan({ prio: PASO, manual: true }, si(['ch'], CALLADO)),                                       // a mano vale como pendientes
  plan({ prio: CHAT }, no(OCUPADOS, true)),
]);
caso('Nadie saca a quien tiene pendientes: ni otro con pendientes ni un ocupado que pide (cuenta como pendientes)', [1, 2, 3, 4, 5, 6].map((i) => L('p' + i, { prio: PENDIENTE })), [
  plan({ prio: PENDIENTE }, no(OCUPADOS, true)),
  plan({ prio: OCUPADO }, no(OCUPADOS, true)),
  trim([]),
]);
caso('Un contacto al que nadie pide (prioridad 0) cuenta como «por estar cerca»: antes sale la conexión de paso', [1, 2, 3, 4].map((i) => L('x' + i, { prio: OCUPADO })).concat([{ key: 'c0', prio: PASO, contact: true, lastAt: now - 900000 }, paso('paso', now - 1000)]), [
  plan({ prio: PENDIENTE }, si(['paso'], DE_PASO)),
  plan({ prio: CERCA }, no('ya hay 5 contactos enlazados: a demanda')),
]);
caso('Por debajo de «chat abierto» manda si es de un contacto o no: uno que no es contacto, aunque se pida como «cerca», cuenta como de paso y sale antes', [1, 2, 3, 4].map((i) => L('x' + i, { prio: OCUPADO })).concat([{ key: 'anon', prio: CERCA, contact: false, lastAt: now - 1000 }, L('c2', { lastAt: now - 900000 })]), [
  plan({ prio: PENDIENTE }, si(['anon'], DE_PASO)),
  plan({ prio: CERCA }, no('ya hay 5 contactos enlazados: a demanda')),
]);
caso('Por encima del tope sin nadie a quien soltar (todos ocupados): no se suelta nada; con dos de paso de más, salen los dos', [1, 2, 3, 4, 5, 6].map((i) => L('x' + i, { prio: OCUPADO })).concat([paso('nuevo', now - 1000), paso('viejo', now - 90000)]), [
  trim(['viejo', 'nuevo']),
  trim([], { cap: 8 }),
]);
caso('Siete ocupados: por encima del tope y no se toca a nadie', [1, 2, 3, 4, 5, 6, 7].map((i) => L('x' + i, { prio: OCUPADO })), [
  trim([]),
]);
caso('Por encima del tope, si solo queda uno con pendientes que no esté ocupado, sale ese (el repaso solo respeta a los ocupados y a los recién abiertos)', [1, 2, 3, 4, 5, 6].map((i) => L('x' + i, { prio: OCUPADO })).concat([L('pend', { prio: PENDIENTE })]), [
  trim(['pend']),
]);
caso('Las conexiones de paso no cuentan como «contactos de sobra»: con 4 contactos callados y 2 de paso el repaso no suelta nada', [1, 2, 3, 4].map((i) => L('k' + i, { lastAt: now - 500000 })).concat([paso('p1', now - 500000), paso('p2', now - 600000)]), [
  trim([]),
  plan({ prio: PENDIENTE }, si(['p2'], DE_PASO)),
]);
caso('Repaso con las dos reglas: por encima del tope sale lo menos importante (aunque sea reciente) y luego los callados de sobra', [paso('paso', now - 1000), L('k1', { lastAt: now - 500000 }), L('k2', { lastAt: now - 400000 }), L('k3', { lastAt: now - 300000 }), L('k4', { lastAt: now - 10000 }), L('k5', { lastAt: now - 9000 }), L('k6', { lastAt: now - 8000 }), L('k7', { lastAt: now - 7000 })], [
  trim(['paso', 'k1', 'k2', 'k3']),
]);
caso('Con otro tope (3 enlaces, 2 en el repaso)', [L('a'), L('b'), paso('c', now - 1000)], [
  plan({ prio: PENDIENTE }, si(['c'], DE_PASO), { cap: 3 }),
  plan({ prio: CERCA }, no('el hueco libre es para quien tenga pendientes'), { cap: 3 }),
  plan({ prio: PASO }, no(SIN_PASO), { cap: 3 }),
  plan({ prio: CERCA }, si(), { cap: 0, near: 0 }),                                              // 0 = los de siempre (6 y 4)
  trim(['c'], { cap: 2 }),
]);
caso('Repaso con otro tiempo de callado (10 s)', [L('a', { lastAt: now - 20000 }), L('b', { lastAt: now - 20000 }), L('c', { lastAt: now - 20000 }), L('d', { lastAt: now - 20000 }), L('e', { lastAt: now - 20000 })], [
  trim([]),
  trim(['a'], { idleMs: 10000 }),
]);
caso('Cómo se mira un enlace (lo que hacía _linkList): recién abierto = aún no listo o abierto hace menos de 15 s; callado desde = lo último oído o cuando se abrió', [], [
  { op: 'link', args: ['k', CERCA, true, false, now - 600000, 0, now], sale: { fresh: true, lastAt: now - 600000 } },          // aún conectando
  { op: 'link', args: ['k', CERCA, true, true, now - 14999, 0, now], sale: { fresh: true, lastAt: now - 14999 } },
  { op: 'link', args: ['k', CERCA, true, true, now - 15000, 0, now], sale: { fresh: false, lastAt: now - 15000 } },
  { op: 'link', args: ['k', PENDIENTE, true, true, now - 600000, now - 3000, now], sale: { fresh: false, lastAt: now - 3000 } },
  { op: 'link', args: ['k', PASO, false, true, 0, now - 3000, now], sale: { fresh: false, lastAt: now - 3000 } },
  { op: 'link', args: ['k', PASO, false, true, 0, 0, now], sale: { fresh: false, lastAt: 0 } },
  { op: 'link', args: ['k', PASO, false, true, 0, 0, 5000], sale: { fresh: false, lastAt: 0 } },                                // sin hora de apertura no es «recién abierto» (ni con el reloj por poco)
]);
caso('La prioridad de un contacto: ocupado 4 > pendientes 3 > chat abierto 2 > contacto cerca 1 > de paso 0', [], [
  { op: 'prio', args: [true, true, true, true], sale: 4 }, { op: 'prio', args: [true, false, false, false], sale: 4 },
  { op: 'prio', args: [false, true, true, true], sale: 3 }, { op: 'prio', args: [false, false, true, true], sale: 2 },
  { op: 'prio', args: [false, false, false, true], sale: 1 }, { op: 'prio', args: [false, false, false, false], sale: 0 },
]);
caso('El repaso solo toca con los enlaces casi llenos (tope − 1)', [], [
  { op: 'trimDue', args: [4, 0], sale: false }, { op: 'trimDue', args: [5, 0], sale: true }, { op: 'trimDue', args: [7, 0], sale: true },
  { op: 'trimDue', args: [1, 3], sale: false }, { op: 'trimDue', args: [2, 3], sale: true },
]);

const doc = {
  _: 'Fase 2 de Bluetooth, paso 3: vectores comunes del tope de enlaces (plan §5.3 «Tope»; son linkPlan / linkTrim de ble_linkmgr.js con los casos de tests/sim/enlacestope.js). Los corren LinkCapTest.kt (LinkCap.kt) y tests/sim/linkcapvec.js (tests/sim/link_cap.js). enlaces = los que hay: key, prio (4 ocupado, 3 pendientes, 2 chat abierto, 1 contacto cerca, 0 de paso), contact (si falta: prio ≥ 1), fresh (recién abierto; si falta, no), lastAt (callado desde). Cada paso: op plan (want = quién pide: prio y manual; opts: cap, near, waiting, addOpen; sale = allow, close, why, hold) · op trim (now; opts: cap, near, idleMs, addOpen; sale = enlaces que se sueltan, en orden) · op link (args = key, prio, contact, ready, openedAt, heardAt, now; sale = fresh, lastAt) · op prio (args = busy, pending, chat, contact) · op trimDue (args = cuántos enlaces, tope o 0).',
  conf: { CAP_LINKS: 6, CAP_NEAR: 4, LINK_IDLE_MS: 120000, LINK_FRESH_MS: 15000, LINK_WAIT_MS: 30000 },
  prio: { OCUPADO, PENDIENTE, CHAT, CERCA, PASO },
  casos,
};
module.exports = doc;
if (require.main === module) {
  fs.writeFileSync(path.join(__dirname, 'link_cap.json'), JSON.stringify(doc, null, 1) + '\n');
  console.log('link_cap.json: ' + casos.length + ' casos, ' + casos.reduce((n, c) => n + c.pasos.length, 0) + ' pasos');
}
