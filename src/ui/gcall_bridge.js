/**
 * NEXO — Puente de llamada v2 (docs/PUENTE_LLAMADA.md, APROBADO 13-12). Llamada de grupo donde no todos se oyen directo.
 * 1. SFU sin mezcla: el puente reenvía el paquete ya codificado (tipo 'r', un salto: lo reenviado no se reenvía).
 * 2. Decide el RECEPTOR: Y, que no oye a X, elige entre sus tramos al que oye a X con mejor capacidad 'q' (prefiere el que ya le
 *    cubre a más de los que no oye: conjunto mínimo, como los MPR de OLSR) y se lo pide en su estado 'c' ('p': {X: B}). B solo
 *    reenvía X a quien se lo pidió a él. Un solo pedidor por flujo: no hay dos puentes ni ninguno aunque las vistas difieran.
 * 3. Caída: el emisor que calla manda un latido cada GB_BEAT_MS mientras alguien no lo oye directo; si Y pasa GB_DEAD_MS sin nada
 *    de X por B, B queda descartado y Y pide a la reserva (meta: voz de vuelta < 1 s). No se regresa a B mientras la reserva vaya bien.
 * 4. Capacidad 'q' (0–100) por batería y temperatura: batería baja o teléfono caliente → q 0, nunca es puente. Tope por puente
 *    q/25 flujos (origen reenviado), mín. 1; lo que pase del tope se rechaza en 'z' y el receptor busca otro.
 * 5. Histéresis: cambiar de puente sin caída solo si otro supera su q por ≥ GB_HYST_Q durante GB_HYST_MS.
 * 6. Sin candidato: la fila dice «Sin ruta con X» (estado 'noroute'). Versiones viejas (sin 'p' ni 'q'): reglas de antes.
 */
export var GB_TICK_MS = 100, GB_BEAT_MS = 200, GB_DEAD_MS = 600, GB_GRACE_MS = 900, GB_HYST_MS = 6000, GB_HYST_Q = 15, GB_FRESH_MS = 7000;

/** Capacidad para hacer de puente según la última muestra de batería/temperatura (call_power.readPower). Sin dato: 60. */
export function gbQ(s) {
  if (!s || typeof s.level !== 'number') return 60;
  if ((typeof s.thermal === 'number' && s.thermal >= 2) || (typeof s.temp === 'number' && s.temp >= 42)) return 0;
  if (s.charging) return 100;
  if (s.level < 20) return 0;
  return Math.max(0, Math.min(100, Math.round(40 + s.level * 0.6)) - (s.thermal === 1 ? 20 : 0));
}
/** Flujos (orígenes) que reenvía un puente de capacidad q. */
export function gbCap(q) { return q > 0 ? Math.max(1, Math.floor(q / 25)) : 0; }

function _hyst() { return (typeof window !== 'undefined' && window.NEXO_GCALL_HYST_MS) || GB_HYST_MS; }

