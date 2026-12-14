// Auditoría 06-12, hallazgo 15: los fallos dentro de decisiones de enrutado se tragaban con `catch {}` (un error al subir los pendientes a
// un camino mejor, o al reenviar al volver internet, no dejaba rastro). Ahora van al registro con [RUTA-ERR], se cuentan
// (window.NEXO_rutaErr) y salen en el diagnóstico.
//  E1 un fallo al mejorar los enlaces al quedar «en línea por internet» (_netUp → upgradeLinks) se cuenta y avisa (rojo antes: silencio).
//  E2 un fallo al reenviar pendientes al volver internet (_netOnline) también, y el resto de contactos se sigue atendiendo.
//  E3 el diagnóstico (usageSpeedLines) dice cuántos y de qué tipo.
// Uso: node rutaerr.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
global.window = global.window || { Capacitor: { Plugins: {} }, addEventListener() {}, dispatchEvent() { return true; } };
global.CustomEvent = global.CustomEvent || function CustomEvent(n, o) { this.type = n; this.detail = o && o.detail; };
try { if (!global.localStorage) global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {}, key() { return null; }, length: 0 }; } catch (e) {}

(async () => {
  const r = { prueba: 'rutaerr' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const warns = []; const w0 = console.warn; console.warn = (...a) => { warns.push(a.join(' ')); };
  const { BLE_LINK_METHODS: L } = await importSrc('ui/ble_links.js');
  const resent = [];
  const self = Object.assign({}, L, {
    _deviceStates: new Map(), _macToNexoId: new Map(), _lostPeers: new Set(), _processPendingMessages() {}, ackSystem: { upgradeLinks() { throw new Error('fallo simulado al mejorar'); }, resumeOutgoingTransfers() {} },
    _resolveDeviceIdForNexoId: () => null, _getDeviceState: () => ({}), _markPeerLost() {}, linkOf: () => 'net',
    net: { _netContacts: () => [{ nexoId: 'nxaaaaaaaa' }, { nexoId: 'nxbbbbbbbb' }] },
    _avisar(nx, m, ms) { var s = this; return ms == null ? s._resendPendingMessages(nx) : setTimeout(function() { try { s._resendPendingMessages(nx); } catch (e) {} }, ms); }, // 14 E4 L1: la entrada única (como ble_messages.js)
    _resendPendingMessages(nx) { if (nx === 'nxaaaaaaaa') throw new Error('fallo simulado al reenviar'); resent.push(nx); },
  });
  try { self._netUp('nxbbbbbbbb'); } catch (e) {}
  resent.length = 0;
  const c1 = (window.NEXO_rutaErr && window.NEXO_rutaErr.por) || {};
  ok('E1_mejorar_enlaces_contado', c1['upgradeLinks.net'] === 1 && warns.some((x) => /\[RUTA-ERR\] upgradeLinks\.net/.test(x)), JSON.stringify(c1));
  self._netOnline();
  const c2 = (window.NEXO_rutaErr && window.NEXO_rutaErr.por) || {};
  ok('E2_reenviar_contado_y_sigue', c2['netOnline.resend'] === 1 && resent.join() === 'nxbbbbbbbb', JSON.stringify(c2) + ' resent=' + resent.join());
  const { usageSpeedLines } = await importSrc('ui/usage_stats.js');
  let lines = [];
  try { lines = usageSpeedLines() || []; } catch (e) { lines = ['ERR ' + e.message]; }
  ok('E3_en_el_diagnostico', lines.some((x) => /Errores en decisiones de ruta: 2 .*upgradeLinks\.net ×1.*netOnline\.resend ×1/.test(x)), JSON.stringify(lines.filter((x) => /ruta|ERR/i.test(x))));
  console.warn = w0;
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('RUTAERR ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('RUTAERR ' + JSON.stringify({ prueba: 'rutaerr', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
