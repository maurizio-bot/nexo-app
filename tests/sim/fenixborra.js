// S-15c · punto 1 (reporte del dueño, 3588 y 3592: ~75 «Segmento … no abre con ninguna llave» al borrar a un guardián): borrar guardianes no
// debe dejar mensajes fuera del respaldo. Camino real: onContactRemoved (lo llama la app al borrar un contacto) y la vuelta del dueño (tick);
// lo que recibe cada guardián sale de sendFile y la cuenta se abre como al recuperar (llave de la época que se juntó + acc.ks).
//  B  borrar a dos guardianes seguidos, con la cuenta nueva ya entregada y los segmentos re-cifrados aún sin entregar (van de uno en uno y solo
//     con la app en segundo plano): los que quedan tienen los segmentos con la llave de hace DOS épocas; si el teléfono se pierde ahora, la
//     cuenta debe traer con qué abrirlos.
//  C  entregados los re-cifrados: las llaves de épocas viejas se sueltan (estado, cuenta y archivo ≤ 1 anterior; P-18 no se afloja).
//  E  un segmento que llega al guardián mientras se re-cifra no cuenta como «entregado» el nuevo.
//  A  segmentos que no abren con ninguna llave (versiones de antes que soltaron la suya): sus mensajes y fotos siguen en el historial del
//     teléfono → se respaldan otra vez, sin repetir los que ya estaban bien.
//  P  si el historial de un chat no se pudo leer entero, el hueco sigue pendiente (no se da por rehecho).
// Uso: node fenixborra.js <dir_build>
'use strict';
const nodeCrypto = require('crypto');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'fenixborra' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  let clock = Date.now(); const realNow = Date.now; Date.now = () => clock;
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  global.dispatchEvent = () => true; global.addEventListener = () => {};
  if (!global.crypto) global.crypto = nodeCrypto.webcrypto;
  const files = new Map();
  global.Capacitor = { Plugins: { NexoBLE: {
    loadFromFile: async ({ filename }) => (files.has(filename) ? { exists: true, content: files.get(filename) } : { exists: false }),
    saveToFile: async ({ filename, content }) => { files.set(filename, content); return {}; },
    deleteFile: async ({ filename }) => { files.delete(filename); return {}; },
  } } };
  const F = await importSrc('fenix/fenix.js');
  const A = await importSrc('fenix/fenix_archivo.js');
  const ME = 'nxdddddddd', G = ['nxg1111111', 'nxg2222222', 'nxg3333333', 'nxg4444444', 'nxg5555555'];
  const HORA = 3600 * 1000;

  // Un dueño con sus guardianes y un historial de n mensajes (y una foto) con el primero
  const montar = async (n) => {
    files.clear();
    const hist = {}; let vivos = G.slice();
    G.forEach((g) => { hist[g] = []; });
    const msg = (i, ts, x) => Object.assign({ msgId: 'm' + i, content: 'hola ' + i, timestamp: ts, _own: true, type: 'text' }, x || {});
    for (let i = 0; i < n; i++) hist[G[i % 2 ? 3 : 4]].push(msg(i, clock - (n - i) * 60000));
    hist[G[3]].push(msg('foto', clock - 30000, { content: '', attachmentType: 'image', attachmentPayload: 'aGVsbG8gZm90bw==', attachmentMeta: { name: 'a.jpg', mime: 'image/jpeg', size: 10 } }));
    global.vaultLoadMessages = async (nx) => (hist[nx] || []).slice();
    const guarda = {}; G.forEach((g) => { guarda[g] = { segs: {}, put: null }; });
    const red = { segs: true, alEnviar: null };
    const ble = { localNexoId: ME, localDeviceName: 'Dueño', _foreground: false,
      getBLEContacts: () => vivos.map((nx) => ({ nexoId: nx, publicKey: 'pk', proto: 2, fx: 3 })),
      ackSystem: { sendFile: async (dev, id, b64, o) => {
        const p = JSON.parse(Buffer.from(b64, 'base64').toString()), nx = String(dev).replace(/^[a-z]+:/, '');
        if (p.k === 'seg') { if (red.alEnviar) await red.alEnviar(nx, p); if (!red.segs) throw new Error('enlace caído'); guarda[nx].segs[p.id] = p.blob; } else if (p.k === 'put') guarda[nx].put = p;
      } } };
    const f = F.createFenix(ble); f.roto = {}; f.ent = null;
    f._ros = async () => null; f._opTick = async () => {}; f._ctlSigned = () => {}; f._ctl = () => {};
    f._account = async () => ({ identity: { pub: 'x' }, contacts: vivos.map((nx) => ({ nexoId: nx })) });
    f._devArchivo = (nx) => (vivos.includes(nx) ? nx : null); f._readyDevice = () => null; f._askKx = () => {};
    G.forEach((g) => { f.peers.add(g); f.levels.set(g, 3); });
    const vueltas = async (k) => { for (let i = 0; i < k; i++) { clock += HORA; await f._ownerTick(); for (let j = 0; j < 20; j++) await new Promise((s) => setImmediate(s)); } };
    const borrar = async (nx) => { vivos = vivos.filter((x) => x !== nx); await f.onContactRemoved(nx); };
    // Lo que se recupera si el teléfono se pierde ahora: cuenta de un guardián de la época vigente + todos los segmentos que tienen los que quedan
    const recuperar = async () => {
      const put = vivos.map((g) => guarda[g].put).filter((p) => p && p.ep === f.state.ep)[0];
      if (!put) return { ids: [], ks: -1, sinAbrir: -1 };
      const abre = async (kHex, blob, aad) => { const raw = Buffer.from(blob, 'base64'); const key = await crypto.subtle.importKey('raw', Buffer.from(kHex, 'hex'), 'AES-GCM', false, ['decrypt']);
        return JSON.parse(Buffer.from(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: Buffer.from('NEXO-FENIX|v1|' + ME + '|' + aad) }, key, raw.subarray(12))).toString()); };
      const acc = await abre(f.state.k, put.blob, String(put.ep)), ks = [f.state.k].concat(acc.ks || []);
      const ids = {}; let sinAbrir = 0;
      for (const g of vivos) for (const id of Object.keys(guarda[g].segs)) {
        let p = null; for (const k of ks) { try { p = await abre(k, guarda[g].segs[id], 'seg:' + id); break; } catch (e) { /* otra llave */ } }
        if (!p) { sinAbrir++; continue; }
        if (p.kind === 'med') ids['med:' + p.msgId] = 1; else p.items.forEach((x) => { ids[x.m.msgId] = 1; });
      }
      return { ids: Object.keys(ids), ks: (acc.ks || []).length, sinAbrir };
    };
    const todos = () => Object.keys(hist).reduce((a, g) => a.concat(hist[g].map((m) => m.msgId)), []).concat('med:mfoto');
    const faltan = (rec) => todos().filter((id) => !rec.ids.includes(id));
    return { f, ble, red, guarda, hist, vueltas, borrar, recuperar, faltan, msg };
  };

  // ── B y C ──
  let d = await montar(40);
  await d.vueltas(8);
  let rec = await d.recuperar();
  ok('B0_respaldo_completo_antes', d.faltan(rec).length === 0, 'faltan=' + d.faltan(rec).length + ' ks=' + rec.ks);
  d.red.segs = false;
  // Dos que no sean los únicos que guardan un mismo segmento (si lo fueran, no quedaría copia de él hasta la próxima entrega)
  const par = [[0, 1], [0, 2], [1, 2]].map((x) => x.map((i) => G[i])).find((x) => d.f.msgs.segs.every((g) => Object.keys(g.holders).some((nx) => !x.includes(nx))));
  ok('B0_pareja', !!par);
  // los que quedan fallan una prueba (ok = false) pero SÍ tienen sus segmentos
  for (const g of G.slice(0, 5)) await d.f._onSegProof({ n: 'x', sp: 'mal' }, g, { nx: g });
  const vieja = JSON.parse(JSON.stringify(d.guarda));
  await d.borrar(par[0]); await d.vueltas(2);
  rec = await d.recuperar();
  ok('B1_borrado_uno', d.faltan(rec).length === 0, 'faltan=' + d.faltan(rec).length);
  // R: uno devuelve el segmento de antes: no cuenta como que ya tiene el re-cifrado
  const gR = d.f.msgs.segs.find((x) => !x.med), hR = Object.keys(gR.holders).find((nx) => vieja[nx].segs[gR.id]);
  await d.f._onSegsBack({ o: ME, list: [{ id: gR.id, blob: vieja[hR].segs[gR.id], ts: gR.ts }] }, hR);
  ok('R1_devuelto_viejo_no_es_el_nuevo', gR.holders[hR].ok === false, JSON.stringify(gR.holders));
  await d.borrar(par[1]); await d.vueltas(2);
  rec = await d.recuperar();
  ok('B2_borrados_dos_seguidos', d.faltan(rec).length === 0, 'faltan=' + d.faltan(rec).length + ' de 42, segmentos sin abrir=' + rec.sinAbrir);
  d.red.segs = true;
  await d.vueltas(14);
  rec = await d.recuperar();
  ok('C1_entregados_abren_todos', d.faltan(rec).length === 0 && rec.sinAbrir === 0, 'faltan=' + d.faltan(rec).length + ' sinAbrir=' + rec.sinAbrir);
  const kf = JSON.parse(files.get(A.KEYS_FILE) || '{}').ks || [];
  ok('C2_suelta_las_viejas', (d.f.state.oldKs || []).length <= 1 && kf.length <= 2 && rec.ks <= 1, JSON.stringify({ estado: (d.f.state.oldKs || []).length, archivo: kf.length, cuenta: rec.ks }));

  // M: datos de la versión de antes con entregas pendientes → al cargar se conservan las llaves hasta entregarlas
  const m0 = JSON.parse(JSON.stringify(d.f.msgs)), s0 = JSON.parse(JSON.stringify(d.f.state)); delete m0.kvM; s0.oldKs = [nodeCrypto.randomBytes(32).toString('hex')];
  Object.values(m0.segs[0].holders)[0].ok = false;
  const fm = F.createFenix(d.ble); fm.roto = {}; fm._fxCargar({ state: { st: 'ok', v: s0 }, msgs: { st: 'ok', v: m0 } }, fm._fxFiles);
  ok('M1_pendiente_de_antes_conserva_llave', typeof fm._fxNecesarias === 'function' && (await fm._fxNecesarias(s0.oldKs)).length === 1 && fm.state.segPend === true, '');

  // ── E: el re-cifrado cae en medio de una entrega ──
  d = await montar(40);
  let cruzado = null;
  d.red.alEnviar = async (nx, p) => { if (cruzado || p.id.charAt(0) !== 's') return; cruzado = { nx, id: p.id }; d.f.state.segPend = true; const s = d.f.state; s.oldKs = [s.k]; s.k = nodeCrypto.randomBytes(32).toString('hex'); await d.f._segRecifrar(); };
  for (let i = 0; i < 6 && !cruzado; i++) await d.vueltas(1);
  const gE = cruzado && d.f.msgs.segs.find((x) => x.id === cruzado.id);
  ok('E1_no_cuenta_como_entregado', !!gE && d.guarda[cruzado.nx].segs[gE.id] !== gE.blob && gE.holders[cruzado.nx].ok === false, JSON.stringify(gE && gE.holders));

  // ── L: el archivo de un medio no se deja leer una vez → sigue pendiente y no se queda con la llave vieja
  d = await montar(40);
  await d.vueltas(8);
  const pl = global.Capacitor.Plugins.NexoBLE, lee = pl.loadFromFile, gL = d.f.msgs.segs.find((x) => x.med); let fallosL = 1;
  pl.loadFromFile = async (a) => { if (gL && a.filename === gL.ref && fallosL-- > 0) throw new Error('disco ocupado'); return lee(a); };
  await d.borrar(G[0]); await d.vueltas(1);
  pl.loadFromFile = lee;
  await d.vueltas(1);
  let abreL = false; try { await d.f._segOpen((await d.f._segKeys()).slice(0, 1), files.get(gL.ref), gL.id); abreL = true; } catch (e) { /* llave vieja */ }
  ok('L1_medio_sin_leer_se_recifra_despues', abreL);
  // K: una llave apuntada hace más de 30 días no hace nacer vencida a la nueva
  const gK = d.f.msgs.segs.find((x) => !x.med); gK.kv = ['vieja']; gK.kvAt = clock - 40 * 24 * HORA; d.red.segs = false;
  const kK = d.f.state.k; await d.borrar(G[1]); await d.vueltas(1);
  ok('K1_la_nueva_no_nace_vencida', (await d.f._fxNecesarias([kK])).length === 1, JSON.stringify(gK.kv));

  // ── A: segmentos cuya llave ya no existe ──
  d = await montar(40);
  await d.vueltas(8);
  const antes = d.f.msgs.segs.map((g) => g.id);
  d.f.state.k = nodeCrypto.randomBytes(32).toString('hex'); delete d.f.state.oldKs; d.f.state.segPend = false; d.f._ks = [d.f.state.k]; // lo que dejaban las versiones de antes
  for (let i = 100; i < 125; i++) d.hist[G[4]].push(d.msg(i, clock + (i - 100) * 1000));
  await d.vueltas(3); // estos 25 van en un segmento nuevo, con la llave de ahora
  const sano = d.f.msgs.segs.filter((g) => !antes.includes(g.id)).map((g) => g.id);
  // P: al rehacer, un chat no se lee entero
  const leer = global.vaultLoadMessages; let mala = true;
  global.vaultLoadMessages = async (nx) => { const l = await leer(nx); if (mala && nx === G[4]) { const m = l.slice(0, 1); Object.defineProperty(m, '_nxPend', { value: true }); return m; } return l; };
  await d.borrar(G[0]); await d.vueltas(3);
  mala = false;
  await d.vueltas(12);
  rec = await d.recuperar();
  ok('A1_mensajes_respaldados_otra_vez', antes.length > 0 && sano.length > 0 && d.faltan(rec).filter((x) => x !== 'med:mfoto').length === 0, 'faltan=' + d.faltan(rec).length + ' antes=' + antes.length + ' sanos=' + sano.length);
  ok('A2_foto_respaldada_otra_vez', rec.ids.includes('med:mfoto'), '');
  ok('A3_sin_muertos_en_la_lista', d.f.msgs.segs.every((g) => !antes.includes(g.id)), 'quedan=' + d.f.msgs.segs.filter((g) => antes.includes(g.id)).length);
  const veces = {}; const keys = await d.f._segKeys();
  for (const g of d.f.msgs.segs.filter((x) => !x.med)) { try { (await d.f._segOpen(keys, g.blob, g.id)).items.forEach((x) => { veces[x.m.msgId] = (veces[x.m.msgId] || 0) + 1; }); } catch (e) { /* no abre */ } }
  ok('A4_sin_repetir', Object.keys(veces).length === 66 && Object.values(veces).every((v) => v === 1), JSON.stringify({ distintos: Object.keys(veces).length, repetidos: Object.values(veces).filter((v) => v > 1).length }));

  // ── M: los MB del dueño (52,7 y 55,5 MB en un día, todo por Wi-Fi) ── él guarda hasta 30 MB de fotos y audios y cada guardián solo 20 por
  // contacto: el guardián tiraba lo más viejo, en la prueba diaria decía que le faltaba, se le mandaba otra vez y lo volvía a tirar, cada día.
  // Y con el guardián solo por Wi-Fi o internet (sin enlace Bluetooth, _readyDevice nulo) la prueba diaria no se le mandaba nunca: a los 7 días se le
  // daba por perdido y se le mandaba TODO otra vez. Guardianes de verdad (su _onSeg con el tope y su _onPing), con los topes a escala
  global.NEXO_FENIX_TEST = { medMax: 30000, nodeMedCap: 20000 };
  Date.now = () => (clock += 1); // el reloj avanza (cada foto con su hora, como en el teléfono)
  d = await montar(0);
  for (const g of G.slice(2)) await d.borrar(g);
  const nodos = {};
  G.slice(0, 2).forEach((g) => { const n = F.createFenix({ localNexoId: g, _foreground: false, getBLEContacts: () => [{ nexoId: ME, publicKey: 'pk', proto: 2, fx: 3 }] });
    n.store = { owners: {}, segs: {}, media: {} }; n._saveStore = async () => {}; n._opPing = async () => null; nodos[g] = n; });
  // El fragmento también lo guardan de verdad (24-12, M6 roja 2 de ~20 con carga): sin él cada respuesta decía «no lo tengo» (node.ep = -1) y, si caía
  // en la última vuelta de M4, la de M6 volvía a entregarlo en vez de mandar la prueba por la red
  let bytes = 0; const enviar = d.ble.ackSystem.sendFile;
  d.ble.ackSystem.sendFile = async (dev, id, b64, o) => { const p = JSON.parse(Buffer.from(b64, 'base64').toString()), nx = String(dev).replace(/^[a-z]+:/, ''); if (p.k === 'seg') { bytes += b64.length; await nodos[nx]._onSeg(p, ME); } else if (p.k === 'put') await nodos[nx]._onPut(p, ME); return enviar(dev, id, b64, o); };
  d.f._ctlSigned = (dev, nx, m) => { if (m && m.type === 'fp' && nodos[nx]) { nodos[nx]._ctl = (x, out) => { d.f._onPong(out, nx, false).catch((e) => { r.m_err = String(e && e.stack || e).slice(0, 300); }); }; nodos[nx]._onPing(m, ME, dev).catch((e) => { r.m_err = String(e && e.stack || e).slice(0, 300); }); } };
  for (let i = 0; i < 26; i++) d.hist[G[0]].push(d.msg('f' + i, clock - (30 - i) * 60000, { content: '', attachmentType: 'image', attachmentPayload: 'A'.repeat(500), attachmentMeta: { name: i + '.jpg', mime: 'image/jpeg', size: 375 } }));
  await d.vueltas(110);
  const meds = () => d.f.msgs.segs.filter((g) => g.med), pesan = meds().reduce((a, g) => a + g.size, 0);
  r.M_medios = meds().length; r.M_pesan = pesan;
  d.f.cfg.medMax = pesan; const tope = Math.floor(pesan * 2 / 3); G.slice(0, 2).forEach((g) => { nodos[g].cfg.nodeMedCap = tope; }); d.f.cfg.nodeMedCap = tope;
  d.hist[G[0]].push(d.msg('fnueva', clock, { content: '', attachmentType: 'image', attachmentPayload: 'B'.repeat(500), attachmentMeta: { name: 'n.jpg', mime: 'image/jpeg', size: 375 } }));
  await d.vueltas(24 * 4); // se asienta (el cambio de tope se nota en la prueba diaria)
  bytes = 0; r.M_dias = []; const van = {}; const e2 = d.ble.ackSystem.sendFile; d.ble.ackSystem.sendFile = async (dev, id, b, o) => { if (/^fxs_/.test(id)) van[id.split('_')[1]] = (van[id.split('_')[1]] || 0) + 1; return e2(dev, id, b, o); };
