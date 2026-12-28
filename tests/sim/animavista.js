// F-191 (dueño 26-12: «que cualquier animación de la app solo se active cuando esté a la vista del usuario»). La app real en Chromium, con contactos
// nuevos que parpadean, mensajes esperando y un GIF hecho vídeo. En cada pantalla se mira qué animaciones que se repiten siguen «running»:
//  V1  lista: solo las filas que se ven; al deslizar, las que entran corren y las que salen se paran
//  V2  con el panel Agregar encima, nada de lo de debajo; al cerrarlo corre otra vez     V3  lo mismo con Ajustes
//  V4  chat con 24 esperando: solo los círculos que se ven, también al deslizar
//  V5  visor de fotos encima: ni círculos ni el GIF; al cerrarlo siguen, el GIF desde donde iba
//  V6  app escondida: nada; en la miniatura de la llamada, la llamada sí; al volver, sigue
//  V7  TODA animación que se repite escrita en el código (también las que se agreguen): puesta fuera de la vista, tapada o escondida, se para,
//      y al verse corre; la que nace ya tapada, al momento; si la de encima cambia algo suyo, sigue parada, y si se va poco a poco, corre; la que empieza su recorrido fuera del borde no se queda parada, y una de una sola vez no se toca
//  V8  el código no tiene formas de repetir que el freno no vea (WAAPI sin fin, SMIL, sombra) ni dibujos por cuadros sin él
//  V9  el pulpito que toca mientras el otro escribe (dibujo con reloj) se para con el perfil del contacto encima, y sigue al quitarlo
// Uso: node zona.js animavista.js · ANIMAVISTA_SOLO=lista ANIMAVISTA_MIDE=1: CPU (% de un núcleo) con Ajustes encima; con =antes, sin el freno
'use strict';
const path = require('path'), fs = require('fs'), nodeCrypto = require('crypto');
const { PW, bootPhone, click, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'), 'dist'), LOG = path.join(__dirname, 'last_logs_animavista.txt'), SRC = path.join(__dirname, '../../src');
const lee = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((a, f) => a.concat(f.isDirectory() ? lee(path.join(d, f.name)) : /\.(js|css)$/.test(f.name) ? [path.join(d, f.name)] : []), []);
const logs = []; let paso = 'arranque';
(async () => {
  const srv = await PW.chromium.launchServer({ args: ['--autoplay-policy=no-user-gesture-required'] }), b = await PW.chromium.connect(srv.wsEndpoint()), g = await b.newPage(), r = {};
  const jpeg = await g.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 400, 300); return c.toDataURL('image/jpeg').split(',')[1]; });
  const webm = await g.evaluate(() => new Promise((ok) => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), m = new MediaRecorder(c.captureStream(20), { mimeType: 'video/webm;codecs=vp8' }), p = []; let n = 0;
    m.ondataavailable = (e) => p.push(e.data); m.onstop = () => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(new Blob(p)); }; m.start();
    const t = setInterval(() => { x.fillStyle = `hsl(${n * 12},80%,50%)`; x.fillRect(0, 0, 64, 64); if (++n > 40) { clearInterval(t); m.stop(); } }, 50); }));
  await g.close();
  const css = lee(SRC).map((f) => [path.relative(SRC, f), fs.readFileSync(f, 'utf8')]), decl = []; let kf = '';
  css.forEach(([f, t]) => { (t.match(/animation:[^;}'"`]*infinite/g) || []).forEach((d) => decl.push([f, d.slice(10).trim() + (/\ds\b/.test(d) ? '' : ' 2s')])); const re = /@keyframes\s+[\w-]+\s*\{/g; let m; while ((m = re.exec(t))) { let i = m.index + m[0].length, n = 1; while (n && i < t.length) { if (t[i] === '{') n++; else if (t[i] === '}') n--; i++; } kf += t.slice(m.index, i).replace(/'\s*\+[^\n']*\n?\s*'|',\s*\n\s*'/g, '') + '\n'; } });
  const veces = css.filter(([f]) => !/freno_vista/.test(f)).reduce((n, [, t]) => n + (t.replace(/\/\*[\s\S]*?\*\/|\/\/ .*$/gm, '').match(/\binfinite\b/g) || []).length, 0); r.decl = decl.length + '/' + veces;
  const telefono = async () => {
  const radio = new Radio(), opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true }, nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), ME = 'nxaaaa0001';
  radio.add(nA); nA.files.set('nexo_advertising_id.json', JSON.stringify({ nexoId: ME.toUpperCase(), createdAt: Date.now() - 864e5 * 30 }));
  const cs = [];
  for (let i = 0; i < 24; i++) { const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys(); const id = 'nxcont' + (1000 + i), con = i === 23;
    cs.push({ nexoId: id, deviceUUID: id, name: 'Persona ' + i, displayName: 'Persona ' + i, publicKey: e.getPublicKey().toString('base64'), addedAt: Date.now() - 864e5 + i, lastSeen: Date.now() - 36e5, online: false, unreadCount: 0, isNewShared: !con, lastMessage: con ? 'hola' : '', lastMessageAt: con ? Date.now() - 36e5 : 0, deviceId: 'C0:00:00:00:00:' + (16 + i).toString(16) }); }
  const CH = cs[23].nexoId, ms = Array.from({ length: 6 }, (_, k) => { const m = { msgId: 'm' + k, messageId: 'm' + k, text: 'antes ' + k, content: 'antes ' + k, senderNexoId: CH, senderName: '', timestamp: Date.now() - (9 - k) * 6e5, seq: k + 1, status: 'delivered', _own: false, type: 'text' };
    if (k === 4) Object.assign(m, { text: '[adjunto]', content: '[adjunto]', attachmentType: 'image', attachmentPayload: jpeg, attachmentMeta: { format: 'jpeg', name: 'f.jpg' } });
    if (k === 5) Object.assign(m, { text: '[adjunto]', content: '[adjunto]', attachmentType: 'video', attachmentPayload: webm, attachmentMeta: { format: 'webm', mime: 'video/webm;gifv', gifv: true, name: 'g.webm' } }); return m; });
  for (let k = 0; k < 48; k++) { const own = k % 2 === 0, x = (own ? 'espera ' : 'contesta ') + k; ms.push({ msgId: 'e' + k, messageId: 'e' + k, text: x, content: x, senderNexoId: own ? ME : CH, senderName: '', timestamp: Date.now() - (60 - k) * 3e4, seq: 7 + k, status: own ? 'pending' : 'delivered', _own: own, type: 'text' }); }
  nA.files.set('nexo_vault_msgs_v2_' + CH + '.json', JSON.stringify({ messages: ms, savedAt: Date.now() })); nA.files.set('nexo_vault_contacts.json', JSON.stringify({ contacts: cs, savedAt: Date.now() })); nA.load();
  const PA = await bootPhone(b, 'A', nA, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' }), A = PA.page;
  if (process.env.ANIMAVISTA_MIDE === 'antes') await A.evaluate(() => { document.getAnimations().forEach((a) => a.play()); Animation.prototype.pause = function() {}; });
  // las que se repiten y corren: [nombre, ¿su dibujo o su caja se ve en la pantalla?, ¿dentro de `sel`?]
  const corren = (sel) => A.evaluate((sel) => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && a.effect.getTiming().iterations === Infinity).map((a) => { const e = a.effect.target, q = e.getBoundingClientRect(), dentro = (z) => z.bottom > 0 && z.top < innerHeight && z.right > 0 && z.left < innerWidth;
    return { n: a.animationName, ve: dentro(q) || (!!e.parentElement && dentro(e.parentElement.getBoundingClientRect()) && !a.effect.pseudoElement), en: !sel || !!e.closest(sel) }; }), sel || null);
  const hasta = async (f, ms) => { const t = Date.now(); let v; do { v = await f(); if (v) return v; await sleep(100); } while (Date.now() - t < (ms || 15000)); return false; };
  const filas = () => A.evaluate(() => { const l = document.getElementById('main-contacts-list').getBoundingClientRect(), y = Array.from(document.querySelectorAll('#main-contacts-list .ble-contact-new')), ve = y.filter((f) => { const q = f.getBoundingClientRect(); return q.bottom > Math.max(0, l.top) + 2 && q.top < Math.min(innerHeight, l.bottom) - 2; });
    const anda = new Set(document.getAnimations().filter((a) => a.animationName === 'nexoNewContact' && a.playState === 'running').map((a) => a.effect.target)); return { todas: y.length, ven: ve.length, bien: ve.length > 0 && ve.every((f) => anda.has(f)) && Array.from(anda).every((f) => { const q = f.getBoundingClientRect(); return q.bottom >= -1 && q.top <= innerHeight + 1 && q.bottom >= l.top - 1; }), anda: anda.size }; });
  const nada = async (sel) => { const c = await corren(sel); return !c.some((x) => !x.en || !x.ve); };
  await hasta(() => A.evaluate(() => document.querySelectorAll('#main-contacts-list .ble-contact-new').length > 14));
  return { A, radio, corren, hasta, filas, nada, CH }; };
  const lista = async () => { const { A, radio, corren, hasta, filas, nada } = await telefono();
  const bien = async () => { const f = await filas(); r.filas = f; return f.bien && f.todas > f.ven; };
  paso = 'V1'; const v1a = await hasta(bien);
  const baja = (y) => A.evaluate((y) => { let e = document.querySelector('#main-contacts-list .ble-contact-new'); while (e && !(e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; e.scrollTop = y; return e.scrollTop; }, y);
  const y1 = await baja(600), v1b = await hasta(bien); await baja(0); r.V1 = !!(v1a && y1 > 100 && v1b && await hasta(bien));
  paso = 'V2'; await A.evaluate(() => window.bleInterface.togglePanel()); await hasta(() => A.evaluate(() => document.getElementById('ble-panel').classList.contains('active')));
  const v2 = await hasta(() => nada('#ble-panel')); r.v2 = await corren('#ble-panel'); await A.evaluate(() => window.bleInterface.togglePanel()); r.V2 = !!(v2 && await hasta(bien)); r.v2 = Array.from(new Set(r.v2.map((x) => x.n + x.en))).join();
  paso = 'V3'; await click(A, '#nexo-settings-btn'); await hasta(() => A.evaluate(() => !!document.getElementById('nexo-settings-sheet')));
  const v3 = await hasta(() => nada('#nexo-settings-sheet'), process.env.ANIMAVISTA_MIDE ? 3000 : 15000);
  if (process.env.ANIMAVISTA_MIDE) { const pid = srv.process().pid, { hilos } = require('./cpu_hilos'), suma = (h) => Object.values(h).reduce((x, y) => x + y, 0), m = []; for (let i = 0; i < 4; i++) { const h = suma(hilos(pid)), t = Date.now(); await sleep(4000); m.push(+((suma(hilos(pid)) - h) / (Date.now() - t) * 1e5).toFixed(1)); } r.cpu = m; }
  await A.evaluate(() => document.getElementById('nexo-settings-sheet').remove()); r.V3 = !!(v3 && await hasta(bien));
  };
  const chat = async () => { const { A, radio, corren, hasta, filas, nada, CH } = await telefono();
  paso = 'V4'; await A.evaluate(() => Array.from(document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => /Persona 23/.test(x.textContent)).click());
  const gira = async () => (await corren()).filter((x) => x.n === 'nxEnvGira').length; r.giran = await hasta(async () => { const n = await gira(); return n > 2 && n < 20 && await nada() && n; });
  if (!r.giran) r.pinta = await A.evaluate(() => ({ an: document.getAnimations().filter((a) => a.animationName === 'nxEnvGira').map((a) => a.playState + Math.round(a.effect.target.getBoundingClientRect().top)).slice(-14), env: document.querySelectorAll('.nx-env-svg').length, m: document.querySelectorAll('#messages-container .message').length }));
  const rueda = (y) => A.evaluate((y) => { document.getElementById('messages-container').scrollTop = y; }, y);
  const gif = () => A.evaluate(() => { const v = document.querySelector('video.gifv'); return { p: v.paused, t: v.currentTime }; });
  await A.evaluate(() => { const i = document.getElementById('message-input'); i.value = 'uno más'; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); });
  await hasta(() => A.evaluate(() => { const v = document.querySelector('video.gifv'); return !!v && v.readyState > 1; })); const lejos = await hasta(async () => (await gif()).p); const cerca = await hasta(async () => { await rueda(0); await sleep(150); return !(await gif()).p && await nada(); }); // la app vuelve abajo al mandar: se desliza hasta que se queda
  r.V4 = !!(r.giran && lejos && cerca); r.v4 = [!!lejos, !!cerca].join();
  paso = 'V5'; await A.evaluate((id) => { const i = document.querySelector('#messages-container img[role=button]'); i.click(); }, CH);
  const tapa = await hasta(() => A.evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!e && !document.getElementById('app').contains(e); }));
  const gq = await hasta(async () => (await gif()).p), t0 = (await gif()).t, vq = await hasta(async () => !(await corren()).some((x) => x.n === 'nxEnvGira'));
  await A.evaluate(() => window.__nexoHandleBack()); const gv = await hasta(async () => !(await gif()).p);
  const vv = await hasta(async () => { await rueda(1e6); await sleep(150); return (await gira()) > 2; }); r.V5 = !!(tapa && gq && vq && gv && vv); r.v5 = [tapa, gq, vq, gv, vv].map(Number).join(''); r.gif = +t0.toFixed(2);
  paso = 'V6'; const esconde = (x) => A.evaluate((x) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => x ? 'hidden' : 'visible' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => x }); document.dispatchEvent(new Event('visibilitychange')); }, x);
  await A.evaluate(() => { const c = document.createElement('div'); c.id = 'nexo-call2-screen'; c.style.cssText = 'position:fixed;left:0;top:0;width:40px;height:40px;'; c.innerHTML = '<i style="display:block;width:9px;height:9px;animation:ncbPulse 1s infinite"></i>';
    if (!document.querySelector('style[data-prueba]')) { const s = document.createElement('style'); s.dataset.prueba = 1; s.textContent = '@keyframes ncbPulse{50%{opacity:.4}}'; document.head.appendChild(s); } document.body.appendChild(c); });
  await esconde(true); const v6 = await hasta(async () => !(await corren()).length); await A.evaluate(() => document.documentElement.classList.add('nx-pip')); await A.evaluate(() => window.dispatchEvent(new Event('resize')));
  const v6p = await hasta(async () => { const c = await corren('#nexo-call2-screen'); return c.length === 1 && c[0].en; }); await A.evaluate(() => { document.documentElement.classList.remove('nx-pip'); }); await esconde(false);
  r.V6 = !!(v6 && v6p && await hasta(async () => (await gira()) > 2)); r.v6 = [!!v6, !!v6p].join(); await A.evaluate(() => document.getElementById('nexo-call2-screen').remove());
  };
  const todas = async () => { const { A, radio, corren, hasta, filas, nada } = await telefono();
  paso = 'V7';
  r.v7 = await A.evaluate(async ([decl, kf]) => {
    const s = document.createElement('style'), W = document.createElement('div'), nombre = (d) => d.split(/\s+/).find((x) => /^[a-zA-Z][\w-]*$/.test(x) && !/^(infinite|linear|ease|ease-in|ease-out|ease-in-out|alternate|both|forwards|backwards)$/.test(x));
    W.style.cssText = 'position:fixed;inset:0;overflow:auto;background:#000;z-index:2147483000'; W.id = 'prueba-todas'; s.textContent = kf + decl.map((d, i) => `#pt${i}{${'animation:' + d[1]}} #pq${i}::after{content:"";display:block;width:8px;height:8px;animation:${d[1]}}`).join('\n') + '@keyframes ptCae{from{transform:translateY(0)}to{transform:translateY(500px)}}@keyframes ptUna{to{opacity:.5}}';
    document.head.appendChild(s); document.body.appendChild(W); const pon = (y) => { const q = document.createElement('div'); q.style.cssText = 'position:absolute;left:10px;width:300px;height:300px;top:' + y + 'px'; W.appendChild(q); return q; };
    const cerca = pon(10), lejos = pon(4000), sinNombre = decl.filter((d) => !nombre(d[1]) || !kf.includes('@keyframes ' + nombre(d[1]))).map((d) => d.join(' '));
    const mete = (c) => { c.innerHTML = decl.map((d, i) => `<div id="pt${i}" style="float:left;width:9px;height:9px"></div><div id="pq${i}" style="float:left;width:9px;height:9px"></div>`).join(''); };
    const pasos = {}, hasta = async (f) => { const t = Date.now(); while (Date.now() - t < 12000) { const v = f(); if (!v.length) return []; await new Promise((ok) => setTimeout(ok, 100)); } return f(); };
    const an = (c) => c.getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations === Infinity), deben = decl.length * 2;
    const quietas = (c) => () => an(c).filter((a) => a.playState === 'running').map((a) => a.animationName), vivas = (c) => () => an(c).length < deben ? ['faltan ' + (deben - an(c).length)] : an(c).filter((a) => a.playState !== 'running').map((a) => a.animationName);
    mete(lejos); await new Promise((ok) => setTimeout(ok, 300)); pasos.lejos = await hasta(quietas(lejos)); lejos.innerHTML = ''; mete(cerca); pasos.cerca = await hasta(vivas(cerca));
    const T = document.createElement('div'); T.style.cssText = 'position:fixed;inset:0;z-index:2147483600;background:#111'; document.body.appendChild(T); pasos.tapada = await hasta(quietas(cerca));
    { const n = document.createElement('i'); n.style.cssText = 'display:block;width:9px;height:9px;animation:ptUna 1s infinite'; const sale = new Promise((ok) => { n.addEventListener('animationstart', ok); setTimeout(ok, 5000); }); cerca.appendChild(n); await sale; await new Promise((ok) => setTimeout(ok, 0)); const a = n.getAnimations()[0]; pasos.nueva = a && a.playState === 'paused' ? [] : ['nace debajo y corre']; n.remove(); }
    { T.classList.add('otra'); let c = 0; for (let k = 0; k < 12; k++) { await new Promise((ok) => setTimeout(ok, 20)); if (quietas(cerca)().length) c++; } pasos.toca = c ? ['la de encima cambia algo suyo y lo de debajo corre'] : []; }
    { T.style.transition = 'opacity .5s'; T.style.opacity = '.99'; await new Promise((ok) => setTimeout(ok, 600)); T.style.opacity = '0'; await new Promise((ok) => setTimeout(ok, 120)); pasos.sale = quietas(cerca)().length ? [] : ['se va poco a poco y lo de debajo sigue parado']; }
    T.remove(); pasos.vuelve = await hasta(vivas(cerca));
    cerca.innerHTML = '<i id="cae" style="position:absolute;top:-24px;width:9px;height:9px;animation:ptCae .4s linear infinite"></i>'; const cae = document.getElementById('cae').getAnimations()[0]; cerca.style.top = '0'; await new Promise((ok) => setTimeout(ok, 1200)); pasos.cae = cae.playState === 'running' ? [] : ['parada'];
    lejos.innerHTML = '<i id="una" style="display:block;width:9px;height:9px;animation:ptUna .6s both, ptCae 1s infinite"></i>'; const fin = await new Promise((ok) => { document.getElementById('una').addEventListener('animationend', () => ok(true)); setTimeout(() => ok(false), 9000); }); pasos.una = fin ? [] : ['sin final'];
    W.remove(); s.remove(); const o = {}; Object.keys(pasos).forEach((k) => { if (pasos[k].length) o[k] = Array.from(new Set(pasos[k])).slice(0, 6); }); if (sinNombre.length) o.sinNombre = sinNombre; return o; }, [decl, kf]);
  r.V7 = decl.length > 30 && Object.keys(r.v7).length === 0;
  };
  const pulpito = async () => { const { A, radio, corren, hasta, filas, nada } = await telefono();
  paso = 'V9'; const nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true }); radio.add(nB); nB.load(); const b2 = await PW.chromium.launch(), B = (await bootPhone(b2, 'B', nB, dist, { phone: true, quiet: true, seedName: 'Beto', lang: 'es' })).page;
  await B.evaluate(() => window.bleInterface.togglePanel()); await hasta(() => B.evaluate(() => !!document.querySelector('#ble-new-device button')), 40000); await click(B, '#ble-new-device button');
  await hasta(() => B.evaluate(() => !!document.querySelector('#main-contacts-list .ble-contact-row')), 40000); await B.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); }); await click(B, '#main-contacts-list .ble-contact-row');
  await hasta(() => A.evaluate(() => { const f = Array.from(document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => /Beto/.test(x.textContent)); if (f) f.click(); return !!f; }), 40000);
  let teclea = true; const dedos = (async () => { while (teclea) { await B.evaluate(() => { const i = document.getElementById('message-input'); i.value = (i.value + 'a').slice(-20); i.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(500); } })();
  const pulpo = () => A.evaluate(() => { const s = document.querySelector('#nx-pulpito.on > path'); return s && s.getAttribute('d'); }), toca = async () => { const a = await pulpo(); await sleep(400); const c = await pulpo(); return !!a && !!c && a !== c; };
  const p1 = await hasta(toca, 40000); await click(A, '#chat-contact-info'); const p2 = await hasta(() => A.evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!e && !document.getElementById('app').contains(e); }));
  const p3 = await hasta(async () => { const a = await pulpo(); for (let k = 0; k < 7; k++) { await sleep(130); if (a !== await pulpo()) return false; } return !!a; }); await A.evaluate(() => window.__nexoHandleBack()); const p4 = await hasta(toca); teclea = false; await dedos; await b2.close(); r.V9 = !!(p1 && p2 && p3 && p4); r.v9 = [p1, p2, p3, p4].map(Number).join('');
  };
  paso = 'V8'; const malo = []; // dibujos por cuadros: con el freno (alVerse / seVe) o de un solo gesto, dicho aquí
  const UNA_VEZ = { 'ui/app_setup.js': 'un cuadro', 'ui/ble_helpers.js': 'un cuadro', 'ui/call_full.js': 'dos cuadros', 'ui/captura_larga.js': 'dos cuadros', 'ui/chat_layout.js': 'un cuadro', 'ui/render.js': 'un cuadro', 'ui/latigo_tentaculo.js': 'un golpe, con final', 'ui/pull_pulpo.js': 'mientras el dedo tira', 'ui/sticker_video.js': 'graba un tramo, con final' };
  css.forEach(([f, t]) => { const c = t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/ .*$/gm, ''), k = f.split(path.sep).join('/');
    if (/iterations:\s*Infinity|repeatCount|<animate|<marquee|attachShadow/.test(c)) malo.push(k + ': se repite sin que el freno lo vea');
    if (/animation-iteration-count|animationIterationCount/.test(c) && k !== 'ui/freno_vista.js') malo.push(k + ': infinite va dentro de animation:');
    if (/requestAnimationFrame/.test(c) && !UNA_VEZ[k] && !/freno_vista\.js/.test(c) && k !== 'ui/freno_vista.js') malo.push(k + ': dibuja por cuadros sin el freno'); });
  if (decl.length !== veces) malo.push('«infinite» fuera de animation: ' + (veces - decl.length)); r.malo = malo; r.V8 = !malo.length;
  const ES = { lista, chat, todas, pulpito }, solo = process.env.ANIMAVISTA_SOLO; // cada escena con su teléfono, a la vez
  await Promise.all(Object.keys(ES).filter((k) => !solo || solo.split(',').includes(k)).map((k) => ES[k]().catch((e) => { throw new Error(k + ': ' + (e && e.stack || e)); })));
  console.log('ANIMAVISTA ' + JSON.stringify(r)); fs.writeFileSync(LOG, 'ANIMAVISTA ' + JSON.stringify(r) + '\n' + logs.join('\n')); await b.close(); await srv.close(); process.exit(0);
})().catch((e) => { console.log('ANIMAVISTA ERROR en ' + paso + ' ' + String(e && e.stack || e).slice(0, 700)); fs.writeFileSync(LOG, logs.join('\n')); process.exit(1); });
