// Dueño 01-12: fuera del chat, todas las pantallas se podían ampliar con dos dedos «como si fueran imágenes».
// Causa: la <meta viewport> dejaba el zoom del WebView abierto (el chat no se ampliaba solo porque su lista tiene
// touch-action propio). Arreglo de raíz: la página entera no se amplía (maximum-scale=1, user-scalable=no); el zoom
// de fotos y de la llamada es nuestro (file_card.js, call_gestos.js, con touch-action:none) y no depende del WebView.
// Uso: node sinzoom.js
'use strict';
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.resolve(__dirname, '../../index.html'), 'utf8');
const m = html.match(/<meta\s+name="viewport"\s+content="([^"]*)"/i);
const c = m ? m[1].replace(/\s+/g, '') : '';
const r = {
  prueba: 'sinzoom',
  viewport: m ? m[1] : null,
  sin_zoom: /user-scalable=no/.test(c) && /maximum-scale=1(\.0)?(,|$)/.test(c),
  viewport_fit: /viewport-fit=cover/.test(c),
};
const ok = r.sin_zoom && r.viewport_fit;
r.resultado = ok ? 'OK' : 'FALLO';
console.log('SINZOOM ' + JSON.stringify(r));
process.exit(ok ? 0 : 1);
