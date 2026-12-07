// EDC cambio 7 (docs/EDC_LIMITES.md, 07-12): la lista de contactos POR PARTES. Antes cada cambio (mensaje nuevo, alguien se conecta)
// redibujaba TODAS las filas: con 5000 contactos 2,1–2,5 s de pantalla trabada. Ahora se dibujan de una vez las primeras (las que se
// ven, o tantas como ya había bajado el usuario, para que la lista no le salte arriba) y el resto al acercarse al final
// (IntersectionObserver con margen). Sin IntersectionObserver (WebView muy viejo, jsdom) el resto se pinta poco a poco sin trabar.
// Prueba: tests/sim/listapartes.js.
var FIRST = 60, STEP = 120, MARGIN = '800px 0px';

// list: el contenedor; items: lo que se pinta, ya filtrado y ordenado; paintOne(destino, item, índice) agrega su fila (y lo que vaya
// después) al destino; owner: guarda la vuelta en curso (un redibujo nuevo cancela lo que faltaba del anterior).
export function paintInParts(list, items, paintOne, owner) {
  var gen = (owner._lpGen = (owner._lpGen || 0) + 1);
  try { list.setAttribute('data-lp-total', String(items.length)); } catch (e) {} // cuántas tiene la lista entera (pruebas)
  if (owner._lpIO) { try { owner._lpIO.disconnect(); } catch (e) {} owner._lpIO = null; }
  var hasIO = typeof IntersectionObserver === 'function', i = 0;
  function chunk(n) {
    var end = Math.min(items.length, i + n), frag = document.createDocumentFragment();
    for (; i < end; i++) paintOne(frag, items[i], i);
    list.appendChild(frag);
  }
  chunk(Math.max(FIRST, hasIO ? (owner._lpShown || 0) : 0));
  if (hasIO) owner._lpShown = i;
  if (i >= items.length) return;
  var more = document.createElement('div');
  more.className = 'nx-lp-more'; more.style.height = '1px';
  list.appendChild(more);
  function step() {
    if (owner._lpGen !== gen || !more.parentNode) return false;
    more.remove(); chunk(STEP);
    if (hasIO) owner._lpShown = i;
    if (i < items.length) { list.appendChild(more); return true; }
    if (owner._lpIO) { try { owner._lpIO.disconnect(); } catch (e) {} owner._lpIO = null; }
    return false;
  }
  if (hasIO) {
    var io = owner._lpIO = new IntersectionObserver(function(es) {
      if (!es.some(function(e) { return e.isIntersecting; })) return;
      if (step()) { io.unobserve(more); io.observe(more); } // si sigue a la vista, avisa otra vez
    }, { rootMargin: MARGIN });
    io.observe(more);
  } else {
    (function tick() { setTimeout(function() { if (step()) tick(); }, 16); })();
  }
}
