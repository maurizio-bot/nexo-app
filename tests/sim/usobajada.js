// F-191 (dueño 26-12, resumen del S24: seis actualizaciones de 43,5 MB en un día y ni una en la cuenta): lo bajado de una actualización no
// se pierde aunque el instalador mate la app. El proceso muere DE VERDAD: cada fase es un proceso nuevo que solo recibe lo que quedó escrito.
//  B1  se baja por datos y la app muere justo al acabar → al volver, la actualización y los datos móviles están en la cuenta del día;
//  B2  la bajada acaba con la app ya cerrada → se cuenta al volver, y una sola vez aunque se abra otra vez;
//  B3  antes de abrir el instalador ya está escrita la última muestra (bytes de Android);  B4  la que ya estaba bajada no se cuenta;
//  B5  por Wi-Fi cuenta como actualización y no como datos móviles.
// Uso: node usobajada.js <dir_build>
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { importSrc } = require('./srcmod');
const MB = 1048576, TAM = 43 * MB, PLAN = process.argv[3];
const espera = async (f) => { for (let i = 0; i < 2000 && !f(); i++) await new Promise((k) => setImmediate(k)); return !!f(); };

async function fase(p) {
  const ls = new Map(Object.entries(p.ls || {})), oy = {};
  const fin = (extra) => { fs.writeFileSync(p.out, JSON.stringify(Object.assign({ ls: Object.fromEntries(ls) }, extra))); process.exit(0); };
  global.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
  global.CustomEvent = class { constructor(t) { this.type = t; } };
  const el = () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, remove() {}, setAttribute() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
  global.document = { visibilityState: 'visible', hidden: false, addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: el, body: el(), documentElement: el() };
  let rx = p.rx, abierto = null, pedida = false, lista = !!p.lista;
  const NexoBLE = {
    getPowerStatus: async () => ({ level: 80, charging: false, rx, tx: 0, net: p.wifi ? 'Wi-Fi' : 'datos móviles' }),
    addListener: (n, f) => { oy[n] = f; },
    updateCheck: async () => ({ build: 200, url: 'https://github.com/x.apk', size: TAM }),
    updateInstall: (o) => {
      if (o.mode === 'status') return Promise.resolve({ ready: lista, downloading: false });
      if (o.mode === 'open') { abierto = Object.fromEntries(ls); return Promise.resolve({ opened: true }); }
      pedida = true; if (p.muereBajando) return new Promise(() => {});
      rx += TAM; lista = true; return Promise.resolve({ ready: true });
    },
  };
  global.window = { NEXO_BUILD: '100', localStorage: global.localStorage, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, bleInterface: { net: { wifi: !!p.wifi, _metered: !p.wifi } }, Capacitor: { Plugins: { NexoBLE } } };
  const W = await importSrc('ui/usage_power.js'), A = await importSrc('ui/updater.js');
  W.powerInit(); await espera(() => ls.has('nexo_power_ult')); 
  A.updaterInit(); await A.updaterCheck(true);
  if (p.hacer === 'bajar') { const b = A.updaterDownload(); if (p.muereBajando) await espera(() => pedida); else await b; return fin(); }
  if (p.hacer === 'instalar') { await A.updaterDownload(); await A.updaterInstall(); return fin({ abierto, rx }); }
  for (let i = 0; i < 20; i++) await new Promise((k) => setImmediate(k));
  await global.window.__nexoPower.sample(); fin({ lineas: W.powerLines() });
}
function corre(p) {
  const out = path.join(os.tmpdir(), 'usobajada_' + process.pid + '.json'); fs.rmSync(out, { force: true });
  const r = require('child_process').spawnSync(process.execPath, [__filename, process.argv[2] || path.join(__dirname, 'builds/wip'), JSON.stringify(Object.assign({ out }, p, { ls: undefined, lsf: out + '.ls' }))], { env: (fs.writeFileSync(out + '.ls', JSON.stringify(p.ls || {})), process.env), encoding: 'utf8', timeout: 60000 });
  if (!fs.existsSync(out)) throw new Error('fase sin salida: ' + String(r.stdout + r.stderr).slice(-400));
  const o = JSON.parse(fs.readFileSync(out, 'utf8')); fs.rmSync(out, { force: true }); fs.rmSync(out + '.ls', { force: true }); return o;
}
if (PLAN) { const p = JSON.parse(PLAN); p.ls = JSON.parse(fs.readFileSync(p.lsf, 'utf8')); fase(p).catch((e) => { console.log(String(e && e.stack)); process.exit(1); }); } else {
  const r = { prueba: 'usobajada' }, act = (o) => (o.lineas.join('\n').match(/de actualizaciones de la app (\d+)/) || [])[1] || '0', mov = (o) => (o.lineas.join('\n').match(/datos móviles (\d+)/) || [])[1] || '0', uso = (o) => (o.lineas.join('\n').match(/actualización (\d+)/) || [])[1] || '0';
  try {
    let a = corre({ rx: MB, hacer: 'bajar' }), b = corre({ ls: a.ls, rx: MB + TAM, lista: true }); r.b1 = [act(b), mov(b), uso(b)]; r.B1 = r.b1.join() === '43,43,43';
    a = corre({ rx: MB, hacer: 'bajar', muereBajando: true }); b = corre({ ls: a.ls, rx: MB + TAM, lista: true }); const c = corre({ ls: b.ls, rx: MB + TAM, lista: true }); r.b2 = [act(b), act(c), uso(c)]; r.B2 = r.b2.join() === '43,43,43';
    a = corre({ rx: MB, hacer: 'instalar' }); r.b3 = a.abierto && JSON.parse(a.abierto.nexo_power_ult || '{}').rx; r.B3 = r.b3 === MB + TAM;
    b = corre({ rx: MB, lista: true }); r.b4 = act(b); r.B4 = r.b4 === '0';
    a = corre({ rx: MB, hacer: 'bajar', wifi: true }); b = corre({ ls: a.ls, rx: MB + TAM, lista: true, wifi: true }); r.b5 = [act(b), mov(b), uso(b)]; r.B5 = r.b5.join() === '43,0,0';
  } catch (e) { r.error = String(e && e.message).slice(0, 500); }
  const ok = !!(r.B1 && r.B2 && r.B3 && r.B4 && r.B5); r.resultado = ok ? 'OK' : 'FALLO'; console.log('USOBAJADA ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
}
