// Calendar helpers. Day index 0 = 1 Jan 2025 (plant local time; set TZ for servers).
export const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export const SH=['A','B','C'],SHS=[6,14,22];
export const pad=(n,l=2)=>String(n).padStart(l,'0');
export const DAY0=new Date(2025,0,1);
export const dateOf=d=>new Date(2025,0,1+d);
export const dIdx=dt=>Math.round((new Date(dt.getFullYear(),dt.getMonth(),dt.getDate())-DAY0)/864e5);
export const ymd=dt=>dt.getFullYear()+'-'+pad(dt.getMonth()+1)+'-'+pad(dt.getDate());
export const HOL=new Set(['2026-12-25','2027-01-26','2025-01-26','2025-03-14','2025-08-15','2025-10-20','2025-10-21','2025-10-22','2026-01-26','2026-03-04','2026-08-15','2026-11-09','2026-11-10']);
export const shiftOf=ms=>{const h=new Date(ms).getHours();return h>=6&&h<14?0:h>=14&&h<22?1:2};
export const dayOfTs=ms=>{const t=new Date(ms);if(t.getHours()<6)t.setDate(t.getDate()-1);return dIdx(t)};
export const fDT=ms=>{const t=new Date(ms);return pad(t.getDate())+' '+MON[t.getMonth()]+' '+String(t.getFullYear()).slice(2)+', '+pad(t.getHours())+':'+pad(t.getMinutes())};
export const fDur=m=>{m=Math.round(m);return m>=60?Math.floor(m/60)+' h '+pad(m%60)+' min':m+' min'};
export const fCT=s=>(s/60).toFixed(1)+' min';
export function createCalendar(END){
  const DI=[],DAYS=[];
  for(let d=0;d<=END;d++){const dt=dateOf(d);const w=dt.getDay()!==0&&!HOL.has(ymd(dt));DI[d]={dt,mk:(dt.getFullYear()-2025)*12+dt.getMonth(),w};if(w)DAYS.push(d)}
  const ML=[];for(let i=0;i<=DI[END].mk;i++)ML.push(MON[i%12]+' '+(25+Math.floor(i/12)));
  const fD=d=>{const t=DI[d]?DI[d].dt:dateOf(d);return pad(t.getDate())+' '+MON[t.getMonth()]+' '+t.getFullYear()};
  const D=(y,m,dd)=>dIdx(new Date(y,m,dd));
  return {END,DI,DAYS,ML,fD,D};
}
