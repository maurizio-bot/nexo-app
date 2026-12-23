// Fénix fase 3, puntos 4 y 5 (dueño 06-12, docs/FENIX.md): guardianes que se ajustan a los contactos, UNA confirmación en persona
// obligatoria y criptográfica (K = K_bt ⊕ K_sh ⊕ K_pin), las demás por internet, y la cuenta usable YA con aviso y «No fue él».
//  U  (sin radio, funciones de fenix_regla.js): U1 la regla (0→nada, 1→1+PIN, 2→2, 3→3, 4+→4; aviso 24 h con 3+ y 48 h con 1–2);
//     U2 t trozos SIN K_bt no abren nada y con K_bt sí; U3 PIN (PBKDF2): sin él o con otro no abre; U4 «directo» = solo Bluetooth.
//  F1 A con 4 contactos (B–E): reparte 4 de 4 con la regla nueva; cada guardián guarda K_bt, la lista de guardianes y la lista
//     firmada (para el «No fue él»). F1b migración: el estado de la regla vieja (sin K_bt) se rehace solo con versión nueva.
//  F2 CONTRAPRUEBA: el teléfono nuevo N, sin Bluetooth con nadie, consigue las 4 confirmaciones POR INTERNET → NO recupera (falta la
//     parte en persona) y lo dice (need_bt); con esos mismos 4 trozos + la K_bt del almacén de B, sí (la única pieza que faltaba).
//  F3 Recuperación real: B en persona (Bluetooth) → su respuesta trae K_bt y la lista; N pide solo a C, D y E por internet; cada
//     uno toca «El código coincide» (S7a: tras el código de la petición) → N vuelve como A (mismo NEXO ID y contactos).
//  F4 Aviso: B–E ven «A recuperó su cuenta en otro teléfono» con «No fue él» (son guardianes); C lo toca → B, D, E dejan de confiar
//     en el teléfono nuevo (rd del kx): B descarta lo que N le manda y no le manda nada; N se entera. Un «No fue él» falso (firma de
//     quien no es guardián) no vale.
// Uso: node fenix3.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const FX = { pingMs: 600000, lostMs: 3600000, tickMs: 3000, rebuildMs: 3000, segMin: 3, segMaxMs: 20000 }; // la regla de verdad (sin n/t de prueba)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
let RELAYS = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } };
      win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {}; win.NEXO_FENIX_TEST = FX; win.NEXO_FENIX_ENTORNO = false; /* S3 r4 (rojo #3500): esta prueba es la Fase 3 de ANTES del Entorno (recuperar con la MISMA llave, aviso «No fue él» de 24 h); con FE_ON_DEFAULT = true la cuenta se recupera con llave NUEVA (sucesión, por diseño) y ese flujo lo prueba fenixentorno.js */ win.confirm = () => true;
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  // 08-12: el NEXO ID llega aparte (tras la identidad); con 5 teléfonos a la vez a veces pasaba de los 800 ms y la prueba leía null
  for (let i = 0; i < 300 && !(win.bleInterface && win.bleInterface.localNexoId); i++) await sleep(100);
  await sleep(800);
  return { name, native, win, bi: win.bleInterface };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(600); return !!row;
}
// 08-12 (revisión de la integración: F4_historial = null siempre): «nexo:ble:closeChat» es el AVISO de que el chat se cerró, no la orden:
// el chat de B seguía abierto y «hola C», «hola D» y «hola E» iban todos a B (el historial que se esperaba de C, D y E no existía).
// Se cierra como el usuario, con la flecha de volver.
async function closeChat(p) { const b = p.win.document.getElementById('chat-back-btn'); if (b) click(p.win, b); else p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(600); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  if (p.win.bleInterface.isScanning) { click(p.win, p.win.document.getElementById('ble-scan-btn')); await sleep(400); }
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(400); } return null; }
const json = (nat, f) => { try { return JSON.parse(nat.files.get(f) || 'null'); } catch (e) { return null; } };
// GF(2^8) con 0x11b (como shard_crypto.js): interpolación en x = 0
const gmul = (a, b) => { let p = 0; for (let i = 0; i < 8; i++) { if (b & 1) p ^= a; const hi = a & 0x80; a = (a << 1) & 0xff; if (hi) a ^= 0x1b; b >>= 1; } return p; };
const ginv = (a) => { for (let b = 1; b < 256; b++) if (gmul(a, b) === 1) return b; return 0; };
function interp0(pts) {
  const out = Buffer.alloc(32);
  for (let b = 0; b < 32; b++) { let acc = 0; for (let i = 0; i < pts.length; i++) { let num = 1, den = 1; for (let j = 0; j < pts.length; j++) { if (i === j) continue; num = gmul(num, pts[j].x); den = gmul(den, pts[i].x ^ pts[j].x); } acc ^= gmul(pts[i].y[b], gmul(num, ginv(den))); } out[b] = acc; }
  return out;
}
function openBlob(K, blob, o, ep) {
  try { const raw = Buffer.from(blob, 'base64'), d = nodeCrypto.createDecipheriv('aes-256-gcm', K, raw.subarray(0, 12)); d.setAAD(Buffer.from('NEXO-FENIX|v1|' + o + '|' + ep)); d.setAuthTag(raw.subarray(raw.length - 16)); return JSON.parse(Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString()); } catch (e) { return null; }
}
const xor = (...bs) => { const o = Buffer.alloc(32); bs.forEach((b) => { if (b) for (let i = 0; i < 32; i++) o[i] ^= b[i]; }); return o; };

