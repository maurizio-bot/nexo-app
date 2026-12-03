/**
 * NEXO Fénix — utilidades sin estado (archivos, bytes, base64, hash), separadas de fenix.js para que no pase de 1000 líneas
 * (CI 3261, prueba tamano.js). fenix.js las importa tal cual.
 */
export function _medFile(id) { return 'nexo_fenix_d_' + String(id).replace(/[^A-Za-z0-9_-]/g, '_') + '.b64'; }
export function _nodeMedFile(owner, id) { return 'nexo_fenix_n_' + _nid(owner) + '_' + String(id).replace(/[^A-Za-z0-9_-]/g, '_') + '.b64'; }
export function _del(name) { var pl = _plugin(); if (pl && typeof pl.deleteFile === 'function') pl.deleteFile({ filename: name }).catch(function() {}); }

export function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
export function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
export function _isNx(nx) { return /^nx[0-9a-z]{8}$/.test(nx || ''); }
export function _subtle() { return window.crypto && window.crypto.subtle; }
export function _rand(n) { return window.crypto.getRandomValues(new Uint8Array(n)); }
export function _hex(b) { return Array.prototype.map.call(b, function(x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
export function _unhex(h) { var o = new Uint8Array(h.length / 2); for (var i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; }
export function _b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
export function _unb64(b) { var s = atob(b), o = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
export function _utf8(s) { return new TextEncoder().encode(s); }
export function _jsonB64(o) { return _b64(_utf8(JSON.stringify(o))); }
export function _b64Json(b) { return JSON.parse(new TextDecoder().decode(_unb64(b))); }
export function _sha(str) { return _subtle().digest('SHA-256', _utf8(str)).then(function(h) { return _hex(new Uint8Array(h)); }); }
export function _aad(owner, ep) { return _utf8('NEXO-FENIX|v1|' + _nid(owner) + '|' + ep); }
export function _load(name) {
  var pl = _plugin();
  if (!pl || typeof pl.loadFromFile !== 'function') return Promise.resolve(null);
  return pl.loadFromFile({ filename: name }).then(function(r) { return (r && r.exists && r.content) ? r.content : null; }).catch(function() { return null; });
}
export function _save(name, content) {
  var pl = _plugin();
  if (!pl || typeof pl.saveToFile !== 'function') return Promise.resolve();
  return pl.saveToFile({ filename: name, content: content }).catch(function() {});
}
