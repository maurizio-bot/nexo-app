import { Calendario, CAL } from '../core/ruta/calendario.js';
import { _relayHost, _nid } from './net_link_shared.js';
import { sinAcuseVencido, VENCE_MS } from '../core/late_ts.js';
// Fase 1b (29-11, contrato B.4 y D.3 1b): EL CALENDARIO MANDA EN LO QUE SALE POR INTERNET. Métodos de NetLink (se unen a la clase).
//
// PORQUÉ (auditoría 28-11 §4 y caso 23:33 del 27-11: 2 textos pendientes y volver a la app 8 veces = ~70 sobres; los relés contestaban
// «rate-limited: too many gift wraps» y luego «banned»): hasta hoy reenviaban 14 mecanismos distintos (acuse corto 5×, vuelta de
// pendientes desde 28 sitios, red de seguridad, reanudación…) y cada uno subía OTRO sobre del mismo mensaje sin saber que un relé que el
// contacto lee YA lo tenía guardado. Todos pasan por net.send: ahí va la compuerta. Un mensaje (texto: type chat con msgId) que un
// relé de su lista aceptó queda GUARDADO y NO se vuelve a subir, lo pida quien lo pida, salvo por una CAUSA de lista cerrada:
//   APP          el contacto aparece con su app abierta (su saludo) y el mensaje lleva ≥ 8 s guardado sin ✓✓: UN envío (una vez);
//   LISTA_NUEVA  anuncia una lista de lectura sin el relé donde quedó;
//   RELE_PERDIO  se pide por id a sus relés a los 10 min, 1 h y 6 h y ninguno lo tiene (F3: «✓ que miente»);
//   CADUCA       está por caducar en el relé (7 días);
//   USUARIO      «Reintentar» a mano;
//   AVISO        el archivo se subió otra vez: sale su aviso nuevo (calAvisoNuevo).
//   PEDIDO       el otro lo pide porque no pudo abrirlo o no le quedó guardado (calPedido, F-230): sale recién sellado;
//   SINCRO       la sincronía (ble_sync.js) comprobó que el otro NO lo tiene aunque dio ✓✓ (calSincro, 02-12).
// Los toques que despiertan al que duerme siguen como siempre (net_wake). Otros caminos (Bluetooth, Wi-Fi local, Tor directo) no pasan
// por aquí: no se cierra ningún camino. Lo que el nativo subió con la app oculta se une al volver (su bandeja dice cuándo lo guardó).
// Lo decide el calendario puro (src/core/ruta/calendario.js); aquí solo se le cuentan los hechos y se guarda para sobrevivir al reinicio.
var CAL_MAX = 300, CAL_P_MAX = 6000, CAL_CADUCA_MS = 7 * 86400000 - 3600000, CAL_CHECK_MS = [600000, 3600000, 21600000], CAL_CHECK_RELAYS = 3;
var CARRIL = 'net.relay', CAL_AUSENTE_MS = 24 * 3600000, REP_ULTIMO_MS = 180000, REP_OIDO_MS = 120000; // calReparto
export const netCal = {
  _cal() {
    if (!this._calI) { this._calI = new Calendario({ quien: 'app' }); this._calX = new Map(); this._calStats = { frenados: 0, causas: {} }; this._calLoad(); }
    return this._calI;
  },
  // El id del mensaje de un paquete (texto del chat, visible u oculto): '' si no es un mensaje (confirmación, trozo, llamada, saludo)
  _calId(p) {
    if (typeof p !== 'string' || p.length > 60000 || p.charAt(0) !== '{' || p.indexOf('"msgId"') < 0) return '';
    try { var o = JSON.parse(p); return (o && o.type === 'chat' && typeof o.msgId === 'string' && o.msgId && o.msgId.length <= 64) ? o.msgId : ''; } catch (e) { return ''; }
  },
  _calKey(nx, id) { return nx + '|' + id; },
  // ¿Puede salir AHORA otro sobre de este mensaje por los relés? { ok } o { ok: false, hace } (ya guardado donde él lee)
  // p = el paquete; repite = lo vuelve a mandar el calendario. T-REOF: el aviso anterior de un archivo no se repite; lo que sale sin ser repetición es el vigente
  calPermiso(nx, id, now, p, repite) {
    var a = p && this._calAviso && this._calAviso.get(this._calKey(nx, id));
    if (a && repite && a.p !== p) return { ok: false, viejo: true, hace: 0 };
    var per = this._calPermiso(nx, id, now);
    if (a && per.ok && !repite) a.p = p;
    return per;
  },
  _calPermiso(nx, id, now) {
    var cal = this._cal(), k = this._calKey(nx, id), r = cal.get(k);
    if (!r) return { ok: true };
    if (r.estado === 'ENTREGADO' || r.estado === 'LEIDO') return { ok: false, entregado: true, hace: now - (r.entregadoAt || now) };
    // Grande 14 E3 (cond. 4 del validador, cbe84ae): UN solo paso a internet. Mientras un sobre de este mensaje está subiendo (en vuelo,
    // dentro de su plazo) no sale otro, lo pida quien lo pida (el respaldo de los 10 s y el decisor que en ese tick también elige net)
    if (r.estado === 'EN_CAMINO' && r.intentos.length && now < r.plazoAt) return { ok: false, enVuelo: true, hace: now - r.intentos[r.intentos.length - 1].at };
    if (r.estado !== 'GUARDADO') return { ok: true };
    if (now - r.guardadoAt > CAL_CADUCA_MS) { this._calCausa(k, 'CADUCA', now); return { ok: true, causa: 'CADUCA' }; }
    return { ok: false, hace: now - r.guardadoAt };
  },
  _calCausa(k, causa, now) {
    var cal = this._cal();
    if (!cal.republicar(k, causa, now)) return false;
    var st = this._calStats; st.causas[causa] = (st.causas[causa] || 0) + 1;
    return true;
  },
  // T-REOF (avisonuevo.js): el aviso (puntero) de un archivo que se vuelve a mandar a propósito puede ser OTRO con el mismo msgId: el archivo se subió
  // de nuevo porque los relés lo perdieron. Lo apuntado del aviso anterior no cuenta (la compuerta daba este por guardado y no salía) y el
  // anterior no se repite: apunta a trozos que ya no están. El paquete va cifrado, así que el vigente es el último que salió sin ser una repetición del calendario.
  calAvisoNuevo(nexoId, id) {
    var cal = this._cal(), k = this._calKey(_nid(nexoId), id), r = cal.get(k), m = this._calAviso || (this._calAviso = new Map());
    m.delete(k); m.set(k, { p: '' }); if (m.size > 200) m.delete(m.keys().next().value);
    if (!r || r.estado === 'ENTREGADO' || r.estado === 'LEIDO') return;
    cal.m.delete(k); this._calX.delete(k);
    this._calStats.causas.AVISO = (this._calStats.causas.AVISO || 0) + 1;
    this._calSave();
  },
  calDe(nexoId, id) { return this._cal().get(this._calKey(_nid(nexoId), id)); }, // F-208: lo apuntado de ese mensaje
  _calAvisoViejo(k, p) { var a = typeof p === 'string' && this._calAviso && this._calAviso.get(k); return !!(a && a.p !== p); }, // ¿lleva el aviso anterior?
  // Un sobre de ese mensaje sale ahora
  calSale(nx, id, chars, now, p) {
    var cal = this._cal(), k = this._calKey(nx, id), r = cal.get(k);
    if (this._calAvisoViejo(k, p)) return; // T-REOF: pasó la compuerta justo antes de que hubiera otro aviso: no cuenta como el nuevo
    if (!r) { r = cal.crear({ msgId: k, nx: nx, tipo: 'TEXTO', chars: chars || 0 }, now); this._calTrim(); }
    // el cupo por contacto del calendario no frena aquí (dueño 27-11: «los textos nunca esperan»): solo se apunta la salida
    cal.salidas[nx] = (cal.salidas[nx] || []).filter(function(t) { return now - t < 60000; }).slice(-(CAL.SOBRES_MIN - 1));
    cal.salir(k, CARRIL, now);
  },
  // Un relé lo aceptó (✓): GUARDADO. ev = id del evento (para pedirlo por id); p = el paquete (para un envío nuevo si hace falta)
  calGuardado(nx, id, now, ev, p) {
    var cal = this._cal(), k = this._calKey(nx, id), r = cal.get(k);
    if (!r || this._calAvisoViejo(k, p)) return; // el aviso viejo, que acaba de llegar al relé: el que cuenta es el nuevo
    var url = (ev && this._okBy && this._okBy.get(ev)) || '';
    cal.resultado(k, CARRIL, { aceptado: true, donde: { tipo: 'rele', url: url } }, now);
    var x = this._calX.get(k) || { chk: 0, urls: [] };
    if (ev) { x.ev = ev; x.rep = !!(this._repEvs && this._repEvs.has(ev)); } // SEG-3: quedó solo en el par de su etiqueta (calReparto)
    if (url && x.urls.indexOf(url) < 0) x.urls.push(url);
    if (typeof p === 'string' && p.length <= CAL_P_MAX) x.p = p;
    this._calX.set(k, x);
    this._calSave();
  },
  // No salió (ningún relé lo guardó): el calendario lo apunta; quien reintenta sigue pudiendo (no está guardado)
  calRechazo(nx, id, now, p) {
    var cal = this._cal(), k = this._calKey(nx, id), r = cal.get(k);
    if (r && !this._calAvisoViejo(k, p) && r.estado === 'EN_CAMINO') { r.estado = 'CREADO'; r.proximoAt = now; r.plazoAt = Infinity; }
  },
  // Llegó su ✓✓ (o leído): fin
  // S-11 (frío): op.repetido = un ✓✓ ya visto (sin envío que lo espere): solo cierra la entrada de quien lo firmó (op.nx). Lo que la
  // sincronía reabrió SÍ se cierra: su ✓✓ nuevo es idéntico al viejo repetido (firma sin nonce) y tirarlo dejaba un bucle.
  calAcuse(id, leido, op) {
    var cal = this._cal(), self = this, suf = '|' + id, n = 0, now = Date.now(), rep = !!(op && op.repetido), de = op && op.nx ? _nid(op.nx) : '';
    if (rep && !de) return 0;
    cal.m.forEach(function(r, k) {
      if (!(k.length > suf.length && k.slice(-suf.length) === suf && r.estado !== 'ENTREGADO' && r.estado !== 'LEIDO')) return;
      if (rep && r.nx !== de) return;
      cal.acuse(k, now, !!leido); self._calX.delete(k); if (self._calAviso) self._calAviso.delete(k); n++;
    });
    if (rep) { if (n) this._calSave(); return n; }
    // 14 E3: un texto que solo salió por un camino local no tiene registro aquí, pero sí su respaldo pendiente: fuera
    [cal.resp, cal.respFuera].forEach(function(mp) { Array.from(mp.keys()).forEach(function(k) { if (k.length > suf.length && k.slice(-suf.length) === suf) { mp.delete(k); n++; } }); });
    if (n) this._calSave();
    return n;
  },
  // Testigo (A.7.3, escenario 21): ¿la app está subiendo ese mensaje ahora? Los ms que el nativo debe esperarla (0 = no)
  calEnVuelo(nexoId, id, now) {
    if (!this._calI) return 0;
    var r = this._calI.get(this._calKey(_nid(nexoId), id));
    return (r && r.estado === 'EN_CAMINO' && isFinite(r.plazoAt)) ? Math.max(0, r.plazoAt - (now || Date.now())) : 0;
  },
  // «Reintentar» a mano: el usuario manda
  calForzar(nexoId, id) {
    var k = this._calKey(_nid(nexoId), id), r = this._cal().get(k);
    if (r && r.estado === 'GUARDADO' && this._calCausa(k, 'USUARIO', Date.now())) console.log('[RUTA] ' + id + ': «Reintentar» a mano: sale otro sobre aunque ya estaba guardado'); // i18n-ok: registro
  },
  // El contacto apareció con su APP abierta (su saludo): lo guardado hace ≥ 8 s sin ✓✓ sale UNA vez más (un sobre nuevo: el relé no
  // reenvía en vivo un evento que ya tenía)
  // S-11 (dueño 21-12, «al entrar a un chat me llegan de golpe todos los mensajes»; diag. «36 guardado(s) sin ✓✓: un envío más de cada
  // uno», el más viejo de 10177 min): lo caducado ya no cuenta (_calPurga) y lo que el CHAT ya tiene con ✓✓ (su ✓✓ llegó por otro
  // camino o antes de reiniciar) se cierra aquí como entregado en vez de salir otra vez.
  calContactoApp(nx, now) {
    var cal = this._cal(), self = this, guard = [];
    this._calPurga(now);
    cal.m.forEach(function(r, k) { if (r.nx === nx && r.estado === 'GUARDADO') guard.push(k); });
    if (!guard.length) return 0;
    var vl = typeof window !== 'undefined' && window && typeof window.vaultLoadMessages === 'function' ? window.vaultLoadMessages : null;
    if (!vl) return this._calContactoApp(nx, now);
    return Promise.resolve(vl(nx)).then(function(msgs) {
      var ok = {}, n = 0, v = 0, viejo = {};
      (msgs || []).forEach(function(m) { if (m && m._own === true && (m.status === 'delivered' || m.status === 'read')) ok[m.msgId || m.messageId] = m.status; else if (sinAcuseVencido(m, now)) viejo[m.msgId || m.messageId] = 1; });
      guard.forEach(function(k) { var id = k.slice(k.indexOf('|') + 1), r = cal.get(k); if (ok[id] && r && r.estado === 'GUARDADO') { cal.acuse(k, Date.now(), ok[id] === 'read'); self._calX.delete(k); n++; } else if (viejo[id]) { cal.m.delete(k); self._calX.delete(k); v++; } }); // F-80b (regla 6): con ✓ hace más de 3 días y sin ✓✓, no se sube más (lo oculto y las copias de grupo, sí)
      if (v && !n) self._calSave();
      if (n) { self._calSave(); console.log('[RUTA] ' + nx + ': ' + n + ' guardado(s) sin ✓✓ en el calendario que el chat ya tiene con ✓✓: cerrados, no salen otra vez'); } // i18n-ok: registro
      return self._calContactoApp(nx, now);
    }, function() { return self._calContactoApp(nx, now); });
  },
  _calContactoApp(nx, now) {
    var cal = this._cal(), self = this;
    var ids = cal.avisar('contacto_app', nx, now, CAL.SIN_ACK_MIN_MS);
    if (!ids.length) return 0;
    this._calStats.causas.APP = (this._calStats.causas.APP || 0) + ids.length;
    console.log('[RUTA] ' + nx + ' está con la app abierta y tiene ' + ids.length + ' mensaje(s) guardado(s) sin ✓✓: un envío más de cada uno'); // i18n-ok: registro
    ids.forEach(function(k) { self._calResend(k, true, 'APP'); });   // acaba de saludar: está despierto, sin toque FCM
    return ids.length;
  },
  // Anunció una lista de lectura nueva: lo guardado en un relé que ya no lee se vuelve a subir donde sí lee
  calListaNueva(nx, lee, now) {
    var cal = this._cal(), self = this, n = 0;
    if (!Array.isArray(lee) || !lee.length) return 0;
    cal.m.forEach(function(r, k) {
      if (r.nx !== nx || r.estado !== 'GUARDADO') return;
      var x = self._calX.get(k);
      if (!x || !x.urls.length || x.urls.some(function(u) { return lee.indexOf(u) >= 0; })) return;
      if (self._calCausa(k, 'LISTA_NUEVA', now)) { n++; self._calResend(k, false, 'LISTA_NUEVA'); }
    });
    if (n) console.log('[RUTA] ' + nx + ' ya no lee donde quedaron ' + n + ' mensaje(s) guardado(s): se suben donde lee ahora'); // i18n-ok: registro
    return n;
  },
  // SEG-3 (07-12, revisión «APK release delay»): ÚLTIMO RECURSO del reparto. Lo normal: si a su teléfono se le caen los dos relés del par
  // de una etiqueta, su anuncio de «dónde leo» deja de nombrarlos (net_publish.myReads) y lo guardado en el par sube donde lee
  // (LISTA_NUEVA). Si aun así, guardado solo en el par hace ≥ REP_ULTIMO_MS, sigue sin ✓✓ con el contacto oyéndose AHORA (en línea y sin
  // recibirlo), sale UNA vez a todos los relés donde lee. Con el contacto callado (dormido, apagado) no: el reparto se mantiene y el
  // mensaje espera en su par (7 días). Lo llama el latido; rep y amp se guardan (sobreviven al reinicio).
  calReparto(now) {
    var cal = this._cal(), self = this, n = 0;
    cal.m.forEach(function(r, k) {
      if (r.estado !== 'GUARDADO' || now - r.guardadoAt < REP_ULTIMO_MS) return;
      var x = self._calX.get(k), p = (self.peers && self.peers.get(r.nx)) || {}, oido = Math.max(p.lastRx || 0, p.presT || 0);
      if (!x || !x.rep || x.amp || typeof x.p !== 'string' || oido < r.guardadoAt + CAL.SIN_ACK_MIN_MS || now - oido > REP_OIDO_MS) return;
      x.amp = true;
      if (!self._calCausa(k, 'REPARTO', now)) return;
      n++;
      console.log('[RUTA] ' + k.slice(11) + ' para ' + r.nx + ': guardado solo en el par de relés de su etiqueta, sin ✓✓ hace ' + Math.round((now - r.guardadoAt) / 60000) + ' min y ' + r.nx + ' en línea: sale una vez a todos los suyos'); // i18n-ok: registro
      self._calResend(k, true, 'REPARTO');
    });
    if (n) this._calSave();
    return n;
  },
  // ---- Grande 14 E3 (14_un_decisor.md §5 E3; APROBADO bc2ec8c, CONFIRMADO cbe84ae): la red de seguridad de entrega como PASO del
  // calendario. Antes era un setTimeout de 10 s POR MENSAJE en ble_send.js: moría con la app, no veía el cupo por contacto ni el diario.
  // Un texto que salió por un camino local se apunta aquí; a los CAL.RESPALDO_MS sin ✓✓ el cuerpo de siempre (ble._respaldoSale: buzón +
  // toque, el mismo sobre) sale UNA vez; si el buzón falla vuelve al reintento normal (cond. 3). Un solo temporizador para todos.
  calRespaldo(nx, id, seq, now, o) {
    o = o || {};
    var cal = this._cal();
    var q = { msgId: this._calKey(nx, id), nx: nx, seq: seq, oculto: !!o.oculto, llamada: !!o.llamada };
    if (o.tipo === 'ARCHIVO') { q.tipo = 'ARCHIVO'; q.total = o.total; q.conf = o.conf; q.p90 = o.p90; } // 14 E4a: flujo Bluetooth de archivo
    if (!cal.respaldo(q, now)) return false;
    this._calSave(); this._calRespArm(now);
    return true;
  },
  // F-119: se borró: fuera su respaldo. es(id) = ¿es ese mensaje?
  calRespaldoOlvida(es) {
    var cal = this._cal(), n = 0;
    [cal.resp, cal.respFuera].forEach(function(mp) { Array.from(mp.keys()).forEach(function(k) { if (es(k.slice(k.indexOf('|') + 1))) { mp.delete(k); n++; } }); });
    if (n) this._calSave();
  },
  // 14 E4a: cada ACK del flujo (lo confirmado de corrido y el total); el calendario decide si corre el plazo (cond. 6)
  calRespaldoAvance(nx, id, conf, total, now, altMs) {
    var cal = this._calI;
    if (!cal) return false;
    var ok = cal.respaldoAvance(this._calKey(nx, id), conf, total, now || Date.now(), altMs);
    if (ok) this._calRespArm(now || Date.now());
    return ok;
  },
  // El sobre que está subiendo ahora (para quien la compuerta frena por «en vuelo»: recibe su mismo resultado)
  _calVueloPon(nx, id, p) {
    var m = this._calVuelo || (this._calVuelo = new Map()), k = this._calKey(nx, id);
    m.set(k, p);
    var fin = function() { if (m.get(k) === p) m.delete(k); };
    Promise.resolve(p).then(fin, fin);
  },
  // El temporizador único: al vencimiento más cercano; con vencidos que esperan cupo (cond. 2), en 5 s (no en bucle)
  _calRespArm(now) {
    var cal = this._calI, self = this, t = Infinity;
    if (!cal) return;
    cal.resp.forEach(function(x) { t = Math.min(t, x.respaldoAt); });
    if (!isFinite(t)) return;
    now = now || Date.now();
    var at = t <= now ? now + 5000 : t;
    if (this._calRespT && this._calRespAt <= at) return;
    if (this._calRespT) clearTimeout(this._calRespT);
    this._calRespAt = at;
    this._calRespT = setTimeout(function() { self._calRespT = null; self._calRespAt = 0; try { self.calRespaldoTick(Date.now()); } catch (e) {} }, at - now + 20);
  },
  // Los vencidos salen una vez (en el diario); el resultado del buzón vuelve al calendario. Lo llama el temporizador y el latido.
  calRespaldoTick(now) {
    var cal = this._cal(), self = this, ble = this.ble;
    if (!ble || typeof ble._respaldoSale !== 'function') { this._calRespArm(now); return 0; }
    if (typeof this.mailboxOk === 'function') cal.respaldoAdelanta(function(nx) { return self.mailboxOk(nx); }, now); // F-17b: ya hay buzón para él
    var l = cal.respaldos(now);
    // CAMBIOS (C) 843c17b: 'sin_sobre' = bien sin usar el buzón (ya entregado o siguió en vivo por otro camino): devuelve el hueco del cupo
    var fin = function(k, ok, sinSobre, sinRed) { cal.respaldoResultado(k, ok, Date.now(), sinSobre, sinRed); self._calSave(); self._calRespArm(Date.now()); };
    l.forEach(function(x) {
      var id = x.msgId.slice(x.msgId.indexOf('|') + 1);
      // 14 E4a: un flujo de archivo lo lleva elegir() sin Bluetooth (ble._respaldoArchivo); false = no hay otro camino: se re-arma
      var p; try { p = x.tipo === 'ARCHIVO' ? (typeof ble._respaldoArchivo === 'function' ? ble._respaldoArchivo(x.nx, id) : false) : ble._respaldoSale(x.nx, id, x.seq); } catch (e) { p = Promise.resolve(false); }
      Promise.resolve(p).then(function(ok) { fin(x.msgId, ok !== false && ok !== 'sin_red' && ok !== 'sin_token', ok === 'sin_sobre', ok === 'sin_red' ? true : ok === 'sin_token' ? 'token' : false); }, function() { fin(x.msgId, false); });
    });
    if (l.length) this._calSave();
    this._calRespArm(now);
    return l.length;
  },
  _calResend(k, sinToque, causa) {
    var self = this, r = this._cal().get(k), x = this._calX.get(k);
    if (!r || !x || typeof x.p !== 'string') return;   // sin el paquete (muy largo o de antes de reiniciar): lo sube quien lo tenga pendiente
    var o = sinToque ? { solo: true, noWake: true } : { solo: true }; if (causa) o.calCausa = causa; // 02-12: la causa, para la cuenta del diagnóstico
    var sube = function() { setTimeout(function() { try { self.send(r.nx, x.p, o).catch(function() {}); } catch (e) {} }, 50); };
    // F-80b (regla 6): sea cual sea la causa, un texto 1 a 1 con ✓ hace más de 3 días y sin ✓✓ no se sube más (lo oculto y las copias de grupo, sí)
    var id = k.slice(k.indexOf('|') + 1), w = Number((/^msg_?(\d{13})/.exec(id) || [])[1]) || 0, vl = typeof window !== 'undefined' && window && window.vaultLoadMessages;
    if (!w || Date.now() - w <= VENCE_MS || typeof vl !== 'function') return sube();
    Promise.resolve(vl(r.nx)).then(function(l) {
      if (!sinAcuseVencido((l || []).find(function(m) { return m && (m.msgId || m.messageId) === id; }))) return sube();
      self._cal().m.delete(k); self._calX.delete(k); self._calSave();
    }).catch(sube);
  },
  // F3 (contrato §F/§G): lo GUARDADO sin ✓✓ se comprueba pidiéndolo por id a los relés que él lee (10 min, 1 h, 6 h). Si ninguno lo
  // tiene, el relé lo perdió: sale otra vez. Lo llama el latido (tick); una comprobación a la vez.
  calCheck(now) {
    var cal = this._cal(), self = this;
    if (this._calChecking || typeof this.fetchEvents !== 'function' || (typeof this.online === 'function' && !this.online())) return null;
    var pick = null;
    cal.m.forEach(function(r, k) {
      if (pick || r.estado !== 'GUARDADO') return;
      var x = self._calX.get(k);
      if (!x || !x.ev || x.chk >= CAL_CHECK_MS.length || now - r.guardadoAt < CAL_CHECK_MS[x.chk]) return;
      pick = { k: k, r: r, x: x };
    });
    if (!pick) return null;
    var lee = (typeof this.peerReads === 'function' && this.peerReads(pick.r.nx)) || pick.x.urls;
    var urls = (lee || []).filter(function(u) { var rr = self.relays.get(u); return !!(rr && rr.open && rr.ws && !rr.gw); }).slice(0, CAL_CHECK_RELAYS);
    if (!urls.length) return null;   // ninguno de los suyos abierto ahora: se mira en otro latido
    pick.x.chk++;
    this._calChecking = true;
    var id = pick.k.slice(pick.k.indexOf('|') + 1);
    return Promise.all(urls.map(function(u) { return self.fetchEvents(u, [pick.x.ev], 8000).then(function(l) { return l.length > 0; }, function() { return false; }); })).then(function(has) {
      self._calChecking = false;
      var r = cal.get(pick.k);
      if (!r || r.estado !== 'GUARDADO') return 'fin';
      if (has.some(Boolean)) { self._calSave(); return 'esta'; }
      // 02-12 (diag. S24: 203 guardados sin ✓✓, el más viejo de 60 h, a contactos «build ?» que nunca confirman; damus «noting too much»):
      // a un contacto del que no sé NADA hace > 24 h (ni saludo, ni ✓✓, ni nada; ni por Bluetooth) no se le vuelve a subir: no lo está
      // leyendo y cada sobre suma al tope del relé. No se pierde: queda guardado y, cuando aparezca con su app abierta (su saludo), sale
      // una vez más (causa APP); y «Reintentar» a mano sigue mandando.
      if (self._calAusente(r.nx, Date.now())) { self._calStats.ausente = (self._calStats.ausente || 0) + 1; self._calSave(); console.log('[RUTA] ' + id + ' para ' + r.nx + ': sus relés ya no lo tienen, pero no sé nada de ' + r.nx + ' hace > 24 h: no se sube otra vez hasta que aparezca'); return 'ausente'; } // i18n-ok: registro
      if (!self._calCausa(pick.k, 'RELE_PERDIO', Date.now())) return 'fin';
      console.log('[RUTA] ' + id + ' para ' + r.nx + ': guardado hace ' + Math.round((Date.now() - r.guardadoAt) / 60000) + ' min y sin ✓✓; ninguno de sus relés (' + urls.map(_relayHost).join(', ') + ') lo tiene ya: sale otra vez'); // i18n-ok: registro
      self._calResend(pick.k, false, 'RELE_PERDIO');
      self._calSave();
      return 'perdido';
    }, function() { self._calChecking = false; return 'fin'; });
  },
  // 02-12: ¿no sé nada de ese contacto hace más de 24 h? (lo último que oí de él por internet o lo último que lo vi por cualquier camino)
  _calAusente(nx, now) {
    var p = (this.peers && this.peers.get(nx)) || {}, c = null;
    try { c = this._netContacts().find(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; }); } catch (e) {}
    var seen = Math.max(p.lastRx || 0, (this.state && this.state.peerRx && this.state.peerRx[nx]) || 0, (c && c.lastSeen) || 0);
    return !!seen && now - seen > CAL_AUSENTE_MS;
  },
  // Lo que el nativo subió con la app oculta (su bandeja de salida: id, contacto y cuándo lo aceptó un relé): se une sin mandar nada
  calNativo(items) {
    var cal = this._cal(), self = this, n = 0;
    (items || []).forEach(function(it) {
      var nx = _nid(it && it.nx), id = it && it.id, at = Number(it && it.okAt) || 0;
      if (!/^nx[0-9a-z]{8}$/.test(nx) || typeof id !== 'string' || !id || !(at > 0)) return;
      var k = self._calKey(nx, id), r = cal.get(k);
      if (r && r.estado !== 'CREADO' && r.estado !== 'EN_CAMINO' && r.estado !== 'PAUSADO') return;
      cal.unir([{ msgId: k, ev: 'crear', at: at, nx: nx, tipo: 'TEXTO', chars: 0, por: 'nativo' }, { msgId: k, ev: 'salir', at: at, carril: CARRIL, por: 'nativo' }, { msgId: k, ev: 'guardado', at: at, carril: CARRIL, donde: { tipo: 'rele', url: '' }, por: 'nativo' }]);
      if (!self._calX.has(k)) self._calX.set(k, { chk: 0, urls: [] });
      n++;
    });
    if (n) { this._calTrim(); this._calSave(); console.log('[RUTA] La parte nativa subió ' + n + ' mensaje(s) con la app oculta: quedan como guardados (no se vuelven a subir)'); } // i18n-ok: registro
    return n;
  },
  // 02-12 (diag. S23 05:22–05:27, 3205: «ya tiene ✓✓: no se sube otro sobre» para lo que la sincronía reenviaba): la sincronía
  // (ble_sync.js) comprobó con las huellas del otro que NO tiene estos mensajes. Su ✓✓ de antes ya no vale para frenarlos: se olvida
  // su registro y sale UN envío (causa SINCRO). Una vez por mensaje cada 10 min (si la sincronía se repite, no sube otro sobre).
  calSincro(nx, ids, now) {
    var cal = this._cal(), self = this, n = 0;
    this._calSinc = this._calSinc || new Map();
    (ids || []).forEach(function(id) {
      var k = self._calKey(nx, id), r = cal.get(k);
      if (!r || (r.estado !== 'ENTREGADO' && r.estado !== 'LEIDO' && r.estado !== 'GUARDADO')) return;
      if (now - (self._calSinc.get(k) || 0) < 600000) return;
      self._calSinc.set(k, now); if (self._calSinc.size > 500) self._calSinc.delete(self._calSinc.keys().next().value);
      cal.m.delete(k); self._calX.delete(k);
      var st = self._calStats; st.causas.SINCRO = (st.causas.SINCRO || 0) + 1; n++;
    });
    if (n) this._calSave();
    return n;
  },
  // F-230: el otro pidió otra vez estos (no pudo abrirlos, o no le quedaron guardados), o cambió la sesión: el sobre que se guardó ya no le sirve. Se
  // olvida, con su paquete (causa PEDIDO): lo que sale ahora va recién sellado, y ningún «un envío más» repite el viejo. Uno cada minuto por mensaje
  calPedido(nexoId, ids, now) {
    var cal = this._cal(), self = this, nx = _nid(nexoId), m = this._calPed || (this._calPed = new Map()), n = 0;
    (ids || []).forEach(function(id) {
      var k = self._calKey(nx, id);
      if (!cal.get(k) || Math.abs(now - (m.get(k) || 0)) < 60000) return;
      m.delete(k); m.set(k, now); if (m.size > 500) m.delete(m.keys().next().value);
      cal.m.delete(k); self._calX.delete(k);
      self._calStats.causas.PEDIDO = (self._calStats.causas.PEDIDO || 0) + 1; n++;
    });
    if (n) this._calSave();
    return n;
  },
  // F-21 (dueño 22-12; prueba reofrece.js): llegó el ✓✓ de un mensaje MÁS NUEVO al mismo contacto: está recibiendo, y estos (ids,
  // elegidos y frenados por ble_sync._syncReofrecer 'acuse': espera creciente 1 → 30 min por mensaje) siguen GUARDADOS sin ✓✓. Se olvida
  // su registro para que salga UN sobre más de cada uno (causa ACUSE); al aceptarlo un relé vuelven a quedar GUARDADOS.
  calAcuseNuevo(nx, ids, now) {
    var cal = this._cal(), self = this, n = 0;
    (ids || []).forEach(function(id) {
      var k = self._calKey(nx, id), r = cal.get(k);
      if (!r || r.estado !== 'GUARDADO') return;
      cal.m.delete(k); self._calX.delete(k);
      var st = self._calStats; st.causas.ACUSE = (st.causas.ACUSE || 0) + 1; n++;
    });
    if (n) this._calSave();
    return n;
  },
  // Una línea al registro (con freno) cuando la compuerta para un sobre repetido
  _calFreno(nx, id, per) {
    var st = this._calStats; st.frenados++;
    var m = this._calSaid || (this._calSaid = new Map()), k = nx + '|' + id, now = Date.now();
    if (now - (m.get(k) || 0) < 60000) return;
    m.set(k, now); if (m.size > 200) m.delete(m.keys().next().value);
    console.log('[RUTA] ' + id + ' para ' + nx + (per.viejo ? ': su archivo ya salió con otro aviso' : per.entregado ? ': ya tiene ✓✓' : per.enVuelo ? ': ya sube un sobre (hace ' + Math.round(per.hace / 1000) + ' s)' : ': ya está guardado donde él lee (hace ' + Math.round(per.hace / 1000) + ' s)') + ': no se sube otro sobre'); // i18n-ok: registro
  },
  // Para el diagnóstico: cuántos guardados sin ✓✓, el más viejo, cuántos sobres repetidos se frenaron y por qué causas salió alguno
  calLine() {
    if (!this._calI) return '';
    this._calPurga(Date.now());
    var n = 0, old = 0, now = Date.now();
    this._calI.m.forEach(function(r) { if (r.estado === 'GUARDADO') { n++; old = Math.max(old, now - r.guardadoAt); } });
    var c = this._calStats.causas, cs = Object.keys(c).map(function(k) { return k + ' ×' + c[k]; }).join(', ');
    return 'Calendario de internet: ' + n + ' guardado(s) sin ✓✓' + (n ? ' (el más viejo hace ' + Math.round(old / 60000) + ' min)' : '') + ' · sobres repetidos frenados ' + this._calStats.frenados + (cs ? ' · envíos de más con causa: ' + cs : '') + (this._calStats.ausente ? ' · no resubidos por contacto ausente > 24 h: ' + this._calStats.ausente : ''); // i18n-ok: diagnóstico
  },
  _calTrim() {
    var cal = this._calI, self = this;
    if (cal.m.size <= CAL_MAX) return;
    var ks = Array.from(cal.m.keys());
    // primero lo ya entregado; luego lo más viejo
    ks.filter(function(k) { var r = cal.m.get(k); return r.estado === 'ENTREGADO' || r.estado === 'LEIDO'; }).concat(ks).slice(0, cal.m.size - CAL_MAX).forEach(function(k) { cal.m.delete(k); self._calX.delete(k); });
  },
  // S-11: lo GUARDADO hace más de CAL_CADUCA_MS ya caducó en el relé y lo entregado hace más de eso ya no frena nada: fuera del calendario
  // (antes se recargaba hasta 8 días, se contaba como «sin ✓✓» y recibía «un envío más» al ver al contacto con la app abierta)
  _calPurga(now) {
    var cal = this._calI, self = this, n = 0;
    if (!cal) return 0;
    cal.m.forEach(function(r, k) {
      var t = r.estado === 'GUARDADO' ? r.guardadoAt : (r.estado === 'ENTREGADO' || r.estado === 'LEIDO') ? (r.entregadoAt || r.guardadoAt || r.creadoAt) : 0;
      if (t > 0 && now - t > CAL_CADUCA_MS) { cal.m.delete(k); self._calX.delete(k); n++; }
    });
    if (n) this._calSave();
    return n;
  },
  // Sobrevive al reinicio: lo GUARDADO sin ✓✓ (id, contacto, cuándo, evento, relé, comprobaciones, si ya gastó su envío «APP», paquete)
  _calSave() {
    if (!this.state || !this._calI) return;
    var out = [], self = this;
    this._calI.m.forEach(function(r, k) {
      if (r.estado !== 'GUARDADO') return;
      var x = self._calX.get(k) || {};
      out.push([k, r.guardadoAt, x.ev || '', (x.urls || []).slice(0, 4), x.chk || 0, r.reenvioApp ? 1 : 0, typeof x.p === 'string' && x.p.length <= 3000 ? x.p : '', (x.rep ? 1 : 0) | (x.amp ? 2 : 0)]);
    });
    this.state.cal = out.slice(-CAL_MAX);
    // S-11: también lo ENTREGADO/LEÍDO (solo id, contacto, cuándo y si fue leído; hasta CAL_CADUCA_MS): un reenvío tras reiniciar (vuelta de
    // pendientes, sincronía, nativo) ya no lo vuelve a dejar GUARDADO esperando un ✓✓ que el otro ya dio
    var ok = [], now = Date.now();
    this._calI.m.forEach(function(r, k) { if ((r.estado === 'ENTREGADO' || r.estado === 'LEIDO') && r.entregadoAt > 0 && now - r.entregadoAt <= CAL_CADUCA_MS) ok.push([k, r.entregadoAt, r.estado === 'LEIDO' ? 1 : 0]); });
    this.state.calOk = ok.slice(-CAL_MAX);
    this.state.calResp = this._calI.respaldosGuardables().slice(-CAL_MAX); // 14 E3 (cond. 1): solo id/contacto/seq/respaldoAt, nunca el sobre
    try { this._saveState(); } catch (e) {}
  },
  _calLoad() {
    var list = this.state && Array.isArray(this.state.cal) ? this.state.cal : [], cal = this._calI, self = this, now = Date.now();
    if (this.state && Array.isArray(this.state.calResp)) cal.respaldosCargar(this.state.calResp.filter(function(x) { return x && typeof x.msgId === 'string' && x.msgId.indexOf('|') === 10; }));
    list.forEach(function(a) {
      if (!Array.isArray(a) || typeof a[0] !== 'string' || a[0].indexOf('|') !== 10 || !(a[1] > 0) || now - a[1] > CAL_CADUCA_MS) return; // S-11: lo caducado no vuelve
      var k = a[0], nx = k.slice(0, 10);
      cal.unir([{ msgId: k, ev: 'crear', at: a[1], nx: nx, tipo: 'TEXTO', chars: 0 }, { msgId: k, ev: 'salir', at: a[1], carril: CARRIL }, { msgId: k, ev: 'guardado', at: a[1], carril: CARRIL, donde: { tipo: 'rele', url: (a[3] && a[3][0]) || '' } }]);
      var r = cal.get(k); if (r) r.reenvioApp = a[5] === 1;
      self._calX.set(k, { ev: typeof a[2] === 'string' ? a[2] : '', urls: Array.isArray(a[3]) ? a[3].filter(function(u) { return typeof u === 'string'; }) : [], chk: Number(a[4]) || 0, p: typeof a[6] === 'string' && a[6] ? a[6] : undefined, rep: (a[7] & 1) === 1, amp: (a[7] & 2) === 2 });
    });
    // S-11: lo entregado (ver _calSave)
    (this.state && Array.isArray(this.state.calOk) ? this.state.calOk : []).forEach(function(a) {
      if (!Array.isArray(a) || typeof a[0] !== 'string' || a[0].indexOf('|') !== 10 || !(a[1] > 0) || now - a[1] > CAL_CADUCA_MS) return;
      var k = a[0], r0 = cal.get(k);
      if (r0 && r0.estado === 'GUARDADO') self._calX.delete(k);
      if (!r0) cal.unir([{ msgId: k, ev: 'crear', at: a[1], nx: k.slice(0, 10), tipo: 'TEXTO', chars: 0 }]);
      cal.unir([{ msgId: k, ev: a[2] === 1 ? 'leido' : 'acuse', at: a[1] }]);
      var r = cal.get(k); if (r && !r.entregadoAt) r.entregadoAt = a[1];
    });
  },
};
