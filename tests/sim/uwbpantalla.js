// D-19 (dueño 26-12: «Ana está a 12 metros» y la flecha): lo que se ve en «Buscar a…» con UWB, por el camino real (openFind, la
// propuesta y la respuesta por las acciones del modo, la medida por onUwb). Mentira: el plugin, el grupo y el reloj.
// Uso: node uwbpantalla.js [dir_build]
//  A  encendido, pero este teléfono no tiene el chip o no dio el permiso: ni metros ni avisos; la pantalla dice lo de siempre
//  B  con medida y dirección: metros, flecha girada y la palabra (de frente, derecha, izquierda, detrás)
//  C  sin dirección fiable: solo metros, sin flecha; dice si te acercas por los metros
//  D  la medida vieja se olvida sola; el color y «¡Ya lo encontraste!» van con los metros, no con la señal
//  E  los 29 idiomas tienen los textos, con el nombre y la distancia; ninguno se queda en español
//  F  al cerrar se apaga la radio; la barra amarilla del modo no tapa el nombre de arriba
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/', pretendToBeVisual: true });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'MutationObserver', 'screen']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
global.CustomEvent = dom.window.CustomEvent; global.Event = dom.window.Event;
let oculta = false; Object.defineProperty(document, 'hidden', { get: () => oculta, configurable: true });
const yo = 'nx1aaaaaaa', el = 'nx1bbbbbbb', G = 'gr1';
const vuelta = async () => { for (let i = 0; i < 20; i++) await new Promise((x) => setImmediate(x)); };
(async () => {
  const r = { prueba: 'uwbpantalla', build: path.basename(buildDir) };
  const olog = console.log; console.log = () => {}; console.warn = () => {};
  const mandado = [], nativo = []; let oye = null, tiene = false;
  let t = Date.now(); const dn = Date.now; Date.now = () => t;
  // el repaso de cada segundo, a mano: la prueba no espera al reloj
  const cada = new Map(); let nT = 0; const si = global.setInterval, ci = global.clearInterval;
  global.setInterval = (f) => { cada.set(++nT, f); return nT; }; global.clearInterval = (n) => cada.delete(n);
  window.setInterval = global.setInterval; window.clearInterval = global.clearInterval;
  const grupo = { id: G, members: [yo, el], cc: { me: t + 3600000, mem: { [el]: t + 3600000 } } };
  window.NEXO_FORCE_LANG = 'es';
  window.bleInterface = { localNexoId: yo, groups: { get: (g) => (g === G ? grupo : null), all: () => [grupo], _save() {}, memberName: () => 'Ana' },
    sendChatMessage: (nx, txt) => { const o = JSON.parse(txt); if (o.op === 'uwb') mandado.push(o); return Promise.resolve(); } };
  window.Capacitor = { Plugins: { NexoBLE: { uwb: (a) => { nativo.push(a); return Promise.resolve(!tiene ? { ok: false, why: 'no_tiene' } : a.op === 'puede' ? { ok: true, c: [9], q: [11], az: true } : { ok: true }); }, addListener: (n, f) => { if (n === 'onUwb') oye = f; return Promise.resolve({ remove() {} }); } } } };
  try {
    const C = await importSrc('ui/concierto.js'), N = await importSrc('ui/find_near.js'), F = await importSrc('ui/find_ui.js'), U = await importSrc('ui/uwb_cerca.js'), I = await importSrc('ui/i18n.js');
    const v = (c) => document.querySelector('#nexo-find .find-' + c), tx = (c) => v(c).textContent, flecha = () => (v('arrow').style.display === 'none' ? null : v('arrow').style.transform);
    let rssi = -70; const senal = N.nearNote;
    const paso = async (m, az, n) => { for (let i = 0; i < (n || 1); i++) { t += 1000; senal(el, rssi, t); if (m !== null) oye({ s: mandado[0].s, m, az }); [...cada.values()].forEach((f) => f()); await vuelta(); } };
    // A
    F.openFind(el, 'Ana', G); await paso(null, 0, 3);
    r.A_apagado = U.UWB_ON === true && nativo.length === 1 && mandado.length === 0 && document.body.children.length === 1 && tx('level') === 'Cerca' && tx('geo') === 'Ya está cerca: sigue el color.' && flecha() === null;
    r.F_barra_no_tapa = /--nx-arriba/.test(document.getElementById('nexo-find').getAttribute('style'));
    F.closeFind();
    // B
    tiene = true; F.openFind(el, 'Ana', G); await paso(null, 0, 1);
    C.ccOnAction(el, { act: 'cc', g: G, op: 'uwb', p: 2, s: mandado[0].s, a: mandado[0].a === 'aabb' ? 'aabc' : 'aabb' }); await vuelta();
    const abrio = nativo.some((a) => a.op === 'abrir');
    await paso(12.2, 50);
    r.B_metros = abrio && tx('level') === 'Ana está a 12 metros' && tx('trend') === 'A tu derecha' && flecha() === 'rotate(50deg)' && tx('geo') === '' && /derecho/.test(tx('hint'));
    const dir = []; for (const a of [0, -20, -90, 90, 170, -170]) { await paso(12, a); dir.push(tx('trend') + ' ' + flecha()); }
    r.B_dir = dir.map((d) => d.replace(/ rotate.*/, '')).join('|') === 'De frente|De frente|A tu izquierda|A tu derecha|Detrás de ti|Detrás de ti' && dir.every((d, i) => ((parseInt(d.split('rotate(')[1], 10) - [0, -20, -90, 90, 170, -170][i]) % 360) === 0);
    const g1 = parseInt(dir[4].split('rotate(')[1], 10), g2 = parseInt(dir[5].split('rotate(')[1], 10); r.B_gira_por_lo_corto = Math.abs(g2 - g1) === 20;
    // C
    await paso(12, null, 7); r.C_quieto = tx('trend') === '' && flecha() === null && tx('level') === 'Ana está a 12 metros' && /distancia/.test(tx('hint'));
    await paso(9, null, 2); r.C_acerca = tx('trend') === 'Te estás acercando ▲'; await paso(9, null, 8); await paso(11, null, 2); r.C_aleja = tx('trend') === 'Te estás alejando ▼';
    // D: la señal dice «juntos», los metros no
    rssi = -50; await paso(12, null, 14); r.D_manda_el_metro = v('dot').dataset.color !== 'blue' && !document.getElementById('nexo-find-found');
    rssi = -80; await paso(1.1, null, 1); r.D_un_metro = tx('level') === 'Ana está a 1 metro' && v('dot').dataset.color === 'blue'; await paso(0.2, null, 1); r.D_pegados = tx('level') === 'Ana está a 1 metro';
    await paso(1.2, null, 11); r.D_encontrado = !!document.getElementById('nexo-find-found');
    await paso(null, null, 4); r.D_vieja_fuera = tx('level') === 'Intermedio' && tx('geo') === 'Ya está cerca: sigue el color.';
    // E
    await I._loadAllForTest(); const mal = [], K = ['find_uwb_at', 'find_uwb_front', 'find_uwb_right', 'find_uwb_left', 'find_uwb_back', 'find_uwb_hint_dir', 'find_uwb_hint_m'];
    const es = {}; I.setLang('es'); K.forEach((k) => { es[k] = I.t(k, ''); });
    for (const l of I.LANGS) { I.setLang(l); window.NEXO_FORCE_LANG = l; const m = K.map((k) => I.t(k, '')); if (m.some((x) => !x) || !/\{name\}/.test(m[0]) || !/\{d\}/.test(m[0]) || (l !== 'es' && m.some((x, i) => x === es[K[i]])) || new Set(m).size !== K.length) mal.push(l);
      await paso(12, null, 1); if (!/Ana/.test(tx('level')) || !/12|١٢|۱۲|১২|१२|၁၂/.test(tx('level')) || /[{}]/.test(tx('level'))) mal.push(l + ':' + tx('level')); (r._muestra = r._muestra || []).push(l + ' ' + tx('level')); }
    r.E_idiomas = mal.length === 0 || mal.join(',').slice(0, 300);
    // F
    nativo.length = 0; F.closeFind(); await vuelta(); r.F_apaga = nativo.map((a) => a.op).join() === 'cerrar';
  } catch (e) { r.error = String(e && e.stack || e).slice(0, 400); }
  Date.now = dn; global.setInterval = si; global.clearInterval = ci; console.log = olog;
  if (process.env.MUESTRA) console.log((r._muestra || []).join('\n')); delete r._muestra;
  const pru = Object.keys(r).filter((k) => /^[A-F]_/.test(k)), ok = !r.error && pru.length === 15 && pru.every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('UWBPANTALLA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})();
