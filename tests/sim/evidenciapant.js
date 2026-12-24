// F-91: la pantalla de «Guardar como evidencia» en un navegador de verdad, a 360x640: la casilla de la hoja de bloquear y su aviso caben, el
// botón de Ajustes está siempre, la lista y la evidencia se ven enteras con sus botones a la vista, y el archivo exportado se comprueba solo.
// Deja capturas en EVID_CAPS (si se da). Imprime EVIDENCIAPANT {json}. Uso: node evidenciapant.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.join(path.resolve(process.argv[2]), 'dist');
const out = process.env.EVID_CAPS || fs.mkdtempSync(path.join(os.tmpdir(), 'evid-')); fs.mkdirSync(out, { recursive: true });
(async()=>{ const b=await PW.chromium.launch(); const radio=new Radio();
 const o={readsContentFallback:true,retain:['onPayloadReceived'],closeOnNoService:true,pace:[5,5],ioDelay:10,asymmetric:true};
 const nA=new NativePhone('Ana','AA:AA:AA:AA:AA:01',{...o}),nB=new NativePhone('Bruno','BB:BB:BB:BB:BB:02',{...o}); for(const n of [nA,nB]){radio.add(n);n.load();}
 const logs=[]; const A=(await bootPhone(b,'A',nA,dist,{phone:true,logs,seedName:'Ana',lang:'es'})).page, B=(await bootPhone(b,'B',nB,dist,{phone:true,logs,seedName:'Bruno',lang:'es'})).page;
 const r = { prueba: 'evidenciapant' }, saluda = (p) => p.evaluate(() => { const n = document.querySelector('#nx-navidad button'); if (n) n.click(); });
 await A.setViewportSize({ width: 360, height: 640 }); await sleep(2500); for (const p of [A, B]) await saluda(p);
 await sleep(1000); const cabe = (l) => A.evaluate((l) => l.every((q) => { const e = document.querySelector(q); if (!e) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.left >= -1 && b.right <= innerWidth + 1 && b.top >= -1 && b.bottom <= innerHeight + 1 && e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + Math.min(b.height / 2, 12))); }), l);
 const shot=(n)=>A.screenshot({path:path.join(out,n+'.png')});
 await B.evaluate(()=>bleInterface.togglePanel());
 for(let i=0;i<200;i++){ const k=await B.evaluate(()=>{const r=[...document.querySelectorAll('#ble-new-device > div')].find(d=>/Ana/.test(d.textContent)&&d.querySelector('button')); if(r){r.querySelector('button').click();return 1;} if(!bleInterface.isScanning)document.getElementById('ble-scan-btn').click(); return 0;}); if(k)break; await sleep(150);} await sleep(3000); await B.evaluate(()=>bleInterface.togglePanel());
 const id=(p)=>p.evaluate(()=>bleInterface.localNexoId.toLowerCase()); const idA=await id(A),idB=await id(B);
 await A.evaluate((x)=>bleInterface.openChat(x),idB); await B.evaluate((x)=>bleInterface.openChat(x),idA); await sleep(1500);
 const di=(t)=>B.evaluate((t)=>{const i=document.getElementById('message-input');i.value=t;i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('send-btn').click();},t);
 await di('Hola'); await sleep(3000);
 await A.evaluate(()=>document.querySelector('#chat-contact-name').click()); await sleep(600); await A.evaluate(()=>document.querySelector('.nx-panel .nx-info-opt.chat-block').click()); await sleep(600); await shot('1_bloquear');
 await A.evaluate(()=>document.querySelector('#nx-evid-on').click()); await sleep(300); await shot('2_bloquear_marcada');
 r.hoja = await cabe(['#nexo-block-menu .nx-chat-sheet-body', '#nx-evid-on', '#nx-evid-note', '#nexo-block-menu .chat-block', '#nexo-block-menu .mm-cancel']); await A.evaluate(()=>document.querySelector('#nexo-block-menu .chat-block').click()); await sleep(800);
 await di('¿Por qué no me contestas?'); await sleep(900); await di('Sé dónde trabajas. Voy a ir a buscarte y no me vas a volver a ignorar.'); await sleep(5000);
 await A.evaluate(()=>{const c=document.getElementById('nexo-profile-btn');c&&c.click();}); await sleep(600); await A.evaluate(()=>document.getElementById('nexo-open-settings').click()); await sleep(800); await A.evaluate(()=>document.querySelector('.nx-set-row[data-sec="sec"]').click()); await sleep(500);
 await A.evaluate(()=>document.getElementById('nexo-evid-btn').scrollIntoView({block:'center'})); await sleep(300); await shot('3_ajustes'); r.ajustes = await cabe(['#nexo-evid-btn']);
 await A.evaluate(()=>document.getElementById('nexo-evid-btn').click()); await sleep(900); await shot('4_lista'); await A.evaluate(()=>document.querySelector('.nx-evid-de').click()); await sleep(900); await shot('5_evidencia'); r.evidencia = await cabe(['#nexo-evid .nx-chat-sheet-body', '#nx-evid-export', '#nx-evid-del', '#nx-evid-x', '#nexo-evid .nx-sheet-title', '.nx-evid-txt']);
 A.on('dialog',d=>d.accept()); await A.evaluate(()=>document.getElementById('nx-evid-export').click()); await sleep(1500);
 const g=(nA.gallery||[])[0]; if(g){fs.writeFileSync(out+'/export.html',Buffer.from(g.base64,'base64')); const p=await b.newPage({viewport:{width:393,height:852},deviceScaleFactor:2}); await p.goto('file://'+out+'/export.html'); await sleep(800); r.exportado = await p.evaluate(()=>document.getElementById('res').dataset.r); const hoy = new Date(); r.fecha = await p.evaluate((f) => document.querySelector('.m .h').textContent.indexOf(f) >= 0, hoy.getDate() + '/' + (hoy.getMonth() + 1) + '/'); await p.screenshot({path:out+'/6_exportado.png'});}
 await b.close(); const ok = r.hoja && r.ajustes && r.evidencia && r.exportado === 'ok' && r.fecha; r.resultado = ok ? 'OK' : 'FALLO'; console.log('EVIDENCIAPANT ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch(e=>{console.error(e);process.exit(1);});
