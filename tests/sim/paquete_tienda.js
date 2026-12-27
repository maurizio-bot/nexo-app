// Lo que se comprueba del paquete ANTES de publicar (26-12, FALTA 13): las páginas de 16 KB son OBLIGATORIAS en la APK y en el AAB, y el AAB
// de tienda no trae el actualizador, ni los permisos quitados, ni el servicio de ubicación. Se fabrican paquetes pequeños (un ZIP con
// cabeceras ELF, un manifiesto como el del AAB y un .dex de mentira) y se pasan por las herramientas de verdad, las mismas del CI.
// Uso: node paquete_tienda.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '../..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paq-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
const FAB = `
import struct, sys, zipfile, json
def elf(al):
    h = bytearray(64 + 56); h[:6] = b'\\x7fELF\\x02\\x01'
    struct.pack_into('<Q', h, 0x20, 64); struct.pack_into('<HH', h, 0x36, 56, 1); struct.pack_into('<I', h, 64, 1); struct.pack_into('<Q', h, 64 + 0x30, al)
    return bytes(h)
def campo(n, b): return bytes([n << 3 | 2]) + vi(len(b)) + b
def vi(n):
    o = b''
    while n > 127: o += bytes([n & 127 | 128]); n >>= 7
    return o + bytes([n])
def attr(k, v): return campo(4, campo(1, b'http://schemas.android.com/apk/res/android') + campo(2, k.encode()) + campo(3, v.encode()))
def el(n, attrs, hijos=()): return campo(1, campo(3, n.encode()) + b''.join(attr(k, v) for k, v in attrs) + b''.join(campo(5, h) for h in hijos))
for c in json.load(open(sys.argv[1])):
    with zipfile.ZipFile(c['ruta'], 'w', zipfile.ZIP_DEFLATED) as z:
        for n, a in c['libs']: z.writestr(n, elf(a))
        if 'dex' in c:
            z.writestr('base/dex/classes.dex' if c['aab'] else 'classes.dex', c['dex'])
            z.writestr(('base/' if c['aab'] else '') + 'assets/public/js/main.js', c.get('js', 'hola'))
        if c['aab']:
            z.writestr('base/manifest/AndroidManifest.xml', el('manifest', [('package', c.get('paq', 'com.nexbeat.app'))],
                [el('uses-permission', [('name', p)]) for p in c.get('permisos', ['android.permission.CAMERA'])] +
                [el('application', [], [el('service', [('name', 'com.nexo.ble.BleService'), ('foregroundServiceType', c.get('tipo', '17'))])])]))
`;
const L64 = [['lib/arm64-v8a/libx.so', 16384]];
const L = (d, a) => [[d + 'lib/arm64-v8a/libx.so', a], [d + 'lib/armeabi-v7a/libx.so', 4096]], K16 = 16384;
const CON = 'xx updateInstallImpl apkNotOurs Lcom/nexo/ble/UpdateSpec; xx', BIEN = 'Lcom/nexo/ble/NexoBlePlugin;';
const SIEMPRE = { dex: BIEN + CON, js: 'pl.updateCheck({}) pl.updateInstall({})' };
// [nombre, herramienta, paquete, ¿pasa?, lo que tiene que decir, con cuál se compara]
const C = [
  ['apk16_bien', 'pagina16k.py', { libs: L('', K16) }, true, /16KB OK \(2/], ['apk16_mal', 'pagina16k.py', { libs: L('', 4096) }, false, /::error::.*libx\.so/],
  ['aab16_bien', 'pagina16k.py', { aab: true, libs: L('base/', K16) }, true, /16KB OK \(2/], ['aab16_mal', 'pagina16k.py', { aab: true, libs: L('base/', 4096) }, false, /::error::.*libx\.so/],
  ['sin_bibliotecas', 'pagina16k.py', { libs: [] }, false, /::error::/],
  ['tienda_bien', 'revisa_paquete.py', { aab: true, libs: [], dex: BIEN }, true, /android\.permission\.CAMERA/],
  ['tienda_actualizador_nativo', 'revisa_paquete.py', { aab: true, libs: [], dex: BIEN + CON }, false, /apkNotOurs/],
  ['tienda_actualizador_web', 'revisa_paquete.py', { aab: true, libs: [], dex: BIEN, js: 'pl.updateInstall({})' }, false, /updateInstall/],
  ['tienda_permiso', 'revisa_paquete.py', { aab: true, libs: [], dex: BIEN, permisos: ['android.permission.REQUEST_INSTALL_PACKAGES'] }, false, /REQUEST_INSTALL_PACKAGES/],
  ['tienda_medir', 'revisa_paquete.py', { aab: true, libs: [], dex: BIEN, permisos: ['android.permission.RANGING'] }, false, /RANGING/], // D-19: solo en la de GitHub
  ['tienda_ubicacion', 'revisa_paquete.py', { aab: true, libs: [], dex: BIEN, tipo: '0x98' }, false, /BleService/],
  ['tienda_otro_paquete', 'revisa_paquete.py', { aab: true, libs: [], dex: BIEN, paq: 'com.nexo.app' }, false, /com\.nexo\.app/],
  ['siempre_bien', 'revisa_paquete.py', { libs: [], dex: BIEN + CON, js: 'pl.updateCheck({}) pl.updateInstall({})' }, true, /actualizador/],
  // F-214: la de 64 bits se compara con la de siempre (2.º paquete): todo igual menos las librerías de 32 bits
  ['chica_bien', 'revisa_paquete.py', { libs: L64, ...SIEMPRE }, true, /64 bits/, 'normal'],
  ['chica_con_32', 'revisa_paquete.py', { libs: L('', K16), ...SIEMPRE }, false, /::error::.*armeabi/, 'normal'],
  ['chica_sin_librerias', 'revisa_paquete.py', { libs: [], ...SIEMPRE }, false, /::error::.*libx\.so/, 'normal'],
  ['chica_otra_libreria', 'revisa_paquete.py', { libs: [['lib/arm64-v8a/libx.so', 4096]], ...SIEMPRE }, false, /::error::.*libx\.so/, 'normal'],
  ['chica_otro_codigo', 'revisa_paquete.py', { libs: L64, ...SIEMPRE, dex: BIEN + CON + 'x' }, false, /::error::.*classes\.dex/, 'normal'],
  ['chica_sin_actualizador', 'revisa_paquete.py', { libs: L64, dex: BIEN }, false, /falta/, 'normal'],
  ['normal', 'revisa_paquete.py', { libs: L('', K16), ...SIEMPRE }, true, /actualizador/],
  ['siempre_sin_actualizador', 'revisa_paquete.py', { libs: [], dex: BIEN }, false, /falta/],
];
const r = { prueba: 'paquete_tienda', fallos: [] };
fs.writeFileSync(path.join(dir, 'f.py'), FAB);
fs.writeFileSync(path.join(dir, 'c.json'), JSON.stringify(C.map(([n, , p]) => Object.assign({ aab: false }, p, { ruta: path.join(dir, n + (p.aab ? '.aab' : '.apk')) }))));
const fab = spawnSync('python3', [path.join(dir, 'f.py'), path.join(dir, 'c.json')], { encoding: 'utf8' });
if (fab.status !== 0) r.fallos.push('no se fabricaron: ' + fab.stderr.slice(-300));
for (const [n, h, p, pasa, dice, otro] of C) {
  const x = spawnSync('python3', [path.join(ROOT, 'tools', h), path.join(dir, n + (p.aab ? '.aab' : '.apk')), ...(otro ? [path.join(dir, otro + '.apk')] : [])], { encoding: 'utf8' });
  if ((x.status === 0) !== pasa || /Traceback/.test(x.stderr) || !dice.test(x.stdout)) r.fallos.push(n + ': sale ' + x.status + ' · ' + (x.stdout + x.stderr).trim().slice(-160));
}
// El CI las usa de verdad: sin permiso para fallar, la APK antes de publicarse, el AAB antes de guardarse y también en las ramas rev/*
const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
const paso = (nombre) => { const i = wf.indexOf('- name: ' + nombre); return i < 0 ? '' : wf.slice(i, wf.indexOf('\n      - name:', i + 5) < 0 ? undefined : wf.indexOf('\n      - name:', i + 5)); };
const apk = paso('Revisar la APK'), aab = paso('Paquete de tienda (Google Play)'), chica = paso('APK de 64 bits (F-214)');
const rota = paso('Rotación de la llave (v3)'), firma = paso('Verify APK signature'), nombre = paso('Rename APK'), publica = paso('Create Release with APK');
const ci = { apk_16k: /pagina16k\.py/.test(apk), apk_revisa: /revisa_paquete\.py/.test(apk), apk_obliga: !!apk && !/continue-on-error|\|\| true/.test(apk),
  apk_antes: wf.indexOf('- name: Revisar la APK') < wf.indexOf('- name: Create Release with APK'), aab_16k: /pagina16k\.py/.test(aab), aab_revisa: /revisa_paquete\.py/.test(aab),
  aab_obliga: !!aab && !/continue-on-error|\|\| true/.test(aab), aab_en_ramas: !!aab && !/^ {8}if:/m.test(aab), aab_huella: /printcert -jarfile/.test(aab),
  // F-214: la de 64 bits sale de la de siempre ya compilada, se firma con la misma llave, pasa las MISMAS comprobaciones y se publica con un
  // nombre que las versiones viejas no toman por APK (acaba en .apk64); la de siempre va primero
  chica_firma: /apksigner" sign[^]*NEXO_DEBUG_KEYSTORE/.test(chica) && !/continue-on-error|\|\| true/.test(chica), chica_no_toca_la_normal: !/zip -[a-z]*d[a-z]* "\$APK"/.test(chica) && /cp "\$APK"/.test(chica),
  chica_rota: /for APK in .*\$APK64/.test(rota), chica_verifica: /for APK in .*\$APK64/.test(firma), chica_16k: /pagina16k\.py "\$APK64"/.test(apk), chica_revisa: /revisa_paquete\.py "\$APK64" "\$APK"/.test(apk),
  chica_nombre: /APK64_FILE=nexo-nightly-\$\{\{ github\.run_number \}\}-\$SHORT_SHA-arm64\.apk64"? >> \$GITHUB_ENV/.test(nombre),
  chica_publicada: /files: \|\n\s+\$\{\{ env\.APK_FILE \}\}\n\s+\$\{\{ env\.APK64_FILE \}\}\n/.test(publica), chica_fuera_de_la_tienda: !/APK64/.test(aab),
  // 26-12 (rev/65ea357, primera vez que se compiló sin llave): una configuración de firma VACÍA no deja el paquete sin firmar, lo para
  // («Keystore file not set for signing config release»): sin llave no se pone ninguna
  sin_llave_sin_firma: /release \{\s*(\/\/[^\n]*\n\s*)*signingConfig signingConfigs\.release\.storeFile \? signingConfigs\.release : null\n/.test(require('fs').readFileSync(require('path').join(__dirname, '../../android/app/build.gradle'), 'utf8')) };
for (const k of Object.keys(ci)) if (!ci[k]) r.fallos.push('CI: ' + k);
r.casos = C.length; r.resultado = r.fallos.length ? 'FALLO' : 'OK';
console.log('PAQUETE_TIENDA ' + JSON.stringify(r));
process.exit(r.fallos.length ? 1 : 0);
