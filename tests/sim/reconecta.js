// Fase 2 de Bluetooth, paso 3 (docs/PLAN_BLUETOOTH_28-11.md §5.3 y §6): el RECONECTOR ÚNICO vive en el nativo. La app ya no conecta
// ni corta: pide (lista de deseos), y quien llama, espera tras un fallo, congela, cede y aplica el tope es la máquina (LinkDial).
// Dos teléfonos con la app real, solo Bluetooth. Un escenario por corrida (segundo argumento):
//   S3   (+S12, S21, S4) el PROCESO de B congelado: medio muerto en ≤ 30 s; el nativo reintenta con su espera (la app NO); al tercer
//        «no contesta» en 10 min, CONGELADO: como mucho 3 llamadas hasta ahí y NINGUNA durante el congelado; la app lo lee en la
//        foto, un síntoma «congelado» (ya no «zombi») y UNA línea discreta en su chat. S21: abrir su chat a mano = un intento ya.
//        S4: B se descongela y llama: sale del congelado, listo, y el texto pendiente llega.
//   S6   caída real y vuelta: B se aleja 70 s y vuelve. Mientras no está: pocos intentos (solo mientras «cerca», con espera
//        creciente) y ninguno después; al volver a verlo, reconecta en < 4 s (lo que fallaba era la distancia).
//   S7   los dos se ven a la vez (Bluetooth apagado y encendido en los dos): UNA sola llamada (la del NEXO ID menor; el mayor
//        cede), un solo enlace, ningún corte por repetido.
//   S17  B con la app cerrada y sin servidor (sin servicio): al 4.º intento seguido, pausa de 30 s (B16) que lleva el NATIVO y la
//        app lee en la foto (EN_PAUSA, sin_servicio); ≤ 5 intentos en el primer minuto.
//   PURO sin app, con la máquina del simulador y reloj de mentira: S13 (proceso congelado 4 h con un texto pendiente: llamadas en
//        4 h: 28–30 desde el 10-12 con la pausa 2 → 5 → 10 min del dueño; antes 8–9 con 10 → 60) y S24 (6 enlaces caen a la vez: las llamadas de ESTE teléfono salen repartidas y de una en
//        una; el «≤ 3 conexiones en el peor segundo con 40 teléfonos» del plan NO se mide aquí: depende de los 40).
// CONTRAPRUEBA (S3, S6, S7, S17): con la build anterior y el nativo de antes del paso 3 → FALLO
//   tests/sim/build.sh 5a11e6d && NEXO_SIM_KPASO2=1 node reconecta.js builds/5a11e6d S3
// Uso: node reconecta.js <dir_build> <S3|S6|S7|S17|PURO>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const CASO = String(process.argv[3] || 'S3').toUpperCase();
const TAG = 'RECONECTA';
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, wifi: null, appStateEvents: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
const norm = (m) => String(m || '').replace(/[:\-.]/g, '').toLowerCase();
async function boot(name, native) {
  native.listeners = new Map();
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  let vis = 'visible';
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const p = { name, native, win, bi: win.bleInterface };
  p.setActive = (on) => { vis = on ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); native.setAppActive(on); };
  // avisos de enlace que el nativo da a la app (conexiones y caídas) y síntomas para el diagnóstico automático
  p.ev = { con: 0, dis: 0 }; p.sintomas = [];
  const emit = native.emit.bind(native);
  native.emit = (e, d) => { if (e === 'onDeviceConnected') p.ev.con++; if (e === 'onDeviceDisconnected') p.ev.dis++; return emit(e, d); };
  win.addEventListener('nexo:diag:symptom', (e) => p.sintomas.push((e.detail && e.detail.kind) + ':' + (e.detail && e.detail.info)));
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.bi.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function sendFile(p, name, type, bytes) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([bytes], name, { type })] }); fin.dispatchEvent(new p.win.Event('change'));
}
async function hasFile(p, from, b64) {
  const list = await p.win.vaultLoadMessages(from);
  return list.some((m) => !m._own && m.attachmentType && !m.deleted && (m.attachmentPayload || p.native.files.get(m.attachmentRef)) === b64);
}
const rnd = (n, s) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * 7919 + s) & 255; return b; };
async function waitFor(fn, ms, paso) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(paso || 200); } return null; }
const hasMsg = async (p, from, txt) => (await p.win.vaultLoadMessages(from)).some((m) => !m._own && m.content === txt);
const save = () => { try { fs.writeFileSync(path.join(__dirname, 'last_logs_reconecta_' + CASO.toLowerCase() + '.txt'), logs.join('\n')); } catch (e) {} };

