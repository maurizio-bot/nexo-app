// G6 (16-12, rojo #3524 grandesreles3): UN registro de lo confirmado por msgId. Determinista, sin sleep: el reenvío por otro camino sigue desde lo
// confirmado tanto si llega ANTES como DESPUÉS de que falle el flujo anterior; sin registro / otro contacto / vencido / par que no sigue → cero con su causa.
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'reanudag6' }, fallos = [];
  const ok = (k, v) => { r[k] = v; if (v !== true) fallos.push(k); };
  const B = 'nx0v74707b';
  global.window = { crypto: globalThis.crypto, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const logs = []; const log0 = console.log, warn0 = console.warn; console.log = (...a) => logs.push(a.join(' ')); console.warn = () => {};
  const { ackFiles } = await importSrc('ui/ble_ack_files.js');
  const LEN = 600000, TOT = 'A'.repeat(LEN);
  const mk = (peerOk) => { const sent = [];
    const self = Object.assign({}, ackFiles, { outgoingStreams: new Map(), _fileStartQueue: new Map(),
      ble: { net: { state: {}, canReach: () => true }, lan: { canReach: () => false }, localNexoId: 'nxa0000001', _sendMessageNative: (d, c) => { sent.push(c); return Promise.resolve(); } },
      _resolveNexoId: () => B, _peerResumes: () => peerOk !== false, _pumpFileQueue() {}, _dispatchFileProgress() {} });
    return { self, sent }; };
  const fake = (off, extra) => Object.assign({ type: 'file', msgId: 'f1', att: 'A1', content: TOT, deviceId: 'lan:' + B, meta: { type: 'file', to: B }, aborted: false, ackedChars: () => off }, extra || {});
  const decision = () => { const l = logs.filter((x) => /sendFile resume=/.test(x)).pop() || ''; return l.replace(/^.*resume=/, ''); };
  const start = (c, id) => new Promise((res) => { c.self._startFileStream('net:' + B, id || 'f1', TOT, { type: 'file', to: B }, () => res(), () => res()); const s = c.self.outgoingStreams.get(id || 'f1'); if (s) { s.abort && s.abort(); } res(); });
  // R1 el flujo Wi-Fi avanza al 41 %: queda en el registro AUNQUE no haya fallado todavía; el reenvío por Tor llega ANTES del fallo → sigue
  { const c = mk(); c.self._noteOk(fake(246000)); ok('R1_registro_al_avanzar_sin_fallo', c.self._resumeOut.get('f1').off === 246000);
    await start(c); ok('R1_reenvio_antes_del_fallo_sigue', /^ro causa=ok/.test(decision())); ok('R1_START_dice_desde_donde', logs.some((x) => /sigue desde el 41 %/.test(x))); }
  // R2 el reenvío llega DESPUÉS de que el flujo anterior falló: mismo registro, mismo resultado
  { const c = mk(); c.self._noteOk(fake(246000)); c.self._noteOk(fake(246000, { aborted: true })); await start(c); ok('R2_reenvio_despues_del_fallo_sigue', /^ro causa=ok/.test(decision())); }
  // R3 sin registro / otro contacto / vencido / par que no sigue: cero y su causa en el registro
  { const c = mk(); await start(c); ok('R3_sin_registro_cero', /^cero causa=sin_registro/.test(decision())); }
  { const c = mk(); c.self._noteOk(fake(246000)); c.self._resolveNexoId = () => 'nxotro00001'; await start(c); ok('R3_otro_contacto_cero', /^cero causa=otro_contacto/.test(decision())); }
  { const c = mk(); c.self._noteOk(fake(246000)); c.self._resumeOut.get('f1').at -= 31 * 60000; await start(c); ok('R3_vencido_cero', /^cero causa=vencido/.test(decision())); }
  { const c = mk(false); c.self._noteOk(fake(246000)); await start(c); ok('R3_par_no_sigue_cero', /^cero causa=par_no_sigue/.test(decision())); }
  // R4 puente/Fénix no se registran; terminar borra el registro; completo no deja registro
  { const c = mk(); c.self._noteOk(fake(246000, { meta: { type: 'file', dst: B } })); c.self._noteOk(fake(246000, { meta: { type: 'fenix' } })); ok('R4_puente_y_fenix_no', !c.self._resumeOut || c.self._resumeOut.size === 0);
    c.self._noteOk(fake(246000)); c.self._noteOk(fake(LEN)); ok('R4_completo_borra', !c.self._resumeOut.has('f1')); }
  // R5 cada id su registro (varios archivos a la vez no se pisan)
  { const c = mk(); c.self._noteOk(fake(100000, { msgId: 'f1' })); c.self._noteOk(fake(200000, { msgId: 'f2' })); ok('R5_dos_ids_conviven', c.self._resumeOut.get('f1').off === 100000 && c.self._resumeOut.get('f2').off === 200000); }
  // R6 tope de memoria: ≤ 20 M de letras en total (caen los más viejos); el más reciente siempre queda
  { const c = mk(); const BIG = 'B'.repeat(8000000); for (let i = 1; i <= 4; i++) c.self._noteOk(fake(100000, { msgId: 'g' + i, content: BIG }));
    let tot = 0; c.self._resumeOut.forEach((v) => { tot += v.content.length; });
    ok('R6_tope_de_letras', tot <= 20000000 && c.self._resumeOut.has('g4') && !c.self._resumeOut.has('g1')); }
  console.log = log0; console.warn = warn0;
  r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos;
  console.log('REANUDAG6 ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('REANUDAG6 FALLO ' + (e && e.stack)); process.exit(1); });