for (let q = 0; q < 10; q++) { const b0 = bytes; await d.vueltas(24); r.M_dias.push(bytes - b0); } // 10 días: más que el plazo de «perdido» (7)
  ok('M1_en_calma_no_reenvia_nada', meds().length > 10 && bytes === 0, 'por día=' + r.M_dias.join(',') + ' medios=' + meds().length);
  const nueva = meds().slice().sort((a, b) => b.ts - a.ts)[0];
  ok('M2_lo_mas_nuevo_si_esta_guardado', G.slice(0, 2).every((g) => !!(nodos[g].store.segs[ME] || {})[nueva.id]) && G.slice(0, 2).every((g) => Object.keys(nodos[g].store.segs[ME]).filter((id) => /^d/.test(id)).length >= 10), JSON.stringify(G.slice(0, 2).map((g) => Object.keys((nodos[g].store.segs || {})[ME] || {}).length)));
  delete global.NEXO_FENIX_TEST;
  // M3: más de 500 piezas (muchas notas de voz): el guardián solo mira 500 por prueba; la prueba no cuadraba nunca y se mandaba todo cada día
  d.f.cfg.medMax = d.f.cfg.nodeMedCap = 1e9; G.slice(0, 2).forEach((g) => { nodos[g].cfg.nodeMedCap = 1e9; });
  for (let i = 0; i < 600; i++) { const m = d.msg('v' + i, clock - (700 - i) * 60000, { content: '', attachmentType: 'audio', attachmentPayload: 'CCCCCCCC', attachmentMeta: { name: i + '.webm', mime: 'audio/webm', size: 6 } }); d.hist[G[0]].push(m); await d.f._newMed(G[0], m); }
  for (const g of meds()) for (const nx of G.slice(0, 2)) if (!(g.holders[nx] || {}).ok) { await nodos[nx]._onSeg({ v: 1, k: 'seg', o: ME, id: g.id, ts: g.ts, med: 1, bh: g.bh, blob: files.get(g.ref) }, ME); g.holders[nx] = { at: clock, ok: true, proofAt: clock }; }
  await d.vueltas(24); bytes = 0; await d.vueltas(24 * 9); // más que el plazo de «perdido»
  ok('M3_mas_de_500_piezas_tampoco', meds().length > 600 && bytes === 0, 'bytes=' + bytes + ' medios=' + meds().length);

  // M4: entre la prueba y su respuesta (por internet puede tardar) sale un medio de la lista y otro se re-cifra: los demás no se reenvían
  const envM4 = d.f._ctlSigned; let cambia = true;
  d.f._ctlSigned = (dev, nx, m) => { if (cambia && m && m.type === 'fp') { cambia = false; const l = meds(); d.f.msgs.segs.splice(d.f.msgs.segs.indexOf(l[0]), 1); const nb = 'AAAA' + files.get(l[1].ref).slice(4); files.set(l[1].ref, nb); l[1].bh = nodeCrypto.createHash('sha256').update(nb).digest('hex'); d.f._segVieja(l[1], ['*']); } return envM4(dev, nx, m); };
  bytes = 0; Object.keys(van).forEach((k) => delete van[k]); await d.vueltas(48); d.f._ctlSigned = envM4;
  ok('M4_un_cambio_a_mitad_no_reenvia_los_demas', !cambia && Object.keys(van).length <= 1, 'reenviados=' + Object.keys(van).length);
  // M5: app recién abierta y sin Bluetooth: el saludo de internet (sellado para la pareja) basta para saber que tiene Fénix y seguir probando
  const { BLE_KEY_METHODS } = await importSrc('ui/ble_keys.js');
  global.vaultLoadContacts = () => [{ nexoId: G[0], publicKey: 'pk', proto: 2, fx: 3 }]; global.vaultSaveContacts = () => {};
  d.f.peers.clear(); d.f.levels.clear();
  const kb = Object.assign({}, BLE_KEY_METHODS, { fenix: d.f, _noteMediaCaps() {} });
  kb._noteNetCaps(G[0], 3, '', 0); kb._noteNetCaps(G[4], 3, '', 0);
  ok('M5_saludo_de_internet_basta', d.f.peers.has(G[0]) && d.f.levels.get(G[0]) === 3 && !d.f.peers.has(G[4]), JSON.stringify([...d.f.peers]));
  // M6: probar por internet no le quita el turno a la prueba en persona (por Bluetooth: devuelve los intentos del PIN)
  const fps = []; d.f._ctlSigned = (dev, nx, m) => { if (m && m.type === 'fp') fps.push(dev); };
  d.f.peers.add(G[0]); d.f.peers.add(G[1]); d.f.state.nodes[G[0]].lastProof = clock - 25 * HORA; d.f.state.nodes[G[0]].lastPing = d.f.state.nodes[G[0]].lastPingBt = 0;
  await d.vueltas(1); const porRed = fps.length;
  d.f._readyDevice = (nx) => (nx === G[0] ? 'aa:bb:cc:dd:ee:ff' : null); await d.vueltas(1);
  ok('M6_en_persona_tiene_su_turno', porRed >= 1 && fps.includes('aa:bb:cc:dd:ee:ff'), JSON.stringify(fps));
  // M7: por internet el guardián no devuelve los intentos del PIN ni rota la llave (solo en persona), pero sí dice qué llave tiene (M7b: si ya no
  // sirve, el dueño se entera aunque no se vean por Bluetooth; fenixpin24 S1, S2 y S6 lo miden con la llave de verdad)
  let toca = 0; const n7 = nodos[G[0]]; n7.oprfNivel = () => 2; n7._opPing = async (_de, enPersona) => { if (enPersona) toca++; return 'k7'; }; let ult7 = null; n7._ctl = (_d, o) => { ult7 = o; }; n7.store.owners[ME] = { ep: 1, share: 's', bh: 'b' };
  await n7._onPing({ n: 'x' }, ME, 'net:' + ME); const t7 = toca, oq7 = ult7 && ult7.oq; await n7._onPing({ n: 'x' }, ME, 'aa:bb:cc:dd:ee:ff');
  ok('M7_llave_del_pin_solo_en_persona', t7 === 0 && toca === 1, 'red=' + t7 + ' bt=' + toca);
  ok('M7b_por_internet_dice_su_llave', oq7 === 'k7', JSON.stringify(ult7));

  // M8: una prueba mandada por la red y repetida por Bluetooth (quien la capture) no pasa por «en persona»: lo dice su propio número, firmado
  const porRedN = []; d.f._readyDevice = () => null; d.f._ctlSigned = (dev, nx, m) => { if (m && m.type === 'fp') porRedN.push(m); };
  d.f.state.nodes[G[0]].lastProof = clock - 25 * HORA; d.f.state.nodes[G[0]].lastPing = 0; await d.vueltas(1); toca = 0;
  if (porRedN[0]) await n7._onPing(porRedN[0], ME, 'aa:bb:cc:dd:ee:ff');
  ok('M8_repetida_por_bluetooth_no_es_en_persona', porRedN.length > 0 && toca === 0, 'pruebas=' + porRedN.length + ' tocadas=' + toca);
  // M9: app reabierta y solo el mismo Wi-Fi (sin saludo de internet ni Bluetooth): basta con lo que ya se sabe de ese contacto
  d.f.peers.clear(); d.f.levels.clear(); porRedN.length = 0; const dA = d.f._devArchivo; d.f._devArchivo = (nx) => (dA(nx) ? 'lan:' + nx : null);
  d.f.state.nodes[G[0]].lastProof = clock - 25 * HORA; d.f.state.nodes[G[0]].lastPing = 0; await d.vueltas(1);
  ok('M9_solo_wifi_tras_reabrir', porRedN.length > 0, 'pruebas=' + porRedN.length);
  // M10: lo que está por entregarse no entra en la prueba (con otra versión en el guardián no cuadraba y se mandaba todo)
  const g10 = d.f.msgs.segs.find((g) => g.holders[G[0]] && g.holders[G[0]].ok); g10.holders[G[0]].ok = false; delete g10.kv;
  ok('M10_lo_pendiente_no_se_pregunta', !!g10 && !d.f._segsPrueba(G[0]).includes(g10));
  // M11: «tu llave del PIN ya no está» por la red (por el Wi-Fi local alguien en medio puede cambiarlo) no baja el PIN a «sin el guardián»: el dueño
  // conserva su alta y le pregunta en persona en cuanto se vean; por Bluetooth sí la da por perdida y la rehace
  const op11 = { g: G[0], x: 'ab'.repeat(32), kid: '0123456789abcdef', at: clock }, pz11 = d.f.pz; d.f.pz = Object.assign({}, pz11, { op: op11 }); d.f._savePin = async () => {};
  const responde = async (n, dev) => { d.f.pings.set(n, { nx: G[0], idx: d.f.state.nodes[G[0]].idx, at: clock }); d.f.handle({ type: 'fo', from: G[0], n, oq: '' }, dev); for (let i = 0; i < 200 && d.f.pings.has(n); i++) await new Promise((z) => setImmediate(z)); await new Promise((z) => setTimeout(z, 20)); };
  { const nd = d.f.state.nodes[G[0]]; nd.lastPingBt = nd.lastPing = nd.lastProof = clock; } await responde('red:' + 'a1'.repeat(12), 'lan:' + G[0]);
  ok('M11_por_la_red_no_baja_el_pin', !!d.f.pz.op && d.f.pz.op.kid === op11.kid, JSON.stringify(d.f.pz.op || null));
  ok('M11_le_toca_prueba_en_persona', d.f._tocaPrueba(d.f.state.nodes[G[0]], 'aa:bb:cc:dd:ee:ff', clock) === true, 'lastPingBt=' + d.f.state.nodes[G[0]].lastPingBt);
  d.f.pz.op = op11; await responde('red:' + 'b2'.repeat(12), 'aa:bb:cc:dd:ee:ff');
  ok('M11_numero_de_la_red_por_bluetooth_tampoco', !!d.f.pz.op, JSON.stringify(d.f.pz.op || null));
  d.f.pz.op = op11; await responde('c3'.repeat(12), 'aa:bb:cc:dd:ee:ff');
  ok('M11_en_persona_si_la_rehace', !d.f.pz.op, JSON.stringify(d.f.pz.op || null)); d.f.pz = pz11;

  Date.now = realNow;
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXBORRA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXBORRA ' + JSON.stringify({ prueba: 'fenixborra', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 900) })); process.exit(1); });
