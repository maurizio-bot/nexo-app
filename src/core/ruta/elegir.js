// Fase 1 del contrato de los caminos (docs/CONTRATO_CAMINOS_28-11.md §B.2 y §D.3 1a): MODO SOMBRA del cambio entre caminos.
// `situacion()` y `elegirTexto()` son PURAS (sin red, sin reloj, sin estado global): de los hechos de un contacto sacan la situación (S1–S9)
// y el camino que la tabla TEXTO elegiría. `Sombra` solo CUENTA y ANOTA «[RUTA-SOMBRA] elegiría X / se hizo Y»: NO manda nada ni cambia
// el camino de hoy. PORQUÉ (contrato D.3): medir la tabla con el tráfico real antes de darle el mando; las diferencias enseñan qué
// casos escondidos cubren hoy los mecanismos viejos. Para pasar la fase 1: coincidir ≥ 95 % o cada diferencia explicada.
// Los hechos vienen de ADAPTADORES de lo de hoy (aproximados, contrato D.3 [RIESGO]): Wi-Fi local lista, Bluetooth cerca, internet propio,
// el otro oído por internet, buzón posible, puente Jump.

// hechos: { lan, cerca, yoNet, gw, elNet, buzon, jump }  (todos booleanos)
//   lan   = Wi-Fi local con él comprobada (lan.canReach)       cerca = Bluetooth con él listo o visto hace poco
//   yoNet = tengo internet propio (no solo prestado)            gw    = solo internet prestado por un vecino (puente)
//   elNet = lo oigo por internet ahora (net.canReach)           buzon = puedo dejarle algo en los relés (mailboxOk)
//   jump  = hay ruta por otro teléfono (relayHop)
export function situacion(h) {
  h = h || {};
  if (h.lan) return 'S1';
  if (h.cerca) return (h.yoNet && h.elNet) ? 'S3' : 'S4';
  if (h.yoNet && h.buzon) return h.elNet ? 'S5' : 'S6';
  if (h.gw && h.buzon) return 'S7';
  if (h.jump) return 'S8';
  return 'S9';
}

// ---- 06-12 (auditoría, hallazgo 5): UNA sola lista de ORDEN de los caminos; la usan elegir() (el único decisor) y ORDEN_ALT (calidad) ----
// Antes había cuatro órdenes distintos: el resolvedor (ble_startup), esta tabla (S3 = internet, contra el «texto por Bluetooth» del
// escalón 3, DECISIONES_30-11 §4.2), la alternativa de calidad (ORDEN_ALT) y el Wi-Fi degradado (ble_links._lanDegraded movía lo que
// iba en vuelo a internet antes que a Bluetooth, mientras lo nuevo salía por Bluetooth). Ahora:
//  · TEXTO (y avisos): misma Wi-Fi → Bluetooth listo (cerca: escalón 3) → conexión directa por internet → relés → Wi-Fi Direct → puente.
//  · ARCHIVO (y todo lo demás): misma Wi-Fi → internet (3079: «Bluetooth es la emergencia») → Bluetooth.
// Lo que va en vuelo se mueve con el MISMO orden que lo nuevo de su tipo (textos con TEXTO, archivos con ARCHIVO).
export var ORDEN_TEXTO = Object.freeze(['lan', 'ble', 'p2p', 'net', 'wd', 'gw']);
export var ORDEN_ARCHIVO = Object.freeze(['lan', 'net', 'p2p', 'ble', 'wd', 'gw']);
export function ordenCaminos(tipo) { return (tipo === 'text' ? ORDEN_TEXTO : ORDEN_ARCHIVO).slice(); }
// (Fusión 06-12: la `elegirCamino` de la auditoría se quitó; el ÚNICO que decide es `elegir()`, más abajo, que toma su orden de aquí.)

// Tabla TEXTO (B.2.3): el 1.º de cada situación. 06-12 (hallazgo 5): S3 (cerca y los dos con internet) = Bluetooth, como ORDEN_TEXTO
// (DECISIONES_30-11 §4.2, escalón 3: «texto por Bluetooth desde ya», que reemplazó la regla 3079 para los textos)
var PRIMERO_TEXTO = { S1: 'lan', S2: 'net.relay', S3: 'ble.gatt', S4: 'ble.gatt', S5: 'net.relay', S6: 'net.relay', S7: 'net.gw', S8: 'jump', S9: 'PAUSADO' };
export function elegirTexto(h) { var s = situacion(h); return { sit: s, carril: PRIMERO_TEXTO[s] }; }

