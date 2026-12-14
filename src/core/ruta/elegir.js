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
import { sinAckMs } from './calendario.js'; // Grande 14 E2: el plazo «sin ✓» del ÚNICO reintentador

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
//  · ARCHIVO (y todo lo demás): misma Wi-Fi → internet (3079: «Bluetooth es la emergencia») → Wi-Fi Direct → Bluetooth → puente.
//    07-12 (C1): Wi-Fi Direct ANTES que Bluetooth (PENDIENTES «Reglas para elegir el camino» 3: «para fotos, vídeos y archivos grandes
//    cuando no hay Wi-Fi común ni internet, antes que Bluetooth»; es lo que ya hacía _sendFileBest). Wi-Fi Direct solo entra en las
//    preguntas de ARCHIVO (lo da quien pregunta: planFor, fasterThanWd): un texto no viaja por él.
//  · LLAMADA (07-12, C1: antes en calls._link): misma Wi-Fi → conexión directa por internet (WebRTC: voz y vídeo con calidad de Wi-Fi,
//    dueño 13-11) → Bluetooth → internet por relés → puente.
// El puente ('gw') = internet PRESTADO por otro teléfono (yo sin internet propio): va al final (dos saltos y un teléfono ajeno).
// Lo que va en vuelo se mueve con el MISMO orden que lo nuevo de su tipo (textos con TEXTO, archivos con ARCHIVO).
//  · B.2.10 (caminos nuevos, dueño 03-12 «todos los caminos, no algunos»; 07-12): en ARCHIVO, Wi-Fi Aware ('aware') delante de Wi-Fi Direct
//    (más rápido; «prioridad sobre Wi-Fi Direct y Bluetooth» si los dos lo tienen), Bluetooth clásico ('rf', RFCOMM) delante de los trozos
//    del Bluetooth y el punto de acceso local ('hs', LocalOnlyHotspot) de reserva al final de lo local (reglas 1f, abajo). Como Wi-Fi
//    Direct, solo entran en las preguntas de ARCHIVO (los da quien pregunta: caminos_nuevos.js); un texto no viaja por ellos (haría falta
//    un enlace Aware mantenido, como el Wi-Fi local: pendiente en CONTRATO_CAMINOS §B.2.10).
export var ORDEN_TEXTO = Object.freeze(['lan', 'ble', 'p2p', 'net', 'wd', 'gw']);
export var ORDEN_ARCHIVO = Object.freeze(['lan', 'net', 'p2p', 'aware', 'wd', 'rf', 'ble', 'hs', 'gw']);
export var ORDEN_LLAMADA = Object.freeze(['lan', 'p2p', 'ble', 'net', 'gw']);
export function ordenCaminos(tipo) { return (tipo === 'text' ? ORDEN_TEXTO : tipo === 'call' ? ORDEN_LLAMADA : ORDEN_ARCHIVO).slice(); }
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
//   lan, ble, net : camino LISTO (Wi-Fi local comprobado · enlace Bluetooth identificado y no muerto · internet PROPIO que llega a él)
//   p2p           : conexión directa por internet abierta (WebRTC; la dan las llamadas y la alternativa de calidad)
//   wd            : Wi-Fi Direct posible con él para ESTE archivo (solo en preguntas de archivo: planFor, fasterThanWd)
//   gw            : PUENTE: le llego por internet PRESTADO por otro teléfono (yo sin internet propio; 07-12, antes «net» + bandera gw)
//   malo          : { lan, ble, net, … } rango MALO de calidad (el peor entre lo mío y lo que me dijo él con `cq`)
//   prueba        : { ble } el Bluetooth volvió tras caerse y aún sin primera señal (se salta si hay otro bueno; no es un MALO medido)
//   btErr         : el último fallo TIPIFICADO del Bluetooth con él (bt_fallos: {at, causa, tipo}); bleDesde = cuándo quedó listo
//                   el enlace Bluetooth de ahora; now = la hora (la pone quien llama)
//   costo         : Grande 14 E2 { net: 1 } = internet propio por DATOS DE PAGO (costoDeRed: NOT_METERED del sistema); 0/ausente = gratis
//                   (sin el hecho, el orden de hoy). Con datos de pago: «gratis primero» (cascada del dueño 12-12, regla 1d)
//   sinProbar     : { ble } el enlace Bluetooth con su NEXO ID aún no PROBÓ ser del contacto (sin `proven` de S4): es «visto», no
//                   «listo» (cond. 5 del validador 13-12 22:30): va detrás de los demás
//   sinAvance     : { ble } ms que lleva ese camino sin ✓ de lo que salió por él; p90 = el del contacto (sinAckMs del calendario)
//   sin           : un camino que NO se cuenta en esta pregunta (p. ej. 'lan' al degradarse el Wi-Fi: «¿a dónde lo saco?»)
//   jump, buzon   : hay ruta por otro teléfono · puedo dejarle el mensaje en los relés (para cuando no hay camino directo)
//   jumpBt        : esa ruta Jump empieza por un salto LOCAL (Bluetooth/Wi-Fi), no por internet (🔴 3)
//   elPrestado    : él solo tiene internet PRESTADO (su bandera g:1 o su est.i 'p'): internet con él = doble salto (🔴 3)
//   netArchivo    : false = ESTE archivo no va por internet (internetLlevaArchivo): internet y puente no cuentan en esta pregunta
//   tiempo        : { bytes, netKbps, wdSetupS } para comparar Wi-Fi Direct con internet (3261, wdPlan)
//   est           : { mio, suyo } los «est» de los dos (P3: batería baja → sin Wi-Fi Direct si internet lo lleva)
//   l2, vel       : canal rápido del Bluetooth posible para ESTE archivo · { l2, wd, aware, hs, rf, ble } KB/s medidos hoy (3289, l2BeatsWd)
//   wdBt          : { bytes, setupS, btKbps, listo, btLento } para comparar Wi-Fi Direct con el Bluetooth en ESTE archivo (wdContraBt)
//   aware, hs, rf : B.2.10, Wi-Fi Aware / punto de acceso local / Bluetooth clásico posibles con él para ESTE archivo (solo en preguntas
//                   de archivo: caminos_nuevos.js); tiempo.awSetupS / hsSetupS = lo que tarda hoy montarlos (sin medida, lo supuesto)
//   (cerca, yoNet, yoPrestado, elNet: solo para nombrar la situación S1–S9 en el diagnóstico)
// tipo: 'text' (texto), 'file' (archivo), 'call' (llamada) o nada (lo general: lo que ya iba, mezcla de textos y archivos).
//
// Devuelve { sit, orden, carril, motivo[, plan] }: `orden` = los caminos directos listos, el 1.º es el elegido; `carril` = el 1.º o, sin
// directo, 'jump' > 'buzon' > 'PAUSADO' (en cola: se pide el enlace con prisa); `motivo` = por qué no es el orden de siempre; `plan` =
// los tiempos de Wi-Fi Direct contra internet cuando se compararon ({ use, tNet, tWd }).
//
// Reglas (las que vienen de antes, tal cual las decidía el código viejo: tests/sim/mando.js y mandounico.js comparan caso por caso):
//  1. Orden de siempre: ordenCaminos(tipo) (el porqué de cada uno, arriba y en ble_startup).
//  1b. Archivos (07-12, C1; antes en wifi_direct.planFor y l2_fast.fasterThanWd): Wi-Fi Direct pasa delante de internet solo si llega
//     CLARO antes (wdPlan, 3261: «no tiene preferencia sobre internet; entra si llega antes») y la regla P3 lo deja (batería baja de
//     cualquiera con internet = sin Wi-Fi Direct); el canal rápido del Bluetooth pasa delante de Wi-Fi Direct solo si hoy mide más
//     rápido con margen (l2BeatsWd, 3289).
//  1c. 🔴 3 (07-12): él solo con internet PRESTADO → internet (doble salto: relé → su puente → Bluetooth → él) al FINAL, y sin otro
//     directo, Jump por un salto local antes que ese internet. El Wi-Fi local sigue primero (PENDIENTES regla 1: «prioridad sobre todo»).
//  1f. B.2.10 (caminos nuevos, 07-12): Wi-Fi Aware y el punto de acceso pasan delante de internet como Wi-Fi Direct (llegan CLARO antes y
//     P3 lo deja); Aware siempre delante de Wi-Fi Direct y el canal rápido del Bluetooth delante de Aware solo si hoy mide más rápido con
//     margen (como con Wi-Fi Direct); RFCOMM delante de los trozos, pero con el canal rápido posible para este archivo, él primero salvo que
//     RFCOMM mida más rápido con margen; el punto de acceso (reserva: montarlo y que el otro acepte el aviso de Android cuesta ~8 s) pasa
//     delante del Bluetooth solo si llega CLARO antes que el mejor de ellos (tiempos: tiempoCamino()).
//  2. Error tipificado (M9b, contrato A.6.2): RADIO_APAGADA / SIN_PERMISO del Bluetooth posteriores al enlace de ahora = CAMBIAR YA
//     (el Bluetooth pasa al final mientras haya otro; nunca se quita; el Bluetooth clásico, que usa la misma radio, con él). APP_CALLA (el otro duerme), MTU_MINIMA (lento pero vivo) y
//     OCUPADO = ESPERAR (no se cambia por ellos: otro camino no lo arregla y el cambio cuesta). El resto (SIN_AVANCE, ENLACE_CAIDO…)
//     ya lo refleja el estado del enlace (marca de muerto, enlace caído): un solo dueño, no se cuenta dos veces.
//  3. Calidad (E3): un camino en MALO (o en prueba) se salta mientras haya otro listo que no lo esté; si solo queda el que está en prueba,
//     ese; todos MALO medido → el de siempre (motivo «todos MALO: el de siempre»).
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
var INTERNET = { net: 1, gw: 1 };
// ---- Grande 14 E2 (docs/diseños_grandes/14_un_decisor.md §3; condiciones 1, 4, 5 y 6 de APROBACIONES 13-12 22:20/22:30) ----
// Tope de un archivo por Bluetooth (el mismo que src/ui/media_limits.js MAX_BLE_FILE_BYTES: 3 000 000 en base64 = 2 250 000 bytes)
export var BLE_ARCHIVO_MAX = 2250000;
// El costo lo dice el SISTEMA (lanStatus.noMedida = NET_CAPABILITY_NOT_METERED o TEMPORARILY_NOT_METERED), como WorkManager UNMETERED:
// un Wi-Fi que es el hotspot de otro teléfono es de pago y unos datos ilimitados no. Sin el dato (build vieja), como hoy: Wi-Fi gratis.
export function costoDeRed(st) {
  st = st || {};
  if (typeof st.noMedida === 'boolean') return { net: st.noMedida ? 0 : 1 };
  return { net: st.wifi ? 0 : 1 };
}
// Regla 1d «gratis primero» con internet por datos de pago: lan → aware → wd → … → ble (si es BUENO y PROBADO; un archivo solo si cabe y
// no hay otro gratis) → internet. Que llegue manda sobre el ahorro (ESTANDAR §1, cond. 1): el Bluetooth que no da ✓ en sinAckMs sube a
// datos. Un Bluetooth sin probar (cond. 5) va detrás de todo, haya costo o no. Sin `h.costo`, el orden de hoy.
var PAGO = { net: 1, p2p: 1, gw: 1 };
function _gratisPrimero(orden, h, tipo, archivo, malo) {
  var motivo = '';
  if (h.sinProbar && h.sinProbar.ble && orden.length > 1 && orden.indexOf('ble') >= 0) {
    orden.splice(orden.indexOf('ble'), 1); orden.push('ble'); motivo = 'ble sin probar: detrás';
  }
  if (!(h.costo && h.costo.net) || tipo === 'call' || orden.length < 2) return motivo;
  var sinAv = h.sinAvance || {};
  var bleNoConfirma = sinAv.ble > sinAckMs(h.p90);
  var bytes = h.tiempo && h.tiempo.bytes;
  var gratis = orden.filter(function(c) { return !PAGO[c] && c !== 'ble'; });
  var bleVale = orden.indexOf('ble') >= 0 && !(h.sinProbar && h.sinProbar.ble) && !malo.ble && !bleNoConfirma &&
    (!archivo || (!(bytes > BLE_ARCHIVO_MAX) && !gratis.length));
  var antes = orden[0];
  // gratis → Bluetooth que vale → internet de pago (en su orden) → Bluetooth que no vale (que llegue) → puente (doble salto ajeno)
  var nuevo = gratis.concat(bleVale ? ['ble'] : []);
  orden.forEach(function(c) { if (PAGO[c] && c !== 'gw') nuevo.push(c); });
  if (!bleVale && orden.indexOf('ble') >= 0) nuevo.push('ble');
  if (orden.indexOf('gw') >= 0) nuevo.push('gw');
  orden.length = 0; nuevo.forEach(function(c) { orden.push(c); });
  if (orden[0] !== antes) motivo = 'datos de pago: ' + orden[0] + ' primero' + (bleNoConfirma ? ' (ble sin ✓ en plazo)' : '');
  return motivo;
}
function _mover(orden, c, antesDe) { orden.splice(orden.indexOf(c), 1); orden.splice(orden.indexOf(antesDe), 0, c); }
function _primerInternet(orden) { for (var i = 0; i < orden.length; i++) if (INTERNET[orden[i]]) return i; return -1; }
export function elegir(h, tipo) {
  h = h || {};
  var sin = h.sin, malo = h.malo || {}, orden = [], motivo = '', plan = null, wdBt = null, est = h.est || {};
  var archivo = tipo !== 'text' && tipo !== 'call';
  var prestado = !!h.elPrestado || !!(est.suyo && est.suyo.i === 'p');
  var hay = function(c) { return !!h[c] && sin !== c && !(h.netArchivo === false && INTERNET[c]); };
  ordenCaminos(tipo).forEach(function(c) { if (hay(c)) orden.push(c); });
  if (archivo) {
    // 1b: Wi-Fi Direct contra internet (3261) y la regla P3 (batería baja)
    var iWd = orden.indexOf('wd'), iNet = _primerInternet(orden);
    if (iWd > iNet && iNet >= 0 && h.tiempo) {
      var p3 = reglaP3(est.mio, est.suyo, { netOk: true, enlace: true, grande: true, elPrestado: prestado });
      if (!p3.wd) motivo = 'wd: ' + p3.por.join(', ') + ': por internet';
      else {
        plan = wdPlan(h.tiempo.bytes, h.tiempo.netKbps, h.tiempo.wdSetupS);
        if (plan.use) { _mover(orden, 'wd', orden[iNet]); motivo = 'wd llega antes que internet'; }
      }
    }
    // 1b: Wi-Fi Direct contra el Bluetooth para ESTE archivo (tamaño y montaje medido; F5, 07-12: antes wifi_direct.eligible)
    var iWb = orden.indexOf('wd');
    if (h.wdBt && iWb >= 0 && orden.indexOf('ble') > iWb) {
      wdBt = wdContraBt(h.wdBt);
      if (!wdBt.use) { _mover(orden, 'ble', 'wd'); motivo = 'wd: ' + wdBt.por + ': por Bluetooth'; }
    }
    // 1b: el canal rápido del Bluetooth contra Wi-Fi Direct (3289)
    var iW = orden.indexOf('wd');
    if (h.l2 && iW >= 0 && orden.indexOf('ble') > iW && l2BeatsWd(h.vel && h.vel.l2, h.vel && h.vel.wd)) { _mover(orden, 'ble', 'wd'); motivo = 'ble (canal rápido) más rápido que wd'; }
    var m1f = _caminosNuevos(orden, h, est, prestado);
    if (m1f) motivo = m1f;
  }
  // 1c: 🔴 3, con él PRESTADO internet al final (no en la llamada: su orden ya lo deja detrás del Bluetooth)
  if (prestado && tipo !== 'call') {
    var antes0 = orden[0], inet = orden.filter(function(c) { return INTERNET[c]; });
    if (inet.length && inet.length < orden.length) {
      orden = orden.filter(function(c) { return !INTERNET[c]; }).concat(inet);
      if (orden[0] !== antes0) motivo = 'él con internet prestado: internet al final';
    }
  }
  var m1d = _gratisPrimero(orden, h, tipo, archivo, malo);
  if (m1d) motivo = m1d;
  var ed = orden.indexOf('ble') >= 0 ? errorDecide(h.btErr, h.bleDesde, h.now) : null;
  if (ed === 'cambiar' && orden.length > 1) {
    orden.splice(orden.indexOf('ble'), 1); orden.push('ble'); motivo = 'ble ' + h.btErr.causa + ': cambia';
    var iRf = orden.indexOf('rf'); if (iRf >= 0 && orden.length > 2) { orden.splice(iRf, 1); orden.push('rf'); } // B.2.10: la misma radio
  }
  else if (ed === 'esperar') motivo = 'ble ' + h.btErr.causa + ': espera';
  if (orden.length > 1) {
    // diag 3302 (11-12, c95d lan→net→lan→ble): tres escalones. (a) el primero ni MALO ni en prueba; (b) si no hay, el primero que no
    // está MALO MEDIDO (el Bluetooth en prueba vale: sin otro camino, la prueba no frena nada); (c) todos MALO medido → el de siempre
    var prueba = h.prueba || {}, iA = -1, iB = -1;
    for (var i = 0; i < orden.length; i++) {
      if (malo[orden[i]]) continue;
      if (iB < 0) iB = i;
      if (!prueba[orden[i]]) { iA = i; break; }
    }
    var iSel = iA >= 0 ? iA : iB;
    if (iSel > 0) { var c = orden.splice(iSel, 1)[0]; motivo = orden[0] + ' MALO: sale por ' + c; orden.unshift(c); }
    else if (iSel < 0) motivo = 'todos MALO: el de siempre';
  }
  var carril = orden[0] || (h.jump ? 'jump' : h.buzon ? 'buzon' : 'PAUSADO');
  // 1c: sin otro directo que ese internet de doble salto, Jump por un salto local antes
  if (prestado && h.jumpBt && INTERNET[orden[0]]) { carril = 'jump'; motivo = 'él con internet prestado: Jump local antes que internet'; }
  // la situación S1–S9 con los nombres de la tabla del contrato (cerca = Bluetooth listo, elNet = internet a él, yoNet = el mío propio)
  var gwF = h.yoPrestado !== undefined ? !!h.yoPrestado : !!h.gw, inetYa = !!(h.net || h.gw);
  var sh = { lan: h.lan, cerca: h.cerca !== undefined ? h.cerca : h.ble, elNet: h.elNet !== undefined ? h.elNet : inetYa,
    yoNet: h.yoNet !== undefined ? h.yoNet : (!!h.net && !gwF), gw: gwF, buzon: h.buzon !== undefined ? h.buzon : inetYa, jump: h.jump };
  var out = { sit: situacion(sh), orden: orden, carril: carril, motivo: motivo };
  if (plan) out.plan = plan;
  if (wdBt) out.wdBt = wdBt;
  return out;
}

