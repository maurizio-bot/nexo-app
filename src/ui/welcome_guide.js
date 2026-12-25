/**
 * NEXO — Guía de bienvenida (la PRIMERA vez que se abre la app). Pedido del dueño 05-11; REHECHA el 28-11 (dueño: «está muy
 * feo y no ayuda mucho… más dinámico y menos plano, con personalidad NEXO, completo, atractivo, que se pueda brincar, y al
 * cerrarlo que diga antes de cerrarse dónde lo puedes volver a leer»).
 *
 * Cómo es ahora:
 *  - Cada paso tiene su ESCENA animada (CSS puro, sin imágenes salvo el logo): las rutas que orbitan el logo, el radar que
 *    encuentra contactos, un chat que se escribe solo, un mensaje que se desliza y recibe ❤️, el mensaje que salta por otro
 *    NEXO… y su propio color de fondo (auroras que cambian de tono al pasar).
 *  - El texto ya no es un párrafo: título + una frase + 3–5 consejos cortos con su icono, que entran uno tras otro.
 *  - Barra de progreso arriba (tocar un tramo salta a ese paso), «Saltar» SIEMPRE visible arriba a la derecha, deslizar a
 *    izquierda/derecha para avanzar/volver, TOCAR (dueño 29-11: centro o derecha = siguiente, izquierda = anterior, como las historias)
 *    y flechas del teclado. Sin botones «Atrás/Siguiente» (dueño 29-11: «no sirve y no tiene retroalimentación»); en la última, «¡Empezar!».
 *  - Al cerrarla (por «Saltar» o por «¡Empezar!») NO se va de golpe: sale una tarjeta final que dice DÓNDE volver a verla
 *    (⚙️ Ajustes → Diagnóstico y ayuda → Guía de bienvenida, con los nombres reales de Ajustes) y se cierra con «Entendido».
 *  - Respeta «reducir movimiento» del teléfono (sin animaciones).
 *
 * - Se muestra UNA sola vez (marca `nexo_welcome_done` en localStorage). Luego se puede volver a ver en Ajustes (la ruedita)
 *   → Diagnóstico y ayuda → «Guía de bienvenida».
 * - Al terminar (o al saltarla) llama a onDone(): en el arranque, eso dispara el aviso de batería a continuación.
 * - Sin dependencias nativas: se prueba en el simulador (tests/sim/welcome.js).
 */

import { t } from './i18n.js';
import { gwHoja } from './gw_hoja.js';

var DONE_KEY = 'nexo_welcome_done';

function _get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function _set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

/** ¿Hace falta mostrar la bienvenida? Lógica PURA (testeable): sí salvo que ya se haya visto (o se fuerce desde Ajustes). */
export function welcomeNeeded(seen, force) { return !!force || !seen; }

/** ¿Ya se vio la bienvenida alguna vez en este teléfono? */
export function welcomeSeen() { return _get(DONE_KEY) === '1'; }

