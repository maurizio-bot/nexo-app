// F-76b: corre en el CI la prueba del Worker que da las credenciales del servidor de paso (push-sender/cloudflare/test_turn.mjs).
// Uso: node turnpaso.js
import('../../push-sender/cloudflare/test_turn.mjs').catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
