// Réplica de plugins/nexo-ble/.../PluginCopia.kt (Fénix fase 3, 06-12): copia de la cuenta en el teléfono (selector de Android, SAF, con
// permiso persistente) y Google Block Store. Solo existe si el teléfono simulado trae opts.telefono (el ALMACENAMIENTO DEL TELÉFONO, que
// sobrevive a desinstalar la app): así un Kotlin anterior (las demás pruebas) no tiene estos métodos, como en el teléfono real.
//   opts.telefono = { docs: Map(uri → texto), blockStore: Map(nombre → base64) | null (sin servicios de Google),
//                     elegir: (docs) => uri | null   (lo que toca el usuario en «Abrir»; por defecto, la primera copia de Documentos/Nexbeat),
//                     crearCancela: bool }
// El permiso persistente es de ESTA instalación (this.persisted): una instalación nueva no lo tiene, como en Android.
'use strict';
function copiaApi(self, wrap) {
  const tel = self.opts.telefono;
  if (!tel) return {};
  self.persisted = self.persisted || new Set();
  self.copia = self.copia || { creadas: 0, abiertas: 0, escritas: 0, bsLeidas: 0, bsGuardadas: 0, bsBorradas: 0 };
  const lat = (fn) => setTimeout(fn, 30);
  return {
    copiaCrear: wrap('copiaCrear', (c, a) => {
      const contenido = a.contenido; if (!contenido) return c.reject('contenido vacío o demasiado grande');
      if (tel.crearCancela) return lat(() => c.resolve({ cancelado: true }));
      const base = 'content://com.android.externalstorage.documents/document/primary%3ADocuments%2FNexbeat%2F' + encodeURIComponent(String(a.nombre || 'Nexbeat-cuenta.nexbeat'));
      let uri = base, n = 1; while (tel.docs.has(uri)) uri = base + '%20(' + (n++) + ')'; // Android renombra si ya existe
      tel.docs.set(uri, contenido); self.persisted.add(uri); self.copia.creadas++;
      lat(() => c.resolve({ uri, ok: true, persistente: true }));
    }),
    copiaEscribir: wrap('copiaEscribir', (c, a) => {
      if (!self.persisted.has(a.uri)) return lat(() => c.resolve({ ok: false, perdido: true, error: 'sin permiso persistente' }));
      if (!tel.docs.has(a.uri)) return lat(() => c.resolve({ ok: false, perdido: true, error: 'perdido: el archivo ya no existe' }));
      tel.docs.set(a.uri, a.contenido); self.copia.escritas++;
      lat(() => c.resolve({ ok: true }));
    }),
    copiaLeer: wrap('copiaLeer', (c, a) => {
      if (!self.persisted.has(a.uri) || !tel.docs.has(a.uri)) return lat(() => c.resolve({ ok: false, perdido: true }));
      lat(() => c.resolve({ ok: true, contenido: tel.docs.get(a.uri) }));
    }),
    copiaAbrir: wrap('copiaAbrir', (c) => {
      self.copia.abiertas++;
      const uris = [...tel.docs.keys()];
      const uri = tel.elegir ? tel.elegir(uris) : uris.find((u) => /Nexbeat/.test(u)) || null;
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