// ---- 07-12 (C1): las reglas de los sitios que decidían por fuera, ahora en este módulo (los sitios solo dan hechos y ejecutan) ----

// P3 (COORDINACION_CAMINOS §5, 03-12; antes en calidad_live.js, que la re-exporta): la regla común con los «est» de los dos. Pura (prueba
// calidad.js Q15, vectores tests/vectores/regla_p3.json con el gemelo Kotlin EstRegla.kt). mio/suyo = est o null (null = «no sé»: no
// cambia nada). o = { netOk: hay internet con él, enlace: ya hay Bluetooth listo con él, grande: transferencia, elPrestado }.
//  · él LLENO (enlaces usados = tope; el tope es 6 en todos, LinkConf.CAP_LINKS, aunque su foto no lo diga) y SIN enlace conmigo → no se le
//    pide uno nuevo si hay internet (él tendría que soltar a otro); sin internet SÍ (Bluetooth es la emergencia: puente o turno).
//  · batería baja (< 15 % sin cargar) de cualquiera de los dos → no se monta Wi-Fi Direct si internet lo lleva (el grupo enciende otra
//    radio); con solo Bluetooth, sí (llega antes y la radio trabaja menos tiempo: el mensaje manda sobre el ahorro).
//  · 🔴 3 (07-12): si él solo tiene internet PRESTADO (est.i 'p' o la bandera del internet), ese internet es doble salto (relé → su puente →
//    Bluetooth → él) y NO cuenta como «internet lo lleva»: Bluetooth y Wi-Fi Direct antes que él (COORDINACION §5).
// PORQUÉ: el dueño 20-11 «NEXO = todos los caminos»: ninguna regla cierra un camino; solo elige entre los que hay.
export var EST_CAP = 6;
export function estLleno(e) { return !!e && e.l >= (e.L || EST_CAP); }
export function reglaP3(mio, suyo, o) {
  o = o || {};
  var r = { pedirBt: true, wd: true, por: [] };
  var netOk = !!o.netOk && !(o.elPrestado || (suyo && suyo.i === 'p'));
  if (estLleno(suyo) && !o.enlace && netOk) { r.pedirBt = false; r.por.push('él lleno'); }
  var baja = (mio && mio.b === 1) || (suyo && suyo.b === 1);
  if (baja && netOk) { r.wd = false; r.por.push('batería baja ' + (mio && mio.b === 1 ? 'aquí' : 'en él')); }
  return r;
}

