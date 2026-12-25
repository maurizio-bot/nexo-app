// Dueño 01-12: «la guía no cambia de idioma». Causa: los textos de la guía de bienvenida (welcome_*), la portada y los primeros
// pasos (pri_*), «Más sobre Nexbeat» (about_*) y «Agregar» se habían puesto en español en las tablas de it/en/pt/fr (se aplicó a la app
// la regla «solo español» del 17-11, que era para NOVEDADES). Esta prueba: en esas pantallas ningún texto con palabras queda igual al
// español en otro idioma (salvo nombres: Nexbeat). Uso: node guiaidioma.js
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
(async () => {
  const dir = path.resolve(__dirname, '../../src/ui/i18n');
  const load = async (l) => Object.assign({}, (await import(pathToFileURL(path.join(dir, l + '.js')))).default, (await import(pathToFileURL(path.join(dir, l + '_b.js')))).default, (await import(pathToFileURL(path.join(dir, l + '_c.js')))).default);
  const es = await load('es');
  const PANT = /^(welcome_|pri_|about_|add_near_|invite_title2|invite_more2|invite_sub2|add_by_id2|ph_addid2|chat_reply$|chat_day_)/;
  const keys = Object.keys(es).filter((k) => PANT.test(k) && /[a-záéíóúñ]{3}/i.test(es[k].replace(/<[^>]+>|Nexbeat/g, '')));
  // palabras que son iguales de verdad en ese idioma
  const IGUAL = { it: ['welcome_x_hop'], pt: ['welcome_x_hop', 'welcome_sg_title', 'chat_reply'] };
  const r = { prueba: 'guiaidioma', claves: keys.length, en_espanol: {} };
  for (const l of ['it', 'en', 'pt', 'fr']) {
    const T = await load(l);
    const same = keys.filter((k) => T[k] === es[k] && !(IGUAL[l] || []).includes(k));
    if (same.length) r.en_espanol[l] = same.slice(0, 6);
  }
  const ok = keys.length > 100 && !Object.keys(r.en_espanol).length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GUIAIDIOMA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GUIAIDIOMA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