// lo que la máquina del nativo mandó hacer (native_mock linkLog; con el nativo de antes del paso 2 no existe: vacío)
const cuts = (n, desde) => (n.linkLog || []).filter((x) => x.what === 'cut' && x.t >= (desde || 0));
const lps = (n, desde) => (n.linkLog || []).filter((x) => x.what === 'lp' && x.t >= (desde || 0));
const snap = (p, nx) => (typeof p.bi.linkSnap === 'function' && p.bi.linkSnap(nx)) || {};
const listo = (p, nx) => !!p.bi._bleReadyFor(nx);
const awake = (p, nx) => (typeof p.bi.btAwake === 'function' ? p.bi.btAwake(nx) : undefined);
function fin(r, ok) {
  r.resultado = ok ? 'OK' : 'FALLO';
  r.errores = logs.filter((l) => /\] error: /.test(l) && !/favicon|Not implemented/.test(l)).slice(0, 4);
  save();
  console.log(TAG + ' ' + JSON.stringify(r));
  process.exit(0);
}


const dials = (n, desde) => (n.linkLog || []).filter((x) => x.what === 'connect' && x.t >= (desde || 0));

// ───────────────────────────── PURO: S13 y S24 con la máquina sola ─────────────────────────────
function puro() {
  const { LinkCore } = require('./link_core.js');
  const r = { prueba: 'reconecta', caso: 'PURO' };
  const B = 'nxbbbbbbbb', MB = 'aabbccddee01';
  // S13: proceso del otro congelado 4 h; se le ve cada 10 s y hay un texto esperando. Cada llamada conecta y nadie termina.
  const runs = [];
  for (let k = 0; k < 60; k++) {
    const c = new LinkCore('nxaaaaaaaa', 1, Math.random);
    let now = 1000, n = 0, estado = [];
    const H4 = 4 * 3600 * 1000;
    let cl = [];
    const hacer = (out) => { for (const a of out) { if (a.t === 'connect') { n++; cl = [{ mac: a.mac, connected: true, subscribed: false, mtu: 0, coded: false, nx: a.nx }]; estado.push(now); } else if (a.t === 'cut') cl = []; } };
    hacer(c.setWants('app', [{ nx: B, prio: 3 }], now, 0));
    let nextSeen = now, nextWants = now + 60000, lastSync = '';
    while (now < H4) {
      if (now >= nextSeen) { hacer(c.seen(B, MB, -60, false, now)); nextSeen = now + 10000; }
      if (now >= nextWants) { hacer(c.setWants('app', [{ nx: B, prio: 3 }], now, 0)); nextWants = now + 60000; }
      const sig = JSON.stringify(cl);
      if (sig !== lastSync) { lastSync = sig; hacer(c.sync(cl, [], now)); const s2 = JSON.stringify(cl); if (s2 !== lastSync) { lastSync = s2; hacer(c.sync(cl, [], now)); } }
      const w = c.nextWake();
      if (w > 0 && w <= now) hacer(c.tick(now));
      now += 100;
    }
    const st = c.snap(B, now).state;
    // se descongela y nos llama él: el enlace entrante verifica → fuera del congelado
    hacer(c.sync([], [{ mac: 'bbbbbbbbbb99', connected: true, subscribed: true, mtu: 247, coded: false, nx: B }], now));
    const id = (c.fsm.peers.get('bbbbbbbbbb99') || {}).lpId;
    hacer(c.lpAck('bbbbbbbbbb99', id, 'ok', true, now + 100));
    runs.push({ n, st, tras: c.snap(B, now + 200).state });
  }
  const ns = runs.map((x) => x.n).sort((a, b) => a - b);
  r.S13_llamadas_en_4h = { min: ns[0], mediana: ns[Math.floor(ns.length / 2)], max: ns[ns.length - 1] };
  r.S13_congelado_al_final_de = runs.filter((x) => x.st === 'CONGELADO').length + '/' + runs.length; // (los demás, justo entre una congelación y la siguiente)
  r.S13_al_llamar_el_queda_listo = runs.every((x) => x.tras === 'LISTO');
  // S24 (lo que se puede medir de ESTE teléfono): 6 contactos con enlace listo desde hace rato caen a la vez y siguen a la vista.
  // El primer reintento de cada uno sale con un azar de hasta 2 s y las llamadas van de UNA EN UNA (nunca dos en el aire).
  const c = new LinkCore('nxaaaaaaaa', 1, Math.random);
  const N = 6, nxs = [], macs = [];
  for (let i = 0; i < N; i++) { nxs.push('nxc' + String(i).padStart(7, '0')); macs.push('cc00000000' + String(i).padStart(2, '0')); }
  let now = 1000;
  const W = nxs.map((nx) => ({ nx, prio: 3 }));
  c.setWants('app', W, now, 0);
  c.sync([], macs.map((m, i) => ({ mac: m, connected: true, subscribed: true, mtu: 247, coded: false, nx: nxs[i] })), now);
  for (let i = 0; i < N; i++) { const p = c.fsm.peers.get(macs[i]); c.lpAck(macs[i], p.lpId, 'ok', true, now + 10); }
  now = 200000;
  c.setWants('app', W, now - 2000, 0);
  for (let i = 0; i < N; i++) c.seen(nxs[i], macs[i], -60, false, now - 1000);
  const llamadas = []; let cl = [], dosEnElAire = false;
  const hacer = (out) => { for (const a of out) { if (a.t === 'connect') { if (cl.some((x) => !x.connected)) dosEnElAire = true; llamadas.push(now); cl.push({ mac: a.mac, connected: false, subscribed: false, mtu: 0, coded: false, nx: a.nx, at: now }); } else if (a.t === 'cut') cl = cl.filter((x) => x.mac !== a.mac); } };
  const T0 = now;
  hacer(c.sync([], [], now)); // caen los 6 a la vez
  const fin = now + 20000; let last = '[]';
  while (now < fin) {
    // cada llamada tarda 300 ms en conectar y 200 ms más en quedar lista
    for (const x of cl) { if (!x.connected && now - x.at >= 300) x.connected = true; if (x.connected && !x.subscribed && now - x.at >= 500) { x.subscribed = true; x.mtu = 247; } }
    const view = cl.map((x) => ({ mac: x.mac, connected: x.connected, subscribed: x.subscribed, mtu: x.mtu, coded: false, nx: x.nx }));
    const sig = JSON.stringify(view);
    if (sig !== last) { last = sig; hacer(c.sync(view, [], now)); for (const x of cl) { const p = c.fsm.peers.get(x.mac); if (x.subscribed && p && p.lpId) hacer(c.lpAck(x.mac, p.lpId, 'ok', true, now)); } }
    const w = c.nextWake(); if (w > 0 && w <= now) hacer(c.tick(now));
    now += 50;
  }
  let peor = 0; for (const t of llamadas) peor = Math.max(peor, llamadas.filter((u) => u >= t && u < t + 1000).length);
  r.S24_llamadas = llamadas.length; r.S24_peor_segundo = peor; r.S24_enlazados = cl.filter((x) => x.subscribed).length;
  r.S24_primera_ms = llamadas.length ? llamadas[0] - T0 : null; r.S24_ultima_ms = llamadas.length ? llamadas[llamadas.length - 1] - T0 : null;
  r.S24_nunca_dos_en_el_aire = !dosEnElAire;
  const ok = r.S13_llamadas_en_4h.max <= 32 && // 10-12 pausa 2 → 5 → 10 min (dueño 28-11, «más intentos»): ~1 llamada cada 8–12 min (antes ≤ 9 con 10 → 60)
     r.S13_al_llamar_el_queda_listo && r.S24_llamadas === 6 && r.S24_enlazados === 6 && r.S24_nunca_dos_en_el_aire && r.S24_peor_segundo <= 4 && r.S24_ultima_ms >= 1000;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log(TAG + ' ' + JSON.stringify(r));
  process.exit(0);
}
if (CASO === 'PURO') puro();
else (async () => {
  const r = { prueba: 'reconecta', caso: CASO, build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); const B = await boot('B', nB);
  const idA = A.bi.localNexoId.toLowerCase(), idB = B.bi.localNexoId.toLowerCase();
  r.A_es_el_menor = idA < idB;
  // lo que la memoria del reconector de A apunta (para el diagnóstico de la prueba; con el nativo de antes no hay reconector)
  const fallos = [];
  if (nA.linkFsm.dial) { const f0 = nA.linkFsm.dial.mem.fail.bind(nA.linkFsm.dial.mem); nA.linkFsm.dial.mem.fail = (nx, tipo, now, prisa) => { fallos.push(tipo); return f0(nx, tipo, now, prisa); }; }
  A.bi.togglePanel(); const paired = await addFound(A, 'B'); if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.bi.togglePanel();
  if (!paired) return fin(Object.assign(r, { error: 'no empareja' }), false);
  await openChatWith(A, 'B'); sendText(A, 'hola'); await sleep(2000);
  await openChatWith(B, 'A'); sendText(B, 'hola tú');
  r.emparejados_s = await waitFor(() => hasMsg(A, idB, 'hola tú'), 40000);
  r.enlace_listo = listo(A, idB) && listo(B, idA);
  if (!r.emparejados_s || !r.enlace_listo) return fin(Object.assign(r, { error: 'sin enlace tras emparejar' }), false);
  await sleep(3000);
  // la app no conecta ni corta: esos métodos ya no existen en el nativo, y sí pidió por la lista de deseos
  r.app_sin_conectar_ni_cortar = !A.native.plugin().connectToDevice && !A.native.plugin().disconnectDevice;
  r.deseos_mandados = (nA.stats.linkWants || 0) > 0 && (nA.lastWants || []).some((w) => w.nx === idB);

  // ───────────────────────────── S3 (+S12, S21, S4) ─────────────────────────────
  if (CASO === 'S3') {
    const t0 = Date.now();
    B.setActive(false); nB.setProcFrozen(true);
    r.medio_muerto_s = await waitFor(() => cuts(nA, t0).some((c) => c.why === 'medio_muerto'), 45000, 100);
    r.congelado_s = await waitFor(() => snap(A, idB).state === 'CONGELADO', 150000, 200);
    const tC = Date.now();
    r.llamadas_hasta_congelar = dials(nA, t0).length;
    r.motivos_de_corte = cuts(nA, t0).map((c) => c.why).join(',');
    r.fallos_apuntados = fallos.join(',');
    const s = snap(A, idB);
    r.foto = { state: s.state, why: s.why, fails: s.fails, min: Math.round(((Number(s.frozenUntil) || 0) - Date.now()) / 60000) };
    r.btFrozen = typeof A.bi.btFrozen === 'function' && A.bi.btFrozen(idB);
    r.sintoma_congelado = A.sintomas.filter((x) => x.indexOf('congelado:' + idB) === 0).length;
    r.sintoma_zombi = A.sintomas.filter((x) => /^zombi/.test(x)).length;
    await sleep(500);
    const nota = A.win.document.getElementById('nexo-bt-frozen');
    r.linea_en_su_chat = !!nota && (nota.textContent || '').length > 20;
    // congelado: aunque se le siga viendo y haya un texto esperando, ni una llamada
    sendText(A, 'con B congelada');
    await sleep(40000);
    r.llamadas_congelado_40s = dials(nA, tC).length;
    r.sigue_congelado = snap(A, idB).state === 'CONGELADO';
    r.una_sola_linea_y_un_sintoma = A.sintomas.filter((x) => x.indexOf('congelado:' + idB) === 0).length === 1;
    // S21: abrir su chat A MANO = un intento ya (uno), aunque esté congelado
    click(A.win, A.win.document.getElementById('chat-back-btn')); await sleep(600);
    const tM = Date.now();
    await openChatWith(A, 'B');
    r.S21_intento_ms = (dials(nA, tM)[0] || {}).t ? dials(nA, tM)[0].t - tM : null;
    await sleep(9000);
    r.S21_un_intento = dials(nA, tM).length;
    // S4: B se descongela: llama él, el enlace verifica y A sale del congelado; el texto pendiente llega
    const tD = Date.now();
    nB.setProcFrozen(false); B.setActive(true);
    r.S4_listo_s = await waitFor(() => listo(A, idB) && snap(A, idB).state === 'LISTO', 60000, 200);
    r.S4_texto_llega_s = await waitFor(() => hasMsg(B, idA, 'con B congelada'), 40000);
    r.S4_linea_fuera = !A.win.document.getElementById('nexo-bt-frozen');
    void tD;
    return fin(r, r.app_sin_conectar_ni_cortar && r.deseos_mandados && r.medio_muerto_s !== null && r.medio_muerto_s <= 30 && r.congelado_s !== null && r.llamadas_hasta_congelar <= 3 &&
      r.foto.state === 'CONGELADO' && r.foto.min >= 1 && // 10-12: congela 2 min (±20 %); antes 10
       r.btFrozen && r.sintoma_congelado === 1 && r.sintoma_zombi === 0 && r.linea_en_su_chat &&
      r.llamadas_congelado_40s === 0 && r.sigue_congelado && r.una_sola_linea_y_un_sintoma && r.S21_intento_ms !== null && r.S21_intento_ms < 1500 && r.S21_un_intento === 1 &&
      r.S4_listo_s !== null && r.S4_texto_llega_s !== null && r.S4_linea_fuera);
  }

  // ───────────────────────────── S6 ─────────────────────────────
  if (CASO === 'S6') {
    await sleep(2000);
    const t0 = Date.now();
    radio.block(nA, nB); // B se aleja
    r.sin_enlace_s = await waitFor(() => !listo(A, idB), 30000, 100);
    await sleep(Math.max(0, 70000 - (Date.now() - t0)));
    r.intentos_en_la_ausencia = dials(nA, t0).length;
    const tV = Date.now();
    await sleep(8000); // ya no está «cerca» (ni visto en 2 min ni caído hace < 1 min): ni un intento más
    r.intentos_cuando_ya_no_esta_cerca = dials(nA, tV).length;
    const seen0 = () => { const c = nA.linkFsm.fsm && nA.linkFsm.fsm.contacts.get(idB); return c ? c.seenAt : 0; };
    const s0 = seen0();
    sendText(A, 'cuando vuelvas');
    radio.unblock(nA, nB); // vuelve
    const tU = Date.now();
    r.visto_otra_vez_s = await waitFor(() => seen0() > s0 && seen0() >= tU, 90000, 50);
    const tS = Date.now();
    r.listo_desde_que_se_le_ve_s = await waitFor(() => listo(A, idB), 30000, 50);
    // 08-12 (revisión de la integración: 4,0–4,7 s en la mitad de las vueltas, también con NEXOCHAT): si A es el de NEXO ID MAYOR, al verlo
    // espera primero la llamada del menor (T_YIELD 3 s + hasta 1 s sorteado, LinkDial: que no llamen los dos a la vez al volver juntos, S7)
    // y B no tiene nada que mandarle. Lo que mide S6 es que NO espere lo sorteado de los fallos (decenas de segundos): < 4 s si A es el
    // menor; si es el mayor, < 4 s + la cesión (5,5 s).
    r.limite_s = r.A_es_el_menor ? 4 : 5.5;
    r.texto_llega_s = await waitFor(() => hasMsg(B, idA, 'cuando vuelvas'), 30000);
    void tS;
    return fin(r, r.sin_enlace_s !== null && r.intentos_en_la_ausencia >= 1 && r.intentos_en_la_ausencia <= 5 && r.intentos_cuando_ya_no_esta_cerca === 0 &&
      r.visto_otra_vez_s !== null && r.listo_desde_que_se_le_ve_s !== null && r.listo_desde_que_se_le_ve_s < r.limite_s && r.texto_llega_s !== null);
  }

  // ───────────────────────────── S7 ─────────────────────────────
  if (CASO === 'S7') {
    await sleep(2000);
    const t0 = Date.now();
    nA.setBt(false); nB.setBt(false);
    await sleep(1500);
    r.sin_enlace = !listo(A, idB) && !listo(B, idA);
    const t1 = Date.now();
    nA.setBt(true); nB.setBt(true);
    // escalón 3 (DECISIONES_30-11 §3): sin nada pendiente no se busca; un mensaje de cada uno (sin internet) hace buscar a los dos a la vez
    sendText(A, 'de A tras encender'); sendText(B, 'de B tras encender');
    r.listo_los_dos_s = await waitFor(() => listo(A, idB) && listo(B, idA), 40000, 100);
    await sleep(12000); // lo que tardaba el desempate de repetidos de antes
    r.llamadas_de_A = dials(nA, t1).length; r.llamadas_de_B = dials(nB, t1).length;
    r.enlaces_de_A = nA.clients.size + nA.serverConnected.size; r.enlaces_de_B = nB.clients.size + nB.serverConnected.size;
    r.cortes_por_repetido = cuts(nA, t1).concat(cuts(nB, t1)).filter((c) => c.why === 'repetido').length;
    r.llamo_el_menor = idA < idB ? (r.llamadas_de_A === 1 && r.llamadas_de_B === 0) : (r.llamadas_de_B === 1 && r.llamadas_de_A === 0);
    r.llegan_los_dos = (await waitFor(() => hasMsg(B, idA, 'de A tras encender'), 20000)) !== null && (await waitFor(() => hasMsg(A, idB, 'de B tras encender'), 20000)) !== null;
    void t0;
    return fin(r, r.sin_enlace && r.listo_los_dos_s !== null && r.llamo_el_menor && r.enlaces_de_A === 1 && r.enlaces_de_B === 1 && r.cortes_por_repetido === 0 && r.llegan_los_dos);
  }

  // ───────────────────────────── S17 ─────────────────────────────
  if (CASO === 'S17') {
    await sleep(2000);
    // B cierra la app del todo y su servidor GATT desaparece (sigue anunciando): conectar con él da «sin servicio»
    nB.opts.noClosedRx = true; nB.destroyActivity(); nB.serverUp = false;
    r.sin_enlace_s = await waitFor(() => !listo(A, idB), 30000, 100);
    const t0 = Date.now();
    sendText(A, 'con B cerrada');
    r.en_pausa_por_sin_servicio_s = await waitFor(() => snap(A, idB).state === 'EN_PAUSA' && snap(A, idB).why === 'sin_servicio', 60000, 100);
    r.llamadas_hasta_la_pausa = dials(nA, t0).length;
    const s = snap(A, idB);
    r.foto = { state: s.state, why: s.why, fails: s.fails, pausa_s: Math.round(((Number(s.pausedUntil) || 0) - Date.now()) / 1000) };
    r.btPaused_ms = typeof A.bi.btPaused === 'function' ? A.bi.btPaused(idB) : -1;
    await sleep(Math.max(0, 60000 - (Date.now() - t0)));
    r.llamadas_en_el_primer_minuto = dials(nA, t0).length;
    return fin(r, r.sin_enlace_s !== null && r.en_pausa_por_sin_servicio_s !== null && r.llamadas_hasta_la_pausa === 4 && r.foto.pausa_s >= 20 && r.btPaused_ms > 15000 && r.llamadas_en_el_primer_minuto <= 5);
  }
  return fin(Object.assign(r, { error: 'caso desconocido' }), false);
})();