// El camino que se usó de verdad, con lo que decidió el código de hoy
//   real: { deviceId, jump, buzon, gwOnly }  →  'lan' | 'net.relay' | 'net.gw' | 'ble.gatt' | 'wd' | 'jump' | 'PAUSADO'
export function carrilReal(real) {
  real = real || {};
  if (real.jump) return 'jump';
  var d = String(real.deviceId || '').toLowerCase();
  if (/^lan:?nx/.test(d)) return 'lan';
  if (/^wd:?nx/.test(d)) return 'wd';
  if (/^net:?nx/.test(d)) return real.gwOnly ? 'net.gw' : 'net.relay';
  if (d) return 'ble.gatt';
  if (real.buzon) return real.gwOnly ? 'net.gw' : 'net.relay';
  return 'PAUSADO';
}

// Contador de la sombra: total, iguales y las diferencias por «situación:elegiría>se hizo»
export function Sombra(log) {
  this.total = 0; this.iguales = 0; this.difs = {};
  this._log = typeof log === 'function' ? log : function() {};
}
Sombra.prototype.anotar = function(msgId, tipo, hechos, real) {
  var e = elegirTexto(hechos), hizo = carrilReal(real), igual = e.carril === hizo;
  this.total++;
  if (igual) this.iguales++;
  else { var k = e.sit + ':' + e.carril + '>' + hizo; this.difs[k] = (this.difs[k] || 0) + 1; }
  this._log('[RUTA-SOMBRA] ' + String(msgId || '?') + ' ' + tipo + ' ' + e.sit + ' elegiría ' + e.carril + ' / se hizo ' + hizo + (igual ? '' : ' ≠'));
  if (this.total % 20 === 0) this._log('[RUTA-SOMBRA] resumen: ' + this.resumen());
  return { sit: e.sit, elegiria: e.carril, hizo: hizo, igual: igual };
};
Sombra.prototype.resumen = function() {
  var p = this.total ? Math.round(this.iguales * 100 / this.total) : 100, self = this;
  var d = Object.keys(this.difs).sort(function(a, b) { return self.difs[b] - self.difs[a]; }).slice(0, 6).map(function(k) { return k + ' ×' + self.difs[k]; });
  return this.iguales + '/' + this.total + ' iguales (' + p + ' %)' + (d.length ? '; diferencias: ' + d.join(', ') : '');
};

