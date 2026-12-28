// MODO CONCIERTO: de cuándo es la posición de quien busco. Su teléfono repite la última cada 15 s si el GPS no da otra; dice cuánto hace que la
// tomó («ag»), que no depende de que su reloj o el mío estén en hora. De verdad: la pantalla de búsqueda, ccOnAction y el sobre cifrado del nativo;
// mentira solo el grupo, el GPS y el reloj (a mano). Uso: node conciertohora.js [dir_build]
//  A  quieto 14 min: sigue en la pantalla (manda señal) y dice de cuándo es su posición; sin señal 10 min, se olvida
//  B  su reloj 1 h atrasado, 3 h adelantado o puesto en hora a media búsqueda: la edad sale bien igual
//  C  una que llega tarde no pisa a la nueva, y la guardada de otra búsqueda no pasa por reciente
//  D  a mí me buscan con la app a la vista: también digo cuánto hace que la tomé y de qué búsqueda es
//  E  un teléfono de antes (sin «ag») sigue como estaba
'use strict';
const path = require('path'), crypto = require('crypto');
const { importSrc, buildDir } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
global.CustomEvent = dom.window.CustomEvent; global.Event = dom.window.Event;
const yo = 'nx1aaaaaaa', el = 'nx1bbbbbbb', G = 'gr12345678', S = 1000, MIN = 60000;
const clave = crypto.randomBytes(32).toString('base64');
const sella = (o) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', Buffer.from(clave, 'base64'), iv); c.setAAD(Buffer.from('NEXO-CC|' + G + '|' + el + '|' + yo)); return G + '.' + Buffer.concat([iv, c.update(JSON.stringify(o)), c.final(), c.getAuthTag()]).toString('base64'); };
const vuelta = async () => { for (let i = 0; i < 20; i++) await new Promise((x) => setImmediate(x)); };
(async () => {
  const r = { prueba: 'conciertohora', build: path.basename(buildDir) }, mal = [];
  const di = (k, v) => { r[k] = v; if (!v) mal.push(k); };
  const olog = console.log; console.log = () => {}; console.warn = () => {};
  let t = Date.now(); Date.now = () => t; // reloj a mano
  const repasos = new Set(); global.setInterval = window.setInterval = (f) => { const h = { f }; repasos.add(h); return h; }; global.clearInterval = window.clearInterval = (h) => { repasos.delete(h); };
  const pasa = async () => { [...repasos].forEach((h) => h.f()); await vuelta(); };
  const mandado = [], lejos = t + 11 * 3600000;
  const grupo = { id: G, members: [yo, el], cc: { me: lejos, k: clave, mk: {}, mem: { [el]: lejos } } };
  window.bleInterface = { localNexoId: yo, groups: { get: (g) => (g === G ? grupo : null), all: () => [grupo], _save() {} }, sendChatMessage: (nx, txt) => { mandado.push(JSON.parse(txt)); return Promise.resolve(); } };
  let miGps = null; Object.defineProperty(global.navigator, 'geolocation', { value: { watchPosition: (ok) => { miGps = ok; return 1; }, clearWatch() {} }, configurable: true });
  const C = await importSrc('ui/concierto.js'), F = await importSrc('ui/find_ui.js');
  const abre = async () => { F.closeFind(); mandado.length = 0; F.openFind(el, 'Beto', G); await vuelta(); };
  const geo = () => [...document.querySelectorAll('#nexo-find .find-level, #nexo-find .find-geo')].map((e) => e.textContent).join(' · ');
  const ve = async () => { await pasa(); if (miGps) miGps({ coords: { latitude: 19.4326, longitude: -99.1332, accuracy: 5 } }); await pasa(); return geo(); };
  // lo que manda su nativo: tomada hace `ag`, con su reloj corrido `reloj`; `viaje`: lo que tardó en llegar
  const nativa = async (ag, reloj, viaje, la) => { await C.ccNativeLoc(el, sella({ la: la || 19.4317, lo: -99.1343, ac: 9, ts: t - (viaje || 0) + (reloj || 0) - ag, ag })); };
  const lejosDe = /A unos 1[0-9]0 m/, espera = /Esperando su ubicación/;

  await abre(); await nativa(0); const t1 = await ve();
  di('A_recien_tomada_sin_edad', lejosDe.test(t1) && !/su ubicación de hace/.test(t1));
  for (let ag = 15 * S; ag <= 14 * MIN; ag += 15 * S) { t += 15 * S; await nativa(ag); }
  r.A_texto = await ve();
  di('A_quieto_sigue_y_dice_de_cuando', lejosDe.test(r.A_texto) && /su ubicación de hace 14 min/.test(r.A_texto));
  await abre(); await nativa(0); await ve(); t += 9 * MIN; const t9 = await ve(); t += 2 * MIN; const t11 = await ve();
  di('A_sin_senal_se_olvida', /hace 9 min/.test(t9) && espera.test(t11));

  for (const [n, reloj] of [['atrasado', -60 * MIN], ['adelantado', 180 * MIN]]) {
    await abre(); await nativa(5 * MIN, reloj); const a = await ve();
    for (let i = 1; i <= 8; i++) { t += 15 * S; await nativa(5 * MIN + i * 15 * S, reloj); }
    const b = await ve(); di('B_reloj_' + n, /hace 5 min/.test(a) && /hace 7 min/.test(b));
  }
  await abre(); await nativa(3 * MIN, -60 * MIN); await ve(); t += 15 * S; await nativa(3 * MIN + 15 * S, 0); r.B_texto = await ve();
  di('B_reloj_puesto_en_hora', /hace 3 min/.test(r.B_texto));

  await abre(); await nativa(0); t += 60 * S; await nativa(0); const nueva = await ve(); await nativa(0, 0, 50 * S, 19.40); const tras = await ve();
  di('C_la_que_llega_tarde_no_pisa', lejosDe.test(nueva) && tras === nueva);
  await abre(); C.ccOnAction(el, { g: G, op: 'loc', la: 19.4317, lo: -99.1343, ac: 9, ts: t - 15 * MIN, ag: 0, s: t - 1 }); 
  di('C_la_de_otra_busqueda_no_vale', espera.test(await ve()));
  { const busca = () => mandado.find((m) => m.op === 'seek'); for (let i = 0; i < 2000 && !busca(); i++) await vuelta(); const u = busca().u; t += 4 * S; C.ccOnAction(el, { g: G, op: 'loc', la: 19.4317, lo: -99.1343, ac: 9, ts: t - 62 * MIN, ag: 2 * MIN, s: u }); }
  di('C_la_de_esta_con_reloj_atrasado_si', /hace 2 min/.test(await ve()));

  await abre(); C.ccOnAction(el, { g: G, op: 'loc', la: 19.4317, lo: -99.1343, ac: 9, ts: t - 2 * MIN }); const e1 = await ve(); t += 9 * MIN; const e2 = await ve();
  di('E_sin_edad_como_antes', /hace 2 min/.test(e1) && espera.test(e2));
  F.closeFind();

  let hasta = t + 20 * MIN; miGps = null; mandado.length = 0; C.ccOnAction(el, { g: G, op: 'seek', u: hasta }); await vuelta();
  miGps({ coords: { latitude: 19.4326, longitude: -99.1332, accuracy: 5 } }); await vuelta(); t += 2 * MIN; await pasa();
  const mias = mandado.filter((m) => m.op === 'loc');
  di('D_digo_cuanto_hace', mias.length === 2 && mias[0].ag === 0 && mias[1].ag === 2 * MIN && mias[1].ts === t - 2 * MIN && mias.every((m) => m.s === hasta));
  r.resultado = mal.length ? 'FALLO: ' + mal.join(', ') : 'OK';
  olog('CONCIERTOHORA ' + JSON.stringify(r)); process.exit(mal.length ? 1 : 0);
})().catch((e) => { process.stdout.write('CONCIERTOHORA ' + JSON.stringify({ prueba: 'conciertohora', resultado: 'FALLO', error: String(e && e.stack) }) + '\n'); process.exit(1); });
