// D-11: lo que nadie probaba de un contacto oculto. Dentro de la app de B, a la vista: ni un letrero nombra a Secreta aunque llegue de ella un fondo,
// un «me gusta», un comentario, retos a los juegos, la confirmación de un fondo y su «está cerca»; lo que hace
// en un grupo a la vista (fondo del grupo, modo concierto) SÍ sale, como con cualquiera, y en un grupo oculto no. Si te busca una oculta o un grupo oculto,
// el letrero sale SIN nombres («Te están buscando»): la ubicación nunca se comparte sin que se vea. Con la app detrás: ni su
// «enciende tu Wi-Fi». Con B cerrada, en el teléfono: ni su solicitud de contacto ni el mensaje programado para ella. Después, lo MISMO con Secreta a
// la vista: cada letrero y cada aviso SÍ salen (si no, la prueba no diría nada). Dos teléfonos, app real en jsdom; todo llega por el camino de
// siempre (Secreta lo manda de verdad). Uso: node ocultosdentro.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let RELAYS = [];
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
const vis = {};
async function boot(name, native) {
  native.listeners = new Map();
  vis[name] = 'visible';
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.confirm = () => true;
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis[name] === 'hidden' });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
function setVisible(p, on) { vis[p.name] = on ? 'visible' : 'hidden'; p.native.setAppActive(on); p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) { let row; for (let i = 0; i < 100 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); } click(p.win, row); await sleep(600); return !!row; }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return +((Date.now() - t0) / 1000).toFixed(1); } catch (e) {} await sleep(200); } return null; }

