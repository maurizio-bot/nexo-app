// F-246 (diagnóstico 28-12, APK 3981, S23→S24 por Wi-Fi): una foto dio «sendFile OK» y 0,46 s después salió ENTERA otra vez. Dos envíos del mismo
// archivo arrancan a la vez: el que sigue lo guardado a medias (ya sellado, sale en el acto) y el de los pendientes, que primero lo cifra. Con el
// teléfono cargado cifrar tarda medio segundo: cuando acaba, el otro ya entregó, nadie lo mira y la foto vuelve a salir.
//  D1  la foto va por el Wi-Fi, un desatasco del cifrado la corta y queda pendiente; al volver a salir llega UNA vez: ningún envío empieza tras su ✓✓;
//  D2  llega una vez al chat y queda con ✓✓;
//  D3  otra foto después sale y llega igual.
// Uso: node fotodosveces.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const S = require('./sim_base');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
(async () => {
  const r = { prueba: 'fotodosveces' }, fallos = [];
  const ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + ' ' + String(info || '').slice(0, 400)); };
  const w = await S.mundo(buildDir);
  const espera = async (fn, ms) => (await w.waitFor(fn, ms)) !== null;
  try {
    const { A, B } = await w.pareja();
    [A, B].forEach((p) => p.native.setNetwork('wifi', 'casa'));
    ok('wifi', await espera(() => A.bi.lan.canReach(B.id) && B.bi.lan.canReach(A.id), 30000));
    // El teléfono cargado: cifrar algo grande tarda
    const cr = A.win.crypto, su = cr.subtle; let lento = 0;
    const subtle = new Proxy(su, { get: (t, k) => (k !== 'encrypt' ? (typeof t[k] === 'function' ? t[k].bind(t) : t[k]) : async (a, b, d) => { if (lento && d.byteLength > 20000) await S.sleep(lento); return t.encrypt(a, b, d); }) });
    Object.defineProperty(A.win, 'crypto', { configurable: true, value: { subtle, getRandomValues: (x) => cr.getRandomValues(x), randomUUID: () => cr.randomUUID() } });
    const foto = Buffer.alloc(72000); for (let i = 0, x = 7; i < foto.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; foto[i] = (x >> 8) & 255; }
    const manda = () => A.win.NEXO_sendAttachment('image', foto.toString('base64'), { mime: 'image/jpeg', name: 'f.jpg' }, { contactId: B.id });
    const mias = async () => (await A.win.vaultLoadMessages(B.id)).filter((m) => m._own && m.attachmentType === 'image');
    const de = (id, t) => w.logs.map((l, i) => [l, i]).filter(([l]) => /\[A\]/.test(l) && l.includes(t) && l.includes(id)).map((x) => x[1]);
    // D1
    A.native.opts.lanBps = 20000; // va despacio: da tiempo a cortarla
    manda(); ok('sale', await espera(async () => { const l = await mias(); return l.length === 1 && de(l[0].msgId, 'sendFile START').length === 1; }, 20000));
    const id = (await mias())[0].msgId; await S.sleep(600);
    B.win.NEXO_resyncNote(A.id, 'msg1700000000000perdido01', 'DUP');
    ok('se_corta', await espera(() => de(id, 'Sesión nueva').length > 0, 30000));
    A.native.opts.lanBps = 20e6; lento = 500;
    ok('D2_visto', await espera(async () => /delivered|read/.test((await mias())[0].status), 60000), (await mias())[0].status);
    await S.sleep(4000);
    const oks = de(id, 'sendFile OK'), st = de(id, 'sendFile START'); r.salidas = st.length;
    ok('D1_no_sale_tras_su_visto', oks.length > 0 && !st.some((i) => i > oks[0]), 'START ' + st.length + ' OK ' + oks.length);
    ok('D2_una_vez', (await B.win.vaultLoadMessages(A.id)).filter((m) => String(m.msgId) === id).length === 1);
    // D3
    manda(); ok('D3_otra', await espera(async () => { const l = await mias(); return l.length === 2 && l.every((m) => /delivered|read/.test(m.status)); }, 40000));
  } catch (e) { fallos.push('error ' + String((e && e.stack) || e).slice(0, 400)); }
  fs.writeFileSync(path.join(__dirname, 'last_logs_fotodosveces.txt'), w.logs.join('\n'));
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FOTODOSVECES ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
