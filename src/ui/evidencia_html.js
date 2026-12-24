/**
 * F-91: el archivo que se exporta. Un solo HTML con los datos y su comprobador dentro: se abre en cualquier navegador, sin la app y sin
 * internet (la política de la página no deja pedir nada fuera). Lo que se ve sale de los mismos datos que se comprueban.
 * Los datos van como JSON con «<» escapado y se pintan con textContent: nada de lo que mandó la otra persona se ejecuta.
 */
// Va dentro del archivo (como texto): no usa nada de la app. evidTexto es el mismo de evidencia.js
var COMPROBADOR = `
(function () {
  var D = JSON.parse(document.getElementById('datos').textContent), T = D.t, enc = new TextEncoder();
  function el(n, c, x) { var e = document.createElement(n); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function hora(ms) { return ms > 0 && ms < 8e15 ? new Date(ms).toLocaleString(document.documentElement.lang || undefined) + ' (' + new Date(ms).toISOString() + ')' : '—'; }
  function b64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function sha(s) {
    var m = enc.encode(s), n = ((m.length + 8) >> 6) + 1, w = new Uint32Array(n * 16), i, j;
    for (i = 0; i < m.length; i++) w[i >> 2] |= m[i] << (24 - (i % 4) * 8);
    w[m.length >> 2] |= 128 << (24 - (m.length % 4) * 8); w[n * 16 - 1] = m.length * 8; w[n * 16 - 2] = Math.floor(m.length / 536870912);
    var K = [], H = [], p = 2; function fr(x) { return ((x - Math.floor(x)) * 4294967296) | 0; }
    while (K.length < 64) { for (j = 2, i = 1; j * j <= p; j++) if (p % j === 0) { i = 0; break; } if (i) { if (H.length < 8) H.push(fr(Math.pow(p, 1 / 2))); K.push(fr(Math.pow(p, 1 / 3))); } p++; }
    function r(x, k) { return (x >>> k) | (x << (32 - k)); }
    var W = new Int32Array(64);
    for (i = 0; i < w.length; i += 16) {
      var a = H.slice();
      for (j = 0; j < 64; j++) {
        if (j < 16) W[j] = w[i + j]; else { var x = W[j - 15], y = W[j - 2]; W[j] = (W[j - 16] + (r(x, 7) ^ r(x, 18) ^ (x >>> 3)) + W[j - 7] + (r(y, 17) ^ r(y, 19) ^ (y >>> 10))) | 0; }
        var t1 = (a[7] + (r(a[4], 6) ^ r(a[4], 11) ^ r(a[4], 25)) + ((a[4] & a[5]) ^ (~a[4] & a[6])) + K[j] + W[j]) | 0;
        var t2 = ((r(a[0], 2) ^ r(a[0], 13) ^ r(a[0], 22)) + ((a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2]))) | 0;
        a = [(t1 + t2) | 0, a[0], a[1], a[2], (a[3] + t1) | 0, a[4], a[5], a[6]];
      }
      for (j = 0; j < 8; j++) H[j] = (H[j] + a[j]) | 0;
    }
    return H.map(function (h) { return ('0000000' + (h >>> 0).toString(16)).slice(-8); }).join('');
  }
  function texto(e) { var a = e.att || {}; return JSON.stringify(['nx-evid1', e.i, e.prev, e.from, e.name, e.id, e.ts, e.sel, e.sent, e.kind, e.text, a.t || '', a.name || '', a.mime || '', a.size || 0, a.h || '', a.no || '']); }
  function firma(pub, sig, h) {
    var s = window.crypto && window.crypto.subtle; if (!s) return Promise.resolve(null);
    return s.importKey('raw', b64(pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']).then(function (k) { return s.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, b64(sig), enc.encode('nexo-evid|' + h)); }).catch(function () { return false; });
  }
  var L = D.list, mal = {}, sin = 0, prev = new Array(65).join('0'), cajas = [], F = document.getElementById('lista');
  L.forEach(function (e, i) {
    var c = el('div', 'm'), a = e.att;
    c.appendChild(el('div', 'n', (i + 1) + ' · ' + (e.name ? e.name + ' · ' : '') + e.from.toUpperCase()));
    c.appendChild(el('div', 'h', T.got + ': ' + hora(e.ts))); c.appendChild(el('div', 'h', T.sent + ': ' + hora(e.sent)));
    if (e.kind === 'call') c.appendChild(el('div', 'x', e.text === 'video' ? T.vcall : T.call)); else if (e.kind === 'lost') c.appendChild(el('div', 'x', T.lost)); else if (e.text) c.appendChild(el('div', 'x', e.text));
    if (a) {
      c.appendChild(el('div', 'x', (T['k_' + a.t] || T.k_file) + (a.name ? ' · ' + a.name : '') + (a.size ? ' · ' + Math.ceil(a.size / 1024) + ' KB' : '')));
      var d = a.h && !a.no ? D.att[i] : '', ok = /^(image\\/(png|jpeg|webp|gif)|video\\/[a-z0-9.+-]+|audio\\/[a-z0-9.+-]+)$/i.test((a.mime || '').split(';')[0]);
      if (d) {
        var u = 'data:' + (ok ? a.mime.split(';')[0] : 'application/octet-stream') + ';base64,' + d;
        if (ok) { var v = el(/^image/i.test(a.mime) ? 'img' : /^video/i.test(a.mime) ? 'video' : 'audio'); if (v.tagName !== 'IMG') v.controls = true; v.setAttribute('src', u); c.appendChild(v); }
        var l = el('a', '', '⬇ ' + (a.name || T.k_file)); l.href = u; l.download = a.name || 'archivo'; c.appendChild(l);
      } else if (a.no) c.appendChild(el('div', 'h', a.no === 'red' ? T.later : T.nofile));
    }
    F.appendChild(c); cajas.push(c);
  });
  var pubs = {}, cad = Promise.resolve();
  L.forEach(function (e, i) {
    cad = cad.then(function () {
      if (e.i !== i || e.prev !== prev || sha(texto(e)) !== e.h) mal[i] = 1;
      var h = e.att && e.att.h && !e.att.no; if (h ? !D.att[i] || sha(D.att[i]) !== e.att.h : D.att[i]) mal[i] = 1;
      prev = e.h;
      if (!e.sig || !e.pub) { sin++; return; }
      pubs[sha(e.pub).slice(0, 16)] = 1;
      return firma(e.pub, e.sig, e.h).then(function (r) { if (r === null) sin++; else if (!r) mal[i] = 1; });
    });
  });
  var fin = D.fin || {}, roto = fin.n !== L.length || (L.length > 0 && fin.u !== L[L.length - 1].h);
  cad = cad.then(function () { if (!fin.sig) { sin++; return; } return firma(fin.pub, fin.sig, sha(JSON.stringify(['nx-evid-fin1', fin.n, fin.u, fin.at]))).then(function (r) { if (r === null) sin++; else if (!r) roto = true; }); });
  cad.then(function () {
    Object.keys(mal).forEach(function (i) { cajas[i].className = 'm mal'; });
    var n = Object.keys(mal).length || (roto ? 1 : 0), r = document.getElementById('res');
    r.setAttribute('data-r', n ? 'mal' : sin ? 'sinfirma' : 'ok'); r.className = n ? 'mal' : 'ok';
    r.textContent = n ? T.bad : sin ? T.nosig : T.ok;
    document.getElementById('clave').textContent = T.key + ': ' + (Object.keys(pubs).join(', ') || '—') + '. ' + T.cmp + ' · ' + hora(fin.at);
  });
})();
`;
function _esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

