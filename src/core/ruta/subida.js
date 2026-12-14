// Grande 14 (docs/diseños_grandes/14_un_decisor.md §3; condición 2 de la revisora 13-12 22:20): SUBIDA DE ANCHO al estilo Nearby
// (Payload transfer: LAST_WRITE_TO_PRIOR_CHANNEL / SAFE_TO_CLOSE_PRIOR_CHANNEL; Briar BSP: cada trozo con su número y el receptor
// descarta el repetido). Lo EN VUELO se MUEVE al camino mejor: no se reenvía por todos ni se reempieza.
// PURO (sin red ni reloj): lo usan los que mueven lo en vuelo (E4: el calendario) y lo prueba tests/sim/subida_ancho.js.

// estado: { total, confirmados: [idx con ✓], enVuelo: [idx salidos por el viejo sin ✓] } · o: { cae: el camino viejo se cayó }
// → { viejo: lo que el viejo TERMINA (último escrito: solo lo ya en vuelo, nada nuevo; si cayó, nada),
//     nuevo: lo que va por el mejor, desde el primer trozo sin ✓ (si el viejo cayó, también lo que iba en vuelo) }
export function planSubida(estado, o) {
  estado = estado || {}; o = o || {};
  var total = Math.max(0, estado.total | 0), ok = {}, vuelo = {};
  (estado.confirmados || []).forEach(function(i) { ok[i] = 1; });
  if (!o.cae) (estado.enVuelo || []).forEach(function(i) { if (!ok[i]) vuelo[i] = 1; });
  var viejo = [], nuevo = [];
  for (var i = 0; i < total; i++) {
    if (ok[i]) continue;
    if (vuelo[i]) viejo.push(i); else nuevo.push(i);
  }
  return { viejo: viejo, nuevo: nuevo };
}

// Receptor: entrega a la app cada trozo UNA vez (el repetido por el camino nuevo tras una caída se descarta)
export function receptor() {
  var vistos = {};
  var r = {
    entregados: 0,
    tomar: function(i) { if (vistos[i]) return false; vistos[i] = 1; r.entregados++; return true; },
    completo: function(total) { for (var i = 0; i < total; i++) if (!vistos[i]) return false; return true; },
  };
  return r;
}
