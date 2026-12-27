// Dueño 27-12: la segunda copia de una foto (blob_mailbox.js, _detrasSube) va detrás del aviso. Lo que falta se apunta aquí, en el disco del
// teléfono (cifrado en reposo), y si NEXO se cierra a medias o ningún otro relé la guarda, sale al volver internet; con el ✓✓ se borra.
//   nexo_segunda.json              { archivo: { h: huella, e: caduca (s), n: tandas, p: [[trozo, a qué relé, quién ya lo tiene]] } }
//   nexo_segunda_<huella>_<n>.json [[trozo, el evento ya firmado]]: lo mismo que está en el relé, cifrado; aquí nunca va la clave
import { stageDetrasSigue, stageDetrasViva, DETRAS_TANDA } from '../net/blob_mailbox.js';

var FILE = 'nexo_segunda.json';
export var SEGUNDA_MAX = 1000; // trozos de 40 KB apuntados a la vez (unos 55 MB); los demás salen como antes, mientras NEXO siga abierto
function _pl() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _de(bi) { bi = bi || {}; return bi._segunda || (bi._segunda = { m: null, cola: Promise.resolve() }); }
function _tanda(h, n) { return 'nexo_segunda_' + h + '_' + n + '.json'; }
function _abre(name) { return Promise.resolve(_pl().loadFromFile({ filename: name })).then(function(r) { try { return r && r.exists && r.content ? JSON.parse(r.content) : null; } catch (e) { return null; } }); }
function _guarda(name, o) { return Promise.resolve(_pl().saveToFile({ filename: name, content: JSON.stringify(o) })); }
function _lee(d) { // una vez; mientras no se pueda leer, no se escribe encima
  if (d.m) return Promise.resolve(d.m);
  var pl = _pl();
  if (!pl || typeof pl.loadFromFile !== 'function' || typeof pl.saveToFile !== 'function' || typeof pl.deleteFile !== 'function') return Promise.reject(new Error('sin disco'));
  return _abre(FILE).then(function(o) { return (d.m = o && typeof o === 'object' && !Array.isArray(o) ? o : {}); });
}
// Un cambio detrás de otro. fn(m): false = nada que guardar. → true si quedó guardado
function _cambia(bi, fn) {
  var d = _de(bi);
  return (d.cola = d.cola.then(function() { return _lee(d); }).then(function(m) {
    return Promise.resolve(fn(m)).then(function(x) { return x === false ? false : _guarda(FILE, m).then(function() { return true; }); });
  }).catch(function(e) { if (_pl()) console.warn('[BLOB] Segunda copia sin apuntar: ' + ((e && e.message) || e)); return false; })); // i18n-ok: registro
}
function _borra(e) { for (var n = 0, l = []; n < (e.n || 0); n++) l.push(Promise.resolve(_pl().deleteFile({ filename: _tanda(e.h, n) })).catch(function() {})); return Promise.all(l); }

/** Lo que blob_mailbox necesita para apuntar la segunda copia de un archivo. */
export function segundaDisco(bi) {
  return {
    empieza: function(key, h, exp, plan) {
      return _cambia(bi, function(m) {
        var total = Object.keys(m).reduce(function(a, k) { return a + (k === key ? 0 : m[k].p.length); }, 0), vieja = m[key];
        if (total + plan.length > SEGUNDA_MAX) return false;
        m[key] = { h: h, e: exp, n: Math.ceil(plan.length / DETRAS_TANDA), p: plan };
        return vieja && vieja.h !== h ? _borra(vieja) : null;
      });
    },
    // la tanda va por la misma cola: si el ✓✓ llegó antes, no se escribe (nadie la borraría)
    tanda: function(key, n, l) { var si = false; return _cambia(bi, function(m) { var e = m[key]; return e ? _guarda(_tanda(e.h, n), l).then(function() { si = true; return false; }) : false; }).then(function() { return si; }); },
    hecho: function(key, i) { return _cambia(bi, function(m) { var e = m[key]; if (!e) return false; e.p = e.p.filter(function(x) { return x[0] !== i; }); }); },
    quita: function(key) { return _cambia(bi, function(m) { var e = m[key]; if (!e) return false; delete m[key]; return _borra(e); }); }
  };
}

/** Volvió internet (o se abrió la app): sale lo que quedó, salvo lo que ya llegó, caducó o está saliendo. */
export function segundaVuelve(bi, opts) {
  var d = _de(bi), D = segundaDisco(bi), ack = bi.ackSystem;
  if (!ack || typeof ack._blobRecord !== 'function') return Promise.resolve();
  if (d.vuelve) return d.vuelve;
  return (d.vuelve = d.cola.then(function() { return _lee(d); }).then(function(m) {
    return Promise.all(Object.keys(m).map(function(key) {
      var e = m[key], rec = ack._blobRecord(key), ids = {};
      if (stageDetrasViva(key)) return null; // está saliendo ahora
      if (!e || !Array.isArray(e.p) || !(e.e > Date.now() / 1000)) return D.quita(key);
      if (!rec || !rec.ptr) return D.quita(key); // ya les llegó a todos
      if (String(rec.ptr.hash).slice(0, 16) !== e.h) return D.quita(key); // se subió de nuevo
      rec.ptr.chunks.forEach(function(c) { ids[c.i] = c.id; });
      var viva = { n: -1, p: null }, tandas = {};
      for (var n = 0; n < e.n; n++) tandas[n] = 1;
      var ev = async function(i) { // de tanda en tanda: solo una en memoria
        for (var k of [viva.n].concat(Object.keys(tandas).map(Number))) {
          if (k < 0) continue;
          if (viva.n !== k) viva = { n: k, p: await _abre(_tanda(e.h, k)) };
          var x = Array.isArray(viva.p) && viva.p.filter(function(y) { return y && y[0] === i; })[0];
          if (x) return x[1];
        }
        return null;
      };
      var va = stageDetrasSigue(bi.net, key, e.p.map(function(x) { return { i: x[0], u: x[1], tiene: x[2] }; }), ids, ev, Object.assign({ disco: D }, opts));
      if (va) console.log('[BLOB] ' + key + ': sigo con la segunda copia que quedó a medias (' + e.p.length + ' trozos)'); // i18n-ok: registro
      return va || null;
    }));
  }).catch(function() {}).then(function() { d.vuelve = null; }));
}
