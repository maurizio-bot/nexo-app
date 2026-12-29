// Fase 2 de Bluetooth, paso 2 (docs/PLAN_BLUETOOTH_28-11.md §5.2 y §6): la PRUEBA DE VIDA del enlace es del nativo y «listo» es
// VERIFICADO. Dos teléfonos con la app real, solo Bluetooth. Un escenario por corrida (segundo argumento):
//   S2   la app de B DORMIDA (su JS parado, su nativo vivo) 75 s: el enlace sigue LISTO con `awake:false`, ni un corte ni una
//        reconexión; el texto de A lo guarda y confirma el nativo de B y B lo ve al despertar; al despertar vuelve `awake:true`.
//        (30 min enteros: vector «S2» de tests/vectores/link_fsm.json, sin un solo corte.)
//   S3   el PROCESO de B congelado (la radio acepta, nadie contesta): A lo da por medio muerto en ≤ 30 s, corta los dos papeles y
//        avisa con el motivo; mientras siga congelado ningún enlace vuelve a «listo»; al descongelarse se rehace y el texto llega.
//   S11  servidor zombi: A solo es SERVIDOR de B (lo llamó B). B se congela: A lo detecta igual (por su pregunta, sin ser cliente) y
//        corta el enlace entrante de verdad.
//   S20  archivo a medias y B se congela: se detecta en ≤ 30 s aunque haya transferencia (lo que cuenta es OÍR), sin un corte
//        mientras fluía; al volver B el archivo termina de llegar.
//   S23  reloj que salta (3340): A se congela con una pregunta en vuelo (y una ya sin contestar) y vuelve 18 s después: ese plazo NO
//        cuenta, se pregunta otra vez y no se corta un enlace sano. Contraprueba propia: --sin-reloj (la máquina sin esa regla corta).
//   S8   enlace a medias: el servidor de B se rehízo con el enlace de A abierto: A escribe al vacío. (a) Enlace callado: lo encuentra
//        la prueba de vida de A en ≤ 30 s, corta, reconecta y verifica en ≤ 10 s. (b) Con el cliente (A o B, quien rehízo el enlace) escribiendo, el otro corta a los 6 s de la primera
//        escritura sin suscripción (HalfOpenPolicy, que ya existía), A reconecta, verifica y el texto llega (nada se pierde).
//   S14  copia LE Coded primero (diag. 26-11 08:30): A conecta a la copia de largo alcance de B, que abre pero no lleva nada. Nunca
//        llega a «listo» (no verifica: se corta a los 6 s), la app no escribe nada por ella, y al verse la normal queda un enlace bueno.
//   CORTE (F-259): el otro oye y no contesta; la línea ENL- de cada teléfono dice por qué se cortó el Bluetooth.
//   VUELTA y DEDUP: lo que antes cubrían zombivuelta.js, pingcongelado.js y pingdedup.js (ver cada bloque).
// CONTRAPRUEBA (todas): con la build anterior y el nativo de antes del paso 2 → FALLO
//   tests/sim/build.sh 75b78928 && NEXO_SIM_KPASO1=1 node lpvida.js builds/75b78928 S3
// Uso: node lpvida.js <dir_build> <S2|S3|S11|S20|S23|S8|S8V|S8R|S14|VUELTA|DEDUP> [--sin-reloj]   (S8V/S8R: S8 con A = NEXO ID menor / mayor)
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const CASO = String(process.argv[3] || 'S2').toUpperCase();
const SIN_RELOJ = process.argv.includes('--sin-reloj');
const TAG = 'LPVIDA';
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
const save = () => { try { fs.writeFileSync(path.join(__dirname, 'last_logs_lpvida_' + CASO.toLowerCase() + '.txt'), logs.join('\n')); } catch (e) {} };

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

