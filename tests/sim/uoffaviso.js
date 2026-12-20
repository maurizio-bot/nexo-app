// s20-uoff u3 (validador c3, 20-12 22:14): Nexbeat apagado por el usuario ya no lo revive ni la vigilancia ni el toque FCM, así que
// el usuario lo debe VER (FOCO 0: aviso visible y él decide): aviso al apagar (toast) y visible bajo el botón mientras siga apagado;
// encender lo quita. Texto en los 18 idiomas. Entrada real: los dos caminos de toggleVisibility (con y sin ensureBLEPermissions).
const fs = require('fs'), path = require('path');
const r = { prueba: 'uoffaviso' };
const src = fs.readFileSync(path.join(__dirname, '../../src/ui/ble_ui.js'), 'utf8');
const stopRe = /stopAdvertising', \{ user: true \}\);?[^\n]*\n[^\n]*self\.isAdvertising = false; self\._userOff = true; self\.updateVisibilityButton\(\); _showToast\(_visOffText\(\), 'warn'\)/g;
r.A1_toast_al_apagar_en_los_dos_caminos = (src.match(stopRe) || []).length === 2;
r.A2_encender_lo_quita = (src.match(/self\.isAdvertising = true; self\._userOff = false; self\.updateVisibilityButton\(\)/g) || []).length === 2;
const upd = src.slice(src.indexOf('updateVisibilityButton() {'), src.indexOf('updateScanButton() {'));
r.A3_visible_mientras_apagado = /!this\.isAdvertising && !!this\._userOff/.test(upd) && /nx-vis-off/.test(upd) && /textContent = off \? _visOffText\(\)/.test(upd);
const dir = path.join(__dirname, '../../src/ui/i18n'), langs = fs.readdirSync(dir).filter((f) => /^[a-z]{2}_b\.js$/.test(f));
const falta = langs.filter((f) => !/\n  vis_off_aviso: "[^"]{20,}",/.test(fs.readFileSync(path.join(dir, f), 'utf8')));
r.A4_texto_18_idiomas = langs.length >= 18 && falta.length === 0; if (falta.length) r.faltan = falta;
// A5 (revisora r1 22:41): _userOff no puede vivir solo en memoria: al reabrir, el estado nativo (isAdvertising) trae user_off y la UI
// lo toma (si el arranque no pudo encender —BT apagado, sin permisos— el servicio sigue apagado por el usuario y el aviso se ve)
const ps = fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginScan.kt'), 'utf8');
const isAdv = ps.slice(ps.indexOf('fun NexoBlePlugin.isAdvertisingImpl'), ps.indexOf('fun NexoBlePlugin.startListeningMessagesImpl'));
r.A5_al_reabrir_lee_user_off = /put\("userOff", NexoRestartReceiver\.userOff\(ctx\)\)/.test(isAdv) && /self\._userOff = !!\(adState && adState\.userOff === true\)/.test(src);
r.resultado = r.A1_toast_al_apagar_en_los_dos_caminos && r.A2_encender_lo_quita && r.A3_visible_mientras_apagado && r.A4_texto_18_idiomas && r.A5_al_reabrir_lee_user_off ? 'OK' : 'FALLO';
console.log('UOFFAVISO ' + JSON.stringify(r));
process.exit(r.resultado === 'OK' ? 0 : 1);
