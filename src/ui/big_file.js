/**
 * big_file.js v1.2 (ronda 2756; 2758: también por Bluetooth L2CAP; 2764: en grupos, a cada miembro en cola) — Archivos grandes (más de ~22 MB, hasta 1 GB) por
 * el mismo Wi-Fi, Wi-Fi Direct o, sin ninguno de los dos, por un canal L2CAP del Bluetooth (plan del dueño punto 13).
 * Pedido del dueño: un APK de 24 MB no salía. Antes todo archivo pasaba entero por la memoria de la app (en base64,
 * cifrado y copiado varias veces): con más de ~22 MB el teléfono se colgaba, así que se rechazaba.
 * Ahora (como Signal/WhatsApp):
 *  1. La app lee el archivo a trozos de 512 KB y la parte nativa los cifra a disco (BigFile.kt) con una clave al azar
 *     propia del archivo.
 *  2. Un mensaje normal (cifrado de extremo a extremo, por cualquier camino) lleva nombre, tamaño y esa clave.
 *  3. El archivo cifrado va de disco a disco por un socket nativo:
 *       mismo Wi-Fi:  A → B 'gq' { id, size, via:'lan' }   B abre un puerto → 'ga' { id, port, token }   A lo manda
 *       Wi-Fi Direct: como wifi_direct.js ('wq' con big:1), B guarda en disco en vez de pasarlo a la app
 *     Bluetooth:    como el mismo Wi-Fi con via:'l2': B abre un canal L2CAP → 'ga' { id, psm, token } (Android 10+,
 *                   los dos con 'l2' en el kx; un flujo directo, sin GATT ni base64; más lento que el Wi-Fi)
 *     B → A 'gf' { id } al tenerlo entero. 'gn' = no puede; 'gr' { id } = B lo pide otra vez (si se cortó).
 *  4. Al tocarlo, la parte nativa lo descifra a un archivo temporal y lo abre (un APK se instala).
 * Solo con quien lo anuncia ('bg' en el kx); el estado de cada archivo se ve en su tarjeta del chat.
 */
import { t } from './i18n.js';
import { _vaultLoadMessages } from './ble_helpers.js'; // S10 (P-29): el h de la meta E2E del mensaje del grande
import { isStoreBuild } from './store_flag.js';
import { bigPctMax } from './big_pct.js'; // F13a (F3.2): una sola barra al enviar, sin bajar
import { bigPipeArgs } from './big_pipe.js'; // F13a-2: la tubería del receptor sale solo de la meta E2E sellada (n1)
import { elegir } from '../core/ruta/elegir.js'; // F5 (auditoría de caminos, 07-12): el camino de un archivo grande lo decide el mando único

