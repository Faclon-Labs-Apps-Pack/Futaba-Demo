// Digital Logbook workflow engine (inspection stages, rework, hold, reinspection).
// Shared by the seed generator and the logbook-service so both follow identical rules.
import { MACH, RWR, lbStages, lbStagesCfg, lbOk, lbSpec, lbDec } from './master.js';
import { pad, dayOfTs, shiftOf, fDur } from './calendar.js';
export const lbSup='Meera Iyer';
export const lbOpen=['In progress','Stage failed','Rework','Awaiting reinspection','On hold','Final PASS'];
export function createLogbook({LB,LR,getLimits=()=>null,getEnd}){
function lbReasonFor(r){const a=MACH[r.m].a,f=(r.fp[0]||{}).n||'';const L=RWR[a];const k=[[/leak|decay/i,/leak/i],[/burr/i,/burr/i],[/flat/i,/flat/i],[/thick/i,/thick/i],[/diameter|OD|blank d/i,/diameter|length|dimension|blank/i],[/round|oval/i,/oval/i],[/current|voltage|wire|speed|force|tonnage|pressure/i,/parameter|tonnage/i],[/bead/i,/bead/i],[/throat/i,/throat/i],[/gap/i,/gap/i],[/angle/i,/angle/i],[/length|position|alignment/i,/length|dimension|alignment/i],[/torque/i,/torque/i],[/visual|surface|spatter/i,/surface|spatter|dent|seam/i]];for(const [a1,b1] of k){if(a1.test(f)){const x=L.find(y=>b1.test(y));if(x)return x}}return L[0]}
function lbNew(op,mi,pc,pid,ts,u){const m=MACH[mi];const st=(u?lbStagesCfg(m,pc,getLimits(m.id,pc)):lbStages(m,pc)).map((s,i)=>({n:s.n,ps:s.ps,st:i?'pending':'active',att:[],ts:0}));
 const x={id:u?'QI-U'+(Date.now().toString(36)+Math.floor(Math.random()*36**2).toString(36)).toUpperCase().slice(-7):'QI-'+pad(LB.length+1,5),pid,pc,m:mi,op,ts,d:Math.min(getEnd(),dayOfTs(ts)),s:shiftOf(ts),stages:st,cur:0,status:'In progress',hist:[{ts,k:'qi',t:`Quality entry started by ${op} on ${m.n}`}],u};LB.push(x);return x}
function lbSubmit(x,vals,now,by){const S=x.stages[x.cur];const oks=S.ps.map((p,i)=>lbOk(p,vals[i]));const pass=oks.every(o=>o!==false);const re=S.st==='reinspect';
 S.att.push({ts:now,vals,ok:oks,pass,re,by});
 const rw=re?LR.filter(r=>r.qi===x.id&&r.stage===x.cur).pop():null;
 if(rw){rw.reRes=pass?'PASS':'FAIL';rw.reTs=now;rw.reBy=by;rw.status=pass?'Reinspected – PASS':'Reinspected – FAIL';rw.u=x.u}
 const lab=`${re?'Reinspection':'Inspection'} · Stage ${x.cur+1} ${S.n}`;
 if(pass){S.st='pass';S.ts=now;x.hist.push({ts:now,k:re?'re':'qi',t:`${lab}: PASS`});x.cur++;
  if(x.cur>=x.stages.length){x.status='Final PASS';x.hist.push({ts:now,k:'qi',t:'All inspection stages passed – Final quality PASS'})}else{x.stages[x.cur].st='active';x.status='In progress'}}
 else{S.st='fail';S.ts=now;x.status='Stage failed';x.hist.push({ts:now,k:re?'re':'qi',t:`${lab}: FAIL – ${S.ps.filter((p,i)=>oks[i]===false).map(p=>p.n).join(', ')}`})}
 return pass}
function lbRework(x,now,by){const S=x.stages[x.cur],a=S.att[S.att.length-1];const fp=S.ps.map((p,i)=>a.ok[i]===false?{n:p.n,val:a.vals[i],spec:lbSpec(p),lo:p.lo,hi:p.hi,u:p.u||'',att:p.att}:null).filter(Boolean);
 const cyc=LR.filter(r=>r.qi===x.id&&r.stage===x.cur).length+1;
 const r={id:x.u?'RW-U'+(Date.now().toString(36)+Math.floor(Math.random()*36**2).toString(36)).toUpperCase().slice(-7):'RW-'+pad(LR.length+1,5),qi:x.id,pid:x.pid,pc:x.pc,m:x.m,stage:x.cur,sn:S.n,fp,cycle:cyc,status:'Awaiting assignment',reason:'',op:'',asBy:'',asTs:0,st:0,en:0,dur:0,action:'',reRes:'',reTs:0,reBy:'',ts:now,d:Math.min(getEnd(),dayOfTs(now)),by,u:x.u};
 LR.push(r);S.st='rework';x.status='Rework';x.hist.push({ts:now,k:'rw',t:`Rework ${r.id} initiated by ${by} (cycle ${cyc})`});return r}
function lbAssign(r,reason,op,by,now){const x=LB.find(z=>z.id===r.qi);r.reason=reason;r.op=op;r.asBy=by;r.asTs=now;r.status='Assigned';x.hist.push({ts:now,k:'rw',t:`${r.id} assigned to ${op} by ${by} · reason: ${reason}`})}
function lbRStart(r,now){const x=LB.find(z=>z.id===r.qi);r.st=now;r.status='In progress';x.hist.push({ts:now,k:'rw',t:`${r.id} rework started by ${r.op}`})}
function lbRDone(r,action,now){const x=LB.find(z=>z.id===r.qi);r.en=now;r.dur=Math.max(1,Math.round((now-r.st)/6e4));r.action=action;r.status='Completed';x.stages[r.stage].st='reinspect';x.status='Awaiting reinspection';x.hist.push({ts:now,k:'rw',t:`${r.id} rework completed in ${fDur(r.dur)} · ${action}`})}
function lbHold(x,why,by,now){const S=x.stages[x.cur];S.st='hold';x.status='On hold';x.hold={ts:now,by,why};x.hist.push({ts:now,k:'hold',t:`Marked for quality review / hold by ${by}${why?' – '+why:''}`})}
function lbHoldRelease(x,act,by,rem,now){const S=x.stages[x.cur];x.hold.rel={ts:now,by,act,rem};
 if(act==='rework'){S.st='fail';x.hist.push({ts:now,k:'hold',t:`Quality review by ${by}: send to rework${rem?' – '+rem:''}`});return lbRework(x,now,by)}
 if(act==='concession'){S.st='pass';S.ts=now;S.conc=rem;x.hist.push({ts:now,k:'hold',t:`Quality review by ${by}: released on concession – ${rem}`});x.cur++;if(x.cur>=x.stages.length){x.status='Final PASS'}else{x.stages[x.cur].st='active';x.status='In progress'}return null}
 S.st='scrap';x.status='Scrapped';x.hist.push({ts:now,k:'scrap',t:`Quality review by ${by}: rejected and scrapped${rem?' – '+rem:''}`});return null}
function lbClose(x,by,now){x.status='Passed – closed';x.closed=now;x.hist.push({ts:now,k:'close',t:`Inspection closed by ${by}`})}
function lbVal(p,bad,r){if(p.att)return bad?'NG':'OK';let v;if(p.lo!=null&&p.hi!=null){const h=(p.hi-p.lo)/2,c=(p.hi+p.lo)/2;v=bad?(r()<.5?p.hi+h*(.08+r()*.5):p.lo-h*(.08+r()*.5)):c+(r()*2-1)*h*.75}else v=bad?p.hi*(1.06+r()*.5):p.hi*(.15+r()*.7);return+v.toFixed(lbDec(p))}

 return {lbReasonFor,lbNew,lbSubmit,lbRework,lbAssign,lbRStart,lbRDone,lbHold,lbHoldRelease,lbClose,lbVal};
}