const PNG = 'data:image/jpeg;base64,' + Buffer.alloc(300, 7).toString('base64');
(async () => {
  const radio = new Radio(), nA = new NativePhone('Secreta', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts), r = {}, fallos = [];
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('Secreta', nA); let B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const di = (k, v) => { r[k] = v; if (!v) fallos.push(k); };
  A.win.bleInterface.togglePanel(); di('empareja', await addFound(A, 'B')); A.win.bleInterface.togglePanel();
  const tiene = (p, nx, x) => p.win.vaultLoadMessages(nx).then((l) => l.some((m) => m.content === x));
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await waitFor(() => tiene(B, idA, 'hola B'), 30000);
  await openChatWith(B, 'Secreta'); sendText(B, 'hola A'); await waitFor(() => tiene(A, idB, 'hola A'), 30000); await closeChat(B);
  const gid = B.win.bleInterface.groups.create('Viaje', [idA]).id; B.win.bleInterface.groups.sendText(gid, JSON.stringify({ type: 'nexo_txt', t: 'hola grupo' }));
  di('grupo', (await waitFor(() => A.win.bleInterface.groups.get(gid), 40000)) !== null);
  const reabre = async (ocultos) => {
    B.win.close(); nB.destroyActivity(); await sleep(500);
    nB.files.set('nexo_ocultos.json', JSON.stringify({ v: 1, s: 'ab'.repeat(16), g: ocultos.length ? [{ h: 'cd'.repeat(32), ids: ocultos, vib: false }] : [] }));
    nB.load(); nB.setAppActive(true); vis.B = 'visible'; B = await boot('B', nB); await waitFor(() => A.win.bleInterface.linkOf(idB), 60000);
  };
  const ESPERA = { fondo: /compartió el fondo de este chat/, fondo_ok: /aplicó el fondo|ya tenía este fondo/, me_gusta: /le gustó tu estado/, comentario: /comentó tu estado/, raya: /Tres en raya/, tetris: /Bloques versus/, duelo: /te reta/,
    cerca: /está cerca/, concierto_busca: /pide que lo busquen/, concierto_hallo: /te encontró/, fondo_grupo: /compartió (el|un) fondo del grupo/,
    concierto_barra: /Modo concierto activo · Viaje|· Viaje/, concierto_me_busca: /te está buscando/, concierto_sigue: /En «Viaje» se apaga/ };
  // En un grupo A LA VISTA todo sigue normal aunque lo haga un contacto oculto (dueño 26-12); en un grupo oculto, nada
  const GENERICO = /^📡Te están buscando/;
  const GRUPO = ['concierto_busca', 'concierto_hallo', 'fondo_grupo', 'concierto_barra', 'concierto_sigue'], delGrupo = (x) => GRUPO.some((k) => ESPERA[k].test(x));
  // Todo lo suyo, por el camino de siempre; devuelve los letreros que salieron y los avisos del teléfono
  const todo = async (vuelta) => {
    const w = B.win, visto = [];
    const mo = new w.MutationObserver((l) => l.forEach((m) => { const pon = (x) => { const s = (x.textContent || '').trim(); if (s && !(x.closest && x.closest('#main-contacts-list'))) visto.push(s.slice(0, 160)); }; m.addedNodes.forEach(pon); if (m.type === 'characterData' && m.target.parentNode) pon(m.target.parentNode); }));
    w.localStorage.removeItem('nexbeat_prueba_sin_net'); w.NEXO_setMyStatus('mi estado ' + vuelta); await sleep(600);
    const manda = (o) => A.win.bleInterface.sendChatMessage(idB, JSON.stringify(Object.assign({ type: 'nexo_act' }, o)), 'act' + vuelta + Math.random().toString(36).slice(2, 10));
    // mi fondo para su chat, para que su confirmación cuente
    const suyo = PNG.slice(0, -4) + (vuelta === 1 ? 'CCCC' : 'DDDD'), miFondo = PNG.slice(0, -4) + (vuelta === 1 ? 'AAAA' : 'BBBB');
    mo.observe(w.document.body, { childList: true, subtree: true, characterData: true });
    await manda({ act: 'wp', h: 'x', img: suyo });
    await waitFor(() => w.chatWallpaperFor(idA) === suyo, 20000); w.setChatWallpaperFor(idA, miFondo); w.shareChatWallpaper(idA); // el suyo ya entró: el mío queda encima y su «lo tengo» cuenta
    await manda({ act: 'sl', ts: Date.now() }); await manda({ act: 'sc', t: 'qué bien', ts: Date.now() });
    await manda({ act: 'game', g: 'ttt', gid: 'ttt' + vuelta + 'abcdef', b: ['X', '', '', '', '', '', '', '', ''] });
    await manda({ act: 'game', g: 'tetvs', gid: 'tvs' + vuelta + 'abcdef', e: 'start', seed: 5, seq: 1 });
    await manda({ act: 'game', g: 'tenis', gid: 'd' + vuelta + 'abcdefgh', n: 1, e: 'inv', t: Date.now(), pz: 1 });
    w.dispatchEvent(new w.CustomEvent('nexo:ble:linkChange', { detail: { via: 'bluetooth', nexoId: idA } }));
    w.dispatchEvent(new w.CustomEvent('nexo:cc', { detail: { call: idA, g: gid } })); w.dispatchEvent(new w.CustomEvent('nexo:cc', { detail: { g: gid, sought: idA, end: 1, found: 1 } }));
    // El modo concierto de verdad: los dos en él y Secreta busca a B; después, mis estados abiertos (quién dio me gusta y comentó)
    const cc = (o) => manda(Object.assign({ act: 'cc', g: gid }, o)); await waitFor(() => w.bleInterface.groups.get(gid), 5000); w.__nexoCC.start(gid);
    await cc({ op: 'on', u: Date.now() + 36e5, r: 1, ts: Date.now() }); await cc({ op: 'seek', u: Date.now() + 6e5, ts: Date.now() });
    r['me_busca' + vuelta] = (await waitFor(() => w.__nexoCC.sought().length, 20000)) !== null; if (!r['me_busca' + vuelta]) fallos.push('me_busca' + vuelta);
    w.dispatchEvent(new w.CustomEvent('nexo:cc', { detail: { ask: 1, g: gid } })); await sleep(300);
    const fg = PNG.slice(0, -4) + 'EFGH'[vuelta].repeat(4); A.win.bleInterface.groups.sendText(gid, JSON.stringify({ type: 'nexo_act', act: 'gwp', img: fg }), null, null, null, null, { wp: 1 });
    r['llega_fondo_grupo' + vuelta] = (await waitFor(() => w.chatWallpaperFor(gid) === fg, 40000)) !== null; if (!r['llega_fondo_grupo' + vuelta]) fallos.push('llega_fondo_grupo' + vuelta);
    A.win.bleInterface.sendChatMessage(idB, 'fin ' + vuelta, 'msg_fin' + vuelta + Date.now()); await waitFor(() => tiene(B, idA, 'fin ' + vuelta), 40000);
    const salio = (k) => visto.some((x) => ESPERA[k].test(x));
    const contesta = () => ['#nexo-cc-ask .cc-ask-yes', '#nexo-cc-call .cc-call-close'].forEach((q) => { const b = w.document.querySelector(q); if (b) click(w, b); }); // como haría la persona: tapan la pantalla
    if (vuelta === 2) { // F-227: su «está cerca» sale dentro de su chat (la prueba guiada); lo demás, con el chat cerrado
      await waitFor(() => Object.keys(ESPERA).every((k) => k === 'cerca' || salio(k)), 20000); contesta(); await openChatWith(B, 'Secreta'); await waitFor(() => salio('cerca'), 15000); await closeChat(B);
    } else { if (vuelta === 1) await waitFor(() => GRUPO.every(salio), 10000); await waitFor(() => false, 3000); }
    const caja = w.document.getElementById('nexo-cc-sought'), gen = !!caja && GENERICO.test(caja.textContent) && !/Secreta|Viaje/.test(caja.textContent); if (caja) click(w, caja.querySelector('.cc-s-head'));
    const escribe = !!caja && caja.classList.contains('open') && !!caja.querySelector('input'); if (caja) caja.classList.remove('open');
    contesta();
    w.NEXO_openMyStatuses(); await sleep(300); const est = Array.from(w.document.querySelectorAll('.estado-likes, .estado-comentario')).map((e) => e.textContent).join(' | ');
    mo.disconnect(); const fuera = Object.keys(ESPERA).filter(salio), nombran = [...new Set(visto.filter((x) => /Secreta|Viaje/.test(x) && !(vuelta === 1 && delGrupo(x))))];
    // detrás: el aviso «enciende tu Wi-Fi»; cerrada: solicitud y programado
    const n0 = nB.notifLog.length; setVisible(B, false); const tj = w.bleInterface.wifiDirect && w.bleInterface.wifiDirect.tarjeta; if (tj) tj._aviso(idA); r['tarjeta' + vuelta] = !!tj; await sleep(500);
    B.win.close(); nB.destroyActivity(); await sleep(500);
    nB.tocaSolicitud(idA, 'Secreta'); nB.tocaProgramado({ id: 'p' + vuelta, chat: idA, name: 'Secreta' });
    const av = nB.notifLog.slice(n0).filter((n) => /Secreta/.test((n.name || '') + (n.text || '')) || n.chatId === idA).map((n) => n.solicitud ? 'solicitud' : n.programado ? 'programado' : n.text && /Wi-Fi/.test(n.text) ? 'wifi' : 'otro:' + (n.text || ''));
    return { est, fuera, nombran, gen, escribe, av: [...new Set(av)].sort() };
  };
  await reabre([idA]); const o = await todo(1); r.oculta = o;
  di('oculta_ningun_letrero_la_nombra', !o.nombran.length); di('mis_estados_no_la_nombran', !/Secreta|qué bien/.test(o.est) && /Aún sin/.test(o.est)); di('oculta_ningun_aviso', !o.av.length); di('grupo_a_la_vista_normal', GRUPO.every((k) => o.fuera.includes(k)));
  di('oculta_me_busca_sin_nombre', o.gen && !o.fuera.includes('concierto_me_busca') && o.escribe);
  await reabre([]); const v = await todo(2); r.faltan = Object.keys(ESPERA).filter((k) => !v.fuera.includes(k)); r.av_a_la_vista = v.av;
  di('a_la_vista_salen_todos', !r.faltan.length); di('mis_estados_la_nombran', /Secreta/.test(v.est) && /qué bien/.test(v.est)); di('a_la_vista_avisa', ['programado', 'solicitud', 'wifi'].every((x) => v.av.includes(x)));
  di('a_la_vista_me_busca_con_nombre', !v.gen && v.escribe);
  await reabre([gid]); const h = await todo(3); r.grupo_oculto = h.fuera.filter((k) => GRUPO.concat('concierto_me_busca').includes(k)); di('grupo_oculto_me_busca_sin_nombre', h.gen && !h.escribe); r.nombra_grupo = h.nombran.filter((x) => /Viaje/.test(x)); di('grupo_oculto_calla', !r.grupo_oculto.length && !r.nombra_grupo.length);
  r.fallos = fallos; r.ok = !fallos.length;
  console.log('OCULTOSDENTRO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_ocultosdentro.txt'), logs.concat(JSON.stringify(r)).join('\n')); process.exit(r.ok ? 0 : 1);
})().catch((e) => { console.log('OCULTOSDENTRO ' + JSON.stringify({ ok: false, error: String(e && e.stack || e).slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_ocultosdentro.txt'), logs.join('\n')); process.exit(1); });
