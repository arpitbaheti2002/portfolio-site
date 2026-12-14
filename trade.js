'use strict';
/* One suggested trade, weighed across a month of signals, the Nifty, your cash and tax.
   - Buy only a stock that has read Buy on most of the last 20 trading days, is beating the Nifty
     over 3 months, and isn't stretched after a spike. Size it to your cash, at most a tenth of your worth.
   - Never sell just because a holding reads Sell. Suggest a switch only when your cash can't buy
     the best stock, the holding has read Sell for most of a month, and the new stock is clearly stronger.
   - Otherwise: no action. */
window.suggestTrade=(function(){
const DAYS=20,MIN_BUY_DAYS=12,MIN_SELL_DAYS=12,MAX_SHARE=.10,MAX_JUMP=.05,MAX_STRETCH=.08,MAX_RSI=70,MIN_GAP=6,ST_RATE=.20,MIN_BUY=5000;
const rsi14=c=>{const n=14;if(c.length<=n+1)return null;let g=0,l=0;for(let i=1;i<=n;i++){const d=c[i]-c[i-1];if(d>0)g+=d;else l-=d}g/=n;l/=n;
 for(let i=n+1;i<c.length;i++){const d=c[i]-c[i-1];g=(g*(n-1)+Math.max(d,0))/n;l=(l*(n-1)+Math.max(-d,0))/n}return l===0?100:100-100/(1+g/l)};
const cut=(p,m)=>{const q={};for(const k of ['d','o','h','l','c','v'])if(Array.isArray(p[k]))q[k]=p[k].slice(0,m);return q};
const pc=x=>(x>=0?'+':'−')+Math.abs(x*100).toFixed(1)+'%';
const at=(ix,date)=>{if(!ix||!ix.d)return null;let i=ix.d.length-1;while(i>=0&&ix.d[i]>date)i--;return i>=0?+ix.c[i]:null};

/* A month of verdicts and the market context for one stock. */
function profile(p,ix){
 const c=(p.c||[]).map(Number),n=c.length;if(n<80)return null;
 const hist=[];for(let k=0;k<DAYS;k++){const a=window.analyse(cut(p,n-k));if(a.none)break;hist.push(a)}
 if(hist.length<DAYS)return null;
 const t=hist[0],last=c[n-1],e20=t.e20[n-1];
 const r3=n>63?last/c[n-64]-1:null,i0=at(ix,p.d[n-1]),i3=n>63?at(ix,p.d[n-64]):null,ir3=i0&&i3?i0/i3-1:null;
 const avg=hist.reduce((a,h)=>a+h.score,0)/DAYS;
 return{today:t,last,avg,buyDays:hist.filter(h=>h.sig==='Buy').length,sellDays:hist.filter(h=>h.sig==='Sell').length,
  jump:last/c[n-2]-1,stretch:e20?last/e20-1:0,rsi:rsi14(c),r3,ir3,rs:r3!=null&&ir3!=null?r3-ir3:null,
  conv:avg+(r3!=null&&ir3!=null?Math.max(-2,Math.min(2,(r3-ir3)*10)):0)}
}

/* First reason a stock isn't a buy today, in plain words, or '' when it is one. */
function notYet(f,cap,held){
 if(f.today.sig!=='Buy')return `reads ${f.today.sig} today`;
 if(f.buyDays<MIN_BUY_DAYS)return `has read Buy on only ${f.buyDays} of the last ${DAYS} trading days, so the signal is too new`;
 if(f.jump>=MAX_JUMP)return `jumped ${pc(f.jump)} today; better to let it settle first`;
 if(f.stretch>MAX_STRETCH)return `is ${pc(f.stretch)} above its 1-month average, so you'd be buying high`;
 if(f.rsi!=null&&f.rsi>MAX_RSI)return `has run up too fast lately`;
 if(f.rs!=null&&f.rs<=0)return `did worse than the Nifty over the last 3 months`;
 if(held+f.last>cap)return `is already about a tenth of your portfolio`;
 return '';
}

function taxNote(h,endDate,dOf){
 let st=0,lt=0,soon=null;const end=dOf(endDate);
 for(const l of h.lots){const d=dOf(l.date);d.setFullYear(d.getFullYear()+1);d.setDate(d.getDate()+1);const g=(h.last-l.price)*l.qty;
  if(end>=d)lt+=g;else{st+=g;const w=(d-end)/864e5;if(g>0&&w<=45&&(!soon||d<soon.d))soon={d,w}}}
 return{st,lt,soon}
}

window.tradeProfile=profile;
return function({H,W,cash,index,lastDate,dOf,fmt,exclude=[]}){
 cash=Math.max(0,+cash||0);
 const worth=H.reduce((a,h)=>a+(h.value??h.cost),0)+cash,cap=worth*MAX_SHARE;
 const heldVal=s=>{const h=H.find(x=>x.sym===s);return h&&h.value!=null?h.value:0};
 const seen=new Set(),C=[];
 for(const s of [...W.filter(w=>!w.held),...H]){if(seen.has(s.sym)||s.last==null||exclude.includes(s.sym))continue;seen.add(s.sym);
  const f=s.p&&profile(s.p,index);if(f)C.push({sym:s.sym,f,isHeld:H.includes(s),auto:!!s.auto,why:notYet(f,cap,heldVal(s.sym))})}
 const ok=C.filter(x=>!x.why).sort((a,b)=>b.f.conv-a.f.conv),best=ok[0];
 const near=C.filter(x=>x.why&&x.f.today.sig==='Buy').sort((a,b)=>b.f.conv-a.f.conv).slice(0,2);
 const considered=near.map(x=>`${x.sym} ${x.why}.`);
 const bestLines=b=>{const f=b.f,L=[`It has read Buy on ${f.buyDays} of the last ${DAYS} trading days, so this isn't a one-day signal.`];
  if(f.rs!=null)L.push(`It's ${f.r3>=0?'up':'down'} ${Math.abs(f.r3*100).toFixed(1)}% over 3 months, while the Nifty moved ${pc(f.ir3)}.`);
  L.push(`It's ${Math.abs(f.stretch*100).toFixed(1)}% ${f.stretch>=0?'above':'below'} its 1-month average, so you're not buying after a spike.`);
  if(b.isHeld)L.push('You already hold it; this adds to that holding.');else if(b.auto)L.push('The daily scan picked it.');return L};
 const weak=H.map(h=>({h,f:h.p&&profile(h.p,index)})).filter(x=>x.f&&x.f.today.sig==='Sell'&&x.f.sellDays>=MIN_SELL_DAYS&&x.h.last!=null).sort((a,b)=>a.f.avg-b.f.avg);
 const holdNote=covered=>{const s=H.filter(h=>h.an&&h.an.sig==='Sell').map(h=>h.sym),it=s.length>1?'them':'it';
  return !s.length?'':covered?`${s.join(' and ')} read${s.length>1?'':'s'} Sell, but your cash covers this buy, so there's no reason to sell ${it}.`
   :`${s.join(' and ')} read${s.length>1?'':'s'} Sell, but there's no clearly better stock to move into, so holding ${it} is fine unless you need the cash.`};

 if(best){
  const room=Math.min(cash,cap-heldVal(best.sym)),q=Math.floor(room/best.f.last);
  if(q>=1&&q*best.f.last>=Math.min(MIN_BUY,cap))return{kind:'Buy',buy:{sym:best.sym,qty:q,price:best.f.last},title:`Buy ${q} ${best.sym}`,amount:q*best.f.last,
   lines:[...bestLines(best),`It uses ${fmt(q*best.f.last)} of your ${fmt(cash)} cash, keeping this stock to at most a tenth of your total worth.`],
   considered,note:holdNote(true)};
  // Not enough cash: consider switching out of the weakest holding.
  const w=weak.find(x=>x.h.sym!==best.sym&&best.f.conv-x.f.avg>=MIN_GAP);
  if(w){const t=taxNote(w.h,lastDate(w.h.sym),dOf),proceeds=w.h.qty*w.h.last;
   if(t.soon)return{kind:'None',title:'No action today',amount:0,lines:[`${best.sym} looks stronger than ${w.h.sym}, but part of ${w.h.sym} turns long-term in ${Math.ceil(t.soon.w)} days. Switching now would tax that gain at 20% instead of 12.5%, so it's worth waiting.`],considered,note:''};
   const q2=Math.floor(Math.min(cash+proceeds,cap)/best.f.last);
   if(q2>=1){const tax=[];if(Math.round(t.st))tax.push(t.st>0?`a short-term gain of ${fmt(t.st)} (about ${fmt(t.st*ST_RATE)} tax)`:`a short-term loss of ${fmt(-t.st)}`);
    if(Math.round(t.lt))tax.push(t.lt>0?`a long-term gain of ${fmt(t.lt)}`:`a long-term loss of ${fmt(-t.lt)}`);
    return{kind:'Switch',buy:{sym:best.sym,qty:q2,price:best.f.last},sell:{sym:w.h.sym,qty:w.h.qty,price:w.h.last},title:`Sell ${w.h.qty} ${w.h.sym}, buy ${q2} ${best.sym}`,amount:q2*best.f.last,
     lines:[`Your cash alone is too little for ${best.sym}, so this moves money from your weakest holding into a clearly stronger stock.`,
      `${w.h.sym} has read Sell on ${w.f.sellDays} of the last ${DAYS} trading days.`,...bestLines(best),
      tax.length?`Selling ${w.h.sym} books ${tax.join(' and ')}.`:'',
      cash+proceeds-q2*best.f.last>=1?`About ${fmt(cash+proceeds-q2*best.f.last)} is left over as cash, since one stock is kept to a tenth of your worth.`:''].filter(Boolean),considered,note:''}}}
  return{kind:'None',title:'No action today',amount:0,lines:[`${best.sym} is the strongest stock to buy, but your cash is too little for a worthwhile buy, and none of your holdings is weak enough to be worth switching out of.`],considered,note:holdNote()};
 }
 return{kind:'None',title:'No action today',amount:0,
  lines:[C.length?'No stock has read Buy steadily over the past month while also beating the Nifty without a recent spike. Waiting is the better move.':'There isn\'t enough price history yet to judge any stock.'],
  considered,note:holdNote()};
};
})();
