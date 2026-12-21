// P3·S3 (#3, alta, privacidad): el video de ESTADO de ≤ 5 MB elegido de la galería se publicaba TAL CUAL (estados_compose._pickVid):
// con su ubicación (©xyz, loci) y el modelo del teléfono, aunque el chat ya lo limpiaba (video_send → cleanVideoBlob). Ahora:
// galería ≤ 5 MB → limpio (sin ubicación ni aparato); si no se puede limpiar (no MP4/MOV, cajas raras) → a recodificar (sale sin
// metadatos), nunca el crudo; el video que sale de nuestro editor (MediaRecorder, sin metadatos) va tal cual.
const fs = require('fs'), path = require('path');
const { importSrc } = require('./srcmod');
const r = { prueba: 'estadovidlimpio' };
const be32 = (n) => Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const box = (type, ...kids) => { const body = Buffer.concat(kids); return Buffer.concat([be32(8 + body.length), Buffer.from(type, 'latin1'), body]); };
const has = (buf, s) => buf.includes(Buffer.from(s, 'latin1'));
function mp4() { // ftyp, mdat, moov (con ©xyz, modelo y loci en la pista); stco apunta dentro de mdat
  const ftyp = box('ftyp', Buffer.from('isom'), be32(512), Buffer.from('isomiso2mp41'));
  const mdat = box('mdat', Buffer.from('MDAT-MUESTRA-UNO|MDAT-MUESTRA-DOS|', 'latin1'));
  const off = ftyp.length + 8;
  const trak = box('trak', box('tkhd', Buffer.alloc(84)), box('udta', box('meta', Buffer.alloc(4), box('hdlr', Buffer.alloc(24)), box('loci', Buffer.from('lat=19.43,lon=-99.13')))),
    box('mdia', box('mdhd', Buffer.alloc(24)), box('minf', box('stbl', box('stsd', Buffer.alloc(8)), box('stco', Buffer.alloc(4), be32(2), be32(off), be32(off + 18))))));
  const moov = box('moov', box('mvhd', Buffer.alloc(100)), box('udta', box('©xyz', Buffer.from('+19.4326-099.1332/')), box('mett', Buffer.from('Pixel 8 Pro'))), trak);
  return Buffer.concat([ftyp, mdat, moov]);
}
(async () => {
  const L = await importSrc('ui/video_clean.js').catch((e) => { r.import = String(e.message).slice(0, 120); return null; });
  const fn = L && L.estadoVideoLimpio;
  r.V0_existe = typeof fn === 'function';
  if (r.V0_existe) {
    const src = mp4();
    const a = await fn(new Blob([src], { type: 'video/mp4' }), false);
    const b = a && a.blob ? Buffer.from(await a.blob.arrayBuffer()) : null;
    r.V1_galeria_mp4_limpio = !!b && !a.recodificar && !has(b, '©xyz') && !has(b, 'loci') && !has(b, 'Pixel 8 Pro') && has(b, 'MDAT-MUESTRA-UNO');
    const w = await fn(new Blob([Buffer.from('1a45dfa3 webm con etiquetas GPS', 'latin1')], { type: 'video/webm' }), false);
    r.V2_galeria_no_mp4_a_recodificar = !!w && w.recodificar === true && !w.blob;
    const own = new Blob([Buffer.from('webm de nuestro editor', 'latin1')], { type: 'video/webm' });
    const p = await fn(own, true);
    r.V3_editor_tal_cual = !!p && p.blob === own && !p.recodificar;
  }
  const ec = fs.readFileSync(path.join(__dirname, '../../src/ui/estados_compose.js'), 'utf8');
  const pick = ec.slice(ec.indexOf('function _pickVid('), ec.indexOf("vidBtn.addEventListener('click'"));
  r.V4_entrada_real = /estadoVideoLimpio\(/.test(pick) && pick.indexOf('estadoVideoLimpio(') < pick.indexOf('_useVid(') && /_pickVid\(nf, true\)/.test(ec);
  // d1 (revisora, FOCO 0): si no se limpia ni recodifica, solo sale con el «Publicar igual» explícito del usuario (por defecto no)
  r.V5_crudo_solo_si_acepta = /function _crudoSiQuiere\(/.test(ec) && /window\.confirm\(t\('est_vid_crudo'/.test(ec) && /if \(!ok\) \{[^}]*return; \}/.test(ec) && /if \(chico\) \{ _crudoSiQuiere\(/.test(ec);
  // rojo CI #3563: el WebM chico de galería (no se limpia) iba a recodificar y la previa se rechazaba por no ser «≥ 20 % más chica»
  // → «Publicar igual» → por defecto no salía. Con chico la recodificación vale a cualquier tamaño (anySize, también la nativa), y
  // recodificar/«Publicar igual» usan la copia leída al elegirlo (el File de galería deja de leerse: 3200), no el File
  const vt = fs.readFileSync(path.join(__dirname, '../../src/ui/video_tools.js'), 'utf8'), vn = fs.readFileSync(path.join(__dirname, '../../src/ui/video_native.js'), 'utf8');
  r.V6_chico_recodifica_a_cualquier_tamano = /anySize: !!chico/.test(ec) && /opts\.anySize \|\| out\.size < blob\.size \* 0\.8/.test(vt) && /anySize: !!opts\.anySize/.test(vt) && /lim\.anySize \|\| out\.size < blob\.size \* 0\.8/.test(vn);
  r.V7_recodifica_la_copia = /_recode\(copia \|\| f, vt, desc, true\)/.test(pick) && /copia = new File\(\[buf\]/.test(pick);
  r.resultado = r.V0_existe && r.V1_galeria_mp4_limpio && r.V2_galeria_no_mp4_a_recodificar && r.V3_editor_tal_cual && r.V4_entrada_real && r.V5_crudo_solo_si_acepta && r.V6_chico_recodifica_a_cualquier_tamano && r.V7_recodifica_la_copia ? 'OK' : 'FALLO';
  console.log('ESTADOVIDLIMPIO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('ESTADOVIDLIMPIO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
