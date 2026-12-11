// P7 (10-12, diag. 3278: el S24 mandaba 2 archivos de 26 MB a la tablet por Wi-Fi local y el Vivo, en la MISMA Wi-Fi a −50 dBm,
// marcaba «Señal Wi-Fi mala» con el S24 —ida y vuelta 3572 ms, 1 s sin recibir— y movía lo suyo a otro camino). La carga se buscaba
// solo en el enlace de ESE contacto; la red local es una sola y la cola sube para todos. Ahora cuenta también lo que va por otro
// enlace local de este teléfono (lan:/wd:).
//  (1) archivo saliendo a C por Wi-Fi → la señal con B no usa la ida y vuelta (carga) · (2) lo mismo con un archivo entrando por
//  Wi-Fi Direct · (3) contraprueba: un archivo por Bluetooth o por internet NO es carga del Wi-Fi local (la ida y vuelta cuenta) ·
//  (4) contraprueba: un envío atascado (sin acuses hace mucho) no cuenta.
// Uso: node lancarga.js
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'lancarga' };
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');
  const { LanLink } = await importSrc('ui/lan.js');
  const ack = Object.create(BleAckSystem.prototype); ack.outgoingStreams = new Map(); ack.incomingBuffers = new Map();
  const lan = Object.create(LanLink.prototype); lan.ble = { ackSystem: ack };
  lan.links = new Map([['nxbbbbbbbb', { up: true, rtt: 3572, idle: 1000 }]]);
  const sg = () => lan.senal('nxbbbbbbbb') || {};
  r.sin_carga_rtt_cuenta = sg().rtt === 3572 && !sg().carga;
  ack.outgoingStreams.set('f1', { deviceId: 'lan:nxcccccccc', startTime: Date.now(), lastAckAt: Date.now() });
  r.archivo_a_otro_por_wifi_es_carga = sg().carga === true && sg().rtt === -1;
  ack.outgoingStreams.clear(); ack.incomingBuffers.set('i1', { deviceId: 'wd:nxcccccccc', lastActivity: Date.now() });
  r.entrando_por_wifi_direct_es_carga = sg().carga === true;
  ack.incomingBuffers.clear();
  ack.outgoingStreams.set('f2', { deviceId: 'AA:BB:CC:DD:EE:FF', startTime: Date.now(), lastAckAt: Date.now() });
  ack.outgoingStreams.set('f3', { deviceId: 'net:nxcccccccc', startTime: Date.now(), lastAckAt: Date.now() });
  r.bluetooth_o_internet_no = sg().carga === false && sg().rtt === 3572;
  ack.outgoingStreams.clear(); ack.outgoingStreams.set('f4', { deviceId: 'lan:nxcccccccc', startTime: Date.now() - 3600000, lastAckAt: Date.now() - 3600000 });
  r.atascado_no = sg().carga === false;
  const ok = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('LANCARGA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('LANCARGA ' + JSON.stringify({ prueba: 'lancarga', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 300) })); process.exit(1); });
