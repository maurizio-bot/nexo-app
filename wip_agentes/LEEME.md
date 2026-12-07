# Trabajo a medias de agentes (07-12, sesión «Pendientes y errores») — NO es código de la app
Se guardó aquí para no perderlo al cerrar el contenedor. Aplicar en una rama con `git am wip_agentes/<x>.patch` sobre la base indicada,
revisar, probar y BORRAR esta carpeta antes de subir a NEXOCHAT.
- `pulpito.patch` (base 87ee2aa): quitar «Reintentar» → reintento automático + pulpito del tamaño de las ✓✓ (girando / quieto con ojos ✕).
  A medias: había confirmado la prueba roja antes; faltaba revisar pruebas vecinas (net/bandeja/bandejafoto/cola3038) y las capturas.
  Pendiente de la última precisión del dueño: SOLO 2 estados, posición normal (nunca estirado) con ojos ✕ al fallar.
- `puntito-ajustes.patch` (base adc9f0c): puntito rojo también dentro de Ajustes. A medias: faltaban las pruebas de Ajustes de ci.js.
- `sincronia-s2s3.patch` (base 55fe12c): S2 archivos 1 a 1 y S3 chats de grupo con el comparador de S1. Commit hecho; faltaba la
  contraprueba con la base y las pruebas de sincronía existentes.
