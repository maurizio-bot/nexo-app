// P3·F3 (previa de vídeo nativa + original limpio): «Preparando vídeo…» duraba lo que el vídeo (la previa se recodificaba
// reproduciéndolo en tiempo real en un canvas). Ahora: (1) la previa 240p y el HD 720p los hace el teléfono por hardware (Media3,
// PluginVideo.kt) y, si no hay o falla, cae al canvas de siempre diciéndolo (report.why + contador); (2) por Wi-Fi/internet un
// original chico va tal cual, SIN previa, pero antes se le quitan los datos de ubicación y de aparato (c1: moov/udta ©xyz, meta/loci,
// udta en trak, y se corrigen los tamaños y los stco/co64 si moov va antes de mdat); lo que no se reconoce no sale como original.
// Esta prueba es determinista (sin teléfono): MP4 sintético, plugin nativo simulado. Uso: node videonativo.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

// ---- MP4 sintético ----
const be32 = (n) => Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const box = (type, ...kids) => { const body = Buffer.concat(kids); return Buffer.concat([be32(8 + body.length), Buffer.from(type, 'latin1'), body]); };
const stco = (offs) => box('stco', Buffer.alloc(4), be32(offs.length), ...offs.map(be32));
const co64 = (offs) => box('co64', Buffer.alloc(4), be32(offs.length), ...offs.flatMap((o) => [be32(0), be32(o)]));
const MARK = Buffer.from('MDAT-MUESTRA-UNO|MDAT-MUESTRA-DOS|', 'latin1');
// moovFirst: moov antes de mdat (las posiciones de stco dependen del tamaño de moov: se calcula con dos pasadas)
function mp4(opts) {
  opts = opts || {};
  const ftyp = box('ftyp', Buffer.from('isom'), be32(512), Buffer.from('isomiso2mp41'));
  const pad = Buffer.alloc(opts.padMdat || 0, 7);
  const mdatPayload = Buffer.concat([MARK, pad]);
  const mdat = box('mdat', mdatPayload);
  const mk = (off0) => {
    const tab = (opts.co64 ? co64 : stco)([off0, off0 + 18]);
    const trak = box('trak', box('tkhd', Buffer.alloc(84)), opts.noUdta ? Buffer.alloc(0) : box('udta', box('meta', Buffer.alloc(4), box('hdlr', Buffer.alloc(24)), box('loci', Buffer.from('lat=19.43,lon=-99.13')))),
      box('mdia', box('mdhd', Buffer.alloc(24)), box('minf', box('stbl', box('stsd', Buffer.alloc(8)), tab))));
    // r2 (4): pista de metadatos temporizados (GPS que va dentro de mdat): hdlr 'meta' o entrada de muestra mebx/gpmd/camm
    const tm = opts.timedMeta ? box('trak', box('tkhd', Buffer.alloc(84)), box('mdia', box('mdhd', Buffer.alloc(24)),
      opts.timedMeta === 'hdlr' ? box('hdlr', Buffer.alloc(4), Buffer.alloc(4), Buffer.from('meta'), Buffer.alloc(13)) : Buffer.alloc(0),
      box('minf', box('stbl', box('stsd', Buffer.alloc(4), be32(1), box(opts.timedMeta === 'hdlr' ? 'mett' : opts.timedMeta, Buffer.alloc(8))), tab)))) : Buffer.alloc(0);
    return box('moov', box('mvhd', Buffer.alloc(100)), opts.noUdta ? Buffer.alloc(0) : box('udta', box('©xyz', Buffer.from('+19.4326-099.1332/')), box('mett', Buffer.from('Pixel 8 Pro'))), trak, tm);
  };
  let moov = mk(0);
  if (opts.moovFirst === false) {
    const off = ftyp.length + 8; // mdat va justo tras ftyp; moov al final
    moov = mk(off);
    return Buffer.concat([ftyp, mdat, moov]);
  }
  const off = ftyp.length + moov.length + 8;
  moov = mk(off);
  return Buffer.concat([ftyp, moov, mdat]);
}
const has = (buf, s) => buf.includes(Buffer.from(s, 'latin1'));
const top = (buf) => { const o = []; let p = 0; while (p < buf.length) { const s = buf.readUInt32BE(p); o.push({ t: buf.toString('latin1', p + 4, p + 8), p, s }); p += s; } return o; };
function firstChunkOffset(buf, co) { // [tamaño][tipo][versión][cuenta][entradas…]: el primer chunk (co64: palabra baja)
  const i = buf.indexOf(Buffer.from(co ? 'co64' : 'stco', 'latin1'));
  return buf.readUInt32BE(i + (co ? 16 : 12));
}