// 3261 (diseño del dueño 20-11; antes en wifi_direct.js, que lo re-exporta): Wi-Fi Direct NO tiene preferencia sobre internet; entra si
// llega ANTES. Tiempos estimados: internet = tamaño / velocidad medida de este momento (sin medida: 30 KB/s, lo que dan los relés); Wi-Fi
// Direct ≈ 4 s de montar el grupo + tamaño a 5 MB/s. Se cambia solo si gana claro (1,5 veces más rápido y al menos 3 s menos).
// 01-12 (diag. 22-11: 2,9 KB/s de punta a punta en archivos chicos, el montaje pesaba más que el archivo): setupS = lo que tarda
// DE VERDAD montar Wi-Fi Direct hoy en este teléfono (promedio del día); sin medida, los 4 s supuestos.
export var WD_SETUP_S = 4, WD_KBPS = 5000, NET_KBPS_PRIOR = 30;
export function wdPlan(bytes, netKbps, setupS) {
  var kb = bytes / 1024;
  var tNet = kb / Math.max(0.1, netKbps > 0 ? netKbps : NET_KBPS_PRIOR), tWd = (setupS > 0 ? setupS : WD_SETUP_S) + kb / WD_KBPS;
  return { use: tWd * 1.5 < tNet && tNet - tWd >= 3, tNet: Math.round(tNet * 10) / 10, tWd: Math.round(tWd * 10) / 10 };
}
// 01-12: velocidad supuesta del Bluetooth en trozos (~17 KB/s medido con MTU 517) para comparar con Wi-Fi Direct cuando el montaje se mide lento
export var BT_KBPS_PRIOR = 17;
// ¿Con el montaje MEDIDO hoy, este archivo (que pasa el mínimo) llega antes por Bluetooth? Devuelve el plan si no compensa, null si sí o sin
// medida. Sin medida se queda el mínimo fijo (decisión del 12-11); el Bluetooth medido solo cuenta si va más lento que lo supuesto (MTU chico).
export function wdSlowSetup(bytes, setupS, btKbps) {
  if (!(setupS > 0)) return null;
  var bt = btKbps > 0 ? Math.min(btKbps, BT_KBPS_PRIOR) : BT_KBPS_PRIOR, p = wdPlan(bytes, bt, setupS);
  return p.use ? null : p;
}
// F5 (auditoría de caminos, 07-12; antes wifi_direct.eligible/_slowSetup y, con OTRA cuenta, su _whyNot del diagnóstico: con el
// Bluetooth en MTU mínima y el montaje medido lento, el envío iba por Wi-Fi Direct y el contador del día decía «no, montarlo tarda»):
// ¿Wi-Fi Direct ANTES que el Bluetooth para ESTE archivo? Montar el grupo cuesta segundos: para poco no compensa (mínimo WD_MIN_BYTES,
// dueño 12-11). Con el grupo ya PREPARADO o el Bluetooth de ESE enlace en MTU mínima (un mediano son minutos; 04/05-11) basta
// WD_MIN_BYTES_READY y no se mira el montaje. Con el mínimo normal, si el montaje MEDIDO hoy pesa más que el archivo por Bluetooth
// (wdSlowSetup, 01-12) → Bluetooth. t = { bytes, setupS, btKbps, listo, btLento } → { use, chico?, lento?, por } (por = texto del diagnóstico).
export var WD_MIN_BYTES = 100000, WD_MIN_BYTES_READY = 20000;
export function wdContraBt(t) {
  t = t || {};
  var b = t.bytes, atajo = !!(t.listo || t.btLento);
  if (!(b >= (atajo ? WD_MIN_BYTES_READY : WD_MIN_BYTES))) return { use: false, chico: true, por: atajo ? 'archivo chico' : 'archivo chico (<100 KB) con Bluetooth normal' };
  if (b >= WD_MIN_BYTES) {
    var sl = wdSlowSetup(b, t.setupS, t.btKbps);
    if (!sl) return { use: true, por: 'tamaño' };
    if (!atajo) return { use: false, lento: sl, por: 'montarlo hoy tarda ' + sl.tWd + ' s (Bluetooth ≈ ' + sl.tNet + ' s)' };
  }
  return { use: true, por: t.listo ? 'grupo ya preparado' : 'Bluetooth lento (MTU 23)' };
}
// 3289 (dueño 23-11: «ok solo si me aseguras que es más rápido»; antes en l2_fast.js, que lo re-exporta): ¿el canal rápido va ANTES que
// Wi-Fi Direct? Solo con MEDIDAS reales de hoy de los dos caminos (KB/s de principio a fin: ya llevan dentro abrir el canal o montar el
// grupo y unirse), y solo si el canal rápido gana con margen. Sin medida de alguno de los dos: no (Wi-Fi Direct primero, decisión 12-11).
export var L2_WD_MARGIN = 1.2;
export function l2BeatsWd(l2Kbps, wdKbps) {
  return l2Kbps > 0 && wdKbps > 0 && l2Kbps >= wdKbps * L2_WD_MARGIN;
}

