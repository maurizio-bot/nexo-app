// F-165/F-166: corre en el CI la prueba del despertador de la búsqueda en el servicio de toques (push-sender/cloudflare/test_busca.mjs).
// Uso: node buscaservicio.js
import('../../push-sender/cloudflare/test_busca.mjs').catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
