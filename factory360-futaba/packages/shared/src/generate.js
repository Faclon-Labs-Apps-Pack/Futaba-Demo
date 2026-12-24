// Deterministic two-year demo data generator (production, downtime, alarms, orders,
// inspections, rework, weld parameters, wire changes and Digital Logbook history).
// Used by the seed job. Output arrays use the same shapes the services keep in memory.
import { RNG, sum, groupBy } from './util.js';
import { pad, SH, SHS, dateOf, dIdx, shiftOf, dayOfTs, fDT, fDur, createCalendar } from './calendar.js';
import * as M from './master.js';
import { createLogbook, lbSup } from './logbook.js';
const { AREAS, AN, MACH, MI, WL0, PRD, OPS, OPA, INSP, RS, RIDX, STP, DEF, ALC, ACKR, SEASON, LAM, MSL, WPP, WNOM, WLIM, WLEN, mId, lbProducts, RWR, RWA } = M;

export function generate({ now = Date.now() } = {}) {
 const NOW = now, END = dIdx(new Date(now));
 const { DI, DAYS, D } = createCalendar(END);
 let R = RNG(20251217);
 const rnd=(a,b)=>a+R()*(b-a);
 const gauss=()=>{let u=0,v=0;while(!u)u=R();while(!v)v=R();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)};
 const pois=l=>{const L=Math.exp(-l);let k=0,p=1;do{k++;p*=R()}while(p>L);return k-1};
 const wpick=(arr,wf)=>{let t=0;const ws=arr.map((x,i)=>{const w=wf(x,i);t+=w;return w});let r=R()*t;for(let i=0;i<arr.length;i++){r-=ws[i];if(r<=0&&ws[i]>0)return i}return ws.findIndex(w=>w>0)};
 const PROD=[],EVT=[],ORD=[],INS=[],RWK=[],WDY=[],WCH=[],ALM=[],LB=[],LR=[];
 const VS=[[],[],[],[]],IS=[[],[],[],[]],EXC=[[],[],[],[]];
 let STATUS=[],SNAP=[],SNAPT=0,SNAPD=0,SNAPS=0;
function aMod(m,d,t){let f=1;const L=n=>d>END-n;
 if(m.id==='SP-CN02'&&t==='Spindle vibration high'&&L(40))f*=4;
 if(m.id==='PR-MP02'&&t==='Tonnage high warning')f*=2;
 if(m.id==='PR-MP02'&&t==='Double blank detected')f*=1.6;
 if(m.id==='WL-RC03'&&t==='Wire feed motor overcurrent'&&L(35))f*=3;
 if(m.id==='WL-RC03'&&t==='Wire stick detected'&&L(35))f*=2;
 if(m.id==='MM-LT01'&&t==='Leak test pressure decay high'&&L(30))f*=2.5;
 if(m.id==='WL-RC02'&&t==='Current out of band'&&L(30))f*=2.5;
 return f}
function wMod(m,d,rn){let f=1;const L=n=>d>END-n;
 if(m.a==='PR'&&rn==='Die changeover'&&L(40))f*=1.7;
 if(m.id==='PR-MP02'&&/Die (alignment|wear)|Press jam/.test(rn))f*=1.8;
 if(m.id==='SP-CN02'&&rn==='Forming roller wear'&&L(40))f*=3;
 if(m.id==='WL-RC03'&&rn==='Wire feeding failure'&&L(35))f*=2.6;
 if(m.a==='WL'&&rn==='Contact tip replacement'&&L(45))f*=1.7;
 if(m.id==='MM-LT01'&&rn==='Leak test failure'&&L(30))f*=2;
 if(m.id==='PR-HP01'&&d>=D(2025,5,1)&&d<D(2025,8,15)&&/Hydraulic|breakdown/i.test(rn))f*=2.5;
 if(m.id==='SP-CN01'&&rn==='Spindle motor failure'&&d>=D(2026,2,1)&&d<D(2026,3,1))f*=4;
 return f}
function lamMod(m,d){let f=1.08-.14*(d/END);
 if(m.id==='PR-MP02')f*=1.45;
 if(m.id==='PR-HP01'&&d>=D(2025,5,1)&&d<D(2025,8,15))f*=1.6;
 if(m.id==='PR-HP01'&&d>=D(2025,8,15))f*=.8;
 if(m.a==='PR'&&d>END-40)f*=1.25;
 if(m.id==='WL-RC03'&&d>END-35)f*=1.2;
 return f}
