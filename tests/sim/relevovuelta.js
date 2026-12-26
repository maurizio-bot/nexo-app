// F-197 (dueño 26-12, «salir de la app y volver»): al volver, la escucha nativa paraba en el acto aunque la app no tuviera ningún relé vivo; con la app
// congelada sus conexiones ya están muertas (S23 3893: a los 0,4 s de volver, todas cerradas, y «reintento en ~2 s»). Mide con el NetLink real el rato sin
// que escuche nadie: V1 el relé cerró mientras dormía; V2 conexión muerta sin aviso tras 1 min; V3 igual tras 5 s; V4 viva; V5 se oculta antes de tenerlo.
// El nativo es de mentira con el trato real (RelevoVuelta.kt): sigue hasta netBgSuelta o, sin ella, hasta su tope.
'use strict';
const { importSrc } = require('./srcmod'); const { NostrRelay } = require('./nostr_relay');
(async () => {
  const r = { prueba: 'relevovuelta' }, st = new Map(), sleep = (ms) => new Promise((s) => setTimeout(s, ms)), espera = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(10); } return false; };
  global.localStorage = { getItem: (k) => (st.has(k) ? st.get(k) : null), setItem: (k, v) => st.set(k, String(v)), removeItem: (k) => st.delete(k) };
  const olog = console.log; console.log = console.warn = () => {};
  const RD = Date.now; let off = 0; Date.now = () => RD() + off;
  let oyen = [], vis = 'visible'; global.document = { get visibilityState() { return vis; }, addEventListener: (t, f) => { if (t === 'visibilitychange') oyen.push(f); }, removeEventListener() {}, getElementById: () => null, querySelectorAll: () => [] };
  global.window = {}; const { NetLink } = await importSrc('net/net_link.js');
  const pon = (v) => { vis = v; oyen.forEach((f) => f()); };
  const caso = async (n, ocultaMs, daña, otra) => {
    const rel = [new NostrRelay(), new NostrRelay()], urls = [await rel[0].start(), await rel[1].start()]; window.NEXO_NET_RELAYS = urls; oyen = [];
    const nat = { escucha: false, suelta: 0, drena: 0, nuevo: null, vivoAlSoltar: null };
    const pl = { saveToFile: async () => ({}), loadFromFile: async () => ({ exists: false }), addListener: (e, f) => { if (e === 'onNetBgNuevo') nat.nuevo = f; }, netBgConfig: async () => ({}), netBgDrain: async () => { nat.drena++; nat.drenaTras = !nat.escucha; return { events: [] }; }, netBgSuelta: async () => { nat.suelta++; nat.vivoAlSoltar = vivo(); const s = nat.escucha; nat.escucha = false; return { seguia: s }; } };
    window.Capacitor = { Plugins: { NexoBLE: pl } }; global.Capacitor = window.Capacitor;
    const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] }); net._helloAll = () => {};
    // Viva de verdad: el relé la tiene, no está muda y con mi suscripción confirmada
    const zombis = new Set(), vivo = () => Array.from(net.relays.values()).some((x) => x.open && x.ws && !zombis.has(x.ws) && x.sub && x.liveSub === x.sub);
    await net.init(); await net.tick(); if (!await espera(() => net._openCount() === 2 && vivo(), 15000)) throw new Error(n + ': no arrancó');
    pon('hidden'); nat.escucha = true; off += ocultaMs; if (daña !== 'viva') net.relays.forEach((x) => zombis.add(x.ws));
    if (daña === 'muda') rel.forEach((x) => x.muteAll());
    const dr0 = nat.drena, t0 = RD(); pon('visible'); if (daña === 'cierra') rel.forEach((x) => x.dropAll());
    if (otra) { await otra(net, nat, rel, dr0); }
    else {
      const ok = await espera(vivo, 20000), seg = Math.round((RD() - t0) / 100) / 10; const s = await espera(() => nat.suelta > 0, 6000);
      await espera(() => nat.drena > dr0 && nat.drenaTras, 3000);
      r[n] = { app_viva_s: ok ? seg : null, sin_nadie_hoy_s: seg, suelta: s && nat.suelta === 1, con_vivo: nat.vivoAlSoltar === true, drena_despues: nat.drenaTras === true };
      r[n + '_ok'] = ok && s && nat.suelta === 1 && nat.vivoAlSoltar === true && nat.drenaTras === true;
      if (daña === 'cierra') { r.reintenta_ya = seg; r.V1_reintenta_ya = Array.from(net.relays.values()).every((x) => x.reintentoMs === 0); }
    }
    oyen = []; net._closeAll(); net.relays.forEach((x) => { x.retryAt = Date.now() + 9e6; }); rel.forEach((x) => x.stop());
  };
  await caso('V1', 90 * 60000, 'cierra'); await caso('V2', 60000, 'muda'); await caso('V3', 5000, 'muda'); await caso('V4', 5000, 'viva');
  // V5: se vuelve a ocultar sin haber tenido relé: el nativo no se suelta. Y lo que oye el nativo durante el relevo entra ya
  await caso('V5', 60000, 'muda', async (net, nat, rel, dr0) => {
    await espera(() => nat.drena > dr0, 5000); const d = nat.drena; if (nat.nuevo) nat.nuevo({}); r.V5_entra_ya = await espera(() => nat.drena > d, 2000) && nat.suelta === 0;
    pon('hidden'); await espera(() => Array.from(net.relays.values()).some((x) => x.open && x.sub && x.liveSub === x.sub && x.openedAt > Date.now() - 5000), 15000); await sleep(500); r.V5_oculta_no_suelta = nat.suelta === 0;
  });
  r.resultado = ['V1_ok', 'V1_reintenta_ya', 'V2_ok', 'V3_ok', 'V4_ok', 'V5_entra_ya', 'V5_oculta_no_suelta'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log = olog; console.log('RELEVOVUELTA ' + JSON.stringify(r)); process.exit(0);
})().catch((e) => { process.stdout.write('RELEVOVUELTA ERROR ' + String(e && e.stack).slice(0, 500) + '\n'); process.exit(1); });
