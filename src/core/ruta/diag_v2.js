// Diagnóstico v2 (docs/DIAGNOSTICO.md §2.1, 06-12: «se construye junto con el mando único»): UNA línea por evento, campos fijos y cortos,
// sin texto libre: `HH:MM:SS.mmm TIPO ctc=…xxxx cam=BT|WL|WD|NET|JUMP|GW <campos> causa=…` (hora de México, contacto con los 4 últimos
// del NEXO ID). PURO. PORQUÉ: el diagnóstico es solo para Claude; con líneas cortas y fijas cabe más tiempo y el analizador las cruza
// sin leer prosa. El primer evento que sale de aquí es `CAMB` (cambio de camino), desde el ÚNICO sitio que decide (elegir()).

import { FOCO } from '../diag/foco.js'; // D1: umbrales de «lento» por flujo (los edita la revisora con el foco)

// Hora de México (Ciudad de México, UTC−6 todo el año desde 2022: sin horario de verano)
export function horaMx(ms) {
  var d = new Date((typeof ms === 'number' ? ms : Date.now()) - 6 * 3600000);
  var p = function(n, w) { n = String(n); while (n.length < (w || 2)) n = '0' + n; return n; };
  return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()) + '.' + p(d.getUTCMilliseconds(), 3);
}
// carril de elegir() → nombre corto del camino en la línea
var CAM = { lan: 'WL', ble: 'BT', net: 'NET', gw: 'GW', wd: 'WD', jump: 'JUMP', buzon: 'NET', PAUSADO: '-' };
export function cam(carril, gw) { if (carril === 'net' && gw) return 'GW'; return CAM[carril] || String(carril || '-'); }
export function ctc(nx) { nx = String(nx || ''); return '…' + nx.slice(-4); }
// campos: objeto en el orden en que se quiere ver; los vacíos no salen
export function linea(tipo, campos, ms) {
  var out = [horaMx(ms), tipo];
  Object.keys(campos || {}).forEach(function(k) { var v = campos[k]; if (v === undefined || v === null || v === '') return; out.push(k + '=' + String(v).replace(/\s+/g, '_')); });
  return out.join(' ');
}
// Causa de un cambio de camino (B.2.4, nombre corto): por qué la decisión de ahora no es la de antes
//   motivo = el de elegir(); antes = carril anterior; listos = los caminos directos listos ahora
export function causaCambio(motivo, antes, listos) {
  var m = String(motivo || '');
  if (/^todos MALO/.test(m)) return 'todos_malos';
  if (/MALO/.test(m)) return 'calidad';
  var e = /^ble (\w+): cambia/.exec(m);
  if (e) return 'error:' + e[1];
  if (antes && antes !== 'PAUSADO' && (listos || []).indexOf(antes) < 0) return 'caida';
  if (antes === 'PAUSADO') return 'listo';
  return 'mejor';
}

// F-252: la banda de un Wi-Fi por su frecuencia: 2, 5 o 6 (GHz); 0 = sin conectar. PURO.
export function bandaDe(mhz) { return !(mhz > 0) ? 0 : mhz < 3000 ? 2 : mhz < 5925 ? 5 : 6; }
// F-252: por qué cayó un enlace Bluetooth, en palabras: el motivo de la app o el código de Android (BluetoothGatt/HCI). PURO.
var BT_COD = { 0: 'cierre_normal', 8: 'dejó_de_oírse', 19: 'lo_cerró_el_otro', 22: 'lo_cerró_este', 34: 'sin_respuesta_de_la_radio', 62: 'no_se_estableció', 133: 'error_de_Android', 147: 'no_conectó_a_tiempo' };
export function motivoBt(d) {
  if (d && d.reason) return String(d.reason).replace(/\s+/g, '_').slice(0, 60);
  var n = d && typeof d.status === 'number' ? d.status : null;
  if (n === 0 && d.role === 'server') return 'sin_código_0'; // a quien recibió la conexión Android no le dice por qué (0 siempre)
  return n === null ? 'sin_código' : (BT_COD[n] || 'código') + '_' + n;
}

// ENL+ / ENL- (DIAGNOSTICO.md §2.2, D1b resto 13-12): un camino directo con un contacto que SUBE o BAJA, visto desde los mismos hechos
// que usa elegir() (ble/lan/net/gw de _rutaHechos). PURO. antes: { ble: desdeMs|0, … } de la vuelta anterior (undefined = primera vez:
// se anota sin línea, como CAMB). La bajada lleva cuánto estuvo arriba (dur en s). Devuelve { estado, lineas }.
var ENL_CAM = ['ble', 'lan', 'net', 'gw'];
export function cambiosEnlace(nx, antes, h, ms) {
  ms = typeof ms === 'number' ? ms : Date.now();
  var estado = {}, lineas = [], primera = !antes; antes = antes || {};
  ENL_CAM.forEach(function(c) {
    var up = !!(h && h[c]);
    if (up) estado[c] = antes[c] || ms;
    if (primera) return;
    if (up && !antes[c]) lineas.push(linea('ENL+', { ctc: ctc(nx), cam: cam(c) }, ms));
    else if (!up && antes[c]) lineas.push(linea('ENL-', Object.assign({ ctc: ctc(nx), cam: cam(c), dur: Math.round((ms - antes[c]) / 1000) + 's', mot: h && h.motivo && h.motivo[c] }, h && h.habla && h.habla[c]), ms)); // F8: por qué cayó (silencio N s | escritura | lectura…)
  });
  return { estado: estado, lineas: lineas };
}

