// Candado (revisora 12-12, diag_escaneo_agregar_12-12.md): a la libreta de contactos SOLO se entra por los caminos de aceptar (7A, dueño
// 23-11: nadie se agrega solo). Dos huecos lo saltaban (main_chats.js con un mensaje de GRUPO y ble_receive.js con un paquete de
// CONTROL) y un ex-contacto volvía con nombre genérico y salía de «Agregar». Cada llamada que crea contacto debe estar en esta lista;
// una nueva hace fallar esta prueba: si es un camino de aceptar, se añade aquí con su porqué.
// Uso: node candadolibreta.js
'use strict';
const fs = require('fs');
const path = require('path');
const SRC = path.resolve(__dirname, '../../src');
const PERMITIDOS = {
  'ui/ble_near_req.js': 2, // _nearAddContact: aceptar a un cercano (Agregar / solicitud aceptada)
  'ui/ble_helpers.js': 1, // _vaultGetOrCreateContact: el envoltorio
  'ui/ble_receive.js': 1, // solo si YA es contacto (completa su ficha)
  'main_chats.js': 1, // solo 1:1 (ya pasó Solicitudes) o si YA es contacto
};
const RE = /(?:\b_addBLEContact|\b_?vaultGetOrCreateContact)\(/g;
const vistos = {};
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) { walk(p); continue; }
    if (!/\.js$/.test(f)) continue;
    const rel = path.relative(SRC, p).split(path.sep).join('/');
    fs.readFileSync(p, 'utf8').split('\n').forEach((l) => {
      if (/^\s*\/\//.test(l) || /\bfunction\s+_?(addBLEContact|vaultGetOrCreateContact|_addBLEContact|_vaultGetOrCreateContact)\b/.test(l) || /^\s*import\b/.test(l)) return;
      const n = (l.replace(/\/\/.*$/, '').match(RE) || []).length;
      if (n) vistos[rel] = (vistos[rel] || 0) + n;
    });
  }
})(SRC);
const fuera = Object.keys(vistos).filter((f) => vistos[f] > (PERMITIDOS[f] || 0)).map((f) => f + ' ×' + vistos[f]);
const r = { prueba: 'candadolibreta', vistos, fuera, resultado: fuera.length ? 'FALLO' : 'OK' };
console.log('CANDADOLIBRETA ' + JSON.stringify(r));
process.exit(fuera.length ? 1 : 0);