// ---- B.2.10 (caminos nuevos, 07-12): tiempos de cada camino local para un archivo y las reglas 1f de elegir() ----
// Sin medida de hoy, lo supuesto (montar + velocidad): Wi-Fi Aware ~3 s (descubrirse y abrir el enlace) y 10 MB/s (las hojas dicen
// 100–250 Mbps; se supone lo bajo); punto de acceso ~8 s (levantarlo, que el otro acepte el aviso de Android y entre) y 5 MB/s;
// Bluetooth clásico (RFCOMM) ~2 s y 150 KB/s (2–3× BLE); canal rápido L2CAP ~1,5 s y 1 MB/s (S23/S24, 3288); trozos BT_KBPS_PRIOR.
// Con medida de hoy (vel, KB/s de principio a fin: ya lleva dentro el montaje), solo la medida. Gana uno si llega CLARO antes (la misma
// vara que wdPlan: 1,5 veces más rápido y al menos 3 s menos).
export var AW_SETUP_S = 3, AW_KBPS = 10000, HS_SETUP_S = 8, HS_KBPS = 5000, RF_SETUP_S = 2, RF_KBPS = 150, L2_SETUP_S = 1.5, L2_KBPS = 1000;
function _tt(kb, medido, setupS, prior) { return medido > 0 ? kb / medido : setupS + kb / prior; }
export function tiempoCamino(c, bytes, h) {
  h = h || {};
  var kb = (bytes || 0) / 1024, v = h.vel || {}, ti = h.tiempo || {};
  if (c === 'aware') return _tt(kb, v.aware, ti.awSetupS > 0 ? ti.awSetupS : AW_SETUP_S, AW_KBPS);
  if (c === 'hs') return _tt(kb, v.hs, ti.hsSetupS > 0 ? ti.hsSetupS : HS_SETUP_S, HS_KBPS);
  if (c === 'wd') return _tt(kb, v.wd, ti.wdSetupS > 0 ? ti.wdSetupS : WD_SETUP_S, WD_KBPS);
  if (c === 'rf') return _tt(kb, v.rf, RF_SETUP_S, RF_KBPS);
  if (c === 'ble') return h.l2 ? _tt(kb, v.l2, L2_SETUP_S, L2_KBPS) : kb / (v.ble > 0 ? Math.min(v.ble, BT_KBPS_PRIOR) : BT_KBPS_PRIOR);
  if (INTERNET[c]) return kb / Math.max(0.1, ti.netKbps > 0 ? ti.netKbps : NET_KBPS_PRIOR);
  return Infinity;
}
function _ganaClaro(tNuevo, tOtro) { return tNuevo * 1.5 < tOtro && tOtro - tNuevo >= 3; }
// Reglas 1f sobre el orden de un archivo (lo cambia en su sitio); devuelve el motivo del último cambio o ''
function _caminosNuevos(orden, h, est, prestado) {
  var motivo = '', bytes = h.tiempo && h.tiempo.bytes > 0 ? h.tiempo.bytes : 0, vel = h.vel || {};
  // Aware y el punto de acceso contra internet: como Wi-Fi Direct (3261 + P3)
  ['aware', 'hs'].forEach(function(c) {
    var iC = orden.indexOf(c), iI = _primerInternet(orden);
    if (!(iC > iI && iI >= 0 && bytes)) return;
    var p3 = reglaP3(est.mio, est.suyo, { netOk: true, enlace: true, grande: true, elPrestado: prestado });
    if (!p3.wd) { motivo = c + ': ' + p3.por.join(', ') + ': por internet'; return; }
    if (_ganaClaro(tiempoCamino(c, bytes, h), tiempoCamino(orden[iI], bytes, h))) { _mover(orden, c, orden[iI]); motivo = c + ' llega antes que internet'; }
  });
  // Aware delante de Wi-Fi Direct; el canal rápido delante de Aware solo si hoy mide más rápido con margen (como con Wi-Fi Direct, 3289)
  var iWd = orden.indexOf('wd');
  if (iWd >= 0 && orden.indexOf('aware') > iWd) _mover(orden, 'aware', 'wd');
  var iA = orden.indexOf('aware');
  if (h.l2 && iA >= 0 && orden.indexOf('ble') > iA && l2BeatsWd(vel.l2, vel.aware)) { _mover(orden, 'ble', 'aware'); motivo = 'ble (canal rápido) más rápido que aware'; }
  // RFCOMM delante de los trozos; con el canal rápido posible, él primero salvo que RFCOMM mida más rápido con margen
  var iR = orden.indexOf('rf');
  if (h.l2 && iR >= 0 && orden.indexOf('ble') > iR && !l2BeatsWd(vel.rf, vel.l2)) { _mover(orden, 'ble', 'rf'); motivo = 'ble (canal rápido) antes que rf'; }
  // El punto de acceso (reserva) delante del Bluetooth solo si llega CLARO antes que el mejor de ellos
  var iH = orden.indexOf('hs'), bt = orden.filter(function(c) { return c === 'rf' || c === 'ble'; });
  if (iH >= 0 && bytes && bt.length && orden.indexOf(bt[0]) < iH) {
    var tBt = Math.min.apply(null, bt.map(function(c) { return tiempoCamino(c, bytes, h); }));
    if (_ganaClaro(tiempoCamino('hs', bytes, h), tBt)) { _mover(orden, 'hs', bt[0]); motivo = 'hs llega antes que el Bluetooth'; }
  }
  return motivo;
}

