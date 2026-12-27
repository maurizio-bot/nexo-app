#!/usr/bin/env python3
# 26-12 (FALTA 8 y 13): mira por dentro el paquete ya compilado, antes de publicarlo. Prueba: tests/sim/paquete_tienda.js
#  · .aab (Google Play): paquete com.nexbeat.app, SIN el actualizador (ni nativo ni web), sin los permisos que la tienda quita y con BleService
#    sin tipo «ubicación». Escribe la lista de permisos en el registro.
#  · .apk (la de siempre): que el actualizador SIGA dentro.
#  · F-214: con un 2.º paquete (la de siempre), el primero es la de 64 bits: lo mismo por dentro, byte por byte, menos lib/armeabi-v7a.
# Uso: python3 tools/revisa_paquete.py x.aab|x.apk [la_de_siempre.apk]   → sale 1 si algo no cuadra. No escribe secretos.
import re, sys, zipfile

QUITADOS = ['android.permission.REQUEST_INSTALL_PACKAGES', 'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
            'android.permission.FOREGROUND_SERVICE_LOCATION', 'com.google.android.gms.permission.NEARBY_CONNECTIONS',
            'android.permission.RANGING']
NATIVO = [b'updateInstallImpl', b'apkNotOurs', b'Lcom/nexo/ble/UpdateSpec;']
WEB = [b'.updateInstall(', b'.updateCheck(']
UBICACION = 8  # ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION

def varint(b, i):
    n = s = 0
    while True:
        c = b[i]; i += 1; n |= (c & 127) << s; s += 7
        if c < 128: return n, i

def campos(b):
    """Campos de un mensaje protobuf: (número, valor); el manifiesto del AAB va así (aapt.pb.XmlNode)."""
    i, out = 0, []
    while i < len(b):
        k, i = varint(b, i); n, t = k >> 3, k & 7
        if t == 0: v, i = varint(b, i)
        elif t == 2: ln, i = varint(b, i); v = b[i:i + ln]; i += ln
        elif t == 5: v = b[i:i + 4]; i += 4
        elif t == 1: v = b[i:i + 8]; i += 8
        else: raise ValueError('protobuf: tipo %d' % t)
        out.append((n, v))
    return out

def uno(b, n, defecto=b''): return next((v for k, v in campos(b) if k == n), defecto)

def elementos(nodo):
    """XmlNode.element=1 → (nombre, {atributo: (texto, número compilado)}), y luego sus hijos (XmlElement.child=5)."""
    e = uno(nodo, 1)
    if not e: return
    atr = {}
    for n, a in campos(e):
        if n != 4: continue
        prim = uno(uno(a, 6), 7)  # XmlAttribute.compiled_item=6 → Item.prim=7 → el número que sea
        num = next((v for _, v in campos(prim) if isinstance(v, int)), None) if prim else None
        atr[uno(a, 2).decode()] = (uno(a, 3).decode(), num)
    yield uno(e, 3).decode(), atr
    for n, h in campos(e):
        if n == 5: yield from elementos(h)

def con_ubicacion(texto, num):
    if num is not None and num & UBICACION: return True
    if re.fullmatch(r'0x[0-9a-fA-F]+|\d+', texto): return bool(int(texto, 0) & UBICACION)
    return 'location' in texto

def contenido(ruta):
    """{archivo: (huella, tamaño)} sin la firma, que es de cada paquete."""
    with zipfile.ZipFile(ruta) as z:
        return {i.filename: (i.CRC, i.file_size) for i in z.infolist() if not re.fullmatch(r'META-INF/(MANIFEST\.MF|[^/]+\.(SF|RSA|DSA|EC))', i.filename)}

def compara(chica, normal):
    tiene, todo = contenido(chica), contenido(normal)
    debe = {n: v for n, v in todo.items() if not n.startswith('lib/armeabi-v7a/')}
    mal = ['a la de 64 bits le sobra ' + n for n in sorted(set(tiene) - set(debe))] + ['a la de 64 bits le falta ' + n for n in sorted(set(debe) - set(tiene))]
    mal += ['la de 64 bits trae distinto ' + n for n in sorted(debe) if n in tiene and tiene[n] != debe[n]]
    if not any(n.startswith('lib/arm64-v8a/') for n in tiene): mal.append('la de 64 bits no trae librerías de 64 bits')
    if not mal: print('La de 64 bits es la de siempre sin las librerías de 32 bits (%d archivos iguales)' % len(tiene))
    return mal

def revisa(ruta):
    mal = []
    with zipfile.ZipFile(ruta) as z:
        nombres = z.namelist()
        dex = b'\n'.join(z.read(n) for n in nombres if re.search(r'(^|/)classes\d*\.dex$', n))
        web = b'\n'.join(z.read(n) for n in nombres if re.search(r'assets/public/.*\.js$', n))
        if b'Lcom/nexo/ble/NexoBlePlugin;' not in dex: mal.append('no encuentro el código de la app')
        if not web: mal.append('no encuentro la página de la app')
        hay = lambda lista, donde: [h.decode() for h in lista if h in donde]
        if not ruta.endswith('.aab'):
            falta = [h.decode() for h in NATIVO if h not in dex] + [h.decode() for h in WEB if h not in web]
            if falta: mal.append('a la APK de siempre le falta el actualizador: ' + ', '.join(falta))
            else: print('La APK de siempre lleva su actualizador')
            return mal
        dentro = hay(NATIVO, dex) + hay(WEB, web)
        if dentro: mal.append('la versión de tienda lleva el actualizador dentro: ' + ', '.join(dentro))
        else: print('Sin actualizador, ni nativo ni en la página')
        # solo aviso: el nombre puede venir de una biblioteca de otros
        if b'canRequestPackageInstalls' in dex: print('::warning::El código nombra canRequestPackageInstalls (¿una biblioteca?)')
        permisos, servicio, paquete = [], None, ''
        for nombre, a in elementos(z.read('base/manifest/AndroidManifest.xml')):
            if nombre == 'manifest': paquete = a.get('package', ('', None))[0]
            elif nombre.startswith('uses-permission'): permisos.append(a.get('name', ('', None))[0])
            elif nombre == 'service' and a.get('name', ('', None))[0] == 'com.nexo.ble.BleService': servicio = a.get('foregroundServiceType')
        print('Paquete: ' + paquete); print('Permisos (%d):' % len(permisos))
        for p in sorted(permisos): print('  ' + p)
        print('Tipo de BleService: ' + (repr(servicio) if servicio else 'no está'))
        if paquete != 'com.nexbeat.app': mal.append('el paquete es «%s» y tiene que ser com.nexbeat.app' % paquete)
        if not permisos: mal.append('no pude leer los permisos')
        for p in QUITADOS:
            if p in permisos: mal.append('la tienda trae un permiso que tenía que quitar: ' + p)
        if not servicio or not (servicio[0] or servicio[1]): mal.append('no pude leer el tipo de BleService')
        elif con_ubicacion(*servicio): mal.append('BleService lleva el tipo «ubicación»')
    return mal

if __name__ == '__main__':
    m = revisa(sys.argv[1]) + (compara(sys.argv[1], sys.argv[2]) if len(sys.argv) > 2 else [])
    for x in m: print('::error::Paquete: ' + x)
    print('PAQUETE ' + ('MAL' if m else 'OK') + ': ' + sys.argv[1].split('/')[-1]); sys.exit(1 if m else 0)
