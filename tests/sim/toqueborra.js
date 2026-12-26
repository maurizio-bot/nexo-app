// Corre en el CI la prueba de que el servicio de toques borra lo vencido sin retrasar un toque (push-sender/cloudflare/test_borra.mjs).
// Uso: node toqueborra.js
import('../../push-sender/cloudflare/test_borra.mjs').catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
