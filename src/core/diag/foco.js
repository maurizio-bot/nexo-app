// Lo que se está resolviendo AHORA en los diagnósticos (D1b, plan de diagnóstico 13-12 §3 y docs/DIAGNOSTICO.md §2), en un solo lugar.
// PURO. Lo pone al día quien arregla el fallo (F-92, 24-12: ya no hay revisora): al abrir una causa se añade su firma; con el arreglo publicado, su
// build va en firmas.js y desde ahí solo puede salir «REAPARECE». Las de hoy están todas arregladas (≤ 3704): no silencian nada. PORQUÉ: el 80–90 % de cada
// diagnóstico era registro crudo que nadie necesitaba y una causa ya conocida se volvía a mandar entera cada 2 h (~30 % repetidos).
//   eventos: tipos de línea v2 (diag_v2.js) que van en la capa de eventos;
//   lento: umbral (ms) de cada flujo T (diag_v2.flujoT) para marcarlo ANOM lento;
//   crudo: síntomas que llevan registro crudo (±40 líneas alrededor de cada anomalía) aunque tengan firma;
//   firmasAbiertas: firmas (firmas.js) conocidas y en trabajo: con build < su arreglo no se mandan (cuentan en el resumen diario);
//                   con build >= su arreglo se mandan marcadas REAPARECE.
export const FOCO = {
  etapa: 'F-92 limpieza (24-12)',
  eventos: ['CAMB', 'ARCH', 'ENL', 'MSG', 'ANOM', 'BAT', 'CALL', 'TERM', 'T'],
  // D1 (13-12): ms por flujo desde los que un tramo T es «lento» (ANOM tipo=lento con la etapa culpable). Primeros valores, del doble de
  // lo normal medido en tiempos_conexion.cjs (conexión BT ~8–10 s; envío por internet ~2–5 s); se ajustan con las etapas por build.
  lento: { conn: 20000, envio: 15000, cambio: 20000, servidor: 15000, sync: 30000, arranque: 15000 },
  crudo: ['error', 'promesa', 'pendiente_viejo'],
  firmasAbiertas: ['enlace_repetido_bucle', 'no_service_bucle', 'openchat_mac_vieja', 'busqueda_frenada_net', 'reenvio_sin_pausa', 'fenix_duplicado', 'repeticion_no_descifra', 'contacto_reinstalado'],
};
