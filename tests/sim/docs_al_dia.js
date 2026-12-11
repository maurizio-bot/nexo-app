// B26 (11-12, dueño: «que quede como regla que en cuanto sale una APK verde se actualicen los documentos»). docs/REVISION.md Paso 4.3.
// PORQUÉ (medido): la regla estaba escrita sin gancho y no se cumplía. La 3285 tardó ~30 min en llegar al TRASPASO; la 3290 (P6) no
// estaba en ningún documento al salir verde; el historial de docs/PROGRESO.md está parado desde la base 2882.
//   1. Pasados 15 min de la última APK verde N, si TRASPASO.md de NEXOCHAT no la nombra («APK N» o «nightly-N»): gancho_stop frena el
//      cierre del turno y `subir.js revisar` se niega. Se arregla con un commit [skip ci] directo a NEXOCHAT (TRASPASO + AREAS).
//   2. `subir.js revisar` con la app cambiada se niega si el NOVEDADES.md de HEAD no tiene «### APK N» (B2: el bloque de la APK publicada
//      pasa al historial en el paquete siguiente; encaja con B24, novedades_nuevas.js).
// Puro: sin red ni git salvo en revisar(sh, …). Sin dato de APK o sin poder leer TRASPASO no frena (nunca atrapa a la sesión).
'use strict';
const TOPE_MIN = 15;

const numero = (tag) => { const m = /(\d+)\s*$/.exec(String(tag || '')); return m ? m[1] : null; };
const nombra = (txt, n) => new RegExp('(?:APK|nightly-)\\s*' + n + '(?!\\d)').test(String(txt || ''));

// apk: { tag: 'nightly-N', at: ms } (la misma fuente que el reloj B9) · traspaso: texto de origin/NEXOCHAT:TRASPASO.md (null = no se pudo leer)
// areas (opcional, revisora 11-12, dueño: «documentos actualizados siempre, con candado»): texto de origin/NEXOCHAT:docs/AREAS.md.
// Medido 11-12: el TRASPASO nombraba la 3297 pero AREAS seguía con lo de la 3266 (↓, círculo, hora, (a)3, (b)8, (b)9 como «Falta»).
function motivoAreas(apk, areas, ahora) {
  const n = apk && numero(apk.tag);
  if (!n || !apk.at || areas === null || areas === undefined) return null;
  const min = Math.round((ahora - apk.at) / 60000);
  if (min <= TOPE_MIN || nombra(areas, n)) return null;
  return 'Documentos (B26): la APK ' + n + ' salió verde hace ' + min + ' min y docs/AREAS.md de NEXOCHAT no la nombra. Commit [skip ci] ' +
    'directo a NEXOCHAT: lo que trae pasa a «En prueba (APK …)» con su número, se borra de «Orden de trabajo»/«Falta» y se ajusta docs/PLAN_TOP3.md.';
}

function motivoTraspaso(apk, traspaso, ahora, areas) {
  const n = apk && numero(apk.tag);
  if (!n || !apk.at || traspaso === null || traspaso === undefined) return null;
  const min = Math.round((ahora - apk.at) / 60000);
  if (min <= TOPE_MIN) return null;
  if (nombra(traspaso, n)) return motivoAreas(apk, areas, ahora);
  return 'Documentos (B26, docs/REVISION.md Paso 4.3): la APK ' + n + ' salió verde hace ' + min + ' min y el TRASPASO de NEXOCHAT no la nombra. ' +
    'Antes de cualquier otra cosa: commit [skip ci] directo a NEXOCHAT con TRASPASO (Ahora: «APK ' + n + ' publicada y verde»; lo publicado fuera ' +
    'de la Cola) y AREAS (el paquete ✅ con la ' + n + '). NOVEDADES: «### APK ' + n + '» al historial va con el paquete siguiente (B2).';
}

// archivos: los que cambian respecto a NEXOCHAT · novedades: NOVEDADES.md de HEAD · noEsApp: el de subir.js (B4)
function motivoNovedades(archivos, novedades, apk, noEsApp) {
  const n = apk && numero(apk.tag);
  if (!n || novedades === null || novedades === undefined) return null;
  const app = (archivos || []).filter((f) => f !== 'NOVEDADES.md' && !noEsApp(f));
  if (!app.length) return null; // sale sin APK (B4): no toca el historial
  if (new RegExp('^### APK ' + n + '(?!\\d)', 'm').test(novedades)) return null;
  return 'NOVEDADES (B26): cambia la app (' + app.slice(0, 3).join(', ') + (app.length > 3 ? '…' : '') + ') y NOVEDADES.md no tiene «### APK ' + n + '». ' +
    'El bloque de la APK publicada pasa al historial con su número en este paquete (B2), y el bloque <!-- APK --> lleva lo nuevo (B24).';
}

// sh: el de subir.js (en la carpeta del repo, tras juntar NEXOCHAT en HEAD) · apk: la de gancho_stop.ultimaAPK
function revisar(sh, noEsApp, apk, ahora) {
  if (!apk) return null;
  let traspaso = null, areas = null, archivos = [], novedades = null;
  try { traspaso = sh('git show origin/NEXOCHAT:TRASPASO.md'); } catch (e) { /* */ }
  try { areas = sh('git show origin/NEXOCHAT:docs/AREAS.md'); } catch (e) { /* */ }
  const m = motivoTraspaso(apk, traspaso, ahora || Date.now(), areas);
  if (m) return m;
  try { archivos = sh('git diff --name-only origin/NEXOCHAT...HEAD').split('\n').filter(Boolean); } catch (e) { return null; }
  try { novedades = sh('git show HEAD:NOVEDADES.md'); } catch (e) { /* */ }
  return motivoNovedades(archivos, novedades, apk, noEsApp);
}

module.exports = { numero, nombra, motivoTraspaso, motivoAreas, motivoNovedades, revisar, TOPE_MIN };
