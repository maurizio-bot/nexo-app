/**
 * ble_rid.js v1.0 (ronda 2755, plan del dueño punto 4) — ID Bluetooth rotativo.
 * Antes cada teléfono anunciaba su NEXO ID en el aire: cualquiera con un escáner podía seguir a una persona.
 * Ahora anuncia un código que cambia cada 15 min y que solo reconocen sus contactos:
 *   clave = SHA-256("nexo-rid-key|" + clave pública E2E)        (los contactos la tienen; un extraño no)
 *   código = "R" + base32(HMAC-SHA256(clave, "nexo-rid|" + época))[0..9]   época = segundos / 900
 * La parte nativa (BleService, RidToken.kt) calcula el mismo código y lo cambia sola aunque la app esté cerrada.
 * Las builds anteriores esperan "NX…" y lo ignoran sin más (siguen viéndonos al conectar nosotros con ellas).
 * El NEXO ID se anuncia (visible) solo mientras está abierto "Agregar" (5 min) o si aún no hay contactos.
 * v2.0 (seguridad 07-12): la llave sale de un secreto que solo tienen mis contactos aceptados (ver «RID v2» abajo).
 */
var B32 = 'abcdefghijklmnopqrstuvwxyz234567';
export var RID_VISIBLE_MS = 5 * 60000;