var O = '#nexo-welcome-overlay';
function _injectStyles() {
  if (typeof document === 'undefined' || document.getElementById('nexo-welcome-styles')) return;
  var s = document.createElement('style');
  s.id = 'nexo-welcome-styles';
  s.textContent = [
    O + '{position:fixed;inset:0;z-index:2147483646;overflow:hidden;background:#05060d;color:#fff;font-family:inherit;-webkit-tap-highlight-color:transparent;touch-action:pan-y;}',
    // auroras de fondo: cambian de color en cada paso
    O + ' .wel-blob{position:absolute;width:70vmax;height:70vmax;border-radius:50%;filter:blur(70px);opacity:.42;transition:background-color .9s ease;pointer-events:none;}',
    O + ' .wel-blob.b1{top:-30vmax;left:-25vmax;animation:welDrift1 14s ease-in-out infinite alternate;}',
    O + ' .wel-blob.b2{bottom:-32vmax;right:-28vmax;animation:welDrift2 17s ease-in-out infinite alternate;}',
    O + ' .wel-grain{position:absolute;inset:0;pointer-events:none;background-image:radial-gradient(rgba(255,255,255,.06) 1px,transparent 1px);background-size:22px 22px;mask-image:linear-gradient(#000,transparent 70%);-webkit-mask-image:linear-gradient(#000,transparent 70%);}',
    '@keyframes welDrift1{to{transform:translate(12vmax,10vmax) scale(1.1);}}',
    '@keyframes welDrift2{to{transform:translate(-10vmax,-12vmax) scale(1.15);}}',
    O + ' .wel-in{position:relative;height:100%;max-width:420px;margin:0 auto;display:flex;flex-direction:column;padding:calc(env(safe-area-inset-top,0px) + 14px) 18px calc(env(safe-area-inset-bottom,0px) + 14px);box-sizing:border-box;}',
    // barra superior: progreso + saltar
    O + ' .wel-top{display:flex;align-items:center;gap:12px;min-height:44px;}',
    O + ' .wel-dots{flex:1;display:flex;gap:4px;}',
    O + ' .wel-dot{flex:1;height:24px;background:none;position:relative;cursor:pointer;padding:0;border:none;}',
    O + ' .wel-dot::before,' + O + ' .wel-dot::after{content:"";position:absolute;left:0;right:0;top:10px;height:4px;border-radius:4px;background:rgba(255,255,255,.16);}',
    O + ' .wel-dot::after{background:linear-gradient(90deg,#00c8ff,#a855f7);transform:scaleX(0);transform-origin:left;transition:transform .45s ease;}',
    O + ' .wel-dot.past::after,' + O + ' .wel-dot.on::after{transform:scaleX(1);}',
    O + ' .wel-dot.on::after{box-shadow:0 0 10px rgba(0,200,255,.6);}',
    O + ' .wel-skip{background:rgba(255,255,255,.09);color:#fff;border:1px solid rgba(255,255,255,.14);border-radius:999px;font-size:13px;font-weight:600;padding:0 14px;min-height:44px;min-width:64px;cursor:pointer;backdrop-filter:blur(8px);}',
    O + ' .wel-kicker{margin-top:6px;font-size:12px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:rgba(255,255,255,.55);}',
    // escenario y texto
    O + ' .wel-stage{flex:1;display:flex;flex-direction:column;min-height:0;}',
    O + ' .wel-scene{position:relative;height:clamp(150px,30vh,230px);min-height:96px;flex:0 1000 auto;margin:8px 0 6px;display:flex;align-items:center;justify-content:center;}',
    O + ':not(.is-cover) .wel-nav.fuera{display:none;}',
    O + ' .wel-text{flex:0 1 auto;text-align:left;overflow-y:auto;min-height:0;padding-bottom:6px;}',
    O + ' .wel-title{font-size:28px;font-weight:800;letter-spacing:-.5px;line-height:1.12;margin:4px 0 6px;background:linear-gradient(90deg,#fff 20%,var(--wa,#7dd3fc) 70%,var(--wb,#c4b5fd));-webkit-background-clip:text;background-clip:text;color:transparent;}',
    O + ' .wel-tag{font-size:15.5px;line-height:1.45;color:rgba(255,255,255,.78);margin:0 0 14px;}',
    O + ' .wel-tips{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px;}',
    O + ' .wel-tip{display:flex;gap:11px;align-items:flex-start;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.08);font-size:14px;line-height:1.42;color:rgba(255,255,255,.82);opacity:0;transform:translateY(10px);animation:welUp .45s cubic-bezier(.2,.8,.2,1) forwards;}',
    O + ' .wel-tip b{color:#fff;}',
    O + ' .wel-mas{background:none;border:none;padding:10px 6px;margin:-10px -6px;font:inherit;font-weight:700;color:#5fd6ff;text-decoration:underline;cursor:pointer;}', // F-150: margen negativo: se toca bien sin ocupar más
    O + ' .wel-tip .ti{flex:0 0 30px;height:30px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:16px;background:linear-gradient(135deg,var(--wa,#00c8ff),var(--wb,#a855f7));box-shadow:0 4px 14px rgba(0,0,0,.25);}',
    '@keyframes welUp{to{opacity:1;transform:none;}}',
    // cambio de paso
    O + ' .wel-stage.enter-next{animation:welInR .42s cubic-bezier(.2,.8,.2,1);}',
    O + ' .wel-stage.enter-prev{animation:welInL .42s cubic-bezier(.2,.8,.2,1);}',
    '@keyframes welInR{from{opacity:0;transform:translateX(34px);}to{opacity:1;transform:none;}}',
    '@keyframes welInL{from{opacity:0;transform:translateX(-34px);}to{opacity:1;transform:none;}}',
    // botones de abajo
    O + ' .wel-nav{display:flex;align-items:center;gap:10px;padding-top:10px;}',
    O + ' .wel-primary{flex:1;min-height:52px;border:none;border-radius:16px;font-size:16.5px;font-weight:800;color:#fff;cursor:pointer;background:linear-gradient(135deg,#00c8ff,#a855f7);background-size:200% 200%;animation:welShine 4s ease infinite;box-shadow:0 10px 30px rgba(0,200,255,.3),0 4px 14px rgba(168,85,247,.35);}',
    O + ' .wel-primary:active{transform:scale(.98);}',
    '@keyframes welShine{0%,100%{background-position:0% 50%;}50%{background-position:100% 50%;}}',
    // dueño 29-11: al tocar para pasar, un destello del lado tocado (la respuesta que pedía: que se note el toque)
    O + ' .wel-tapfx{position:absolute;top:0;bottom:0;width:38%;pointer-events:none;opacity:0;z-index:3;}',
    O + ' .wel-tapfx.l{left:0;background:linear-gradient(90deg,rgba(255,255,255,.16),transparent);}',
    O + ' .wel-tapfx.r{right:0;background:linear-gradient(270deg,rgba(255,255,255,.16),transparent);}',
    O + ' .wel-tapfx.go{animation:welTap .35s ease-out;}',
    '@keyframes welTap{0%{opacity:1;}100%{opacity:0;}}',
    O + ' .wel-hint{text-align:center;font-size:12px;color:rgba(255,255,255,.4);margin-top:6px;min-height:16px;}',
    O + '.is-cover .wel-hint{font-size:15px;font-weight:600;color:rgba(255,255,255,.8);margin-top:-40px;animation:welNudge 1.6s ease-in-out infinite;}',
    '@keyframes welNudge{50%{transform:translateX(8px);}}',
    // ——— tarjeta final: dónde volver a verla ———
    O + ' .wel-outro{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(5,6,13,.72);backdrop-filter:blur(10px);animation:welFade .3s ease;}',
    O + ' .wel-card{width:100%;max-width:360px;border-radius:24px;padding:26px 22px 20px;background:linear-gradient(160deg,rgba(0,200,255,.14),rgba(168,85,247,.16));border:1px solid rgba(255,255,255,.16);text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.5);animation:welPop .45s cubic-bezier(.2,1.4,.4,1);}',
    O + ' .wel-card .ci{font-size:46px;line-height:1;margin-bottom:10px;display:inline-block;animation:welBob 2.2s ease-in-out infinite;}',
    O + ' .wel-card .ct{font-size:21px;font-weight:800;margin:0 0 8px;}',
    O + ' .wel-card .cs{font-size:14.5px;line-height:1.5;color:rgba(255,255,255,.78);margin:0 0 16px;}',
    O + ' .wel-path{display:flex;flex-direction:column;align-items:center;gap:4px;margin:0 0 20px;}',
    O + ' .wel-path span{padding:7px 11px;border-radius:999px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.14);font-size:13px;font-weight:700;opacity:0;animation:welUp .4s ease forwards;}',
    O + ' .wel-path i{font-style:normal;font-size:12px;line-height:1;color:rgba(255,255,255,.45);opacity:0;animation:welUp .4s ease forwards;}',
    O + ' .wel-path span.last{background:linear-gradient(135deg,#00c8ff,#a855f7);border-color:transparent;}',
    O + ' .wel-card .wel-primary{width:100%;flex:none;}',
    '@keyframes welFade{from{opacity:0;}}',
    '@keyframes welPop{from{opacity:0;transform:scale(.85) translateY(20px);}}',
    '@keyframes welBob{50%{transform:translateY(-6px) rotate(-6deg);}}',
    // ——— escenas ———
    O + ' .sc{position:relative;width:230px;height:100%;max-height:230px;}',
    O + ' .glow{position:absolute;left:50%;top:50%;width:120px;height:120px;margin:-60px;border-radius:50%;background:radial-gradient(circle,var(--wa,#00c8ff) 0%,transparent 70%);opacity:.45;animation:welPulse 2.6s ease-in-out infinite;}',
    '@keyframes welPulse{50%{transform:scale(1.25);opacity:.25;}}',
    // 1 · logo con las rutas en órbita
    O + ' .wel-mark{position:absolute;left:50%;top:50%;width:86px;height:86px;margin:-43px;border-radius:26px;background:#fff center/70% no-repeat;box-shadow:0 0 0 1px rgba(255,255,255,.12),0 0 40px rgba(0,200,255,.45);animation:welBreath 3s ease-in-out infinite;}',
    '@keyframes welBreath{50%{transform:scale(1.06);box-shadow:0 0 0 1px rgba(255,255,255,.2),0 0 60px rgba(168,85,247,.55);}}',
    O + ' .orbit{position:absolute;left:50%;top:50%;width:190px;height:190px;margin:-95px;border-radius:50%;border:1px dashed rgba(255,255,255,.16);animation:welSpin 16s linear infinite;}',
    O + ' .orbit b{position:absolute;width:40px;height:40px;margin:-20px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:19px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);backdrop-filter:blur(6px);animation:welSpin 16s linear infinite reverse;}',
    O + ' .orbit b:nth-child(1){left:50%;top:0;} ' + O + ' .orbit b:nth-child(2){left:100%;top:50%;} ' + O + ' .orbit b:nth-child(3){left:50%;top:100%;} ' + O + ' .orbit b:nth-child(4){left:0;top:50%;}',
    '@keyframes welSpin{to{transform:rotate(360deg);}}',
    // 2 · radar que encuentra gente
    O + ' .radar{position:absolute;left:50%;top:50%;width:200px;height:200px;margin:-100px;border-radius:50%;background:repeating-radial-gradient(circle,transparent 0 31px,rgba(255,255,255,.1) 32px 33px);}',
    O + ' .sweep{position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 0deg,var(--wa,#00c8ff) 0deg,transparent 70deg);opacity:.5;animation:welSpin 3s linear infinite;}',
    O + ' .me{position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px;border-radius:50%;background:#fff;box-shadow:0 0 18px #fff;}',
    O + ' .ppl{position:absolute;width:38px;height:38px;margin:-19px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:19px;background:linear-gradient(135deg,var(--wa),var(--wb));opacity:0;transform:scale(.3);animation:welFound 3s ease-out infinite;}',
    '@keyframes welFound{0%,15%{opacity:0;transform:scale(.3);}25%,80%{opacity:1;transform:scale(1);}100%{opacity:0;transform:scale(.8);}}',
    O + ' .chip{position:absolute;padding:6px 10px;border-radius:999px;font-size:12px;font-weight:700;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.2);white-space:nowrap;backdrop-filter:blur(6px);}',
    // 3 · chat que se escribe solo
    O + ' .phone{position:absolute;left:50%;top:50%;width:170px;height:100%;max-height:220px;margin-left:-85px;transform:translateY(-50%);border-radius:24px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);padding:14px 10px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:flex-end;gap:6px;overflow:hidden;}',
    O + ' .bub{max-width:80%;padding:7px 10px;border-radius:14px;font-size:12px;line-height:1.3;opacity:0;transform:translateY(8px) scale(.95);animation:welUp .35s ease forwards;}',
    O + ' .bub.o{align-self:flex-start;background:rgba(255,255,255,.14);border-bottom-left-radius:4px;}',
    O + ' .bub.m{align-self:flex-end;background:linear-gradient(135deg,var(--wa),var(--wb));border-bottom-right-radius:4px;}',
    O + ' .typing{align-self:flex-start;display:flex;gap:4px;padding:9px 11px;border-radius:14px;background:rgba(255,255,255,.14);opacity:0;animation:welUp .3s ease forwards;}',
    O + ' .typing i{width:6px;height:6px;border-radius:50%;background:#fff;opacity:.5;animation:welDot 1s infinite;}',
    O + ' .typing i:nth-child(2){animation-delay:.15s;} ' + O + ' .typing i:nth-child(3){animation-delay:.3s;}',
    '@keyframes welDot{50%{transform:translateY(-4px);opacity:1;}}',
    // 4 · deslizar para responder + ❤️
    O + ' .swipe{animation:welSwipe 3.2s ease-in-out infinite;}',
    '@keyframes welSwipe{0%,20%,70%,100%{transform:none;}35%,55%{transform:translateX(38px);}}',
    O + ' .reply{position:absolute;left:14px;top:50%;font-size:20px;opacity:0;animation:welRep 3.2s ease-in-out infinite;}',
    '@keyframes welRep{0%,25%,65%,100%{opacity:0;}35%,55%{opacity:1;}}',
    O + ' .heart{position:absolute;font-size:30px;opacity:0;animation:welHeart 3.2s ease-out infinite;}',
    '@keyframes welHeart{0%,60%{opacity:0;transform:scale(.2);}72%{opacity:1;transform:scale(1.3);}85%{transform:scale(1);opacity:1;}100%{opacity:0;transform:translateY(-24px);}}',
    // 5 · grupo: avatares que se juntan
    O + ' .av{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:24px;border:2px solid #05060d;background:linear-gradient(135deg,var(--wa),var(--wb));animation:welJoin 3.4s ease-in-out infinite alternate;}',
    '@keyframes welJoin{0%,15%{transform:translate(var(--x),var(--y));}70%,100%{transform:translate(calc(var(--x)*.35),calc(var(--y)*.35));}}',
    // 6 · estados: anillos que giran
    O + ' .ring{position:absolute;width:62px;height:62px;margin:-31px;border-radius:50%;padding:3px;background:conic-gradient(var(--wa),var(--wb),var(--wa));animation:welSpin 4s linear infinite;}',
    O + ' .ring>span{display:flex;width:100%;height:100%;border-radius:50%;background:#0b0d18;border:2px solid #05060d;box-sizing:border-box;align-items:center;justify-content:center;font-size:24px;animation:welSpin 4s linear infinite reverse;}',
    O + ' .ring.seen{background:rgba(255,255,255,.2);animation:none;} ' + O + ' .ring.seen>span{animation:none;}',
    O + ' .newdot{position:absolute;width:12px;height:12px;border-radius:50%;background:#00c8ff;box-shadow:0 0 12px #00c8ff;animation:welPulse 1.4s ease-in-out infinite;}',
    // 7 · sin internet: el mensaje salta
    O + ' .node{position:absolute;top:50%;width:48px;height:76px;margin-top:-38px;border-radius:12px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;font-size:22px;}',
    O + ' .link{position:absolute;top:50%;height:2px;background:repeating-linear-gradient(90deg,rgba(255,255,255,.35) 0 6px,transparent 6px 12px);background-size:12px 2px;animation:welDash .6s linear infinite;}',
    '@keyframes welDash{to{background-position:12px 0;}}',
    O + ' .pkt{position:absolute;top:50%;left:30px;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:#fff;box-shadow:0 0 14px var(--wa),0 0 4px #fff;animation:welHop 2.8s ease-in-out infinite;}',
    '@keyframes welHop{0%{left:30px;transform:none;}40%{left:115px;transform:translateY(-22px);}50%{left:115px;transform:none;}90%,100%{left:200px;transform:translateY(-22px);opacity:1;}}',
    O + ' .via{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);height:28px;width:170px;overflow:hidden;text-align:center;}',
    O + ' .via>div{animation:welVia 8s steps(1) infinite;}',
    O + ' .via span{display:block;height:28px;line-height:28px;font-size:13px;font-weight:700;color:rgba(255,255,255,.85);}',
    '@keyframes welVia{0%{transform:translateY(0);}25%{transform:translateY(-28px);}50%{transform:translateY(-56px);}75%{transform:translateY(-84px);}}',
    // 8 · seguridad: candado con escudo
    O + ' .shield{position:absolute;left:50%;top:50%;width:110px;height:126px;margin:-63px 0 0 -55px;background:linear-gradient(160deg,var(--wa),var(--wb));clip-path:path("M55 0 L110 20 L110 62 C110 98 86 118 55 126 C24 118 0 98 0 62 L0 20 Z");display:flex;align-items:center;justify-content:center;font-size:44px;animation:welBreath 3s ease-in-out infinite;}',
    O + ' .scan{position:absolute;left:50%;top:50%;width:150px;height:150px;margin:-75px;border-radius:50%;border:2px solid var(--wa);opacity:0;animation:welScan 2.4s ease-out infinite;}',
    '@keyframes welScan{0%{transform:scale(.6);opacity:.8;}100%{transform:scale(1.35);opacity:0;}}',
    // 9 · hazla tuya: burbuja que cambia de color
    O + ' .paint{position:absolute;left:50%;top:50%;padding:14px 18px;margin:0;transform:translate(-50%,-50%);border-radius:20px 20px 4px 20px;font-size:15px;font-weight:700;animation:welPaint 6s linear infinite;white-space:nowrap;}',
    '@keyframes welPaint{0%,100%{background:#0ea5e9;}25%{background:#a855f7;}50%{background:#ec4899;}75%{background:#22c55e;}}',
    O + ' .sw{position:absolute;width:26px;height:26px;border-radius:50%;border:2px solid rgba(255,255,255,.7);}',
    // 10 · segundo plano: luna y aviso que llega
    O + ' .moon{position:absolute;right:22px;top:12px;font-size:34px;animation:welBob 3s ease-in-out infinite;}',
    O + ' .notif{position:absolute;left:50%;top:22%;width:190px;margin-left:-95px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.2);backdrop-filter:blur(8px);display:flex;gap:8px;align-items:center;font-size:12px;text-align:left;animation:welDrop 3.4s ease-in-out infinite;}',
    O + ' .notif .ni{flex:0 0 26px;height:26px;border-radius:8px;background:#fff center/80% no-repeat;}',
    '@keyframes welDrop{0%,10%{opacity:0;transform:translateY(-26px);}22%,80%{opacity:1;transform:none;}100%{opacity:0;transform:translateY(-10px);}}',
    O + ' .dark{position:absolute;left:50%;top:50%;width:110px;height:100%;max-height:200px;margin-left:-55px;transform:translateY(-50%);border-radius:22px;background:#000;border:1px solid rgba(255,255,255,.16);}',
    // ——— portada (dueño 28-11): la imagen de la burbuja con meteoritos, el nombre arriba a la izquierda y la frase abajo a la derecha ———
    O + ' .wel-cover{position:absolute;inset:0;background:#000 url("./assets/guia_portada.jpg") 62% 46%/max(132vw,64vh) auto no-repeat;opacity:0;transition:opacity .6s ease;pointer-events:none;}',
    O + '.is-cover .wel-cover{opacity:1;animation:welZoom 14s ease-in-out infinite alternate;}',
    '@keyframes welZoom{to{transform:scale(1.07);}}',
    O + ' .wel-cover::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.55) 0%,rgba(0,0,0,0) 26%,rgba(0,0,0,0) 62%,rgba(0,0,0,.75) 100%);}',
    O + '.is-cover .wel-blob,' + O + '.is-cover .wel-grain,' + O + '.is-cover .wel-kicker,' + O + '.is-cover .wel-scene,' + O + '.is-cover .wel-text{display:none;}',
    O + ' .wel-cv{display:none;flex:1;flex-direction:column;justify-content:space-between;padding:10px 2px 8px;}',
    O + '.is-cover .wel-cv{display:flex;}',
    O + ' .wel-cv-name{font-size:44px;font-weight:900;letter-spacing:-1px;line-height:1;background:linear-gradient(90deg,#fff 10%,#9db8ff 60%,#c4a5ff);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 18px rgba(138,61,255,.55));opacity:0;animation:welUp .7s .15s ease forwards;}',
    O + ' .wel-cv-phrase{align-self:flex-end;text-align:right;font-size:24px;font-weight:800;line-height:1.15;max-width:240px;color:#fff;text-shadow:0 2px 18px rgba(0,0,0,.8);opacity:0;animation:welUp .7s .6s ease forwards;}',
    O + ' .wel-cv-phrase b{background:linear-gradient(90deg,#5fd8ff,#c58bff);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:none;}',
    '@media (prefers-reduced-motion: reduce){' + O + ' *,' + O + ' *::after{animation:none !important;transition:none !important;} ' + O + ' .wel-tip,' + O + ' .bub,' + O + ' .typing,' + O + ' .wel-path span,' + O + ' .wel-path i,' + O + ' .ppl{opacity:1 !important;transform:none !important;}}'
  ].join('\n');
  document.head.appendChild(s);
}