export var BIG_SLICE = 512 * 1024;
export var BIG_MAX_BYTES = 1024 * 1024 * 1024;
var STATE_FILE = 'nexo_big_state.json';
var OFFER_TIMEOUT_MS = 30000;
var BIG_IN_MAX = 2; // auditoría 23-11 (T-D1): archivos grandes recibiéndose a la vez

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
// S10 (p4 validador 22:25): cuota POR EMISOR además de los límites de a la vez (BIG_IN_MAX y uno por contacto): lo aceptado de un mismo
// contacto en 24 h (por id: reanudar no cuenta doble) no pasa de BIG_EMISOR_DIA; así uno solo no llena el disco ni deja fuera a los demás.
// Se guarda en el mismo archivo de estado (clave '~q', persistente: reiniciar no la vacía).
export var BIG_EMISOR_DIA = 3 * BIG_MAX_BYTES;
export function bigCuotaOk(q, from, id, size, now) {
  var m = (q && q[from]) || {}, tot = 0;
  Object.keys(m).forEach(function(k) { if (k !== id && now - m[k][0] < 86400000) tot += m[k][1]; });
  return tot + size <= BIG_EMISOR_DIA;
}
// S10 CAMBIOS (revisora 05:08, punto 3): la cuota se ANOTA al terminar con éxito (_done), no al aceptar la oferta: lo que falla o se cancela no
// gasta cuota. Un mismo id cuenta una sola vez (si vuelve con tamaño mayor, se queda el mayor: cuenta la diferencia, no se suma dos veces) y
// al anotar se podan las entradas vencidas (> 24 h) de TODOS los emisores, para que '~q' no crezca sin fin.
export function bigCuotaAnota(q, from, id, size, now) {
  Object.keys(q).forEach(function(nx) {
    var mm = q[nx];
    if (!mm || typeof mm !== 'object') { delete q[nx]; return; }
    Object.keys(mm).forEach(function(k) { if (!mm[k] || now - mm[k][0] >= 86400000) delete mm[k]; });
    if (!Object.keys(mm).length && nx !== from) delete q[nx];
  });
  var m = q[from] = q[from] || {};
  if (!m[id]) m[id] = [now, size]; else if (size > m[id][1]) m[id] = [m[id][0], size];
}
// S10 CAMBIOS (revisora 05:08, punto 1): Wi-Fi Direct (y cualquier camino) solo acepta un grande si el ENLACE autenticado (su NEXO ID) es el
// «from» declarado; con el enlace vacío o de otro, no (antes caía al «from» de la oferta y se saltaba p3/p4).
export function bigEnlaceOk(linkNx, from) { var l = _nid(linkNx), f = _nid(from); return !!l && !!f && l === f; }
// S10 (P-29, p2 + c2): el SHA-256 del .enc de un grande, de la meta cifrada E2E de su mensaje (big.h); '' = build vieja o el mensaje
// aún no llegó (se recibe como antes y se anota). Lo usan LAN/L2 (bigServe) y Wi-Fi Direct (wifiDirectHost): un solo sitio.
// F13a-2: el big entero de la meta E2E del mensaje de ese emisor (null si aún no llegó); own = mensaje propio (nunca vale como oferta)
function _bigDeMsg(m) {
  var big = m.attachmentMeta && m.attachmentMeta.big;
  if (!big) { try { var w = JSON.parse(m.content || m.text || ''); big = w && w.payload === 'big' && w.meta && w.meta.big; } catch (e) { big = null; } }
  return big && typeof big === 'object' ? big : null;
}
export function bigBigDe(from, id) {
  return _vaultLoadMessages(from).catch(function() { return []; }).then(function(msgs) {
    var m = (msgs || []).find(function(x) { return (x.msgId || x.messageId || x.id) === id; });
    // #3481: el receptor guarda el grande con la meta en el contenido (el JSON del mensaje, ya abierto E2E), no en attachmentMeta
    var big = m && _bigDeMsg(m);
    return big ? { big: big, own: !!(m._own || m.isOwn) } : null;
  });
}
// F13a-2: el big de la meta E2E para una oferta 'gq'/'wq'; con esperar (ms:1) se mira cada 0,5 s hasta OFERTA_ESPERA_MS (el mensaje
// pudo ir por internet y el aviso por Bluetooth). Nunca un mensaje propio. null = no llegó (o build vieja sin ms).
// F-7a: un grande de GRUPO nunca lleva la oferta sellada en el 1-a-1 (send.js !inGroup): sin ms:1 (si no, el receptor la busca en su
// chat 1-a-1 y dice «sin oferta» para siempre). Grupo = marca en memoria de group_media o la meta persistida de group_sync (st[id].g).
export function bigEsDeGrupo(bigs, id) {
  if (bigs && bigs._grp && bigs._grp[id]) return true;
  var gs = bigs && bigs.ble && bigs.ble.groups, st = gs && gs.st && gs.st[id];
  return !!(st && st.g);
}
// F-7c (7 y 8): el mensaje de un grande de GRUPO está en el chat del grupo, no en el 1 a 1 de quien lo sirve: sin mirarlo ahí se recibía sin
// comprobar su SHA-256, y si el aviso pedía la oferta (ms:1) se contestaba «sin oferta» para siempre. Solo el h (en grupo no hay tubería), de
// los grupos en que estamos los dos, y solo del mensaje de QUIEN LO SIRVE (siempre su autor): con el de otro, cualquiera que copie el id
// pondría un h falso y se borraría el archivo bueno
function _bigDeGrupo(from, id) {
  var gs = typeof window !== 'undefined' && window.bleInterface && window.bleInterface.groups, list = (gs && gs.list) || {}, f = _nid(from);
  var gids = Object.keys(list).filter(function(g) { return list[g] && !list[g].left && !list[g].inv && !list[g].kicked && (list[g].members || []).map(_nid).indexOf(f) >= 0; });
  return gids.reduce(function(p, gid) {
    return p.then(function(ya) {
      return ya || _vaultLoadMessages(gid).catch(function() { return []; }).then(function(l) {
        var m = (l || []).find(function(m) { var k = String(m.msgId || m.messageId || m.id || ''); return !m._own && !m.isOwn && _nid(m.senderNexoId) === f && (k === id || k.indexOf(id + '.nx') === 0) && _bigDeMsg(m); });
        var big = m && _bigDeMsg(m);
        return big ? { h: big.h } : null;
      });
    });
  }, Promise.resolve(null));
}
export var OFERTA_ESPERA_MS = 6000;
export function bigOfertaDe(from, id, esperar, ms) {
  var hasta = Date.now() + (ms == null ? OFERTA_ESPERA_MS : ms);
  var mira = function() {
    return bigBigDe(from, id).then(function(r) { return r || _bigDeGrupo(from, id).then(function(b) { return b ? { big: b, own: false } : null; }); }).then(function(r) {
      if (r && !r.own) return r.big;
      if (!esperar || Date.now() >= hasta) return null;
      return new Promise(function(res) { setTimeout(res, 500); }).then(mira);
    });
  };
  return mira();
}
export function bigShaDe(from, id) {
  return bigBigDe(from, id).then(function(r) {
    var big = r ? r.big : null;
    var h = big && typeof big.h === 'string' && /^[0-9a-f]{64}$/i.test(big.h) ? big.h : '';
    if (!h) console.warn('[BIG] ' + id + ' de ' + from + ' sin h (build vieja o mensaje aún no llegado): sin comprobar el contenido');
    return h;
  });
}
function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _hex(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function _sliceB64(file, start, end) {
  return new Promise(function(resolve, reject) {
    var r = new FileReader();
    r.onload = function() { var s = String(r.result || ''); resolve(s.substring(s.indexOf(',') + 1)); };
    r.onerror = function() { reject(r.error || new Error(t('misc_big_read_fail', 'no se pudo leer'))); };
    r.readAsDataURL(file.slice(start, end));
  });
}

var WIFI_OFF_RE = /wi-?fi apagado|^el otro no puede \(.*wi-?fi/i; // i18n-ok: mensaje interno de wifi_direct.js
var WAIT_RETRY_MS = 15000;          // cada cuánto se reintenta un archivo que espera el Wi-Fi del otro
var WAIT_MAX_MS = 6 * 3600000;      // y hasta cuándo (luego «No se pudo enviar · Toca para reintentar»)

export class BigFiles {
  constructor(ble) {
    this.ble = ble;
    this.peers = new Set();     // NEXO ID que entienden archivos grandes (kx con bg:1)
    this.st = {};               // id → { dir:'out'|'in', state, bytes, total, nx } (en memoria) + persistente: done/failed
    this.saved = {};            // id → 'sent' | 'got' (persistente)
    this.out = new Map();       // id → { onAccept, onNo } (ofertas propias por el mismo Wi-Fi / L2CAP)
    this.l2Ok = false;          // este teléfono puede usar L2CAP (Android 10+; nativo 2758)
    this.l2Peers = new Set();   // NEXO ID que lo anuncian ('l2' en el kx)
    this._init();
  }

  _init() {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.addListener !== 'function') return;
    pl.addListener('onBigProgress', function(ev) { self._progress(ev); });
    pl.addListener('onBigDone', function(ev) { self._done(ev); });
    // CAMINOS §6 (apuntado 3, 07-12; lanespera.js): lo que espera el Wi-Fi sale AL MOMENTO en que aparece un camino con ese contacto
    // (mismo Wi-Fi, Bluetooth listo para L2CAP…), no al siguiente reloj de 15 s (medido 12,8 s de espera con el Wi-Fi ya listo)
    try { if (typeof window !== 'undefined') window.addEventListener('nexo:ble:linkChange', function(e) { self.kick(e && e.detail && e.detail.nexoId); }); } catch (e) {}
    if (typeof pl.l2Info === 'function') pl.l2Info().then(function(r) { self.l2Ok = !!(r && r.ok); }).catch(function() {});
    if (typeof pl.loadFromFile === 'function') pl.loadFromFile({ filename: STATE_FILE }).then(function(r) {
      if (r && r.exists && r.content) try { self.saved = Object.assign(JSON.parse(r.content) || {}, self.saved); } catch (e) {}
    }).catch(function() {});
  }
  _save() { var pl = _plugin(); if (pl && typeof pl.saveToFile === 'function') pl.saveToFile({ filename: STATE_FILE, content: JSON.stringify(this.saved) }).catch(function() {}); }

  markPeer(nx) { if (nx) this.peers.add(_nid(nx)); }
  unmarkPeer(nx) { if (nx) this.peers.delete(_nid(nx)); }
  markL2(nx, on) { if (!nx) return; if (on) this.l2Peers.add(_nid(nx)); else this.l2Peers.delete(_nid(nx)); }
  // F13a-2: quién entiende la tubería (kx bp:1) y si este teléfono la tiene (nativo con bigSetH); con un par viejo, en serie como siempre (c2)
  markPipe(nx, on) { if (!nx) return; this.pipePeers = this.pipePeers || new Set(); if (on) this.pipePeers.add(_nid(nx)); else this.pipePeers.delete(_nid(nx)); }
  pipeOk() { var pl = _plugin(); return !!(pl && typeof pl.bigSetH === 'function' && typeof pl.bigBegin === 'function'); }
  pipeWith(nx) { return this.pipeOk() && !!this.pipePeers && this.pipePeers.has(_nid(nx)); }

  // Conexión Bluetooth lista con ese contacto (no lan:/net:, que también resuelve _resolveDeviceIdForNexoId)
  _bleReady(nx) { var ble = this.ble; return ble && typeof ble._bleReadyFor === 'function' ? ble._bleReadyFor(nx) : null; }

  // 3260 (dueño 20-11: «por arriba de 5 MB sí o sí tiene que entrar el Wi-Fi Direct»): al elegir camino para un archivo grande se anota
  // si salió por Wi-Fi Direct y, si no, POR QUÉ no (el diagnóstico lo suma en «Wi-Fi Direct en archivos…»)
  _noteRoute(nx, via, bytes) {
    try {
      var wd = this.ble && this.ble.wifiDirect, note = (typeof window !== 'undefined') && window.NEXO_noteWd;
      if (!wd || typeof note !== 'function') return;
      if (via === 'wd') { note('use', { why: 'archivo grande' }); return; }
      var dev = typeof this._dev === 'function' ? this._dev(nx, 'wd') : null, w = (dev && typeof wd._whyNot === 'function') ? wd._whyNot(dev, bytes, true) : null;
      var por = (w && (w.no || 'sí podía')) || 'sin dato';
      note('no', { why: 'archivo grande por ' + (via === 'lan' ? 'el mismo Wi-Fi' : via === 'l2' ? 'Bluetooth L2CAP' : 'ningún camino') + ': ' + por });
    } catch (e) {}
  }

  _enlace() { var c = this.ble && this.ble.caminos; return (c && c.enlace) || null; } // F-38
  // Camino para un archivo grande con este contacto ahora: 'lan' (prioridad, reglas del dueño), 'wd', 'l2' o null.
  // F5 (auditoría de caminos, 07-12): el ORDEN lo decide elegir() (src/core/ruta/elegir.js, el único decisor; antes vivía aquí): es su
  // orden de ARCHIVO sin internet (un archivo de más de ~22 MB aún no va por internet: netArchivo false) = Wi-Fi local → Wi-Fi Direct →
  // Bluetooth (aquí, su canal rápido L2CAP: un archivo grande nunca va en trozos). Aquí solo se dan los hechos.
  route(nexoId) {
    var nx = _nid(nexoId), ble = this.ble;
    if (!this.peers.has(nx) || !ble) return null;
    var h = { netArchivo: false, l2: true };
    h.lan = !!(ble.lan && ble.lan.canReach(nx));
    h.wd = !!(ble.wifiDirect && ble.wifiDirect.canReach(nx, true)); // 3260: aunque haya fallado hace poco (no hay otro camino para esto)
    h.ble = !!(this.l2Ok && this.l2Peers.has(nx) && this._bleReady(nx));
    // F-38 (apagado: nunca hay): el enlace por Wi-Fi Aware no va antes que el Wi-Fi Direct, solo antes que el Bluetooth
    var ae = this._enlace(), porAw = h.lan && !!ae && ae.va(nx);
    if (porAw) h.lan = false;
    if (porAw && ae.enDirecto()) h.wd = false; // F-255: Wi-Fi Direct lo tiene la llamada: el archivo va por el mismo enlace
    var c = elegir(h, 'file').orden[0];
    if (porAw && c !== 'wd' && ae.grandeOk(nx)) return 'lan';
    return c === 'ble' ? 'l2' : (c === 'lan' || c === 'wd') ? c : null;
  }

  // 24-11 (dueño, 3b): el contacto entiende archivos grandes y está cerca por Bluetooth, pero ahora no hay camino rápido (su Wi-Fi
  // apagado…): el archivo SÍ se acepta y espera («Esperando el Wi-Fi del otro»)
  waitsWifi(nexoId) {
    var nx = _nid(nexoId);
    if (!nx || !this.peers.has(nx)) return false;
    try { return !!this._bleReady(nx) || !!(this.ble && this.ble.wifiDirect && this.ble.wifiDirect.peers && this.ble.wifiDirect.peers.has(nx)); } catch (e) { return false; }
  }

  // Estado para la tarjeta del chat
  state(id) {
    var s = this.st[id];
    if (s) return s;
    if (this.saved[id] === 'sent' || this.saved[id] === 'got') return { state: 'done', dir: this.saved[id] === 'sent' ? 'out' : 'in' };
    return null;
  }

  _emit(id) {
    try { window.dispatchEvent(new CustomEvent('nexo:big', { detail: Object.assign({ id: id }, this.state(id) || {}) })); } catch (e) {}
  }
  _set(id, o) {
    var cur = this.st[id] = Object.assign(this.st[id] || {}, o);
    if (cur.dir === 'out') cur.pctMax = bigPctMax(cur.pctMax, cur, o.state === 'preparing' && !o.bytes); // F13a: la barra de lo que sale nunca baja (solo preparar desde cero la reinicia)
    this._emit(id);
  }

  // 1. Cifrar a disco por trozos (la app nunca tiene el archivo entero). Devuelve la clave.
  // F13a-2 (opts.pipe = la parte sellada de big_pipe.bigPipeOffer, opts.onBegun(key)): con un par que la entiende, el envío empieza en
  // cuanto el nativo abre el .enc (onBegun) y lee solo registros enteros ya escritos; el h sale al final por la acción 'bh' (send.js)
  prepare(file, id, opts) {
    var self = this, pl = _plugin(), key = _hex(32), pipe = opts && opts.pipe;
    if (!pl || typeof pl.bigBegin !== 'function') return Promise.reject(new Error(t('misc_big_version_cannot', 'esta versión no puede')));
    self._set(id, { dir: 'out', state: 'preparing', bytes: 0, total: file.size });
    var tPrep = Date.now(); // 3258: cuánto tarda cifrar a disco (diagnóstico del dueño 20-11: 153 MB tardaron ~30 s en prepararse y 6 s en viajar por Wi-Fi Direct)
    self._pipe = self._pipe || {};
    var begin = pipe ? { id: id, key: key, size: file.size, pipe: true } : { id: id, key: key };
    return pl.bigBegin(begin).then(function(rb) {
      if (pipe) {
        // el largo que el nativo calculó tiene que ser el sellado en la oferta (si no, el receptor lo rechazaría registro a registro)
        if (!rb || rb.len !== pipe.len || rb.recs !== pipe.recs) throw new Error('tubería: el largo no cuadra'); // i18n-ok: registro
        self._pipe[id] = { len: pipe.len };
        if (opts && typeof opts.onBegun === 'function') { try { opts.onBegun(key); } catch (e) {} }
      }
      // 3317 (COLA 3, Wi-Fi Direct: preparar era el cuello de botella, ~5 MB/s): se lee el pedazo SIGUIENTE mientras el nativo cifra
      // el anterior (antes: leer, esperar al nativo, leer…). Un solo pedazo en el nativo a la vez y en orden: antes de mandar uno se
      // espera al anterior, así que el archivo cifrado queda igual y un fallo para todo.
      var pos = 0, pending = null;
      var step = function() {
        if (pos >= file.size) return pending || Promise.resolve();
        var start = pos, end = Math.min(pos + BIG_SLICE, file.size);
        pos = end;
        return _sliceB64(file, start, end).then(function(b64) {
          return (pending || Promise.resolve()).then(function() {
            pending = pl.bigAppend({ id: id, data: b64, last: end >= file.size }).then(function(r) {
              var up = r && typeof r.sha === 'string' ? { bytes: end, h: r.sha } : { bytes: end };
              if (pipe && (self.st[id] || {}).state !== 'preparing') delete up.bytes; // F13a-2: ya se envía; la barra la lleva el envío, no el cifrado
              self._set(id, up);
            });
            pending.catch(function() {}); // se atiende al esperar el siguiente (o al final)
            return step();
          });
        });
      };
      return step();
    }).then(function() {
      var secsP = Math.max(0.1, (Date.now() - tPrep) / 1000);
      delete self._pipe[id];
      console.log('[BIG] ' + id + ' preparado (' + Math.round(file.size / 1048576) + ' MB) en ' + (Math.round(secsP * 10) / 10).toString().replace('.', ',') + ' s = ' + (Math.round(file.size / 1048576 / secsP * 10) / 10).toString().replace('.', ',') + ' MB/s'); // i18n-ok: texto para el desarrollador
      return key;
    }, function(e) {
      delete self._pipe[id];
      self._set(id, { state: 'failed', error: e && e.message });
      throw e;
    });
  }

  _dev(nx, via) {
    if (via === 'lan') return 'lan:' + _nid(nx);
    if (via === 'l2' || via === 'wd') return this._bleReady(_nid(nx)); // 06-12 (hallazgo 1): Wi-Fi Direct se negocia SOLO por el Bluetooth directo, nunca por «net:»
    return null;
  }
  // Un aviso de control («gf», ya lo tengo) puede ir por cualquier camino listo, también internet
  _anyDev(nx) { var ble = this.ble; return ble && typeof ble._resolveDeviceIdForNexoId === 'function' ? ble._resolveDeviceIdForNexoId(nx) : null; }
  _ctl(dev, obj) {
    obj.v = 1; obj.from = _nid(this.ble && this.ble.localNexoId);
    return this.ble._sendMessageNative(dev, JSON.stringify(obj), null);
  }

  // 3. Mandar el archivo ya cifrado (también para reintentar). Resuelve cuando el otro lo tiene.
  // Ronda 2764 (grupos): el mismo archivo a varios, uno tras otro (una oferta a la vez por id)
  transfer(nexoId, id) {
    var self = this;
    self._q = self._q || {};
    var p = (self._q[id] || Promise.resolve()).catch(function() {}).then(function() { return self._transfer(nexoId, id); });
    self._q[id] = p;
    p.catch(function() {}).then(function() { if (self._q[id] === p) delete self._q[id]; });
    return p;
  }
  _transfer(nexoId, id) {
    var self = this, nx = _nid(nexoId), via = self.route(nx), pl = _plugin();
    // #99: un archivo muy grande (>~22 MB) por ahora solo va por un camino local (mismo Wi-Fi, Wi-Fi Direct o Bluetooth).
    // Por internet todavía no (Fase B: canal directo por Tor). Antes el fallo decía «sin camino» y no se entendía; ahora
    // queda claro y la tarjeta del chat lo muestra (nunca «enviada» sin enviarse).
    // 24-11 (dueño, 3b): con el contacto que SÍ entiende archivos grandes pero sin camino ahora (su Wi-Fi apagado, o el mío), el
    // archivo NO falla: espera («Esperando el Wi-Fi del otro») y se reintenta solo; así no se manda varias veces a mano.
    if (!via && self.peers.has(nx)) {
      self._esperaWifi(nx, id, 'sin camino ahora'); // i18n-ok: registro
      return Promise.reject(Object.assign(new Error('esperando el Wi-Fi'), { code: 'BIG_WAIT' }));
    }
    if (!via) {
      var msg = t('misc_big_toobig_a', 'Archivo muy grande (') + Math.round((((this.st[id] || {}).total) || 0) / 1048576) + t('misc_big_toobig_b', ' MB): por ahora solo se envía con el contacto cerca (mismo Wi-Fi, Wi-Fi Direct o Bluetooth); por internet todavía no.');
      self._set(id, { dir: 'out', state: 'failed', error: msg });
      return Promise.reject(Object.assign(new Error(msg), { code: 'BIG_NO_NET' }));
    }
    var tSend = 0, sendBytes = 0, ae = self._enlace(), porAw = via === 'lan' && !!ae && ae.va(nx);
    if (ae && via === 'l2') ae.paraGrande(nx); // F-38: sale ya por Bluetooth y, si se abre el enlace, _upgrade lo pasa
    return pl.bigStatus({ id: id }).then(function(s) {
      // F13a-2: mientras se cifra por tubería el .enc aún no está entero (have false) pero ya se manda: el total es el largo sellado
      var pp = self._pipe && self._pipe[id];
      if (!s || (!s.have && !pp)) throw new Error(t('misc_big_gone', 'ya no está en este teléfono'));
      if (pp) s = Object.assign({}, s, { bytes: pp.len });
      tSend = Date.now(); sendBytes = s.bytes;
      self._noteRoute(nx, via, s.bytes);
      // en un reintento por «esperando el Wi-Fi» la tarjeta no parpadea a «Enviando»: sigue esperando hasta que haya progreso real
      if (self._wait && self._wait[id]) self._set(id, { dir: 'out', total: s.bytes, nx: nx, via: via });
      else self._set(id, { dir: 'out', state: 'sending', bytes: 0, total: s.bytes, nx: nx, via: via, prep: via === 'wd' }); // F29: prep = el grupo de Wi-Fi Direct aún se monta («Preparando Wi-Fi Direct…»); el 1.er progreso lo quita
      console.log('[BIG] Enviando ' + id + ' a ' + nx + ' por ' + ({ lan: 'Wi-Fi', wd: 'Wi-Fi Direct', l2: 'Bluetooth (L2CAP)' })[via] + ' (' + Math.round(s.bytes / 1048576) + ' MB)');
      var grp = bigEsDeGrupo(self, id);
      if (via === 'wd') return self.ble.wifiDirect.sendBig(self._dev(nx, 'wd'), id, s.bytes, grp).catch(function(e) {
        if (e && e.code === 'WDP_FALTA_H') return; // F13a-2: ya tiene todo; el h va por 'bh' // i18n-ok
        if (e && e.code === 'WDP_NO_OFFER') e.code = 'BIG_NO_OFFER';
        throw e;
      });
      return new Promise(function(resolve, reject) {
        var tmr = setTimeout(function() { self.out.delete(id); console.warn('[BIG] ' + id + ': la oferta no tuvo acuse en ' + OFFER_TIMEOUT_MS / 1000 + ' s'); reject(Object.assign(new Error(t('misc_big_no_response', 'sin respuesta')), { code: 'BIG_NO_ANSWER' })); }, OFFER_TIMEOUT_MS); // i18n-ok: registro
        self.out.set(id, {
          onNo: function(why) {
            clearTimeout(tmr); self.out.delete(id);
            if (why === 'falta h') { resolve(); return; } // F13a-2: ya tiene todos los registros válidos; el h va por la acción 'bh' // i18n-ok
            if (why === 'sin oferta') { reject(Object.assign(new Error('sin oferta aún'), { code: 'BIG_NO_OFFER' })); return; } // i18n-ok: registro
            reject(Object.assign(new Error(t('misc_big_other_cannot', 'el otro no puede (') + (why || '?') + ')'), /^(ocupado|sin Wi-Fi)$/.test(why || '') ? { code: 'BIG_NO_ANSWER' } : {})); }, // F-83: ahora no; luego sí // i18n-ok: motivo de protocolo
          onAccept: function(p) {
            clearTimeout(tmr); self.out.delete(id);
            var from = p.have > 0 && p.have < s.bytes ? Math.floor(p.have) : 0; // G: el otro ya tiene esto de un intento cortado
            if (from) console.log('[BIG] ' + id + ': el otro ya tiene ' + Math.round(from / 1048576) + ' MB, se manda solo el resto'); // i18n-ok: registro
            if (via === 'l2') {
              if (!(p.psm > 0)) { reject(new Error(t('misc_big_other_no_channel', 'el otro no abrió el canal'))); return; }
              pl.bigSendL2({ id: id, deviceId: self._dev(nx, 'l2'), psm: p.psm, token: p.token, from: from }).then(resolve, reject);
            } else pl.bigSendLan({ id: id, nx: nx, port: p.port, token: p.token, from: from }).then(resolve, reject);
          }
        });
        // ms:1 = la oferta va sellada en el mensaje E2E: sin ella el receptor no acepta (no dice nada de tubería: n1); grupo: sin ms (F-7a)
        self._ctl(self._dev(nx, via), Object.assign({ type: 'gq', id: id, size: s.bytes, via: via }, grp ? {} : { ms: 1 })).catch(function(e) { clearTimeout(tmr); self.out.delete(id); reject(Object.assign(new Error('la oferta no salió: ' + (e && e.message)), { code: 'BIG_NO_ANSWER' })); }); // i18n-ok: registro
      });
    }).then(function() {
      // El socket confirmó que el otro tiene todos los bytes
      if (self._wait) delete self._wait[id];
      self.saved[id] = 'sent'; self._save();
      var secsT = tSend ? Math.max(0.1, (Date.now() - tSend) / 1000) : 0; // 3260: la tarjeta termina diciendo por dónde fue y a qué velocidad
      if (via === 'lan' && ae) ae.grandeListo(nx, sendBytes, secsT * 1000); // F-38: diagnóstico
      self._set(id, { state: 'done', via: via, mbps: secsT && sendBytes ? Math.round(sendBytes / 1048576 / secsT * 10) / 10 : 0 });
      console.log('[BIG] ' + id + ' entregado');
      if (typeof self.onSent === 'function') self.onSent(nx, id); // grupos (group_media.js)
    }, function(e) {
      // G (11-12): lo cortamos nosotros para pasarlo al Wi-Fi que volvió: sale otra vez por ahí y sigue desde lo que llegó
      if (self._switch && self._switch[id]) {
        delete self._switch[id];
        console.log('[BIG] ' + id + ': pasa de Bluetooth (L2CAP) a ' + ({ lan: 'Wi-Fi', wd: 'Wi-Fi Direct' })[self.route(nx)] + ' y sigue desde lo recibido'); // i18n-ok: registro
        return self._transfer(nx, id);
      }
      // F-38: por el enlace Aware no pasó (se cayó o no deja entrar otro puerto): por el camino de siempre, desde lo que ya llegó
      if (porAw && e && (e.code === 'BIG_SEND' || e.code === 'LAN_DOWN')) { ae.grandeMal(nx, e.message); return self._transfer(nx, id); }
      // Wi-Fi apagado (aquí o en el otro) o sin camino por ahora: queda esperando y se reintenta solo (no «No se pudo enviar»)
      // 06-12 (auditoría, hallazgo 7): por el código (WD_WIFI_OFF aquí, WDP_WIFI_OFF dicho por el otro); el texto solo sin código (build anterior)
      var wc = e && typeof e.code === 'string' && /^WDP?_/.test(e.code) ? e.code : '';
      if (e && e.code === 'BIG_NO_OFFER') { self._esperaWifi(nx, id, 'el otro aún no tiene la oferta'); throw e; } // F13a-2: su mensaje va por otro camino: se reintenta solo
      if (e && (e.wifiOff || wc === 'WD_WIFI_OFF' || wc === 'WDP_WIFI_OFF' || (!wc && WIFI_OFF_RE.test(String(e.message || ''))))) {
        self._esperaWifi(nx, id, e && e.message);
        throw e;
      }
      // F13a-hermano (16-12): el grupo de Wi-Fi Direct no llegó a formarse/conectar y NO salió ni un byte (WD_GROUP, WD_CONNECT, WD_TIMEOUT):
      // antes quedaba «failed» sin reloj y nunca llegaba; ahora espera y reintenta solo (tope WAIT_MAX_MS; al agotarlo «Toca para reintentar»)
      // F-131: lo mismo si el otro no acusó la oferta o la aceptó y no llegaron sus credenciales, o si él está ocupado o su grupo no se montó.
      // F-83: y por el mismo Wi-Fi o L2CAP, con la oferta sin contestar o sin salir
      if ((e && e.code === 'BIG_NO_ANSWER') || /^(WD_(GROUP|CONNECT|TIMEOUT|BUSY|NO_ACK|NO_CREDS)|WDP_(BUSY|GROUP))$/.test(wc)) { // F-89: WD_BUSY = aquí va otra transferencia (o cedimos el turno a una enorme): tampoco salió nada
        self._esperaWifi(nx, id, e && e.message);
        throw e;
      }
      self._set(id, { dir: 'out', state: 'failed', error: e && e.message });
      console.warn('[BIG] ' + id + ' no se pudo enviar: ' + (e && e.message));
      throw e;
    });
  }

  // Espera del Wi-Fi del otro (dueño 24-11, 3b): la tarjeta pasa a «waitwifi» y se reintenta cada WAIT_RETRY_MS (cualquier camino que
  // sirva: mismo Wi-Fi, Wi-Fi Direct, L2CAP) hasta WAIT_MAX_MS; pasado ese tiempo queda «No se pudo enviar · Toca para reintentar».
  _esperaWifi(nx, id, why) {
    var self = this, s = self.st[id] || {};
    self._wait = self._wait || {};
    var w = self._wait[id] || (self._wait[id] = { since: Date.now(), timer: null });
    if (w.timer) { clearTimeout(w.timer); w.timer = null; }
    if (Date.now() - w.since > ((typeof window !== 'undefined' && window.NEXO_BIG_WAIT_MAX_MS > 0) ? window.NEXO_BIG_WAIT_MAX_MS : WAIT_MAX_MS)) {
      delete self._wait[id];
      self._set(id, { dir: 'out', state: 'failed', error: why });
      console.warn('[BIG] ' + id + ' sigue sin camino tras ' + Math.round(WAIT_MAX_MS / 60000) + ' min: queda fallido'); // i18n-ok: registro
      return;
    }
    self._set(id, { dir: 'out', state: 'waitwifi', nx: nx, bytes: 0, total: s.total, error: why, prep: false });
    console.log('[BIG] ' + id + ' espera el Wi-Fi de ' + nx + ' (' + why + '): se reintenta solo'); // i18n-ok: registro
    if (self._grp && self._grp[id]) { delete self._wait[id]; return; } // 3337: de un grupo: reintenta el grupo (group_media.bigToGroup)
    var ms = (typeof window !== 'undefined' && window.NEXO_BIG_WAIT_MS > 0) ? window.NEXO_BIG_WAIT_MS : WAIT_RETRY_MS;
    w.timer = setTimeout(function() {
      w.timer = null;
      var cur = self.st[id];
      if (!cur || cur.state !== 'waitwifi') { delete self._wait[id]; return; }
      self.transfer(nx, id).then(function() { delete self._wait[id]; }, function() {});
    }, ms);
  }
  // Un camino nuevo con nx: reintenta ya lo que le espera, si ahora hay por dónde (si no, sigue el reloj). Lo que ya va, no se toca.
  kick(nexoId) {
    var self = this, nx = _nid(nexoId);
    if (nx) self._upgrade(nx);
    if (!nx || !self._wait) return;
    Object.keys(self._wait).forEach(function(id) {
      var c = self.st[id];
      if (!c || c.state !== 'waitwifi' || _nid(c.nx) !== nx || (self._q && self._q[id])) return;
      if (!self.route(nx)) return;
      console.log('[BIG] ' + id + ': ya hay camino con ' + nx + ', sale sin esperar al reloj'); // i18n-ok: registro
      self.retryNow(nx, id);
    });
  }
  // G (11-12, CI #3303: 24 MB por L2CAP ≈ 250 s porque el Wi-Fi volvió 1,5 s tarde): un archivo que va por el Bluetooth (L2CAP, ~100 KB/s)
  // se pasa al Wi-Fi o al Wi-Fi Direct en cuanto hay uno con ese contacto: se corta el canal (bigCancel) y sale por el camino rápido
  // desde lo que el otro ya tiene (reanudar). Nativo sin bigCancel (versión anterior): sigue por el Bluetooth como antes.
  _upgrade(nx) {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.bigCancel !== 'function') return;
    var via = self.route(nx);
    if (via !== 'lan' && via !== 'wd') return;
    Object.keys(self.st).forEach(function(id) {
      var c = self.st[id];
      if (!c || c.dir !== 'out' || c.state !== 'sending' || c.via !== 'l2' || _nid(c.nx) !== nx || (self._switch && self._switch[id])) return;
      self._switch = self._switch || {};
      self._switch[id] = true;
      console.log('[BIG] ' + id + ': ya hay ' + (via === 'lan' ? 'Wi-Fi' : 'Wi-Fi Direct') + ' con ' + nx + ', se deja el Bluetooth (L2CAP)'); // i18n-ok: registro
      pl.bigCancel({ id: id }).then(function(r) { if (!(r && r.cancelled) && self._switch) delete self._switch[id]; }, function() { if (self._switch) delete self._switch[id]; });
    });
  }
  // Un toque en la tarjeta: reintentar ya (sin esperar al reloj)
  retryNow(nx, id) {
    var w = this._wait && this._wait[id];
    if (w && w.timer) { clearTimeout(w.timer); w.timer = null; }
    return this.transfer(nx, id).catch(function() {});
  }

  // Paquetes de control ('g?'); true si era de archivos grandes
  handle(p, deviceId) {
    var self = this, pl = _plugin();
    if (!p || !/^g[qanfr]$/.test(p.type || '')) return false;
    var id = String(p.id || ''), from = _nid(p.from);
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return true;
    var o = self.out.get(id);
    if (p.type === 'ga') { if (o && o.onAccept && (p.port > 0 || p.psm > 0) && typeof p.token === 'string' && self.st[id] && (deviceId === self._dev(self.st[id].nx, self.st[id].via) || _nid(self.ble && self.ble._macToNexoId && self.ble._macToNexoId.get(String(deviceId || '').toLowerCase().replace(/[:-]/g, ''))) === _nid(self.st[id].nx))) o.onAccept(p); return true; } // T-E1: solo del enlace ofrecido
    if (p.type === 'gn') { if (o && o.onNo && self.st[id] && (deviceId === self._dev(self.st[id].nx, self.st[id].via) || _nid(self.ble && self.ble._macToNexoId && self.ble._macToNexoId.get(String(deviceId || '').toLowerCase().replace(/[:-]/g, ''))) === _nid(self.st[id].nx))) o.onNo(p.why); return true; }
    if (p.type === 'gf') return true;
    if (p.type === 'gr') {
      // El otro lo pide otra vez (se cortó) o, en un grupo, lo pide quien no tenía camino: solo si es nuestro y aún lo
      // tenemos; si ya va hacia él, nada (si va hacia otro miembro, se pone en cola)
      if (from && !(self.st[id] && self.st[id].state === 'sending' && self.st[id].nx === from)) self.transfer(from, id).catch(function() {});
      return true;
    }
    // 'gq': nos ofrecen un archivo grande por el mismo Wi-Fi o (via 'l2') por un canal L2CAP del Bluetooth
    var no = function(why) { self._ctl(deviceId, { type: 'gn', id: id, why: why }).catch(function() {}); };
    var l2 = p.via === 'l2';
    if (!pl || typeof (l2 ? pl.bigServeL2 : pl.bigServe) !== 'function' || (l2 && !self.l2Ok)) { no('no soportado'); return true; }
    if (!(p.size > 0) || p.size > BIG_MAX_BYTES * 1.1) { no('tamaño'); return true; }
    // Auditoría 23-11 (T-D1): cualquiera cerca podía ofrecer un «archivo grande» (hasta 1,1 GB por id, un canal y un hilo por oferta)
    // y llenar el disco. Ahora: solo de un contacto con clave; uno a la vez de cada contacto y como mucho BIG_IN_MAX a la vez; y un
    // archivo ya recibido no se vuelve a escribir encima.
    var bigKeyOk = from && self.ble && typeof self.ble._contactKey === 'function' && self.ble._contactKey(from);
    if (!bigKeyOk) { console.warn('[BIG] Oferta de ' + (from || '?') + ' (no es contacto): rechazada'); no('no es contacto'); return true; }
    // S10 (P-29, CONFIRMADO p3): el emisor es el NEXO ID del ENLACE autenticado (su dispositivo), no el «from» que dice la oferta: con él
    // se nombra el .enc/.part (sha256(emisor|id)), así nadie pisa ni reanuda el archivo de otro diciendo ser él
    var linkNx = self.ble && self.ble._macToNexoId ? _nid(self.ble._macToNexoId.get(String(deviceId || '').toLowerCase().replace(/[:-]/g, ''))) : '';
    var _nm = function(d) { return String(d || '').toLowerCase().replace(/[:-]/g, ''); }; // claves de _macToNexoId/_deviceStates: MAC normalizada (_normMac)
    if (_nm(deviceId) !== _nm(self._dev(from, l2 ? 'l2' : 'lan')) && linkNx !== from) { console.warn('[BIG] Oferta de ' + from + ' por un enlace que no es suyo: rechazada'); no('no es contacto'); return true; }
    if (self.saved[id] === 'got') { no('ya lo tengo'); return true; }
    var nIn = 0, fromBusy = false;
    Object.keys(self.st).forEach(function(k) { var x = self.st[k]; if (x && x.dir === 'in' && x.state === 'receiving' && k !== id) { nIn++; if (x.nx === from) fromBusy = true; } });
    if (fromBusy || nIn >= BIG_IN_MAX) { no('ocupado'); return true; }
    var q = self.saved['~q'] = (self.saved['~q'] && typeof self.saved['~q'] === 'object') ? self.saved['~q'] : {};
    if (!bigCuotaOk(q, from, id, p.size, Date.now())) { console.warn('[BIG] ' + from + ' pasó su cuota de 24 h: oferta ' + id + ' rechazada'); no('cuota'); return true; }
    if (!l2 && (!self.ble.lan || !self.ble.lan.canReach(from))) { no('sin Wi-Fi'); return true; }
    var token = _hex(16);
    // (la cuota se anota al terminar con éxito: _done)
    self._set(id, { dir: 'in', state: 'receiving', bytes: 0, total: p.size, nx: from, via: l2 ? 'l2' : 'lan' });
    // S10 (P-29, p2 + c2): el SHA-256 del .enc sale de la meta cifrada E2E del mensaje (big.h); sin él (build vieja o el mensaje aún no
    // llegó) se recibe como antes y se anota; con él, uno que no coincida no da 'got' (se borra y se pide de 0)
    // F13a-2: con ms:1 la oferta (clave, h o tubería) viene sellada en el mensaje E2E: se espera a que llegue (puede ir por otro camino)
    (self._ofertaDe || bigOfertaDe)(from, id, !!p.ms).then(function(big) { // _ofertaDe: solo pruebas
      if (p.ms && !big) { var eNo = new Error('sin oferta'); eNo.code = 'BIG_NO_OFFER'; throw eNo; } // i18n-ok: motivo de protocolo al emisor
      var args = { id: id, token: token, from: from }, h = big && typeof big.h === 'string' && /^[0-9a-f]{64}$/i.test(big.h) ? big.h : '';
      if (h) args.sha = h; else console.warn('[BIG] ' + id + ' de ' + from + ' sin h (build vieja, mensaje aún no llegado o tubería): h al final');
      var pipe = bigPipeArgs(big);
      if (pipe) { if (pipe.len !== p.size) { var eT = new Error('tamaño'); eT.code = 'BIG_NO_OFFER_SIZE'; throw eT; } args.pipe = pipe; } // i18n-ok: motivo de protocolo
      return l2 ? pl.bigServeL2(args) : pl.bigServe(args);
    }).then(function(r) {
      // S10 CAMBIOS (revisora 05:08, punto 2): el nativo ya tenía el .enc completo y con el SHA esperado (la app murió antes de anotar 'got'): ya lo tiene, bigDone repara 'got'
      if (r && r.ya) return;
      // F13a-2: ya están todos sus registros (válidos) y solo falta el h: no se abre canal; el emisor da por entregado y el h llega por 'bh'
      if (r && r.falta === 'h') { self._set(id, { dir: 'in', state: 'incompleto' }); no('falta h'); return; } // i18n-ok: motivo de protocolo al emisor
      // G (11-12): lo que ya llegó de este archivo en un intento cortado (nativo con reanudar; uno anterior no lo dice → desde 0)
      var have = r && r.have > 0 && r.have < p.size ? r.have : 0;
      return self._ctl(deviceId, l2 ? { type: 'ga', id: id, psm: r.psm, token: token, have: have } : { type: 'ga', id: id, port: r.port, token: token, have: have });
    }).catch(function(e) {
      // S10 CAMBIOS (revisora 05:08, punto 2): «ya existe» sin SHA con que comprobarlo = ya lo tengo (no es un fallo): se contesta limpio
      if (e && e.code === 'BIG_EXISTS') { self._set(id, { dir: 'in', state: 'done' }); no('ya lo tengo'); return; }  // i18n-ok: motivo de protocolo al emisor
      if (e && e.code === 'BIG_NO_OFFER') { self._set(id, { dir: 'in', state: 'failed', error: 'sin oferta' }); no('sin oferta'); return; } // i18n-ok: motivo de protocolo
      if (e && e.code === 'BIG_NO_OFFER_SIZE') { self._set(id, { dir: 'in', state: 'failed', error: 'tamaño' }); no('tamaño'); return; } // i18n-ok: motivo de protocolo
      self._set(id, { state: 'failed', error: e && e.message }); no(e && e.message);
    });
    return true;
  }

  // Receptor: pedirlo otra vez (tarjeta "Toca para pedirlo")
  request(nexoId, id) {
    var nx = _nid(nexoId), via = this.route(nx);
    if (!via) return false;
    this._set(id, { dir: 'in', state: 'waiting' });
    this._ctl(this._dev(nx, via), { type: 'gr', id: id }).catch(function() {});
    return true;
  }

  _progress(ev) {
    if (!ev || !ev.id) return;
    var s = this.st[ev.id] || {};
    this._set(ev.id, { dir: ev.dir, bytes: ev.bytes, total: ev.total, state: s.state === 'done' ? 'done' : (ev.dir === 'in' ? 'receiving' : 'sending'), prep: false });
  }

  _done(ev) {
    if (!ev || !ev.id) return;
    if (ev.dir === 'in' && this.ble && this.ble.wifiDirect && typeof this.ble.wifiDirect.bigFinished === 'function') this.ble.wifiDirect.bigFinished(ev.id, ev.ok, ev.error);
    if (ev.dir === 'in') {
      if (ev.ok) {
        // F13a-2: todos los registros válidos pero sin h todavía: «incompleto» (nunca 'got' ni abrir; nunca entregado por tiempo)
        if (ev.esperaH) { this._set(ev.id, { dir: 'in', state: 'incompleto' }); console.log('[BIG] ' + ev.id + ': todo llegó, falta su h (incompleto)'); return; }
        this.saved[ev.id] = 'got';
        var s0 = this.st[ev.id];
        if (s0 && s0.nx && s0.total > 0) { var q0 = this.saved['~q'] = (this.saved['~q'] && typeof this.saved['~q'] === 'object') ? this.saved['~q'] : {}; bigCuotaAnota(q0, s0.nx, ev.id, s0.total, Date.now()); } // S10 CAMBIOS punto 3
        this._save();
        this._set(ev.id, { dir: 'in', state: 'done' });
        console.log('[BIG] Recibido ' + ev.id);
        var s = this.st[ev.id];
        if (s && s.nx) { var rt = this.route(s.nx), dev = (rt && this._dev(s.nx, rt)) || this._anyDev(s.nx); if (dev) this._ctl(dev, { type: 'gf', id: ev.id }).catch(function() {}); }
      } else if (this.saved[ev.id] === 'got') { // un intento anterior que acaba tarde: ya lo tengo entero
        console.log('[BIG] ' + ev.id + ': acaba tarde un intento anterior (' + ev.error + '); ya lo tengo'); // i18n-ok: registro
      } else {
        this._set(ev.id, { dir: 'in', state: 'failed', error: ev.error });
        console.warn('[BIG] Recepción de ' + ev.id + ' fallida: ' + ev.error);
      }
    }
    // dir 'out': lo resuelve la promesa de transfer (bigSendLan / wifiDirectSend)
  }

  open(id, key, name, mime, sealedLen) {
    var pl = _plugin();
    if (!pl || typeof pl.bigOpen !== 'function') return Promise.reject(new Error(t('misc_big_version_cannot_open', 'esta versión no puede abrirlo')));
    var a = { id: id, key: key, name: name, mime: mime, store: isStoreBuild() }; if (sealedLen > 0) a.len = sealedLen; // F13a-2: el AD de la tubería lleva el largo sellado
    return pl.bigOpen(a); // I-S1 (23-11): el nativo también sabe si es la versión de tienda
  }
}

export function createBigFiles(ble) { return new BigFiles(ble); }
