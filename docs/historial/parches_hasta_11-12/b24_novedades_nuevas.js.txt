// B24 (11-12, causa medida): `subir.js revisar` se niega si lo que se revisa cambia la app y el bloque <!-- APK --> de NOVEDADES.md
// es el MISMO que el de NEXOCHAT (= el de la APK ya publicada), o si un idioma pasa de 500 caracteres (tope de Google Play).
// PORQUÉ: las APK 3266, 3274 y 3278 (09/10-12) salieron con el MISMO bloque de novedades: el botón ↓ (3274) y «Conectando…» = círculo
// (3278) no tenían su línea y los usuarios leyeron lo de la 3266. Y el CI #3286 salió ROJO solo por NOVEDADES (588 > 500): ~35 min de CI y la APK
// 3288 una vuelta más tarde. Las dos cosas se ven aquí en milisegundos, antes de gastar una revisión.
// Mide igual que tests/sim/novedades.js (recorte por las marcas en su propia línea; largo del texto entre <tag>\n … \n</tag>).
'use strict';
const TOPE = 500;
const IDIOMAS = ['es-419', 'it-IT', 'en-US', 'pt-BR', 'fr-FR'];

function bloque(md) {
  if (typeof md !== 'string') return null;
  let f = false, hay = false; const out = [];
  for (const l of md.split('\n')) {
    if (l === '<!-- APK -->') { f = true; hay = true; continue; }
    if (l === '<!-- /APK -->') { f = false; continue; }
    if (f) out.push(l);
  }
  return hay ? out.join('\n').trim() : null;
}

// archivos: los que cambian respecto a NEXOCHAT · nuevo/base: NOVEDADES.md de HEAD y de NEXOCHAT · noEsApp: el de subir.js (B4)
function motivo(archivos, nuevo, base, noEsApp) {
  const app = (archivos || []).filter((f) => f !== 'NOVEDADES.md' && !noEsApp(f));
  const b = bloque(nuevo);
  if (b !== null) {
    for (const tag of IDIOMAS) {
      const m = b.match(new RegExp('<' + tag + '>\\n([\\s\\S]*?)\\n</' + tag + '>'));
      if (m && m[1].length > TOPE) return 'NOVEDADES (B24): ' + tag + ' tiene ' + m[1].length + ' caracteres (tope ' + TOPE + ' de Google Play; el CI saldría rojo). ' +
        'El bloque <!-- APK --> se REEMPLAZA con lo de esta APK (lo anterior va al historial), no se acumula.';
    }
  }
  if (!app.length) return null; // no toca la app: sale sin APK (B4), no necesita novedades nuevas
  if (b === null || !b) return 'NOVEDADES (B24): cambia la app (' + app.slice(0, 3).join(', ') + ') y NOVEDADES.md no tiene el bloque <!-- APK --> con texto.';
  if (b === bloque(base)) return 'NOVEDADES (B24): cambia la app (' + app.slice(0, 3).join(', ') + (app.length > 3 ? '…' : '') + ') pero el bloque <!-- APK --> es el MISMO ' +
    'de la APK ya publicada (NEXOCHAT). Reemplázalo con lo que trae esta APK (una línea por cambio, en español sencillo) y pasa el anterior al historial; ' +
    'si no se nota para el usuario: «Sin cambios visibles: mejora interna de …».';
  return null;
}

// sh: el de subir.js (corre en la carpeta del repo). Tras juntar NEXOCHAT en HEAD.
function revisar(sh, noEsApp) {
  let archivos, nuevo = null, base = null;
  try { archivos = sh('git diff --name-only origin/NEXOCHAT...HEAD').split('\n').filter(Boolean); } catch (e) { return null; }
  try { nuevo = sh('git show HEAD:NOVEDADES.md'); } catch (e) { /* sin archivo */ }
  try { base = sh('git show origin/NEXOCHAT:NOVEDADES.md'); } catch (e) { /* */ }
  return motivo(archivos, nuevo, base, noEsApp);
}

module.exports = { bloque, motivo, revisar, TOPE };