var LOGO = 'background-image:url(&quot;./assets/nexo_logo.png&quot;)';
function _ppl(x, y, e, d) { return '<div class="ppl" style="left:' + x + '%;top:' + y + '%;animation-delay:' + d + 's">' + e + '</div>'; }
function _av(x, y, e, d) { return '<div class="av" style="--x:' + x + 'px;--y:' + y + 'px;animation-delay:' + d + 's">' + e + '</div>'; }
function _ring(x, y, e, seen) { return '<div class="ring' + (seen ? ' seen' : '') + '" style="left:' + x + '%;top:' + y + '%"><span>' + e + '</span></div>'; }

// Escenas (HTML fijo de la propia app, sin datos de nadie → seguro para innerHTML)
var SCENES = {
  hero: function () {
    return '<div class="sc"><div class="glow"></div><div class="orbit"><b>📶</b><b>🛜</b><b>🌐</b><b>📱</b></div><div class="wel-mark" style="' + LOGO + '"></div></div>';
  },
  near: function () {
    return '<div class="sc"><div class="radar"><div class="sweep"></div></div><div class="me"></div>' +
      _ppl(24, 30, '🧑', 0) + _ppl(78, 38, '👩', .9) + _ppl(60, 82, '🧔', 1.8) +
      '<div class="chip" style="right:-8px;bottom:6px">🔗 ' + t('welcome_x_link', 'tu enlace') + '</div></div>';
  },
  chat: function () {
    return '<div class="phone">' +
      '<div class="bub o" style="animation-delay:.2s">' + t('welcome_x_c1', '¿Llegaste? 🙌') + '</div>' +
      '<div class="bub m" style="animation-delay:.9s">' + t('welcome_x_c2', '¡Sí! Te mando la ubicación 📍') + '</div>' +
      '<div class="bub m" style="animation-delay:1.6s">🖼️ 📎 🎙️ 0:07</div>' +
      '<div class="typing" style="animation-delay:2.3s"><i></i><i></i><i></i></div></div>';
  },
  msgs: function () {
    return '<div class="phone" style="justify-content:center">' +
      '<div class="reply">↩️</div>' +
      '<div class="bub o swipe" style="opacity:1;transform:none;animation:welSwipe 3.2s ease-in-out infinite">' + t('welcome_x_m1', '¿Vamos al concierto?') + '</div>' +
      '<div class="bub m" style="animation-delay:.3s">' + t('welcome_x_m2', '¡Obvio! 🎶') + '</div>' +
      '<div class="heart" style="right:20px;top:34%">❤️</div></div>';
  },
  group: function () {
    return '<div class="sc"><div class="glow"></div>' + _av(-62, -34, '🧑', 0) + _av(62, -34, '👩', .2) + _av(-62, 40, '👱', .4) + _av(62, 40, '🧕', .6) + _av(0, -70, '🧔', .8) +
      '<div class="chip" style="left:50%;top:50%;transform:translate(-50%,-50%)">👥 ' + t('welcome_x_g', 'Tu grupo') + '</div></div>';
  },
  status: function () {
    return '<div class="sc">' + _ring(22, 34, '🌅', false) + _ring(52, 22, '🎉', false) + _ring(82, 34, '🐶', true) + _ring(36, 74, '🍕', false) + _ring(68, 74, '✈️', true) +
      '<div class="newdot" style="left:60%;top:8%"></div></div>';
  },
  offline: function () {
    return '<div class="sc">' +
      '<div class="link" style="left:30px;width:85px"></div><div class="link" style="left:115px;width:85px"></div>' +
      '<div class="node" style="left:6px">📱</div><div class="node" style="left:91px">📱</div><div class="node" style="left:176px">📱</div>' +
      '<div class="pkt"></div>' +
      '<div class="chip" style="left:91px;top:8px">🦘 ' + t('welcome_x_hop', 'salto') + '</div>' +
      '<div class="via"><div><span>📶 Bluetooth</span><span>🛜 Wi-Fi Direct</span><span>🦘 ' + t('welcome_x_via3', 'por otro Nexbeat') + '</span><span>🌐 ' + t('welcome_x_via4', 'internet prestado') + '</span></div></div></div>';
  },
  secure: function () {
    return '<div class="sc"><div class="scan"></div><div class="scan" style="animation-delay:1.2s"></div><div class="shield">🔒</div>' +
      '<div class="chip" style="left:-6px;top:14px">👆 ' + t('welcome_x_fp', 'huella') + '</div><div class="chip" style="right:-6px;bottom:20px">🔥 Fénix</div></div>';
  },
  yours: function () {
    return '<div class="sc"><div class="glow"></div><div class="paint">' + t('welcome_x_y', 'Así me gusta 😎') + '</div>' +
      '<div class="sw" style="left:12%;top:16%;background:#0ea5e9"></div><div class="sw" style="right:12%;top:20%;background:#a855f7"></div>' +
      '<div class="sw" style="left:18%;bottom:14%;background:#ec4899"></div><div class="sw" style="right:16%;bottom:12%;background:#22c55e"></div></div>';
  },
  bg: function () {
    return '<div class="sc"><div class="dark"></div><div class="moon">🌙</div>' +
      '<div class="notif"><div class="ni" style="' + LOGO + '"></div><div><b>Nexbeat</b><br>' + t('welcome_x_n', 'Ana: ¿ya saliste? 👀') + '</div></div></div>';
  }
};

