// 27-12 (tienda, paso 1 del código reducido): tools/codigo_dentro.py para la publicación si al paquete le falta algo que se busca POR SU NOMBRE
// con la app andando (los @PluginMethod con su anotación, los plugins, los métodos y campos que esperan Tor y las fotos AVIF). Se escriben .dex
// pequeños con el formato de verdad, completos y con UNA cosa de menos cada vez, y se pasan por la herramienta del CI.
// Uso: node codigo_dentro.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '../..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dex-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
const FAB = `
import struct, sys, zipfile, json
def ul(n):
    o = b''
    while n > 127: o += bytes([n & 127 | 128]); n >>= 7
    return o + bytes([n])
def dex(cls):
    A = 'Lcom/getcapacitor/PluginMethod;'
    ts = sorted({A} | {c['t'] for c in cls}); fs = [(c['t'], f) for c in cls for f in c.get('f', [])]; ms = [(c['t'], m[0]) for c in cls for m in c.get('m', [])]
    ss = sorted(set(ts) | {f for _, f in fs} | {m for _, m in ms}); S = ss.index; T = ts.index
    os_ = 0x70; ot = os_ + 4 * len(ss); of = ot + 4 * len(ts); om = of + 8 * len(fs); oc = om + 8 * len(ms); base = oc + 32 * len(cls); d = b''
    def pon(b):
        nonlocal d
        d += b'\\0' * (-(base + len(d)) % 4); o = base + len(d); d += b; return o
    so = [pon(ul(len(s)) + s.encode() + b'\\0') for s in ss]; cd = b''
    for c in cls:
        fi = [fs.index((c['t'], f)) for f in c.get('f', [])]; mi = [(ms.index((c['t'], m[0])), m) for m in c.get('m', [])]
        b = ul(0) + ul(len(fi)) + ul(0) + ul(len(mi)); a = 0
        for i in fi: b += ul(i - a) + ul(1); a = i
        a = 0
        for i, m in mi: b += ul(i - a) + ul(0x101 if m[1] == 'n' else 1) + ul(0); a = i
        an = [i for i, m in mi if m[1] == 'a']; oa = 0
        if an:
            it = pon(b'\\x01' + ul(T(A)) + ul(0)); st = pon(struct.pack('<2I', 1, it)); oa = pon(struct.pack('<4I', 0, 0, len(an), 0) + b''.join(struct.pack('<2I', i, st) for i in an))
        cd += struct.pack('<8I', T(c['t']), 1, 0xffffffff, 0, 0xffffffff, oa, pon(b), 0)
    h = b'dex\\n035\\0'.ljust(0x38, b'\\0') + struct.pack('<12I', len(ss), os_, len(ts), ot, 0, 0, len(fs), of, len(ms), om, len(cls), oc) + b'\\0' * 8
    return h + b''.join(struct.pack('<I', o) for o in so) + b''.join(struct.pack('<I', S(t)) for t in ts) + b''.join(struct.pack('<HHI', T(t), 0, S(f)) for t, f in fs) + b''.join(struct.pack('<HHI', T(t), 0, S(m)) for t, m in ms) + cd + d
for c in json.load(open(sys.argv[1])):
    p = 'base/' if c['aab'] else ''
    with zipfile.ZipFile(c['ruta'], 'w') as z:
        for i, cl in enumerate(c['dex']): z.writestr(p + ('dex/' if p else '') + 'classes%s.dex' % (i + 1 if i else ''), dex(cl))
        z.writestr(p + 'assets/capacitor.plugins.json', json.dumps([{'classpath': x} for x in c['plugins']]))
        for n, s in c['libs']: z.writestr(p + 'lib/arm64-v8a/' + n, b'\\0' + b'\\0'.join(x.encode() for x in s) + b'\\0')
`;
const KT = 'class NexoBlePlugin {\n  @PluginMethod\n  fun abre(call: PluginCall) {}\n  // los @PluginMethod no cuentan aquí\n  @PluginMethod fun cierra(call: PluginCall) {}; @PluginMethod fun pega(call: PluginCall) {}\n  @PluginMethod(returnType = PluginMethod.RETURN_NONE)\n  override fun oye(call: PluginCall) {}\n  fun nadie() {}\n}\n';
const N = 'Lcom/nexo/ble/NexoBlePlugin;', T = 'Lorg/torproject/jni/TorService;', V = 'Lcom/x/Coder;';
const base = () => ({ aab: false, plugins: ['com.nexo.ble.NexoBlePlugin', 'com.x.Camara'],
  dex: [[{ t: N, m: [['abre', 'a'], ['cierra', 'a'], ['nadie', ''], ['oye', 'a'], ['pega', 'a']] }, { t: 'Lcom/x/Camara;' }], [{ t: V, m: [['abre_uno', 'n']] }, { t: T, f: ['otro', 'torConfiguration', 'torControlFd'], m: [['runMain', 'n']] }]],
  libs: [['libtor.so', ['Java_org_torproject_jni_TorService_runMain', 'Java_org_torproject_jni_TorService_torFreeAll']], ['libcoder.so', ['Java_com_x_Coder_abre_1uno']]] });
