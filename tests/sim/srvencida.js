// 3339 (diag. S24 3154 25-11 10:57): tres respuestas de sincronía («sr») de la S23 llegaron con la app en segundo plano y entraron al
// volver, ya vencidas (su número al azar dura 2 min): se ignoraban (bien, seguridad C-N10) y la sincronía quedaba sin hacer. Ahora,
// al ignorar una, se vuelve a pedir UNA vez (como mucho una por minuto y contacto). Contraprueba: el código anterior no vuelve a pedir.
// Uso: node srvencida.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
(async () => {
  const r = { prueba: 'srvencida', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'] });
  radio.add(nA); nA.load();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[A] ${l}: ` + a.map(String).join(' ').substring(0, 200))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: nA.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(500);
  const ack = win.bleInterface.ackSystem, NX = 'nx1e50c95d', DEV = 'net:' + NX;
  const asked = [];
  ack.sendSessionSync = (d, nx) => asked.push(d + '|' + nx);
  const realSigned = ack._srSigned;
  ack._srSigned = () => Promise.resolve(false); // la respuesta llegó vencida (su número ya no vale) o sin firma
  const sr = () => ack._handleSessionSyncResponse(DEV, { v: 2, t: 'sr', fr: NX, l: 0, n: '0123456789abcdef', a: 'x' });
  sr(); sr(); sr(); await sleep(400);
  r.repedidas = asked.length;
  r.a_quien = asked[0] || null;
  // 06-12 (diag. manual S24 3226 19:05: «sin firma válida o vencida» para 3 contactos al volver, con la sincronía hecha 40 ms después):
  // el registro dice POR QUÉ, y una respuesta REPETIDA (número ya usado con una buena) no vuelve a pedir: la sincronía ya se hizo
  ack._srSigned = realSigned;
  const realContactOf = ack._contactOf;
  ack._contactOf = (d, nx) => ({ nexoId: nx, proto: 2, publicKey: '02' + 'ab'.repeat(32) });
  const NX2 = 'nx1e50aaaa', NX3 = 'nx1e50bbbb', NX4 = 'nx1e50cccc';
  ack._ssUsedNote(NX2, 'aaaaaaaaaaaaaaaa');
  const n0 = asked.length;
  ack._handleSessionSyncResponse('net:' + NX2, { v: 2, t: 'sr', fr: NX2, l: 0, n: 'aaaaaaaaaaaaaaaa', a: 'x' }); await sleep(300);
  r.repetida_no_repide = asked.length === n0 && logs.some((l) => /sincronía de nx1e50aaaa repetida/.test(l));
  ack._handleSessionSyncResponse('net:' + NX3, { v: 2, t: 'sr', fr: NX3, l: 0, n: 'bbbbbbbbbbbbbbbb', a: 'x' }); await sleep(300);
  r.vencida_repide_con_motivo = asked.length === n0 + 1 && logs.some((l) => /sincronía de nx1e50bbbb sin firma válida o vencida \(vencida o desconocida\)/.test(l));
  // seguridad: una respuesta MAL firmada a un pedido pendiente no marca ese número como usado (si no, la buena quedaría «repetida»)
  ack._ssNonces = ack._ssNonces || new Map(); ack._ssNonces.set(NX4, [{ n: 'cccccccccccccccc', at: Date.now(), k: ('02' + 'ab'.repeat(32)).slice(-16) }]);
  const okBad = await ack._srSigned('net:' + NX4, NX4, { n: 'cccccccccccccccc', l: 0, a: 'falsa' });
  r.mal_firmada_no_marca = okBad === false && !((ack._ssUsed && ack._ssUsed.get(NX4)) || []).includes('cccccccccccccccc');
  // palomitas (k) (diag. dueño 14-12 20:25 UTC S23): la respuesta por relés llega > 2 min después o tras reiniciar la app; el número
  // firmado de un solo uso vale 24 h y sobrevive al reinicio (se llega a mirar la firma, no «vencida»). Contra: > 24 h sí vence; repetido no.
  const NX5 = 'nx1e50dddd', NX6 = 'nx1e50eeee', NX7 = 'nx1e50ffff';
  ack._ssNonces.set(NX5, [{ n: 'dddddddddddddddd', at: Date.now() - 130000, k: ('02' + 'ab'.repeat(32)).slice(-16) }]);
  const m5 = { n: 'dddddddddddddddd', l: 0, a: 'falsa' }; await ack._srSigned('net:' + NX5, NX5, m5);
  r.k_130s_mira_firma = m5._why === 'firma que no cuadra';
  ack._ssNonces.set(NX6, [{ n: 'eeeeeeeeeeeeeeee', at: Date.now() - 60000, k: ('02' + 'ab'.repeat(32)).slice(-16) }]); ack._ssUsedNote(NX6, 'ffffffffffffffff');
  ack._ssNonces = null; ack._ssUsed = null; // reinicio: solo queda lo guardado en disco
  const m6 = { n: 'eeeeeeeeeeeeeeee', l: 0, a: 'falsa' }; await ack._srSigned('net:' + NX6, NX6, m6);
  const m6r = { n: 'ffffffffffffffff', l: 0, a: 'falsa' }; await ack._srSigned('net:' + NX6, NX6, m6r);
  r.k_reinicio_mira_firma = m6._why === 'firma que no cuadra' && m6r._why === 'repetida';
  (ack._ssNonces = ack._ssNonces || new Map()).set(NX7, [{ n: '7777777777777777', at: Date.now() - 25 * 3600 * 1000, k: ('02' + 'ab'.repeat(32)).slice(-16) }]);
  const m7 = { n: '7777777777777777', l: 0, a: 'falsa' }; await ack._srSigned('net:' + NX7, NX7, m7);
  r.k_25h_vence = m7._why === 'vencida o desconocida';
  // cond. k2: número de una clave anterior del contacto → no vale; k3: contacto de protocolo 2 sin clave → no pasa sin firma
  ack._ssNonces.set(NX5, [{ n: '5555555555555555', at: Date.now(), k: 'otraclave0000000' }]);
  const m8 = { n: '5555555555555555', l: 0, a: 'falsa' }; await ack._srSigned('net:' + NX5, NX5, m8);
  ack._contactOf = (d, nx) => ({ nexoId: nx, proto: 2 });
  const m9 = { n: '5555555555555555', l: 0 }; const ok9 = await ack._srSigned('net:' + NX5, NX5, m9);
  r.k2_clave_cambiada = m8._why === 'vencida o desconocida'; r.k3_sin_clave_no_pasa = ok9 === false;
  // k2 (rojo btcopias rev/aadb401): números pedidos ANTES de aceptar la clave (k '') → valen para la PRIMERA clave aceptada y quedan
  // atados a ella; una respuesta mal firmada no gasta el número (r1 de la revisora 00:35: se gasta solo tras firma válida)
  ack._ssNonces.set(NX5, [{ n: '4444444444444444', at: Date.now(), k: '' }, { n: '3333333333333333', at: Date.now(), k: '' }]);
  ack._contactOf = (d, nx) => ({ nexoId: nx, proto: 2, publicKey: '02' + 'ab'.repeat(32) });
  const m10 = { n: '4444444444444444', l: 0, a: 'falsa' }; await ack._srSigned('net:' + NX5, NX5, m10);
  const m10b = { n: '4444444444444444', l: 0, a: 'falsa' }; await ack._srSigned('net:' + NX5, NX5, m10b);
  ack._contactOf = (d, nx) => ({ nexoId: nx, proto: 2, publicKey: '02' + 'cd'.repeat(32) });
  const m11 = { n: '3333333333333333', l: 0, a: 'falsa' }; await ack._srSigned('net:' + NX5, NX5, m11);
  r.k2_sin_clave_vale_primera = m10._why === 'firma que no cuadra'; r.k2_mal_firmada_no_gasta = m10b._why === 'firma que no cuadra';
  r.k2_sin_clave_atada = m11._why === 'vencida o desconocida';
  // P5·S5 (#13, CONF p2): tras el corte del protocolo 1, un «sr» sin firma (sin contacto o contacto en el 1) ya no vale y dice por qué;
  // antes del corte, como antes (true). El emparejamiento nuevo (número k '' de un contacto del 2) sigue tras el corte.
  win.NEXO_E1_CUTOFF = Date.now() - 1000;
  ack._contactOf = () => null; const s1 = { n: 'x', l: 0 }; const okS1 = await ack._srSigned('net:' + NX5, NX5, s1);
  ack._contactOf = (d, nx) => ({ nexoId: nx, proto: 1, publicKey: '02' + 'ab'.repeat(32) }); const s2 = { n: 'x', l: 0 }; const okS2 = await ack._srSigned('net:' + NX5, NX5, s2);
  r.p2_corte_sin_contacto = okS1 === false && s1._why === 'sin contacto';
  r.p2_corte_proto1 = okS2 === false && s2._why === 'proto 1 retirado';
  ack._ssNonces.set(NX7, [{ n: '6666666666666666', at: Date.now(), k: '' }]);
  ack._contactOf = (d, nx) => ({ nexoId: nx, proto: 2, publicKey: '02' + 'ab'.repeat(32) });
  const s3 = { n: '6666666666666666', l: 0, a: 'falsa' }; await ack._srSigned('net:' + NX7, NX7, s3);
  r.p2_corte_emparejamiento_sigue = s3._why === 'firma que no cuadra'; // llega a mirar la firma del número pedido antes de la clave
  const n1 = asked.length; ack._contactOf = (d, nx) => ({ nexoId: nx, proto: 1 });
  ack._handleSessionSyncResponse('net:nx1e50abab', { v: 2, t: 'sr', fr: 'nx1e50abab', l: 0, n: 'x' }); await sleep(300);
  r.p2_corte_reintenta_con_motivo = asked.length === n1 + 1 && logs.some((l) => /sincronía de nx1e50abab sin firma válida o vencida \(proto 1 retirado\)/.test(l));
  win.NEXO_E1_CUTOFF = Date.now() + 86400000;
  ack._contactOf = () => null; const okA1 = await ack._srSigned('net:' + NX5, NX5, { n: 'x', l: 0 });
  ack._contactOf = (d, nx) => ({ nexoId: nx, proto: 1 }); const okA2 = await ack._srSigned('net:' + NX5, NX5, { n: 'x', l: 0 });
  r.p2_antes_del_corte_igual = okA1 === true && okA2 === true;
  delete win.NEXO_E1_CUTOFF;
  ack._contactOf = realContactOf;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.repedidas === 1 && r.a_quien === DEV + '|' + NX && r.repetida_no_repide && r.vencida_repide_con_motivo && r.mal_firmada_no_marca && r.k_130s_mira_firma && r.k_reinicio_mira_firma && r.k_25h_vence && r.k2_clave_cambiada && r.k3_sin_clave_no_pasa && r.k2_sin_clave_vale_primera && r.k2_mal_firmada_no_gasta && r.k2_sin_clave_atada && r.p2_corte_sin_contacto && r.p2_corte_proto1 && r.p2_corte_emparejamiento_sigue && r.p2_corte_reintenta_con_motivo && r.p2_antes_del_corte_igual && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('SRVENCIDA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('SRVENCIDA ' + JSON.stringify({ prueba: 'srvencida', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