(async () => {
  const r = { prueba: 'lpvida', caso: CASO, build: path.basename(buildDir) };
  const radio = new Radio();
  const oA = Object.assign({}, base, SIN_RELOJ ? { sinRelojQueSalta: true } : {});
  // S11: nadie puede conectar CON B (se le ve pero no abre): el único enlace es el que abre B hacia A → A es solo servidor
  const oB = Object.assign({}, base, CASO === 'S11' ? { connectFails: true } : {});
  let nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', oA), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', oB);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA); let B = await boot('B', nB);
  let idA = A.bi.localNexoId.toLowerCase(), idB = B.bi.localNexoId.toLowerCase();
  // 07-12 (dueño, vía «APK release delay»): el NEXO ID sale de la clave (al azar) y en S8 decide qué desempate se prueba. S8V fija
  // «A = NEXO ID menor» (lo encuentra la prueba de vida) y S8R «A = mayor» (A suelta el viejo a medias por la llamada repetida de B):
  // se cambian los papeles antes de emparejar, y el CI corre SIEMPRE los dos, cada uno con su umbral (un fallo ya no parece «inestable»)
  if ((CASO === 'S8V' && idA > idB) || (CASO === 'S8R' && idA < idB)) { [A, B] = [B, A]; [nA, nB] = [nB, nA]; [idA, idB] = [idB, idA]; }
  // emparejar (en S11 agrega B, para que el enlace lo abra él)
  const quien = CASO === 'S11' ? B : A, otro = CASO === 'S11' ? A.name : B.name;
  quien.bi.togglePanel(); const paired = await addFound(quien, otro); if (quien.win.document.getElementById('ble-panel').classList.contains('active')) quien.bi.togglePanel();
  if (!paired) return fin(Object.assign(r, { error: 'no empareja' }), false);
  await openChatWith(quien, otro); sendText(quien, 'hola'); await sleep(2000);
  const elOtro = quien === A ? B : A;
  await openChatWith(elOtro, quien.name); sendText(elOtro, 'hola tú');
  r.emparejados_s = await waitFor(() => hasMsg(quien, quien === A ? idB : idA, 'hola tú'), 40000);
  r.enlace_listo = listo(A, idB) && listo(B, idA);
  if (!r.emparejados_s || !r.enlace_listo) return fin(Object.assign(r, { error: 'sin enlace tras emparejar' }), false);
  await sleep(3000);
  r.foto_A = [snap(A, idB).state, snap(A, idB).link].join(' ');

  // ───────────────────────────── S2 ─────────────────────────────
  if (CASO === 'S2') {
    const t0 = Date.now(), con0 = A.ev.con, dis0 = A.ev.dis;
    r.despierta_antes = awake(A, idB);
    B.setActive(false); nB.setFrozen(true); // la app de B duerme: su JS no corre; su nativo sigue
    let nunca_no_listo = true, peor = '';
    const vig = setInterval(() => { if (!listo(A, idB)) { nunca_no_listo = false; peor = snap(A, idB).state || '?'; } }, 250);
    await sleep(8000);
    sendText(A, 'con B dormida');
    r.dormida_en_s = await waitFor(() => awake(A, idB) === false, 50000);
    r.texto_confirmado_por_el_nativo_s = await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m._own && m.content === 'con B dormida' && (m.status === 'delivered' || m.status === 'read')), 30000);
    await sleep(Math.max(0, 75000 - (Date.now() - t0)));
    clearInterval(vig);
    r.dormida_s = Math.round((Date.now() - t0) / 1000);
    r.listo_todo_el_rato = nunca_no_listo; if (peor) r.estado_visto = peor;
    r.estado_final = snap(A, idB).state; r.awake_final = awake(A, idB);
    // Preguntan por turnos (el que lleva 15 s sin oír al otro): entre los dos, una ida y vuelta cada ~15 s de silencio y no más
    r.preguntas_de_A = lps(nA, t0).length; r.preguntas_de_B = lps(nB, t0).length; r.preguntas = r.preguntas_de_A + r.preguntas_de_B;
    r.cortes = cuts(nA, t0).length + cuts(nB, t0).length;
    r.reconexiones = A.ev.con - con0; r.caidas = A.ev.dis - dis0;
    r.zombi = A.sintomas.filter((x) => /^zombi/.test(x)).length;
    // despierta: ve el texto y vuelve a contar como despierta
    nB.setFrozen(false); B.setActive(true);
    r.B_lo_ve_al_despertar_s = await waitFor(() => hasMsg(B, idA, 'con B dormida'), 30000);
    r.despierta_otra_vez_s = await waitFor(() => awake(A, idB) === true, 50000);
    return fin(r, r.listo_todo_el_rato && r.estado_final === 'LISTO' && r.dormida_en_s !== null && r.cortes === 0 && r.reconexiones === 0 && r.caidas === 0 && r.zombi === 0 &&
      r.preguntas >= 2 && r.preguntas <= 8 && r.texto_confirmado_por_el_nativo_s !== null && r.B_lo_ve_al_despertar_s !== null && r.despierta_otra_vez_s !== null);
  }

  // ───────────────────────────── S3 / S11 ─────────────────────────────
  if (CASO === 'S3' || CASO === 'S11') {
    if (CASO === 'S11') {
      // (paso 3: al agregarse, A pudo llamar a B antes de saber que el enlace entrante era suyo; ese intento, que no abre, se suelta solo)
      await waitFor(() => nA.clients.size === 0, 20000, 100);
      r.A_solo_servidor = nA.clients.size === 0 && nA.serverConnected.size === 1; r.foto_A_papel = snap(A, idB).role;
    }
    await sleep(2000);
    const t0 = Date.now();
    // la rellamada tras el corte, lo antes posible (su espera se sortea, 0-2 s): el caso que tapaba el momento sin papeles
    const mem = nA.linkFsm && nA.linkFsm.dial && nA.linkFsm.dial.mem; if (mem) { const az = mem.azar; mem.azar = () => { mem.azar = az; return 0; }; r.rellamada_ya = true; }
    const habia = { cliente: Array.from(nA.clients.values()).filter((x) => x.state === 'connected').length, servidor: nA.serverConnected.size };
    r.papeles_antes = habia.cliente + ' cliente, ' + habia.servidor + ' servidor';
    B.setActive(false); nB.setProcFrozen(true); // el sistema congela el proceso entero de B
    r.medio_muerto_s = await waitFor(() => cuts(nA, t0).some((x) => x.why === 'medio_muerto'), 45000, 100);
    const c = cuts(nA, t0).filter((x) => x.why === 'medio_muerto')[0] || {};
    r.motivo = c.why || null;
    // F-LPVIDA: se cuenta cada papel que había y se cortó (lo apunta el simulador al cortarlo). Buscar cada 15 ms un momento sin papeles fallaba si
    // la rellamada llegaba antes de mirar
    const fuera = (papel) => (nA.linkLog || []).filter((x) => x.what === 'papel_fuera' && x.papel === papel && x.t >= t0).length;
    r.los_dos_papeles_cortados = habia.cliente + habia.servidor > 0 && (await waitFor(() => fuera('cliente') >= habia.cliente && fuera('servidor') >= habia.servidor, 4000, 15)) !== null;
    await sleep(600);
    r.app_ya_no_lo_da_por_listo = !listo(A, idB);
    r.foto_dice_el_motivo = (A.bi._linkLostSeen && A.bi._linkLostSeen.has(idB)) || snap(A, idB).lostWhy === 'medio_muerto';
    r.registro = (logs.filter((l) => /\[A\] warn: \[BLEInterface\] Enlace \S+ medio muerto/.test(l))[0] || '').replace(/^.*\[BLEInterface\] /, '').slice(0, 120);
    r.sintoma_zombi = A.sintomas.filter((x) => x === 'zombi:' + idB).length;
    // sigue congelado 20 s: lo que se intente no llega a «listo» (nadie contesta la suscripción ni la pregunta)
    let listo_en_falso = 0; const vig = setInterval(() => { if (listo(A, idB)) listo_en_falso++; }, 250);
    await sleep(20000); clearInterval(vig);
    r.listo_con_B_congelado = listo_en_falso;
    r.cortes_de_A = cuts(nA, t0).map((x) => x.why).join(',');
    // B vuelve
    nB.setProcFrozen(false); B.setActive(true);
    A.setActive(true); await openChatWith(A, 'B'); sendText(A, 'tras descongelar');
    r.listo_al_volver_s = await waitFor(() => listo(A, idB) && listo(B, idA), 90000);
    r.texto_llega_s = await waitFor(() => hasMsg(B, idA, 'tras descongelar'), 90000);
    const ok = r.medio_muerto_s !== null && r.medio_muerto_s <= 30 && r.motivo === 'medio_muerto' && r.los_dos_papeles_cortados && r.app_ya_no_lo_da_por_listo &&
      r.sintoma_zombi === 0 && r.listo_con_B_congelado === 0 && r.listo_al_volver_s !== null && r.texto_llega_s !== null && (CASO !== 'S11' || r.A_solo_servidor);
    return fin(r, ok);
  }

  // ───────────────────────────── CORTE (F-259) ─────────────────────────────
  // Diagnóstico 28-12 02:56 (Vivo y S24 pegados): el Vivo cortó por su prueba de vida y el S24 la había recibido o no: ninguno de los dos
  // registros lo decía. B oye y no contesta: la línea ENL- de A dice por qué cortó, y la de B, hace cuánto oía a A y que le debía respuesta.
  if (CASO === 'CORTE') {
    await sleep(2000);
    const t0 = Date.now(), n0 = logs.length;
    nB.opts.lpMudo = true;
    r.medio_muerto_s = await waitFor(() => cuts(nA, t0).some((x) => x.why === 'medio_muerto'), 60000, 100);
    const enl = (quien, nx) => (logs.slice(n0).filter((l) => l.includes('[' + quien + '] ') && l.includes(' ENL- ctc=…' + nx.slice(-4) + ' cam=BT ')).pop() || '').replace(/^.*ENL- /, '');
    await waitFor(() => enl('A', idB) && enl('B', idA), 15000, 100);
    r.linea_A = enl('A', idB); r.linea_B = enl('B', idA);
    const seg = (l, k) => { const m = new RegExp(' ' + k + '=(\\d+)s').exec(l); return m ? Number(m[1]) : null; };
    r.A_dice_por_que = / mot=medio_muerto/.test(r.linea_A);
    r.B_oia_s = seg(r.linea_B, 'oido'); r.B_debia_s = seg(r.linea_B, 'debe');
    // S24-S23 28-12 16:21: la caída estaba en el registro y la línea ENL- no (nadie preguntó por la ruta mientras duró): el motivo va también en la de la caída
    r.caida_B = (logs.slice(n0).filter((l) => l.includes('[B] ') && / desconectado/.test(l)).find((l) => /oído hace \d+ s/.test(l)) || '').slice(-140);
    nB.opts.lpMudo = false;
    r.vuelve_s = await waitFor(() => listo(A, idB) && listo(B, idA), 90000);
    return fin(r, !!r.caida_B && r.medio_muerto_s !== null && r.A_dice_por_que && r.B_oia_s !== null && r.B_oia_s <= 8 && r.B_debia_s !== null && r.B_debia_s >= 5 && r.vuelve_s !== null);
  }

  // ───────────────────────────── S20 ─────────────────────────────
  if (CASO === 'S20') {
    // un archivo que tarda decenas de segundos (radio lenta): 50 ms por escritura
    nA.opts.pace = [50, 50]; nB.opts.pace = [50, 50];
    const f = rnd(260 * 1024, 5), b64 = f.toString('base64');
    await openChatWith(A, 'B');
    const t0 = Date.now();
    await sendFile(A, 'grande.bin', 'application/octet-stream', f);
    // fluye: B confirma bloques
    r.fluye_s = await waitFor(() => (nB.stats.acksOut || 0) >= 3, 40000, 100);
    await sleep(6000);
    r.cortes_mientras_fluia = cuts(nA, t0).length + cuts(nB, t0).length;
    r.trozos_antes = nA.stats.binChunksOut || 0;
    const tF = Date.now();
    B.setActive(false); nB.setProcFrozen(true);
    r.medio_muerto_s = await waitFor(() => cuts(nA, tF).length > 0, 50000, 100);
    r.motivo = (cuts(nA, tF)[0] || {}).why || null;
    r.habia_transferencia = !!(A.bi.ackSystem && A.bi.ackSystem.outgoingStreams && A.bi.ackSystem.outgoingStreams.size) || (nA.stats.binChunksOut || 0) > r.trozos_antes;
    r.llego_entero_antes_de_congelar = await hasFile(B, idA, b64).catch(() => false);
    await sleep(3000);
    nB.setProcFrozen(false); B.setActive(true);
    r.archivo_llega_al_volver_s = await waitFor(() => hasFile(B, idA, b64), 180000, 500);
    return fin(r, r.fluye_s !== null && r.cortes_mientras_fluia === 0 && r.medio_muerto_s !== null && r.medio_muerto_s <= 30 && r.motivo === 'medio_muerto' &&
      !r.llego_entero_antes_de_congelar && r.archivo_llega_al_volver_s !== null);
  }

  // ───────────────────────────── S23 ─────────────────────────────
  if (CASO === 'S23') {
    // B deja de contestar las preguntas un momento (se pierde una respuesta): A acumula UNA sin contestar y manda la segunda
    const t0 = Date.now();
    nB.opts.noLpAnswer = true;
    // las dos apps calladas (sin nada que decirse): la pregunta de A sale a los 15 s de silencio; B tampoco pregunta (se le quita la voz)
    const plugB = B.win.Capacitor.Plugins.NexoBLE, sendB = plugB.sendMessage; const lpB = nB._linkSendLp.bind(nB);
    plugB.sendMessage = () => Promise.resolve({ sent: true }); nB._linkSendLp = () => {};
    const dos = await waitFor(() => lps(nA, t0).length >= 2, 60000, 20);
    r.segunda_pregunta_s = dos;
    // justo con la segunda en vuelo, el sistema congela el proceso de A; B vuelve a contestar (su respuesta espera en la radio de A)
    nA.setProcFrozen(true);
    nB.opts.noLpAnswer = false; plugB.sendMessage = sendB; nB._linkSendLp = lpB;
    const antes = lps(nA, t0).length;
    await sleep(18000); // > plazo (6 s) + 10 s: el plazo de esa pregunta vence con A congelado
    const tV = Date.now();
    nA.setProcFrozen(false);
    await sleep(4000);
    r.cortes_al_volver = cuts(nA, tV - 50).map((x) => x.why).join(',');
    r.pregunta_de_nuevo = lps(nA, tV - 50).length >= 1 && lps(nA, t0).length > antes;
    r.sigue_listo = listo(A, idB) && snap(A, idB).state === 'LISTO';
    r.caidas_de_A = A.ev.dis;
    r.zombi = A.sintomas.filter((x) => /^zombi/.test(x)).length;
    sendText(A, 'tras el salto'); r.texto_llega_s = await waitFor(() => hasMsg(B, idA, 'tras el salto'), 30000);
    const ok = dos !== null && r.cortes_al_volver === '' && r.pregunta_de_nuevo && r.sigue_listo && r.zombi === 0 && r.texto_llega_s !== null;
    // con --sin-reloj se espera lo contrario (la contraprueba): que SÍ corte el enlace sano
    if (SIN_RELOJ) { r.contraprueba = 'sin la regla del reloj que salta'; r.corta_un_enlace_sano = r.cortes_al_volver !== ''; return fin(r, ok); }
    return fin(r, ok);
  }

  // ───────────────────────────── S8 ─────────────────────────────
  if (CASO === 'S8' || CASO === 'S8V' || CASO === 'S8R') {
    // El servidor de B se rehace con el enlace de A abierto: B ya no lo tiene (ni suscripción); A lo ve «conectado» y escribe al vacío
    const macB = norm(nB.address);
    const aMedias = () => {
      const cl = nA.clients.get(macB); if (!cl) return false;
      cl.stale = true; nB.serverConnected.delete(norm(nA.initAddress)); nB.serverNotif.delete(norm(nA.initAddress)); nB.srvMtu.delete(norm(nA.initAddress));
      nB.emit('onDeviceDisconnected', { deviceId: nA.initAddress });
      return true;
    };
    // (a) enlace callado y B sin la regla del enlace a medias: lo encuentra la prueba de vida de A (15 s callado + 2 preguntas)
    let t0 = Date.now(), con0 = A.ev.con;
    if (!aMedias()) return fin(Object.assign(r, { error: 'A no es cliente de B' }), false);
    // 30-11 (verificación del paso 3): el corte que se mide es el de la prueba de vida. Antes de él, si el NEXO ID menor es A, B llama y A
    // corta esos enlaces nuevos por «repetido» (su enlace viejo aún consta listo): contaban como «el corte» y el reenlace salía a 21 s
    // medido desde ahí. PENDIENTE de la máquina (anotado en el TRASPASO): al llegar un repetido, preguntar YA por el enlace viejo.
    // 07-12 (CI 3240 ✗✗, aquí 1 de cada 2): desde «NEXO ID derivado de la clave pública» los ID salen al azar (antes, por orden de
    // creación: A siempre menor). Con A > B, el desempate de repetidos («se queda el que abrió el de NEXO ID menor», LinkDial.kt) se
    // queda con la llamada NUEVA de B, ya probada con la firma de pareja, y A suelta YA el enlace viejo a medias (corte «repetido» de
    // esa dirección, ~0,6 s): es justo lo PENDIENTE de arriba y mejor que esperar la prueba de vida. Las dos salidas valen; lo que se
    // exige es que el enlace a medias se vaya (≤ 30 s), A vuelva a estar listo y el texto llegue.
    const vida = () => cuts(nA, t0).filter((c) => c.why === 'medio_muerto' || c.why === 'sin_respuesta' || (c.why === 'repetido' && norm(c.mac) === macB));
    r.a_corte_s = await waitFor(() => vida().length > 0, 45000, 100);
    r.a_repetidos_antes = cuts(nA, t0).filter((c) => c.why === 'repetido' && norm(c.mac) !== macB).length;
    r.a_ids = (idA < idB ? 'A<B' : 'A>B');
    r.a_quien_corta = vida().length ? (vida()[0].why === 'repetido' ? 'A, suelta el viejo a medias: se queda la llamada nueva de B (repetido)' : 'A, por su prueba de vida (' + vida()[0].why + ')') : '?';
    let tC = Date.now();
    r.a_listo_de_nuevo_s = await waitFor(() => listo(A, idB) && listo(B, idA) && A.ev.con > con0, 40000, 100);
    await openChatWith(A, B.name); sendText(A, 'tras el enlace a medias');
    r.a_texto_llega_s = await waitFor(() => hasMsg(B, idA, 'tras el enlace a medias'), 40000);
    await sleep(3000);
    // (b) el SERVIDOR con la regla (HalfOpenPolicy: corta a los 6 s de la primera escritura sin suscripción) y el CLIENTE escribiendo:
    // no se pierde nada. 03-12 (CI 3211 y 3215: ✗ dos veces «b_omitido»): tras (a) el enlace lo rehace quien llame primero (reconector
    // único: a veces B). Antes ese tramo se saltaba y el CI pedía sus números igual; ahora se prueba con quien sea el cliente.
    const w = nA.clients.get(macB) ? { P: A, n: nA, Q: B, nq: nB, idQ: idB, idP: idA, nameQ: B.name, nameP: A.name } : { P: B, n: nB, Q: A, nq: nA, idQ: idA, idP: idB, nameQ: A.name, nameP: B.name };
    const aMediasDe = () => {
      const cl = w.n.clients.get(norm(w.nq.address)); if (!cl) return false;
      cl.stale = true; w.nq.serverConnected.delete(norm(w.n.initAddress)); w.nq.serverNotif.delete(norm(w.n.initAddress)); w.nq.srvMtu.delete(norm(w.n.initAddress));
      w.nq.emit('onDeviceDisconnected', { deviceId: w.n.initAddress });
      return true;
    };
    w.n.opts.halfOpenCut = true; t0 = Date.now(); con0 = w.P.ev.con; const dis0 = w.P.ev.dis;
    if (!aMediasDe()) return fin(Object.assign(r, { error: 'tras (a) ninguno es cliente del otro' }), false);
    r.b_escribe = w.nameP;
    if (w.P !== A) await openChatWith(w.P, w.nameQ);
    sendText(w.P, 'por el enlace a medias');
    r.b_corte_s = await waitFor(() => w.P.ev.dis > dis0, 40000, 100);
    r.b_quien_corta = cuts(w.n, t0).length ? w.nameP + ' (' + cuts(w.n, t0)[0].why + ')' : ((w.n.stats.halfOpenCuts || 0) ? w.nameQ + ' (enlace a medias, 6 s)' : '?');
    tC = Date.now();
    r.b_listo_de_nuevo_s = await waitFor(() => listo(A, idB) && listo(B, idA) && w.P.ev.con > con0, 40000, 100);
    r.b_texto_llega_s = await waitFor(() => hasMsg(w.Q, w.idP, 'por el enlace a medias'), 60000);
    r.escrituras_al_vacio = w.n.stats.staleWrites || 0;
    // S8V: por la prueba de vida (≤ 30 s); S8R: A suelta el viejo por la llamada repetida de B (≤ 5 s; medido 1,6–2,3 s aquí, margen para el CI cargado); S8: cualquiera
    const aOk = CASO === 'S8V' ? /prueba de vida/.test(r.a_quien_corta) && r.a_corte_s <= 30
      : CASO === 'S8R' ? /suelta el viejo/.test(r.a_quien_corta) && r.a_corte_s <= 5
        : /prueba de vida|suelta el viejo/.test(r.a_quien_corta) && r.a_corte_s <= 30;
    return fin(r, r.a_corte_s !== null && aOk && r.a_listo_de_nuevo_s !== null && r.a_listo_de_nuevo_s <= 10 && r.a_texto_llega_s !== null &&
      r.b_corte_s !== null && r.b_corte_s <= 10 && r.b_listo_de_nuevo_s !== null && r.b_listo_de_nuevo_s <= 10 && r.b_texto_llega_s !== null);
  }

  // ───────────────────────────── S14 ─────────────────────────────
  if (CASO === 'S14') {
    const macB = norm(nB.address), coded = 'c0de' + macB.slice(4);
    // B se aleja: cae el enlace. Vuelve a verse SOLO por su copia de largo alcance, que abre pero no lleva nada
    radio.block(nA, nB); await sleep(1500);
    nB.opts.codedCopy = true; nB.opts.codedOnly = true; nB.opts.codedDead = true;
    nB.opts.connectFails = true; nA.opts.connectFails = true; // lejos: por las direcciones normales ya no abre ninguno de los dos (paso 3: cada nativo lo intenta él, sin esperar al escaneo)
    radio.unblock(nA, nB);
    const t0 = Date.now();
    let listo_por_la_copia = 0; const vig = setInterval(() => { const k = A.bi._bleReadyFor(idB); if (k && norm(k) === coded) listo_por_la_copia++; }, 100);
    // escalón 3 (DECISIONES_30-11 §3): sin nada pendiente no se busca; el texto pendiente (sin internet) es lo que hace buscar a B
    await openChatWith(A, 'B'); sendText(A, 'con la copia de largo alcance');
    r.conecta_a_la_copia_s = await waitFor(() => (nA.stats.codedDeadLinks || 0) > 0, 90000, 100); // (hasta 20 s después del último anuncio normal no se usa la copia)
    r.cortada_sin_verificar_s = await waitFor(() => cuts(nA, t0).some((x) => x.mac === coded && x.why === 'sin_respuesta'), 20000, 100);
    await sleep(1000);
    // lo que salió por la copia, juntando los trozos (MTU 23): solo puede ser la pregunta de la prueba de vida, nada de la app
    const porLaCopia = nA.sent.filter((x) => x.to === coded).map((x) => String(x.chunk)).join('').split(/(?<=\})(?=\{)/).filter(Boolean);
    r.preguntas_por_la_copia = porLaCopia.filter((m) => /"type":"lp"/.test(m)).length;
    r.escrituras_de_la_app_por_la_copia = porLaCopia.filter((m) => !/"type":"lpa?"/.test(m)).length;
    // ahora llega también el anuncio normal
    nB.opts.codedOnly = false; nB.opts.codedDead = false; nB.opts.codedCopy = false; nB.opts.connectFails = false; nA.opts.connectFails = false;
    if (!A.bi.isScanning) { A.bi.togglePanel(); click(A.win, A.win.document.getElementById('ble-scan-btn')); await sleep(300); if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.bi.togglePanel(); }
    r.listo_por_la_normal_s = await waitFor(() => { const k = A.bi._bleReadyFor(idB); return !!k && norm(k) !== coded; }, 60000);
    clearInterval(vig);
    r.listo_por_la_copia = listo_por_la_copia;
    r.texto_llega_s = await waitFor(() => hasMsg(B, idA, 'con la copia de largo alcance'), 60000);
    r.zombi = A.sintomas.filter((x) => /^zombi/.test(x)).length;
    r.enlaces_de_A_al_final = nA.clients.size + nA.serverConnected.size;
    return fin(r, r.conecta_a_la_copia_s !== null && r.cortada_sin_verificar_s !== null && r.listo_por_la_copia === 0 && r.escrituras_de_la_app_por_la_copia === 0 &&
      r.listo_por_la_normal_s !== null && r.texto_llega_s !== null && r.zombi === 0);
  }
  // ───────────────────────────── VUELTA ─────────────────────────────
  // (sustituye a zombivuelta.js y pingcongelado.js) Entrar y salir de la app no toca un enlace sano: el nativo lo ha seguido vigilando
  // y la app solo lee la foto (ni «recuperar», ni «sin comprobar», ni un ping al volver). Y si el otro se congela con MI app dormida,
  // lo detecta mi nativo sin la app; al volver, la app lo sabe en el acto (antes: 104 s y 9 pings entrando y saliendo; luego 60 s).
  if (CASO === 'VUELTA') {
    const RITMO = [[0, true], [5, false], [11, true], [16, false], [22, true]];
    const t0 = Date.now(), dis0 = A.ev.dis, con0 = A.ev.con, desde0 = snap(A, idB).readySince, m0 = logs.length;
    A.setActive(false); nA.setFrozen(true); await sleep(20000); // «las 5 h» con la app oculta y su JS parado
    for (const [seg, on] of RITMO) { await sleep(Math.max(0, t0 + 20000 + seg * 1000 - Date.now())); nA.setFrozen(!on); A.setActive(on); }
    await sleep(8000);
    r.S_cortes = cuts(nA, t0).length + cuts(nB, t0).length;
    r.S_caidas = A.ev.dis - dis0; r.S_reconexiones = A.ev.con - con0;
    r.S_misma_vida_del_enlace = !!desde0 && snap(A, idB).readySince === desde0;
    r.S_sigue_listo = listo(A, idB) && snap(A, idB).state === 'LISTO';
    r.S_zombi = A.sintomas.filter((x) => /^zombi/.test(x)).length;
    r.S_pings_de_la_app = logs.slice(m0).filter((l) => /\[A\].*(Ping a |sin respuesta al primer ping|sin comprobar)/.test(l)).length;
    // el otro se congela con mi app dormida
    A.setActive(false); nA.setFrozen(true); await sleep(1000);
    const tF = Date.now();
    B.setActive(false); nB.setProcFrozen(true);
    r.Z_mi_nativo_lo_detecta_dormida_s = await waitFor(() => cuts(nA, tF).length > 0, 45000, 100);
    r.Z_motivo = (cuts(nA, tF)[0] || {}).why || null;
    await sleep(1500);
    const tV = Date.now();
    nA.setFrozen(false); A.setActive(true);
    r.Z_la_app_lo_sabe_al_volver_s = await waitFor(() => !listo(A, idB), 30000, 50);
    r.Z_sintoma = A.sintomas.filter((x) => x === 'zombi:' + idB).length;
    void tV;
    nB.setProcFrozen(false); B.setActive(true);
    await openChatWith(A, 'B'); sendText(A, 'tras despertar');
    r.R_texto_llega_s = await waitFor(() => hasMsg(B, idA, 'tras despertar'), 90000);
    return fin(r, r.S_cortes === 0 && r.S_caidas === 0 && r.S_reconexiones === 0 && r.S_misma_vida_del_enlace && r.S_sigue_listo && r.S_zombi === 0 && r.S_pings_de_la_app === 0 &&
      r.Z_mi_nativo_lo_detecta_dormida_s !== null && r.Z_mi_nativo_lo_detecta_dormida_s <= 30 && r.Z_motivo === 'medio_muerto' &&
      r.Z_la_app_lo_sabe_al_volver_s !== null && r.Z_la_app_lo_sabe_al_volver_s <= 2 && r.Z_sintoma === 0 && r.R_texto_llega_s !== null); // paso 3: un medio muerto suelto ya no es un síntoma «zombi»
  }

  // ───────────────────────────── DEDUP ─────────────────────────────
  // (sustituye a pingdedup.js, 3172: zombi falso con el HONOR) Con una pregunta en vuelo, la APP cierra ese enlace (repetido, tope…):
  // no es un medio muerto ni un síntoma. Control: el mismo enlace sin que nadie lo cierre y el otro sin contestar SÍ se corta, una vez.
  if (CASO === 'DEDUP') {
    const t0 = Date.now();
    nB.opts.noLpAnswer = true; // B deja de contestar las preguntas
    const plugB = B.win.Capacitor.Plugins.NexoBLE, sendB = plugB.sendMessage, lpB = nB._linkSendLp.bind(nB);
    const callaB = (on) => { plugB.sendMessage = on ? () => Promise.resolve({ sent: true }) : sendB; nB._linkSendLp = on ? () => {} : lpB; };
    callaB(true);
    r.pregunta_en_vuelo_s = await waitFor(() => lps(nA, t0).length >= 1, 40000, 20);
    const mac = norm(A.bi._bleReadyFor(idB) || '');
    A.bi._dropLinkMac(mac, 'prueba'); // la app SUELTA ese enlace (paso 3: ya no corta ella: se lo pide al nativo, que corta los dos papeles)
    nB.opts.noLpAnswer = false; callaB(false); // B vuelve a contestar: lo único raro fue la pregunta que se quedó sin respuesta al cerrar
    await sleep(14000);
    r.falso_corte = cuts(nA, t0).map((x) => x.why).filter((w) => w !== 'suelta').join(','); // el único corte es el pedido («suelta»)
    r.falso_zombi = A.sintomas.filter((x) => /^zombi/.test(x)).length + logs.filter((l) => /\[A\].*medio muerto/.test(l)).length;
    // control: con el enlace otra vez en pie, B deja de contestar y nadie lo cierra
    if (!A.bi.isScanning) { A.bi.togglePanel(); click(A.win, A.win.document.getElementById('ble-scan-btn')); await sleep(300); if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.bi.togglePanel(); }
    r.vuelve_el_enlace_s = await waitFor(() => listo(A, idB) && listo(B, idA), 60000);
    await sleep(2000);
    const t1 = Date.now();
    nB.opts.noLpAnswer = true; callaB(true);
    r.control_corta_s = await waitFor(() => cuts(nA, t1).some((x) => x.why === 'medio_muerto'), 50000, 100);
    await sleep(8000);
    r.control_cortes = cuts(nA, t1).filter((x) => x.why === 'medio_muerto').length;
    r.control_sintomas = A.sintomas.filter((x) => x === 'zombi:' + idB).length;
    r.control_avisos = logs.filter((l) => /\[A\] warn: \[BLEInterface\] Enlace \S+ medio muerto/.test(l)).length;
    return fin(r, r.pregunta_en_vuelo_s !== null && !!mac && r.falso_corte === '' && r.falso_zombi === 0 && r.vuelve_el_enlace_s !== null &&
      r.control_corta_s !== null && r.control_corta_s <= 30 && r.control_cortes === 1 && r.control_sintomas === 0 && r.control_avisos === 1);
  }

  return fin(Object.assign(r, { error: 'caso desconocido: ' + CASO }), false);
})().catch((e) => { save(); console.log(TAG + ' ' + JSON.stringify({ prueba: 'lpvida', caso: CASO, resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(0); });
