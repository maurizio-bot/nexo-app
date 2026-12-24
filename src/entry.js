/**
 * src/entry.js — arranque (06-12, idiomas nuevos): primero los textos del idioma del teléfono (un trozo aparte por idioma, i18n.js
 * loadLang) y DESPUÉS la app entera (main.js). Así todo lo que pide un texto al cargarse ya lo tiene en su idioma. Si el trozo no
 * carga, la app arranca igual con el respaldo en español (nunca se queda en blanco).
 */
import { ensureLang } from './ui/i18n.js';
import { vigilaArranque, arranquePaso, arranqueFalla } from './ui/arranque_red.js'; // F-156

var _go = false;
function arrancar() { if (_go) return; _go = true; arranquePaso('idioma'); import(/* webpackChunkName: "app" */ './main.js').catch(function(e) { console.error('[ARRANQUE] El código de la app no cargó: ' + (e && e.message)); arranqueFalla('código', e); }); } // i18n-ok: registro
vigilaArranque();
// Tope: si el idioma tardara (no debería: va dentro de la APK), no se espera más de 4 s
setTimeout(arrancar, 4000);
ensureLang().then(arrancar, arrancar);
