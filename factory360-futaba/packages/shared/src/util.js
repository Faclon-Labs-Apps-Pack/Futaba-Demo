export function RNG(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
export const sum=(a,k)=>a.reduce((s,x)=>s+(typeof k==='function'?k(x):x[k]),0);
export const groupBy=(arr,fn)=>{const m=new Map();for(const x of arr){const k=fn(x);let g=m.get(k);if(!g)m.set(k,g=[]);g.push(x)}return m};
export const pearson=(x,y)=>{const n=x.length;if(n<3)return 0;const mx=sum(x,v=>v)/n,my=sum(y,v=>v)/n;let a=0,b=0,c=0;for(let i=0;i<n;i++){const dx=x[i]-mx,dy=y[i]-my;a+=dx*dy;b+=dx*dx;c+=dy*dy}return b&&c?a/Math.sqrt(b*c):0};
export const pctCh=(c,p)=>p?((c-p)/p*100):0;
export const chWord=(v,up='increased',dn='decreased')=>`${v>=0?up:dn} by ${Math.abs(v).toFixed(0)}%`;
export const fN=n=>Math.round(n).toLocaleString('en-IN');
export const f1=n=>(isFinite(n)?n:0).toFixed(1);
