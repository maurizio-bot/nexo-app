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
    // el único sobre de presencia de B lo rechazan los relés una vez (ráfaga, límite): B lo reintenta pronto y A no lo da por caído;
    // con el rechazo continuo, B reintenta sin ráfaga (≥ 2 intentos en 45 s, ≤ 1 por minuto después)
    async run(w, A, B) {
      const r = { pasos: [] }, tag = 'p=' + B.name + '_';
      const rech = () => w.relays[0].stats.rejected.filter((x) => x === 'tag').length;
      const rechazar = (si) => w.relays.forEach((x) => (si ? x.rejectTag(tag) : x.acceptTag(tag)));
      r.antes_en_linea = (await w.waitFor(() => enLinea(w, A, B), 15000)) !== null;
      w.reloj.saltar(100 * S); B.net._presTick(); await w.sleep(1500); // al día: B avisa (t0)
      w.reloj.saltar(100 * S); rechazar(true); B.net._presTick(); await w.sleep(1500); rechazar(false); // t0+100: rechazado
      for (let i = 0; i < 4; i++) { w.reloj.saltar(15 * S); B.net._presTick(); await w.sleep(1500); r.pasos.push(enLinea(w, A, B)); } // ticks de 15 s
      r.un_rechazo_no_tira = r.pasos.every(Boolean);
      // rechazo continuo 5 min: reintenta pronto y sin ráfaga
      w.reloj.saltar(100 * S); B.net._presTick(); await w.sleep(1500);
      w.reloj.saltar(100 * S); rechazar(true); const r0 = rech(), cuenta = []; // le toca avisar y todo se rechaza
      for (let i = 0; i < 20; i++) { B.net._presTick(); await w.sleep(1000); cuenta.push(rech() - r0); w.reloj.saltar(15 * S); }
      rechazar(false);
      r.intentos_45s = cuenta[3]; r.intentos_5min = cuenta[19];
      r.reintenta_pronto = cuenta[3] >= 2;
      r.sin_rafaga = cuenta[19] <= 8;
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
