#!/usr/bin/env python3
# 27-12 (tienda, FALTA 12; paso 1 de R8): lo que se busca POR SU NOMBRE con la app ya andando tiene que seguir en el código del paquete. Al
# reducir el código (R8), lo que nadie nombra se borra y la compilación sale verde. Prueba: tests/sim/codigo_dentro.js. Mira:
#  · los métodos @PluginMethod de NexoBlePlugin.kt, con su anotación (Capacitor los busca por ella) · los plugins de capacitor.plugins.json
#  · los métodos «native» que esperan libtor.so y libcoder.so, y los dos campos que libtor.so busca · y escribe cuánto pesa el código.
# Uso: python3 tools/codigo_dentro.py x.aab|x.apk [NexoBlePlugin.kt]   → sale 1 si falta algo.
import json, os, re, struct, sys, zipfile

KT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../plugins/nexo-ble/android/src/main/java/com/nexo/ble/NexoBlePlugin.kt')
PLUGIN, TOR = 'Lcom/nexo/ble/NexoBlePlugin;', 'Lorg/torproject/jni/TorService;'
ANOTA, NATIVE = 'Lcom/getcapacitor/PluginMethod;', 0x100
CAMPOS_TOR = ['torConfiguration', 'torControlFd']
SOBRAN = {(TOR, 'apiGetProviderVersion'), (TOR, 'torFreeAll')}  # libtor.so los pone y su clase no los declara: tampoco sin reducir (visto en la 3935)
LIBS = ['libtor.so', 'libcoder.so']

def uleb(b, i):
    n = s = 0
    while True:
        c = b[i]; i += 1; n |= (c & 127) << s; s += 7
        if c < 128: return n, i

def clases(b):
    """Un .dex → {clase: {campos, metodos, native, anotados}} (formato: source.android.com, «dex-format»)."""
    u4 = lambda o: struct.unpack_from('<I', b, o)[0]
    ns, os_, nt, ot, _, _, nf, of, nm, om, nc, oc = struct.unpack_from('<12I', b, 0x38)
    def texto(i):
        o = uleb(b, u4(os_ + 4 * i))[1]; return b[o:b.index(b'\0', o)].decode('utf8', 'replace')
    tipo = lambda i: texto(u4(ot + 4 * i))
    campo = lambda i: texto(u4(of + 8 * i + 4))
    metodo = lambda i: texto(u4(om + 8 * i + 4))
    out = {}
    for c in range(nc):
        cl, _, _, _, _, anot, datos, _ = struct.unpack_from('<8I', b, oc + 32 * c)
        x = out[tipo(cl)] = {'campos': set(), 'metodos': set(), 'native': set(), 'anotados': set()}
        if datos:
            i, n = datos, []
            for _ in range(4): v, i = uleb(b, i); n.append(v)
            for k in n[:2]:
                idx = 0
                for _ in range(k): d, i = uleb(b, i); _, i = uleb(b, i); idx += d; x['campos'].add(campo(idx))
            for k in n[2:]:
                idx = 0
                for _ in range(k):
                    d, i = uleb(b, i); acc, i = uleb(b, i); _, i = uleb(b, i); idx += d; x['metodos'].add(metodo(idx))
                    if acc & NATIVE: x['native'].add(metodo(idx))
        if anot:
            _, kf, km, _ = struct.unpack_from('<4I', b, anot)
            for j in range(km):
                m, o = struct.unpack_from('<2I', b, anot + 16 + 8 * (kf + j))
                if any(tipo(uleb(b, u4(o + 4 + 4 * e) + 1)[0]) == ANOTA for e in range(u4(o))): x['anotados'].add(metodo(m))
    return out

def esperados(so):
    """Los métodos que una librería nativa pone: Java_paquete_Clase_metodo → {(clase, método)}."""
    out = set()
    for s in set(re.findall(rb'Java_([A-Za-z0-9_]+)', so)):
        p = re.sub(r'_([1-3])|_', lambda m: {'1': '\1', '2': ';', '3': '['}.get(m[1], '/'), s.decode().split('__')[0]).replace('\1', '_').split('/')
        if len(p) > 2: out.add(('L' + '/'.join(p[:-1]) + ';', p[-1]))
    return out

def revisa(ruta, kt=KT):
    mal = []
    with zipfile.ZipFile(ruta) as z:
        dex = [n for n in z.namelist() if re.search(r'(^|/)classes\d*\.dex$', n)]
        if not dex: return ['no trae código']
        peso, c = 0, {}
        for n in dex: b = z.read(n); peso += len(b); c.update(clases(b))
        falta = lambda que, l: mal.append('%s: %d (%s)' % (que, len(l), ', '.join(sorted(l)[:12]))) if l else None
        debe = set(re.findall(r'@PluginMethod\b(?:\([^)]*\))?\s+(?:override\s+)?fun\s+(\w+)', re.sub(r'//[^\n]*', '', open(kt, encoding='utf8').read())))
        if not debe: mal.append('no encuentro los @PluginMethod en ' + kt)
        falta('faltan métodos que la página llama en NexoBlePlugin', debe - c.get(PLUGIN, {'anotados': set()})['anotados'])
        lista = next((n for n in z.namelist() if n.endswith('assets/capacitor.plugins.json')), None)
        plugins = {'L' + p['classpath'].replace('.', '/') + ';' for p in json.loads(z.read(lista))} if lista else set()
        if not plugins: mal.append('no encuentro la lista de plugins')
        falta('faltan plugins', plugins - set(c))
        nat = 0
        for lib in LIBS:
            for n in [n for n in z.namelist() if n.endswith('/' + lib)]:
                esp = esperados(z.read(n)) - SOBRAN; nat += len(esp)
                if not esp: mal.append('no encuentro qué métodos pone ' + n)
                falta('faltan métodos de ' + n, {k + m for k, m in esp if m not in c.get(k, {'native': ()})['native']})
        for lib in LIBS:
            if not any(n.endswith('/' + lib) for n in z.namelist()): mal.append('no trae ' + lib)
        falta('faltan campos que Tor busca', set(CAMPOS_TOR) - c.get(TOR, {'campos': set()})['campos'])
        print('Código: %.1f MB en %d .dex, %d clases · %d métodos de la página, %d plugins, %d de librerías' % (peso / 1e6, len(dex), len(c), len(debe), len(plugins), nat))
    return mal

if __name__ == '__main__':
    m = revisa(*sys.argv[1:3])
    for x in m: print('::error::Código: ' + x)
    print('CODIGO ' + ('MAL' if m else 'OK') + ': ' + sys.argv[1].split('/')[-1]); sys.exit(1 if m else 0)
