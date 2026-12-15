// P4·F4 (15-12): el aviso «me voy» (v:0) de un contacto baja su `up` de internet al instante (net_link tick: `ido`). canReach/up siguen
// siendo «sesión viva» (tiempo real, p2p, llamadas), pero la cabecera, la lista y los hechos de la ruta daban «sin internet» aunque el
// buzón de relés (mailboxOk) y el FCM (fcmToken) le siguen entregando; al volver (v:1, segundos) el ícono volvía: vaivén.
// Ahora `net.alcanza(nx)` = canReach || (ido por un «me voy» FIRMADO y más nuevo que lo último oído, sin silencio > 150 s antes del aviso,
// con token FCM o buzón, y < 24 h desde su último contacto real). Un fallo/sin acuse del buzón lo apaga al instante hasta que llegue
// algo real de él; bloquear lo limpia. NetLink REAL + los métodos reales de ruta/enlaces (como auditcaminos.js).
//  M1  con token: canReach false pero alcanza true (rojo antes: no existe alcanza);
//  M2  _rutaHechos: h.net false y h.buzon true; linkOf(nx) sin cambio ('none') y linkOf(nx, true) = 'internet' (la cabecera);
//  M3  sin vaivén al alternar v:0 / v:1;
//  M4  sin token ni buzón: inalcanzable como hoy;
//  M5  «me voy» sin firma, más viejo que lo último oído, tras silencio > UP_MS o de hace > 24 h: no cuenta;
//  M6  fallo del buzón al enviar: alcanza false al instante; vuelve con algo real de él;
//  M7  bloquear lo limpia (y desbloquear no lo devuelve hasta un aviso firmado nuevo);
//  M8  (c1) ningún otro camino de los hechos cambia con/sin alcanza;
//  M10 (r2) el estado llega por _onPres con un aviso v:0 FIRMADO de verdad (identidad P-256, como SEG-2), no a mano: presSig sale de la
//      firma verificada; sin firma (con peerPi) se descarta y no cuenta;
//  M6b (r2) solo token FCM (sin buzón para él) y el envío por buzón se rechaza: alcanza false; no si es mi propio «Sin internet»;
//  M6c (r2) el buzón de ARCHIVOS rechaza: alcanza false;
//  M9  la lista (ble_ui.js) ya no escribe «En línea»/«Sin conexión» a mano: usa t() y los caminos alcanzables; la cabecera pide la vista.
// Uso: node mevoy.js
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');

