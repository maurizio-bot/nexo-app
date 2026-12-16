/**
 * NEXO — Puente de llamada v2 (docs/PUENTE_LLAMADA.md, APROBADO 13-12). Llamada de grupo donde no todos se oyen directo.
 * 1. SFU sin mezcla: el puente reenvía el paquete ya codificado (tipo 'r', un salto: lo reenviado no se reenvía).
 * 2. Decide el RECEPTOR: Y, que no oye a X, elige entre sus tramos al que oye a X con mejor capacidad 'q' (prefiere el que ya le
 *    cubre a más de los que no oye: conjunto mínimo, como los MPR de OLSR) y se lo pide en su estado 'c' ('p': {X: B}). B solo
 *    reenvía X a quien se lo pidió a él. Un solo pedidor por flujo: no hay dos puentes ni ninguno aunque las vistas difieran.
 * 3. Caída: el emisor que calla manda un latido cada GB_BEAT_MS mientras alguien no lo oye directo; si Y pasa GB_DEAD_MS sin nada
 *    de X por B, B queda descartado y Y pide a la reserva (meta: voz de vuelta < 1 s). No se regresa a B mientras la reserva vaya bien.
 * 4. Capacidad 'q' (0–100) = la menor entre batería/temperatura (batería baja o teléfono caliente → q 0, nunca es puente) y la
 *    calidad de mis enlaces (a cuántos de mis tramos oigo). Tope por puente en ENVÍOS (origen × receptor; CAMBIOS 06:52 punto 4):
 *    arranca en GB_CAP_WIFI por Wi-Fi o GB_CAP_BT si algún tramo va por Bluetooth, escalado por q, y se ajusta por medición como la
 *    estimación por pérdidas de GCC (draft-ietf-rmcat-gcc §6): cada receptor dice en su 'c' cuánto pierde de lo que le paso ('ls',
 *    por huecos del nº del origen); > GB_LOSS_HI % → tope −1 (mín. 1); < GB_LOSS_LO % sostenido GB_UP_MS con demanda → +1. Lo que
 *    pase del tope se rechaza en 'z' y el receptor busca otro; 'fr' (envíos libres) va en el estado y el receptor prefiere a quien
 *    tiene sitio.
 * 5. Histéresis: cambiar de puente sin caída solo si otro supera su q por ≥ GB_HYST_Q durante GB_HYST_MS.
 * 6. Sin candidato: la fila dice «Sin ruta con X» (estado 'noroute'). Versiones viejas (sin 'p' ni 'q'): reglas de antes.
 */
export var GB_TICK_MS = 100, GB_BEAT_MS = 200, GB_DEAD_MS = 600, GB_GRACE_MS = 900, GB_HYST_MS = 6000, GB_HYST_Q = 15, GB_FRESH_MS = 7000;
export var GB_CAP_WIFI = 16, GB_CAP_BT = 2, GB_MAX_WIFI = 32, GB_MAX_BT = 8, GB_LOSS_HI = 5, GB_LOSS_LO = 1, GB_UP_MS = 5000, GB_DOWN_MS = 2500;

/** Capacidad para hacer de puente según la última muestra de batería/temperatura (call_power.readPower). Sin dato: 60. */
export function gbQ(s) {
  if (!s || typeof s.level !== 'number') return 60;
  if ((typeof s.thermal === 'number' && s.thermal >= 2) || (typeof s.temp === 'number' && s.temp >= 42)) return 0;
  if (s.charging) return 100;
  if (s.level < 20) return 0;
  return Math.max(0, Math.min(100, Math.round(40 + s.level * 0.6)) - (s.thermal === 1 ? 20 : 0));
}
/** Envíos (origen × receptor) que reenvía un puente de capacidad q con tope medido «cap». */
export function gbCap(q, cap) { return q > 0 ? Math.max(1, Math.floor((cap || GB_CAP_BT) * q / 100)) : 0; }

function _hyst() { return (typeof window !== 'undefined' && window.NEXO_GCALL_HYST_MS) || GB_HYST_MS; }