function failP(a,mi,d,s){let p={PR:.03,SP:.04,MM:.05,WL:.045,FQ:.022}[a];const m=mi>=0?MACH[mi]:null;
 if(a==='MM'&&d>END-30)p*=1.5;
 if(a==='MM'&&DI[d]&&DI[d].mk===7)p*=1.8;
 if(m&&m.id==='WL-RC02'&&d>END-30)p*=1.6;
 if(a==='WL'&&s===2)p*=1.35;
 if(m&&m.id==='PR-HP01'&&d>=D(2025,5,1)&&d<D(2025,8,15))p*=1.5;
 if(m&&m.id==='SP-CN02'&&d>END-40)p*=1.4;
 if(a==='WL'&&m&&VS[m.i-WL0][d])p*=Math.pow(VS[m.i-WL0][d]/.35,1.2);
 return p}

function gen(){
 // weld process variability per cell per day
 for(let c=0;c<4;c++){let v=.35,ep=0;for(let d=0;d<=END;d++){if(ep>0)ep--;else if(R()<.03)ep=3+Math.floor(R()*6);const b=(ep>0?.22:0)+(c===1&&d>END-30?.13:0);v=.35+.6*(v-.35)+gauss()*.04;VS[c][d]=Math.max(.2,v+b);IS[c][d]=Math.max(2.5,4+gauss()*.5+(ep>0?3:0)+(c===1&&d>END-30?2.6:0));EXC[c][d]=R()<.025?(R()<.5?-1:1):0}}
 // production orders: one per product per working day
 const ordDay={};
 for(const d of DAYS){const dt=DI[d].dt;const k=String(dt.getFullYear()%100)+pad(dt.getMonth()+1)+pad(dt.getDate());
  ordDay[d]=PRD.map((p,pi)=>{const o={i:ORD.length,id:`PO-${k}-${pad(pi+1)}`,p:pi,d,s:pi%3,batch:`LOT-${k}-${p.c.slice(0,3)}-${SH[pi%3]}`,route:p.route.slice(),plan:0,act:0,mach:{},wire:0};ORD.push(o);return o.i})}
 const CAND={};AREAS.forEach(a=>CAND[a.id]=PRD.map((p,i)=>p.route.includes(a.id)?i:-1).filter(i=>i>=0));
 const wcum=[90,160,30,210],wbatch=[1101,1102,1103,1104];let wseq=1200;
 const wacc=new Map();
 for(const d of DAYS){
  const di=DI[d],dt=di.dt,sf=SEASON[dt.getMonth()],wk=Math.floor(d/7);
  const runC=R()<Math.min(1,Math.max(.35,(sf-.85)/.2));
  const firstSat=dt.getDay()===6&&dt.getDate()<=7;
  for(let s=0;s<3;s++){if(s===2&&!runC)continue;if(dateOf(d).getTime()+(SHS[s]+8)*36e5>NOW)continue;
   for(let mi=0;mi<MACH.length;mi++){const m=MACH[mi],A=m.a,rs=RS[A],suf=m.id.slice(3);
    const cands=CAND[A],pi=cands[(mi+s+wk)%cands.length],oi=ordDay[d][pi],o=ORD[oi];
    const pool=OPA[A],op=pool[(s*2+mi+wk)%pool.length];
    const evs=[];const ev=(name,dur,rem)=>{evs.push({r:RIDX[A][name],dur,rem})};
    if(firstSat&&s===0)ev('Planned maintenance',rnd(90,150));
    if(m.id==='PR-HP01'&&d===D(2025,8,15)&&s===0)ev('Planned maintenance',400,'Major overhaul: hydraulic pump and seals replaced');
    if(m.id==='SP-CN01'&&d===D(2026,2,10)&&s===1)ev('Spindle motor failure',360,'Spindle motor burnt; replaced with spare');
    let wc=-1;
    if(A==='WL'){const c=mi-WL0,est=450*60/m.ict*.8*WPP[c];
     const early=R()<.008;
     if(wcum[c]+est>=250||early){ev('Welding wire replacement',rnd(15,25));wc=c;
      const reason=early?(R()<.6?'Wire tangling at drum':'Wire kink / feed issue'):'Drum empty (250 kg)';
      WCH.push({c,d,s,o:oi,op:OPA.WL[(s+wk+c)%OPA.WL.length],prev:'WB-'+wbatch[c],next:'WB-'+(++wseq),kg:Math.round(wcum[c]*10)/10,reason,ts:0});
      wbatch[c]=wseq;wcum[c]=0}}
    const n=pois(LAM[A]*lamMod(m,d));
    for(let k=0;k<n;k++){const ri=wpick(rs,r=>(!r[5]||r[5].includes(suf))?r[1]*wMod(m,d,r[0]):0);let dur=rnd(rs[ri][2],rs[ri][3]);if(m.id==='WL-RC03'&&rs[ri][0]==='Wire feeding failure'&&d>END-35)dur*=1.3;evs.push({r:ri,dur})}
    let tot=sum(evs,'dur');if(tot>430){const k=430/tot;evs.forEach(e=>e.dur*=k)}
    evs.forEach(e=>e.dur=Math.max(2,Math.round(e.dur)));tot=sum(evs,'dur');
    for(let i=evs.length-1;i>0;i--){const j=Math.floor(R()*(i+1));[evs[i],evs[j]]=[evs[j],evs[i]]}
    const gaps=evs.map(()=>R());gaps.push(R());const gs=sum(gaps,g=>g);const free=450-tot;let t=0,pdt=0;
    const pr=PROD.length;
    evs.forEach((e,i)=>{t+=free*gaps[i]/gs;e.st=Math.round(t);t+=e.dur;if(rs[e.r][4]==='Planned')pdt+=e.dur;
     const E={i:EVT.length,m:mi,d,s,r:e.r,st:e.st,dur:e.dur,o:oi,op,pr,rem:e.rem};EVT.push(E);
     if(wc>=0&&rs[e.r][0]==='Welding wire replacement'){const w=WCH[WCH.length-1];w.ts=dateOf(d).getTime()+(SHS[s]*60+e.st)*6e4;w.dt=e.dur}});
    {const t0=dateOf(d).getTime()+SHS[s]*36e5;const mkA=(ts,code,txt,sev,dur,stop,c)=>{const mo=(ts-t0)/6e4;ALM.push({m:mi,d,s,ts,h:Math.floor((SHS[s]*60+mo)/60)%24,c,code,txt,sev,ack:Math.round(rnd(ACKR[sev][0],ACKR[sev][1])),dur:Math.max(1,Math.round(dur)),stop,act:0})};
     evs.forEach(e=>{if(rs[e.r][4]==='Breakdown')mkA(t0+e.st*6e4,A+'-A9'+pad(e.r+1),'Machine stop: '+rs[e.r][0],'Critical',e.dur,1,-1)});
     const cat=ALC[A],na=pois(2.2*lamMod(m,d));
     for(let k=0;k<na;k++){const ai=wpick(cat,x=>x[3]*aMod(m,d,x[1]));const a=cat[ai];mkA(t0+rnd(0,450)*6e4,a[0],a[1],a[2],rnd(a[4][0],a[4][1]),0,ai)}
     if(R()<.004){const ai=wpick(cat,x=>x[2]==='Warning'||x[2]==='Minor'?x[3]:0),a=cat[ai],b=rnd(0,390),n2=8+Math.floor(R()*8);for(let k=0;k<n2;k++)mkA(t0+(b+rnd(0,55))*6e4,a[0],a[1],a[2],rnd(a[4][0],a[4][1]),0,ai)}}
    const opt=450-tot;
    let slow=.05+m.sb+[0,.015,.035][s]+gauss()*.012;
    if(m.id==='SP-CN02'&&d>END-40)slow+=.17*(d-(END-40))/40;
    if(m.id==='PR-HP01'&&d>=D(2025,5,1)&&d<D(2025,8,15))slow+=.08;
    const ms=pois(opt/60*MSL[A]*(m.id==='SP-CN02'&&d>END-40?1.6:1));
    const effop=Math.max(0,opt-ms*1.3),act=Math.floor(effop*60/(m.ict*(1+slow))+R());
    const plan=Math.round(450*60/m.ict*.85);
    let rr=m.rej*[1,1.05,1.18][s]*Math.exp(gauss()*.25);
    if(A==='WL'&&s===2)rr*=1.15;
    if(A==='MM'&&di.mk===7)rr*=2;
    if(A==='MM'&&d>END-30)rr*=m.id==='MM-LT01'?1.5:1.2;
    if(m.id==='WL-RC02'&&d>END-30)rr*=1.45;
    if(m.id==='PR-HP01'&&d>=D(2025,5,1)&&d<D(2025,8,15))rr*=1.4;
    if(m.id==='SP-CN02'&&d>END-40)rr*=1.35;
    if(A==='WL')rr*=Math.pow(VS[mi-WL0][d]/.35,1.2);
    if(R()<.01)rr*=3;
    const rej=Math.min(act,Math.floor(act*rr+R())),rw=Math.floor(rej*rnd(.45,.7)+R());
    PROD.push({i:pr,d,s,m:mi,o:oi,op,pt:450,dt:tot,pdt,opt,ict:m.ict,ct:act?opt*60/act:0,plan,act,good:act-rej,rej,rw,ms});
    (o.mach[A]||(o.mach[A]=[])).includes(mi)||o.mach[A].push(mi);
    if(A===o.route[o.route.length-2]){o.plan+=plan;o.act+=act-rej}
    if(A==='WL'){const c=mi-WL0,kg=act*WPP[c]*(1+gauss()*.03);wcum[c]+=kg;o.wire+=kg;
     const key=c*10000+d;let w=wacc.get(key);if(!w)wacc.set(key,w={c,d,act:0,rej:0,opt:0,pt:0,ctw:0,kg:0});w.act+=act;w.rej+=rej;w.opt+=opt;w.pt+=450;w.ctw+=opt*60;w.kg+=kg}
   }}}
 // weld daily records
 for(const w of wacc.values()){const c=w.c,d=w.d,Isd=IS[c][d],Vsd=VS[c][d],x=EXC[c][d];
  const wsd=.15+(c===2&&d>END-35?.1:0)+(Vsd-.35)*.2;
  const I=WNOM.I[c]+gauss()*2.2+x*rnd(11,16)*(R()<.6?1:0),V=WNOM.V[c]+gauss()*.25+(x&&R()<.5?x*rnd(1.25,1.8):0),W=WNOM.W[c]+gauss()*.12-(c===2&&d>END-35?.25:0)+(x&&R()<.4?x*rnd(.55,.8):0);
  const arc=w.act*WLEN[c]/(10.5*1000)/3600*1000/1000*1; // hours (weld length / travel speed)
  const arcH=w.act*(WLEN[c]/10.5)/3600;const p=w.act;
  WDY.push({c,d,act:w.act,rej:w.rej,opt:w.opt/60,pt:w.pt/60,arc:arcH,I,Isd,V,Vsd,W,wsd,ts:10.5+gauss()*.3,gas:16+gauss()*.4,gp:2.6+gauss()*.08,tt:58+arcH/(w.opt/60)*28+gauss()*2,servo:52+gauss()*4+c*2,ct:w.act?w.ctw/w.act:0,ctm:w.act?w.ctw/w.act/60:0,kg:w.kg,kwh:I*V*arcH/1000,
   devI:pois(p*.3*Math.pow(Isd/4,2)+(Math.abs(I-WNOM.I[c])>WNOM.I[c]*WLIM.I?4:0)),devV:pois(p*.3*Math.pow(Vsd/.35,2)+(Math.abs(V-WNOM.V[c])>WNOM.V[c]*WLIM.V?4:0)),devW:pois(p*.25*Math.pow(wsd/.15,2)),arcInt:pois(p*.2*Vsd/.35*(c===2&&d>END-35?1.8:1)),spat:pois(p*.35*(Vsd/.35)*(Isd/4))})}
 WDY.sort((a,b)=>a.d-b.d||a.c-b.c);
 // inspections and rework (own random stream so history stays stable day to day)
 {const L=PROD[PROD.length-1];SNAPD=L.d;SNAPS=L.s;SNAPT=dateOf(SNAPD).getTime()+(SHS[SNAPS]*60+450)*6e4}
 R=RNG(90210);
 for(const o of ORD){let t=dateOf(o.d).getTime()+(SHS[o.s]+rnd(2,5))*36e5;
  for(let k=0;k<o.route.length;k++){if(t>NOW)break;const r=genStage(o,k,t);if(!r.ok)break;t=r.t+rnd(2,6)*36e5}}
 // a few open rework items at the end of the dataset (for the rework entry workflow)
 let seeded=0;for(let i=ORD.length-1;i>=0&&seeded<6&&i>ORD.length-250;i--){const o=ORD[i];const L=INS.filter(x=>x.o===o.i);if(!L.length||RWK.some(r=>r.o===o.i))continue;const last=L[L.length-1];if(last.res!=='PASS'||last.att!==1)continue;
  const a=last.a,df=DEF[a][Math.floor(R()*DEF[a].length)];last.res='FAIL';last.def=df[0];last.fp=df[1];const ra=df[4]||a;const rm=ra===a&&last.m>=0?last.m:MACH.find(m=>m.a===ra).i;const kind=seeded%3;
  const rec={id:RWK.length+1,defId:'DEF-'+pad(last.id,6),o:o.i,k:last.k,a,insId:last.id,def:df[0],m:last.m,rm,act:kind?df[3]:'',emp:kind?OPS[OPA[ra][seeded%OPA[ra].length]]:'',st:kind?NOW-(kind===1?40:130)*6e4:0,en:kind===2?NOW-55*6e4:0,dur:kind===2?75:0,res:'',reInsp:'',status:['Rework Required','In Progress','Awaiting Re-inspection'][kind],rep:false,d:END,rem:kind===2?`${df[3]} completed on ${mId(rm)}`:''};RWK.push(rec);seeded++}
  // machine status snapshot at the end of the latest completed shift
 const SD={'WL-RC03':['down','Robot servo alarm',85],'MM-MF01':['down','Hydraulic pressure failure',140],'SP-CN01':['idle','Workpiece loading delay',35],'PR-HP02':['idle','Material shortage',50],'SP-CN03':['off','Planned maintenance',180],'PR-MP02':['warn','Tonnage high warning',18],'SP-CN02':['warn','Spindle vibration high',25],'MM-LT01':['warn','Leak test pressure decay high',12]};
 MACH.forEach((m,mi)=>{const r=PROD.find(x=>x.d===SNAPD&&x.s===SNAPS&&x.m===mi);const sd=SD[m.id];
  if(sd&&sd[0]!=='warn'&&r){const dur=sd[2],ri=RIDX[m.a][sd[1]];
   for(let i=EVT.length-1;i>=0&&EVT[i].d>=SNAPD;i--){const e=EVT[i];if(e.pr===r.i&&e.st+e.dur>450-dur){r.dt-=e.dur;if(RS[m.a][e.r][4]==='Planned')r.pdt-=e.dur;EVT.splice(i,1)}}
   const old=r.opt;EVT.push({i:EVT.length,m:mi,d:SNAPD,s:SNAPS,r:ri,st:450-dur,dur,o:r.o,op:r.op,pr:r.i,rem:sd[0]==='down'?'Open at snapshot · maintenance attending':sd[0]==='off'?'Planned maintenance in progress':'Open at snapshot · waiting'});
   r.dt+=dur;if(RS[m.a][ri][4]==='Planned')r.pdt+=dur;r.opt=450-r.dt;r.act=Math.max(0,Math.round(r.act*r.opt/(old||1)));r.rej=Math.min(r.rej,r.act);r.rw=Math.min(r.rw,r.rej);r.good=r.act-r.rej;r.ct=r.act?r.opt*60/r.act:0;
   if(sd[0]==='down'){const ts=SNAPT-dur*6e4;ALM.push({m:mi,d:SNAPD,s:SNAPS,ts,h:new Date(ts).getHours(),c:-1,code:m.a+'-A9'+pad(ri+1),txt:'Machine stop: '+sd[1],sev:'Critical',ack:95,dur,stop:1,act:1})}
   SNAP[mi]={st:sd[0],min:dur,why:sd[1]}}
  else if(sd){const ai=ALC[m.a].findIndex(x=>x[1]===sd[1]),a=ALC[m.a][ai],ts=SNAPT-sd[2]*6e4;ALM.push({m:mi,d:SNAPD,s:SNAPS,ts,h:new Date(ts).getHours(),c:ai,code:a[0],txt:a[1],sev:a[2],ack:0,dur:sd[2],stop:0,act:1});SNAP[mi]={st:'warn',min:sd[2],why:sd[1]}}
  else{const ev=r?EVT.filter(e=>e.pr===r.i):[];const lastEnd=ev.length?Math.max(...ev.map(e=>e.st+e.dur)):0;SNAP[mi]={st:'run',min:450-lastEnd+(lastEnd?0:240),why:''}}});
 STATUS=SNAP.map(x=>x.st);
}
function inspFor(ts){const s=shiftOf(ts);return INSP[s*2+(R()<.5?0:1)]}
function pickMach(o,a){if(a==='FQ')return -1;const l=o.mach[a];return l&&l.length?l[Math.floor(R()*l.length)]:MACH.filter(m=>m.a===a)[0].i}
function addIns(o,k,mi,ts,res,def,fp,att){const a=o.route[k];const x={id:INS.length+1,o:o.i,k,a,m:mi,ts,d:dayOfTs(ts),s:shiftOf(ts),insp:inspFor(ts),res,def,fp,att,appr:ts>NOW-3*864e5?'Pending':'Approved'};INS.push(x);return x}
function genStage(o,k,t){const a=o.route[k],mi=pickMach(o,a),d=dayOfTs(t);
 const fail=R()<failP(a,mi,Math.min(d,END),shiftOf(t));
 if(!fail){addIns(o,k,mi,t,'PASS','',-1,1);return{ok:true,t}}
 const dl=DEF[a];const di=wpick(dl,x=>x[2]*(a==='MM'&&x[0]==='Leak'&&d>END-30?2.2:1)*(a==='WL'&&x[0]==='Bead width deviation'&&mi===MI['WL-RC02'].i&&d>END-30?2:1));
 const df=dl[di];const ins=addIns(o,k,mi,t,'FAIL',df[0],df[1],1);
 const ra=df[4]||a;let prevIns=ins;
 for(let rep=0;rep<2;rep++){
  const rm=ra===a&&mi>=0?mi:MACH.filter(m=>m.a===ra)[Math.floor(R()*MACH.filter(m=>m.a===ra).length)].i;
  const emp=OPS[OPA[ra][Math.floor(R()*OPA[ra].length)]];
  const st=prevIns.ts+rnd(15,90)*6e4,dur=Math.round(rnd(15,120)),en=st+dur*6e4,rt=en+rnd(10,40)*6e4;
  const rec={id:RWK.length+1,defId:'DEF-'+pad(ins.id,6),o:o.i,k,a,insId:prevIns.id,def:df[0],m:mi,rm,act:df[3],emp,st,en,dur,res:'',reInsp:'',status:'',rep:rep>0,d:dayOfTs(st),rem:''};
  RWK.push(rec);
  if(st>NOW){rec.status='Rework Required';rec.st=0;rec.en=0;rec.dur=0;rec.emp='';return{ok:false,open:true}}
  if(en>NOW){rec.status='In Progress';rec.en=0;rec.dur=0;return{ok:false,open:true}}
  if(rt>NOW){rec.status='Awaiting Re-inspection';return{ok:false,open:true}}
  const pass=R()<(rep?.8:.9);
  const ri=addIns(o,k,mi,rt,pass?'PASS':'FAIL',pass?'':df[0],pass?-1:df[1],rep+2);
  rec.res=pass?'PASS':'FAIL';rec.reInsp=ri.insp;rec.rem=`${df[3]} done on ${mId(rm)}; ${df[0].toLowerCase()} ${pass?'rectified':'not fully rectified'}`;
  if(pass){rec.status='Accepted';return{ok:true,t:rt}}
  rec.status=rep?'Scrapped':'Re-rework';prevIns=ri}
 return{ok:false,scrap:true}}


 const LBX=createLogbook({LB,LR,getEnd:()=>END});
 const {lbReasonFor,lbNew,lbSubmit,lbRework,lbAssign,lbRStart,lbRDone,lbHold,lbHoldRelease,lbClose,lbVal}=LBX;
