// F-228 (dueño 27-12: «Si»): en un grupo, a quien invité y aún no acepta se le ve «Invitación enviada» con un botón para cancelarla (salía como si
// ya hubiera entrado y solo se podía expulsar). Chromium real a 360 px, tres teléfonos con la app entera, por internet (relés de mentira); todo se
// toca como una persona. Ana crea el grupo con Beto y Carla.
//  I1 los dos salen con «Invitación enviada» y «Cancelar»; al aceptar, Beto pasa a tener «Expulsar» · I2 «Volver» no cancela nada
//  I3 Carla con el teléfono apagado: se cancela; al encenderlo ya no tiene la invitación ni el grupo; nadie lee «Expulsado»
//  I4 Carla acepta sin conexión y a la vez se cancela: al volver, fuera en los tres · I5 acepta con la pregunta de cancelar abierta: se queda dentro
//     en los tres y se dice · I6 toques de 44 px y nada se sale de la pantalla
//  I7 en un grupo donde solo escriben los administradores, al aceptar también se sabe
// Uso: node invitacancela.js <dir_build>   (F228_SHOTS=<carpeta>: capturas)
'use strict';
const path = require('path');
if (!process.env.SHOTS_VIEWPORT) process.env.SHOTS_VIEWPORT = '360x740';
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), shots = process.env.F228_SHOTS || '';
const r = { prueba: 'invitacancela' }, fallos = [], ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + (info === undefined ? '' : ': ' + JSON.stringify(info).slice(0, 300))); };
const logs = [];

