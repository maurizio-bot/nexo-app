// P6·S10 (P-9, 15-12) — PRUEBA DE UNIDAD «roja antes»: el nombre del teléfono (nm) del kx NO se le dice a un desconocido con «Agregar»
// cerrado (p. ej. el que Jump conecta «de paso»); sí a contactos que lo prueban y a todos
// con «Agregar» abierto o sin contactos. Antes: _sendKx ponía nm a CUALQUIERA que se conectara (ble_keys.js _kxPacketBase).
// Uso: node kxnombre_unit.js [dir_build]
'use strict';
const path = require('path');
const fs = require('fs');
const { importSrc, buildDir } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) { /* */ } }

(async () => {
  const M = await importSrc('ui/ble_keys.js');
  const K = M.BLE_KEY_METHODS;
  const fallos = [];
  const chk = (c, m) => { if (!c) fallos.push(m); };
  chk(typeof K._kxNombreOk === 'function', 'existe _kxNombreOk');
  if (typeof K._kxNombreOk === 'function') {
    const contactos = [{ nexoId: 'nxcontact1' }];
    window.vaultLoadContacts = () => contactos;
    const mk = (o) => Object.assign(Object.create(K), { _visibleUntil: 0, _isVisible() { return Date.now() < this._visibleUntil || contactos.length === 0; }, _nearOut: () => null, _reqStore: () => [] }, o || {});
    const A = mk();
    chk(A._kxNombreOk('nxcontact1', 'AA:BB:CC:00:00:01') === false, 'S10 z1: el ID de un contacto SIN prueba (kx firmado con su clave guardada) NO lleva nombre');
    A._kxProofMark('AA:BB:CC:00:00:01', 'nxcontact1');
    chk(A._kxNombreOk('nxcontact1', 'AA:BB:CC:00:00:01') === true, 'contacto con prueba: sí lleva nombre');
    chk(A._kxNombreOk('nxcontact1', 'AA:BB:CC:00:00:02') === false, 'z1: la prueba es de ESA dirección, no de otra que dice ser él');
    A._kxProof.forEach((o) => { o.t = Date.now() - 11 * 60 * 1000; });
    chk(A._kxNombreOk('nxcontact1', 'AA:BB:CC:00:00:01') === false, 'z1: la prueba caduca (10 min)');
    chk(A._kxNombreOk('nxextrano1') === false, 'desconocido con «Agregar» cerrado: SIN nombre');
    chk(A._kxNombreOk('') === false, 'sin NEXO ID conocido (Jump de paso) con «Agregar» cerrado: SIN nombre');
    const B = mk({ _visibleUntil: Date.now() + 60000 });
    chk(B._kxNombreOk('nxextrano1') === true && B._kxNombreOk('') === true, '«Agregar» abierto: todos ven el nombre (fácil de agregar)');
    const C = mk({ _nearOut: (nx) => nx === 'nxenlace01' ? { id: nx } : null });
    chk(C._kxNombreOk('nxenlace01') === false, 'solicitud mía pendiente: basta decir ese ID, así que SIN nombre (va en la solicitud)');
    const D = mk({ _reqStore: (k) => k === 'nexo_req_in' ? [{ id: 'nxreinst01' }] : [] });
    chk(D._kxNombreOk('nxreinst01') === false, 'solicitud suya: la abre el propio extraño, así que SIN nombre (va en la aceptación)');
    chk(D._kxNombreOk('nxextrano1') === false, 'otro desconocido: sin nombre');
    contactos.length = 0; // sin contactos: visible siempre
    chk(mk()._kxNombreOk('nxextrano1') === true, 'sin contactos: visible (como antes)');
  }
  // _sendKx aplica la regla antes de firmar y mandar (el nm se quita del paquete, también el de la respuesta a un kx ajeno)
  const src = fs.readFileSync(path.join(buildDir, 'src', 'ui', 'ble_keys.js'), 'utf8');
  chk(/!self\._kxNombreOk\(peerNx, deviceId\)\) \{ delete pkt\.nm; delete pkt\.bd; \}/.test(src), '_sendKx quita nm y bd (n1) si _kxNombreOk(peerNx, deviceId) es falso');
  // Nativo (app cerrada/2.º plano): la tarjeta lleva nm solo si el que pregunta es un contacto con claves cargadas; con ackKeys vacío, sin nm
  const kt = (f) => { try { return fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble', f), 'utf8'); } catch (e) { return ''; } };
  const bg = kt('PluginBackground.kt'), rx = kt('PluginRx.kt');
  chk(/fun NexoBlePlugin\.kxNameOk\(json: String\): Boolean \{\s*if \(ackKeys\.isEmpty\(\)\) return false/.test(bg) && /KxProof\.ok\(json/.test(bg), 'nativo: kxNameOk es falso con ackKeys vacío y exige la marca kt (KxProof)');
  chk(/remove\("bd"\)/.test(kt('KxProof.kt')), 'nativo: kxSinNombre quita también bd (n1)');
  chk(/pkt\.kt = t/.test(src), 'z1: el kx de pregunta a un contacto lleva kt (marca con la llave de la pareja)');
  chk(/fun kxSinNombre\(card: String\)[^\n]*KxProof\.sinNombre/.test(bg) && /fun sinNombre\(card: String\)[^\n]*remove\("nm"\)/.test(kt('KxProof.kt')), 'nativo: kxSinNombre quita nm');
  chk(/nativeKx\(deviceId: String, withName: Boolean = false\)/.test(bg) && /if \(withName\) card else kxSinNombre\(card\)/.test(bg), 'nativo: nativeKx manda sin nm salvo withName');
  chk(/nativeKx\(deviceId, kxNameOk\(extraction\.json\)\)/.test(rx), 'nativo: PluginRx pasa kxNameOk a nativeKx');
  console.log('KXNOMBRE ' + JSON.stringify({ prueba: 'kxnombre_unit', resultado: fallos.length ? 'FALLO' : 'OK', fallos }));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('KXNOMBRE ' + JSON.stringify({ prueba: 'kxnombre_unit', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
