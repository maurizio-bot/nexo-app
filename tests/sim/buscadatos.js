// F-165/F-166, pieza 1 (src/core/busca_datos.js y numero.js): un número escrito de muchas maneras da siempre lo mismo, y la base, la etiqueta y la
// llave de un número no se parecen a las de un correo. Ejemplos fijos. buscadatos_ejemplos.json = un móvil de ejemplo por país (los de
// Google libphonenumber: no son de nadie). Uso: node buscadatos.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
const EJ = require('./buscadatos_ejemplos.json');
const fallos = [];
let n = 0;
const ig = (que, a, b) => { n++; if (a !== b) fallos.push(que + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); };
const hex = (u) => Buffer.from(u).toString('hex');

(async () => {
  const M = await importSrc('core/busca_datos.js'), { numeroNorm } = await importSrc('core/numero.js'), T = (await importSrc('core/numero_tabla.js')).NUMERO_TABLA;
  const tocado = [], con = {};
  for (const k of ['log', 'warn', 'error', 'info']) { con[k] = console[k]; console[k] = () => tocado.push('console.' + k); }
  const fetch0 = globalThis.fetch; globalThis.fetch = () => { tocado.push('fetch'); throw new Error('sin red'); };
  try {
    // [país de la SIM, lo que se escribe, lo que sale]
    const casos = [
      // México: los de antes (01, 044, 045, +52 1) son el mismo número que con 10 cifras
      ['MX', '55 1234 5678', '+525512345678'], ['MX', '01 55 1234 5678', '+525512345678'], ['MX', '044 55 1234 5678', '+525512345678'], ['MX', '045 55 1234 5678', '+525512345678'],
      ['MX', '+52 55 1234 5678', '+525512345678'], ['MX', '+52 1 55 1234 5678', '+525512345678'], ['US', '+5215512345678', '+525512345678'], ['MX', '52 55 1234 5678', '+525512345678'],
      ['MX', '521 55 1234 5678', '+525512345678'], ['MX', '00 52 55 1234 5678', '+525512345678'], ['US', '011 52 1 55 1234 5678', '+525512345678'], ['MX', '00 1 (415) 555-2671', '+14155552671'],
      // Argentina: 9 y 15
      ['AR', '011 15-1234-5678', '+541112345678'], ['AR', '11 1234-5678', '+541112345678'], ['AR', '+54 9 11 1234 5678', '+541112345678'], ['ES', '+54 11 15 1234 5678', '+541112345678'],
      ['AR', '0351 15 123 4567', '+543511234567'], ['AR', '02901 15 12 3456', '+542901123456'], ['AR', '+54 9 2901 12 3456', '+542901123456'], ['AR', '9 11 1234 5678', '+541112345678'], ['AR', '15 1234 5678', ''],
      // El 0 es del número (no se quita)
      ['IT', '06 1234 5678', '+390612345678'], ['DE', '+39 06 1234 5678', '+390612345678'], ['IT', '+39 (0)6 1234 5678', '+390612345678'], ['SM', '0549 886377', '+3780549886377'],
      ['CI', '07 12 34 56 78', '+2250712345678'], ['FR', '+225 07 12 34 56 78', '+2250712345678'], ['BJ', '01 95 12 34 56', '+2290195123456'], ['CG', '06 612 3456', '+242066123456'],
      // El 0 (o el 8, el 06 o el 1) es solo de marcar
      ['GB', '020 7946 0958', '+442079460958'], ['GB', '+44 (0)20 7946 0958', '+442079460958'], ['IT', '0044 (0)20-7946-0958', '+442079460958'], ['GB', '(020) 7946.0958', '+442079460958'],
      ['US', '(415) 555-2671', '+14155552671'], ['US', '1 415 555 2671', '+14155552671'], ['US', '1-415-555-2671', '+14155552671'], ['CA', '+1 415/555/2671', '+14155552671'],
      ['RU', '8 (912) 345-67-89', '+79123456789'], ['RU', '912 345 67 89', '+79123456789'], ['RU', '7 912 345 67 89', '+79123456789'], ['KZ', '8 771 000 9998', '+77710009998'], ['RU', '8 10 52 55 1234 5678', '+525512345678'],
      ['HU', '06 20 123 4567', '+36201234567'], ['HU', '20 123 4567', '+36201234567'], ['HU', '+36 06 20 123 4567', '+36201234567'], ['DE', '0171 2345678', '+491712345678'],
      ['BY', '8 029 491-19-11', '+375294911911'], ['DE', '00 999 123456', ''],
      ['KR', '010-1234-5678', '+821012345678'], ['JP', '090 1234 5678', '+819012345678'], ['JP', '010 82 10 1234 5678', '+821012345678'], ['BR', '(11) 96123-4567', '+5511961234567'], ['BR', '011 96123 4567', '+5511961234567'],
      // Cifras y signos de otros teclados, y lo invisible que se cuela al copiar
      ['EG', '٠١٠٠ ١٢٣ ٤٥٦٧', '+201001234567'], ['MX', '\u202a+52\u00a055\u20111234\u20105678\u202c', '+525512345678'], ['JP', '０９０－１２３４－５６７８', '+819012345678'], ['MX', '＋５２５５１２３４５６７８', '+525512345678'], ['mx', '5512345678', '+525512345678'],
      // Sin saber el país: solo con prefijo
      ['', '55 1234 5678', ''], [undefined, '+525512345678', '+525512345678'], [null, '00525512345678', '+525512345678'], ['XX', '5512345678', ''], ['constructor', '5512345678', ''],
      // Lectura en frío del 26-12. Con el prefijo del país y sin «+»: el mismo número, no otro más largo
      ['IN', '918123456789', '+918123456789'], ['IN', '8123456789', '+918123456789'], ['TR', '905012345678', '+905012345678'], ['IT', '393123456789', '+393123456789'],
      // «00» donde se sale con 00 y la compañía: si se puede leer de dos maneras, no se adivina; nunca el de otra persona
      ['CO', '00584121234567', ''], ['BR', '005535984123456', '+5535984123456'], ['SG', '0034612345678', '+34612345678'], ['CO', '00573211234567', '+573211234567'], ['BR', '005511961234567', '+5511961234567'],
      ['MX', '1 415 555 2671', ''], ['MX', '+1 415 555 2671', '+14155552671'], ['MX', '1 55 1234 5678', ''], ['ES', '+52 044 55 1234 5678', '+525512345678'],
      // Lo que se añade al marcar en cada país
      ['GA', '077 12 34 56', '+24177123456'], ['FR', '+241 077 12 34 56', '+24177123456'], ['GA', '011 42 28 44', '+24111422844'], ['LT', '8 612 34567', '+37061234567'], ['LT', '0 612 34567', '+37061234567'], ['ES', '+370 8 612 34567', '+37061234567'],
      ['SM', '886377', '+3780549886377'], ['MX', '+378 886377', '+3780549886377'], ['BR', '0 21 11 96123 4567', '+5511961234567'], ['CO', '03 321 1234567', '+573211234567'], ['CO', '0333 3010739', '+573333010739'],
      // «(0)» detrás del prefijo: fuera, salvo donde es del número
      ['ES', '+34 (0) 612 345 678', '+34612345678'], ['GR', '+30 (0) 691 234 5678', '+306912345678'], ['CZ', '+420 (0) 601 123 456', '+420601123456'], ['PL', '+48 (0)512 345 678', '+48512345678'], ['LU', '+352 (0) 628 123 456', '+352628123456'], ['IT', '+39 (0) 312 345 6789', '+393123456789'],
      // Ancho completo, guion blando y otras cifras
      ['JP', '（090）1234−5678', '+819012345678'], ['MX', '+52\u00ad55·1234~5678', '+525512345678'], ['IN', '९१ ८१२३४५६७८९', '+918123456789'], ['BD', '০১৮১২ ৩৪৫৬৭৮', '+8801812345678'],
      // Sin la zona, o con ceros de más: no
      ['CA', '555 1234', ''], ['US', '+1 555 1234', ''], ['BR', '6123 4567', ''], ['MX', '+4400222210134', ''], ['BY', '+375 800 1234567', ''],
      // No valen
      ['MX', '', ''], ['MX', '12', ''], ['MX', '55 1234 567', ''], ['MX', '+52 55 1234 567', ''], ['MX', '+999 5512345678', ''], ['MX', '+0 5512345678', ''], ['MX', '55 1234 5678 ext. 3', ''], ['MX', '55+12345678', ''],
      ['MX', '++525512345678', ''], ['MX', '5512345678;1', ''], ['MX', 'persona@example.com', ''], ['MX', '*#06#', ''], ['MX', '1'.repeat(61), ''], ['MX', '1'.repeat(26), ''], ['MX', null, ''], ['MX', 5512345678, ''], ['MX', {}, '']];
    for (const [p, t, s] of casos) ig(p + ' «' + String(t).slice(0, 30) + '»', numeroNorm(t, p), s);
    // Un móvil de cada país: con +, con 00 desde otro, solo, y con su prefijo de marcar, da lo mismo; y lo que sale ya no cambia
    let paises = 0;
    for (const f of T.split(';')) {
      const [p, pre, , mar] = f.split(' '), e = EJ[p]; if (!e) continue; paises++;
      const s = '+' + pre + (p === 'AR' ? e.replace(/^9/, '') : e);
      ig(p + ' con +', numeroNorm('+' + pre + e, 'US'), s); ig(p + ' con 00', numeroNorm('00' + pre + e, 'DE'), s); ig(p + ' solo', numeroNorm(e, p), s);
      if (mar) ig(p + ' con ' + mar, numeroNorm(mar + e, p), s);
      ig(p + ' otra vez', numeroNorm(s, ''), s);
    }
    // El móvil de cada país escrito con su prefijo y sin «+», y con 00 desde los países que salen con 00 y compañía: el mismo o '', nunca otro
    let calla = 0;
    for (const f of T.split(';')) {
      const [p, pre] = f.split(' '), s = '+' + pre + (p === 'AR' ? EJ[p].replace(/^9/, '') : EJ[p]);
      for (const [desde, t] of [[p, pre + EJ[p]], ...['SG', 'TH', 'CO', 'BR', 'KR', 'HK', 'TW', 'KH', 'ID', 'NG', 'TZ', 'UG'].map((x) => [x, '00' + pre + EJ[p]])]) { const r = numeroNorm(t, desde); if (r) ig(desde + ' ' + t, r, s); else calla++; }
    }
    ig('las que se leen de dos maneras', calla, 49);
    ig('países con ejemplo', paises, 245); ig('países en la tabla', T.split(';').length, 245);
    // La tabla no cambia sin querer: cambiarla cambia lo que se busca
    ig('tabla congelada', require('crypto').createHash('sha256').update(T).digest('hex'), 'b11fbf0a499fbd61a6c85e001d79ce641ed212ef797d14611b2b9740fa762c52');

    // Base, etiqueta y llave: por clase
    const dia = '2026-12-31', num = '+525512345678';
    const b = await M.buscaBase('numero', num, dia), e = M.buscaEtiqueta('numero', b, dia);
    ig('base', hex(b), '52fee16957523507e2eedae5727777cc98aa4c4a9dd6a221866677b3fdf0cfec'); ig('etiqueta', e.pub, 'afa377ccd14f7781dab14e97931d761806a5c963bce8c60b37997159e370fc63'); ig('llave', hex(M.buscaLlave('numero', b)), '54c70c4ca103c951164bf94b1d43690e24d67a22d482281282e8c70d353524cf');
    ig('base sin WebAssembly', hex(await M.buscaBase('numero', num, dia, { sinWasm: true })), hex(b));
    ig('otra clase, otra base', hex(await M.buscaBase('correo', num, dia)) !== hex(b), true);
    ig('otra clase, otra etiqueta', M.buscaEtiqueta('correo', b, dia).pub !== e.pub, true); ig('otra clase, otra llave', hex(M.buscaLlave('correo', b)) !== hex(M.buscaLlave('numero', b)), true);
    ig('mismo mes, misma base', hex(await M.buscaBase('numero', num, '2026-12-01')), hex(b)); ig('otro día, otra etiqueta', M.buscaEtiqueta('numero', b, '2026-12-30').pub !== e.pub, true);
    for (const c of ['', 'toString', undefined, 'Numero']) { let dio = 'no'; try { M.buscaLlave(c, b); } catch (x) { dio = x.message; } ig('clase que no existe ' + c, dio, 'clase'); }
    ig('nada de red ni registro', tocado.join(), '');
  } finally { Object.assign(console, con); globalThis.fetch = fetch0; }
  console.log('BUSCADATOS ' + JSON.stringify({ comprobaciones: n, fallos: fallos.slice(0, 25), cuantos: fallos.length, resultado: fallos.length ? 'FALLO' : 'OK' }));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('BUSCADATOS ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