// MSG (DIAGNOSTICO.md §2.2, D1 resto 13-12): un texto propio CONFIRMADO por el contacto: id corto, camino de verdad (del dispositivo
// por el que salió: lan:/net:/wd: o Bluetooth), reintentos y ms desde que se encoló hasta la confirmación. PURO.
// (revisora 13-12) gw: → GW (puente); solo un MAC es Bluetooth; cualquier otro prefijo → '?' (nunca un BT falso)
export function camDeDispositivo(dev) {
  var d = String(dev || '').toLowerCase();
  if (/^lan:?nx/.test(d)) return 'WL'; if (/^net:?nx/.test(d)) return 'NET'; if (/^wd:?nx/.test(d)) return 'WD'; if (/^gw:/.test(d)) return 'GW';
  // D1 (diagnóstico 13-12): el MAC suele llegar normalizado (`_normMac`: 12 hex sin «:»); con «:», «-» o sin separador es Bluetooth
  return /^[0-9a-f]{12}$/.test(d) || /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/.test(d) ? 'BT' : '?';
}
export function msgEntregado(nx, id, dev, ms, n, now) {
  return linea('MSG', { ctc: ctc(nx), cam: camDeDispositivo(dev), id: String(id || '').slice(-8), n: n || 0, ok: 1, ms: Math.max(0, Math.round(ms || 0)) }, now);
}

// T (DIAGNOSTICO.md §2.5, D1 resto; diseño APROBADO 13-12 10:43, tramo con etapas al estilo de los «spans» de OpenTelemetry): UNA línea al
// cerrar un flujo: `T flujo=<f> id=<8> total=<ms> <etapa>=<ms>…` con lo que tardó cada etapa desde la anterior, en el orden del flujo.
// etapas = [[nombre, msEnQueLlegó], …] (la primera es el arranque: no lleva tiempo propio); fin = la etapa que faltaba si se cerró a medias.
// Si el total pasa el umbral del flujo (FOCO.lento[flujo], foco.js) sale además `ANOM tipo=lento flujo=<f> etapa=<la más larga>`:
// el analizador dice «lento en kx», no solo «lento». PURO. Devuelve { lineas }.
export function flujoT(flujo, id, etapas, ms, fin, umbrales) {
  ms = typeof ms === 'number' ? ms : Date.now();
  var et = (etapas || []).filter(function(e) { return e && typeof e[1] === 'number'; }), campos = { flujo: flujo, id: String(id || '').slice(-8) };
  if (!et.length) return { lineas: [] };
  campos.total = Math.max(0, Math.round((fin ? ms : et[et.length - 1][1]) - et[0][1])); // cerrado a medias: hasta el cierre (lo que se esperó)
  var larga = null, largaMs = -1;
  for (var i = 1; i < et.length; i++) {
    var d = Math.max(0, Math.round(et[i][1] - et[i - 1][1]));
    campos[et[i][0]] = d;
    if (d > largaMs) { largaMs = d; larga = et[i][0]; }
  }
  if (fin) campos.fin = fin;
  var lineas = [linea('T', campos, ms)], um = (umbrales || FOCO.lento || {})[flujo];
  if (typeof um === 'number' && (campos.total > um || fin)) lineas.push(linea('ANOM', { tipo: 'lento', flujo: flujo, etapa: fin || larga, ms: campos.total }, ms));
  return { lineas: lineas };
}

