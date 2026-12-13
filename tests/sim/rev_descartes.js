// B17b (13-12, causa medida): rev/3d92abe (puente con CAMBIOS de seguridad, empeoraba E-1) salió VERDE y quedó viva; B17 frenó toda otra
// revisión y nadie pudo borrarla (el proxy de las sesiones solo deja empujar a su rama; el modo auto niega borrar ramas ajenas) → la APK
// se atrasó > 4 h por una rama que nunca se iba a publicar. Raíz: «descartar» dependía de BORRAR la rama. Ahora el descarte es un HECHO
// escrito en el repo: la línea «DESCARTADA rev/<sha7>» en docs/APROBACIONES.md de NEXOCHAT (la escribe la revisora o quien descarta,
// commit [skip ci]). B17 no cuenta esa revisión y `publicar` la niega (no se publica lo descartado).
'use strict';
const RE = /\bDESCARTADA\s+rev\/([0-9a-f]{7})\b/g;
function descartadas(texto) {
  const out = new Set(); let m; RE.lastIndex = 0;
  while ((m = RE.exec(String(texto || '')))) out.add(m[1]);
  return out;
}
// Lee APROBACIONES de origin/NEXOCHAT con `sh` (el de subir.js). Sin archivo o sin red: conjunto vacío (B17 sigue como antes).
function descartadasRepo(sh) {
  try { return descartadas(sh('git show origin/NEXOCHAT:docs/APROBACIONES.md')); } catch (e) { return new Set(); }
}
module.exports = { descartadas, descartadasRepo };