(async () => {
  const r = { prueba: 'mevoy' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 300) : '')); };
  const noop = () => {};
  const NX = 'nxbbbbbbbb', MAC = 'AA:BB:CC:DD:EE:01';
  const store = {};
  global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  global.window = { NEXO_NET_RELAYS: [], NEXO_SPARE_RELAYS: [], NEXO_NO_JOIN: true, addEventListener: noop, dispatchEvent: () => true, localStorage: global.localStorage };
  global.CustomEvent = global.CustomEvent || class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  const olog = console.log, owarn = console.warn;
  console.log = noop; console.warn = noop;
  const src = (f) => fs.readFileSync(path.join(buildDir, 'src', f), 'utf8');
  try {
    const { NetLink } = await importSrc('net/net_link.js');
    const { BLE_BLOB_METHODS } = await importSrc('ui/ble_blobs.js');
    const { bleStartup } = await importSrc('ui/ble_startup.js');
    const { BLE_LINK_METHODS } = await importSrc('ui/ble_links.js');
    const bloq = await importSrc('ui/bloqueo.js');
    const now = Date.now(), MIN = 60000;
    const mkNet = () => {
      const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
      net._saveState = noop; net.online = () => true; net._netContacts = () => [{ nexoId: NX, publicKey: 'x' }];
      net.pairs.set(NX, {});
      const p = net._peer(NX);
      // B se fue: lo oí hace 3 min, su «me voy» (firmado) hace 2 min; tiene token del toque
      Object.assign(p, { up: false, lastRx: now - 3 * MIN, presT: now - 2 * MIN, presV: false, presSig: true, fcmToken: 'F'.repeat(40) });
      return net;
    };
    const mkBle = (net, f) => {
      f = f || {};
      const b = Object.assign({}, BLE_LINK_METHODS);
      ['_resolveDeviceIdForNexoId', '_resolveFallback', '_rutaHechos', '_internetCuenta', '_netLlego', '_rutaElegir', '_rutaCamb'].forEach((k) => { b[k] = bleStartup[k]; });
      b._deviceStates = new Map(); b._macToNexoId = new Map(); b._nexoIdToMac = new Map(); b._mtuByDevice = new Map(); b._bleDeadUntil = new Map(); b._lostPeers = new Set();
      b.connectedDevices = new Map(); b.foundDevices = new Map(); b._macOfOther = () => false;
      if (f.ble) { b._deviceStates.set(MAC, { state: 'ready_to_chat', since: Date.now() - 5000 }); b._macToNexoId.set(MAC, NX); b._mtuByDevice.set(MAC, 517); }
      b._getDeviceState = (d) => b._deviceStates.get(d) || b._deviceStates.get(String(d).toLowerCase().replace(/[:-]/g, '')) || {};
      b.lan = { canReach: () => !!f.lan }; b.net = net; b.calidad = null; b.relay = null;
      b.ackSystem = { sendWithRetry: () => (f.falla ? Promise.reject(new Error('sin acuse')) : Promise.resolve({})) };
      return b;
    };
    const al = (net) => (typeof net.alcanza === 'function' ? !!net.alcanza(NX) : null);

    // M1 / M2 / M3
    { const net = mkNet(), b = mkBle(net), p = net.peers.get(NX);
      ok('M1_canReach_false', net.canReach(NX) === false);
      ok('M1_alcanza_con_token', al(net) === true, 'alcanza=' + al(net));
      const h = b._rutaHechos(NX);
      ok('M2_hechos_net_false_buzon_true', h.net === false && h.buzon === true, 'net=' + h.net + ' buzon=' + h.buzon);
      ok('M2_linkOf_sin_cambio_para_los_demas', b.linkOf(NX) === 'none', 'linkOf=' + b.linkOf(NX));
      ok('M2_linkOf_vista_internet', b.linkOf(NX, true) === 'internet', 'vista=' + b.linkOf(NX, true));
      // vaivén: v:1 (en línea) → v:0 → v:1 → v:0: nunca «none» en la cabecera ni deja de alcanzar
      const vistas = [];
      for (let i = 0; i < 4; i++) {
        const v1 = i % 2 === 0, t0 = Date.now();
        if (v1) { p.up = true; p.lastRx = t0; p.presT = t0; p.presV = true; } else { p.up = false; p.presT = t0 + 1; p.presV = false; }
        vistas.push(b.linkOf(NX, true) + '/' + al(net));
      }
      ok('M3_sin_vaiven', vistas.every((x) => /^(internet|jump|bluetooth|wifi)\/true$/.test(x)), vistas.join(' '));
    }
    // M4: sin token ni buzón
    { const net = mkNet(), b = mkBle(net); net.peers.get(NX).fcmToken = ''; net.mailboxOk = () => false;
      const h = b._rutaHechos(NX);
      ok('M4_sin_token_ni_buzon_inalcanzable', al(net) === false && !h.buzon && b.linkOf(NX, true) === 'none', 'alcanza=' + al(net) + ' buzon=' + h.buzon + ' vista=' + b.linkOf(NX, true));
      net.mailboxOk = () => true; // sin token pero con buzón: sí
      ok('M4_con_buzon_sin_token_alcanza', al(net) === true);
    }
    // M5: el «me voy» que no cuenta
    { const casos = {
        sin_firma: (p) => { p.presSig = false; },
        mas_viejo_que_lo_oido: (p) => { p.lastRx = Date.now() - MIN; p.presT = Date.now() - 2 * MIN; },
        silencio_antes_del_aviso: (p) => { p.lastRx = Date.now() - 20 * MIN; p.presT = Date.now() - 2 * MIN; },
        mas_de_24h: (p) => { p.lastRx = Date.now() - 25 * 3600000; p.presT = Date.now() - 25 * 3600000 + MIN; },
        sin_aviso: (p) => { p.presT = 0; },
        con_voy_v1: (p) => { p.presV = true; p.lastRx = p.presT; },
      };
      Object.keys(casos).forEach((k) => { const net = mkNet(); casos[k](net.peers.get(NX)); ok('M5_' + k + '_no_cuenta', al(net) === false, 'alcanza=' + al(net)); });
      const net = mkNet(); net.peers.get(NX).lastRx = Date.now() - 20 * 3600000; net.peers.get(NX).presT = Date.now() - 20 * 3600000 + MIN;
      ok('M5_contraprueba_20h_si_cuenta', al(net) === true);
    }
    // M6: el buzón falla / no acusa
    { const net = mkNet(), b = mkBle(net, { falla: true });
      let err = null; try { await b._sendViaNetMailbox(NX, 'hola', 'm1'); } catch (e) { err = e; }
      ok('M6_el_fallo_se_propaga', !!err && /sin acuse/.test(err.message));
      ok('M6_falla_alcanza_false_al_instante', al(net) === false, 'alcanza=' + al(net));
      ok('M6_linkOf_vista_none', b.linkOf(NX, true) === 'none');
      const p = net.peers.get(NX), t = Date.now() + 50; p.lastRx = t; p.presT = t + 10; // algo real de él (y se vuelve a ir)
      ok('M6_algo_real_lo_devuelve', al(net) === true, 'alcanza=' + al(net));
      const ok2 = mkNet(), b2 = mkBle(ok2, { falla: false }); await b2._sendViaNetMailbox(NX, 'hola', 'm2');
      ok('M6_contraprueba_con_acuse_sigue', al(ok2) === true);
    }
    // M6b (r2): solo token FCM (el buzón no lo cubre) y el envío por buzón se rechaza
    { const net = mkNet(); net.mailboxOk = () => false; const b = mkBle(net, {});
      ok('M6b_antes_alcanza_por_token', al(net) === true);
      let err = null; try { await b._sendViaNetMailbox(NX, 'hola', 'm3'); } catch (e) { err = e; }
      ok('M6b_rechazo', !!err);
      ok('M6b_rechazo_apaga_alcanza', al(net) === false, 'alcanza=' + al(net));
      const sin = mkNet(); sin.mailboxOk = () => false; sin.online = () => false; const b2 = mkBle(sin, {});
      try { await b2._sendViaNetMailbox(NX, 'hola', 'm4'); } catch (e) {}
      ok('M6b_mi_sin_internet_no_marca_falla', !(sin.peers.get(NX).alcFallaAt > 0), 'alcFallaAt=' + sin.peers.get(NX).alcFallaAt);
    }
    // M6c (r2): el buzón de archivos rechaza
    { const net = mkNet(); const b = mkBle(net, {}); Object.assign(b, { _fileToBlobMailbox: BLE_BLOB_METHODS._fileToBlobMailbox, _blobOnlineOk: () => false });
      net.mailboxFilesOk = () => true;
      b.ackSystem._sendFileViaBlobMailbox = () => Promise.reject(Object.assign(new Error('Buzón de archivos no disponible'), { code: 'PEER_ABSENT' }));
      ok('M6c_antes_alcanza', al(net) === true);
      let err = null, pr = null; try { pr = b._fileToBlobMailbox(NX, 'f1', 'QUJD', {}, false, true); await pr; } catch (e) { err = e; }
      ok('M6c_se_envio_por_buzon_y_rechazo', !!pr && !!err, 'pr=' + !!pr);
      ok('M6c_rechazo_apaga_alcanza', al(net) === false, 'alcanza=' + al(net));
    }
    // M10 (r2): por _onPres con un aviso v:0 FIRMADO de verdad
    { const D = path.join(__dirname, '.deps/node_modules/@noble');
      const { p256 } = await import(path.join(D, 'curves/nist.js')); const { schnorr } = await import(path.join(D, 'curves/secp256k1.js'));
      const { hmac } = await import(path.join(D, 'hashes/hmac.js')); const { sha256 } = await import(path.join(D, 'hashes/sha2.js'));
      const hx = (u) => Buffer.from(u).toString('hex'), b64 = (u) => Buffer.from(u).toString('base64');
      const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
      const idSk = p256.utils.randomSecretKey ? p256.utils.randomSecretKey() : p256.utils.randomPrivateKey(), idPub = p256.getPublicKey(idSk, false);
      const raw = Buffer.alloc(32, 7), PW = 6 * 3600000;
      const mk = (firmar) => {
        const net = mkNet(); const p = net.peers.get(NX); Object.assign(p, { presT: 0, presV: true, presSig: false, lastRx: Date.now() - 3 * MIN });
        net._netContacts = () => [{ nexoId: NX, publicKey: b64(idPub) }];
        net.state.peerPres = { [NX]: b64(raw) }; net.state.peerPi = {}; net.state.peerPresT = {};
        net._deliver = noop; net._presAuthors(net._netContacts()); return net;
      };
      const aviso = async (net, firmar, t) => {
        const w = Math.floor(Date.now() / PW), sk = Buffer.from((BigInt('0x' + hx(hmac(sha256, raw, Buffer.from('pres|' + w)))) % (N - 1n) + 1n).toString(16).padStart(64, '0'), 'hex');
        const pub = hx(schnorr.getPublicKey(sk));
        let txt = JSON.stringify({ t, v: 0, pv: 1, w: 0 });
        if (firmar) { const sg = p256.sign(new TextEncoder().encode('NEXO-PRES-ID-v1|' + w + '|' + pub + '|' + txt), idSk, { prehash: true, format: 'compact' }); txt = txt.slice(0, -1) + ',"is":"' + b64(sg) + '"}'; }
        const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']), iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: Buffer.from('NEXO-PRES|' + w) }, key, Buffer.from(txt)));
        await net._onPres({ id: 'x' + t, pubkey: pub, kind: 30078, created_at: Math.floor(Date.now() / 1000), tags: [['d', 'nx']], content: Buffer.concat([Buffer.from(iv), Buffer.from(ct)]).toString('base64') });
      };
      const n1 = mk(); n1.state.peerPi[NX] = 1; // ya me dijo que firma
      await aviso(n1, true, Date.now() - 2 * MIN);
      const p1 = n1.peers.get(NX);
      ok('M10_firmado_entra_por_onPres', p1.presV === false && p1.presSig === true, 'presV=' + p1.presV + ' presSig=' + p1.presSig + ' presT=' + p1.presT);
      ok('M10_firmado_alcanza', al(n1) === true, 'alcanza=' + al(n1));
      const n2 = mk(); n2.state.peerPi[NX] = 1; await aviso(n2, false, Date.now() - 2 * MIN);
      ok('M10_sin_firma_se_descarta_y_no_alcanza', !(n2.peers.get(NX).presT > 0) && al(n2) === false, 'presT=' + n2.peers.get(NX).presT + ' alcanza=' + al(n2));
      const n3 = mk(); await aviso(n3, false, Date.now() - 2 * MIN); // build vieja: nunca dijo que firma
      ok('M10_sin_firma_y_sin_peerPi_no_cuenta', n3.peers.get(NX).presSig === false && al(n3) === false, 'presSig=' + n3.peers.get(NX).presSig);
    }
    // M7: bloquear
    { const net = mkNet(); global.window.bleInterface = { net, renderContactsList: noop };
      bloq.setBlocked(NX, true);
      ok('M7_bloqueado_no_alcanza', al(net) === false, 'alcanza=' + al(net));
      bloq.setBlocked(NX, false);
      ok('M7_desbloquear_no_lo_devuelve_sin_aviso_nuevo', al(net) === false, 'alcanza=' + al(net));
      delete global.window.bleInterface;
    }
    // M8 (c1): ningún camino de los hechos desaparece ni cambia
    { const difs = [];
      for (const f of [{}, { lan: true }, { ble: true }, { lan: true, ble: true }]) {
        const net = mkNet(), con = mkBle(net, f)._rutaHechos(NX);
        const net2 = mkNet(); net2.peers.get(NX).fcmToken = ''; net2.mailboxOk = () => false;
        const sin = mkBle(net2, f)._rutaHechos(NX);
        Object.keys(sin).forEach((k) => { if (k === 'buzon' || k === 'now') return; if (JSON.stringify(sin[k]) !== JSON.stringify(con[k])) difs.push(JSON.stringify(f) + ' ' + k); });
        Object.keys(con).forEach((k) => { if (!(k in sin) && k !== 'buzon') difs.push(JSON.stringify(f) + ' nuevo ' + k); });
      }
      ok('M8_c1_ningun_camino_cambia', !difs.length, difs.join(' | '));
    }
    // M9: la lista y la cabecera
    { const ui = src('ui/ble_ui.js'), main = src('main.js');
      const li = ui.split('\n').find((l) => /var lastMsg = /.test(l)) || '';
      ok('M9_lista_sin_literales_de_presencia', !/'En línea'|'Sin conexión'/.test(li), li.slice(0, 160));
      ok('M9_lista_usa_t_de_caminos', /_viasLista\(/.test(li) && /t\('st_offline'/.test(ui), '');
      ok('M9_cabecera_pide_la_vista', /bi\.linkOf\(cid, true\)/.test(main));
    }
  } catch (e) { fallos.push('error ' + (e && e.stack)); }
  console.log = olog; console.warn = owarn;
  r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos;
  console.log('MEVOY ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
