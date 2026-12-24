// F-161: corre en el CI la prueba del servicio de toques: la llave de Google se reutiliza y la cuenta va junta (push-sender/cloudflare/test_llave.mjs).
// Uso: node toquellave.js
import('../../push-sender/cloudflare/test_llave.mjs').catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
