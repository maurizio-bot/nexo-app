// Aviso breve arriba de la pantalla. Sin dependencias: lo importan también módulos de arranque (ble_startup.js) que no deben
// arrastrar la pantalla entera (CI 3237: la prueba de caminos cayó al cargar los chats a través de ui_bits.js).
export function _showInfoToast(text, ms) {
  var existing = document.getElementById('perm-error-toast');
  if (existing) existing.remove();
  var toast = document.createElement('div');
  toast.id = 'perm-error-toast';
  toast.className = 'info-toast';
  toast.style.cssText = 'position:fixed;top:calc(12px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);background:rgba(0,130,252,0.95);color:#fff;padding:12px 20px;border-radius:12px;font-size:13px;font-weight:600;z-index:2147483647;box-shadow:0 4px 20px rgba(0,0,0,0.4);max-width:90vw;text-align:center;';
  toast.textContent = text;
  document.body.appendChild(toast);
  setTimeout(function() { if (toast.parentNode) toast.remove(); }, ms || 4000);
}

export function _hideInfoToast() {
  var el = document.getElementById('perm-error-toast');
  if (el && el.className === 'info-toast') el.remove();
}
