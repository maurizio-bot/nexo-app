// F-161: corre en el CI la prueba del servicio de toques con el freno de Google simulado (push-sender/cloudflare/test_freno.mjs).
// Uso: node toquefreno.js
import('../../push-sender/cloudflare/test_freno.mjs').catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
