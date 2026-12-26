/**
 * Registro para el diagnóstico (dueño 26-12: no debe crecer): la misma línea para muchos contactos a la vez sale UNA vez, con todos los nombres.
 * antes + nombres + después; las que comparten antes y después dentro de JUNTA_MS se juntan. Nada se pierde: cada contacto sale en su línea.
 */
export var JUNTA_MS = 300;
var _abiertas = new Map();

export function juntaLinea(antes, nombre, despues) {
  var k = antes + '\n' + (despues || ''), a = _abiertas.get(k);
  if (a) { if (a.indexOf(nombre) < 0) a.push(nombre); return; }
  _abiertas.set(k, a = [nombre]);
  setTimeout(function() { _abiertas.delete(k); console.log(antes + a.join(', ') + (despues || '')); }, JUNTA_MS);
}