// ¿Lleva internet ESTE archivo a él? (antes, `filesOk || mailboxFilesOk… && len <= tope` repetido en 6 sitios de 5 archivos; ronda 2780,
// dueño: «las fotos/archivos siempre se pueden mandar»). f = { filesOk, buzonArchivos, len, tope }:
//  filesOk: él en línea, los dos en Wi-Fi y sin puente (net.filesOk) → por Tor directo/relés en vivo;
//  buzonArchivos: el buzón de archivos de los relés lo admite (net.mailboxFilesOk; por un puente solo lo pequeño) → y bajo el tope de
//  internet (NET_MAX_B64_BYTES) cuando se sabe el tamaño. Sin tamaño (reanudar, cambiar a mitad), sin tope, como antes.
export function internetLlevaArchivo(f) {
  f = f || {};
  if (f.filesOk) return true;
  if (!f.buzonArchivos) return false;
  return !(typeof f.len === 'number' && typeof f.tope === 'number' && f.len > f.tope);
}

// 3080 (antes, la velocidad propia de ble_ack.upgradeLinks): ¿un archivo que va por Bluetooth sube al camino que eligió elegir(file)?
// dest = ese 1.º. Al Wi-Fi local, siempre (es el más rápido de todos). A internet (o puente) solo si lleva ESTE archivo (netArchivo) y el
// Bluetooth medido en ESE envío (s.ms ≥ SUBIR_MEDIR_MS; s.hecho = letras ya confirmadas) va por debajo de SUBIR_NET_RATE letras/s (~9 KB/s,
// lo que dan los relés): si el Bluetooth va bien, cambiar lo haría más lento. → 'lan' | 'net' | null (se queda).
export var SUBIR_MEDIR_MS = 8000, SUBIR_NET_RATE = 12000;
export function subirArchivo(dest, s) {
  if (dest === 'lan') return 'lan';
  if (!INTERNET[dest]) return null;
  s = s || {};
  if (!s.netArchivo) return null;
  var rate = s.ms > 0 ? s.hecho / (s.ms / 1000) : 0;
  if (!(s.ms >= SUBIR_MEDIR_MS) || rate >= SUBIR_NET_RATE) return null;
  return 'net';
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
