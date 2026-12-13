// Cola 13-12 (llamada de 3: «B y C no se oyen»): B y C NO son contactos (la señal y la voz entre ellos no pasan). A los oye a los dos
// → A hace de puente solo: le pasa a C la voz de B y a B la de C (tipo 'r'), sin doble y sin eco, y los tres lo ven en pantalla.
//  P1  C oye a B y B oye a C (a través de A), una sola vez cada paquete; A sigue oyéndose con los dos;
//  P2  en B, C sale «a través de A» (estado 'relay', via A) y A ve que hace de puente; pasado el tiempo de invitación C sigue en la llamada;
//  P3  con la malla completa (B y C sí se oyen) A NO reenvía nada y nadie oye doble;
//  P4  (cola 13-12, paso 2) si C cuelga, A se lo dice a B en su estado ('l') y B lo marca «Salió» ('gone') al momento, no «Sin señal».
// Contraprueba (sin el arreglo): C no oye a B ni B a C; a los RING_MS, C sale como «No contestó» en B. Uso: node gcpuente.js
'use strict';
const { webcrypto } = require('crypto');
if (!global.crypto) global.crypto = webcrypto;
if (typeof global.btoa !== 'function') global.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
if (typeof global.atob !== 'function') global.atob = (s) => Buffer.from(s, 'base64').toString('binary');
if (typeof global.CustomEvent !== 'function') global.CustomEvent = function (type, init) { this.type = type; this.detail = init && init.detail; };
global.window = { dispatchEvent() {}, NEXO_GCALL_RING_MS: 4000 };
let BLOCK = null; // par [x, y] que no se alcanza (ni señal ni voz)
const cut = (a, b) => BLOCK && ((a === BLOCK[0] && b === BLOCK[1]) || (a === BLOCK[1] && b === BLOCK[0]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const _n = (x) => (x || '').toString().toLowerCase().trim();

const registry = {};         // nx → instancia GroupCall
function makeBle(nx) {
  return {
    localNexoId: nx,
    _quietOut: new Set(), _callOut: new Set(),
    lan: { quality() { return { up: true }; }, canReach() { return true; } },
    net: { mailboxOk() { return false; } },
    _bleReadyFor() { return null; },
    sendChatMessage(toNx, json, mid) {
      if (cut(_n(nx), _n(toNx))) return Promise.reject(new Error('no es contacto'));
      setTimeout(() => { const t = registry[_n(toNx)]; if (!t) return; let o; try { o = JSON.parse(json); } catch (e) { return; } if (o && o.type === 'nexo_gcall') t.onSignal(nx, o); }, 0);
      return Promise.resolve();
    },
    _sendMessageNative(link, json) {
      const toNx = String(link).indexOf('lan:') === 0 ? String(link).slice(4) : String(link);
      if (cut(_n(nx), _n(toNx))) return Promise.resolve();
      setTimeout(() => { const t = registry[_n(toNx)]; if (!t) return; let p; try { p = JSON.parse(json); } catch (e) { return; } if (p && p.type === 'vf') t.onFrame(p, 'lan'); }, 0);
      return Promise.resolve();
    },
  };
}
function makeHub(rec) {
  rec.playedV = rec.playedV || []; // #138: imágenes recibidas por tramo
  return function (opts) {
    const hub = {
      _onPacket: opts.onPacket, _onVideoPacket: opts.onVideoPacket, started: false, camOn: false, opts: opts,
      start() { hub.started = true; return Promise.resolve({ codec: 'opus' }); },
      stop() { hub.started = false; },
      play(nx, bytes) { rec.played.push({ nx: nx, len: bytes.length }); },
      playVideo(nx, bytes) { rec.playedV.push({ nx: nx, len: bytes.length }); }, // #138: imagen de un tramo
      camera(on) { hub.camOn = !!on; },  // #138: encender/apagar MI cámara
      flip() { hub.flipped = true; return Promise.resolve('user'); }, // #138
      mute(on) { hub.muted = !!on; },  // #dueño 31-10: silenciar la captura compartida
      screen(on) { hub.scrOn = !!on; }, screenFrame(d, w, h) { hub.scrFrames = (hub.scrFrames || 0) + 1; hub.scrLast = [d, w, h]; }, // 13-11: compartir pantalla
      emit(bytes) { hub._onPacket(bytes); },  // simula salida del micrófono
      emitVideo(bytes) { if (hub._onVideoPacket) hub._onVideoPacket(bytes); },  // #138: simula imagen de la cámara
    };
    rec.hub = hub; return hub;
  };
}
function legOf(inst, nx) { return inst.gc && inst.gc.legs.get(_n(nx)); }
const count = (rec, nx) => rec.played.filter((x) => _n(x.nx) === nx).length;

async function escena(r, pre, ids, block) {
  const { createGroupCall } = await import('../../src/ui/group_call.js');
  const [A_ID, B_ID, C_ID] = ids;
  BLOCK = block ? [B_ID, C_ID] : null;
  const recA = { played: [] }, recB = { played: [] }, recC = { played: [] };
  const A = createGroupCall(makeBle(A_ID), makeHub(recA)), B = createGroupCall(makeBle(B_ID), makeHub(recB)), C = createGroupCall(makeBle(C_ID), makeHub(recC));
  registry[A_ID] = A; registry[B_ID] = B; registry[C_ID] = C;
  await A.start([B_ID, C_ID]); await sleep(60);
  B.accept(); C.accept(); await sleep(120);
  r[pre + 'estados'] = [A, B, C].map((x) => x.gc && x.gc.state).join(',');
  // los tres «hablan» un poco (el estado con a quién oye cada uno sale cada 2 s)
  for (let i = 0; i < 8; i++) { recA.hub.emit(new Uint8Array([9, 9, 9, 9, 9, 9, 9, i])); recB.hub.emit(new Uint8Array([1, 1, 1, 1, 1, 1, 1, i])); recC.hub.emit(new Uint8Array([2, 2, 2, 2, 2, 2, 2, i])); await sleep(400); }
  recA.played = []; recB.played = []; recC.played = [];
  recB.hub.emit(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])); recC.hub.emit(new Uint8Array([8, 7, 6, 5, 4, 3, 2, 1])); recA.hub.emit(new Uint8Array([5, 5, 5, 5, 5, 5, 5, 5]));
  await sleep(300);
  r[pre + 'C_oye_B'] = count(recC, B_ID); r[pre + 'B_oye_C'] = count(recB, C_ID);
  r[pre + 'B_oye_A'] = count(recB, A_ID); r[pre + 'C_oye_A'] = count(recC, A_ID); r[pre + 'A_oye_B'] = count(recA, B_ID); r[pre + 'A_oye_C'] = count(recA, C_ID);
  const sb = B.state(), sa = A.state();
  const lc = (sb.legs || []).find((l) => _n(l.nx) === C_ID) || {};
  r[pre + 'B_ve_C'] = lc.state + (lc.via ? ' via ' + (lc.via === A_ID ? 'A' : lc.via) : '');
  r[pre + 'A_puente'] = (sa.bridging || []).length;
  if (block) { // pasado el tiempo de invitación (RING_MS 4 s) C sigue
    for (let i = 0; i < 6; i++) { recB.hub.emit(new Uint8Array([3, 3, 3, i])); recC.hub.emit(new Uint8Array([4, 4, 4, i])); await sleep(500); }
    const l2 = legOf(B, C_ID);
    r[pre + 'C_sigue_en_B'] = !!(B.gc && B.gc.roster.has(C_ID) && l2 && l2.state === 'relay');
    C.hangup(); // P4: C se va; su «me voy» a B no pasa (no son contactos): se lo dice A
    for (let i = 0; i < 6; i++) { recA.hub.emit(new Uint8Array([6, 6, 6, i])); recB.hub.emit(new Uint8Array([7, 7, 7, i])); await sleep(500); }
    const l3 = legOf(B, C_ID);
    r[pre + 'B_ve_C_tras_colgar'] = l3 ? l3.state : 'sin tramo';
    r[pre + 'C_fuera_en_B'] = !!(B.gc && !B.gc.roster.has(C_ID));
    r[pre + 'B_sigue_con_A'] = !!(B.gc && legOf(B, A_ID) && legOf(B, A_ID).state === 'active');
  }
  try { A.hangup(); B.hangup(); C.hangup(); } catch (e) {}
  await sleep(100);
}

(async () => {
  const r = { prueba: 'gcpuente' };
  await escena(r, 'P_', ['nxa0000001', 'nxb0000002', 'nxc0000003'], true);
  await escena(r, 'M_', ['nxa0000011', 'nxb0000012', 'nxc0000013'], false);
  r.P1 = r.P_C_oye_B === 1 && r.P_B_oye_C === 1 && r.P_B_oye_A === 1 && r.P_C_oye_A === 1 && r.P_A_oye_B === 1 && r.P_A_oye_C === 1;
  r.P2 = r.P_B_ve_C === 'relay via A' && r.P_A_puente >= 2 && r.P_C_sigue_en_B === true;
  r.P4 = r.P_B_ve_C_tras_colgar === 'gone' && r.P_C_fuera_en_B === true && r.P_B_sigue_con_A === true;
  r.P3 = r.M_C_oye_B === 1 && r.M_B_oye_C === 1 && r.M_B_oye_A === 1 && r.M_C_oye_A === 1 && r.M_A_puente === 0 && r.M_B_ve_C === 'active';
  r.resultado = r.P1 && r.P2 && r.P3 && r.P4 ? 'OK' : 'FALLO';
  console.log('GCPUENTE ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GCPUENTE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
