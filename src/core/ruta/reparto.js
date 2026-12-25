// SEG-3 (07-12, sesión de seguridad): REPARTO DE ETIQUETAS entre relés. Antes cada relé recibía en UNA suscripción TODAS mis etiquetas
// (contactos, grupos) y, si pedía identificarse (NIP-42), una firma con cada una de sus claves: el relé ligaba todo a mi IP. Ahora cada
// etiqueta se escucha solo en SU par de relés (REPARTO_K = 2 de la lista común de relés públicos, elegidos por un hash de la etiqueta: los
// dos teléfonos lo calculan igual, sin hablar) y quien manda lo publica justo ahí. Así ningún relé ve todas mis etiquetas (con 4 relés,
// cada uno ~la mitad) y la entrega sigue cubierta por 2 relés.
// Sin perder entrega (que el mensaje llegue manda):
//  - solo con contactos cuya app ya publica repartido (lo dice con tk = la huella de la lista común, igual a la mía);
//  - si uno de los dos relés de la etiqueta no está entre los que leo ahora, o no estaba en alguna lista que anuncié en las últimas 24 h
//    (alguien puede tener esa vieja), esa etiqueta se escucha en TODOS (como antes);
//  - un relé fuera de la lista común (el propio, uno de reserva) escucha todo (como antes);
//  - quien manda: los de su lista que son de la etiqueta; si ninguno, toda su lista (como antes).
// Lo mismo en Kotlin (RelayPolicy.reparto): mismo hash, mismo orden (vector de prueba común en tests/sim/reparto.js y RelayPolicyRepartoTest).
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

export var REPARTO_K = 2;
export var REPARTO_HIST_MS = 24 * 3600000; // lo que dura un anuncio de «dónde leo» en el otro teléfono (LECTURAS_VIGENCIA_MS)
var enc = function(s) { return new TextEncoder().encode(s); };

// Huella de la lista común (8 hex): dos teléfonos reparten igual solo si es la misma
export function huellaUniverso(u) { return bytesToHex(sha256(enc('nexo-rep1|' + (u || []).join(',')))).slice(0, 8); }

// Los REPARTO_K relés de la etiqueta (por orden del hash, de mayor a menor). Con ≤ K relés en la lista, todos.
export function repartoDe(tag, u) {
  u = (u || []).slice(0, 12);
  if (u.length <= REPARTO_K) return u.slice();
  // F-32: depende solo de la etiqueta y la lista: se saca una vez (el repaso de los relés lo pide cada 15 s por etiqueta y por relé)
  var de = u.join('\n'), r = sacadosDe === de ? sacados.get(tag) : null;
  if (r) return r.slice();
  if (sacadosDe !== de || sacados.size >= 4000) { sacados.clear(); sacadosDe = de; }
  r = saca(tag, u); sacados.set(tag, r);
  return r.slice();
}
var sacados = new Map(), sacadosDe = '';
function saca(tag, u) {
  return u.map(function(url) { return { url: url, h: bytesToHex(sha256(enc('nexo-rep1|' + tag + '|' + url))) }; })
    .sort(function(a, b) { return a.h < b.h ? 1 : a.h > b.h ? -1 : (a.url < b.url ? -1 : 1); })
    .slice(0, REPARTO_K).map(function(x) { return x.url; });
}

// Receptor: ¿escucho la etiqueta en el relé `url`? leo = dónde leo ahora; hist = listas que anuncié en las últimas 24 h
export function escuchaEn(tag, u, leo, hist, url) {
  if ((u || []).indexOf(url) < 0) return true;           // fuera de la lista común: todo
  var r = repartoDe(tag, u);
  if (r.length < REPARTO_K || r.length >= (u || []).length) return true;
  if (r.some(function(x) { return (leo || []).indexOf(x) < 0; })) return true; // falta uno de los suyos: en todos
  if ((hist || []).some(function(l) { return !r.some(function(x) { return l.indexOf(x) >= 0; }); })) return true; // alguien puede tener una lista vieja sin ninguno
  return r.indexOf(url) >= 0;
}

// Emisor: de su lista (lee), a cuáles publicar lo de esta etiqueta. Es lo que él escucha (escuchaEn):
//  - si falta alguno de su par en su lee, él la escucha en TODOS los suyos → toda su lee;
//  - si no, su par + los suyos fuera de la lista común (propio, reserva: ahí escucha todo). 09-12 (diag. S24 c283 3251, S23 y Katy en
//    círculo sin ✓): antes solo el par, y con el par caído o en pausa desde MI red no salía, aunque él leyera una reserva abierta para mí.
//  Nunca un relé común fuera del par: ahí no la escucha (su ✓ mentiría).
export function destinosReparto(tag, u, lee) {
  if (!lee || !lee.length) return lee;
  var r = repartoDe(tag, u), uu = u || [];
  if (r.some(function(url) { return lee.indexOf(url) < 0; })) return lee;
  return lee.filter(function(url) { return r.indexOf(url) >= 0 || uu.indexOf(url) < 0; });
}

// F-143: ¿hay que decirles YA a mis contactos dónde leo ahora? dicho = lo último que les dije; leo = donde leo; pares = por contacto, el par de
// relés donde me publica (vacío si no reparte). Solo si alguno se queda sin ninguno donde yo lea: el que reparte, sin los de su par; el que no
// (sube dos copias a los que elige de mi lista), si faltan dos o más. Lo demás espera a que se asiente. Gemelo: RelayPolicy.urgeDecirlo.
export function urgeDecirlo(dicho, leo, pares) {
  var fuera = dicho.filter(function(u) { return leo.indexOf(u) < 0; });
  if (fuera.length === dicho.length) return true;
  // vuelve uno de su par: yo escucharé solo en el par y él, sin saberlo entero, publica en cualquiera de los dichos
  if (pares.some(function(p) { return p.length && p.some(function(u) { return dicho.indexOf(u) < 0; }) && p.every(function(u) { return leo.indexOf(u) >= 0; }); })) return true;
  if (!fuera.length) return false;
  return pares.some(function(p) {
    var suyos = p.filter(function(u) { return dicho.indexOf(u) >= 0; });
    return suyos.length ? !suyos.some(function(u) { return leo.indexOf(u) >= 0; }) : fuera.length >= REPARTO_K;
  });
}