const con = (f) => { const c = base(); f(c); return c; };
// [nombre, paquete, lo que tiene que decir (null: pasa)]
const C = [
  ['completo', base(), null], ['completo_tienda', con((c) => { c.aab = true; }), null],
  ['sin_un_metodo', con((c) => { c.dex[0][0].m.splice(1, 1); }), /cierra/],
  ['sin_su_anotacion', con((c) => { c.dex[0][0].m[3][1] = ''; }), /oye/],
  ['otro_nombre', con((c) => { c.dex[0][0].t = 'La/a;'; }), /abre, cierra, oye, pega/],
  ['sin_un_plugin', con((c) => { c.dex[0].pop(); }), /Camara/],
  ['sin_nativo_tor', con((c) => { c.dex[1][1].m = []; }), /runMain/],
  ['tor_ya_no_nativo', con((c) => { c.dex[1][1].m[0][1] = ''; }), /runMain/],
  ['sin_campo_tor', con((c) => { c.dex[1][1].f.pop(); }), /torControlFd/],
  ['sin_nativo_avif', con((c) => { c.dex[1].shift(); }), /abre_uno/],
  ['sin_libreria', con((c) => { c.libs.pop(); }), /libcoder/],
  ['sin_lista', con((c) => { c.plugins = []; }), /lista de plugins/], ['sin_codigo', con((c) => { c.dex = []; }), /no trae código/],
];
const r = { prueba: 'codigo_dentro', fallos: [] };
fs.writeFileSync(path.join(dir, 'f.py'), FAB); fs.writeFileSync(path.join(dir, 'P.kt'), KT);
fs.writeFileSync(path.join(dir, 'c.json'), JSON.stringify(C.map(([n, p]) => Object.assign(p, { ruta: path.join(dir, n) }))));
const fab = spawnSync('python3', [path.join(dir, 'f.py'), path.join(dir, 'c.json')], { encoding: 'utf8' });
if (fab.status !== 0) r.fallos.push('no se fabricaron: ' + fab.stderr.slice(-300));
for (const [n, , dice] of C) {
  const x = spawnSync('python3', [path.join(ROOT, 'tools/codigo_dentro.py'), path.join(dir, n), path.join(dir, 'P.kt')], { encoding: 'utf8' });
  const err = x.stdout.split('\n').filter((l) => l.startsWith('::error::'));
  if (/Traceback/.test(x.stderr) || (dice ? x.status !== 1 || err.length !== (n === 'otro_nombre' ? 2 : 1) || !dice.test(err[0]) : x.status !== 0 || !/CODIGO OK/.test(x.stdout))) r.fallos.push(n + ': sale ' + x.status + ' · ' + (x.stdout + x.stderr).trim().slice(-200));
}
// El CI lo pasa por el AAB de tienda, sin permiso para fallar; por la APK de GitHub NO (el permiso del dueño es solo para la versión de la tienda, 27-12)
const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
const paso = (nombre) => { const i = wf.indexOf('- name: ' + nombre), f = wf.indexOf('\n      - name:', i + 5); return i < 0 ? '' : wf.slice(i, f < 0 ? undefined : f); };
if (!paso('Revisar la APK') || /codigo_dentro/.test(paso('Revisar la APK')) || (wf.match(/codigo_dentro\.py/g) || []).length !== 1) r.fallos.push('CI: solo tiene que revisar el AAB');
if (!/^\s*python3 tools\/codigo_dentro\.py "\$AAB"\s*$/m.test(paso('Paquete de tienda (Google Play)'))) r.fallos.push('CI: no revisa el AAB');
r.casos = C.length; r.resultado = r.fallos.length ? 'FALLO' : 'OK';
console.log('CODIGO_DENTRO ' + JSON.stringify(r));
process.exit(r.fallos.length ? 1 : 0);
