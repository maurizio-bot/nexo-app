// DECISIÓN 1 del dueño (01-12, PLAY_FICHA/SEGURIDAD_DE_LOS_DATOS.md): en la versión de TIENDA el diagnóstico que sale del teléfono no
// lleva NADA de los contactos ni de los grupos: ni sus nombres ni sus Nexbeat ID (ni la cola «…1234»). Cada uno sale como
// «contacto-A», «contacto-B»… y «grupo-A»… (el mismo alias dentro de un diagnóstico, para poder seguir un fallo). Solo queda MI ID
// (el texto de la pregunta lo dice: para poder borrar estos datos si lo pide). PORQUÉ en un solo sitio, al salir, y no en cada línea:
// así es verdad aunque mañana una línea nueva del registro ponga un nombre o un ID (las APK de GitHub conservan nombres, 15-11).
// PURA: sin vault ni DOM; quien llama pasa los contactos y los grupos.
var NX = /nx[0-9a-z]{8}/g, GR = /gr[0-9a-z]{8}/g;
function _alias(i) { var s = ''; i++; while (i > 0) { var r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; }
function _esc(x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// opts: { me: 'nx…', contactos: [{ nx, name }], grupos: [{ gr, name }] } → texto sin datos de terceros
export function anonimizarDiag(text, opts) {
  text = String(text == null ? '' : text); opts = opts || {};
  var me = String(opts.me || '').toLowerCase(), mapa = {}, n = { c: 0, g: 0 };
  function al(id) {
    id = id.toLowerCase();
    if (!mapa[id]) mapa[id] = /^gr/.test(id) ? 'grupo-' + _alias(n.g++) : 'contacto-' + _alias(n.c++);
    return mapa[id];
  }
  var nombres = [];
  (opts.contactos || []).forEach(function(c) { var id = String(c && c.nx || '').toLowerCase(); if (/^nx[0-9a-z]{8}$/.test(id) && id !== me) { al(id); if (c.name) nombres.push([String(c.name), id]); } });
  (opts.grupos || []).forEach(function(g) { var id = String(g && g.gr || '').toLowerCase(); if (/^gr[0-9a-z]{8}$/.test(id)) { al(id); if (g.name) nombres.push([String(g.name), id]); } });
  // 1) IDs completos (todos menos el mío: también los de quien no es contacto)
  text = text.replace(NX, function(id) { return id.toLowerCase() === me ? id : al(id); }).replace(GR, function(id) { return al(id); });
  // 2) colas «…1234» de contactos y grupos conocidos
  Object.keys(mapa).forEach(function(id) { if (id === me) return; text = text.split('…' + id.slice(-4)).join(mapa[id]); });
  // 3) nombres (los largos primero; palabra entera, sin distinguir mayúsculas)
  nombres.sort(function(a, b) { return b[0].length - a[0].length; }).forEach(function(p) {
    var nm = p[0].replace(/\s+/g, ' ').trim(); if (!nm) return;
    var re; try { re = new RegExp('(^|[^\\p{L}\\p{N}])' + _esc(nm) + '(?=$|[^\\p{L}\\p{N}])', 'giu'); } catch (e) { return; }
    text = text.replace(re, function(m, pre) { return pre + mapa[p[1]]; });
    var corto = nm.slice(0, 24); // el diagnóstico recorta los nombres a 24 (diag_state _nameOf)
    if (corto !== nm) { try { text = text.replace(new RegExp('(^|[^\\p{L}\\p{N}])' + _esc(corto), 'giu'), function(m, pre) { return pre + mapa[p[1]]; }); } catch (e) {} }
  });
  return text;
}