// ===== E3 «FALTA (b)» / M11c (06-12): EL MANDO ENTERO. `elegir()` es el ÚNICO que ordena los caminos de un contacto. =====
// PORQUÉ (contrato §0 «un dueño por cosa»; dueño: «no quiero cosas repartidas»): hasta hoy el orden vivía repartido en ~10 sitios
// (resolvedor de ble_startup, _lanDegraded, upgradeLinks, canReach de net_link, el envío de ble_send…) y dos sitios que deciden distinto
// son casos sin dueño. Aquí se decide; los demás solo dan HECHOS y ejecutan. PURO (sin red, sin reloj propio, sin estado global).
//
// hechos h (lo de AHORA con ese contacto):
//   lan, ble, net : camino LISTO (Wi-Fi local comprobado · enlace Bluetooth identificado y no muerto · internet que llega a él)
//   malo          : { lan, ble, net } rango MALO de calidad (el peor entre lo mío y lo que me dijo él con `cq`)
//   btErr         : el último fallo TIPIFICADO del Bluetooth con él (bt_fallos: {at, causa, tipo}); bleDesde = cuándo quedó listo
//                   el enlace Bluetooth de ahora; now = la hora (la pone quien llama)
//   sin           : un camino que NO se cuenta en esta pregunta (p. ej. 'lan' al degradarse el Wi-Fi: «¿a dónde lo saco?»)
//   jump, buzon   : hay ruta por otro teléfono · puedo dejarle el mensaje en los relés (para cuando no hay camino directo)
//   (cerca, yoNet, gw, elNet: solo para nombrar la situación S1–S9 en el diagnóstico)
// tipo: 'text' (texto), 'file' (archivo) o nada (lo general: lo que ya iba, mezcla de textos y archivos).
//
// Devuelve { sit, orden, carril, motivo }: `orden` = los caminos directos listos, el 1.º es el elegido; `carril` = el 1.º o, sin
// directo, 'jump' > 'buzon' > 'PAUSADO' (en cola: se pide el enlace con prisa); `motivo` = por qué no es el orden de siempre.
//
// Reglas (las que vienen de antes, tal cual las decidía el código viejo: tests/sim/mando.js compara viejo y nuevo caso por caso):
//  1. Orden de siempre: Wi-Fi local > [texto: Bluetooth] > internet > Bluetooth (el porqué de cada uno, en ble_startup).
//  2. Error tipificado (M9b, contrato A.6.2): RADIO_APAGADA / SIN_PERMISO del Bluetooth posteriores al enlace de ahora = CAMBIAR YA
//     (el Bluetooth pasa al final mientras haya otro; nunca se quita). APP_CALLA (el otro duerme), MTU_MINIMA (lento pero vivo) y
//     OCUPADO = ESPERAR (no se cambia por ellos: otro camino no lo arregla y el cambio cuesta). El resto (SIN_AVANCE, ENLACE_CAIDO…)
//     ya lo refleja el estado del enlace (marca de muerto, enlace caído): un solo dueño, no se cuenta dos veces.
//  3. Calidad (E3): un camino en MALO se salta mientras haya otro listo que no lo esté; todos malos → el de siempre.
//  4. Sin directo: Jump antes que buzón. Diferencia con la tabla del contrato (S5/S6 «net.relay» antes que S8 «jump»), decidida con
//     causa: una ruta Jump existe solo si el otro CONTESTÓ hace < ROUTE_TTL por un vecino (vivo y cerca) → entrega ahora (✓✓); el buzón
//     solo GUARDA (✓) hasta que él se conecte (y si el Jump no confirma, el envío cae al buzón/cola igual). Es lo que hacía el envío.
export var ERR_VENTANA_MS = 60000;
var CAMBIAR_YA = { RADIO_APAGADA: 1, SIN_PERMISO: 1 };
export function errorDecide(err, desde, now) {
  if (!err || !err.causa) return null;
  if (typeof now === 'number' && typeof err.at === 'number' && now - err.at > ERR_VENTANA_MS) return null;
  if (typeof err.at === 'number' && typeof desde === 'number' && err.at < desde) return null; // de un enlace anterior: no cuenta
  if (CAMBIAR_YA[err.causa]) return 'cambiar';
  if (err.tipo === 'DORMIDO' || err.tipo === 'OCUPADO' || err.causa === 'MTU_MINIMA') return 'esperar';
  return null;
}
export function elegir(h, tipo) {
  h = h || {};
  var sin = h.sin, malo = h.malo || {}, orden = [], motivo = '';
  var hay = function(c) { return !!h[c] && sin !== c; };
  // el orden sale de ordenCaminos (texto: lan > ble > net; lo demás: lan > net > ble); hoy los hechos traen lan, ble y net
  ordenCaminos(tipo).forEach(function(c) { if ((c === 'lan' || c === 'ble' || c === 'net') && hay(c)) orden.push(c); });
  var ed = orden.indexOf('ble') >= 0 ? errorDecide(h.btErr, h.bleDesde, h.now) : null;
  if (ed === 'cambiar' && orden.length > 1) { orden.splice(orden.indexOf('ble'), 1); orden.push('ble'); motivo = 'ble ' + h.btErr.causa + ': cambia'; }
  else if (ed === 'esperar') motivo = 'ble ' + h.btErr.causa + ': espera';
  if (orden.length > 1) {
    for (var i = 0; i < orden.length; i++) {
      if (malo[orden[i]]) continue;
      if (i > 0) { var c = orden.splice(i, 1)[0]; motivo = orden[0] + ' MALO: sale por ' + c; orden.unshift(c); }
      break;
    }
  }
  var carril = orden[0] || (h.jump ? 'jump' : h.buzon ? 'buzon' : 'PAUSADO');
  // la situación S1–S9 con los nombres de la tabla del contrato (cerca = Bluetooth listo, elNet = internet a él, yoNet = el mío propio)
  var sh = { lan: h.lan, cerca: h.cerca !== undefined ? h.cerca : h.ble, elNet: h.elNet !== undefined ? h.elNet : h.net,
    yoNet: h.yoNet !== undefined ? h.yoNet : (!!h.net && !h.gw), gw: h.gw, buzon: h.buzon !== undefined ? h.buzon : !!h.net, jump: h.jump };
  return { sit: situacion(sh), orden: orden, carril: carril, motivo: motivo };
}

// ¿Cuenta el internet como camino a él? (antes, escrito dentro de net_link.canReach). Dos casos en que NO, porque ese «internet» es en
// realidad el mismo Bluetooth con él (doble salto por el mismo enlace):
//  - yo solo tengo internet PRESTADO por un puente y con él tengo Bluetooth listo → va por su Bluetooth (no por el de otro);
//  - YO le presto internet por Bluetooth y ese Bluetooth está listo → su «internet» es mi enlace; salvo que él diga que tiene propio
//    (calidad: est.i Wi-Fi 'w' o datos 'd'). (03-12, AREAS 🔴3.)
// h: { gwOnly, bleListo, sirvoPorBt, suInternet }
export function internetCuenta(h) {
  h = h || {};
  if (h.gwOnly && h.bleListo) return false;
  if (h.sirvoPorBt && h.bleListo && h.suInternet !== 'w' && h.suInternet !== 'd') return false;
  return true;
}
