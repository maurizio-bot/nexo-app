/**
 * directa_wifi.js — F-210: con los dos teléfonos en el MISMO Wi-Fi, la llamada va por su conexión directa (call_p2p.js, WebRTC) y el Wi-Fi
 * local (lan:) queda de reserva. Por lan: cada voz e imagen cruza de la web al nativo y vuelve como texto; por la directa no cruza nada y
 * viaja igual, dentro del Wi-Fi. Solo se prefiere si está COMPROBADO que no sale a internet: las direcciones del par que usa WebRTC.
 * Si por ella deja de llegar lo del otro, en el acto se vuelve al Wi-Fi local (no se espera a que WebRTC la dé por cortada: 4-9 s).
 */
var HUECO_MS = 400, HUECO_MAX_MS = 3000; // sin nada del otro en esto (o 5 veces su ritmo, si habla más espaciado) → al Wi-Fi local
var ESPERA_MS = 10000, ESPERA_MAX_MS = 300000, OLVIDA_MS = 120000; // cuánto se tarda en volver a probarla; se dobla si vuelve a fallar
var SIGUE_N = 3; // paquetes seguidos por el Wi-Fi local de quien venía por la directa: él la dejó, yo también (uno suelto llega tarde)

function _v4(a) { var m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(a); return m ? m.slice(1).map(Number) : null; }
function _privada(p) { return p[0] === 10 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31); }
// Los primeros 64 bits de una v6, escritos siempre igual
function _red6(a) {
  var s = String(a).toLowerCase().replace(/^\[|\]$|%.*$/g, ''), h = s.split('::');
  if (s.indexOf(':') < 0 || h.length > 2) return null;
  var i = h[0] ? h[0].split(':') : [], f = h.length === 2 && h[1] ? h[1].split(':') : [];
  if (h.length === 2) while (i.length + f.length < 8) i.push('0');
  i = i.concat(f);
  return i.length === 8 ? i.slice(0, 4).map(function(x) { return parseInt(x, 16) || 0; }).join(':') : null;
}
// ¿Dos direcciones de la misma red local?
export function mismaSubred(a, b) {
  a = String(a || ''); b = String(b || '');
  var x = _v4(a), y = _v4(b);
  if (x && y) return _privada(x) && _privada(y) && x[0] === y[0] && x[1] === y[1] && x[2] === y[2];
  if (x || y) return false;
  var r = _red6(a), s = _red6(b);
  return !!r && r === s && r !== '0:0:0:0';
}
// getStats() → ¿el par en uso va por dentro de la misma red? El otro tiene que ser su dirección propia ('host': ni la de su router ni un
// servidor de paso). Escondida (mDNS, «.local») sale vacía: ese nombre solo se resuelve dentro de la red local.
export function mismaRed(st) {
  var par = null, otro = null;
  st.forEach(function(r) {
    if (!r) return;
    if (r.type === 'transport' && r.selectedCandidatePairId) par = st.get(r.selectedCandidatePairId) || par;
    else if (r.type === 'candidate-pair' && (r.nominated || r.selected) && r.state === 'succeeded') otro = r;
  });
  par = par || otro;
  var l = par && st.get(par.localCandidateId), m = par && st.get(par.remoteCandidateId);
  if (!l || !m || m.candidateType !== 'host' || (l.candidateType !== 'host' && l.candidateType !== 'prflx')) return false;
  var a = l.address || l.ip || '', b = m.address || m.ip || '';
  return b ? mismaSubred(a, b) : true;
}

// ¿Usar ya la directa en vez del Wi-Fi local con ese contacto?
export function directaWifi(calls, nx) {
  var c = calls.call, p = calls.p2p;
  return !!(c && c.nx === nx && !calls._sinDirecta && p && typeof p.misma === 'function' && p.misma(nx) && !(c.dwNo && Date.now() < c.dwNo));
}
function _deja(c, now, por) {
  c.dwEsp = c.dwAt && now - c.dwNo < OLVIDA_MS ? Math.min(ESPERA_MAX_MS, c.dwEsp * 2) : ESPERA_MS;
  c.dwAt = now; c.dwNo = now + c.dwEsp;
  console.log('[CALL] Directa por el mismo Wi-Fi: ' + por + ' → sigue por el Wi-Fi local; la pruebo otra vez en ' + Math.round(c.dwEsp / 1000) + ' s'); // i18n-ok: registro
}
// Antes de mandar: si por la directa ya no llega nada del otro, se deja
export function directaVigila(calls, c, now) {
  if (c.camino !== 'p2p' || c.held || c.peerHeld || !directaWifi(calls, c.nx)) return;
  var hueco = now - (c.lastRx || c.startedAt || now), tope = Math.min(HUECO_MAX_MS, Math.max(HUECO_MS, 5 * (c.rxRitmo || 0)));
  if (hueco > tope) _deja(c, now, 'nada del otro en ' + hueco + ' ms');
}
// Al recibir (antes de apuntar lastRx): el ritmo del otro y si él dejó la directa
export function directaRecibe(calls, c, via, now) {
  if (c.lastRx) c.rxRitmo = (c.rxRitmo || 0) * 0.9 + Math.min(1000, now - c.lastRx) * 0.1;
  if (/^p2p/i.test(String(via))) { c.rxDir = true; c.rxLanN = 0; return; }
  if (!c.rxDir || !/^lan/i.test(String(via)) || ++c.rxLanN < SIGUE_N) return;
  c.rxDir = false;
  if (c.camino === 'p2p' && directaWifi(calls, c.nx)) _deja(c, now, 'el otro la dejó');
}