// Los pasos: color (dos tonos), escena, «capítulo», título, frase y consejos [icono, texto con <b>].
function _slides() {
  var S = function (k, d) { return t('set_sec_' + k, d); };
  return [
    { cover: true, c: ['#2f7bff', '#8a3dff'], k: '' },
    { c: ['#2f7bff', '#8a3dff'], sc: 'hero', k: t('welcome_k1', 'Hola 👋'),
      title: t('welcome_s1_title', 'Bienvenido a Nexbeat'),
      tag: t('welcome_s1_tag', 'La mensajería que <b>busca todos los caminos</b>.'),
      tips: [['🛤️', t('welcome_s1_t1', 'Bluetooth, Wi-Fi, internet o el puente de otro Nexbeat: <b>si uno falla, usa otro</b>.')],
        ['🔒', t('welcome_s1_t2', 'Todo va <b>cifrado de extremo a extremo</b>: solo tú y quien recibe lo pueden leer.')],
        ['🚇', t('welcome_s1_t3', 'En el metro, en un festival lleno o sin señal: <b>Nexbeat busca por dónde</b>.')]] },
    { c: ['#22d3ee', '#3b82f6'], sc: 'near', k: t('welcome_k2', 'Lo básico'),
      title: t('welcome_s2_title', 'Tu gente, a un toque'),
      tag: t('welcome_s2_tag', 'Agrega a alguien en segundos, esté cerca o lejos.'),
      tips: [['➕', t('welcome_s2_t1', 'Toca el botón <b>+</b> de abajo a la derecha.')],
        ['📡', t('welcome_s2_t2', 'Si está <b>cerca</b> con Nexbeat abierto, aparece sola: tócala y, cuando acepte, ya pueden hablar.')],
        ['🔗', t('welcome_s2_t3', 'Si está <b>lejos</b>, mándale tu <b>enlace</b> (WhatsApp, TikTok…) o agrégala por su <b>Nexbeat ID</b>.')]] },
    { c: ['#a855f7', '#ec4899'], sc: 'chat', k: t('welcome_k2', 'Lo básico'),
      title: t('welcome_s3_title', 'Escribe, manda y llama'),
      tag: t('welcome_s3_tag', 'Todo lo que esperas de un chat, y un poco más.'),
      tips: [['📎', t('welcome_s3_t1', 'El <b>+</b> junto al texto: <b>fotos, vídeos, archivos y tu ubicación</b>.')],
        ['✨', t('welcome_s3_t2', 'En <b>«Más»</b>: contacto, cobro, stickers, juegos y buscar en el chat.')],
        ['🎙️', t('welcome_s3_t3', 'Mantén el <b>micrófono</b> para una nota de voz; desliza a la izquierda para cancelar.')],
        ['📞', t('welcome_s3_t4', 'Arriba a la derecha: <b>llamada y videollamada</b>.')]] },
    { c: ['#f472b6', '#f97316'], sc: 'msgs', k: t('welcome_k3', 'Trucos'),
      title: t('welcome_sm_title', 'Tus mensajes, a tu manera'),
      tag: t('welcome_sm_tag', 'Gestos rápidos para no perder el ritmo.'),
      tips: [['👉', t('welcome_sm_t1', '<b>Desliza</b> un mensaje para responderlo. <b>Dos toques</b> le ponen ❤️.')],
        ['✋', t('welcome_sm_t2', '<b>Mantenlo presionado</b>: reaccionar, editar (24 h), reenviar, seleccionar varios, destacar, fijar o borrar.')],
        ['1️⃣', t('welcome_sm_t3', 'Al revisar una foto o vídeo, el ojo <b>«1»</b> la manda para verse <b>una sola vez</b>.')],
        ['⏳', t('welcome_sm_t4', 'Toca su foto arriba: buscar, destacados, <b>mensajes temporales</b> y silenciar.')]] },
    { c: ['#22c55e', '#06b6d4'], sc: 'group', k: t('welcome_k3', 'Trucos'),
      title: t('welcome_sg_title', 'Grupos'),
      tag: t('welcome_sg_tag', 'La banda completa en un solo chat.'),
      tips: [['⋮', t('welcome_sg_t1', 'Toca los <b>tres puntos (⋮)</b> de un contacto y elige <b>«Crear grupo»</b>.')],
        ['⚙️', t('welcome_sg_t2', 'En el ⋮ del grupo, sus <b>Ajustes</b>: foto, permisos, administradores y agregar personas.')],
        ['📞', t('welcome_sg_t3', 'Desde la cabecera del grupo haces <b>llamadas de grupo</b>.')],
        ['🖼️', t('welcome_sg_t4', 'Mantén presionado el fondo para cambiarlo o compartirlo.')]] },
    { c: ['#f59e0b', '#ec4899'], sc: 'status', k: t('welcome_k3', 'Trucos'),
      title: t('welcome_se_title', 'Estados'),
      tag: t('welcome_se_tag', 'Comparte tu día con quien tú elijas.'),
      tips: [['👈', t('welcome_se_t1', 'Desliza la lista de chats hacia la <b>izquierda</b>.')],
        ['⭕', t('welcome_se_t2', 'Toca un círculo para ver sus estados; un <b>puntito</b> te avisa de los nuevos.')],
        ['📝', t('welcome_se_t3', 'En <b>«Mi estado»</b> publicas texto, foto, audio o vídeo.')],
        ['👀', t('welcome_se_t4', 'En <b>«Mis estados»</b> eliges <b>quién los ve</b>.')]] },
    { c: ['#06b6d4', '#22c55e'], sc: 'offline', k: t('welcome_k4', 'El superpoder'),
      title: t('welcome_sc_title', 'Sin internet, también'),
      tag: t('welcome_sc_tag', 'Aquí es donde Nexbeat brilla: <b>tu mensaje encuentra cómo llegar</b>.'),
      tips: [['🔵', t('welcome_sc_t0', 'El <b>aro</b> de su foto dice cómo le llegas ahora: <b>azul</b>, Bluetooth; <b>cian</b>, Wi-Fi o internet; <b>gris</b>, sin conexión.')],
        ['📍', t('welcome_sc_t1', 'Toca el <b>símbolo junto al nombre</b> del chat: te dice por dónde va.')],
        ['🦘', t('welcome_sc_t2', '<b>Salto</b> por otro Nexbeat o <b>internet prestado</b> de un Nexbeat cercano.') + ' <button type="button" class="wel-mas">' + t('gwp_mas', 'Saber más') + '</button>'],
        ['📦', t('welcome_sc_t3', 'Los archivos grandes van por <b>Wi-Fi Direct</b>, rapidísimo y sin datos.')],
        ['🎯', t('welcome_sc_t4', 'Entre mucha gente: en el menú del chat (toca su foto) puedes <b>buscar a la persona</b>.')]] },
    { c: ['#6366f1', '#a855f7'], sc: 'secure', k: t('welcome_k5', 'Tranquilidad'),
      title: t('welcome_sp_title', 'Tu cuenta, blindada'),
      tag: t('welcome_sp_tag', 'Privada de verdad, y recuperable si pierdes el teléfono.'),
      tips: [['🔒', t('welcome_sp_t1', 'Toca el <b>🔒</b> del inicio de un chat para verificar con <b>QR</b>.')],
        ['👆', t('welcome_sp_t2', '<b>Ajustes → {sec}</b>: bloqueo con huella o PIN.').replace('{sec}', S('sec', 'Seguridad y privacidad'))],
        ['🔥', t('welcome_sp_t3', '<b>Ajustes → {bk}</b>: <b>Fénix</b> recupera tu cuenta si pierdes el teléfono, y «Pasar mi cuenta» la lleva a uno nuevo.').replace('{bk}', S('backup', 'Protección de tu cuenta'))],
        ['🚫', t('welcome_sp_t4', 'Puedes <b>bloquear</b> a alguien desde su chat o su perfil: no se le avisa. Si quieres, lo que te mande se guarda como <b>evidencia</b>.')]] },
    { c: ['#ec4899', '#8b5cf6'], sc: 'yours', k: t('welcome_k6', 'Tu estilo'),
      title: t('welcome_sa_title', 'Hazla tuya'),
      tag: t('welcome_sa_tag', 'Colores, fondos y letra: como a ti te guste.'),
      tips: [['🖼️', t('welcome_sa_t1', 'Mantén presionado un espacio libre (la lista, un chat, Perfil) para cambiar el <b>fondo</b>.')],
        ['🎨', t('welcome_sa_t2', '<b>Ajustes → {look}</b>: color de las burbujas, estilo y letra.').replace('{look}', S('look', 'Apariencia'))],
        ['⚙️', t('welcome_sa_t3', 'La <b>ruedita</b> de arriba abre Ajustes.')]] },
    { c: ['#3b82f6', '#0ea5e9'], sc: 'bg', k: t('welcome_k7', 'Último paso'),
      title: t('welcome_s4_title', 'Que funcione siempre'),
      tag: t('welcome_s4_tag', 'Con sus permisos, Nexbeat queda atento aunque no lo veas.'),
      tips: [['🔋', t('welcome_s4_t1', 'Al empezar te pedimos los permisos para funcionar en <b>segundo plano</b>. Si dejaste alguno para después, está en <b>Ajustes → {notif}</b>.').replace('{notif}', S('notif', 'Notificaciones'))],
        ['🌙', t('welcome_s4_t2', 'Así recibes mensajes y llamadas con la <b>app cerrada</b> o la <b>pantalla apagada</b>.')],
        ['📞', t('welcome_s4_t3', 'Las llamadas que te llegan ocupan <b>toda la pantalla</b>, también con el teléfono bloqueado.')]] }
  ];
}