function genLB(){const r=RNG(4242),rn=(a,b)=>a+r()*(b-a),pk=a=>a[Math.floor(r()*a.length)];
 const om=new Map();ORD.forEach(o=>om.set(o.d*10+o.p,o));const ser={};
 const pf=(m,p,d)=>{let f=d===SNAPD?.06:.017;const L=n=>d>END-n;if(m.id==='MM-LT01'&&/Leak|decay/.test(p.n)&&L(30))f*=5;if(m.id==='SP-CN02'&&/diameter|Roundness|Wall/i.test(p.n)&&L(40))f*=4;if(m.id==='WL-RC02'&&/current|bead/i.test(p.n)&&L(30))f*=4;if(m.id==='PR-MP02'&&/Burr|Flatness/.test(p.n))f*=3;if(m.id==='WL-RC03'&&/Wire feed/.test(p.n))f*=3;return f};
 for(const d of DAYS.filter(x=>x>END-90&&x<=SNAPD)){const n=d===SNAPD?16:6+Math.floor(r()*5);
  for(let k=0;k<n;k++){const m=pk(MACH),ps=lbProducts(m);if(!ps.length)continue;const p=pk(ps),pi=PRD.indexOf(p);const o=om.get(d*10+pi);const b=o?o.batch:`LOT-${p.c}`;ser[b]=(ser[b]||0)+1;
   const op=OPS[pk(OPA[m.a])];let t=d===SNAPD?SNAPT-rn(8,170)*6e4:dateOf(d).getTime()+(SHS[Math.floor(r()*3)]+rn(.3,6))*36e5;if(t>SNAPT)t=SNAPT-rn(1,5)*36e5;
   const x=lbNew(op,m.i,p.c,`${b}-S${pad(ser[b],3)}`,t,0);
   let guard=0;
   while(x.cur<x.stages.length&&guard++<12){t+=rn(6,22)*6e4;if(t>SNAPT)break;const S=x.stages[x.cur];const re=S.st==='reinspect';const lastBad=re?S.att.filter(a=>!a.pass).pop():null;
    const vals=S.ps.map((pp,i)=>lbVal(pp,re?(lastBad&&lastBad.ok[i]===false&&r()<.15):r()<pf(m,pp,d),r));
    if(lbSubmit(x,vals,t,re?pk(INSP):op))continue;
    let rw=null;const cyc=LR.filter(z=>z.qi===x.id&&z.stage===x.cur).length;
    if(cyc>=3){x.stages[x.cur].st='scrap';x.status='Scrapped';x.hist.push({ts:t,k:'scrap',t:'Third rework cycle failed – part scrapped'});break}
    if(!re&&r()<(d===SNAPD?.3:.12)){t+=rn(1,4)*6e4;lbHold(x,pk(['Borderline value – needs supervisor decision','Possible gauge error','Repeat defect on this machine']),op,t);t+=rn(30,180)*6e4;if(t>SNAPT)break;const ch=r();rw=lbHoldRelease(x,ch<.7?'rework':ch<.85?'concession':'scrap',lbSup,ch<.7?'':ch<.85?'Within customer-agreed deviation (CDR-'+pad(Math.floor(r()*900+100),3)+')':'Defect not recoverable',t);if(!rw)continue}
    else{t+=rn(1,5)*6e4;rw=lbRework(x,t,op)}
    t+=rn(5,30)*6e4;if(t>SNAPT)break;lbAssign(rw,lbReasonFor(rw),OPS[pk(OPA[m.a])],pk([lbSup,'Shift supervisor']),t);
    t+=rn(5,40)*6e4;if(t>SNAPT)break;lbRStart(rw,t);
    t+=rn(12,95)*6e4;if(t>SNAPT)break;lbRDone(rw,pk(RWA[m.a]),t)}
   if(x.status==='Final PASS'){t+=rn(2,10)*6e4;if(t<SNAPT)lbClose(x,op,t)}}}
}

 gen(); genLB();
 return { meta:{ end:END, now:NOW, snapT:SNAPT, snapD:SNAPD, snapS:SNAPS }, PROD, EVT, ORD, INS, RWK, WDY, WCH, ALM, SNAP, LB, LR };
}
