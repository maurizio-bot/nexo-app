// 02-12 (dueño: carta blanca con diagnósticos; diag. del Motorola): el registro nativo del diagnóstico resume al teléfono sin
// identificar que entra y sale (antes ~4 líneas por minuto empujaban fuera lo útil) y conserva las líneas del modo concierto [CC].
const fs = require('fs'), path = require('path'), os = require('os');
(async () => {
  const tmp = path.join(os.tmpdir(), 'diag_native_' + process.pid + '.mjs');
  fs.copyFileSync(path.join(__dirname, '../../src/ui/diag_native.js'), tmp);
  const { nativeDiagText } = await import(tmp); fs.unlinkSync(tmp);
  const L = [];
  L.push('12-02 11:00:00.000 [INFO][CC] GPS encendido para quien me busca (servicio: location)');
  for (let i = 0; i < 60; i++) {
    const t = '12-02 12:' + String(10 + (i % 40)).padStart(2, '0') + ':0' + (i % 10) + '.000 ';
    L.push(t + '[INFO][GATT_SERVER] Connection 4bf17f560da5 status=0 newState=0');
    L.push(t + '[INFO][GATT_SERVER] Reanudando advertising tras desconexion');
    if (i % 3 === 2) L.push(t + '[INFO][GATT_SERVER] Teléfono sin identificar …0da5 entra y sale (3 veces en 72 s, sin decir quién es): lo freno 5 min');
    L.push(t + '[INFO][SEND] GATT Client chunk sent (NO_RESPONSE) to 6b0c84731260 len=452');
    L.push(t + '[INFO][GATT_SERVER] Connection 72ec3c0719e8 status=0 newState=0');
  }
  const out = nativeDiagText(L.join('\n'));
  const r = { prueba: 'diagflap' };
  r.N1_resumen = /Teléfonos sin identificar que entran y salen[^\n]*…0da5 ×20 frenos/.test(out);
  r.N2_sin_ruido = !/Connection 4bf17f560da5/.test(out) && !/Reanudando advertising/.test(out) && !/entra y sale \(3 veces/.test(out);
  r.N3_lo_demas_sigue = /Connection 72ec3c0719e8 status=0 newState=0/.test(out) && /to 6b0c84731260 len=452/.test(out);
  r.N4_concierto_se_conserva = /\[CC\] GPS encendido/.test(out);
  r.N5_sin_flap_igual = nativeDiagText('a\nb') === '\n===== REGISTRO NATIVO (segundo plano / app cerrada) =====\na\nb\n';
  r.resultado = Object.keys(r).filter((k) => /^N\d/.test(k)).every((k) => r[k]) ? 'OK' : 'FALLO';
  console.log('DIAGFLAP ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('DIAGFLAP ' + JSON.stringify({ prueba: 'diagflap', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