/**
 * Muestra la bienvenida si hace falta. opts: { force, onDone }.
 *  - force: true → se muestra aunque ya se haya visto (para «ver la guía otra vez» desde Ajustes). No marca el flag.
 *  - onDone(): se llama al cerrar del todo (tras la tarjeta «dónde volver a verla») o si no hacía falta mostrarla.
 */
export function welcomeGuide(opts) {
  opts = opts || {};
  var force = !!opts.force;
  var done = typeof opts.onDone === 'function' ? opts.onDone : function () {};
  if (typeof document === 'undefined') { done(); return; }
  if (!welcomeNeeded(welcomeSeen(), force)) { done(); return; }           // ya vista: paso directo al onDone (p. ej. batería)
  if (document.getElementById('nexo-welcome-overlay')) return;            // ya está en pantalla
  _injectStyles();

  var slides = _slides();
  var i = 0;
  var finished = false;
  var closing = false;

  var el = function (tag, cls, id) { var e = document.createElement(tag); if (cls) e.className = cls; if (id) e.id = id; return e; };
  var overlay = el('div', '', 'nexo-welcome-overlay');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  var b1 = el('div', 'wel-blob b1'), b2 = el('div', 'wel-blob b2');
  overlay.append(el('div', 'wel-cover'), b1, b2, el('div', 'wel-grain'));
  var box = el('div', 'wel-in');
  overlay.appendChild(box);

  var top = el('div', 'wel-top');
  var dots = el('div', 'wel-dots');
  for (var d = 0; d < slides.length; d++) {
    var dot = el('button', 'wel-dot');
    dot.setAttribute('aria-label', (d + 1) + ' / ' + slides.length);
    (function (n) { dot.onclick = function () { go(n); }; })(d);
    dots.appendChild(dot);
  }
  var skip = el('button', 'wel-skip', 'nexo-welcome-skip'); skip.textContent = t('welcome_skip', 'Saltar');
  top.append(dots, skip);
  var kicker = el('div', 'wel-kicker');

  var stage = el('div', 'wel-stage');
  var scene = el('div', 'wel-scene');
  var text = el('div', 'wel-text');
  var title = el('div', 'wel-title');
  var tag = el('div', 'wel-tag');
  var tips = el('ul', 'wel-tips');
  text.append(title, tag, tips);
  tips.addEventListener('click', function (e) { if (e.target && e.target.classList && e.target.classList.contains('wel-mas')) gwHoja(); });
  var cv = el('div', 'wel-cv');
  var cvName = el('div', 'wel-cv-name'); cvName.textContent = t('welcome_cover_name', 'Nexbeat');
  var cvPhrase = el('div', 'wel-cv-phrase'); cvPhrase.innerHTML = t('welcome_cover_phrase', 'Una app, <b>todos los caminos.</b>');
  cv.append(cvName, cvPhrase);
  stage.append(cv, scene, text);

  // dueño 29-11: sin «Atrás/Siguiente»; se pasa tocando o deslizando. Solo en la última queda el botón «¡Empezar!».
  var nav = el('div', 'wel-nav');
  var primary = el('button', 'wel-primary', 'nexo-welcome-start');
  nav.appendChild(primary);
  var hint = el('div', 'wel-hint'); hint.textContent = t('welcome_hint', 'Toca o desliza para avanzar →');
  var fxL = el('div', 'wel-tapfx l'), fxR = el('div', 'wel-tapfx r');
  overlay.append(fxL, fxR);
  box.append(top, kicker, stage, nav, hint);

  function render(dir) {
    var s = slides[i];
    overlay.dataset.lamina = String(i);               // swipe_back.js: desde la segunda, deslizar es la lámina anterior
    overlay.style.setProperty('--wa', s.c[0]);
    overlay.style.setProperty('--wb', s.c[1]);
    b1.style.backgroundColor = s.c[0];
    b2.style.backgroundColor = s.c[1];
    overlay.classList.toggle('is-cover', !!s.cover);
    kicker.textContent = s.cover ? '' : (i + 1) + ' / ' + slides.length + ' · ' + s.k;
    scene.innerHTML = s.cover ? '' : SCENES[s.sc]();     // texto FIJO de la propia app (i18n), sin datos de nadie → seguro
    title.textContent = s.title || '';
    tag.innerHTML = s.tag || '';
    tips.innerHTML = (s.tips || []).map(function (p, n) {
      return '<li class="wel-tip" style="animation-delay:' + (0.12 + n * 0.09).toFixed(2) + 's"><span class="ti">' + p[0] + '</span><span>' + p[1] + '</span></li>';
    }).join('');
    text.scrollTop = 0;
    var kids = dots.children;
    for (var k = 0; k < kids.length; k++) kids[k].className = 'wel-dot' + (k === i ? ' on' : k < i ? ' past' : '');
    var last = i === slides.length - 1;
    primary.textContent = t('welcome_start', '¡Empezar!');
    skip.style.visibility = last ? 'hidden' : '';    // en la última ya no hace falta «Saltar»: el botón grande cierra
    hint.style.visibility = s.cover ? '' : 'hidden';
    nav.classList.toggle('fuera', !last); // F-147: sin botón, su hueco es para los consejos; y si no caben, se encoge la escena (el último salía cortado)
    nav.style.visibility = last ? '' : 'hidden';     // dueño 29-11: el botón solo en la última («¡Empezar!»)
    stage.classList.remove('enter-next', 'enter-prev');
    if (dir) { void stage.offsetWidth; stage.classList.add(dir > 0 ? 'enter-next' : 'enter-prev'); }
  }

  function go(n) {
    if (closing || n < 0 || n >= slides.length || n === i) return;
    var dir = n > i ? 1 : -1;
    i = n;
    render(dir);
  }

  // Antes de cerrarse: la tarjeta que dice dónde volver a verla (dueño 28-11). Cierra con «Entendido».
  function outro() {
    if (closing || finished) return;
    closing = true;
    if (!force) _set(DONE_KEY, '1');                 // vista: no vuelve a salir sola (aunque cierre la app en esta tarjeta)
    var o = el('div', 'wel-outro', 'nexo-welcome-outro');
    var steps = ['⚙️ ' + t('settings_title', 'Ajustes'), t('set_sec_diag', 'Diagnóstico y ayuda'), t('welcome_settings_title', 'Guía de bienvenida')];
    var path = steps.map(function (p, n) {
      return (n ? '<i style="animation-delay:' + (0.25 + n * 0.2 - 0.1).toFixed(2) + 's">▼</i>' : '') +
        '<span' + (n === steps.length - 1 ? ' class="last"' : '') + ' style="animation-delay:' + (0.25 + n * 0.2).toFixed(2) + 's"></span>';
    }).join('');
    o.innerHTML = '<div class="wel-card"><div class="ci">📌</div><div class="ct"></div><div class="cs"></div><div class="wel-path">' + path + '</div>' +
      '<button class="wel-primary" id="nexo-welcome-outro-ok"></button></div>';
    o.querySelector('.ct').textContent = t('welcome_outro_title', '¿La necesitas otra vez?');
    o.querySelector('.cs').textContent = t('welcome_outro_sub', 'Puedes volver a ver esta guía cuando quieras. Está aquí:');
    var sp = o.querySelectorAll('.wel-path span');
    for (var n = 0; n < sp.length; n++) sp[n].textContent = steps[n];
    var ok = o.querySelector('#nexo-welcome-outro-ok');
    ok.textContent = t('welcome_outro_ok', 'Entendido');
    ok.onclick = finish;
    box.style.pointerEvents = 'none';
    overlay.appendChild(o);
    try { ok.focus(); } catch (e) {}
  }

  function finish() {
    if (finished) return;
    finished = true;
    document.removeEventListener('keydown', onKey, true);
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    try { done(); } catch (e) {}
  }

  function onKey(e) {
    if (finished) return;
    if (closing) { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); finish(); } return; }
    if (e.key === 'ArrowRight') go(i + 1);
    else if (e.key === 'ArrowLeft') go(i - 1);
    else if (e.key === 'Escape') outro();
  }

  primary.onclick = function (e) { if (e) e.stopPropagation(); outro(); };
  skip.onclick = function (e) { if (e) e.stopPropagation(); outro(); };
  // TOCAR para pasar (dueño 29-11): el tercio izquierdo = anterior; el centro y la derecha = siguiente (en la última, cerrar).
  // No cuenta si el toque fue en un botón (puntos, «Saltar», «¡Empezar!») ni justo después de deslizar.
  var lastSwipe = 0;
  function flash(fx) { fx.classList.remove('go'); void fx.offsetWidth; fx.classList.add('go'); }
  overlay.addEventListener('click', function (e) {
    if (closing || finished || Date.now() - lastSwipe < 450) return;
    var tg = e.target;
    while (tg && tg !== overlay) { if (tg.tagName === 'BUTTON' || tg.tagName === 'A') return; tg = tg.parentNode; }
    var w = overlay.clientWidth || (typeof window !== 'undefined' && window.innerWidth) || 360;
    if (typeof e.clientX === 'number' && e.clientX < w / 3) { if (i > 0) { flash(fxL); go(i - 1); } }
    else { flash(fxR); if (i < slides.length - 1) go(i + 1); else outro(); }
  });
  document.addEventListener('keydown', onKey, true);

  // deslizar a la izquierda/derecha para avanzar/volver
  var sx = null, sy = 0;
  overlay.addEventListener('touchstart', function (e) { var p = e.touches && e.touches[0]; if (p) { sx = p.clientX; sy = p.clientY; } }, { passive: true });
  overlay.addEventListener('touchend', function (e) {
    if (sx == null) return;
    var p = e.changedTouches && e.changedTouches[0];
    var dx = p ? p.clientX - sx : 0, dy = p ? p.clientY - sy : 0;
    sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) { lastSwipe = Date.now(); go(i + (dx < 0 ? 1 : -1)); }
  }, { passive: true });

  document.body.appendChild(overlay);
  render(0);
}

// UMD / global, como el resto de módulos de UI (y gancho para el simulador)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { welcomeGuide: welcomeGuide, welcomeNeeded: welcomeNeeded, welcomeSeen: welcomeSeen };
} else if (typeof window !== 'undefined') {
  window.NEXO_welcome = welcomeGuide;
  try { window.__nexoWelcomeNeeded = welcomeNeeded; } catch (e) {}
}
