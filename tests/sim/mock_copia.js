// Réplica de plugins/nexo-ble/.../PluginCopia.kt (Fénix fase 3, 06-12): copia de la cuenta en el teléfono y Google Block Store. Solo
// existe si el teléfono simulado trae opts.telefono (el ALMACENAMIENTO DEL TELÉFONO, que sobrevive a desinstalar la app): así un Kotlin
// anterior (las demás pruebas) no tiene estos métodos, como en el teléfono real.
// Dueño 07-12: la copia se guarda en un lugar AUTOMÁTICO (copiaGuardar = Android 10+ con MediaStore en Documentos/Nexbeat), sin selector.
//   opts.telefono = { docs: Map(uri → texto), rutas: Map(uri → 'Documents/Nexbeat/<nombre>') (se crea sola),
//                     blockStore: Map(nombre → base64) | null (sin servicios de Google),
//                     elegir: (uris) => uri | null   (lo que toca el usuario en «Abrir»; por defecto, la primera copia de Documentos/Nexbeat),
//                     sinAlmacen: bool (no se puede crear ningún archivo: memoria llena, etc.) }
// Lo que crea MediaStore es de ESTA instalación (tel.dueno: uri → instalación): una instalación nueva no puede reescribirlo, como en
// Android; lo abierto con el selector queda con permiso persistente de esta instalación (this.persisted).
'use strict';
function copiaApi(self, wrap) {
  const tel = self.opts.telefono;
  if (!tel) return {};
  tel.rutas = tel.rutas || new Map(); tel.dueno = tel.dueno || new Map(); tel.sig = tel.sig || 1;
  self.persisted = self.persisted || new Set();
  self.copia = self.copia || { creadas: 0, abiertas: 0, escritas: 0, borradas: 0, selectores: 0, bsLeidas: 0, bsGuardadas: 0, bsBorradas: 0 };
  const lat = (fn) => setTimeout(fn, 30);
  const puede = (uri) => tel.docs.has(uri) && (tel.dueno.get(uri) === self || self.persisted.has(uri));
  // MediaStore.insert en Documents/Nexbeat: si ya hay uno con ese nombre (aunque sea de otra instalación), Android le pone « (1)»
  const nueva = (nombre, contenido) => {
    const usados = new Set(tel.rutas.values()), m = /^(.*?)(\.[^.]*)?$/.exec(nombre);
    let ruta = 'Documents/Nexbeat/' + nombre, n = 1;
    while (usados.has(ruta)) ruta = 'Documents/Nexbeat/' + m[1] + ' (' + (n++) + ')' + (m[2] || '');
    const uri = 'content://media/external/file/' + (1000 + tel.sig++);
    tel.docs.set(uri, contenido); tel.rutas.set(uri, ruta); tel.dueno.set(uri, self); self.copia.creadas++;
    return uri;
  };
  return {
    copiaGuardar: wrap('copiaGuardar', (c, a) => {
      const contenido = a.contenido; if (!contenido) return c.reject('contenido vacío o demasiado grande');
      if (a.uri) {
        if (puede(a.uri)) { tel.docs.set(a.uri, contenido); self.copia.escritas++; return lat(() => c.resolve({ ok: true, uri: a.uri, nuevo: false })); }
      }
      if (tel.sinAlmacen) return lat(() => c.resolve({ ok: false, perdido: true, error: 'MediaStore no creó el archivo' }));
      const uri = nueva(String(a.nombre || 'Nexbeat-cuenta.nexbeat'), contenido);
      lat(() => c.resolve({ ok: true, uri, nuevo: true }));
    }),
    copiaBorrar: wrap('copiaBorrar', (c, a) => {
      if (!a.uri || !tel.docs.has(a.uri)) return lat(() => c.resolve({ ok: true }));
      if (!puede(a.uri)) return lat(() => c.resolve({ ok: false, error: 'no es de esta instalación' }));
      tel.docs.delete(a.uri); tel.rutas.delete(a.uri); tel.dueno.delete(a.uri); self.copia.borradas++;
      lat(() => c.resolve({ ok: true }));
    }),
    copiaLeer: wrap('copiaLeer', (c, a) => {
      if (!puede(a.uri)) return lat(() => c.resolve({ ok: false, perdido: true }));
      lat(() => c.resolve({ ok: true, contenido: tel.docs.get(a.uri) }));
    }),
    // ACTION_OPEN_DOCUMENT (un toque): lee cualquier archivo que el usuario toque y queda con permiso persistente
    copiaAbrir: wrap('copiaAbrir', (c) => {
      self.copia.abiertas++; self.copia.selectores++;
      const uris = [...tel.docs.keys()];
      const uri = tel.elegir ? tel.elegir(uris) : uris.find((u) => /Nexbeat/.test(tel.rutas.get(u) || u)) || null;
      if (!uri || !tel.docs.has(uri)) return lat(() => c.resolve({ cancelado: true }));
      self.persisted.add(uri);
      lat(() => c.resolve({ uri, contenido: tel.docs.get(uri), escribible: true }));
    }),
    bsLeer: wrap('bsLeer', (c) => {
      self.copia.bsLeidas++;
      if (!tel.blockStore) return lat(() => c.resolve({ disponible: false, error: 'sin servicios de Google' }));
      const entradas = {}; for (const [k, v] of tel.blockStore) if (k.startsWith('nexbeat_')) entradas[k] = v;
      lat(() => c.resolve({ disponible: true, entradas }));
    }),
    bsGuardar: wrap('bsGuardar', (c, a) => {
      if (!tel.blockStore) return lat(() => c.resolve({ ok: false, disponible: false }));
      const ent = a.entradas || {};
      for (const k of Object.keys(ent)) { if (Buffer.from(ent[k], 'base64').length > 4096) return c.reject('entrada ' + k + ' de más de 4096 B'); }
      if (Object.keys(ent).length > 16) return c.reject('más de 16 entradas');
      for (const k of Object.keys(ent)) if (k.startsWith('nexbeat_')) tel.blockStore.set(k, ent[k]);
      for (const k of a.borrar || []) tel.blockStore.delete(k);
      self.copia.bsGuardadas++;
      lat(() => c.resolve({ ok: true, nube: true, guardadas: Object.keys(ent).length }));
    }),
    bsBorrar: wrap('bsBorrar', (c) => {
      if (!tel.blockStore) return lat(() => c.resolve({ ok: false, disponible: false }));
      tel.blockStore.clear(); self.copia.bsBorradas++;
      lat(() => c.resolve({ ok: true }));
    }),
  };
}
module.exports = { copiaApi };
