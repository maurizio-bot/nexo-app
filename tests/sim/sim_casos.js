// #64: tabla de casos del simulador (cada uno reproduce un diagnóstico real). Cada lote agrega aquí su caso límite (FOCO 10) y lo pasa
// de «pendiente» a run(). Un caso devuelve { clave: boolean | número | null }; falla si algún boolean es false.
'use strict';

const S = 1000, MIN = 60 * S, H = 60 * MIN;
const enLinea = (w, A, B) => { A.net.tick(); const p = A.net.peers.get(B.id); return !!(p && p.up); };
const avisosDe = (w, A, B) => [].concat(w.relays[0].events, w.relays[1].events).filter((ev) => ev.kind === 30078 && A.net.presAuth && A.net.presAuth.get(ev.pubkey) === B.id).sort((a, b) => a.created_at - b.created_at);

module.exports = [
  {
    id: 'S1_fondo_5h', diag: '#42 (fondo 5 h: «en línea» falso al volver)', lote: 'F1',
    // los dos teléfonos duermen 5 h (B además se queda sin red); al volver A, B NO sale en línea hasta oír una trama nueva suya
    async run(w, A, B) {
      const r = {};
      r.antes_en_linea = (await w.waitFor(() => enLinea(w, A, B), 30000)) !== null;
      w.offline(B); A.setVis('hidden'); B.setVis('hidden'); await w.sleep(500);
      w.reloj.saltar(5 * H);
      A.setVis('visible'); await w.sleep(300);
      r.al_volver_no_oido = A.net.oidoAhora(B.id) === false;
      r.al_volver_sin_en_linea_falso = !enLinea(w, A, B);
      w.online(B); B.setVis('visible');
      r.vuelve_s = await w.waitFor(() => enLinea(w, A, B) && A.net.oidoAhora(B.id) === true, 20000);
      r.trama_nueva_renueva = r.vuelve_s !== null;
      return r;
    },
  },
  {
    id: 'S2_aviso_100s', diag: '#27 #32 #35 (caídas a ~200–300 s con aviso cada 100 s)', lote: 'F1',
    // B avisa cada 100 s (su latido); A no lo da por caído entre avisos
    async run(w, A, B) {
      const r = { pasos: [] };
      r.antes_en_linea = (await w.waitFor(() => enLinea(w, A, B), 15000)) !== null;
      for (let i = 0; i < 4; i++) {
        w.reloj.saltar(100 * S);
        B.net._presTick(); await w.sleep(1500);
        r.pasos.push(enLinea(w, A, B));
      }
      r.sigue_en_linea = r.pasos.every(Boolean);
      return r;
    },
  },
  {
    id: 'S3_trama_vieja_o_falsa', diag: '#28 #36 (renovar con trama repetida o sin autenticar)', lote: 'F1',
    // tras 5 h dormidos y B sin red: su aviso viejo repetido o uno con firma rota no lo ponen en línea
    async run(w, A, B) {
      const r = {};
      const evs = avisosDe(w, A, B); r.hay_avisos = evs.length > 0;
      if (!evs.length) return r;
      w.offline(B); A.setVis('hidden'); B.setVis('hidden'); await w.sleep(500);
      w.reloj.saltar(5 * H);
      A.setVis('visible'); await w.sleep(300);
      const viejo = evs[evs.length - 1];
      try { await A.net._onPres(viejo); } catch (e) {}
      await w.sleep(200);
      r.repetida_no_renueva = !enLinea(w, A, B) && A.net.oidoAhora(B.id) === false;
      const roto = Object.assign({}, viejo, { created_at: Math.floor(Date.now() / 1000), sig: '0'.repeat(128) });
      try { await A.net._onPres(roto); } catch (e) {}
      await w.sleep(200);
      r.firma_rota_no_renueva = !enLinea(w, A, B) && A.net.oidoAhora(B.id) === false;
      w.online(B); B.setVis('visible');
      return r;
    },
  },
  {
    id: 'S4_fondo_net_sin_oir', diag: '#20 (ENL NET vivo ~18 min sin oír con la app en fondo; ruteo eligió net.relay)', lote: 'F1',
    // A en fondo con el JS congelado (sin tick): B calla sin «me voy»; a los 20 min, al LEER, internet a B no cuenta como camino
    async run(w, A, B) {
      const r = {};
      r.antes_net = (await w.waitFor(() => enLinea(w, A, B) && A.bi._rutaHechos(B.id).net === true, 20000)) !== null;
      w.offline(B); await w.sleep(300);
      A.setVis('hidden'); await w.sleep(300);
      w.reloj.saltar(4 * MIN);
      r.callado_4min_net_sigue = A.bi._rutaHechos(B.id).net === true; // < 300 s no se da por caído (condición 1 de la revisora)
      w.reloj.saltar(16 * MIN);
      r.leer_sin_tick_net_falso = A.bi._rutaHechos(B.id).net === false && A.net.canReach(B.id) === false;
      // con los relés de A caídos (gracia de reconexión) tampoco se sostiene a quien no se oye (CONF e8b1fd6e; roja que sí corre: prepush elige por ayudante)
      const on0 = A.net.online, dT0 = A.net._downT; A.net.online = () => false; A.net._downT = dT0 || 1;
      r.gracia_sin_oir_falsa = A.net.enGracia(B.id) === false;
      A.net.online = on0; A.net._downT = dT0;
      w.online(B); B.setVis('visible'); A.setVis('visible');
      r.vuelve_s = await w.waitFor(() => A.bi._rutaHechos(B.id).net === true, 20000);
      r.oido_de_nuevo_cuenta = r.vuelve_s !== null;
      // sin duplicados al cambiar de camino (condición 3): un texto de A tras volver llega UNA vez
      await w.openChatWith(A, ['B', 'A']); w.sendText(A, 's4 uno'); await w.closeChat(A);
      const cuenta = async () => (await B.win.vaultLoadMessages(A.id)).filter((m) => !m._own && String(m.content).indexOf('s4 uno') >= 0).length;
      r.llega_s = await w.waitFor(async () => (await cuenta()) >= 1, 20000); await w.sleep(3000);
      r.una_sola_vez = (await cuenta()) === 1;
      return r;
    },
  },
  {
    id: 'S5_aviso_rechazado', diag: '#27 #32 #35 (caídas NET en bloque a 150–200 s en primer plano: un aviso que no sale)', lote: 'F1',
    // el único sobre de presencia de B no sale una vez (los relés dicen que no): B lo reintenta en el siguiente tick y A no lo da por
    // caído. Rechazo continuo: sin ráfaga (CONF c5: un relé que limita no recibe otro aviso antes de 60 s; con «error» espera 15→30→60 s)
    // causa raíz (diag. 3536 #27/#32/#35): presAt se fijaba antes de publicar y el rechazo se tragaba → ~100 s sin aviso > UP_MS 150 s
    async run(w, A, B) {
      const r = { pasos: [] }, tag = 'p=' + B.name + '_';
      // F-64: cada «no» del relé con su hora (reloj falso) y su tipo: el contrato c5 habla de AVISOS (30078); un texto o un acuse que
      // B manda entre medias (CI 3598 y 3621, a los 48 s) también recibe su «no», y contarlo como aviso daba un hueco falso de 45 s
      const noes = () => w.relays[0].stats.noes || [], esAviso = (n) => n.k === 30078;
      const rechazar = (msg) => w.relays.forEach((x) => (msg ? x.rejectTag(tag, msg) : x.acceptTag(tag)));
      const continuo = async (msg, escribe) => { // le toca avisar y todo se rechaza durante ~5 min (ticks de 16 s)
        // 120 s: el latido sin force respeta el freno de «reciente» (PRES_FRESH_MS, e630813); con 100 s no le tocaba y el 1.er aviso salía en el tick 2
        w.reloj.saltar(120 * S); rechazar(msg); const n0 = noes().length, vistos = () => noes().slice(n0); let texto = null;
        for (let i = 0; i < 20; i++) {
          B.net._presTick(); await w.waitFor(() => !B.net._presBusy, 15000); // primero el aviso: si el freno de 60 s faltara, saldría ya a los 32 s
          // un «no» a algo que no es aviso entre dos avisos: el que mande la app sola o, si a los 30 s no hubo, un texto que escribe B
          if (escribe && !texto) {
            const v = vistos(), a1 = v.find(esAviso), otro = () => a1 && vistos().find((n) => !esAviso(n) && n.t > a1.t);
            if (a1 && !otro() && Date.now() - a1.t >= 30 * S && ![...B.net.relays.values()].some((x) => B.net.relayCooling(x))) {
              w.sendText(B, 's5 mientras limita'); await w.waitFor(otro, 15000);
            }
            texto = otro() || null;
            // el «no» lo cuenta el relé al decirlo; la app, al recibirlo: el reloj no salta hasta que ELLA lo tiene (cobertura 3598, 3621 y
            // 3664: saltaba con el «no» en vuelo y el aviso siguiente salía a los 32 s sin que la app supiera aún del límite)
            const puerto = ':' + w.relays[0].wss.address().port;
            if (texto) r.limite_app_enterada = (await w.waitFor(() => [...B.net.relays].some(([u, x]) => u.indexOf(puerto) >= 0 && (x.limitAt || 0) >= texto.t), 15000)) !== null;
          }
          w.reloj.saltar(16 * S);
        }
        rechazar(null);
        const todos = vistos(), avisos = todos.filter(esAviso);
        let hueco = Infinity; avisos.forEach((a, i) => { if (i) hueco = Math.min(hueco, a.t - avisos[i - 1].t); });
        const antes2 = avisos[1] ? todos.filter((n) => n.t < avisos[1].t).pop() : null; // el último «no» antes del 2.º aviso
        const trasTexto = texto ? avisos.find((a) => a.t > texto.t) : null;
        // el freno a 60 s desaparece: que el relé vuelva a aceptar sin un aviso viejo en vuelo
        w.reloj.saltar(120 * S); B.net._presTick(); await w.sleep(1500);
        return { n: avisos.length, hueco, vuelve: antes2 ? avisos[1].t - antes2.t : Infinity, texto: !!texto, trasTexto: trasTexto ? trasTexto.t - texto.t : Infinity };
      };
      r.antes_en_linea = (await w.waitFor(() => enLinea(w, A, B), 15000)) !== null;
      // CONF c1: dos avisos pedidos a la vez salen como UN sobre
      const pub0 = B.net._publishOwn; let nPres = 0;
      B.net._publishOwn = function(ev) { if (ev && ev.kind === 30078) nPres++; return pub0.apply(this, arguments); };
      await Promise.all([B.net._presPublish(1, 'a la vez 1', true).catch(() => {}), B.net._presPublish(1, 'a la vez 2', true).catch(() => {})]);
      await w.sleep(1500); B.net._publishOwn = pub0;
      r.dos_a_la_vez_un_sobre = nPres === 1;
      w.reloj.saltar(100 * S); B.net._presTick(); await w.sleep(1500); // al día: B avisa (t0)
      w.reloj.saltar(100 * S); rechazar('error: momentáneo (prueba)'); B.net._presTick(); await w.sleep(1500); rechazar(null); // t0+100: no sale
      for (let i = 0; i < 4; i++) { w.reloj.saltar(15 * S); B.net._presTick(); await w.sleep(1500); r.pasos.push(enLinea(w, A, B)); } // ticks de 15 s
      r.un_rechazo_no_tira = r.pasos.length === 4 && r.pasos.every(Boolean); // sin aviso > 150 s A lo tiraba: caídas en bloque (diag. 3536)
      const e = await continuo('error: momentáneo (prueba)');
      r.error_intentos_5min = e.n; r.error_vuelve_s = Math.round(e.vuelve / 1000);
      r.error_reintenta_pronto = e.vuelve <= 50000;
      r.error_sin_rafaga = e.n <= 8;
      // F-64: con el relé limitando, B además ESCRIBE a A entre dos avisos (vencida la pausa del relé): ese «no» no es un aviso
      await w.openChatWith(B, ['A', 'B']);
      // cobertura 3664 (y 3598/3621): el «no» tarda en volver; la app no puede frenar por un «no» que aún no recibió
      w.relays.forEach((x) => { x.opts.tardaNo = 400; });
      const t = await continuo('rate-limited: tope (prueba)', true); await w.closeChat(B); w.relays.forEach((x) => { x.opts.tardaNo = 0; });
      r.limite_intentos_5min = t.n; r.limite_hueco_min_s = Math.round(t.hueco / 1000); r.limite_vuelve_s = Math.round(t.vuelve / 1000); r.limite_tras_texto_s = Math.round(t.trasTexto / 1000);
      r.limite_texto_rechazado = t.texto;
      r.limite_reintenta = t.vuelve <= 80000;
      r.limite_60s_por_rele = t.hueco >= 59000 && t.trasTexto >= 59000 && t.trasTexto < Infinity;
      return r;
    },
  },
  {
    id: 'S6_aviso_bordes', diag: '#27 revisión en frío del arreglo (c5 sin «me voy», llave nueva descartada, freno del 2.º plano a la vista)', lote: 'F1',
    // a) todos los relés limitaron hace < 60 s y la app pasa a 2.º plano: el «me voy» sale cuando pasa el minuto (sin tick oculto)
    // b) un latido en vuelo no se traga el aviso con la llave nueva tras borrar un contacto (el borrado no debe seguir viéndome)
    // c) el freno de los «me voy» fallidos en 2.º plano no retrasa el primer aviso al volver a la vista
    async run(w, A, B) {
      const r = {}, tag = 'p=' + B.name + '_';
      const rechazar = (msg) => w.relays.forEach((x) => (msg ? x.rejectTag(tag, msg) : x.acceptTag(tag)));
      const cuenta = () => { let n = 0; const o = B.net._publishOwn, p = B.net._publish;
        B.net._publishOwn = function(ev) { if (ev && ev.kind === 30078) n++; return o.apply(this, arguments); };
        B.net._publish = function(ev) { if (ev && ev.kind === 30078) n++; return p.apply(this, arguments); };
        return { n: () => n, fin: () => { B.net._publishOwn = o; B.net._publish = p; } }; };
      w.reloj.saltar(200 * S); B.net._presTick(); await w.sleep(1500);
      // a)
      B.net.relays.forEach((x) => { x.limitKind = 'rate'; x.limitAt = Date.now() - 58500; });
      B.setVis('hidden'); await w.sleep(4000);
      r.me_voy_tras_limite = B.net.state.presV === 0;
      B.setVis('visible'); w.reloj.saltar(100 * S); B.net._presTick(); await w.sleep(1500);
      // b)
      const c = cuenta();
      const p1 = B.net._presPublish(1, 'latido', true).catch(() => {});
      B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:contactRemoved', { detail: { nexoId: 'nx00000000' } }));
      await p1; await w.sleep(1500); c.fin();
      r.avisos_con_llave_nueva = c.n();
      r.llave_nueva_sale = c.n() === 2;
      // c)
      w.reloj.saltar(100 * S); B.setVis('hidden'); rechazar('error: momentáneo (prueba)'); await w.sleep(1500); // al volver ya toca avisar: solo el freno lo impide
      B.net._presPublish(0, 'reintento').catch(() => {}); await w.sleep(1500); rechazar(null);
      const d = cuenta(); B.setVis('visible'); B.net._presTick(); await w.sleep(1500); d.fin();
      r.a_la_vista_sin_freno = d.n() >= 1;
      return r;
    },
  },
  // Pendientes: cada uno nombra el lote que lo pasa a run() con su prueba roja
  { id: 'wifi_apagado_en_vuelo', diag: 'Wi-Fi se apaga con un envío en vuelo (cambio de camino)', lote: 'F2', pendiente: true },
  { id: 'wd_parado_1', diag: '#14 #31 WD parado en 1 % (3536)', lote: 'F2', pendiente: true },
  { id: 'bt_invisible', diag: '#40 tablet invisible por BT', lote: 'F3', pendiente: true },
  { id: 'cola_79h', diag: 'cola de 79 h acumulada', lote: 'F4', pendiente: true },
  { id: 'rele_caido', diag: 'relé caído o con límite', lote: 'F8', pendiente: true },
];
