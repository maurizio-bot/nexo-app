/**
 * wd_sube.js — F-140: un archivo que ya va por Bluetooth pasa al Wi-Fi Direct cuando este se puede (se encendió el Wi-Fi que faltaba, o se
 * tocó «Reintentar»). Solo si lo que queda aún compensa (la misma cuenta de siempre: wifi_direct.eligible). Mismo id y mismo contenido ya
 * cifrado: quien recibe no lo guarda dos veces; si el Wi-Fi Direct falla, sigue por Bluetooth como siempre.
 */
function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
var CADA_MS = 30000, _visto = new Map(); // id → cuándo se pasó: un «encendido» repetido o falso no puede cortar el Bluetooth una y otra vez
export function subeArchivos(wd, nx, aMano) {
  var ack = wd.ble && wd.ble.ackSystem, algo = false;
  if (!ack || !ack.outgoingStreams) return false;
  var sirve = function(dev, dn, m, faltan) {
    return !(m && (m.dst || m.fwd || m.type === 'fenix')) && !/^(net|lan):/i.test(String(dev)) && _nid(dn || ack._resolveNexoId(dev)) === nx && wd.eligible(dev, faltan);
  };
  // Uno a la vez (Wi-Fi Direct lleva uno): al acabar, el siguiente
  var reciente = function(id) { return !aMano && Date.now() - (_visto.get(id) || 0) < CADA_MS; };
  var pasa = function(id, dev, data, m, res, rej) {
    algo = true;
    _visto.set(id, Date.now()); if (_visto.size > 200) _visto.delete(_visto.keys().next().value);
    console.log('[WIFI-DIRECT] ' + id + ': iba por Bluetooth y ya se puede: pasa a Wi-Fi Direct'); // i18n-ok: registro
    ack._sendFileBest(dev, id, data, m && m._att ? ack._sinMarca(m) : m).then(function() { res(); subeArchivos(wd, nx); }, rej);
  };
  Array.from(ack.outgoingStreams.entries()).forEach(function(kv) {
    var id = kv[0], st = kv[1];
    if (algo || !st || st.aborted || st.type !== 'file' || !st.content || reciente(id)) return;
    var hecho = typeof st.ackedChars === 'function' ? st.ackedChars() : 0;
    if (!sirve(st.deviceId, st._dn, st.meta, String(st.content).length - hecho)) return;
    var res = st.resolve, rej = st.reject;
    st.resolve = null; st.reject = null; st.abort();
    if (ack.outgoingStreams.get(id) === st) ack.outgoingStreams.delete(id);
    pasa(id, st.deviceId, st.content, st.meta, function() { if (res) res(); }, function(e) { if (rej) rej(e); });
  });
  // y lo que esperaba turno en el Bluetooth ocupado
  Array.from((ack._fileStartQueue || new Map()).entries()).forEach(function(kv) {
    var id = kv[0], it = kv[1], ws = it.waiters || [];
    if (algo || !it.data || reciente(id) || !sirve(it.deviceId, '', it.meta, String(it.data).length)) return;
    ack._fileStartQueue.delete(id);
    pasa(id, it.deviceId, it.data, it.meta, function() { ws.forEach(function(w) { w.resolve(); }); }, function(e) { ws.forEach(function(w) { w.reject(e); }); });
  });
  return algo;
}