(async () => {
  const r = { prueba: 'videonativo' };
  globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
  try { globalThis.localStorage = globalThis.localStorage || { getItem() { return null; }, setItem() {}, removeItem() {} }; } catch (e) {}
  if (typeof globalThis.FileReader === 'undefined') {
    globalThis.FileReader = class { readAsDataURL(b) { b.arrayBuffer().then((ab) => { this.result = 'data:;base64,' + Buffer.from(ab).toString('base64'); this.onload && this.onload(); }); } };
  }
  const calls = { prev: 0, att: [], put: [], tc: [], cancel: 0, errs: [] };
  globalThis.document = { createElement() { return { style: {}, appendChild() {}, remove() {} }; }, getElementById() { return null; }, body: { appendChild() {} }, addEventListener() {} };
  globalThis.console_ = console;
  const L = await importSrc('ui/video_clean.js').catch((e) => { r.import_clean = String(e.message).slice(0, 120); return null; });
  const N = await importSrc('ui/video_native.js').catch((e) => { r.import_native = String(e.message).slice(0, 120); return null; });
  const T = await importSrc('ui/video_tools.js').catch((e) => { r.import_tools = String(e.message).slice(0, 120); return null; });
  const S = await importSrc('ui/video_send.js').catch((e) => { r.import_send = String(e.message).slice(0, 120); return null; });

  // ---- c1: el limpiador ----
  const plain = (b) => (L ? L.mp4Clean(new Uint8Array(b)) : null);
  for (const [nombre, o] of [['moov_antes', { moovFirst: true }], ['moov_despues', { moovFirst: false }], ['co64', { co64: true }]]) {
    const src = mp4(o), out = plain(src);
    const b = out ? Buffer.from(out.data) : Buffer.alloc(0);
    const tops = out ? top(b) : [];
    const mdatAt = tops.find((x) => x.t === 'mdat');
    const off = out ? firstChunkOffset(b, !!o.co64) : -1;
    r['c1_' + nombre] = !!out && !has(b, '©xyz') && !has(b, 'loci') && !has(b, 'mett') && !has(b, 'udta') && !has(b, 'meta') && b.length < src.length
      && tops.map((x) => x.t).join() === 'ftyp,' + (o.moovFirst === false ? 'mdat,moov' : 'moov,mdat') && b.toString('latin1', off, off + 18) === MARK.toString('latin1').slice(0, 18) && mdatAt.p + 8 === off;
    // el tamaño de moov cuadra con la suma de sus hijos
    if (out) { const m = tops.find((x) => x.t === 'moov'); let p = m.p + 8, ok = true; while (p < m.p + m.s) { const s = b.readUInt32BE(p); if (s < 8) { ok = false; break; } p += s; } r['c1_' + nombre + '_tamanos'] = ok && p === m.p + m.s; }
  }
  r.c1_idempotente = (() => { const a = plain(mp4({})); const b = a && plain(Buffer.from(a.data)); return !!(a && b && Buffer.compare(Buffer.from(a.data), Buffer.from(b.data)) === 0); })();
  r.c1_formato_raro_null = !!L && L.mp4Clean(new Uint8Array(Buffer.from('esto no es un mp4, es texto cualquiera'))) === null && L.mp4Clean(new Uint8Array(0)) === null;
  r.c1_webm_null = !!L && L.mp4Clean(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])) === null;
  const trunc = mp4({}); r.c1_truncado_null = !!L && L.mp4Clean(new Uint8Array(trunc.subarray(0, trunc.length - 5))) === null;
  const bad = Buffer.from(mp4({})); const iS = bad.indexOf(Buffer.from('stco', 'latin1')); bad.writeUInt32BE(999999, iS + 12); // chunk fuera de mdat
  r.c1_stco_fuera_null = !!L && L.mp4Clean(new Uint8Array(bad)) === null;
  const moof = Buffer.concat([mp4({}), box('moof', Buffer.alloc(8))]); r.c1_fragmentado_null = !!L && L.mp4Clean(new Uint8Array(moof)) === null;

  // r2 (4): pistas de metadatos temporizados (GPS dentro de mdat) → null
  r.r2_meta_hdlr_null = !!L && L.mp4Clean(new Uint8Array(mp4({ timedMeta: 'hdlr' }))) === null;
  for (const k of ['mebx', 'gpmd', 'camm']) r['r2_meta_' + k + '_null'] = !!L && L.mp4Clean(new Uint8Array(mp4({ timedMeta: k }))) === null;
  r.r2_sin_meta_sigue_ok = !!plain(mp4({}));

  // ---- r3: el MP4 de las pruebas de flujo (mp4fixture) es un MP4 real: el limpiador lo acepta y no cambia su tamaño; el relleno no ----
  { const { mp4Bytes } = require('./mp4fixture');
    const fx = mp4Bytes(300 * 1024, 3), cl = plain(fx);
    r.r3_fixture_mp4_limpio = !!cl && cl.data.length === 300 * 1024 && cl.removed === 0;
    r.r3_relleno_no_es_mp4 = !!L && L.mp4Clean(new Uint8Array(Buffer.alloc(300 * 1024, 3))) === null;
    const hd = L ? await L.cleanVideoBlob(new Blob([fx], { type: 'video/mp4' })) : null;
    r.r3_hd_del_fixture = !!hd && hd.size === 300 * 1024; }

  // ---- interino: original por Wi-Fi/internet, sin previa y limpio ----
  const mkBle = (net, wd) => ({ net: { _netContacts: () => (net ? [{ nexoId: 'nxb0000002' }] : []), via: () => 'relés' }, lan: { canReach: () => !!wd }, bigFiles: { route: () => false }, groups: { isGroup: () => false }, localNexoId: 'nxa0000001' });
  const run = async (blob, o) => {
    o = o || {};
    calls.prev = 0; calls.att = [];
    globalThis.bleInterface = mkBle(o.net !== false, false);
    globalThis.NEXO_makeVideoPreview = (b) => { calls.prev++; const p = new Blob([new Uint8Array(40 * 1024)], { type: 'video/webm' }); p.thumb = 'TH'; return Promise.resolve(p); };
    S.videoSendUse({ _sendAttachment: (kind, b64, meta, opt) => { calls.att.push({ kind, b64, meta, opt }); return 'm1'; }, _handleIncomingMessage() {}, _sendFileFor() {}, _updateMessageStatus() {}, _updateMessageStorageStatus() {} });
    await S._sendVideo(blob, { once: true, duration: 5 }, { cid: 'nxb0000002' });
    await new Promise((res) => setTimeout(res, 60));
  };
  if (S && L) {
    const orig = Buffer.concat([mp4({ padMdat: 300 * 1024 })]);
    await run(new Blob([orig], { type: 'video/mp4' }));
    const sent = calls.att[0] && Buffer.from(calls.att[0].b64, 'base64');
    r.interino_sin_previa = calls.prev === 0 && calls.att.length === 1;
    r.interino_limpio = !!sent && !has(sent, '©xyz') && !has(sent, 'loci') && has(sent, 'MDAT-MUESTRA-UNO') && sent.length < orig.length;
    r.interino_meta = !!calls.att[0] && calls.att[0].meta.mime === 'video/mp4' && !calls.att[0].meta.preview;
    // formato no reconocido (WebM / datos sueltos): no se manda el original; sigue la previa de siempre
    await run(new Blob([Buffer.alloc(200 * 1024, 5)], { type: 'video/webm' }));
    r.raro_usa_previa = calls.prev === 1 && calls.att.length === 1 && Buffer.from(calls.att[0].b64, 'base64').length === 40 * 1024;
    // un «mp4» que no cuadra (cajas rotas): igual, previa
    const roto = Buffer.from(mp4({ padMdat: 200 * 1024 })); roto.writeUInt32BE(0xffffff, roto.indexOf(Buffer.from('mvhd', 'latin1')) - 4);
    await run(new Blob([roto], { type: 'video/mp4' }));
    r.roto_usa_previa = calls.prev === 1 && calls.att.length === 1 && Buffer.from(calls.att[0].b64, 'base64').length === 40 * 1024;
    // solo Bluetooth (sin internet ni Wi-Fi): previa, aunque el original sea limpio y chico
    await run(new Blob([Buffer.concat([mp4({ padMdat: 100 * 1024 })])], { type: 'video/mp4' }), { net: false });
    r.bt_usa_previa = calls.prev === 1;
    // original mayor que el tope de vídeo (8 MB en base64): previa + HD, no original
    await run(new Blob([mp4({ padMdat: 7 * 1024 * 1024 })], { type: 'video/mp4' }));
    r.grande_usa_previa = calls.prev === 1;
  }

  // ---- r2 (1,2,3,5): nunca sale el original crudo (con ©xyz) ----
  if (S && L) {
    const mkRun = async (blob, o, prevFn) => {
      calls.prev = 0; calls.att = []; calls.sentFile = []; calls.hd = null;
      for (const k of Object.keys(S._hdOutbox)) delete S._hdOutbox[k];
      globalThis.bleInterface = mkBle(o.net !== false, !!o.wd);
      globalThis.NEXO_makeVideoPreview = (b, d, o) => { calls.prev++; calls.prevOpts = o; return Promise.resolve(prevFn()); };
      S.videoSendUse({ _sendAttachment: (kind, b64, meta, opt) => { calls.att.push({ kind, b64, meta, opt }); return 'm1'; }, _handleIncomingMessage() {}, _sendFileFor(c, m, k, b64, meta) { calls.sentFile.push({ b64, meta }); }, _updateMessageStatus() {}, _updateMessageStorageStatus() {} });
      await S._sendVideo(blob, { once: true, duration: 5 }, { cid: 'nxb0000002' });
      await new Promise((res) => setTimeout(res, 80));
    };
    const webm = () => { const p = new Blob([new Uint8Array(40 * 1024)], { type: 'video/webm' }); p.thumb = 'TH'; return p; };
    const orig = new Blob([mp4({ padMdat: 100 * 1024 })], { type: 'video/mp4' });
    const hdOut = () => { const e = S._hdOutbox.m1; return e ? Buffer.from(e.b64, 'base64') : null; };
    // 1: previa sin HD propio (solo Bluetooth): el HD es el original LIMPIO, nunca el crudo
    await mkRun(orig, { net: false }, webm);
    const hd1 = hdOut();
    r.r2_1_hd_limpio = !!hd1 && !has(hd1, '©xyz') && !has(hd1, 'loci') && has(hd1, 'MDAT-MUESTRA-UNO');
    // 1: original que no se puede limpiar → sin HD (no se registra ninguno)
    const roto = Buffer.from(mp4({ padMdat: 100 * 1024 })); roto.writeUInt32BE(0xffffff, roto.indexOf(Buffer.from('mvhd', 'latin1')) - 4);
    await mkRun(new Blob([roto], { type: 'video/mp4' }), { net: false }, webm);
    r.r2_1_sin_limpiar_sin_hd = calls.att.length === 1 && !hdOut() && calls.att[0].meta.preview === false;
    // 3: sin previa y el original se limpia → va limpio; no se limpia → error, no sale nada
    await mkRun(orig, { net: false }, () => null);
    const s3 = calls.att[0] && Buffer.from(calls.att[0].b64, 'base64');
    r.r2_3_sin_previa_limpio = !!s3 && !has(s3, '©xyz') && !has(s3, 'loci') && has(s3, 'MDAT-MUESTRA-UNO');
    await mkRun(new Blob([roto], { type: 'video/mp4' }), { net: false }, () => null);
    r.r2_3_sin_previa_no_limpia_no_sale = calls.att.length === 0;
    // 2: Wi-Fi Direct con original que no se limpia → previa recodificada, nunca el crudo
    await mkRun(new Blob([roto], { type: 'video/mp4' }), { net: false, wd: true }, webm);
    r.r2_2_wd_no_limpia_previa = calls.prev === 1 && calls.att.length === 1 && !calls.att[0].meta.wdOnly && Buffer.from(calls.att[0].b64, 'base64').length === 40 * 1024;
    // 2: Wi-Fi Direct con original limpiable → original limpio con wdOnly
    await mkRun(orig, { net: false, wd: true }, webm);
    const s2 = calls.att[0] && Buffer.from(calls.att[0].b64, 'base64');
    r.r2_2_wd_limpio = calls.prev === 0 && !!s2 && !has(s2, '©xyz') && calls.att[0].meta.wdOnly === true;
    // 5: tope del limpiador: más de lo que cabe en el camino Wi-Fi Direct → null sin copiar
    r.r2_5_tope_limpiador = typeof L.CLEAN_MAX_BYTES === 'number' && L.CLEAN_MAX_BYTES === Math.floor(30000000 * 3 / 4)
      && (await L.cleanVideoBlob({ size: L.CLEAN_MAX_BYTES + 1, type: 'video/mp4', arrayBuffer() { throw new Error('no debe leerse'); } })) === null;
    // 3 (Wi-Fi Direct falla → Bluetooth): sin previa y sin poder limpiar → falla el mensaje, no sale crudo
    calls.sentFile = []; calls.prev = 0;
    await S._videoViaBle('nxb0000002', 'm9', new Blob([roto], { type: 'video/mp4' }), { duration: 5 }, 'video/mp4', () => Promise.resolve(null), Date.now());
    await new Promise((res) => setTimeout(res, 50));
    r.r2_3_viaBle_no_sale_crudo = calls.sentFile.length === 0;
    await S._videoViaBle('nxb0000002', 'm9', orig, { duration: 5 }, 'video/mp4', () => Promise.resolve(null), Date.now());
    await new Promise((res) => setTimeout(res, 50));
    const sb = calls.sentFile[0] && Buffer.from(calls.sentFile[0].b64, 'base64');
    r.r2_3_viaBle_limpio = !!sb && !has(sb, '©xyz');

    // ---- G1/F29 (CAMBIOS validador 16-12 18:20): «Ahorro» = SOLO la previa recodificada (sin origP ni HD automático), por la MISMA
    // ruta: Wi-Fi Direct primero (wdOnly) y, si falla, esa misma previa por _sendFileFor (BT/LAN/internet). Sin previa → Original.
    const ask = (q) => { globalThis.NEXO_askVideoQuality = () => Promise.resolve(q); };
    ask('ahorro');
    await mkRun(orig, { net: true, wd: true }, webm);
    const g1 = calls.att[0];
    r.G1_ahorro_previa_wd = calls.prev === 1 && calls.att.length === 1 && !!g1 && g1.meta.wdOnly === true && /webm/.test(g1.meta.mime)
      && Buffer.from(g1.b64, 'base64').length === 40 * 1024 && !g1.meta.preview && !S._hdOutbox.m1 && typeof (g1.opt && g1.opt.onWdFail) === 'function';
    // G6 (1b2f224 (2)): «ver una vez» no lleva miniatura ni en Ahorro (la previa trae thumb) ni en el Original por Wi-Fi Direct (3163)
    r.G6_once_sin_miniatura_ahorro = !!g1 && g1.meta.thumb === null;
    // G2: Wi-Fi Direct falla → la MISMA previa por _sendFileFor (no se recodifica otra vez, sin HD)
    calls.sentFile = [];
    if (g1 && g1.opt && g1.opt.onWdFail) g1.opt.onWdFail('m1');
    await new Promise((res) => setTimeout(res, 60));
    const g2 = calls.sentFile[0];
    r.G2_ahorro_wd_falla_misma_previa = calls.prev === 1 && calls.sentFile.length === 1 && !!g2 && g2.b64 === (g1 && g1.b64) && g2.meta.wdOnly === false && !S._hdOutbox.m1;
    // G3: sin previa (null) o demasiado largo → el Original de siempre: limpio y por Wi-Fi Direct
    for (const [k, pf] of [['G3_ahorro_sin_previa_original', () => null], ['G3_ahorro_largo_original', () => ({ tooLong: true, duration: 999 })]]) {
      await mkRun(orig, { net: true, wd: true }, pf);
      const o3 = calls.att[0] && Buffer.from(calls.att[0].b64, 'base64');
      r[k] = calls.att.length === 1 && !!o3 && !has(o3, '©xyz') && has(o3, 'MDAT-MUESTRA-UNO') && calls.att[0].meta.wdOnly === true && typeof calls.att[0].opt.onWdFail === 'function';
    }
    // G5 (1b2f224 (1)): si Ahorro falla antes de salir (la previa no se puede leer) → el Original de siempre, limpio por Wi-Fi Direct
    await mkRun(orig, { net: true, wd: true }, () => ({ size: 1000, type: 'video/webm', thumb: 'TH', arrayBuffer() { throw new Error('rota'); } }));
    const o5 = calls.att[0] && Buffer.from(calls.att[0].b64, 'base64');
    r.G5_ahorro_falla_original = calls.att.length === 1 && !!o5 && has(o5, 'MDAT-MUESTRA-UNO') && !has(o5, '©xyz') && calls.att[0].meta.wdOnly === true;
    // G4: «Original» (o sin respuesta) sigue igual que hoy: original limpio por Wi-Fi Direct, sin previa
    ask('original');
    await mkRun(orig, { net: true, wd: true }, webm);
    const s4 = calls.att[0] && Buffer.from(calls.att[0].b64, 'base64');
    r.G4_original_igual = calls.prev === 0 && !!s4 && !has(s4, '©xyz') && calls.att[0].meta.wdOnly === true
      && calls.att[0].meta.thumb === null; // G6: once → sin miniatura también por Wi-Fi Direct
    delete globalThis.NEXO_askVideoQuality;
    // I3 (F-3): el envío pasa opts.onProgress a la previa (para «Preparando vídeo… N %») por Bluetooth y en Ahorro
    await mkRun(orig, { net: false }, webm);
    const i3a = !!calls.prevOpts && typeof calls.prevOpts.onProgress === 'function';
    ask('ahorro'); await mkRun(orig, { net: true, wd: true }, webm); delete globalThis.NEXO_askVideoQuality;
    r.I3_progreso_pasado = i3a && !!calls.prevOpts && typeof calls.prevOpts.onProgress === 'function';
  }

  // ---- nativo: contrato de salida, fallback y contadores ----
  if (T && N && L) {
    const orig = new Blob([mp4({ padMdat: 400 * 1024 })], { type: 'video/mp4' });
    const mkPlugin = (mode) => ({
      transcodePut: (a) => { calls.put.push(a); return Promise.resolve({ bytes: 1 }); },
      cancelTranscode: () => { calls.cancel++; return Promise.resolve(); },
      transcodeVideo: (a) => {
        calls.tc.push(a);
        if (mode === 'rechaza') return Promise.reject({ code: 'ENCODER', message: 'sin codificador' });
        if (mode === 'larga') return Promise.resolve({ tooLong: true, duration: 90 });
        const prev = mp4({ padMdat: 30 * 1024 }), hd = mp4({ padMdat: 120 * 1024 });
        return Promise.resolve({ duration: 8.2, w: 1920, h: 1080, thumb: 'THUMB64', outputs: { prev: { data: prev.toString('base64') }, hd: a.needHd === false ? undefined : { data: hd.toString('base64') } } });
      },
    });
    globalThis.bleInterface = { nativePlugin: mkPlugin('ok') };
    const rep = {};
    const res = await T._makeVideoPreview(orig, 8, { report: rep });
    const pb = res && Buffer.from(await res.arrayBuffer());
    r.nativo_contrato = !!res && res.type === 'video/mp4' && res.thumb === 'THUMB64' && !!res.hd && res.hd.size > res.size && rep.dur === 8.2 && rep.w === 1920 && rep.h === 1080 && !rep.why;
    r.nativo_limpia_salida = !!pb && !has(pb, '©xyz') && !has(pb, 'loci') && !!res.hd && !has(Buffer.from(await res.hd.arrayBuffer()), 'loci');
    const sum = calls.put.reduce((a, p) => a + Buffer.from(p.data, 'base64').length, 0);
    r.nativo_envia_entrada = sum === orig.size && calls.put[0].first === true && calls.put.slice(1).every((p) => !p.first) && calls.tc.length === 1 && calls.tc[0].id === calls.put[0].id;
    r.nativo_pide_limites = calls.tc[0].maxSeconds === T.PREVIEW_MAX_SECONDS && calls.tc[0].previewSide === T.PREVIEW_MAX_SIDE && calls.tc[0].hdSide === T.HD_MAX_SIDE;
    // demasiado largo: mismo contrato que el canvas
    globalThis.bleInterface = { nativePlugin: mkPlugin('larga') };
    const lg = await T._makeVideoPreview(orig, null, {});
    r.nativo_largo = !!lg && lg.tooLong === true && lg.duration === 90;
    // el nativo rechaza → cae al canvas (en node no hay MediaRecorder → null), diciéndolo y contándolo
    globalThis.bleInterface = { nativePlugin: mkPlugin('rechaza') };
    const rep2 = {};
    const fb = await T._makeVideoPreview(orig, 8, { report: rep2 });
    r.fallback_null = fb === null;
    r.fallback_why = typeof rep2.why === 'string' && rep2.why.indexOf('nativo_fallo:ENCODER') === 0 && rep2.nativo === 'nativo_fallo:ENCODER';
    const st = N.videoNativeStats();
    r.fallback_contador = st.fallo === 1 && st.porCodigo.ENCODER === 1 && st.ok >= 1 && window.__nexoVideoNative === st;
    // sin el comando nativo (build vieja / navegador): sin_nativo
    globalThis.bleInterface = { nativePlugin: {} };
    const rep3 = {}; await T._makeVideoPreview(orig, 8, { report: rep3 });
    r.sin_nativo_why = String(rep3.why).indexOf('sin_nativo') === 0 && rep3.nativo === 'sin_nativo' && N.videoNativeStats().sinNativo === 1;
    // cancelar de verdad
    globalThis.bleInterface = { nativePlugin: mkPlugin('ok') };
    const c0 = calls.cancel; await N.cancelNativeTranscode('vX1'); r.cancela = calls.cancel === c0 + 1;
  }
  // ---- r2 (6,7,8): cancelación y watchdog del puente nativo ----
  if (N) {
    // 6: tras fallar (tiempo agotado a mitad de la subida) no se siguen mandando trozos (no recrea <id>.in)
    const puts = []; const cancels = [];
    const pl = { transcodePut: (a) => { puts.push(a.id); return new Promise((res) => setTimeout(() => res({ bytes: 1 }), 40)); }, cancelTranscode: (a) => { cancels.push(a && a.id); return Promise.resolve(); }, transcodeVideo: () => new Promise(() => {}) };
    globalThis.bleInterface = { nativePlugin: pl };
    const big = new Blob([new Uint8Array(3 * 768 * 1024 + 10)], { type: 'video/mp4' });
    const rp = {};
    const out6 = await N.nativePreview(big, 5, { maxSeconds: 60, previewSide: 426, hdSide: 1280, hdDirectBytes: 1, hdReencodeBps: 1, watchdogMs: 60 }, rp);
    await new Promise((res) => setTimeout(res, 250));
    r.r2_6_fallo_corta_subida = out6.fail === 'nativo_fallo:TIMEOUT' && puts.length < 4 && puts.length === puts.filter((x) => x === puts[0]).length && cancels.length >= 1 && cancels[0] === puts[0];
    // 7: cancelar POR ID (el id que se pasa; nada global)
    const c7 = []; globalThis.bleInterface = { nativePlugin: { transcodePut() {}, transcodeVideo() {}, cancelTranscode: (a) => { c7.push(a && a.id); return Promise.resolve(); } } };
    await N.cancelNativeTranscode('vAAA'); await N.cancelNativeTranscode('vBBB');
    r.r2_7_cancela_por_id = c7.join() === 'vAAA,vBBB';
    // 7: cancelar sin id (nadie en curso) no manda cancelaciones de ids ajenos
    c7.length = 0; await N.cancelNativeTranscode();
    r.r2_7_sin_id_nada = c7.length === 0;
    // 8: el watchdog de la página = duración×4 + 180 s (VideoPlan.pageWatchdogMs en Kotlin)
    r.r2_8_watchdog = typeof N.watchdogMs === 'function' && N.watchdogMs(8.2) === 8200 * 4 + 180000 && N.watchdogMs(60) === 60000 * 4 + 180000;
  }

  const bools = Object.keys(r).filter((k) => typeof r[k] === 'boolean');
  r.fallan = bools.filter((k) => r[k] !== true).concat(Object.keys(r).filter((k) => /^import_/.test(k)));
  r.resultado = r.fallan.length === 0 && bools.length >= 26 ? 'OK' : 'FALLA';
  console.log('VIDEONATIVO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('FALLA', e && e.stack); process.exit(1); });
