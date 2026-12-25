// Puente (gw_link.js), parte 4: lo pesado por WI-FI DIRECT con el puente, los dos lados. Aparte de gw_link.js (08-12: pasó de 1.000
// líneas, regla del dueño 15-11 «mantenerlos en un límite manejable»): son métodos de GwLink, se le agregan con Object.assign.
import { BLOB_KIND, FETCH_BATCH } from './blob_mailbox.js';
import { GW_WD_FILE_MAX_B64 } from './gw_topes.js';

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _rid() { var a = new Uint8Array(6); crypto.getRandomValues(a); return Array.from(a, function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function _disabled() { return typeof window !== 'undefined' && window.NEXO_GW === false; }

var SRV_BYTES_MIN = 4096;
// Puente por WI-FI DIRECT (dueño 13-11: «el cambio de Bluetooth/Wi-Fi Direct también al puente Bluetooth/internet, y que el
// cambio sea ágil»). Los TEXTOS siguen por Bluetooth (montar Wi-Fi Direct cuesta ~5 s); lo PESADO (los trozos del buzón de
// archivos de una foto/archivo) va en UN paquete por Wi-Fi Direct al puente, que lo mete en la sesión del relé de A (las
// confirmaciones vuelven por el camino de siempre); al bajar, el puente junta lo que pidió A y se lo devuelve por Wi-Fi Direct.
// Si Wi-Fi Direct no está o no contesta en GW_WD_OFFER_MS, ese mismo paquete sigue por Bluetooth al instante y Wi-Fi Direct
// con ese puente se aparta GW_WD_COOL_MS (sin esperas largas en cada envío).
var GW_WD_MIN = 60000;              // menos que esto (en caracteres) no compensa montar el Wi-Fi Direct: por Bluetooth
var GW_WD_OFFER_MS = 8000;          // el otro no monta el Wi-Fi Direct en este tiempo → por Bluetooth
var GW_WD_COOL_MS = 2 * 60000;      // falló con ese teléfono: lo pesado por Bluetooth estos minutos (sin esperas en cada envío)
var GW_WD_BUSY_MS = 4000;           // Wi-Fi Direct ocupado con otra cosa (un archivo con un contacto): esto como mucho, luego Bluetooth
var GW_BULK_WAIT_MS = 80;           // juntar los trozos que se publican a la vez en un paquete
var GW_BULK_PAR = 24;        // trozos por paquete por Wi-Fi Direct (~1,3 MB); por Bluetooth, los de siempre (3)
var GW_BULK_FETCH = 48;      // trozos que se piden por id de una vez por Wi-Fi Direct (por Bluetooth, 16)
var SRV_BULK_GAP_MS = 40;           // el puente mete los trozos del paquete en el relé espaciados (sin saturarlo)
var SRV_BULK_EOSE_MS = 6000;        // bajada en paquete: como mucho se junta esto y se manda lo que haya
export { GW_WD_FILE_MAX_B64, GW_BULK_PAR, GW_BULK_FETCH, SRV_BYTES_MIN };

export var GW_WD_METHODS = {
  // ---------- parte 4: lo pesado por WI-FI DIRECT con el puente (los dos lados) ----------
  _wd: function() { var b = this.ble(); return b && b.wifiDirect; },
  // ¿Puede ESTE teléfono usar Wi-Fi Direct ahora? (permiso ya concedido: al que presta nunca se le pide nada)
  _wdCan: function() {
    var wd = this._wd();
    if (!wd || typeof wd.supported !== 'function' || !wd.supported() || typeof wd.send !== 'function') return false;
    var st = wd.status || {};
    return !!st.granted && st.wifiOn !== false;
  },
  _wdCooling: function(nx) { return Date.now() < (this.wdUntil.get(nx) || 0); },
  // Cliente: ¿lo pesado con este puente va por Wi-Fi Direct?
  wdUp: function(b) { return !!(b && b.wd && b.sock && b.sock._opened && !b.sock._closed && !this._wdCooling(b.nx) && this._wdCan()); },
  wdAny: function() { var self = this, any = false; this.bridges.forEach(function(b) { if (self.wdUp(b) && self._pasaArch(b)) any = true; }); return any; }, // F-182: uno que hoy no pasa archivos no aparta a los demás
  _bridgeOfRelay: function(r) { return r && r.gw ? this.bridges.get(r.gw) || null : null; },
  // Para blob_mailbox (vía net_link): trozos a la vez y esperas cuando todo va por puentes
  blobPar: function() { return this.wdAny() ? GW_BULK_PAR : 0; },
  // ¿Este relé-puente sirve para publicar un trozo? Si algún puente tiene Wi-Fi Direct, solo esos (uno sin él cargaría la
  // radio Bluetooth con la tanda grande y haría esperar a todos)
  // F-182: ¿por este puente van archivos ahora? (lo dice él; si acaba de decir que no a un trozo, no)
  _pasaArch: function(b) { return b.files !== false && !this.mb.lleno(b.nx); },
  blobRelayOk: function(r) { var b = this._bridgeOfRelay(r); if (b && !this._pasaArch(b)) return false; return !this.wdAny() || this.wdUp(b); },
  publishMs: function(t) { return this.wdAny() ? 180000 : Math.max(t || 0, 60000); }, // por Bluetooth un trozo son ~3 s de radio
  fetchBatch: function(r) { return this.wdUp(this._bridgeOfRelay(r)) ? GW_BULK_FETCH : FETCH_BATCH; },
  fetchMs: function(r, t) { return this.wdUp(this._bridgeOfRelay(r)) ? 60000 : Math.max(t || 0, 30000); }, // sin progreso tanto tiempo (net_link)

  // Cliente: un trozo del buzón que sale → al paquete (se manda a los GW_BULK_WAIT_MS o al juntar GW_BULK_PAR)
  _bulkUp: function(vs, str) {
    if (str.length < SRV_BYTES_MIN || str.indexOf('["EVENT"') !== 0 || str.indexOf('"kind":' + BLOB_KIND) < 0 || !this.wdUp(vs.br)) return false;
    var self = this, q = vs.bulk || (vs.bulk = { frames: [], timer: null });
    q.frames.push(str);
    if (q.frames.length >= GW_BULK_PAR) this._bulkFlush(vs);
    else if (!q.timer) q.timer = setTimeout(function() { self._bulkFlush(vs); }, GW_BULK_WAIT_MS);
    return true;
  },
  _bulkFlush: function(vs) {
    var q = vs.bulk, self = this;
    if (!q) return;
    clearTimeout(q.timer); q.timer = null;
    var frames = q.frames; q.frames = [];
    if (!frames.length || vs._closed) return;
    var total = 0; frames.forEach(function(f) { total += f.length; });
    var ble = function() { frames.forEach(function(f) { if (!vs._closed) self._tx(vs.br.dev, { op: 'f', s: vs.s, d: f }); }); };
    if (total < GW_WD_MIN) { ble(); return; }
    this._wdRun(vs.br.nx, vs.br.dev, 'u', 'gw1\n' + vs.s + '\n' + frames.join('\n'), frames.length).then(function(ok) { if (!ok) ble(); });
  },
  // Cliente: ¿pedir estos trozos «por Wi-Fi Direct»? (el puente junta lo que baja hasta el EOSE y lo manda en un paquete)
  _bulkReq: function(vs, str) { return str.indexOf('["REQ"') === 0 && str.indexOf('"ids":[') > 0 && this.wdUp(vs.br); },

  // Una transferencia de Wi-Fi Direct del puente a la vez. Resuelve true si llegó; false → el que llama manda por Bluetooth.
  _wdRun: function(nx, dev, dir, data, n) {
    var self = this, again = true;
    var job = function() {
      var wd = self._wd();
      if (!wd || !self._wdCan() || self._wdCooling(nx)) return Promise.resolve(false);
      return self._wdIdle(wd, GW_WD_BUSY_MS).then(function(idle) {
        if (!idle) { console.log('[GW] Wi-Fi Direct ocupado con otra transferencia: ' + n + ' trozo(s) por Bluetooth'); return false; }
        var id = 'gw' + dir + _rid(), t0 = Date.now();
        return wd.send(dev, id, data, { gw: dir }, { offerMs: GW_WD_OFFER_MS, gw: 1, nx: nx }).then(function() {
          var s = (Date.now() - t0) / 1000;
          self.stats.wd++; self.stats.wdKB += Math.round(data.length / 1024);
          console.log('[GW] Wi-Fi Direct ' + (dir === 'u' ? 'al puente ' : 'a ') + nx + ': ' + n + ' trozo(s), ' + Math.round(data.length / 1024) + ' KB en ' + s.toFixed(1) + ' s');
          return true;
        }, function(e) {
          // el otro está con otra transferencia (p. ej. la bajada mientras subo): un reintento en un momento, si no, Bluetooth
          // 06-12 (hallazgo 7): por el código (WDP_BUSY lo dijo el otro, WD_BUSY ya había una aquí); el texto solo sin código
          var ocupado = e && typeof e.code === 'string' && /^WDP?_/.test(e.code) ? (e.code === 'WDP_BUSY' || e.code === 'WD_BUSY') : /ocupado/i.test(String(e && e.message));
          if (ocupado) {
            if (again) { again = false; return new Promise(function(res) { setTimeout(res, 2500); }).then(job); }
            console.log('[GW] El otro tiene Wi-Fi Direct ocupado: ' + n + ' trozo(s) por Bluetooth'); return false;
          }
          self.stats.wdFail++;
          self.wdUntil.set(nx, Date.now() + GW_WD_COOL_MS);
          console.warn('[GW] Wi-Fi Direct con ' + nx + ' no funcionó (' + String(e && e.message).slice(0, 60) + '): lo pesado por Bluetooth ' + Math.round(GW_WD_COOL_MS / 60000) + ' min');
          return false;
        });
      });
    };
    var p = (this._wdChain || Promise.resolve()).then(job, job);
    this._wdChain = p.catch(function() {});
    return p.catch(function() { return false; });
  },
  _wdIdle: function(wd, ms) {
    if (typeof wd._onLibre === 'function') return wd._onLibre(ms); // 06-12 (auditoría, hallazgos 10 y 14): por aviso, sin sondear cada 150 ms
    if (!wd.busy && !(wd.incoming && wd.incoming.size)) return Promise.resolve(true);
    return new Promise(function(res) {
      var t0 = Date.now(), iv = setInterval(function() {
        if (!wd.busy && !(wd.incoming && wd.incoming.size)) { clearInterval(iv); res(true); }
        else if (Date.now() - t0 > ms) { clearInterval(iv); res(false); }
      }, 150);
    });
  },

  // Llegó un paquete del puente por Wi-Fi Direct (wifi_direct.js, meta.gw). 'u': soy el que presta (trozos para el relé);
  // 'd': soy el que pidió (lo que bajó del relé)
  wdIn: function(from, dev, data, dir) {
    from = _nid(from);
    if (_disabled() || typeof data !== 'string' || data.indexOf('gw1\n') !== 0) return false;
    var lines = data.split('\n'), sid = lines[1], frames = lines.slice(2), self = this;
    if (!/^[0-9a-f]{12}$/.test(sid || '') || !frames.length) return false;
    if (dir === 'u') {
      var s = this.sess.get(from + '|' + sid);
      if (!s || !s.open) return false;
      // al relé espaciados (como si hubieran llegado de uno en uno; los mismos filtros y topes de siempre)
      frames.forEach(function(f, i) { setTimeout(function() { if (self.sess.get(from + '|' + sid) === s) self._srvUp(from, s.dev, { s: sid, d: f }); }, i * SRV_BULK_GAP_MS); });
      return true;
    }
    if (dir === 'd') {
      var vs = this.socks.get(sid);
      if (!vs || vs._closed || !vs._opened || vs.br.nx !== from) return false;
      frames.forEach(function(f) { self._cliFrame({ s: sid, d: f }); });
      return true;
    }
    return false;
  },

  // Servidor: el que pide sabe usar Wi-Fi Direct y yo también (y no falló hace poco con él)
  _srvWdOk: function(s) { return !!(s.wd && !s.paso && this._wdCan() && !this._wdCooling(s.from)); },
  _bulkMark: function(s, str) {
    if (!this._srvWdOk(s)) return;
    var sub = ''; try { sub = JSON.parse(str)[1]; } catch (e) {}
    if (!sub || s.bulk.has(sub) || s.bulk.size >= 4) return;
    var self = this, e = { frames: [], bytes: 0 };
    e.timer = setTimeout(function() { self._bulkEnd(s, sub); }, SRV_BULK_EOSE_MS);
    s.bulk.set(sub, e);
  },
  _bulkDown: function(s, d) {
    var m = /^\["(EVENT|EOSE|CLOSED)","([^"\\]{1,64})"/.exec(d.slice(0, 90));
    var e = m && s.bulk.get(m[2]);
    if (!e || d.indexOf('\n') >= 0) return false;
    e.frames.push(d); e.bytes += d.length;
    if (m[1] !== 'EVENT') this._bulkEnd(s, m[2]);
    return true;
  },
  _bulkEnd: function(s, sub, drop) {
    var e = s.bulk.get(sub), self = this;
    if (!e) return;
    s.bulk.delete(sub); clearTimeout(e.timer);
    if (drop || !e.frames.length) return;
    var ble = function() { e.frames.forEach(function(f) { self._tx(s.dev, { op: 'e', s: s.sid, d: f }); }); };
    if (e.bytes < GW_WD_MIN || !this._srvWdOk(s)) { ble(); return; }
    this._wdRun(s.from, s.dev, 'd', 'gw1\n' + s.sid + '\n' + e.frames.join('\n'), e.frames.length).then(function(ok) { if (!ok) ble(); });
  }
};
