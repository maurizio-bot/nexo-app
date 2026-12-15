// S10 CAMBIOS (revisora 05:08, puntos 1, 3 y 4; «bigplanta» pedida por el validador 14-12 22:25): quien «planta» un archivo grande
// (ofrece con el «from» o el id de otro) no pisa ni gasta nada ajeno. Prueba de UNIDAD sobre src/ui/big_file.js y la fuente de
// src/ui/wifi_direct.js: (a) el enlace autenticado manda: vacío o de otro emisor = rechazo (Wi-Fi Direct ya no cae al «from» de la oferta),
// (b) la cuota por emisor no la gasta un fallo y un emisor que pasa su cuota no frena a otro, (c) Wi-Fi Direct aplica enlace y cuota.
// Uso: node bigplanta.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');

(async () => {
  const B = await importSrc('ui/big_file.js');
  const r = { prueba: 'bigplanta', build: path.basename(buildDir) };
  const GB = 1024 * 1024 * 1024, now = Date.now(), nxB = 'nxbbbbbbb2', nxM = 'nxmmmmmmm9';
  // (a) from falso: el enlace es de M pero la oferta dice ser de B; o el enlace no tiene dueño conocido
  r.enlace_de_otro_rechazado = B.bigEnlaceOk(nxM, nxB) === false;
  r.enlace_vacio_rechazado = B.bigEnlaceOk('', nxB) === false && B.bigEnlaceOk(undefined, nxB) === false && B.bigEnlaceOk(nxB, '') === false;
  r.enlace_propio_vale = B.bigEnlaceOk(' NXBBBBBBB2 ', nxB) === true;
  // (b) cuota: M llena la suya; B no se ve frenado; un id que reanuda no cuenta doble; un fallo (sin anotar) no gasta
  const q = {};
  B.bigCuotaAnota(q, nxM, 'm1', 3 * GB - 1024, now);
  r.planta_llena_su_cuota = B.bigCuotaOk(q, nxM, 'm2', GB, now) === false;
  r.otro_emisor_no_frenado = B.bigCuotaOk(q, nxB, 'b1', GB, now) === true;
  r.reanudar_mismo_id_no_cuenta_doble = B.bigCuotaOk(q, nxM, 'm1', 3 * GB - 1024, now) === true;
  r.fallo_sin_anotar_no_gasta = B.bigCuotaOk({}, nxM, 'm3', 3 * GB, now) === true;
  // (c) fuente de Wi-Fi Direct: sin la caída al «from» de la oferta, con comprobación de enlace y de cuota
  const wd = fs.readFileSync(path.join(buildDir, 'src', 'ui', 'wifi_direct.js'), 'utf8');
  r.wd_sin_caida_al_from = !/args\.from\s*=\s*linkNx\s*\|\|\s*from/.test(wd);
  r.wd_comprueba_enlace_y_cuota = /bigEnlaceOk\(linkNx,\s*from\)/.test(wd) && /bigCuotaOk\(/.test(wd);
  // (d) CAMBIOS revisora 06:02 (A): el nativo rechaza «ya lo tengo» (BIG_HAVE / BIG_EXISTS): es un rechazo nuestro (WDP_HAVE), no un fallo de Wi-Fi Direct
  r.wd_ya_lo_tengo_es_rechazo = /BIG_HAVE[\s\S]{0,200}BIG_EXISTS[\s\S]{0,400}refuse\('ya lo tengo',\s*'WDP_HAVE'\)/.test(wd);
  // (e) S10 v1 (validador 06:50): el .enc por id (mío que sale, o de otro) no se borra si alguien lo ofrece con OTRO SHA: revisarExistente
  // no borra nada y los tres llamadores (bigServe, bigServeL2, Wi-Fi Direct) rechazan EXISTE_DISTINTO (BigFileTest encYaInstaladoSeRepara)
  const kt = (f) => fs.readFileSync(path.join(__dirname, '..', '..', 'plugins', 'nexo-ble', 'android', 'src', 'main', 'java', 'com', 'nexo', 'ble', f), 'utf8');
  const rev = (kt('BigFile.kt').match(/fun revisarExistente\([\s\S]*?\n    \}/) || [''])[0];
  r.sha_distinto_no_borra = !!rev && !/delete\(/.test(rev) && /EXISTE_DISTINTO/.test(rev);
  r.sha_distinto_se_rechaza = (kt('PluginFiles.kt').match(/EXISTE_DISTINTO -> \{ call\.reject/g) || []).length === 2 && /EXISTE_DISTINTO -> \{ call\.reject/.test(kt('PluginWifiDirect.kt'));
  const okAll =Object.keys(r).filter((k) => typeof r[k] === 'boolean').every((k) => r[k]);
  r.resultado = okAll ? 'OK' : 'FALLO';
  console.log('BIGPLANTA ' + JSON.stringify(r));
  process.exit(0);
})().catch((e) => { console.log('BIGPLANTA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
