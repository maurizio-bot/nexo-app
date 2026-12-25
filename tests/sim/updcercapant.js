// F-109: las pantallas de «actualizar desde un contacto cercano» en un navegador de verdad, a 360x640: en Ajustes el botón y la lista caben, y la
// hoja que pide permiso sale por encima de lo que haya (también de Ajustes) y sus dos botones se pueden tocar. En español y, la hoja, en los
// idiomas de textos más largos. Deja capturas en UPDC_CAPS (si se da). Uso: node updcercapant.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { PW, bootPhone, click, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const updNativo = require('./updcerca_nativo');
const src = path.join(path.resolve(process.argv[2]), 'dist'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'updc-'));
const out = process.env.UPDC_CAPS || path.join(tmp, 'caps'); fs.mkdirSync(out, { recursive: true });
// cada teléfono con su número de versión, como lo pone el CI en index.html
const dist = (v) => { const d = path.join(tmp, 'v' + v), f = path.join(d, 'index.html'); fs.cpSync(src, d, { recursive: true }); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/__NEXO_BUILD__/g, String(v))); return d; };
const o = { readsContentFallback: true, mtu: 512, pace: [5, 5], retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown', 'onBigDone'], asymmetric: true, wifi: 'casa', noTor: true };

async function vuelta(br, dA, dB, lang, entera, r) {
  const radio = new Radio(), logs = [];
  const mk = (n, a, v) => { const nat = new NativePhone(n, a, o); radio.add(nat); nat.load(); const pl = nat.plugin(), u = updNativo(nat, pl, v); nat.plugin = () => pl; return [nat, u]; };
  const [nA, uA] = mk('A', 'AA:AA:AA:AA:AA:01', 4000), [nB] = mk('B', 'BB:BB:BB:BB:BB:02', 3900); uA.apk = updNativo.apk(4000, 45 * 1048576);
  const [A, B] = (await Promise.all([bootPhone(br, 'A', nA, dA, { phone: true, logs, seedName: 'Ana', lang }), bootPhone(br, 'B', nB, dB, { phone: true, logs, seedName: 'Beto', lang })])).map((x) => x.page);
  for (const p of [A, B]) { await p.setViewportSize({ width: 360, height: 640 }); await p.evaluate(() => { const n = document.querySelector('#nx-navidad button'); if (n) n.click(); }); }
  // cabe entero en la pantalla, sin texto cortado, y lo que hay en su centro es él mismo (nada encima)
  const cabe = (p, l) => p.evaluate((l) => l.every((q) => { const e = document.querySelector(q); if (!e) return false; const b = e.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return b.width > 0 && b.left >= -1 && b.right <= innerWidth + 1 && b.top >= -1 && b.bottom <= innerHeight + 1 && e.scrollWidth <= e.clientWidth + 1 && !!t && (e.contains(t)); }), l);
  // el botón de la fila no tapa el texto, y el texto tiene sitio (al menos 100 px de ancho)
  const sinTapar = (p) => p.evaluate(() => { const f = Array.from(document.querySelectorAll('#nexo-updcerca-lista .nx-updc-fila')); return f.length > 0 && f.every((x) => { const s = x.querySelector('span'), b = x.querySelector('button'); if (!b) return true; const q = s.getBoundingClientRect(), k = b.getBoundingClientRect(); return q.width >= 100 && s.scrollWidth <= s.clientWidth + 1 && (q.right <= k.left + 1 || k.right <= q.left + 1); }); });
  const foto = async (p, n) => { await sleep(400); await p.screenshot({ path: path.join(out, lang + '_' + n + '.png') }); };
  const ver = (p, q) => p.evaluate((q) => document.querySelector(q).scrollIntoView({ block: 'center' }), q);
  await A.evaluate(() => window.bleInterface.togglePanel());
  for (let i = 0; i < 300; i++) { await sleep(150); if (await A.evaluate(() => !!document.querySelector('#ble-new-device button'))) break; if (!(await A.evaluate(() => window.bleInterface.isScanning))) await click(A, '#ble-scan-btn'); }
  await click(A, '#ble-new-device button'); await sleep(1500);
  await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  const idA = await A.evaluate(() => window.bleInterface.localNexoId.toLowerCase()), idB = await B.evaluate(() => window.bleInterface.localNexoId.toLowerCase());
  const lista = ([id]) => { const c = window.vaultLoadContacts().find((x) => (x.nexoId || '').toLowerCase() === id); return !!c && !!c.publicKey && !c.pkHearsay && !c.pkNoSig && window.bleInterface.bigFiles.route(id) === 'lan'; };
  await A.waitForFunction(lista, [idB], { timeout: 90000 }); await B.waitForFunction(lista, [idA], { timeout: 90000 });
  const ajustes = async (p) => { await p.evaluate(() => window.dispatchEvent(new CustomEvent('nexo:ui:settings'))); await sleep(500); await click(p, '.nx-set-row[data-sec="app"]'); await sleep(500); };
  await ajustes(A); await ajustes(B); // A también tiene Ajustes abierto: la hoja tiene que salir por encima
  await ver(B, '#nexo-updcerca'); r[lang + '_boton'] = await cabe(B, ['#nexo-updcerca-busca']); if (entera) await foto(B, '1_ajustes');
  await click(B, '#nexo-updcerca-busca'); await B.waitForSelector('#nexo-updcerca-lista button', { timeout: 30000 });
  await ver(B, '#nexo-updcerca-lista'); r[lang + '_encontrada'] = await cabe(B, ['#nexo-updcerca-lista .nx-updc-fila', '#nexo-updcerca-lista button']); r[lang + '_fila'] = await sinTapar(B); await foto(B, '2_encontrada');
  await click(B, '#nexo-updcerca-lista button'); await A.waitForSelector('#nexo-updcerca-dar', { timeout: 30000 }); await sleep(500);
  r[lang + '_permiso'] = await cabe(A, ['#nexo-updcerca-dar .nx-chat-sheet-body', '#nexo-updcerca-dar .updc-si', '#nexo-updcerca-dar .updc-no']); await foto(A, '3_permiso');
  if (entera) {
    r.fila_esperando = await sinTapar(B); await foto(B, '4_esperando'); await click(A, '#nexo-updcerca-dar .updc-si'); await sleep(1200); await foto(B, '5_bajando');
    await B.waitForFunction(() => /4000/.test(document.getElementById('nexo-updcerca-lista').textContent), null, { timeout: 60000 }); await sleep(8000);
    await ver(B, '#nexo-updcerca-lista'); r[lang + '_instalar'] = await cabe(B, ['#nexo-updcerca-lista .nx-updc-fila', '#nexo-updcerca-lista .nx-btn-primary']); r.fila_instalar = await sinTapar(B); await foto(B, '6_instalar');
  }
  await A.close(); await B.close();
}
(async () => {
  const br = await PW.chromium.launch(), r = {}, dA = dist(4000), dB = dist(3900);
  for (const [l, e] of [['es', true], ['de', false], ['ru', false], ['ar', false]]) await vuelta(br, dA, dB, l, e, r);
  await br.close(); r.resultado = Object.values(r).every((v) => v === true) ? 'OK' : 'FALLO'; console.log('UPDCERCAPANT ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error(e); console.log('UPDCERCAPANT ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