function _epochS() { return (typeof window !== 'undefined' && Number(window.NEXO_RID_EPOCH_S)) || 900; }
function _hex(u8) { return Array.from(u8).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function _unhex(h) { var o = new Uint8Array(h.length / 2); for (var i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; }
function _utf8(s) { return new TextEncoder().encode(s); }
function _subtle() { return (typeof crypto !== 'undefined' && crypto.subtle) || null; }

export function ridEpoch(now) { return Math.floor((now || Date.now()) / 1000 / _epochS()); }
export function ridEpochSeconds() { return _epochS(); }
export function ridIsToken(s) { return typeof s === 'string' && s.length === 10 && s.charAt(0) === 'R' && /^R[a-z2-7]{9}$/.test(s); }

// Clave de los códigos de quien tiene esta clave pública (hex, 64)
export async function ridKey(pubB64) {
  if (!pubB64 || !_subtle()) return null;
  return _hex(new Uint8Array(await _subtle().digest('SHA-256', _utf8('nexo-rid-key|' + pubB64))));
}

export async function ridToken(keyHex, epoch) {
  var k = await _subtle().importKey('raw', _unhex(keyHex), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  var h = new Uint8Array(await _subtle().sign('HMAC', k, _utf8('nexo-rid|' + epoch)));
  // 9 caracteres de 5 bits = 45 bits
  var out = 'R', acc = 0, bits = 0, i = 0;
  while (out.length < 10) {
    acc = (acc << 8) | h[i++]; bits += 8;
    while (bits >= 5 && out.length < 10) { bits -= 5; out += B32.charAt((acc >> bits) & 31); }
    acc &= (1 << bits) - 1;
  }
  return out;
}

// ===== RID v2 (seguridad 07-12, hueco 1: rastreo pasivo por el aire) =====
// PORQUÉ: la llave v1 sale de la clave PÚBLICA, que circula sin ser contacto (kx al escanear, tarjetas, presencia): cualquiera que la
// tuviera calculaba mis códigos y me seguía. La v2 sale de un secreto que SOLO yo calculo, HMAC(DH(mi privada, mi pública), sal|g)
// (cuadrado de Diffie-Hellman: sin mi privada no se puede), y se le da cifrada (E1, ble_keys `_sendKx`) solo a mis contactos aceptados.
// Al borrar un contacto, g sube: llave nueva que el borrado no tiene (los demás la reciben en su siguiente kx).
// Lo que se guarda (sal, g, desde cuándo) no es secreto: sin mi privada no sirve.
var R2_STORE = 'nexo_rid2', RID2_SALT = '6e65786f72696432'; // «nexorid2»
export var RID2_TRANSITION_MS = 14 * 86400000; // ventana: un contacto que aún no dijo qué build tiene cuenta como build vieja
export var RID2_OLD_MS = 30 * 86400000;        // un contacto visto con build vieja hace menos de esto obliga a seguir con v1
export function ridMyState(now) {
  var st = null;
  try { st = JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(R2_STORE)) || 'null'); } catch (e) { st = null; }
  if (!st || typeof st.s !== 'string' || !/^[0-9a-f]{16,64}$/.test(st.s) || !(st.g >= 0)) {
    // Sal FIJA (revisión previa 07-12, fenix3 F4): el secreto ya es el DH propio (sin mi privada no se calcula); una sal al azar no añadía
    // nada y, al recuperar la cuenta o pasarla a otro teléfono (que no copia este almacenamiento), daba OTRA llave v2 que mis contactos
    // no conocían: nadie me reconocía por Bluetooth. Con la misma identidad, la misma llave (solo g la cambia al borrar un contacto)
    st = { s: RID2_SALT, g: 0, t0: now || Date.now() };
    try { localStorage.setItem(R2_STORE, JSON.stringify(st)); } catch (e) {}
  }
  return st;
}
// Borré un contacto: llave nueva (la vieja la conoce él)
export function ridRotate() {
  var st = ridMyState();
  st.g = (Number(st.g) || 0) + 1;
  try { localStorage.setItem(R2_STORE, JSON.stringify(st)); } catch (e) {}
  return st.g;
}
// Llave v2 (hex 64, misma forma que la v1: el nativo la usa igual) desde el secreto DH propio (bytes)
export async function ridKey2(dhBytes, salt, g) {
  if (!dhBytes || !_subtle()) return null;
  var k = await _subtle().importKey('raw', dhBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return _hex(new Uint8Array(await _subtle().sign('HMAC', k, _utf8('nexo-rid2|' + salt + '|' + g))));
}
export function ridIsKey(h) { return typeof h === 'string' && /^[0-9a-f]{64}$/.test(h); }
// ¿Hay que seguir anunciando el código v1 (de la clave pública)? Solo mientras algún contacto aceptado pueda tener una build que no
// entiende la v2: uno visto con build vieja hace < 30 días, o uno que aún no lo dijo dentro de la ventana de 14 días desde que este
// teléfono tiene la v2. «Entiende la v2» (c.r2) solo lo marca una llave v2 suya que se pudo abrir (no se puede falsear).
export function ridNeedsV1(contacts, st, now) {
  now = now || Date.now();
  return (contacts || []).some(function(c) {
    if (!c || !c.publicKey || c.pendingKey || c.r2 === 1) return false;
    return (c.r1 && now - c.r1 < RID2_OLD_MS) || now - (Number(st && st.t0) || 0) < RID2_TRANSITION_MS;
  });
}
// Llaves con las que puede anunciarse un contacto (v2 si me la dio; v1 siempre: puede seguir en transición)
export async function ridKeysOf(c) {
  var out = [];
  if (c && ridIsKey(c.rk2)) out.push(c.rk2);
  var k1 = c && c.publicKey ? await ridKey(c.publicKey) : null;
  if (k1) out.push(k1);
  return out;
}

// Seguridad 07-12 (hueco 3): marca del Wi-Fi local (lan.js / LanBeacon.kt) con la MISMA llave v2 y otra etiqueta: cambia cada época
// (15 min) en vez de cada día, y solo la reconocen mis contactos. 16 hex (lo que espera LanBeacon). RidToken.lanToken hace lo mismo.
export async function lanToken3(keyHex, epoch) {
  var k = await _subtle().importKey('raw', _unhex(keyHex), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return _hex(new Uint8Array(await _subtle().sign('HMAC', k, _utf8('nexo-lan3|' + epoch)))).substring(0, 16);
}

// Códigos de los contactos de la época anterior, la actual y la siguiente (relojes algo desfasados)
export class RidBook {
  constructor() { this.map = new Map(); this.epoch = -1; this.sig = ''; this._busy = null; }
  // contacts: [{ nexoId, publicKey }]
  // EDC cambio 9 (07-12): la app lo llama con CADA aviso de un NEXO que no reconoce (_ridFound); en una multitud, cientos por segundo, y
  // cada vez armaba la firma de TODA la libreta (filtrar + unir cada clave: ~60 KB con 600 contactos). Ahora, con la MISMA lista (el vault
  // da una lista nueva al guardar un contacto) y la misma época, como mucho una firma cada SIG_MS. Prueba tests/sim/multitudjs.js U1.
  async refresh(contacts, force) {
    var e = ridEpoch(), now = Date.now();
    if (this._busy) return this._busy;
    if (!force && e === this.epoch && contacts === this._list && now - (this._listAt || 0) < RidBook.SIG_MS) return;
    var list = (contacts || []).filter(function(c) { return c && c.publicKey && (c.nexoId || c.deviceUUID); });
    var sig = list.map(function(c) { return (c.nexoId || c.deviceUUID) + ':' + c.publicKey + (c.rk2 ? ':' + c.rk2 : ''); }).join(',');
    this._list = contacts; this._listAt = now;
    if (!force && e === this.epoch && sig === this.sig) return;
    var self = this;
    this._busy = (async function() {
      var m = new Map();
      for (var i = 0; i < list.length; i++) {
        var keys = await ridKeysOf(list[i]);
        for (var j = 0; j < keys.length; j++) for (var d = -1; d <= 1; d++) m.set(await ridToken(keys[j], e + d), list[i].nexoId || list[i].deviceUUID);
      }
      self.map = m; self.epoch = e; self.sig = sig;
    })().finally(function() { self._busy = null; });
    return this._busy;
  }
  lookup(token) { return this.map.get(token) || null; }
  static get SIG_MS() { return 30000; }
  // Para Jump: los códigos de ahora de un contacto (el puente los busca al escanear). pubOrContact: su clave pública (v1, un no-contacto
  // que dijo quién es) o el contacto entero (también su llave v2 si me la dio)
  async tokensFor(pubOrContact) {
    var keys = typeof pubOrContact === 'string' ? [await ridKey(pubOrContact)] : await ridKeysOf(pubOrContact), e = ridEpoch(), out = [];
    for (var j = 0; j < keys.length; j++) if (keys[j]) for (var d = -1; d <= 1; d++) out.push(await ridToken(keys[j], e + d));
    return out;
  }
}
