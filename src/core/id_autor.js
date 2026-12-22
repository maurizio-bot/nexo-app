// SEG-M5b (22-12): el id de un mensaje lo elige quien lo manda, así que solo dice algo junto con su autor. Aquí, la clave «autor + id» de lo ya
// recibido y el id de aquí del que llega a un chat donde ese id ya es de otro (id.nx…): por el cable y para su autor sigue siendo el suyo.
var SUF = /\.nx[0-9a-z]{8}$/;
function _nx(x) { return String(x || '').toLowerCase().trim(); }
/** El id con que viaja. */
export function idCable(id) { return String(id == null ? '' : id).replace(SUF, ''); }
/** ¿Tiene la forma de un id de aquí? Del cable no se acepta. */
export function idDeAqui(id) { return SUF.test(String(id)); }
/** Clave de «ya recibido»: de quién y qué id. */
export function rxClave(autor, id) { return _nx(autor) + '|' + idCable(id); }
function _mid(m) { return m.msgId || m.messageId || m.id; }
function _de(m) { return _nx(m.senderNexoId || m.sender || m.from); }
/** El mensaje [m] que llega choca con [v], que tiene su id y lo escribió otro (yo, o en un grupo otro miembro): su id de aquí. Si no, ''. */
export function idChoca(v, m, enGrupo) {
  if (!v || !m || m._own || m.hist) return '';
  var a = _de(m), b = _de(v);
  if (!/^nx[0-9a-z]{8}$/.test(a) || !(v._own || (enGrupo && b && a !== b))) return '';
  return idCable(_mid(m)) + '.' + a;
}
/** Dónde está en la lista el mensaje [id] que escribió [autor] (el suyo con id de aquí va antes que el de otro con ese id). */
export function idxDe(lista, id, autor) {
  var a = _nx(autor), k = a ? lista.findIndex(function(m) { return _mid(m) === id + '.' + a; }) : -1;
  return k >= 0 ? k : lista.findIndex(function(m) { return _mid(m) === id; });
}
/** Nombre de sus archivos: el de lo recibido lleva a su autor (dos chats con el mismo id no comparten foto). */
export function idArchivo(m, id) { var a = _de(m || {}), x = String(id || (m && _mid(m)) || ''); return m && !m._own && /^nx[0-9a-z]{8}$/.test(a) && !idDeAqui(x) ? x + '.' + a : x; }
/** Autor según la cabecera de lo que llega. */
export function _deQuien(meta) { return _nx(meta && (meta.fr || meta.senderNexoId || meta.fromNexoId)); }
/** Al guardar [m] (recibido) en el chat [cid]: el id de aquí que le toca, o '' si el suyo está libre. [v]: el guardado con ese id. */
export function idEnLista(lista, v, m, cid) {
  var c = idChoca(v, m, /^gr[0-9a-z]{8}$/.test(cid)); if (c || v || m._own) return c;
  var k = _mid(m) + '.' + _de(m); return lista.some(function(x) { return _mid(x) === k; }) ? k : ''; // (el del otro ya se borró)
}
var _dib = new Map(); // id dibujado → de quién es
export function anotaDibujado(m, id) { _dib.set(id, { _own: !!m._own, senderNexoId: _de(m) }); if (_dib.size > 5000) _dib.delete(_dib.keys().next().value); }
/** Lo mismo en la pantalla, para [m] que se va a dibujar en el chat abierto [cid]; cambia el id de [m] si hace falta y devuelve el que queda. */
export function idEnPantalla(m, id, cid) {
  var a = idChoca(_dib.get(id), m, /^gr[0-9a-z]{8}$/.test(cid)); if (!a) return id;
  m.msgId = m.messageId = a; if (m.id) m.id = a; return a;
}
