// Auditoría 06-12, hallazgo 10: UN turno de Wi-Fi Direct con dueño e id (antes un booleano «busy»).
//  T1 send() con el turno de otro envío en marcha: rechaza WD_BUSY al momento (rojo antes: ponía busy sin mirar y seguían los dos).
//  T2 al terminar el primero el turno queda libre, y el segundo no quedó a medias (rojo antes: el primero soltaba «busy» con el otro en marcha).
//  T3 el fin de OTRA transferencia (bigFinished de una recepción vieja, o el tope de 120 s) no suelta el turno de la que está en curso (rojo antes).
//  T4 quien espera a que quede libre (gw_link._wdIdle) se entera por aviso, sin sondear.
// El nativo (PluginWifiDirect: wdTurno) se prueba en tests/kotlin (WdTurnoTest).
// Uso: node wdturno.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
global.window = global.window || { Capacitor: { Plugins: {} }, addEventListener() {}, dispatchEvent() {} };
global.CustomEvent = global.CustomEvent || function CustomEvent(n, o) { this.type = n; this.detail = o && o.detail; };
try { if (!global.localStorage) global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; } catch (e) {}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const r = { prueba: 'wdturno' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const W = await importSrc('ui/wifi_direct.js');
  const NX = 'nxaaaaaaaa', MAC = 'aabbccddeeff', ofertas = [];
  const ble = { localNexoId: 'nxbbbbbbbb', _bleReadyFor: () => MAC, _getDeviceState: () => ({ state: 'ready_to_chat' }), _macToNexoId: new Map([[MAC, NX]]),
    _sendMessageNative: (dev, s) => { const o = JSON.parse(s); if (o.type === 'wq') ofertas.push(o.id); return Promise.resolve(); }, ackSystem: { _peerKey: () => 'A'.repeat(88) } };
  const wd = new W.WifiDirect(ble);
  wd.status = { supported: true, granted: true, wifiOn: true }; wd._statusAt = Date.now() + 3600000; wd.peers.add(NX);
  wd._ensurePermission = () => Promise.resolve(true);
  wd._refreshStatus = () => Promise.resolve({ wifiOn: true });
  const res = {};
  const go = (id) => wd.send(MAC, id, 'x'.repeat(300000), {}).then(() => { res[id] = 'ok'; }, (e) => { res[id] = (e && e.code) || String(e && e.message); });
  go('A1'); await sleep(30);
  go('B2'); await sleep(30);
  ok('T1_segundo_rechaza_ocupado', res.B2 === 'WD_BUSY' && ofertas.join() === 'A1', 'B2=' + res.B2 + ' ofertas=' + ofertas.join());
  // T3: una recepción vieja termina mientras A1 sigue
  wd.incoming.set('VIEJA', { deviceId: MAC, ts: Date.now() - 200000 });
  wd.bigFinished('VIEJA', true);
  ok('T3_fin_de_otra_no_suelta', wd.busy === true, 'busy=' + wd.busy);
  // T4 + T2: alguien espera a que quede libre; A1 termina (el otro dice que no)
  const { GwLink } = await importSrc('net/gw_link.js');
  const gw = new GwLink({ me: () => 'nxbbbbbbbb', relays: new Map() });
  let libreEn = null; const t0 = Date.now();
  gw._wdIdle(wd, 5000).then((v) => { libreEn = v ? Date.now() - t0 : -1; });
  await sleep(200);
  const st = wd.out.get('A1');
  if (st && st.onNo) st.onNo('ocupado', 'WDP_BUSY');
  await sleep(60);
  ok('T2_libre_al_terminar', res.A1 === 'WDP_BUSY' && wd.busy === false, 'A1=' + res.A1 + ' busy=' + wd.busy);
  ok('T4_aviso_sin_sondear', libreEn !== null && libreEn > 0 && typeof wd._onLibre === 'function', 'libreEn=' + libreEn);
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('WDTURNO ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('WDTURNO ' + JSON.stringify({ prueba: 'wdturno', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
