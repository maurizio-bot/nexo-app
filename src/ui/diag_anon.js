// DECISIÓN 1 del dueño (01-12, PLAY_FICHA/SEGURIDAD_DE_LOS_DATOS.md): en la versión de TIENDA el diagnóstico que sale del teléfono no
// lleva NADA de los contactos ni de los grupos: ni sus nombres ni sus Nexbeat ID (ni la cola «…1234»). Cada uno sale como
// «contacto-A», «contacto-B»… y «grupo-A»… (el mismo alias dentro de un diagnóstico, para poder seguir un fallo). Solo queda MI ID
// (el texto de la pregunta lo dice: para poder borrar estos datos si lo pide). PORQUÉ en un solo sitio, al salir, y no en cada línea:
// así es verdad aunque mañana una línea nueva del registro ponga un nombre o un ID (las APK de GitHub conservan nombres, 15-11).
// PURA: sin vault ni DOM; quien llama pasa los contactos y los grupos.
// Dueño 13-12 (nexo-private docs/PLAN_DIAGNOSTICO_2026-12-13.md §6): las APK de GitHub también salen anonimizadas, pero con los 4
// últimos del ID (modo 'cola': «…1234» contactos, «g…9012» grupos; sin nombres) para seguir un fallo entre diagnósticos; la relación
// nombre↔ID completa vive solo en nexo-private. Las MAC salen tapadas en las dos versiones (quedan los 2 últimos bytes).
// S6 (E-6 de la prueba destructiva 3341: el PoC sacaba IDs en MAYÚSCULAS, MAC con guiones o sin separador, IP, correo, teléfono,
// msg_<hora>, primer nombre y nombres sin acentos o saneados). Causa raíz: la red de salida tapaba solo las formas que se habían
// visto; ahora tapa CLASES (sin distinguir mayúsculas, cualquier separador) y los registros ya no escriben nombres de quien no es
// contacto (anonimizar en el origen). Igual que el «scrubber» de Signal: limpiar donde se escribe y además una sola red al salir.
// Lo que el dueño necesita sobrevive (revisora, cond. 1): horas (epoch ms y HH:MM:SS), duraciones, RSSI, conteos, sha cortos.
var HX = '[0-9a-f]{2}';
var MAC = new RegExp('(?<![0-9a-z])(?:' + HX + '[:-]){4}(' + HX + ')[:-](' + HX + ')(?![0-9a-z:-])', 'gi');
var MAC_JUNTA = /(?<![0-9a-z])[0-9a-f]{8}([0-9a-f]{2})([0-9a-f]{2})(?![0-9a-z])/gi;      // 4c5d6e7f8091 (12 hex seguidos)
var MAC_PARCIAL = new RegExp('(?<![0-9a-z:-])(?:' + HX + '-){3,4}' + HX + '(?![0-9a-z:-])', 'gi'); // 4C-5D-6E-7F (trozos con guiones)
var NX = /(?<![0-9a-z])nx[0-9a-z]{8}(?![0-9a-z])/gi, GR = /(?<![0-9a-z])gr[0-9a-z]{8}(?![0-9a-z])/gi;
var IP4 = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g;
// IPv6: con «::» (abreviada) o con 7 «:» (llena); una hora HH:MM:SS no tiene ninguna de las dos
var IP6 = /(?<![0-9a-z:])(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}(?![0-9a-z:])/gi;
var CORREO = /[0-9a-z._%+-]+@[0-9a-z-]+(?:\.[0-9a-z-]+)+/gi;
var TEL_E164 = /\+\d(?:[ -]?\d){7,14}(?!\d)/g;                                              // +525512345678 / +52 55 1234 5678
var TEL_SEP = /(?<![\d.,:+-])\d{2,4}[ -]\d{3,4}[ -]\d{4}(?![\d.,:])/g;                      // 55 1234 5678 / 55-1234-5678
// S6 CAMBIOS (revisora 06:35, a): con lada entre paréntesis «(55) 1234-5678» y con puntos «55.1234.5678» (3 grupos: no es un decimal)
var TEL_PAR = /\(\d{2,4}\)[ -]?\d{3,4}[ .-]?\d{4}(?![\d.,:])/g;
var TEL_PUNTO = /(?<![\d.,:+-])\d{2,4}\.\d{3,4}\.\d{4}(?![\d.,:])/g;
var MSG = /msg_\d{13}(?:_[0-9a-z]+)?/gi;                                                   // msg_<hora en ms>: liga mensajes entre diagnósticos
function _alias(i) { var s = ''; i++; while (i > 0) { var r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; }
function _esc(x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
// Cada letra con y sin acento (y la ñ con la n): «José Pérez» también encuentra «JOSE PEREZ» y «jose_perez»
var VAR = { a: 'aáàäâã', e: 'eéèëê', i: 'iíìïî', o: 'oóòöôõ', u: 'uúùüû', n: 'nñ', c: 'cç' };
function _base(ch) { return ch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
function _patron(nm) {
  return nm.split(/[\s_.-]+/).filter(Boolean).map(function(w) {
    return Array.from(w).map(function(ch) { var b = _base(ch); return VAR[b] ? '[' + VAR[b] + ']' : _esc(ch); }).join('');
  }).join('[\\s_.-]+');
}

// opts: { me: 'nx…', contactos: [{ nx, name }], grupos: [{ gr, name }], modo: 'alias' (tienda, por omisión) | 'cola' (GitHub) }
export function anonimizarDiag(text, opts) {
  text = String(text == null ? '' : text); opts = opts || {};
  var me = String(opts.me || '').toLowerCase(), mapa = {}, n = { c: 0, g: 0, m: 0 }, cola = opts.modo === 'cola', msgs = {};
  // 0) direcciones: MAC (quedan los 2 últimos bytes), IP, correo, teléfono; antes que los IDs (una MAC junta no es un ID)
  text = text.replace(MAC, function(m, a, b) { return 'XX:XX:XX:XX:' + a.toLowerCase() + ':' + b.toLowerCase(); })
    .replace(MAC_JUNTA, function(m, a, b) { return /[a-f]/i.test(m) && /\d/.test(m) ? 'XX:XX:XX:XX:' + a.toLowerCase() + ':' + b.toLowerCase() : m; })
    .replace(MAC_PARCIAL, 'XX-XX') // i18n-ok: diagnóstico
    .replace(CORREO, 'correo-oculto').replace(IP4, 'IP-oculta') // i18n-ok: diagnóstico
    .replace(IP6, function(m) { return (m.indexOf('::') >= 0 || (m.match(/:/g) || []).length >= 7) && /[0-9a-f]/i.test(m) ? 'IP-oculta' : m; }) // i18n-ok
    .replace(TEL_E164, 'tel-oculto').replace(TEL_PAR, 'tel-oculto').replace(TEL_PUNTO, 'tel-oculto').replace(TEL_SEP, 'tel-oculto') // i18n-ok: diagnóstico
    .replace(MSG, function(m) { var k = m.toLowerCase(); if (!msgs[k]) msgs[k] = 'msg-' + _alias(n.m++); return msgs[k]; });
  function al(id) {
    id = id.toLowerCase();
    if (!mapa[id]) mapa[id] = cola ? (/^gr/.test(id) ? 'g…' : '…') + id.slice(-4) : /^gr/.test(id) ? 'grupo-' + _alias(n.g++) : 'contacto-' + _alias(n.c++);
    return mapa[id];
  }
  var nombres = [];
  (opts.contactos || []).forEach(function(c) { var id = String(c && c.nx || '').toLowerCase(); if (/^nx[0-9a-z]{8}$/.test(id) && id !== me) { al(id); if (c.name) nombres.push([String(c.name), id]); } });
  (opts.grupos || []).forEach(function(g) { var id = String(g && g.gr || '').toLowerCase(); if (/^gr[0-9a-z]{8}$/.test(id)) { al(id); if (g.name) nombres.push([String(g.name), id]); } });
  // 1) IDs completos, sin distinguir mayúsculas (todos menos el mío: también los de quien no es contacto)
  text = text.replace(NX, function(id) { return id.toLowerCase() === me ? id : al(id); }).replace(GR, function(id) { return al(id); });
  // 2) colas «…1234» de contactos y grupos conocidos
  if (!cola) Object.keys(mapa).forEach(function(id) { if (id === me) return; text = text.split('…' + id.slice(-4)).join(mapa[id]); });
  //    S6 CAMBIOS (revisora 06:30, c): en modo alias, la cola de quien NO es contacto ni grupo conocido (diag_v2 ctc: ENL±/MSG/CAMB/ANOM)
  //    tampoco sale tal cual: su propio alias, el mismo para la misma cola; la mía se queda
  if (!cola) { var colas = {}; text = text.replace(/…([0-9a-z]{4})(?![0-9a-z])/gi, function(m, c) { c = c.toLowerCase(); if (me && me.slice(-4) === c) return m; if (!colas[c]) colas[c] = 'contacto-' + _alias(n.c++); return colas[c]; }); }
  // 3) nombres: enteros (los largos primero), luego su recorte a 24 y su primer nombre (≥ 3 letras); palabra entera, sin distinguir
  //    mayúsculas ni acentos, con espacio, «_», «.» o «-» entre palabras
  var pats = [];
  nombres.forEach(function(p) {
    // S6 CAMBIOS (revisora 06:30, e; diagnóstico 3457: «312,g…ldhs KB/s»): un nombre sin ninguna letra («5», «07») no se distingue de
    // una cifra: no se busca (taparía números); y ningún nombre se toma pegado a una cifra con «,» «.» o «:» (decimales, horas)
    var nm = p[0].replace(/\s+/g, ' ').trim(); if (!nm || !/\p{L}/u.test(nm)) return;
    pats.push([nm, p[1]]);
    if (nm.length > 24) pats.push([nm.slice(0, 24), p[1]]); // el diagnóstico recorta los nombres a 24 (diag_state _nameOf)
    var pri = nm.split(' ')[0]; if (pri !== nm && Array.from(pri).length >= 3) pats.push([pri, p[1]]);
  });
  pats.sort(function(a, b) { return b[0].length - a[0].length; }).forEach(function(p) {
    var re; try { re = new RegExp('(^|[^\\p{L}\\p{N}])(?<!\\p{N}[.,:])' + _patron(p[0]) + '(?=$|[^\\p{L}\\p{N}])(?![.,:]\\p{N})', 'giu'); } catch (e) { return; }
    text = text.replace(re, function(m, pre) { return pre + mapa[p[1]]; });
  });
  return text;
}