export var bridgeMethods = {
  _myQ() { var g = this.gc; return gbQ(g && g.pw && g.pw.last); },

  // Cada GB_TICK_MS durante la llamada: latido del emisor en silencio y plan de puentes del receptor
  _bridgeTick() {
    var g = this.gc; if (!g || g.state !== 'active') return;
    var now = Date.now(), me = this._nidSelf(), hears = this._hears();
    var lone = false; g.roster.forEach(function(x) { if (x !== me && hears.indexOf(x) < 0) lone = true; });
    if (lone && !g.held && now - (g._txAt || 0) >= GB_BEAT_MS) this._broadcast(new Uint8Array([0])); // latido: «sigo aquí» de 1 byte
    this._planBridges(hears, now);
    if (now - (g._bsAt || 0) >= 1000) { g._bsAt = now; this._bridgeServe(); } // tope y salidas al día aunque nadie pida nada nuevo
  },

  // ¿Este tramo puede pasarme la voz de x? (me oye, oye a x, versión nueva, q > 0 y no me lo rechazó)
  _bCand(l, x, hears, now) {
    return l.nx !== x && hears.indexOf(l.nx) >= 0 && l.peerHears && now - (l.peerHearsAt || 0) < GB_FRESH_MS && l.peerHears.has(x) &&
      typeof l.peerQ === 'number' && l.peerQ > 0 && !(l.peerRefuse && l.peerRefuse.has(x));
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
      if (!cs.length) {
        if (cur) { delete g.bsel[x]; changed = true; }
        // nadie me lo puede pasar; si alguno de mis tramos lo oye, está en la llamada: «Sin ruta con X» (no «No contestó»)
        var inCall = legs.some(function(l) { return l.peerHears && now - (l.peerHearsAt || 0) < GB_FRESH_MS && l.peerHears.has(x); });
        if (inCall && ol && !ol.noRoute) { ol.noRoute = true; console.log('[GCALL] Sin ruta con ' + x + ': nadie que lo oiga puede hacer de puente'); self._set(null); }
        return;
      }
      if (ol && ol.noRoute) ol.noRoute = false;
      var pool = cs.filter(function(l) { return !g.bavoid[x + '>' + l.nx]; });
      if (!pool.length) { pool = cs; cs.forEach(function(l) { delete g.bavoid[x + '>' + l.nx]; }); } // todos cayeron alguna vez: se reintenta
      var byQ = pool.slice().sort(function(a, b) { return (b.peerQ - a.peerQ) || (a.nx < b.nx ? -1 : 1); });
      if (cur) {
        var cl = null; pool.forEach(function(l) { if (l.nx === cur.b) cl = l; });
        var alive = now - cur.at < GB_GRACE_MS || now - (g.bflow[x + '>' + cur.b] || 0) < GB_DEAD_MS;
        if (cl && alive) {
          var best = byQ[0];
          if (best !== cl && best.peerQ >= cl.peerQ + GB_HYST_Q) {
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
      var pick = pool.slice().sort(function(a, b) { return (cover[b.nx] - cover[a.nx]) || (b.peerQ - a.peerQ) || (a.nx < b.nx ? -1 : 1); });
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
    o.f = g.bserve ? Object.keys(g.bserve) : [];
    o.z = g.brefuse || {};
    return o;
  },

  // Estado 'c' recibido de un tramo: su capacidad, sus pedidos y sus rechazos
  _bridgePeer(leg, o) {
    var me = this._nidSelf(), now = Date.now();
    if (typeof o.q === 'number') leg.peerQ = o.q;
    if (o.z && typeof o.z === 'object') leg.peerRefuse = new Set((Array.isArray(o.z[me]) ? o.z[me] : []).map(function(x) { return String(x); }));
    if (o.p && typeof o.p === 'object') { leg.peerReq = o.p; leg.peerReqAt = now; this._bridgeServe(); }
    else leg.peerReq = null;
  },

  // Puente: qué orígenes paso y a quién, con el tope q/25 (los ya aceptados primero; lo que no cabe, rechazado en 'z')
  _bridgeServe() {
    var g = this.gc; if (!g) return;
    var me = this._nidSelf(), now = Date.now(), want = {}, order = [];
    g.legs.forEach(function(y) {
      if (y.state !== 'active' || !y.peerReq || now - (y.peerReqAt || 0) >= GB_FRESH_MS) return;
      Object.keys(y.peerReq).forEach(function(x) {
        if (y.peerReq[x] !== me || !g.roster.has(x) || x === y.nx) return;
        var lx = g.legs.get(x); if (!lx || lx.state !== 'active') return;
        if (!want[x]) { want[x] = []; order.push(x); } want[x].push(y.nx);
      });
    });
    var cap = gbCap(this._myQ()), old = g.bserve || {}, serve = {}, refuse = {}, n = 0;
    order.sort(function(a, b) { return (old[b] ? 1 : 0) - (old[a] ? 1 : 0); });
    order.forEach(function(x) {
      if (n < cap) { serve[x] = new Set(want[x]); n++; }
      else want[x].forEach(function(y) { (refuse[y] = refuse[y] || []).push(x); });
    });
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