(async () => {
  const r = { prueba: 'fenix3', build: path.basename(buildDir) };
  // ---------- U: funciones de la regla ----------
  let R = null;
  try { R = await importSrc('fenix/fenix_regla.js'); } catch (e) { r.U_error = 'sin fenix_regla.js'; }
  if (R) {
    const want = { 0: null, 1: '1/1/pin/48', 2: '2/2/-/48', 3: '3/3/-/24', 4: '4/4/-/24', 5: '4/4/-/24', 6: '6/4/-/24', 10: '10/4/-/24', 25: '10/4/-/24' };
    const got = {}; Object.keys(want).forEach((k) => { const x = R.fxRule(Number(k)); got[k] = x ? x.n + '/' + x.t + '/' + (x.pin ? 'pin' : '-') + '/' + x.avisoMs / 3600000 : null; });
    r.U1_regla = Object.keys(want).every((k) => got[k] === want[k]) ? true : got;
    const { ShardCrypto } = await importSrc('fenix/shard_crypto.js');
    const K = nodeCrypto.randomBytes(32), kb = nodeCrypto.randomBytes(32), sc = new ShardCrypto(); sc.n = 6; sc.k = 4;
    const sh = sc.splitSecret(new Uint8Array(xor(K, kb))).map((x) => ({ x: x.index, y: Buffer.from(x.value, 'hex') }));
    const i0 = interp0([sh[0], sh[2], sh[3], sh[5]]);
    const c1 = R.fxKeyCandidates(new Uint8Array(i0), [], null), c2 = R.fxKeyCandidates(new Uint8Array(i0), [new Uint8Array(kb)], null);
    r.U2_sin_kbt_no = c1.every((c) => !Buffer.from(c.k).equals(K));
    r.U2_con_kbt_si = c2.some((c) => Buffer.from(c.k).equals(K));
    const salt = nodeCrypto.randomBytes(16).toString('hex'), t0 = Date.now();
    const kp = await R.fxPinKey('482916', salt, R.FX_PIN_ITERS, { oprf: true }), kpMal = await R.fxPinKey('482917', salt, R.FX_PIN_ITERS, { oprf: true }); // 3247 (D): PBKDF2 solo con el guardián (OPRF)
    r.U3_pbkdf2_ms = Date.now() - t0;
    const kp2 = nodeCrypto.pbkdf2Sync(Buffer.from('NEXO-FENIX-PIN|v1|482916'), Buffer.from(salt, 'hex'), 600000, 32, 'sha256');
    const sc1 = new ShardCrypto(); sc1.n = 1; sc1.k = 1;
    const s1 = sc1.splitSecret(new Uint8Array(xor(K, kb, kp2))).map((x) => ({ x: x.index, y: Buffer.from(x.value, 'hex') }));
    const one = interp0(s1);
    r.U3_pin = R.FX_PIN_ITERS >= 600000 && Buffer.from(kp).equals(kp2) && R.fxKeyCandidates(new Uint8Array(one), [new Uint8Array(kb)], kp).some((c) => Buffer.from(c.k).equals(K)) &&
      !R.fxKeyCandidates(new Uint8Array(one), [new Uint8Array(kb)], kpMal).some((c) => Buffer.from(c.k).equals(K)) && !R.fxKeyCandidates(new Uint8Array(one), [new Uint8Array(kb)], null).some((c) => Buffer.from(c.k).equals(K));
    r.U4_directo = R.fxDirect('AA:BB:CC:DD:EE:01') && !R.fxDirect('net:nx12345678') && !R.fxDirect('lan:nx12345678') && !R.fxDirect('AA:BB:CC:DD:EE:01', { sealed: true }) &&
      !R.fxDirect('AA:BB:CC:DD:EE:01', { hp: 1 }) && !R.fxDirect('AA:BB:CC:DD:EE:01', { net: true }) && !R.fxDirect('');
  }

  // ---------- F1: reparto con la regla nueva ----------
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const contacts = ['B', 'C', 'D', 'E'], names = ['A'].concat(contacts);
  const nat = {}, P = {};
  names.forEach((n, i) => { nat[n] = new NativePhone(n, n.repeat(2) + ':' + n.repeat(2) + ':' + n.repeat(2) + ':' + n.repeat(2) + ':' + n.repeat(2) + ':0' + (i + 1), opts); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].bi.localNexoId.toLowerCase();
  const idA = id('A');
  for (const x of contacts) {
    const others = names.filter((n) => n !== 'A' && n !== x);
    others.forEach((o) => radio.block(nat.A, nat[o]));
    P.A.bi.togglePanel(); const ok = await addFound(P.A, x); P.A.bi.togglePanel();
    await sleep(800);
    await openChatWith(P.A, x); await sendText(P.A, 'hola ' + x); await sleep(2500); await closeChat(P.A);
    others.forEach((o) => radio.unblock(nat.A, nat[o]));
    if (!ok) { r.error = 'no empareja A' + x; break; }
  }
  const store = (x) => (json(nat[x], 'nexo_fenix_store.json') || { owners: {} }).owners[idA] || null;
  const v2ok = (x, ep) => { const s = store(x); return !!(s && s.r === 2 && /^[0-9a-f]{64}$/.test(s.kb || '') && Array.isArray(s.gs) && s.gs.length === 4 && s.ros && s.ros.sig && (!ep || s.ep >= ep)); };
  r.F1_reparto_s = await waitFor(() => contacts.every((x) => v2ok(x)), 150000);
  const stA = json(nat.A, 'nexo_fenix.json') || {};
  r.F1_regla = stA.r === 2 && stA.n === 4 && stA.t === 4 && !stA.pin;
  // S7b · P-25 (Prueba-cambiada): cada guardián tiene SU kb (distinta), y con su trozo da la de A (fxKbGuardian); antes, la misma en todos
  const kbDe = async (x) => { const s = store(x); return s && R && R.fxKbGuardian ? R.fxKbGuardian(s.kb, idA, s.idx, s.share) : null; };
  const kbsA = []; for (const x of contacts) kbsA.push(await kbDe(x));
  r.F1_kbt_igual_en_todos = kbsA.every((k) => k === stA.kb) && new Set(contacts.map((x) => store(x) && store(x).kb)).size === contacts.length;
  r.F1_lista_firmada = contacts.every((x) => { const s = store(x); return s && s.ros && s.ros.nx === idA && contacts.every((y) => s.ros.cs.indexOf(id(y)) >= 0) && s.ros.g.length === 4; });
  r.F1_sin_llave_legible = contacts.every((x) => !(nat[x].files.get('nexo_fenix_store.json') || '').includes(stA.k || 'x'));
  // Los saludos de A ya en un segmento de mensajes (cifrado con la llave de ANTES de migrar: debe volver igual tras recuperar)
  // 08-12 (revisión de la integración, fallaba con carga: F4_historial = null): «≥ 4 mensajes en segmentos» no bastaba: el segmento
  // lleva también las acciones ocultas (nexo_act) y, con la máquina lenta, salía antes del último «hola» (3 saludos + 1 acción); el
  // saludo que faltaba se quedaba sin segmento (por debajo de segMin) y no volvía nunca. Ahora: los segmentos cubren TODO lo de A.
  const msgsA = async () => { let n = 0; for (const x of contacts) n += (await P.A.win.vaultLoadMessages(id(x))).filter((m) => m.msgId && (m.content || m.text || m.attachmentType)).length; return n; };
  const segsOk = async () => { const m = json(nat.A, 'nexo_fenix_msgs.json'); return !!(m && m.segs && m.segs.filter((g) => !g.med).reduce((a, g) => a + g.n, 0) >= Math.max(4, await msgsA()) && m.segs.every((g) => Object.values(g.holders || {}).filter((h) => h.ok).length >= 2)); };
  r.F1_segmentos_s = await waitFor(segsOk, 120000);
  // F1b: migración desde la regla vieja (sin K_bt): se rehace sola con versión nueva
  if (r.F1_reparto_s !== null) {
    const old = JSON.parse(nat.A.files.get('nexo_fenix.json')); const ep0 = old.ep;
    delete old.r; delete old.kb; old.t = 3;
    P.A.win.close(); nat.A.destroyActivity(); await sleep(800);
    nat.A.files.set('nexo_fenix.json', JSON.stringify(old));
    nat.A.load(); P.A = await boot('A', nat.A);
    r.F1b_migra_s = await waitFor(() => { const s = json(nat.A, 'nexo_fenix.json') || {}; return s.r === 2 && s.ep > ep0 && contacts.every((x) => v2ok(x, s.ep)); }, 120000);
    r.F1b_log = logs.some((l) => /\[A\].*Pedazos rehechos.*regla nueva/.test(l));
  }
  const stA2 = json(nat.A, 'nexo_fenix.json') || {};

  // ---------- F2: CONTRAPRUEBA, todo por internet (sin Bluetooth con nadie) ----------
  const pubA = (json(nat.A, 'nexo_e2e_identity.json') || {}).pub;
  P.A.win.close(); nat.A.destroyActivity();
  names.forEach((n) => { if (n !== 'A') radio.block(nat.A, nat[n]); });
  const nN = new NativePhone('N', 'EE:0E:0E:0E:0E:09', opts); radio.add(nN); nN.load();
  contacts.forEach((x) => radio.block(nN, nat[x]));
  let N = await boot('N', nN);
  await waitFor(() => N.bi.net && N.bi.net.online(), 20000);
  const fxN = () => N.bi.fenix;
  const reqBox = (x) => P[x].win.document.querySelector('#nexo-fenix-ask');
  // SEG-M2: el código solo lo enseña N; el guardián lo escribe en su tarjeta y confirma
  const cods = {}; N.win.addEventListener('nexo:fenix:recovery', (e) => { const d = e.detail; if (d.state === 'code') cods[d.g + (d.gnet ? ':n' : '')] = d.sas; });
  const yesBtn = (x) => {
    for (const c of P[x].win.document.querySelectorAll('#nexo-fenix-ask .fenix-req')) {
      const cod = cods[id(x) + (/:n(\.\d+)?$/.test(c.getAttribute('data-rid')) ? ':n' : '')], i = c.querySelector('input.fenix-codigo'), b = c.querySelector('.fenix-yes');
      if (cod && i && b) { i.value = cod; i.dispatchEvent(new P[x].win.Event('input', { bubbles: true })); return b.disabled ? null : b; }
    }
    return null;
  };
  const states = [];
  N.win.addEventListener('nexo:fenix:recovery', (e) => states.push(e.detail.state));
  fxN().startRecovery('Nuevo');
  fxN().recovery.gs[idA] = {}; contacts.forEach((x) => { fxN().recovery.gs[idA][id(x)] = 1; }); // la lista que normalmente trae el de en persona
  fxN()._askNetPending();
  const netYes = []; let netTxt = '';
  r.F2_dialogos_por_internet_s = await waitFor(() => {
    contacts.forEach((x) => { if (netYes.includes(x)) return; const b = yesBtn(x); if (b) { netYes.push(x); netTxt = (reqBox(x) || {}).textContent || ''; click(P[x].win, b); } });
    return netYes.length === 4;
  }, 90000);
  r.F2_dialogo_dice_internet = /POR INTERNET/.test(netTxt);
  r.F2_cuatro_trozos_s = await waitFor(() => (fxN().recoveryState().got || 0) >= 4, 60000);
  await sleep(1500);
  const rs2 = fxN().recoveryState();
  r.F2_no_recupera_sin_persona = !nN.files.get('nexo_fenix.json') && !rs2.done && !rs2.bt && states.includes('need_bt');
  r.F2_ningun_trozo_trajo_kbt = !logs.some((l) => /\[N\].*por internet, con la parte en persona/.test(l));
  // …y con esos mismos 4 trozos + la K_bt del almacén de B, sí: la única pieza que faltaba era la de en persona
  {
    const rec = fxN().recovery, realRestore = fxN()._restore; let gotK = null;
    fxN()._restore = async (acc, K) => { gotK = Buffer.from(K).toString('hex'); };
    rec.kbs[idA] = { [store('B').kb]: 1 };
    await fxN()._tryRestore(idA);
    r.F2_con_kbt_si_abre = gotK === stA2.k;
    fxN()._restore = realRestore; rec.done = false; rec.kbs[idA] = {};
    fxN().cancelRecovery();
  }

  // ---------- F3: recuperación real: B en persona, C/D/E por internet ----------
  await sleep(21000); // los guardianes atienden un aviso a la vez (20 s)
  radio.unblock(nN, nat.B);
  states.length = 0; Object.keys(cods).forEach((k) => { delete cods[k]; }); // los códigos de la petición anterior ya no valen
  const tF3 = Date.now(), logF3 = logs.length;
  fxN().startRecovery('Nuevo');
  let btYes = false; const net3 = [];
  while (Date.now() - tF3 < 240000 && !nN.files.get('nexo_fenix.json')) {
    if (!btYes) { const b = yesBtn('B'); if (b) { btYes = true; click(P.B.win, b); } }
    ['C', 'D', 'E'].forEach((x) => { if (net3.includes(x)) return; const b = yesBtn(x); if (b) { net3.push(x); click(P[x].win, b); } });
    await sleep(500);
  }
  r.F3_B_en_persona = btYes;
  r.F3_por_internet = net3.join('');
  r.F3_recuperada_s = nN.files.get('nexo_fenix.json') ? Math.round((Date.now() - tF3) / 1000) : null;
  // S-20: B lo apunta cuando le confirman el envío, que puede ser después de que N ya haya restaurado: se espera
  r.F3_B_dio_kbt = (await waitFor(() => logs.some((l) => /\[B\].*enviado al teléfono nuevo \(con la parte en persona\)/.test(l)), 15000)) !== null;
  r.F3_no_pidio_a_B_por_internet = !logs.slice(logF3).some((l) => l.indexOf('[N]') >= 0 && l.indexOf('Pido por internet a ' + id('B')) >= 0);
  await sleep(3000);
  N.win.close(); nN.destroyActivity(); await sleep(1500); nN.load(); N = await boot('N', nN); await sleep(3000);
  r.F3_N_es_A = N.bi.localNexoId.toLowerCase() === idA && (json(nN, 'nexo_e2e_identity.json') || {}).pub === pubA;
  r.F3_contactos = N.win.vaultLoadContacts().map((c) => c.name).sort().join('');
  const stN = json(nN, 'nexo_fenix.json') || {};
  r.F3_sigue_con_regla_nueva = stN.r === 2 && stN.kb === stA2.kb;
  const rd = (json(nN, 'nexo_fenix_aviso.json') || { mine: {} }).mine.rd || '';
  r.F3_id_de_dispositivo = /^[0-9a-f]{32}$/.test(rd);

  // ---------- F4: aviso y «No fue él» ----------
  const avisoOk = (x) => { const a = P[x].win.document.querySelector('#nexo-fenix-aviso'); return !!(a && /recuperó su cuenta en otro teléfono/.test(a.textContent) && a.querySelector('.fenix-nofue')); };
  r.F4_aviso_s = await waitFor(() => contacts.every(avisoOk), 120000);
  r.F4_aviso_texto = ((P.C.win.document.querySelector('#nexo-fenix-aviso') || {}).textContent || '').slice(0, 90);
  // El historial (segmentos hechos con la llave de antes de migrar) vuelve: N ya ve a todos de cerca
  contacts.forEach((x) => radio.unblock(nN, nat[x]));
  const histBack = async () => { let n = 0; for (const x of contacts) if ((await N.win.vaultLoadMessages(id(x))).some((m) => m.content === 'hola ' + x)) n++; return n; };
  r.F4_historial_tras_migrar_s = await waitFor(async () => (await histBack()) === 4, 120000);
  // Antes del «No fue él», N habla con B por Bluetooth con normalidad
  await openChatWith(N, 'B'); await sendText(N, 'antes-del-veto'); await closeChat(N);
  r.F4_antes_llega_s = await waitFor(async () => (await P.B.win.vaultLoadMessages(idA)).some((m) => m.content === 'antes-del-veto'), 60000);
  // Un «No fue él» falso (firmado por quien no es guardián) no vale
  const fake = { o: idA, rs: Date.now() - 1000, rd: rd, by: 'nx00000000', ts: Date.now(), k: 'g', sig: Buffer.alloc(64, 7).toString('base64'), ros: store('B').ros };
  r.F4_falso_rechazado = (await P.B.bi.fenix.aviso._onVeto(fake)) !== 'applied';
  // C toca «No fue él»
  click(P.C.win, P.C.win.document.querySelector('#nexo-fenix-aviso .fenix-nofue'));
  const revOk = (x) => { const d = json(nat[x], 'nexo_fenix_aviso.json') || {}; return !!(d.rev && d.rev[idA] && d.rev[idA].rd.indexOf(rd) >= 0); };
  r.F4_veto_llega_s = await waitFor(() => ['B', 'C', 'D', 'E'].every(revOk), 90000);
  r.F4_aviso_claro_en_B = !!(P.B.win.document.querySelector('#nexo-fenix-vetoed') && /Ya no se confía/.test(P.B.win.document.querySelector('#nexo-fenix-vetoed').textContent));
  r.F4_N_se_entera_s = await waitFor(() => { const d = json(nN, 'nexo_fenix_aviso.json') || {}; return !!(d.mine && d.mine.vetoed); }, 60000);
  await openChatWith(N, 'B'); await sendText(N, 'despues-del-veto'); await closeChat(N);
  await sleep(8000);
  r.F4_B_descarta = !(await P.B.win.vaultLoadMessages(idA)).some((m) => m.content === 'despues-del-veto') && logs.some((l) => /\[B\].*ya no se confía/.test(l));
  let bErr = null;
  try { await P.B.bi.sendChatMessage(idA, 'para-el-telefono-nuevo'); } catch (e) { bErr = e && e.code; }
  r.F4_B_no_le_manda = bErr === 'FENIX_REVOKED';
  { const pe = () => (P.B.bi.net.peers.get(idA) || {}).helloAt || 0, h0 = pe(); await sleep(5); P.B.bi.net._hello(idA); r.F4_internet_en_pausa = pe() === h0; }

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const keys = Object.keys(r).filter((k) => /^(U\d|F\d)/.test(k) && !/_texto|_s$|_ms$|_por_internet$|_contactos$/.test(k));
  const timed = Object.keys(r).filter((k) => /_s$/.test(k));
  const fails = keys.filter((k) => r[k] !== true).concat(timed.filter((k) => r[k] === null));
  if (r.F3_por_internet !== 'CDE' && r.F3_por_internet.split('').sort().join('') !== 'CDE') fails.push('F3_por_internet');
  if (r.F3_contactos !== 'BCDE') fails.push('F3_contactos');
  r.fallan = fails;
  r.resultado = fails.length || r.errores.length ? 'FALLO' : 'OK';
  console.log('FENIX3 ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_fenix3.txt'), logs.join('\n'));
  await r1.stop(); await r2.stop();
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error('FALLO:', e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_fenix3.txt'), logs.join('\n')); process.exit(1); });
