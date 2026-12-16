// S9: se guarda la prueba de cerca (nearPk) y el chat avisa «Agregado sin prueba de cerca» cuando falta o la llave cambió; los contactos viejos no.
const fs = require('fs'); const path = require('path'); const { importSrc } = require('./srcmod');
(async () => {
  const f = []; const ok = (n, c, d) => { if (!c) f.push(n + (d !== undefined ? ' ' + JSON.stringify(d) : '')); };
  const { sinPruebaCerca: s } = await importSrc('ui/near_proof.js');
  ok('A_de_cerca_mismo_pk_sin_aviso', s({ s9: 1, publicKey: 'K1', nearPk: 'K1' }) === false);
  ok('B_internet_sin_prueba_aviso', s({ s9: 1, publicKey: 'K1' }) === true);
  ok('C_pk_cambiada_tras_cerca_aviso', s({ s9: 1, publicKey: 'K2', nearPk: 'K1' }) === true);
  ok('D_viejo_sin_s9_sin_aviso', s({ publicKey: 'K1' }) === false);
  ok('E_verificado_sin_aviso', s({ s9: 1, publicKey: 'K1', verified: 'K1' }) === false);
  ok('F_sin_clave_sin_aviso', s({ s9: 1 }) === false);
  const r = (p) => fs.readFileSync(path.resolve(__dirname, '..', '..', 'src', 'ui', p), 'utf8');
  ok('G_alta_estampa_s9', /s9:\s*1/.test(r('ble_helpers.js')));
  ok('H_nearAdd_guarda_nearPk', /nearPk/.test(r('ble_near_req.js')));
  ok('I_banner_usa_sinPruebaCerca', /sinPruebaCerca\(c\)/.test(r('e2e_banner.js')) && /chat_e2e_nonear/.test(r('e2e_banner.js')));
  console.log('S9NEARPK ' + JSON.stringify({ fallos: f, resultado: f.length ? 'FALLO' : 'OK' })); process.exit(f.length ? 1 : 0);
})().catch((e) => { console.log('S9NEARPK ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