export var bridgeMethods = {
  // q = la menor entre batería/temperatura y la calidad de mis enlaces (de mis tramos activos, a cuántos oigo directo)
  _myQ() {
    var g = this.gc; if (!g) return 0;
    var act = 0; g.legs.forEach(function(l) { if (l.state === 'active') act++; });
    var link = act ? Math.round(100 * Math.min(act, this._hears().length) / act) : 100;
    return Math.min(gbQ(g.pw && g.pw.last), link);
  },
  // Tope de envíos ahora (0 = no hago de puente)
  _bridgeCap() { var g = this.gc; if (!g) return 0; this._bcapBase(); return gbCap(this._myQ(), g.bcap); },
  // Tope de arranque según el camino (si algún tramo va por Bluetooth, el de Bluetooth); al cambiar de camino, se vuelve a medir
  _bcapBase() {
    var self = this, g = this.gc, bt = false;
    g.legs.forEach(function(l) { if (l.state === 'active') { var k = self._link(l.nx); if (k && !/^(lan|p2p):/i.test(String(k))) bt = true; } }); // F12: la conexión directa por internet no es Bluetooth
    var base = bt ? 'bt' : 'wifi';
    if (g.bcapT !== base) { g.bcapT = base; g.bcap = bt ? GB_CAP_BT : GB_CAP_WIFI; g.bcapOk = Date.now(); }
    return bt;
  },
  // Lo que me llega de cada origen que reenvío (para restar la pérdida de antes de mí a lo que me dicen los receptores)
  _bridgeUp(origin, ep, vseq) { if (this.gc) { var g = this.gc; g.upw = g.upw || {}; var w = g.upw[origin]; if (!w || w.ep !== ep || vseq < w.min) w = g.upw[origin] = { ep: ep, min: vseq, max: vseq, n: 0 }; if (vseq > w.max) w.max = vseq; w.n++; } },
  _upLoss() {
    var g = this.gc, e = 0, n = 0; if (!g || !g.upw) return 0;
    Object.keys(g.upw).forEach(function(k) { var w = g.upw[k], x = w.max - w.min + 1; e += x; n += Math.min(w.n, x); });
    g.upw = {}; return e >= 10 ? Math.round(100 * (1 - n / e)) : 0;
  },
  // Ajuste del tope por medición (cada segundo): pérdidas de lo que paso → baja; sin pérdidas y con demanda → sube
  _bcapAdjust(demand, now) {
    var g = this.gc, me = this._nidSelf(), bt = this._bcapBase(), loss = -1;
    g.legs.forEach(function(y) { if (y.state === 'active' && typeof y.peerLoss === 'number' && now - (y.peerLossAt || 0) < 4000 && g.bserve && Object.keys(g.bserve).some(function(x) { return g.bserve[x].has(y.nx); })) loss = Math.max(loss, y.peerLoss); });
    if (now - (g._upAt || 0) >= 2000) { g._upAt = now; g.upLoss = this._upLoss(); }
    if (loss >= 0) loss = Math.max(0, loss - (g.upLoss || 0));
    var max = bt ? GB_MAX_BT : GB_MAX_WIFI;
    if (loss > GB_LOSS_HI) {
      g.bcapOk = now;
      if (now - (g.bcapDn || 0) >= GB_DOWN_MS && g.bcap > 1) { g.bcap--; g.bcapDn = now; console.log('[GCALL] Puente: pierdo ' + loss + ' % de lo que paso → tope ' + g.bcap + ' (' + me + ')'); }
    } else if (loss >= GB_LOSS_LO) g.bcapOk = now;
    else if (demand > gbCap(this._myQ(), g.bcap) && g.bcap < max && now - (g.bcapOk || now) >= GB_UP_MS && now - (g.bcapUp || 0) >= GB_UP_MS) {
      g.bcap++; g.bcapUp = now; console.log('[GCALL] Puente: sin pérdidas y con demanda → tope ' + g.bcap);
    }
  },

  // Cada GB_TICK_MS durante la llamada: latido del emisor en silencio y plan de puentes del receptor
  _bridgeTick() {
    var g = this.gc; if (!g || g.state !== 'active') return;
    var now = Date.now(), me = this._nidSelf(), hears = this._hears();
    var lone = this._markUnheard().length > 0; // CAMBIOS 06:52 punto 3: según SU 'h' (quién NO me oye), no mis oídos
    if (lone && !g.held && now - (g._txAt || 0) >= GB_BEAT_MS) this._broadcast(new Uint8Array([0])); // latido: «sigo aquí» de 1 byte
    this._planBridges(hears, now);
    if (now - (g._bsAt || 0) >= 1000) { g._bsAt = now; this._bridgeServe(); } // tope y salidas al día aunque nadie pida nada nuevo
  },

  // ¿Este tramo puede pasarme la voz de x? (me oye, oye a x, versión nueva, q > 0 y no me lo rechazó). Con la llave de x, solo un
  // puente que reenvía su marca (mv 2): lo de uno viejo se descartaría (APROBACIONES 08:42 punto 1)
  // S1, regresión pre-q (APROBACIONES 11:40 punto 4): «preQ» = también un puente ≤ 3337 (sin 'q' ni 'p': reenvía 'r' por mi 'h'), solo como
  // ÚLTIMO recurso cuando no hay candidato v2; así su voz «sin verificar» se oye (antes de 3d92abe se oía) o la fila lo nombra
  _bCand(l, x, hears, now, evenRefused, evenOld, preQ) {
    if (!evenOld && !l.peerMark && this._markHasId(x)) return false;
    var q = typeof l.peerQ === 'number' ? l.peerQ > 0 : !!preQ && !l.peerMark;
    return l.nx !== x && hears.indexOf(l.nx) >= 0 && l.peerHears && now - (l.peerHearsAt || 0) < GB_FRESH_MS && l.peerHears.has(x) &&
      q && (evenRefused || !(l.peerRefuse && l.peerRefuse.has(x)));
  },

  _planBridges(hears, now) {
    var self = this, g = this.gc, me = this._nidSelf(), changed = false;
    g.bsel = g.bsel || {}; g.bavoid = g.bavoid || {}; g.bflow = g.bflow || {};
    var need = []; g.roster.forEach(function(x) { if (x !== me && hears.indexOf(x) < 0) need.push(x); });
    Object.keys(g.bsel).forEach(function(x) { if (need.indexOf(x) < 0) { delete g.bsel[x]; changed = true; } });
    Object.keys(g.bavoid).forEach(function(k) { if (need.indexOf(k.split('>')[0]) < 0) delete g.bavoid[k]; });
    var legs = []; g.legs.forEach(function(l) { if (l.state === 'active') legs.push(l); });
    var cover = {}; legs.forEach(function(l) { cover[l.nx] = need.filter(function(x) { return self._bCand(l, x, hears, now); }).length; });
    need.forEach(function(x) {
      var ol = g.legs.get(x), cur = g.bsel[x];
      var cs = legs.filter(function(l) { return self._bCand(l, x, hears, now); });
      if (!cs.length) cs = legs.filter(function(l) { return self._bCand(l, x, hears, now, false, false, true); }); // pre-q: último recurso
      if (!cs.length) {
        if (cur) { delete g.bsel[x]; changed = true; }
        // solo me lo rechazan por tope: sigo en su lista de espera ('pw'), así el puente ve la demanda y reparte parejo (sin vaivén
        // de pedir → rechazo → dejar de pedir → ya no rechaza → pedir…)
        var full = legs.filter(function(l) { return l.peerRefuse && l.peerRefuse.has(x) && self._bCand(l, x, hears, now, true); });
        var wb = full.sort(function(a, b) { return (b.peerQ - a.peerQ) || (a.nx < b.nx ? -1 : 1); })[0];
        g.bwait = g.bwait || {};
        if ((wb ? wb.nx : '') !== (g.bwait[x] || '')) { if (wb) g.bwait[x] = wb.nx; else delete g.bwait[x]; changed = true; }
        // solo puentes de versión sin marcas: la fila nombra al PUENTE que debe actualizar (no al origen)
        var olds = legs.filter(function(l) { return !l.peerMark && self._bCand(l, x, hears, now, false, true, true); });
        var ov = olds.length ? olds.sort(function(a, b) { return ((b.peerQ || 0) - (a.peerQ || 0)) || (a.nx < b.nx ? -1 : 1); })[0].nx : '';
        if (ol && (ol.oldVia || '') !== ov) { ol.oldVia = ov; if (ov) console.log('[GCALL] Sin ruta segura con ' + x + ': ' + ov + ' haría de puente pero no reenvía marcas (versión vieja)'); self._set(null); }
        // nadie me lo puede pasar; si alguno de mis tramos lo oye, está en la llamada: «Sin ruta con X» (no «No contestó»)
        var inCall = legs.some(function(l) { return l.peerHears && now - (l.peerHearsAt || 0) < GB_FRESH_MS && l.peerHears.has(x); });
        if (inCall && ol && !ol.noRoute) { ol.noRoute = true; console.log('[GCALL] Sin ruta con ' + x + ': nadie que lo oiga puede hacer de puente'); self._set(null); }
        return;
      }
      if (ol && ol.noRoute) ol.noRoute = false;
      if (ol && ol.oldVia) { ol.oldVia = ''; self._set(null); }
      if (g.bwait && g.bwait[x]) { delete g.bwait[x]; changed = true; }
      var pool = cs.filter(function(l) { return !g.bavoid[x + '>' + l.nx]; });
      if (!pool.length) { pool = cs; cs.forEach(function(l) { delete g.bavoid[x + '>' + l.nx]; }); } // todos cayeron alguna vez: se reintenta
      var byQ = pool.slice().sort(function(a, b) { return ((b.peerQ || 0) - (a.peerQ || 0)) || (a.nx < b.nx ? -1 : 1); });
      if (cur) {
        var cl = null; pool.forEach(function(l) { if (l.nx === cur.b) cl = l; });
        // S1 / E-10: vivo = me llega lo marcado Y lo que mido de pérdida por ese puente es aceptable (un agujero negro que deja pasar
        // el latido o 1 de cada 3 ya no lo parece)
        var alive = (now - cur.at < GB_GRACE_MS || now - (g.bflow[x + '>' + cur.b] || 0) < GB_DEAD_MS) && !self._bBad(x + '>' + cur.b, now);
        if (cl && alive) {
          var best = byQ[0];
          if (best !== cl && (best.peerQ || 0) >= (cl.peerQ || 0) + GB_HYST_Q) {
            if (!cur.better || cur.better.nx !== best.nx) cur.better = { nx: best.nx, since: now };
            else if (now - cur.better.since >= _hyst()) {
              console.log('[GCALL] Cambio de puente para ' + x + ': ' + cur.b + ' → ' + best.nx + ' (mejor capacidad sostenida)');
              g.bsel[x] = { b: best.nx, r: cur.b, at: now }; changed = true;
            }
          } else cur.better = null;
          return;
        }
        if (cl && !alive) { g.bavoid[x + '>' + cur.b] = now; pool = pool.filter(function(l) { return l !== cl; }); console.log('[GCALL] El puente ' + cur.b + ' dejó de pasarme a ' + x + ': paso a la reserva'); }
        if (!pool.length) { delete g.bsel[x]; changed = true; return; }
      }
      var free = function(l) { return typeof l.peerFree === 'number' && l.peerFree <= 0 ? 0 : 1; }; // primero quien tiene envíos libres
      var pick = pool.slice().sort(function(a, b) { return (free(b) - free(a)) || ((cover[b.nx] || 0) - (cover[a.nx] || 0)) || ((b.peerQ || 0) - (a.peerQ || 0)) || (a.nx < b.nx ? -1 : 1); });
      if (cur && cur.b === pick[0].nx) return;
      g.bsel[x] = { b: pick[0].nx, r: pick[1] ? pick[1].nx : '', at: now }; changed = true;
      console.log('[GCALL] Pido a ' + pick[0].nx + ' la voz de ' + x + (pick[1] ? ' (reserva ' + pick[1].nx + ')' : ''));
    });
    if (changed) this._sendStateAll();
  },

  // Lo que va en mi estado 'c' para el puente: q (capacidad), p (a quién le pido cada voz), f (lo que paso), z (lo que rechazo)
  _bridgeState(o) {
    var g = this.gc; if (!g) return o;
    o.q = this._myQ();
    var p = {}; if (g.bsel) Object.keys(g.bsel).forEach(function(x) { p[x] = g.bsel[x].b; }); o.p = p;
    if (g.bwait && Object.keys(g.bwait).length) o.pw = g.bwait; // lo que me rechazaron por tope y sigo queriendo
    o.f = g.bserve ? Object.keys(g.bserve) : [];
    o.z = g.brefuse || {};
    o.fr = Math.max(0, this._bridgeCap() - (g.bsent || 0)); // envíos libres
    var ls = this._lossOut(); if (Object.keys(ls).length) o.ls = ls; // lo que pierdo de cada puente (para su tope)
    return o;
  },

  // Estado 'c' recibido de un tramo: su capacidad, sus pedidos y sus rechazos
  // S1 (hermanos de E-10): todo con tope (≤ 16 entradas, como 'I') y tipos comprobados: un 'c' no puede crecer sin límite ni meter basura
  _bridgePeer(leg, o) {
    var me = this._nidSelf(), now = Date.now();
    var map = function(m) { if (!m || typeof m !== 'object' || Array.isArray(m)) return null; var r = {}; Object.keys(m).slice(0, 16).forEach(function(k) { if (typeof m[k] === 'string' && m[k].length <= 64) r[k] = m[k]; }); return r; };
    if (typeof o.q === 'number' && o.q >= 0 && o.q <= 100) leg.peerQ = o.q;
    leg.peerFree = typeof o.fr === 'number' && o.fr >= 0 && o.fr <= GB_MAX_WIFI ? o.fr : undefined;
    if (o.ls && typeof o.ls === 'object' && typeof o.ls[me] === 'number' && o.ls[me] >= 0 && o.ls[me] <= 100) { leg.peerLoss = o.ls[me]; leg.peerLossAt = now; }
    if (o.z && typeof o.z === 'object') leg.peerRefuse = new Set((Array.isArray(o.z[me]) ? o.z[me] : []).slice(0, 16).map(function(x) { return String(x); }));
    leg.peerWait = map(o.pw);
    var pq = map(o.p);
    if (pq) { leg.peerReq = pq; leg.peerReqAt = now; this._bridgeServe(); }
    else leg.peerReq = null;
  },

  // Puente: qué paso y a quién, con el tope en ENVÍOS (origen × receptor; los ya aceptados primero; lo que no cabe, rechazado en 'z')
  _bridgeServe() {
    var g = this.gc; if (!g) return;
    var me = this._nidSelf(), now = Date.now(), pairs = [];
    g.legs.forEach(function(y) {
      if (y.state !== 'active' || !y.peerReq || now - (y.peerReqAt || 0) >= GB_FRESH_MS) return;
      var ask = Object.assign({}, y.peerWait || {}, y.peerReq);
      Object.keys(ask).forEach(function(x) {
        if (ask[x] !== me || !g.roster.has(x) || x === y.nx) return;
        var lx = g.legs.get(x); if (!lx || lx.state !== 'active') return;
        pairs.push([x, y.nx]);
      });
    });
    this._bcapAdjust(pairs.length, now);
    var cap = this._bridgeCap(), old = g.bserve || {}, serve = {}, refuse = {}, n = 0;
    // reparto parejo entre orígenes (cada voz llega al menos a alguien antes de dar a otra un 2.º receptor); a igualdad, lo ya aceptado
    var was = function(p) { return old[p[0]] && old[p[0]].has(p[1]) ? 1 : 0; }, per = {}, left = pairs.slice();
    while (left.length) {
      left.sort(function(a, b) { return ((per[a[0]] || 0) - (per[b[0]] || 0)) || (was(b) - was(a)) || (a[0] + a[1] < b[0] + b[1] ? -1 : 1); });
      var p = left.shift();
      if (n < cap) { (serve[p[0]] = serve[p[0]] || new Set()).add(p[1]); n++; per[p[0]] = (per[p[0]] || 0) + 1; }
      else (refuse[p[1]] = refuse[p[1]] || []).push(p[0]);
    }
    g.bsent = n;
    var sig = JSON.stringify([Object.keys(serve).map(function(x) { return x + ':' + Array.from(serve[x]).sort().join(','); }).sort(), refuse]);
    g.bserve = serve; g.brefuse = refuse;
    if (sig !== g._bservSig) { g._bservSig = sig; if (Object.keys(refuse).length) console.log('[GCALL] Puente lleno (tope ' + cap + '): rechazo ' + JSON.stringify(refuse)); this._sendStateAll(); }
  },

  // ¿Le paso a «y» la voz de «from»? Versión nueva: solo si me lo pidió a mí y cabe. Vieja: si dice que no lo oye directo.
  _bridgeWants(from, y, now) {
    var g = this.gc;
    if (y.peerReq && now - (y.peerReqAt || 0) < GB_FRESH_MS) return !!(g.bserve && g.bserve[from.nx] && g.bserve[from.nx].has(y.nx));
    return !!(y.peerHears && now - (y.peerHearsAt || 0) < GB_FRESH_MS && !y.peerHears.has(from.nx) && typeof y.peerQ !== 'number');
  },
};

export function installBridge(proto) { Object.keys(bridgeMethods).forEach(function(k) { proto[k] = bridgeMethods[k]; }); }
