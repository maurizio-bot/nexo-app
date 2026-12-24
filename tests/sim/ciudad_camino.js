// F-130: con el mapa y la semilla de ciudad.js --escenario=caminata (sin app ni radio): qué parte de los mensajes tuvo un encuentro directo, un
// camino completo en algún momento, o llegaría dejando copia a quien se cruza. Uso: node ciudad_camino.js <n> <semilla> [j = --juntos]
const fs=require('fs'),path=require('path');
const [,,n,seed,juntos]=process.argv;
let src=fs.readFileSync(path.join(__dirname,'ciudad.js'),'utf8');
src=src.slice(0,src.indexOf('// ---------- red, alcance')>0?src.search(/\nasync function boot\(/):0);
src=src.replace(/^process\.on[^\n]*$/mg,'').replace(/^const \{ (JSDOM|Radio|NostrRelay)[^\n]*$/mg,'').replace(/^class DL[^\n]*$/m,'').replace(/^const radio = [^\n]*$/m,'').replace(/^const LOGW = [^\n]*$/m,'const LOGW={write(){}};');
process.argv=['node','c','x','--escenario=caminata','--n='+n,'--seed='+seed].concat(juntos==='j'?['--juntos']:[]);
const f=new Function('require','__dirname','process',src+`
let FINALE=false;makeProfiles();makePlans();makeActions();
const DT=1,T=ACT_S,adjAt=[];const on={};
for(let t=0;t<T;t+=DT){const P=phones.map(p=>posAt(p,t));const g=phones.map(()=>[]);
 for(let a=0;a<N;a++)for(let b=a+1;b<N;b++){const d=Math.hypot(P[a].x-P[b].x,P[a].y-P[b].y),k=a*1000+b;if(on[k]?d<=BT_SUELTA:d<=BT_RANGE){on[k]=(on[k]||0)+1;}else on[k]=0;g[a][b]=g[b][a]=on[k];}
 adjAt.push(g);}
return {phones,N,T,adjAt,BOLA,AMIGOS,JUNTOS};`);
const m=f(require,__dirname,process);
const {phones,N,T,adjAt,BOLA,AMIGOS,JUNTOS}=m;
// saltos mínimos entre a y b usando solo enlaces con >= est segundos de vida
function bfs(t,a,est){const D=Array(N).fill(-1);D[a]=0;const q=[a];while(q.length){const x=q.shift();for(let y=0;y<N;y++)if(D[y]<0&&adjAt[t][x][y]>est){D[y]=D[x]+1;q.push(y);}}return D;}
const EST=[0,3,8];const memo={};const dist=(t,a,e)=>memo[t+'|'+a+'|'+e]||(memo[t+'|'+a+'|'+e]=bfs(t,a,EST[e]));
let tot=0,epi=0;const comp=EST.map(()=>[0,0,0,0]),yaDirecto=[0,0];let duraciones=[];const primeras=[];
phones.forEach(p=>p.acts.forEach(a=>{const grp=Math.floor(p.i/BOLA)*BOLA;let c=[];for(let j=grp;j<Math.min(N,grp+BOLA);j++)if(j!==p.i&&(!JUNTOS||(Math.floor(j/AMIGOS)===Math.floor(p.i/AMIGOS))===(a.r[3]<0.5)))c.push(j);
 const b=c[Math.floor(a.r[0]*c.length)%c.length];if(b==null)return;tot++;const t0=Math.floor(a.t);
 // reparto epidémico
 let L=new Set([p.i]),ok=false;for(let t=t0;t<T&&!ok;t++){let ch=true;while(ch){ch=false;L.forEach(x=>{for(let y=0;y<N;y++)if(adjAt[t][x][y]&&!L.has(y)){L.add(y);ch=true;}});}ok=L.has(b);}
 if(ok)epi++;
 EST.forEach((e,i)=>{let dir=false,cam=false,dur=0,first=null,h4=false;for(let t=t0;t<T;t++){const d=dist(t,p.i,i)[b];if(d===1)dir=true;if(d>0){cam=true;dur++;if(first==null)first=t-t0;if(d<=4)h4=true;}}
  if(dir)comp[i][0]++;if(cam)comp[i][1]++;if(h4)comp[i][2]++;if(dur>=20)comp[i][3]++;if(i===1&&cam)primeras.push(first);});
}));
const pc=x=>Math.round(1000*x/tot)/10;primeras.sort((a,b)=>a-b);
console.log(JSON.stringify({n:N,seed,juntos:!!JUNTOS,mensajes:tot,copia_a_quien_se_cruza:pc(epi),por_edad_del_enlace:EST.map((e,i)=>({s:e,directo:pc(comp[i][0]),camino_completo:pc(comp[i][1]),hasta4:pc(comp[i][2]),dura20s:pc(comp[i][3])})),espera_mediana:primeras[primeras.length>>1],p75:primeras[Math.floor(primeras.length*.75)]}));