// CAMB con ej= (Grande 17 E1, hueco C10 de CALIDAD_CAMINOS §11: «causa del cambio en el diagnóstico»; docs/diseños_grandes/17.md §1 y
// §7): el MOVIMIENTO de algo en vuelo de un camino a otro, desde cada uno de los 4 ejecutores de hoy (ej = relink | restart | uselink |
// cola). El CAMB sin ej= es la DECISIÓN de elegir(); éste es lo que de verdad se mudó. Solo mide (E1): tiempo, rebotes y si siguió desde
// lo confirmado (desde=ro, M1b), de cero (desde=cero) o en el mismo envío (desde=sigue). PURO. Sin contenido: id corto y ctc (4 últimos).
//   o = { ej, nx, id, de, a (direcciones o carriles), causa, tipo, pct, desde }
export function cambioCamino(o, ms) {
  o = o || {};
  var c = function(d) { var s = String(d || ''); return CAM[s] ? CAM[s] : camDeDispositivo(s); };
  return linea('CAMB', { ej: o.ej || '?', ctc: o.nx ? ctc(o.nx) : '?', id: o.id ? String(o.id).slice(-8) : '', de: c(o.de), cam: c(o.a),
    causa: String(o.causa || '?').replace(/[^0-9A-Za-z_:.-]/g, '').slice(0, 32) || '?', tipo: o.tipo, pct: typeof o.pct === 'number' ? Math.max(0, Math.min(100, Math.round(o.pct))) : '', desde: o.desde }, ms);
}
// C10 en el resumen (ficha del diagnóstico, compose.js): cuántos cambios de camino de los ejecutores (CAMB con ej=), por causa y por
// par de caminos (de>a). PURO. lineas = las del registro; devuelve '' si no hubo ninguno.
var CAMB_EJ = /\bCAMB ej=/;
function campo(l, k) { var m = new RegExp('(?:^| )' + k + '=(\\S+)').exec(l); return m ? m[1] : '?'; }
export function resumenCambios(lineas) {
  var n = 0, causa = {}, par = {}, ej = {};
  (lineas || []).forEach(function(l) {
    l = String(l || ''); var m = CAMB_EJ.exec(l); if (!m) return;
    var r = l.substring(m.index); n++;
    var k1 = campo(r, 'causa'), k2 = campo(r, 'de') + '>' + campo(r, 'cam'), k3 = campo(r, 'ej');
    causa[k1] = (causa[k1] || 0) + 1; par[k2] = (par[k2] || 0) + 1; ej[k3] = (ej[k3] || 0) + 1;
  });
  if (!n) return '';
  var fmt = function(o) { return Object.keys(o).sort(function(a, b) { return o[b] - o[a] || (a < b ? -1 : 1); }).map(function(k) { return k + '=' + o[k]; }).join(','); };
  return 'C10 cambios=' + n + ' causa:' + fmt(causa) + ' par:' + fmt(par) + ' ej:' + fmt(ej);
}

// ANOM (DIAGNOSTICO.md §2.3, D1 resto): anomalías que la app marca sola, sobre los mismos hechos (PURO; st = estado que guarda quien llama):
//   ENL  { nx, cam, up, ms }             → bucle: ≥ 4 subidas/bajadas del mismo camino y contacto en 2 min
//   NOACK{ nx, id, esperaMs, camino, ms } → noack: > 30 s sin confirmación con el camino arriba
//   DUP  { nx, id, ms }                   → dup: un mensaje recibido dos veces
//   HUECO{ nx, sinCaminoMs, cola, ms }    → hueco: > 20 s (y hasta 1 h) sin ningún camino con mensajes en cola
// Tope: 1 ANOM por tipo y contacto cada 5 min (un dup o un bucle no llenan la capa de eventos). Devuelve las líneas nuevas.
export var ANOM_TOPE_MS = 5 * 60000, ANOM_BUCLE_N = 4, ANOM_BUCLE_MS = 120000, ANOM_NOACK_MS = 30000, ANOM_HUECO_MS = 20000, ANOM_HUECO_MAX_MS = 3600000;
export function anomalias(st, ev, now) {
  st = st || {}; now = typeof now === 'number' ? now : Date.now();
  if (!ev || !ev.tipo) return [];
  var nx = String(ev.nx || ''), ms = typeof ev.ms === 'number' ? ev.ms : now, tipo = null, campos = null;
  if (ev.tipo === 'ENL') {
    var hs = st.enl || (st.enl = {}), k = nx + '|' + (ev.cam || ''), arr = (hs[k] || []).filter(function(t) { return ms - t <= ANOM_BUCLE_MS; });
    arr.push(ms); hs[k] = arr;
    if (arr.length >= ANOM_BUCLE_N) { tipo = 'bucle'; campos = { cam: ev.cam, n: arr.length }; }
  } else if (ev.tipo === 'NOACK') {
    if (ev.esperaMs > ANOM_NOACK_MS) { tipo = 'noack'; campos = { cam: ev.camino, id: String(ev.id || '').slice(-8), espera: Math.round(ev.esperaMs / 1000) + 's' }; }
  } else if (ev.tipo === 'DUP') {
    tipo = 'dup'; campos = { id: String(ev.id || '').slice(-8) };
  } else if (ev.tipo === 'HUECO') { // F-287: quien lleva horas lejos no es una anomalía (16 h de «hueco» con 10 contactos tapaban lo demás)
    if (ev.sinCaminoMs > ANOM_HUECO_MS && ev.sinCaminoMs <= ANOM_HUECO_MAX_MS) { tipo = 'hueco'; campos = { sin: Math.round(ev.sinCaminoMs / 1000) + 's', cola: ev.cola }; }
  }
  if (!tipo) return [];
  var ult = st.ult || (st.ult = {}), kk = tipo + '|' + nx;
  if (ult[kk] && ms - ult[kk] < ANOM_TOPE_MS) return [];
  ult[kk] = ms;
  var ks = Object.keys(ult); if (ks.length > 400) delete ult[ks[0]];
  return [linea('ANOM', Object.assign({ ctc: ctc(nx), tipo: tipo }, campos), ms)];
}
