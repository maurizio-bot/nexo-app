// Lo que se está resolviendo AHORA en los diagnósticos (D1b, plan de diagnóstico 13-12 §3 y docs/DIAGNOSTICO.md §2), en un solo lugar.
// PURO. Lo edita la revisora al cambiar de etapa y quita detalle cuando un fallo queda arreglado. PORQUÉ: el 80–90 % de cada
// diagnóstico era registro crudo que nadie necesitaba y una causa ya conocida se volvía a mandar entera cada 2 h (~30 % repetidos).
//   eventos: tipos de línea v2 (diag_v2.js) que van en la capa de eventos;
//   crudo: síntomas que llevan registro crudo (±40 líneas alrededor de cada anomalía) aunque tengan firma;
//   firmasAbiertas: firmas (firmas.js) conocidas y en trabajo: con build < su arreglo no se mandan (cuentan en el resumen diario);
//                   con build >= su arreglo se mandan marcadas REAPARECE.
export const FOCO = {
  etapa: 'D1 diagnóstico corto (13-12)',
  eventos: ['CAMB', 'ARCH', 'ENL', 'MSG', 'ANOM', 'BAT', 'CALL', 'TERM'],
  crudo: ['error', 'promesa', 'pendiente_viejo'],
  firmasAbiertas: ['enlace_repetido_bucle', 'no_service_bucle', 'openchat_mac_vieja', 'busqueda_frenada_net', 'reenvio_sin_pausa', 'fenix_duplicado', 'repeticion_no_descifra', 'contacto_reinstalado'],
};