// fin: el cierre firmado (evidCierre); list: las entradas; att: posición → base64; t: textos ya traducidos; lang
export function evidHtml(list, att, t, lang, fin) {
  var datos = JSON.stringify({ v: 1, fin: fin, list: list, att: att, t: t }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return '<!DOCTYPE html>\n<html lang="' + _esc(lang) + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; media-src data:">' +
    '<title>' + _esc(t.title) + '</title><style>body{font:16px/1.45 system-ui,sans-serif;max-width:720px;margin:0 auto;padding:16px;color:#111;background:#fff}h1{font-size:22px}.m{border:1px solid #ccc;border-radius:10px;padding:10px 12px;margin:10px 0;overflow-wrap:anywhere}.m.mal,#res.mal{border:2px solid #c00;background:#fee}.n{font-weight:700}.h{font-size:13px;color:#555}.x{white-space:pre-wrap;margin-top:6px}#res{padding:12px;border-radius:10px;font-weight:700;background:#eee}#res.ok{background:#e4f6e4}img,video{max-width:100%;display:block;margin-top:8px}</style></head><body>' +
    '<h1>' + _esc(t.title) + '</h1><p id="res">…</p><p class="h">' + _esc(t.prove) + '</p><p class="h" id="clave"></p><div id="lista"></div>' +
    '<script type="application/json" id="datos">' + datos + '</script><script>' + COMPROBADOR + '</script></body></html>';
}
