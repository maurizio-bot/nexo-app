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
  // Pendientes: cada uno nombra el lote que lo pasa a run() con su prueba roja
  { id: 'wifi_apagado_en_vuelo', diag: 'Wi-Fi se apaga con un envío en vuelo (cambio de camino)', lote: 'F2', pendiente: true },
  { id: 'wd_parado_1', diag: '#14 #31 WD parado en 1 % (3536)', lote: 'F2', pendiente: true },
  { id: 'bt_invisible', diag: '#40 tablet invisible por BT', lote: 'F3', pendiente: true },
  { id: 'cola_79h', diag: 'cola de 79 h acumulada', lote: 'F4', pendiente: true },
  { id: 'rele_caido', diag: 'relé caído o con límite', lote: 'F8', pendiente: true },
];