(async () => {
  const browser = await PW.chromium.launch(), r1 = new NostrRelay(), r2 = new NostrRelay();
  const RELAYS = [await r1.start(), await r2.start()], radio = new Radio();
  const nat = ['A', 'B', 'C'].map((n, i) => { const x = new NativePhone(n, 'AA:AA:AA:AA:AA:0' + (i + 1), { readsContentFallback: true, retain: ['onPayloadReceived'], pace: [5, 5], ioDelay: 5, noTor: true, wifi: 'red' + n }); radio.add(x); x.load(); return x; });
  nat.forEach((a, i) => nat.slice(i + 1).forEach((b) => radio.block(a, b)));
  const abre = async (n, x, nombre) => {
    const br = { newPage: async (o) => { const p = await browser.newPage(o); await p.addInitScript((l) => { window.NEXO_NET_RELAYS = l; window.NEXO_REQ_FLOOD = { min: 500 }; }, RELAYS); return p; } };
    const p = await bootPhone(br, n, x, path.join(buildDir, 'dist'), { phone: true, logs, seedName: nombre, lang: 'es', keepInvites: true }); p.P = p.page; p.P.setDefaultTimeout(5000);
    p.id = await p.P.evaluate(() => window.bleInterface.localNexoId.toLowerCase()); return p;
  };
  const hay = async (p, fn, a, ms) => { const t0 = Date.now(); for (;;) { const v = await p.P.evaluate(fn, a).catch(() => 0); if (v) return v; if (Date.now() - t0 > (ms || 15000)) return null; await sleep(80); } };
  const toca = (p, s) => p.P.evaluate((x) => { const e = document.querySelector(x); if (!e || e.disabled) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; }, s);
  const foto = async (p, f) => { if (shots) { await sleep(600); await p.P.screenshot({ path: path.join(shots, f + '.png') }); } };
  const online = (p) => hay(p, () => window.bleInterface.net && window.bleInterface.net.online(), null, 25000);
  const amigos = async (p, q) => { await p.P.evaluate((x) => window.bleInterface.addByNexoId(x), q.id); await hay(q, (x) => window.bleInterface.pendingRequests().some((y) => y.id === x), p.id); await q.P.evaluate((x) => window.bleInterface.acceptRequest(x), p.id);
    await hay(p, (x) => window.bleInterface.pendingRequests().some((y) => y.id === x), q.id); await p.P.evaluate((x) => window.bleInterface.acceptRequest(x).catch(() => 0), q.id); return hay(p, (x) => { const c = window.vaultFindContactByNexoId(x); return c && c.proto === 2; }, q.id, 30000); };
  let gid = '';
  // Estado de alguien en un teléfono: dentro (en la lista del grupo y, si es el suyo, aceptado) o fuera
  const dentro = (p, x) => p.P.evaluate(([g, y]) => { const gs = window.bleInterface.groups, o = gs.get(g); return !!o && !o.left && !o.inv && gs._isMember(o, y); }, [gid, x.id]);
  const panel = (p) => p.P.evaluate((g) => { const o = document.querySelector('#nexo-gset'); if (o) o.remove(); window.NEXO_openGroupSettings(g); }, gid);
  const fila = (p, x) => p.P.evaluate((y) => { const f = document.querySelector('#nexo-gset .nx-person-row[data-nx="' + y + '"]'); return f && { t: f.textContent, exp: !!f.querySelector('.gset-kick'), can: !!f.querySelector('.gset-inv-no') }; }, x.id);
  const boton = (x) => '#nexo-gset .nx-person-row[data-nx="' + x.id + '"] .gset-inv-no', SI = '#nx-inv-aviso .inv-si', NO = '#nx-inv-aviso .inv-no';
  const invitado = (p, ms) => hay(p, (g) => { const b = window.bleInterface; if (!b.groups.isInvited(g)) return 0; const pn = document.querySelector('#ble-panel'); if (pn && pn.classList.contains('active')) b.togglePanel(); if (document.body.classList.contains('chat-view-active')) window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} })); b.renderRequests(); b.renderContactsList(); return !!document.querySelector('.grp-inv-accept'); }, gid, ms);
  const avisos = (p) => p.P.evaluate((g) => window.vaultLoadMessages(g).then((l) => l.map((m) => { try { return JSON.parse(m.content).t; } catch (e) { return ''; } }).filter(Boolean)), gid);
  const invita = (p, x) => p.P.evaluate(([g, y]) => { document.querySelector('#nexo-gset .gset-add').click(); const c = document.querySelector('#nexo-gset-addl [data-nx="' + y + '"]'), i = c && (c.matches('input') ? c : c.querySelector('input')); if (i) { i.checked = true; i.dispatchEvent(new Event('change', { bubbles: true })); } else if (c) c.click();
    const b = Array.from(document.querySelectorAll('#nexo-gset-addl button')).find((e) => /^Agregar/.test(e.textContent.trim())); if (b) b.click(); return !!c && !!b; }, [gid, x.id]);
  try {
    let [A, B, C] = await Promise.all([abre('A', nat[0], 'Ana'), abre('B', nat[1], 'Beto'), abre('C', nat[2], 'Carla')]);
    ok('I0_en_internet', (await Promise.all([A, B, C].map(online))).every(Boolean));
    ok('I0_contactos', (await amigos(A, B)) && (await amigos(A, C)) && (await amigos(B, C)));
    await A.P.evaluate(() => { const p = document.querySelector('#ble-panel'); if (p && p.classList.contains('active')) window.bleInterface.togglePanel(); window.NEXO_newGroupWith(); });
    gid = await A.P.evaluate(async ([b, c]) => { const s = document.querySelector('#nexo-group-sheet'); [b, c].forEach((x) => { const i = s.querySelector('input[data-nx="' + x + '"]'); i.checked = true; i.dispatchEvent(new Event('change', { bubbles: true })); });
      const n = s.querySelector('#nexo-group-name'); n.value = 'Paseo del domingo'; n.dispatchEvent(new Event('input', { bubbles: true })); s.querySelector('#nexo-group-create').click(); await new Promise((q) => setTimeout(q, 1500)); return Object.keys(window.bleInterface.groups.list)[0]; }, [B.id, C.id]);

    // I1
    ok('I1_les_llega', (await invitado(B, 25000)) && (await invitado(C, 25000)));
    await panel(A); const b1 = await fila(A, B), c1 = await fila(A, C);
    ok('I1_enviada', b1 && c1 && [b1, c1].every((f) => /Invitación enviada/.test(f.t) && f.can && !f.exp), [b1, c1]);
    await toca(B, '.grp-inv-accept'); ok('I1_entra_y_cambia', await hay(A, (y) => { const f = document.querySelector('#nexo-gset .nx-person-row[data-nx="' + y + '"]'); return f && f.querySelector('.gset-kick') && !/Invitación/.test(f.textContent); }, B.id, 25000), await fila(A, B));
    const c1b = await fila(A, C); ok('I1_carla_sigue', c1b && c1b.can, c1b);
    const mide = () => A.P.evaluate(() => { const m = []; document.querySelectorAll('#nexo-gset .nx-person-row *, #nx-inv-aviso *').forEach((e) => { const q = e.getBoundingClientRect(); if (!q.width) return; if (q.left < -0.5 || q.right > 360.5) m.push('se sale ' + e.className); if (e.matches('.gset-inv-no, .inv-si, .inv-no') && q.height < 43.5) m.push('toque ' + e.className + ' ' + q.height); }); return m; });
    await A.P.evaluate((s) => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: 'center' }); }, boton(C)); await sleep(shots ? 5000 : 0); await foto(A, 'F-228_1_panel'); const m1 = await mide();

    // I2
    ok('I2_pregunta', (await toca(A, boton(C))) && (await hay(A, (s) => { const e = document.querySelector(s); return e && /Carla/.test(document.querySelector('#nx-inv-aviso').textContent); }, SI, 3000))); await foto(A, 'F-228_2_confirmar'); const m2 = await mide();
    ok('I6_tamanos', !m1.length && !m2.length, m1.concat(m2)); await toca(A, NO); await sleep(500); ok('I2_volver_no_cancela', await A.P.evaluate(([g, y]) => window.bleInterface.groups._isMember(window.bleInterface.groups.get(g), y), [gid, C.id]));

    // I3
    await C.P.close(); nat[2].listeners = new Map(); await sleep(500);
    await toca(A, boton(C)); await sleep(300); await toca(A, SI);
    ok('I3_fuera_en_ana_y_beto', !!(await hay(A, (y) => !document.querySelector('#nexo-gset .nx-person-row[data-nx="' + y + '"]'), C.id)) && !!(await hay(B, ([g, y]) => !window.bleInterface.groups._isMember(window.bleInterface.groups.get(g), y), [gid, C.id])));
    await sleep(2000); C = await abre('C', nat[2], 'Carla'); await online(C);
    ok('I3_sin_invitacion', await hay(C, (g) => { const gs = window.bleInterface.groups; if (!gs.loaded || gs.isInvited(g)) return 0; window.bleInterface.renderRequests(); return !document.querySelector('.grp-inv-accept'); }, gid, 45000)); ok('I3_no_puede_entrar', !(await C.P.evaluate((g) => window.bleInterface.groups.acceptInvite(g), gid)) && !(await dentro(C, C)));
    const a3 = (await avisos(A)).concat(await avisos(B), await avisos(C)); ok('I3_nadie_lee_expulsado', !a3.some((x) => /[Ee]xpuls/.test(x)) && (await avisos(B)).some((x) => /Invitación cancelada: Carla/.test(x)) && (await avisos(A)).some((x) => /Invitación cancelada: Carla/.test(x)), a3);

    // I4
    await panel(A); ok('I4_otra_vez', (await invita(A, C)) && (await invitado(C, 30000))); await hay(A, (s) => document.querySelector(s), boton(C));
    await C.P.context().setOffline(true); await sleep(1500); await toca(C, '.grp-inv-accept'); ok('I4_acepto_sin_red', await hay(C, (g) => { const o = window.bleInterface.groups.get(g); return o && !o.inv && !o.left; }, gid, 5000));
    await toca(A, boton(C)); await sleep(300); await toca(A, SI); await sleep(1500); await C.P.context().setOffline(false);
    ok('I4_fuera_en_carla', await hay(C, (g) => { const o = window.bleInterface.groups.get(g); return o && o.left; }, gid, 60000)); await sleep(2000); ok('I4_igual_en_los_tres', !(await dentro(A, C)) && !(await dentro(B, C)) && !(await dentro(C, C)));

    // I5
    await panel(A); ok('I5_otra_vez', (await invita(A, C)) && (await invitado(C, 30000))); await hay(A, (s) => document.querySelector(s), boton(C));
    await toca(A, boton(C)); await sleep(300); await toca(C, '.grp-inv-accept');
    await hay(A, ([g, y]) => { const o = window.bleInterface.groups.get(g); return !o.iv || !o.iv[y]; }, [gid, C.id], 25000); await toca(A, SI); await sleep(4000);
    ok('I5_dentro_en_los_tres', (await dentro(A, C)) && (await dentro(B, C)) && (await dentro(C, C)));
    ok('I5_expulsar', ((await fila(A, C)) || {}).exp === true, await fila(A, C));

    // I7
    await A.P.evaluate(([g, y]) => window.bleInterface.groups.kick(g, y).then(() => window.bleInterface.groups.setSettings(g, { ow: 1 })), [gid, C.id]); ok('I7_expulsada', await hay(C, (g) => window.bleInterface.groups.get(g).kicked, gid, 30000));
    await panel(A); ok('I7_otra_vez', (await invita(A, C)) && (await invitado(C, 30000)) && (await hay(A, (s) => document.querySelector(s), boton(C)))); await toca(C, '.grp-inv-accept');
    ok('I7_se_sabe_que_entro', await hay(A, (y) => document.querySelector('#nexo-gset .nx-person-row[data-nx="' + y + '"] .gset-kick'), C.id, 25000), await fila(A, C));
  } catch (e) { fallos.push('excepción ' + String(e && e.stack || e).slice(0, 400)); }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  require('fs').writeFileSync(path.join(__dirname, 'last_logs_invitacancela.txt'), logs.join('\n'));
  console.log('INVITACANCELA ' + JSON.stringify(r));
  await browser.close().catch(() => {}); process.exit(fallos.length ? 1 : 0);
})();
