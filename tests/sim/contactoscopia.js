// 01-12 (Katy y Austin, los dos HONOR): arrancaron con 0 contactos y la identidad intacta → el otro reenviaba sin fin. Ahora la lista
// tiene una copia aparte (la última NO vacía) y, si al arrancar sale vacía sin que el usuario haya borrado el último, se recupera.
// C1: archivo de contactos vaciado por fuera → al reiniciar vuelven los contactos. C2: el usuario borra el último → sigue vacía.
// Uso: node contactoscopia.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const errs = [];
async function boot(native) {
  const vc = new VirtualConsole(); vc.on('error', (...a) => errs.push(a.map(String).join(' ').substring(0, 200)));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(500);
  return { dom, win };
}
const PK = 'A'.repeat(88);
(async () => {
  const r = {};
  const n = new NativePhone('A', 'AA:AA:AA:AA:AA:01', {}); n.load();
  let A = await boot(n);
  A.win.vaultSaveContacts([{ nexoId: 'nx0000c0de01', name: 'Uno', publicKey: PK }, { nexoId: 'nx0000c0de02', name: 'Dos', publicKey: PK }]);
  await sleep(1500);
  r.copia_guardada = n.files.has('nexo_vault_contacts_copia.json');
  A.dom.window.close();
  // C1: el archivo de contactos queda vacío por fuera (lo que vio Katy)
  n.files.set('nexo_vault_contacts.json', JSON.stringify({ contacts: [], savedAt: Date.now() }));
  A = await boot(n);
  r.c1_recuperados = A.win.vaultLoadContacts().length;
  r.c1_motivo = (A.win.vaultRemovedLog().load || '');
  // C2: el usuario borra los dos → sigue vacía tras reiniciar
  A.win.vaultNoteRemoveWhy('el usuario lo borró'); A.win.vaultSaveContacts([{ nexoId: 'nx0000c0de02', name: 'Dos', publicKey: PK }]);
  A.win.vaultNoteRemoveWhy('el usuario lo borró'); A.win.vaultSaveContacts([]);
  await sleep(1500); A.dom.window.close();
  A = await boot(n);
  r.c2_sigue_vacia = A.win.vaultLoadContacts().length === 0;
  A.dom.window.close();
  r.errores = errs.slice(0, 3);
  const ok = r.copia_guardada && r.c1_recuperados === 2 && /recuperados 2/.test(r.c1_motivo) && r.c2_sigue_vacia;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('CONTACTOSCOPIA ' + JSON.stringify(r));
  process.exit(0);
})();
