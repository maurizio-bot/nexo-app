// Dueño 26-12: «comprobar si el gasto de batería con la nueva APK es igual, mayor o menor que antes», y lo mismo con los datos. Por el camino real:
// las muestras que ya toma usage_power.js, con un teléfono de prueba (reloj propio) y la app abierta de nuevo en cada actualización.
//  V1  se actualiza a mitad de día: cada versión con lo suyo, y el tramo entre las dos no cuenta para ninguna (ni con un gasto enorme dentro)
//  V2  gasta menos, más e igual; V3 menos de 6 h: «faltan horas»; V4 sin versión anterior lo dice corto
//  V5  cargando no cuenta; V6 un reinicio del teléfono no cuenta aunque sus cuentas ya sean mayores que las de antes
//  V7  se desactualiza: la vieja sigue sumando en lo suyo y se compara con la nueva; V8 solo quedan la de ahora y 2 anteriores con 1 h o más
//  V9  almacenamiento dañado o lleno: ni falla ni inventa
//  D1  la misma versión con un vídeo de 60 MB no gasta más, ni en batería ni en datos; D2 más anuncios solos sí; D3 más horas con datos móviles, no
//  T1  temperatura del teléfono por versión: media (por tiempo) y máxima detrás y máxima a la vista; ni decide el veredicto ni cuenta el rato cargando
//  T2  lo guardado por la versión sin temperatura sigue valiendo («?» donde no la hay); T3 sin temperatura, o de menos de 1 h detrás, no sale; T4 no crece
//  S1  el resumen diario lleva las líneas sin decir cuánto estuvo la app a la vista; S2 los datos móviles y el Wi-Fi salen por separado
// Uso: node gastoversion.js [dir_build]
'use strict';
const { importSrc, buildDir } = require('./srcmod');
const path = require('path'), { pathToFileURL } = require('url');
const ANTES_LETRAS = 646; // medidas con el mismo caso de T1 y el código de antes
const H = 3600000, MIN = 60000, MB = 1048576;
(async () => {
  const r = { prueba: 'gastoversion' }, fallos = [], ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + ' ' + String(info || '').slice(0, 700)); };
  const ls = new Map(); let lleno = false, now = 0, n = 0, oye = [], T;
  global.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => { if (lleno) throw new Error('QuotaExceededError'); ls.set(k, String(v)); }, removeItem: (k) => ls.delete(k) };
  global.document = { visibilityState: 'hidden', addEventListener: (e, f) => oye.push(f) };
  global.window = { NEXO_POWER_NOW: () => now, NEXO_POWER_SAMPLE_MS: 1e9, addEventListener() {}, Capacitor: { Plugins: { NexoBLE: { getPowerStatus: async () => ({ level: T.level, charging: T.carga, rx: T.rx, tx: 0, prx: 0, ptx: 0, net: T.net, cc: T.cc, temp: T.temp,
    med: { cpu: T.cpu, desp: T.real, real: T.real, ini: T.ini, hilos: {}, red: JSON.parse(JSON.stringify(T.red)), k: { candados: [T.cand, 1], esc_rapido: [T.esc, 1] } } }) } } } };
  const nuevoTel = () => { ls.clear(); now = Date.parse('2026-12-26T06:00:00'); T = { level: 100, carga: false, rx: 1000, net: 'Wi-Fi', cc: 5e6, real: 50 * H, ini: 0, cpu: 0, cand: 0, esc: 0, red: {}, temp: undefined }; };
  const { sinUso } = await importSrc('core/diag/sin_uso.js'), espera = async () => { for (let i = 0; i < 12; i++) await null; };
  let P;
  // la app arranca con ese build: módulo nuevo y proceso nuevo (sus cuentas empiezan de cero)
  const abre = async (build) => { window.NEXO_BUILD = build; oye = []; T.ini = T.real; T.cpu = T.cand = T.esc = 0; T.red = {}; P = await import(pathToFileURL(path.join(buildDir, 'src/ui/usage_power.js')).href + '?' + (++n)); P.powerInit(); await espera(); };
  const suma = (c, b) => { const x = T.red[c] || (T.red[c] = [0, 0, 0, 0]); x[2] += Math.ceil(b / 1400); x[3] += b; T.rx += b; };
  // una hora de reposo de esta app: 2 min de procesador, 5 % con candado, 2 % de escaneo rápido y 2 MB que salen solos (0,5 sin causa conocida)
  const NORMAL = { cpu: 2 * MIN, cand: 0.05 * H, esc: 0.02 * H, mb: 2, pct: 1, mah: 50 };
  const pasa = async (horas, x) => { const g = Object.assign({}, NORMAL, x); for (let i = 0; i < horas * 2; i++) { now += H / 2; T.real += H / 2; T.cpu += g.cpu / 2; T.cand += g.cand / 2; T.esc += g.esc / 2; suma('rele', g.mb * MB * 0.375); T.rx += g.mb * MB * 0.125; if (g.temp) T.temp = g.temp; T.level += g.sube ? 1 : -g.pct / 2; T.cc += g.sube ? 5e4 : -g.mah * 500; await window.__nexoPower.sample(); } };
  const lineas = () => { const d = new Date(now), z = (y) => String(y).padStart(2, '0'); const l = P.powerLines(d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate())); return { b: l.find((y) => /^gasto por versión/.test(y)) || '', d: l.find((y) => /^datos, MB\/h/.test(y)) || '', todo: l }; };
  const dos = async (x, hx, y, hy) => { nuevoTel(); await abre('3893'); await pasa(hx, x); await abre('3905'); await pasa(hy, y); return lineas(); };
  const V = (l) => (/⇒ (.*)$/.exec(l) || [])[1];

  // V1: 7 h con la vieja, 2 h apagándose con un gasto enorme en medio, 7 h con la nueva
  nuevoTel(); await abre('3893'); await pasa(7, { cpu: 4 * MIN, cand: 0.1 * H, mb: 4 }); now += 2 * H; T.real += 2 * H; T.level -= 20; T.cc -= 2e6; T.rx += 900 * MB; await abre('3905'); await pasa(7, {}); let l = lineas();
  r.ejemplo = [l.b, l.d];
  ok('V1_a_mitad_de_dia', /3893 → 3905 \(7 → 7 h detrás\)/.test(l.b) && /CPU 4 → 2 min\/h, candados 10 → 5 %, escaneo rápido 2 → 2 %/.test(l.b) && /detrás 1 → 1 %\/h, 50 → 50 mAh\/h/.test(l.b) && /: Wi-Fi 4 → 2 /.test(l.d), l.b + ' | ' + l.d);
  ok('V2_menos', V(l.b) === 'gasta menos' && V(l.d) === 'gasta menos', l.b + ' | ' + l.d);
  l = await dos({}, 8, { cpu: 3 * MIN, cand: 0.08 * H }, 8); ok('V2_mas', V(l.b) === 'gasta más' && V(l.d) === 'igual', l.b + ' | ' + l.d);
  l = await dos({}, 8, { cpu: 2.1 * MIN, mb: 2.2 }, 8); ok('V2_igual', V(l.b) === 'igual' && V(l.d) === 'igual', l.b + ' | ' + l.d);
  l = await dos({}, 8, { pct: 4, mah: 400 }, 7); ok('V2_lo_del_telefono_no_decide', V(l.b) === 'igual' && /detrás 1 → 4 %\/h, 50 → 400 mAh\/h/.test(l.b), l.b);
  l = await dos({}, 8, { cpu: 9 * MIN, mb: 9 }, 5); ok('V3_faltan', V(l.b) === 'faltan horas para saberlo' && V(l.d) === V(l.b), l.b + ' | ' + l.d);
  l = await dos({}, 20, { cpu: 9 * MIN }, 7); ok('V3_horas_muy_distintas', V(l.b) === 'faltan horas para saberlo', l.b); // F-287: 22 h contra 7 h
  l = await dos({ cpu: 9 * MIN }, 5, {}, 8); ok('V3_faltan_en_la_vieja', V(l.b) === 'faltan horas para saberlo', l.b);
  l = await dos({}, 0.5, {}, 8); ok('V4_sin_anterior', /^gasto por versión: 3905, 8 h detrás; aún sin otra versión/.test(l.b) && l.b.length < 100 && !l.d, l.b + ' | ' + l.d);
  // V5
  nuevoTel(); await abre('3893'); await pasa(8, {}); await abre('3905'); T.carga = true; await window.__nexoPower.sample(); await pasa(5, { sube: true, cpu: 40 * MIN, mb: 50 }); T.carga = false; await window.__nexoPower.sample(); await pasa(6.5, {}); l = lineas();
  ok('V5_cargando', /8 → 6,5 h/.test(l.b) && V(l.b) === 'igual' && V(l.d) === 'igual', l.b + ' | ' + l.d);
  // V6: el teléfono se reinicia y al abrir la app su cuenta de bytes ya va por encima de la de antes
  nuevoTel(); await abre('3893'); await pasa(8, {}); await abre('3905'); await pasa(7, {}); const antes = ls.get('nexo_power_v'); now += H; T.real = H / 2; T.rx += 700 * MB; await abre('3905');
  ok('V6_reinicio', !!antes && ls.get('nexo_power_v') === antes, ls.get('nexo_power_v')); await pasa(1, {}); l = lineas(); ok('V6_sigue', /8 → 8 h/.test(l.b) && V(l.d) === 'igual', l.b + ' | ' + l.d);
  // V7: 3893 → 3905 → otra vez la 3893
  nuevoTel(); await abre('3893'); await pasa(4, {}); await abre('3905'); await pasa(7, { cpu: 6 * MIN }); await abre('3893'); await pasa(3, {}); l = lineas();
  ok('V7_desactualiza', /3905 → 3893 \(7 → 7 h/.test(l.b) && V(l.b) === 'gasta menos', l.b);
  // V8: cinco versiones; una estuvo media hora. La de antes tiene 2 h: se compara con la última que sí tiene horas para juzgar
  nuevoTel(); for (const [b, h] of [['1', 7], ['2', 8], ['3', 2], ['4', 0.5], ['5', 7]]) { await abre(b); await pasa(h, {}); } l = lineas();
  ok('V8_solo_tres', JSON.parse(ls.get('nexo_power_v') || '[]').map((v) => v.b).join() === '2,3,5' && ls.get('nexo_power_v').length < 900 && /2 → 5 \(8 → 7 h/.test(l.b), ls.get('nexo_power_v') + l.b);
  // V9
  let mal = ''; for (const s of ['{', '7', 'null', '{"a":1}', '[null,3,{"b":"3893","p":"x","f":[null,-5,1e999],"t":{}},{"b":"<b>"}]', '[{"b":"3905"}]']) { nuevoTel(); ls.set('nexo_power_v', s); await abre('3905'); await pasa(2, {}); l = lineas(); if (!/^gasto por versión: 3905, 2 h/.test(l.b) || /NaN|Infinity|undefined/.test(l.todo.join())) mal += s + ' → ' + l.b + ' '; }
  ok('V9_danado', !mal, mal);
  nuevoTel(); await abre('3893'); await pasa(7, {}); await abre('3905'); await pasa(3, {}); lleno = true; await pasa(5, { cpu: 50 * MIN }); l = lineas(); ok('V9_lleno', /7 → 3 h/.test(l.b) && V(l.b) === 'faltan horas para saberlo', l.b); lleno = false; await pasa(4, {}); l = lineas(); ok('V9_vuelve', /7 → 7 h/.test(l.b) && V(l.b) === 'igual', l.b);

  // D1: lo mismo, con un vídeo de 60 MB por el buzón (y su procesador y su candado) y con él por los relés, contado por la app
  const U = await importSrc('core/diag/uso_datos.js');
  nuevoTel(); await abre('3893'); await pasa(8, {}); await abre('3905'); await pasa(4, {}); suma('buzon', 60 * MB); T.cpu += 12 * MIN; T.cand += 25 * MIN; T.rx += 5 * MB; await pasa(0.5, {}); await pasa(4, {}); l = lineas(); r.video = l.d;
  ok('D1_video_buzon', V(l.b) === 'igual' && V(l.d) === 'igual' && /chats 0 → 7\d %/.test(l.d) && /: Wi-Fi 2 → 9,6/.test(l.d), l.b + ' | ' + l.d);
  nuevoTel(); await abre('3893'); await pasa(8, {}); await abre('3905'); await pasa(4, {}); for (let i = 0; i < 60; i++) U.usoPaquete('{"v":2,"t":"f","m":"msg1","i":' + i + ',"d":"' + 'x'.repeat(MB) + '"}'); T.rx += 64 * MB; await pasa(4.5, {}); l = lineas();
  ok('D1_video_reles', V(l.b) === 'igual' && V(l.d) === 'igual', l.b + ' | ' + l.d);
  // la actualización que se baja con la vieja no es gasto suyo
  nuevoTel(); await abre('3893'); await pasa(7, {}); suma('app', 43 * MB); await pasa(0.5, {}); await abre('3905'); await pasa(7, {}); l = lineas(); ok('D1_actualizacion', V(l.d) === 'igual' && /: Wi-Fi 2 → 2 /.test(l.d), l.d);
  l = await dos({}, 8, { mb: 3 }, 8); ok('D2_mas_solo', V(l.d) === 'gasta más' && /sale solo Wi-Fi 2 → 3 \(sin causa 25 → 25 %\)/.test(l.d), l.d);
  // D3: por datos móviles salen 3 MB/h y por Wi-Fi 1, igual en las dos versiones; la nueva pasa más horas fuera de casa
  const red = async (net) => { T.net = net; await window.__nexoPower.sample(); };
  nuevoTel(); await abre('3893'); await pasa(6, { mb: 1 }); await red('datos móviles'); await pasa(2, { mb: 3 }); await abre('3905'); await pasa(6, { mb: 3 }); await red('Wi-Fi'); await pasa(2, { mb: 1 }); l = lineas();
  ok('D3_mas_fuera_de_casa', V(l.d) === 'igual', l.d); ok('S2_por_separado', /: Wi-Fi 1 → 1, móviles 3 → 3 .*sale solo Wi-Fi 1 → 1, móviles 3 → 3/.test(l.d), l.d);
  // S1: un rato a la vista; lo que se manda solo no dice cuánto
  const vista = async (v) => { document.visibilityState = v; oye.forEach((f) => f()); await espera(); };
  await vista('visible'); await pasa(1, { pct: 10, mah: 900 }); await vista('hidden'); l = lineas(); const s = sinUso(l.todo.join('\n')), sb = s.split('\n').find((y) => /^gasto por versión/.test(y)) || '';
  ok('S1_vista', /a la vista \? → 10 %\/h, \? → 900 mAh\/h \(0 → 1 h\)/.test(l.b), l.b); ok('S1_resumen', /a la vista \? → 10 %\/h, \? → 900 mAh\/h ⇒ igual$/.test(sb) && s.indexOf(l.d) > 0 && !/\(0 →/.test(s), s);
  // T1: la vieja 6 h a 26 °C y 2 a 30 (media 27), la nueva 7 h a 26 y 1 h a 31; a la vista 38 y 36; cargando a 45 no cuenta
  const usa = async (temp) => { await vista('visible'); await pasa(1, { temp }); await vista('hidden'); };
  nuevoTel(); await abre('3893'); await pasa(6, { temp: 26 }); await pasa(2, { temp: 30 }); await usa(38); await abre('3905'); await pasa(7, { temp: 25.3 }); await pasa(1, { temp: 31 }); await usa(36);
  T.carga = true; await window.__nexoPower.sample(); await pasa(3, { sube: true, temp: 45 }); T.temp = 40; T.carga = false; await window.__nexoPower.sample(); l = lineas(); r.temperatura = [l.b, l.d];
  const TT = '; temperatura media 27 → 26 °C, máx. 30 → 31, a la vista 38 → 36';
  ok('T1_temperatura', l.b.indexOf(TT + ' ⇒ igual') > 0, l.b); ok('T1_resumen', sinUso(l.todo.join('\n')).indexOf(TT) > 0, sinUso(l.todo.join('\n')));
  // T4: la sección de gasto entera no pasa de lo que medía antes de llevar la temperatura
  r.letras = l.todo.join('\n').length; ok('T4_no_crece', r.letras <= ANTES_LETRAS, r.letras);
  // un vistazo tras usarlo: la máxima de detrás no es la que dejó el uso
  nuevoTel(); await abre('3893'); await pasa(7, { temp: 26 }); await abre('3905'); await pasa(7, { temp: 26 }); await usa(41); now += 5000; T.real += 5000; await window.__nexoPower.sample(); l = lineas();
  ok('T1_el_calor_del_uso_no_es_de_detras', /media 26 → 26 °C, máx\. 26 → 26, a la vista \? → 41/.test(l.b), l.b);
  // T2: guardado por la versión anterior del módulo (sin temperatura)
  nuevoTel(); await abre('3893'); await pasa(8, {}); ls.set('nexo_power_v', JSON.stringify(JSON.parse(ls.get('nexo_power_v')).map((v) => ({ b: v.b, p: v.p, f: v.f, t: v.t })))); await abre('3905'); await pasa(8, { temp: 26 }); l = lineas();
  ok('T2_guardado_viejo', /8 → 8 h/.test(l.b) && /temperatura media \? → 26 °C, máx\. \? → 26 ⇒ igual$/.test(l.b), l.b);
  // T3
  l = await dos({}, 8, {}, 8); ok('T3_sin_dato', !!l.b && !/temperatura/.test(l.b), l.b);
  nuevoTel(); await abre('3893'); await pasa(8, {}); await abre('3905'); await pasa(0.5, { temp: 26 }); l = lineas(); ok('T3_poco_rato', !!l.b && !/temperatura/.test(l.b), l.b);
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK'; console.log('GASTOVERSION ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('GASTOVERSION ' + JSON.stringify({ prueba: 'gastoversion', resultado: 'FALLO', error: String(e && e.stack).slice(0, 700) })); process.exit(1); });
