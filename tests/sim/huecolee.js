// F-211 (26-12): el aviso «hueco» (> 20 s sin camino con algo en cola) sale como mucho cada 5 min, pero miraba cada SEGUNDO por contacto: al mirar la
// ruta se volvía a armar solo, y con algo pendiente y más chats que los 20 de la memoria releía los historiales del disco sin parar.
// Camino real: ble_startup (decisor), ble_relay (relayHop) y el vault, con un disco y un reloj de prueba (nada de esperas ni azar).
//  L1  24 contactos sin camino y con algo pendiente, app quieta: las lecturas de historial en un minuto, ya pasada la primera mirada
//  L2  el aviso sale la primera vez a los 20 s, uno por contacto, y luego cada 5 min
//  L3  vuelve un camino: se olvida (ni un aviso ni una lectura más de él); si se vuelve a ir, otra vez a los 20 s
//  L4  el diagnóstico dice las lecturas por minuto con la app a la vista, y también sale en lo que se manda solo (sin el tiempo de uso)
// Uso: node huecolee.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'huecolee' }, fallos = [], ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + ' ' + String(info == null ? '' : info).slice(0, 300)); };
  const noop = () => {}, N = 24, ME = 'nxaaaa0001', nxs = Array.from({ length: N }, (_, i) => 'nxcccc' + String(1000 + i));
  // reloj de prueba
  let now = Date.parse('2026-12-26T18:00:00Z'), sig = 1; const T = new Map(), gira = () => new Promise((f) => setImmediate(f));
  Date.now = () => now;
  global.setTimeout = (f, ms, ...a) => { const id = sig++; T.set(id, { t: now + Math.max(0, Number(ms) || 0), f, a }); return id; };
  global.setInterval = (f, ms) => { const id = sig++; T.set(id, { t: now + ms, f, a: [], cada: ms }); return id; };
  global.clearTimeout = global.clearInterval = (id) => { T.delete(id); };
  const quieto = async () => { for (let i = 0; i < 12; i++) await gira(); };
  const pasa = async (ms) => {
    const fin = now + ms;
    for (;;) {
      let id = null, x = null; T.forEach((v, k) => { if (v.t <= fin && (!x || v.t < x.t)) { id = k; x = v; } });
      if (!x) break;
      now = Math.max(now, x.t); if (x.cada) x.t += x.cada; else T.delete(id);
      x.f(...x.a); await quieto();
    }
    now = fin;
  };
  // disco de prueba: cada contacto con un historial y un mensaje mío sin entregar
  const disco = new Map(), leidos = [], mem = {};
  nxs.forEach((nx, i) => disco.set('nexo_vault_msgs_v2_' + nx + '.json', JSON.stringify([{ msgId: 'msg_' + (now - 60000) + '_' + i, text: 'hola', content: 'hola', senderNexoId: ME, timestamp: now - 60000, seq: 1, status: 'pending', _own: true, type: 'text' }])));
  disco.set('nexo_pend_idx.json', JSON.stringify({ v: 2, at: now, c: Object.fromEntries(nxs.map((nx) => [nx, [1, 0]])) })); // su índice: todos con uno sin entregar
  global.window = global; window.addEventListener = window.removeEventListener = noop; window.dispatchEvent = () => true;
  global.CustomEvent = global.CustomEvent || class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  global.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  const nada = () => ({ style: {}, classList: { add: noop, remove: noop }, setAttribute: noop, appendChild: noop, remove: noop });
  global.document = { visibilityState: 'visible', addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: nada, body: nada() };
  window.Capacitor = { Plugins: { NexoBLE: {
    loadFromFile: async (q) => { const f = String(q.filename); if (/^nexo_vault_msgs_v2_/.test(f)) leidos.push(f); return disco.has(f) ? { exists: true, content: disco.get(f) } : { exists: false }; },
    saveToFile: async (q) => { disco.set(String(q.filename), String(q.content || q.data || '')); return {}; }, deleteFile: async (q) => { disco.delete(String(q.filename)); return {}; },
    getPowerStatus: async () => ({ level: 80, charging: false, rx: 0, tx: 0, net: 'Wi-Fi' }) } } };
  const olog = console.log, logs = []; console.log = (...a) => logs.push([now, a.map(String).join(' ')]); console.warn = console.error = noop;
  const huecos = (nx) => logs.filter((l) => / ANOM ctc=\S+ tipo=hueco /.test(l[1]) && (!nx || l[1].includes('ctc=' + DV.ctc(nx) + ' '))).map((l) => l[0]);
  const DV = await importSrc('core/ruta/diag_v2.js');
  const V = await importSrc('vault/vault_manager.js'), { bleStartup } = await importSrc('ui/ble_startup.js'), { BLE_LINK_METHODS } = await importSrc('ui/ble_links.js'), { BleRelay } = await importSrc('ui/ble_relay.js');
  const P = await importSrc('ui/usage_power.js'), { sinUso } = await importSrc('core/diag/sin_uso.js');
  window.vaultLoadMessages = V.vaultLoadMessages; window.vaultGetPendingMessages = V.vaultGetPendingMessages; window.vaultPendMaybe = V.vaultPendMaybe;
  const bi = Object.assign({}, BLE_LINK_METHODS), arriba = new Set(); // sin camino: nadie por Bluetooth, Wi-Fi ni internet
  ['_resolveDeviceIdForNexoId', '_resolveFallback', '_rutaHechos', '_bleSinAvanceMs', '_internetCuenta', '_netLlego', '_rutaElegir', '_rutaCamb'].forEach((k) => { bi[k] = bleStartup[k]; });
  Object.assign(bi, { localNexoId: ME, _deviceStates: new Map(), _macToNexoId: new Map(), _nexoIdToMac: new Map(), _mtuByDevice: new Map(), _bleDeadUntil: new Map(), connectedDevices: new Map(), foundDevices: new Map(), _macOfOther: () => false,
    lan: { canReach: () => false }, net: { canReach: (nx) => arriba.has(nx), online: () => true, gwOnly: () => false, mailboxOk: () => false }, _getDeviceState: () => null });
  bi.relay = new BleRelay(bi); T.clear(); // solo el aviso: los relojes de siempre de Jump no entran en la cuenta
  P.powerInit(); await quieto();
  const t0 = now;
  nxs.forEach((nx) => bi._rutaElegir(nx, 'text')); // la app pregunta el camino una vez (pintar la lista)
  await pasa(19000); r.antes_de_20_s = huecos().length + leidos.length;
  await pasa(41000);
  const h1 = huecos();
  ok('L2_primera_a_los_20_s', !r.antes_de_20_s && h1.length === N && h1.every((t) => t - t0 > 20000 && t - t0 <= 22000), r.antes_de_20_s + ' ' + h1.length + ' ' + (h1[0] - t0));
  const a = leidos.length; await pasa(60000); r.lecturas_por_minuto = leidos.length - a;
  ok('L1_quieta_no_lee', r.lecturas_por_minuto <= N, r.lecturas_por_minuto);
  // Aunque la app pregunte el camino muchas veces entre medio
  for (let i = 0; i < 170; i++) { bi._rutaElegir(nxs[i % N], 'text'); await pasa(1000); }
  await pasa(35000 + 10000); // 5 min 35 s
  const de = huecos(nxs[0]);
  ok('L2_cada_5_min', de.length === 2 && de[1] - de[0] >= 300000 && de[1] - de[0] <= 303000 && huecos().length === 2 * N, de.map((t) => t - t0).join());
  await pasa(20 * 60000); const d2 = huecos(nxs[0]);
  ok('L2_nunca_mas_de_uno_cada_5_min', d2.length === 6 && d2.every((t, i) => !i || t - d2[i - 1] >= 300000), d2.map((t) => t - t0).join());
  // L3: vuelve un camino con el primero
  const x = nxs[0]; arriba.add(x); bi._rutaElegir(x, 'text');
  const l0 = leidos.filter((f) => f.includes(x)).length; await pasa(11 * 60000);
  ok('L3_se_olvida', huecos(x).length === 6 && leidos.filter((f) => f.includes(x)).length === l0 && huecos(nxs[1]).length === 8, huecos(x).length + ' ' + huecos(nxs[1]).length);
  arriba.delete(x); bi._rutaElegir(x, 'text'); const t1 = now; await pasa(19000); const n19 = huecos(x).length; await pasa(3000); const h3 = huecos(x);
  ok('L3_otra_vez_a_los_20_s', n19 === 6 && h3.length === 7 && h3[6] - t1 > 20000, n19 + ' ' + h3.length);
  // L4. F-275: los 24 chats ya caben en memoria y la app casi no lee; para que la línea salga (desde 1 por minuto) se leen otros que no estaban
  const leo0 = leidos.length;
  for (let i = 0; i < 80; i++) { const cx = 'nxdddd' + (1000 + i); disco.set('nexo_vault_msgs_v2_' + cx + '.json', '[]'); await V.vaultLoadMessages(cx); }
  r.L4_lecturas = leidos.length - leo0;
  await window.__nexoPower.sample(); const l = P.powerLines().find((y) => /^tiempo con la app a la vista/.test(y)) || '', sale = sinUso('  ' + l); r.linea = l; r.sale = sale;
  ok('L4_en_el_diagnostico', /min · lecturas de chats: [\d,]+ por min$/.test(l), l);
  ok('L4_en_lo_que_se_manda', /lecturas de chats/.test(sale) && !/tiempo con la app/.test(sale), sale);
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  require('fs').writeFileSync(require('path').join(__dirname, 'last_logs_huecolee.txt'), JSON.stringify(r)); // también en verde: las lecturas medidas
  olog('HUECOLEE ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { process.stdout.write('HUECOLEE ' + JSON.stringify({ prueba: 'huecolee', resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 600) }) + '\n'); process.exit(1); });
