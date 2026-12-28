// F-85 paso 1 y F-88 (dueño 23-12): MEDIR sin cambiar nada. NetLink de verdad con dos relés de prueba que piden identificarse (uno con límite) y el
// diagnóstico de verdad (diag.js) con un nativo de mentira que da su medida:
//  M1 cada relé dice sus conexiones, duración, por qué se cortaron e identificaciones con su motivo; M2 cambio de red; M3 «too many auth» con
//  cuántas llevaba en el último minuto (tope 6: desde F-152 son 4 al abrir y 3 al cambiar de red, lo de ayer no se repite); M4 minutos con la app y el nativo a la vez; M5 lo que quedó abierto al morir el proceso;
//  M6 cambios de red del nativo con sus lecturas; M7 el resumen diario de ayer lo trae.
// Uso: node medidared.js [dir_build]
'use strict';
const { JSDOM } = require('jsdom');
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch (e) {} await new Promise((x) => setTimeout(x, 50)); } return false; };
(async () => {
  const olog = console.log; console.log = console.warn = () => {};
  const dom = new JSDOM('<body></body>', { url: 'https://a.nexo.test/' }), w = dom.window, r = { prueba: 'medidared' };
  for (const k of ['window', 'document', 'localStorage']) Object.defineProperty(global, k, { value: k === 'window' ? w : w[k], configurable: true, writable: true });
  Object.defineProperty(global, 'navigator', { value: w.navigator, configurable: true });
  const R = [new NostrRelay({ authRequired: true }), new NostrRelay({ authRequired: true, authLimit: { max: 6, winMs: 60000, castigoMs: 30000 } })], U = []; for (const x of R) U.push(await x.start());
  w.NEXO_NET_RELAYS = U; w.NEXO_SPARE_RELAYS = [];
  const H = U.map((u) => u.replace('ws://', '')), S = (ms) => Math.round((Date.now() + ms) / 1000), MIN = 60000;
  // M5: el proceso anterior murió con el primero abierto (ayer, a mediodía)
  const ayer = new Date(); ayer.setDate(ayer.getDate() - 1); ayer.setHours(12, 0, 0, 0); const A0 = Math.round(ayer.getTime() / 1000);
  w.localStorage.setItem('nexo_net_medida', JSON.stringify({ h: [H[0]], c: [], a: [], l: [], k: [[0, A0, A0 + 600, 'abrir']] }));
  const nativo = { content: 'x', medida: JSON.stringify({ h: [H[0]], c: [[0, A0 + 300, A0 + 1200, A0 + 1100, 'nativo', 'app']], a: [[0, A0 + 301, 12, 'nativo']], l: [], k: [[0, S(-5 * MIN), S(3 * MIN), 'nativo']],
    r: [[A0, 'Wi-Fi', 'datos', 200, '-7:5000:5:-86:sí', '0:20000:-1:-95:sí 15:21000:-1:-95:sí']] }) };
  w.Capacitor = { Plugins: { NexoBLE: { loadFromFile: async () => ({ exists: false }), saveToFile: async () => ({}), deleteFile: async () => ({}), addListener() {}, readNativeLog: async () => nativo } } };
  const D = await importSrc('ui/diag.js'), { NetLink } = await importSrc('net/net_link.js');
  const kraw = crypto.getRandomValues(new Uint8Array(32)), par = { pub: 'clave-b', kraw, aes: await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']) };
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [{ nexoId: 'nxb0000002', nt: 1, publicKey: 'clave-b', lastSeen: Date.now() }], _onNetPayload() {} });
  net._saveState = () => {}; net._hello = () => {}; net._helloAll = () => {}; net._presPublish = () => Promise.resolve(false); net.pairs.set('nxb0000002', par);
  await net.tick();
  { const M = await importSrc('net/net_medida.js'), x = { url: 'wss://ana:clave@propio.test:8443?token=abc', rxAt: Date.now() }; M.medAbre(x); M.medAuth(x, 5); M.medAuth(x, 3); M.medAuth(x, 2, true); M.medCierra(x, 'rele'); const t = M.medidaTexto(); r.lotes_aparte = /etiquetas nuevas 3, poco a poco 2/.test(t); // F-170
     r.sin_claves = /^propio\.test:8443:/m.test(t) && !/clave|token/.test(t); }
  const texto = () => D._diagnosticText(), bloque = (h) => { const L = texto().split('\n'), i = L.findIndex((l) => l.indexOf(h + ':') === 0); if (i < 0) return ''; let j = i + 1; while (/^ {2}(app|nativo)/.test(L[j] || '')) j++; return L.slice(i, j).join('\n'); };
  r.M1_abre = await hasta(() => /app: 1 conexiones.*identificaciones \d+: al abrir \d+/.test(bloque(H[0])) && /app: 1 conexiones.*identificaciones/.test(bloque(H[1])), 8000);
  r.M1_cuadra = await hasta(() => new RegExp('identificaciones ' + R[0].stats.authTries + ':').test(bloque(H[0])), 5000);
  net._onNetChange({ type: 'cell', prev: 'wifi' });
  r.M2_red = await hasta(() => /app: 2 conexiones.*cortes: cambio de red 1 .*cambio de red \d+/.test(bloque(H[0])), 8000);
  r.M3_limite = await hasta(() => /app «too many auth» a las [\d:]+: llevaba [789]|app «too many auth» a las [\d:]+: llevaba 1\d/.test(bloque(H[1])) || (net._onNetChange({ type: 'wifi', prev: 'cell' }), false), 12000);
  R[0].dropAll(); r.M1_caida = await hasta(() => /cortes:.*la cerró el relé o la red 1/.test(bloque(H[0])) || /cortes: cambio de red [2-9]/.test(bloque(H[0])), 8000);
  r.M4_a_la_vez = await hasta(() => { const m = /las dos partes a la vez (?:entre \d+ s y )?(\d+) s/.exec(bloque(H[0])); return m && Number(m[1]) > 0; }, 8000);
  const { medidaLineas } = await importSrc('net/net_medida.js'), ay = medidaLineas(ayer.getTime()).join('\n');
  r.M5_proceso = /app: 1 conexiones, media 10 min.*cortes: Android mató el proceso 1/.test(ay) && /las dos partes a la vez 5 min/.test(ay) && /nativo: 1 conexiones, media 15 min.*\(última señal 2 min antes\); identificaciones 12: paso al nativo 12/.test(ay);
  r.M6_red_nativa = /Cambios de red: 1 \(Wi-Fi→datos 1\); la anterior duró: 3 min/.test(ay) && /antes -7:5000:5:-86:sí · después 0:20000/.test(medidaLineas(ayer.getTime(), true).join('\n'));
  { const { medidaNativa } = await importSrc('net/net_medida.js'), t0 = Math.floor(ayer.getTime() / 1000), u = (n) => medidaNativa(JSON.stringify({ h: ['f240.test'], a: [[0, t0, 12, 'nativo']], l: [], r: [], k: [], c: Array.from({ length: n }, (_, j) => [0, t0 + j * 100, t0 + j * 100 + 50, t0 + j * 100 + 40, j ? 'guardada' : 'nativo', 'app']) })), l = () => medidaLineas(ayer.getTime()).join('\n');
    u(3); r.M7_guardada = /nativo: 3 conexiones.*identificaciones 12: paso al nativo 12; 2 vez\(ces\) siguió con la conexión/.test(l()); u(1); r.M7_guardada = r.M7_guardada && !/siguió con la conexión/.test(l()); } // F-240
  const US = await importSrc('ui/usage_stats.js'), dia = US.usageDayKey(ayer.getTime()); w.localStorage.setItem('nexo_usage', JSON.stringify({ [dia]: { o: 1, s: 0, r: 0, d: 0, rd: 0, t: {}, c: [] } }));
  r.M7_resumen = /relés y red:\n/.test(US.usageSummaryText(dia) || '');
  r.sin_ids = !/nx[ab]000000/.test(bloque(H[0]) + bloque(H[1]) + ay);
  const ok = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true); if (!ok) r.visto = [bloque(H[0]), bloque(H[1]), ay];
  r.resultado = ok ? 'OK' : 'FALLO'; olog('MEDIDARED ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { process.stdout.write('MEDIDARED ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 500) }) + '\n'); process.exit(1); });
