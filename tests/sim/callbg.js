// 3318 (llamadas por relés: datos): con la app en segundo plano DURANTE una llamada, la escucha nativa de internet (NetBg) también
// bajaba cada parte de la llamada (la app viva ya la recibe): el doble de datos. El nativo ya no la arranca en llamada; al colgar con la app
// oculta, la app le pasa lo último que vio (si no, bajaría otra vez toda la llamada) y el nativo arranca. Aquí: la parte de la app
// (call_bg.js) y que los dos sitios que cuelgan la usan. Uso: node callbg.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const r = { prueba: 'callbg' };
  global.document = { visibilityState: 'hidden' };
  const m = await importSrc('ui/call_bg.js');
  const mk = () => { const net = { calls: 0, _bgSinceDirty: false, _bgConfig() { this.calls++; } }; return { net }; };
  const a = mk(); r.oculta_pasa_lo_ultimo = m.callEndedBg(a) === true && a.net.calls === 1 && a.net._bgSinceDirty === true;
  global.document.visibilityState = 'visible';
  const b = mk(); r.a_la_vista_nada = m.callEndedBg(b) === false && b.net.calls === 0;
  global.document.visibilityState = 'hidden';
  r.sin_red_no_revienta = m.callEndedBg({}) === false && m.callEndedBg(null) === false;
  const src = (f) => fs.readFileSync(path.join(buildDir, 'src/ui', f), 'utf8');
  r.uno_a_uno_la_usa = /if \(!on\) callEndedBg\(_bi\(\)\)/.test(src('calls_ui.js'));
  r.grupo_la_usa = /if \(!on\) callEndedBg\(window\.bleInterface\)/.test(src('groupcall_ui.js'));
  const kt = fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/NexoBlePlugin.kt'), 'utf8');
  const kc = fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginCalls.kt'), 'utf8');
  r.nativo_no_arranca_en_llamada = /appInBackground && !BleService\.inCall\) try \{ wifiLockHold\(true\); netBg\(\)\.start\(\)/.test(kt);
  r.nativo_arranca_al_colgar = /netBgAfterCall\(\) \/\/ 3318/.test(kc) && /fun NexoBlePlugin\.netBgAfterCall/.test(kc);
  r.nativo_pausa_al_contestar_oculta = /netBgShared\?\.stop\(\); remLog\("INFO", "NETBG", "llamada en segundo plano/.test(kc);
  // F-262 (dueño 28-12, S24 4008): 8 minutos después de colgar, la pantalla bloqueada seguía con la llamada y su tiempo corriendo. El aviso de la
  // llamada era el mismo del servicio cambiado por dentro, y el teléfono se quedaba con lo primero que vio: ahora es otro, y al colgar se quita de verdad
  const ks = fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/BleService.kt'), 'utf8'), nu = (n) => (ks.match(new RegExp('const val ' + n + ' = (\\d+)')) || [])[1];
  r.aviso_de_llamada_aparte = !!nu('CALL_NOTIFICATION_ID') && nu('CALL_NOTIFICATION_ID') !== nu('NOTIFICATION_ID') && !/startForeground\(NOTIFICATION_ID/.test(ks) && /if \(builtCall\) CALL_NOTIFICATION_ID else NOTIFICATION_ID/.test(ks);
  r.al_colgar_se_quita = /if \(!on\) svc\.quitaAvisoLlamada\(\)/.test(kc) && /fun quitaAvisoLlamada\(\)[\s\S]{0,400}if \(inCall\) return[\s\S]{0,200}cancel\(CALL_NOTIFICATION_ID\)/.test(ks);
  // F-265 (dueño 28-12, S24 y S23 4010): 5 s después de la miniatura Android cortaba la cámara. La ventanita ya no cuenta como app a la vista: manda el
  // servicio, y era de micrófono, no de cámara. Los dos manifiestos (GitHub y tienda) y el servicio, con cámara solo en videollamada y con su permiso
  const mf = (v) => fs.readFileSync(path.join(__dirname, '../../android/app/src', v, 'AndroidManifest.xml'), 'utf8');
  r.camara_en_los_manifiestos = /FOREGROUND_SERVICE_CAMERA"/.test(mf('main')) && ['main', 'release'].every((v) => /BleService"[^>]*foregroundServiceType="[^"]*\bcamera\b/.test(mf(v)));
  r.camara_en_el_servicio = /if \(conCamara\(\)\) try \{ startForeground\(aviso\(\), n, base or ServiceInfo\.FOREGROUND_SERVICE_TYPE_MICROPHONE or ServiceInfo\.FOREGROUND_SERVICE_TYPE_CAMERA\)/.test(ks) && /fun conCamara\(\)[^\n]*pipVideo[^\n]*Manifest\.permission\.CAMERA/.test(ks);
  r.pasa_a_video_en_llamada = /if \(on && BleService\.inCall && !BleService\.fgsState\.contains\("cámara"\)\) callFgs = callForeground\(true\)/.test(kc);
  r.resultado = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('CALLBG ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('CALLBG ' + JSON.stringify({ prueba: 'callbg', error: String(e && e.stack || e).slice(0, 400), resultado: 'FALLO' })); process.exit(1); });
