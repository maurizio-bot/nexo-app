// Auricular/altavoz automático (03-12, AREAS 4 «sensor de proximidad», #128 punto 7): en una llamada de VOZ con el altavoz puesto,
// acercar el teléfono al oído pasa el sonido al auricular (y apaga la pantalla); al alejarlo vuelve el altavoz. El sensor es nativo
// (no hay simulador de él): la prueba revisa que la app pida el modo solo en voz y que el nativo lo encienda y lo quite donde debe.
//  X1  la app (calls_ui) manda «ear» = voz (no vídeo); la de grupo, igual (F-27: oidogrupo.js)
//  X2  el nativo lo enciende solo con altavoz + «ear», lo quita al colgar (callScreen(false) → proxAuto(false)) y si el teléfono
//      ya estaba al oído cuando la app vuelve a poner el altavoz, lo vuelve a pasar al auricular
//  X3  con cascos o manos libres Bluetooth no toca la salida
// Uso: node proximidad.js [dir_build]
'use strict';
const fs = require('fs'); const path = require('path');
const { buildDir } = require('./srcmod');
const root = fs.existsSync(path.join(buildDir, 'plugins')) ? buildDir : path.resolve(__dirname, '../..');
const r = { prueba: 'proximidad' };
const ui = fs.readFileSync(path.join(buildDir, 'src/ui/calls_ui.js'), 'utf8'), gc = fs.readFileSync(path.join(buildDir, 'src/ui/groupcall_ui.js'), 'utf8');
const kt = fs.readFileSync(path.join(root, 'plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginCalls.kt'), 'utf8');
r.X1 = /ear: !!on && !\(cst && cst\.video\)/.test(ui) && /ear: !!on && _alOido\(gs0\)/.test(gc) && /function _alOido\(s\) \{ return !\(s && \(s\.video \|\| s\.cameraOn\)\); \}/.test(gc);
r.X2 = /proxAuto\(speaker && call\.getBoolean\("ear", false\) == true\)/.test(kt) && /callScreen\(on: Boolean, earpiece: Boolean\) \{\n\s+if \(!on\) proxAuto\(false\)/.test(kt) &&
  /if \(proxListener != null\) \{ if \(proxNear\) proxRoute\(true\); return \}/.test(kt) && /TYPE_PROXIMITY/.test(kt);
r.X3 = /cur != android\.media\.AudioDeviceInfo\.TYPE_BUILTIN_SPEAKER && cur != android\.media\.AudioDeviceInfo\.TYPE_BUILTIN_EARPIECE\) return/.test(kt) && /isBluetoothScoOn \|\| am\.isWiredHeadsetOn\) return/.test(kt);
const ok = r.X1 && r.X2 && r.X3;
r.resultado = ok ? 'OK' : 'FALLO';
console.log('PROXIMIDAD ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
