// Durabilidad del Vault (auditoría del ZIP 03-11). Dos arreglos:
//   #6 — al externalizar/guardar un adjunto, si el plugin resuelve {frozen:true} (está «pasando la cuenta», NO escribe),
//        NO se da por guardado: la copia en memoria se MANTIENE (antes se borraba y el adjunto se perdía si la migración
//        fallaba). Al descongelar y volcar (vaultFlushAll) se guarda de verdad.
//   #8b — vaultFlushAll ahora vuelca TAMBIÉN el temporizador de contactos (antes solo mensajes/adjuntos): un contacto
//        guardado justo antes de pasar la cuenta sí queda en disco.
// Uso: node vaultdurable.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 220))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { wifi: 'casa', ioDelay: 5 });
  radio.add(nA); nA.load();
  const A = await boot('A', nA);
  const w = A.win;
  const r = { build: path.basename(buildDir) };

  // ===== #6: adjunto NO se pierde si el guardado resuelve frozen =====
  const FN = 'nexo_att_durable.b64', PAY = 'PAYLOAD_GRANDE_'.repeat(50);
  nA.moveFrozen = true;                                   // simular «pasando la cuenta» (saveToFile resuelve frozen, no escribe)
  await w.vaultSaveFile(FN, PAY); await sleep(50);
  r.sigue_en_memoria_tras_frozen = (await w.vaultLoadFile(FN)) === PAY;   // la copia en memoria se mantiene
  r.no_en_disco_durante_frozen = !nA.files.has(FN);                       // y NO se escribió a disco (frozen)
  nA.moveFrozen = false;                                  // descongelar y volcar: ahora sí se guarda de verdad
  await w.vaultFlushAll(); await sleep(100);
  r.guardado_tras_descongelar = nA.files.get(FN) === PAY;

  // ===== F31e (L6, 16-12): base64 inválido no se guarda ni queda pendiente; el válido sigue igual =====
  const FNB = 'nexo_att_malo.b64';
  const gb = await w.vaultSaveFile(FNB, '@@@ esto no es base64 !!!'.repeat(100)); await sleep(50);
  r.f31e_invalido_no_guarda = gb === false && !nA.files.has(FNB) && !(await w.vaultLoadFile(FNB));
  const FNV = 'nexo_att_bueno.b64', PV = 'QUJD'.repeat(40);
  r.f31e_valido_sigue = (await w.vaultSaveFile(FNV, PV)) === true && nA.files.get(FNV) === PV;

  // F31e ruta de mensaje: payload inválido > 2048 → no queda en línea en el historial, ni archivo, ni pendiente; el mensaje queda «no disponible» (lazyRef)
  const CIDM = 'nxdur00002', BAD = '###no-base64###'.repeat(300);
  let avisoInv = 0; w.addEventListener('nexo:vault:attInvalid', () => { avisoInv++; });
  await w.vaultAppendMessage(CIDM, { msgId: 'msgmalo1', text: 'foto', content: 'foto', timestamp: Date.now(), sender: 'me', status: 'sent', attachmentType: 'image', attachmentPayload: BAD, attachmentMeta: {} });
  await w.vaultFlushAll(); await sleep(150);
  const cargados = await w.vaultLoadMessages(CIDM), mm = (cargados || []).find((x) => x.msgId === 'msgmalo1');
  r.f31e_dbg = mm ? { p: !!mm.attachmentPayload, lr: mm.attachmentMeta && mm.attachmentMeta.lazyRef, ref: mm.attachmentRef, av: avisoInv, f: Array.from(nA.files.keys()).filter((k) => /msgmalo1/.test(k)) } : 'sin mensaje';
  r.f31e_mensaje_sin_basura = !!mm && !mm.attachmentPayload && !(mm.attachmentMeta && mm.attachmentMeta.lazyRef == null) && !Array.from(nA.files.keys()).some((k) => /^nexo_att_msgmalo1/.test(k)) && avisoInv >= 1;

  // ===== #8b: vaultFlushAll vuelca también los contactos (temporizador de 300 ms) =====
  const okSave = w.vaultSaveContact({ nexoId: 'nxdur00001', displayName: 'Durable' });
  await w.vaultFlushAll(); await sleep(50);              // flush INMEDIATO (antes de los 300 ms del debounce)
  let savedContacts = [];
  try { savedContacts = (JSON.parse(nA.files.get('nexo_vault_contacts.json') || '{}').contacts) || []; } catch (e) {}
  r.contacto_guardado = okSave !== false && savedContacts.some((c) => (c.nexoId || c.deviceUUID) === 'nxdur00001');

  // ===== R3 (auditoría 03-11): los adjuntos PENDIENTES se vuelcan al pasar a 2.º plano (pagehide) =====
  // Antes, el handler de 2.º plano solo volcaba mensajes (_flushPendingWrites) → un adjunto en memoria podía perderse si
  // el proceso moría. Ahora el handler llama a vaultFlushAll (mensajes + adjuntos + contactos).
  const FN3 = 'nexo_att_bg.b64', PAY3 = 'ADJUNTO_SEGUNDO_PLANO_'.repeat(20);
  nA.moveFrozen = true;                                     // el guardado queda «frozen» → el adjunto queda PENDIENTE en memoria
  await w.vaultSaveFile(FN3, PAY3); await sleep(40);
  r.r3_pendiente_antes_de_bg = !nA.files.has(FN3);         // aún NO está en disco
  nA.moveFrozen = false;                                    // «descongela» (como si la migración terminó)
  w.dispatchEvent(new w.Event('pagehide'));                 // pasar a 2.º plano
  await sleep(220);
  r.r3_adjunto_volcado_en_bg = nA.files.get(FN3) === PAY3;  // el handler de 2.º plano SÍ volcó el adjunto

  // ===== R2 (auditoría 03-11): una escritura de mensajes que FALLA no se traga en silencio: avisa y reintenta hasta recuperarse =====
  const CIDR2 = 'nxr2dur0001', MF = 'nexo_vault_msgs_v2_' + CIDR2 + '.json';
  nA.failSaves = /nexo_vault_msgs_v2_/;                     // la escritura de mensajes falla (clave Keystore «no disponible»)
  await w.vaultAppendMessage(CIDR2, { id: 'r2m1', content: 'durabilidad R2', direction: 'incoming', timestamp: Date.now(), status: 'delivered' });
  await sleep(220);
  r.r2_aviso_no_silencioso = logs.some((l) => /fallo al guardar mensajes/i.test(l));  // antes: .catch vacío, sin aviso
  r.r2_no_en_disco_con_fallo = !nA.files.has(MF);
  nA.failSaves = null;                                      // la clave «vuelve»
  await sleep(1800);                                        // esperar el reintento con backoff (500·intentos, máx 4 s)
  r.r2_recuperado_tras_reintento = /durabilidad R2/.test(nA.files.get(MF) || '');

  r.errores = logs.filter((l) => /TypeError|undefined is not|is not a function/.test(l)).slice(0, 5);
  const ok = r.f31e_invalido_no_guarda && r.f31e_valido_sigue && r.f31e_mensaje_sin_basura && r.sigue_en_memoria_tras_frozen && r.no_en_disco_durante_frozen && r.guardado_tras_descongelar &&
    r.contacto_guardado && r.r3_pendiente_antes_de_bg && r.r3_adjunto_volcado_en_bg &&
    r.r2_aviso_no_silencioso && r.r2_no_en_disco_con_fallo && r.r2_recuperado_tras_reintento && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('VAULTDURABLE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_vaultdurable.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_vaultdurable.txt'), logs.join('\n')); process.exit(1); });
