// B27 (dueño 11-12: «esa APK no lleva nada de la aplicación… no tenía que salir»). Causa medida: el paquete de la APK 3302 (rev/e17ec25)
// solo traía herramientas (.claude/settings.json, tests/sim/gancho_*), documentos, .gitignore y el historial de NOVEDADES.md; el
// `noEsApp` de subir.js contaba .gitignore y NOVEDADES.md como app → revisión de ~40 min en rev/* y una APK sin cambios de la app.
// Aquí vive la regla única de «qué entra en la APK» (subir.js revisar/publicar, novedades_nuevas.js, docs_al_dia.js).
// Lo dudoso (scripts/, infra/, push-sender/, otros archivos de la raíz) sigue contando como app: mejor una APK de más que una de menos.
'use strict';
// NOVEDADES.md: solo es la nota del lanzamiento (build-apk.yml la copia a la release); B24 exige su bloque nuevo cuando SÍ cambia la app.
const RAIZ_NO_APP = /^(\.gitignore|\.gitattributes|\.editorconfig|NOVEDADES\.md)$/;
const noEsApp = (f) => /^(tests|docs|tools|\.github|\.claude)\//.test(f) || /\.md$/i.test(f) || RAIZ_NO_APP.test(f);
const tocaApp = (archivos) => (archivos || []).filter(Boolean).some((f) => !noEsApp(f));
module.exports = { noEsApp, tocaApp };
