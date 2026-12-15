'use strict';
{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const GH='https://api.github.com',CK='pf-github';
let conn=null,P=null,sha=null,M=null,editId=null,saving=Promise.resolve(),loadedAt=0;

/* label stacked table cells on phones */
new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document.body,{childList:true,subtree:true});

const pad=n=>String(n).padStart(2,'0');
const isoOf=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const dOf=s=>{const [y,m,d]=String(s).split('-').map(Number);return new Date(y,m-1,d)};
const today=()=>isoOf(new Date());
const inr=(n,dp=0)=>(n<0?'−':'')+'₹'+Math.abs(n).toLocaleString('en-IN',{maximumFractionDigits:dp,minimumFractionDigits:dp});
const num=(n,dp=0)=>Number(n).toLocaleString('en-IN',{maximumFractionDigits:dp,minimumFractionDigits:dp});
const pct=n=>(Math.abs(n)<.05?'':n>0?'+':'−')+Math.abs(n).toFixed(1)+'%';
const fdate=s=>dOf(s).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
const norm=s=>String(s||'').trim().toUpperCase().replace(/^(NSE|BSE):/,'').replace(/\.NS$/,'');
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);

/* ---------- GitHub ---------- */
const b64e=s=>{const b=new TextEncoder().encode(s);let o='';for(let i=0;i<b.length;i+=8192)o+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(o)};
const b64d=s=>new TextDecoder().decode(Uint8Array.from(atob(String(s).replace(/\s/g,'')),c=>c.charCodeAt(0)));
async function gh(path,opt={}){
 const r=await fetch(`${GH}/repos/${encodeURIComponent(conn.owner)}/${encodeURIComponent(conn.repo)}${path}`,{method:opt.method||'GET',body:opt.body,cache:'no-store',referrerPolicy:'no-referrer',
  headers:{Authorization:'Bearer '+conn.token,Accept:opt.accept||'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(opt.body?{'Content-Type':'application/json'}:{})}});
 if(!r.ok){let m='';try{m=(await r.json()).message||''}catch(e){}const e=new Error(m||('HTTP '+r.status));e.status=r.status;throw e}
 return r}
const why=e=>e.status===401?'GitHub turned the token down. It may be wrong or expired.':e.status===404?'GitHub can\'t find that repo with this token. Check the name and that the token covers it.':e.status===403?'This token doesn\'t have permission for that.':(e.message||'Network error');
async function loadPortfolio(){
 try{const j=await (await gh('/contents/portfolio.json')).json();P=JSON.parse(b64d(j.content));sha=j.sha}
 catch(e){if(e.status!==404)throw e;await gh('');P={cash:0,lots:[],watch:[],settings:{}};sha=null}
 P.lots=P.lots||[];P.watch=Array.isArray(P.watch)?P.watch:[];P.bonds=Array.isArray(P.bonds)?P.bonds:[];
}
async function loadMarket(){
 try{M=await (await gh('/contents/data/market.json',{accept:'application/vnd.github.raw+json'})).json();loadedAt=Date.now()}
 catch(e){if(e.status===404)M={stocks:{}};else throw e}
}
async function loadAll(){
 setSync('Loading…');
 try{await loadPortfolio();await loadMarket();syncLine()}
 catch(e){P=null;M=null;setSync('Couldn\'t load your data: '+why(e))}
 render();
}
function syncLine(){
 const up=M&&M.updated?new Date(M.updated):null;
 setSync(up?`Prices last updated ${up.toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}. They refresh every weekday morning from the last finished day.`:'No prices yet. They arrive with the next daily update.');
}
/* Lots, cash, sales, the watchlist and the plan are changed here; anything else in the file is kept. */
function save(mut,msg,after){
 saving=saving.then(async()=>{
  const next=JSON.parse(JSON.stringify(P));mut(next);
  const body={message:msg,content:b64e(JSON.stringify(next,null,2)+'\n')};if(sha)body.sha=sha;
  const j=await (await gh('/contents/portfolio.json',{method:'PUT',body:JSON.stringify(body)})).json();
  sha=j.content.sha;P=next;render();if(after)after();return true;
 }).catch(async e=>{
  if(e.status===409||e.status===422){toast('Your data changed somewhere else. I reloaded it, so try that again.');await loadAll()}
  else toast('That didn\'t save: '+why(e));return false});
 return saving;
}
let pending=null;
function expectPrice(sym){const s=M&&M.stocks&&M.stocks[sym];if(s&&s.c&&s.c.length)return'';clearTimeout(pending);
 pending=setTimeout(async()=>{try{await loadMarket();syncLine();render()}catch(e){}},240000);return' Its price arrives in a few minutes.'}

/* ---------- the plan ----------
   Most of the money in a Nifty 50 ETF (the core), the rest in your own stocks. You hear from the plan only when
   there's something worth doing: idle cash to put in (in monthly parts), a split far off target, tax to save
   before 31 March, or a stock whose price has broken down for months. You place every trade yourself. */
const PLAN_DEFAULT={core:'NIFTYBEES',coreTarget:50,band:10,reserve:0,cap:10,months:3,deploy:null};
const ST_RATE=.20,LT_RATE=.125,LT_FREE=125000,MIN_ACT=1000;
const plan=()=>({...PLAN_DEFAULT,...(P&&P.plan||{})});

function stock(sym){return M&&M.stocks&&M.stocks[sym]}
function lastDate(sym){const s=stock(sym);return s&&Array.isArray(s.d)&&s.d.length?s.d[s.d.length-1]:null}
function lastPrice(sym){const s=stock(sym);return s&&Array.isArray(s.c)&&s.c.length?+s.c[s.c.length-1]:null}
function ixAt(d){const x=M&&M.index;if(!x||!Array.isArray(x.d)||!x.d.length||d<x.d[0])return null;let lo=0,hi=x.d.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(x.d[m]<=d)lo=m;else hi=m-1}return +x.c[lo]}
function ixNow(){const x=M&&M.index;return x&&Array.isArray(x.c)&&x.c.length?+x.c[x.c.length-1]:null}
const qn=q=>num(q,Number.isInteger(+q)?0:4);
const sp=x=>x==null?'':(x>=0?'+':'−')+Math.abs(x*100).toFixed(1)+'%';
const monthName=d=>d.toLocaleDateString('en-IN',{month:'long',year:'numeric'});
/* Long-term once held for more than 12 months. */
const ltFrom=date=>{const d=dOf(date);d.setFullYear(d.getFullYear()+1);d.setDate(d.getDate()+1);return d};
const isLT=(buy,sell)=>dOf(sell)>=ltFrom(buy);
function fyStart(){const n=new Date();return `${n.getMonth()>=3?n.getFullYear():n.getFullYear()-1}-04-01`}

/* A stock whose price has broken down for months: well off its high, under its 10-month average
   for 3 months, and far behind the Nifty over a year. Prices can't say why, so this asks for a look, not a sale. */
function breakdown(sym){
 const p=stock(sym);if(!p||!Array.isArray(p.c)||p.c.length<263)return null;
 const c=p.c.map(Number),n=c.length,last=c[n-1],hi=Math.max(...c.slice(n-250));
 const sma=i=>{let s=0;for(let k=i-199;k<=i;k++)s+=c[k];return s/200};
 for(let i=n-63;i<n;i++)if(c[i]>=sma(i))return null;
 const dd=last/hi-1;if(dd>-.30)return null;
 const a=ixAt(p.d[n-250]),b=ixAt(p.d[n-1]);if(!a||!b)return null;
 const r=last/c[n-250]-1,ir=b/a-1;if(r-ir>-.25)return null;
 return{dd,r,ir}}

function holdingsOf(){
 const g={},core=norm(plan().core);
 for(const l of P.lots){if(!l||!l.id)continue;const s=norm(l.sym);(g[s]??={sym:s,lots:[]}).lots.push({...l,qty:+l.qty,price:+l.price})}
 return Object.values(g).map(h=>{h.lots.sort((a,b)=>a.date<b.date?-1:1);h.qty=h.lots.reduce((a,l)=>a+l.qty,0);h.cost=h.lots.reduce((a,l)=>a+l.qty*l.price,0);h.avg=h.qty?h.cost/h.qty:0;
  h.last=lastPrice(h.sym);h.value=h.last!=null?h.qty*h.last:null;h.pl=h.value!=null?h.value-h.cost:null;h.isCore=h.sym===core;h.news=(stock(h.sym)||{}).news||[];
  h.lots.forEach(l=>{l.gain=h.last!=null?(h.last-l.price)*l.qty:null;l.lt=isLT(l.date,today())});return h}).sort((a,b)=>(b.value??b.cost)-(a.value??a.cost))}

/* Bonds are held to maturity: they pay interest every year and the face value back at the end.
   No live price comes for them, so their value is the last price you entered. */
function bondsOf(){const t=dOf(today());
 return (P.bonds||[]).filter(b=>b&&b.id).map(b=>{const qty=+b.qty,face=+b.face||1000,price=+b.price,mark=+b.mark||price;
  return{...b,qty,face,price,mark,cost:qty*price,value:qty*mark,gain:qty*(mark-price),interest:qty*face*(+b.coupon||0)/100,back:qty*face,days:b.maturity?Math.round((dOf(b.maturity)-t)/864e5):null}})
  .sort((a,b)=>(a.maturity||'9')<(b.maturity||'9')?-1:1)}

/* The same money in the Nifty: each buy puts the same amount in on the same day, each sale takes the same amount out. */
function vsNifty(H){const now=ixNow();if(!now)return null;let units=0,val=0,sales=0;
 for(const h of H){h.nifty=0;let ok=true;for(const l of h.lots){const n=ixAt(l.date);if(!n){ok=false;break}h.nifty+=l.qty*l.price/n*now}
  if(!ok){h.nifty=null;continue}units+=h.nifty/now;val+=h.value??h.cost}
 for(const x of Array.isArray(P.sold)?P.sold:[]){const a=ixAt(x.buyDate),b=ixAt(x.sellDate);if(!a||!b)continue;units+=x.qty*x.buyPrice/a-x.qty*x.sellPrice/b;sales++}
 return{shadow:units*now,val,sales}}

/* A down day for the Nifty 50: it fell 1% or more on the last day, or sits 3% or more below its 20-day high. */
function niftyDip(){const x=M&&M.index;if(!x||!Array.isArray(x.c)||x.c.length<21)return null;const c=x.c.map(Number),n=c.length,day=c[n-1]/c[n-2]-1,hi=Math.max(...c.slice(n-20)),off=c[n-1]/hi-1;
 if(day<=-.01)return{text:`The Nifty 50 fell ${Math.abs(day*100).toFixed(1)}% on ${fdate(x.d[n-1])}.`};
 if(off<=-.03)return{text:`The Nifty 50 is ${Math.abs(off*100).toFixed(1)}% below its high of the last 20 trading days.`};return null}

/* Everything the plan has to say today. */
function review(H){
 const PL=plan(),core=norm(PL.core),cash=Math.max(0,+P.cash||0),coreH=H.filter(h=>h.isCore),satH=H.filter(h=>!h.isCore);
 const coreVal=coreH.reduce((a,h)=>a+(h.value??h.cost),0),satVal=satH.reduce((a,h)=>a+(h.value??h.cost),0),worth=coreVal+satVal+cash;
 const B=bondsOf(),bondVal=B.reduce((a,b)=>a+b.value,0),total=worth+bondVal;
 const R={PL,core,cash,coreVal,satVal,worth,B,bondVal,total,acts:[],notes:[],flags:{}};if(!worth)return R;
 const idle=Math.max(0,cash-(+PL.reserve||0)),price=lastPrice(core),now=new Date(),thisMonth=isoOf(now).slice(0,8)+'01';
 const satTarget=(100-PL.coreTarget)/100,satPct=satVal/worth,corePct=coreVal/worth;

 // 1. Idle cash goes into the core, spread over PL.months monthly parts from when the plan started.
 const room=Math.max(0,PL.coreTarget/100*worth-coreVal);
 if(idle>=MIN_ACT&&room>=MIN_ACT){
  const from=PL.deploy&&PL.deploy.from?dOf(PL.deploy.from):now,mi=Math.max(0,(now.getFullYear()-from.getFullYear())*12+now.getMonth()-from.getMonth());
  const left=Math.max(1,PL.months-mi),inThis=coreH.reduce((a,h)=>a+h.lots.filter(l=>l.date>=thisMonth).reduce((b,l)=>b+l.qty*l.price,0),0);
  const part=Math.min(room,idle,(idle+inThis)/left-inThis);
  const next=new Date(now.getFullYear(),now.getMonth()+1,1);
  if(part>=Math.max(MIN_ACT,price||0)){const q=price?Math.floor(part/price):null;
   R.acts.push({kind:'Buy',title:`Put ${inr(part)} into ${core} this month`+(q?`, about ${num(q)} units at ${inr(price,2)}`:''),
    lines:[left>1?`This is part ${PL.months-left+1} of ${PL.months}: your ${inr(idle)} of idle cash goes into the index over ${PL.months} months, so one bad month doesn't decide your price.`:`This puts the rest of your idle cash to work.`,
     `${core} is an ETF that tracks the Nifty 50. Buy it on your broker like a stock, then add it here with "Paid from cash" ticked.`,
     price?'':`Its price arrives with the next daily update.`].filter(Boolean),when:`Any day in ${monthName(now)}`})}
  else{
   // This month's part is in. On a down day for the Nifty, bring forward half of the next part, at most once a week.
   const nextPart=left>1?idle/(left-1):idle,dip=niftyDip(),recent=coreH.some(h=>h.lots.some(l=>dOf(l.date)>new Date(now.getTime()-7*864e5)));
   const chunk=Math.min(room,idle,Math.max(MIN_ACT,nextPart/2));
   if(dip&&!recent&&chunk>=Math.max(MIN_ACT,price||0)){const q=price?Math.floor(chunk/price):null;
    R.acts.push({kind:'Buy',title:`Buy ${inr(chunk)} of ${core} today`+(q?`, about ${num(q)} units at ${inr(price,2)}`:''),
     lines:[dip.text+` That's a cheaper entry, so this brings forward half of next month's part.`,
      `Add it here with "Paid from cash" ticked. Next month's part shrinks by the same amount.`],when:'Today'})}
   else if(left>1)R.notes.push(`This month's part of your idle cash is in. The next part, about ${inr(nextPart)}, is due in ${monthName(next)}, or sooner in pieces when the Nifty has a down day.`);
  }
 }

 // 2. The split. New cash fixes it first; selling is suggested only where it costs no tax.
 const drift=(satPct-satTarget)*100;
 const fy=fyStart(),sold=(Array.isArray(P.sold)?P.sold:[]).filter(x=>x.sellDate>=fy);
 const stG=sold.filter(x=>!isLT(x.buyDate,x.sellDate)).reduce((a,x)=>a+x.qty*(x.sellPrice-x.buyPrice),0);
 const ltG=sold.filter(x=>isLT(x.buyDate,x.sellDate)).reduce((a,x)=>a+x.qty*(x.sellPrice-x.buyPrice),0);
 const freeLeft=Math.max(0,LT_FREE-Math.max(0,ltG));
 // Your broker sells your oldest shares first, so every sale suggested here is a run of the oldest lots.
 const fifo=h=>h.lots.slice().sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
 // Oldest long-term shares with a gain, stopping at the first lot that is short-term or at a loss.
 const ltRun=(h,maxQty,maxGain)=>{let q=0,g=0;const per=h.last;if(!per)return{q,g};
  for(const l of fifo(h)){if(!l.lt||per<l.price)break;const each=per-l.price,room=each>0?Math.floor((maxGain-g)/each):Infinity,t=Math.min(l.qty-0,maxQty-q,room);
   if(t<1){break}q+=Math.floor(t);g+=Math.floor(t)*each;if(Math.floor(t)<l.qty)break}
  return{q,g}};
 if(drift>PL.band){
  let need=(satPct-satTarget)*worth,left=freeLeft;const sells=[];
  for(const h of satH.slice().sort((a,b)=>(b.value??0)-(a.value??0))){if(need<MIN_ACT||left<0)break;const r=ltRun(h,Math.floor(need/(h.last||Infinity)),left);if(r.q<1)continue;sells.push({h,...r});need-=r.q*h.last;left-=r.g}
  if(sells.length)R.acts.push({kind:'Move',title:`Move ${inr(sells.reduce((a,s)=>a+s.q*s.h.last,0))} from your stocks into ${core}`,
   lines:[`Your own stocks are ${Math.round(satPct*100)}% of your money; the plan is ${100-PL.coreTarget}%.`,
    ...sells.map(s=>`Sell ${num(s.q)} ${s.h.sym}. These come out of your oldest shares, which are long-term, so the gain of ${inr(s.g)} is inside your tax-free ₹1.25 lakh for this year.`),
    `Put the money into ${core}. Record the sales with the Sold button.`],when:'Any time this quarter'});
  else R.notes.push(`Your own stocks are ${Math.round(satPct*100)}% of your money and the plan is ${100-PL.coreTarget}%. Selling now would mean booking losses or paying tax, so the plan doesn't. It closes the gap with new cash, and with tax-free sales once gains turn long-term.`);
 }else if(drift<-PL.band)R.notes.push(`Your own stocks are ${Math.round(satPct*100)}% of your money, below the plan's ${100-PL.coreTarget}%, so there's room for about ${inr((satTarget-satPct)*worth)} of your own picks. Your watchlist is the place to start.`);
 else R.notes.push(`Your own stocks are ${Math.round(satPct*100)}% of your money, within the plan's ${100-PL.coreTarget}% give or take ${PL.band}.`+(corePct*100<PL.coreTarget-PL.band?` The index is ${Math.round(corePct*100)}% and grows toward ${PL.coreTarget}% as your ${Math.round(cash/worth*100)}% cash goes in.`:` The index is ${Math.round(corePct*100)}% and cash ${Math.round(cash/worth*100)}%.`));

 // 3. Tax before 31 March. Selling a whole holding and buying it back the next day books its losses
 //    without changing what you own. Only worth it where the short-term part is a loss.
 const fyEnd=`${+fy.slice(0,4)+1}-03-31`,taxWindow=true;  // any day of the tax year: a loss or a tax-free gain is worth booking as soon as it's there
 const whole=H.filter(h=>h.last).map(h=>{const st=h.lots.filter(l=>!l.lt).reduce((a,l)=>a+l.gain,0),lt=h.lots.filter(l=>l.lt).reduce((a,l)=>a+l.gain,0);return{h,st,lt}});
 let ltRoom=freeLeft;const stLoss=[];
 for(const x of whole.filter(x=>x.st<-100).sort((a,b)=>a.st-b.st)){if(x.lt>0){if(x.lt>ltRoom)continue;ltRoom-=x.lt}stLoss.push(x)}
 const lossSum=-stLoss.reduce((a,x)=>a+x.st,0),use=Math.min(lossSum,Math.max(0,stG)),save=use*ST_RATE;
 const ltCarry=-stLoss.reduce((a,x)=>a+Math.min(0,x.lt),0);
 R.tax={fy,stG,ltG,freeLeft,lossSum,save,fyEnd};
 if(taxWindow&&save>=500&&stLoss.length)R.acts.push({kind:'Tax',title:`Cut this year's tax by about ${inr(save)} before ${fdate(fyEnd)}`,
  lines:[`You've booked ${inr(stG)} of short-term gains this year, taxed at 20%. Your broker sells oldest shares first, so the way to book a loss is to sell the whole holding and buy it back:`,
   ...stLoss.map(x=>`Sell all ${qn(x.h.qty)} ${x.h.sym}: a short-term loss of ${inr(-x.st)}`+(x.lt<0?` and a long-term loss of ${inr(-x.lt)}`:x.lt>0?` and a tax-free long-term gain of ${inr(x.lt)}`:'')+'.'),
   'Buy the same number back the next trading day, not the same day, so the sale counts as a delivery sale. You still own the shares, and only the tax changes. Brokerage and charges come to roughly 0.1% each way. Record both here.',
   satPct>satTarget+PL.band/100?`Or skip the buy-back and put the money into ${core}: the tax saving is the same, and it moves your split toward the plan.`:'',
   ltCarry>0?`The long-term loss of ${inr(ltCarry)} can't cut short-term tax, but it carries forward 8 years against long-term gains if you file your return on time.`:''].filter(Boolean),when:`Any day before ${fdate(fyEnd)}`});
 let hl=ltRoom;const hv=[];
 for(const h of satH.concat(coreH)){if(hl<1)break;if(stLoss.some(x=>x.h===h))continue;const r=ltRun(h,Infinity,hl);if(r.q>=1&&r.g>=MIN_ACT){hv.push({h,...r});hl-=r.g}}
 if(taxWindow&&hv.length)R.acts.push({kind:'Tax',title:`Book ${inr(hv.reduce((a,x)=>a+x.g,0))} of long-term gains tax-free before ${fdate(fyEnd)}`,
  lines:[...hv.map(x=>`Sell ${num(x.q)} ${x.h.sym}: these come out of your oldest shares, a long-term gain of ${inr(x.g)}.`),
   `Buy back the next trading day, or put the money into ${core} if your stocks are above plan. This raises the price you paid, so less tax later.`],when:`Any day before ${fdate(fyEnd)}`});

 // Bonds: kept out of the split and held to maturity. The plan speaks up as one comes due.
 for(const b of B){if(b.days==null||b.days>90)continue;
  R.acts.push({kind:'Bond',title:b.days>=0?`Your ${b.name} pays back ${inr(b.back)} on ${fdate(b.maturity)}`:`Your ${b.name} was due to pay back ${inr(b.back)} on ${fdate(b.maturity)}`,
   lines:[`Nothing to do until the money reaches your bank account. Then press Matured on the bond below, and the ${inr(b.back)} joins your cash.`,
    `From there the plan puts it into ${core} in monthly parts, like any idle cash.`],when:b.days>=0?`In ${b.days} day${b.days===1?'':'s'}`:'Now',rank:b.days>0?9:undefined})}
 if(B.length){const yr=B.reduce((a,b)=>a+b.interest,0);
  R.notes.push(`Your ${B.length===1?'bond':B.length+' bonds'}, worth about ${inr(bondVal)}, ${B.length===1?'pays':'pay'} about ${inr(yr)} a year in interest, taxed at your income-tax slab. The plan holds ${B.length===1?'it':'them'} to maturity and keeps ${B.length===1?'it':'them'} out of the ${PL.coreTarget}/${100-PL.coreTarget} split, as the safe part of your money.`)}

 // 4. Each of your stocks: over the cap, or a breakdown worth a look. A stock over the cap that is in profit
 //    on its oldest shares gets trimmed back to the cap: that books the profit and frees cash for the index.
 for(const h of satH){if(!h.last)continue;const excess=(h.value??h.cost)-PL.cap/100*total;if(excess<MIN_ACT)continue;
  let q=Math.ceil(excess/h.last),st=0,lt=0,take=q;for(const l of fifo(h)){if(take<=0)break;const t=Math.min(l.qty,take);take-=t;(l.lt?(lt+=t*(h.last-l.price)):(st+=t*(h.last-l.price)))}
  q=Math.min(q,Math.floor(h.qty));if(q<1||st+lt<=0||st<0&&lt<0)continue;
  const tax=Math.max(0,st)*ST_RATE+Math.max(0,lt-freeLeft)*LT_RATE;
  R.acts.push({kind:'Trim',title:`Book ${inr(st+lt)} profit: sell ${num(q)} ${h.sym}`,
   lines:[`${h.sym} is ${Math.round((h.value??h.cost)/total*100)}% of your money, over the plan's ${PL.cap}% for one stock, and the shares that would go are in profit.`,
    `Your broker sells the oldest shares first: `+[st?`${inr(st)} short-term`:'',lt?`${inr(lt)} long-term`:''].filter(Boolean).join(' and ')+(tax>=1?`, about ${inr(tax)} in tax.`:', with no tax due.'),
    `The ${inr(q*h.last)} goes to cash, and the plan moves it into ${core}. Record it with the Sold button.`],when:'Any day this week'})}
 for(const h of satH){const f=[];if((h.value??h.cost)>PL.cap/100*total)f.push({k:'cap',t:`Over ${PL.cap}% of your money, so the plan won't add more.`});
  const b=breakdown(h.sym);if(b){f.push({k:'check',t:`Down ${Math.abs(b.dd*100).toFixed(0)}% from its 12-month high, under its 10-month average for 3 months, and ${Math.abs((b.r-b.ir)*100).toFixed(0)} points behind the Nifty over a year.`});
   R.acts.push({kind:'Check',title:`Check ${h.sym}'s business`,lines:[f[f.length-1].t,`Prices can't say why. Read its latest quarterly results and the news below. If the reason you bought it no longer holds, selling is reasonable. If it still holds, keep it. Either way the plan won't add to it while it's like this.`],when:'When you have 20 minutes',sym:h.sym,news:h.news.slice(0,3)})}
  if(f.length)R.flags[h.sym]=f}
 if(R.acts.some(a=>a.kind==='Trim'))R.acts=R.acts.filter(a=>a.kind!=='Move');  // trimming comes first; the split is looked at again the next day
 R.acts.sort((a,b)=>(a.rank??ord[a.kind])-(b.rank??ord[b.kind]));R.acts.forEach(a=>{a.label=lblOf[a.kind]});
 return R}

/* One action a day: the first in this order. The rest wait their turn. */
const ord={Bond:0,Tax:1,Trim:2,Buy:3,Check:4,Move:5},chipOf={Buy:'Buy',Tax:'Hold',Bond:'Hold',Move:'Hold',Trim:'Sell',Check:'Sell'},lblOf={Buy:'Invest',Tax:'Tax',Bond:'Bond',Move:'Rebalance',Trim:'Book profit',Check:'Check'};
const newsList=N=>N&&N.length?`<ul class="news">${N.map(n=>`<li><a href="${/^https:\/\//.test(n.u)?esc(n.u):'#'}" target="_blank" rel="noopener noreferrer">${esc(n.t)}</a> <small>${esc(n.s||'')}${n.at?' · '+esc(fdate(n.at.slice(0,10))):''}</small></li>`).join('')}</ul>`:'';
function renderPlan(R){
 const PL=R.PL,w=R.worth||1,seg=(v,c,l)=>v>0?`<span class="${c}" style="width:${(v/w*100).toFixed(2)}%" title="${esc(l)}"></span>`:'';
 $('splitBar').innerHTML=`<div class="bar">${seg(R.coreVal,'b1','Index')}${seg(R.satVal,'b2','Your stocks')}${seg(R.cash,'b3','Cash')}</div>
  <p class="legend"><span class="k b1"></span>Index ${Math.round(R.coreVal/w*100)}% <small>plan ${PL.coreTarget}%</small> <span class="k b2"></span>Your stocks ${Math.round(R.satVal/w*100)}% <small>plan ${100-PL.coreTarget}%</small> <span class="k b3"></span>Cash ${Math.round(R.cash/w*100)}%</p>${R.bondVal?`<p class="legend"><span class="k b4"></span>Bonds ${inr(R.bondVal)} <small>${Math.round(R.bondVal/R.total*100)}% of everything, the safe part, outside this split</small></p>`:''}`;
 const A=R.acts;
 const card=a=>`<div class="trade"><span class="chip ${chipOf[a.kind]}">${lblOf[a.kind]}</span><div><b>${esc(a.title)}</b> <span class="amt">${esc(a.when)}</span>
  <ul>${a.lines.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>${a.news&&a.news.length?`<p class="also">Recent news</p>${newsList(a.news)}`:''}</div></div>`;
 $('actList').innerHTML=(A.length?`<p class="foot today">Today's action</p>${card(A[0])}${A.length>1?`<p class="foot">Also on the list, for the days after</p>${A.slice(1).map(card).join('')}`:''}`:
  `<div class="trade"><span class="chip Buy">All set</span><div><b>Nothing to do today.</b></div></div>`)+
  (R.notes.length?`<ul class="notes">${R.notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>`:'');
 const t=R.tax;$('taxLine').textContent=!t?'':`Tax year from ${fdate(t.fy)}: ${inr(t.stG)} of short-term gains booked (about ${inr(Math.max(0,t.stG)*ST_RATE)} tax at 20%), and ${inr(t.ltG)} of long-term gains, with ${inr(t.freeLeft)} of the yearly ₹1.25 lakh still tax-free.`+
'';
 $('pCore').value=PL.core;$('pTarget').value=PL.coreTarget;$('pReserve').value=PL.reserve;$('pCap').value=PL.cap;
}

function render(){
 const on=!!P;for(const id of ['plan','holdings','watch'])$(id).hidden=!on;$('connect').hidden=on;$('gForget').hidden=!conn;
 if(!on){$('figs').innerHTML='';return}
 const H=holdingsOf(),R=review(H),vn=vsNifty(H),vd=vn?vn.val-vn.shadow:0;
 const cost=H.reduce((a,h)=>a+h.cost,0),val=H.reduce((a,h)=>a+(h.value??h.cost),0)+R.bondVal,pl=H.reduce((a,h)=>a+(h.pl??0),0),pcost=H.reduce((a,h)=>a+(h.pl!=null?h.cost:0),0);
 $('figs').innerHTML=[[inr(R.total||R.worth),'Total, with cash'],[inr(val),'Invested now'+(R.bondVal?', with bonds':'')],[`<span class="${pl>=0?'g':'l'}">${inr(pl)}</span>`,'Gain on stocks'+(pcost?' '+pct(pl/pcost*100):'')],
  [inr(+P.cash||0),'Cash <button type="button" class="lnk" id="cashEdit">Edit</button>'],
  ...(vn&&vn.shadow>0?[[`<span class="${vd>=0?'g':'l'}">${inr(Math.abs(vd))}</span> <small>${Math.abs((vn.val/vn.shadow-1)*100).toFixed(1)}%</small>`,(vd>=0?'Ahead of':'Behind')+' the Nifty 50']]:[])]
  .map(([v,k])=>`<div class="fig"><b>${v}</b><span>${k}</span></div>`).join('');
 renderPlan(R);
 $('niftyLine').textContent=vn&&vn.shadow>0?`If every buy had gone into the Nifty 50 the same day, and every sale had taken the same amount out, that money would be worth ${inr(vn.shadow)} today. Your holdings are worth ${inr(vn.val)}, so you're ${inr(Math.abs(vd))} ${vd>=0?'ahead':'behind'}.${vn.sales?` This counts ${vn.sales} past sale${vn.sales>1?'s':''}.`:''}`:'';
 const flag=h=>h.isCore?'<span class="chip Buy">Index</span>':(R.flags[h.sym]||[]).map(f=>`<span class="chip ${f.k==='check'?'Sell':'Hold'}" title="${esc(f.t)}">${f.k==='check'?'Check':'Over '+R.PL.cap+'%'}</span>`).join(' ')||'<span class="mut">OK</span>';
 $('holdTable').innerHTML=!H.length?'<div class="empty">No holdings yet. Add your first purchase below.</div>':
 `<table class="stack"><thead><tr><th>Stock</th><th class="n">Qty</th><th class="n">Avg price</th><th class="n">Last price</th><th class="n">Value</th><th class="n">Gain</th><th class="n">Share</th><th>Plan</th><th></th></tr></thead><tbody>${H.map(h=>`
  <tr class="row"><td><b>${esc(h.sym)}</b></td><td class="n">${qn(h.qty)}</td><td class="n">${inr(h.avg,2)}</td><td class="n">${h.last!=null?inr(h.last,2):M&&M.errors&&M.errors[h.sym]?'No live price':'Waiting'}</td><td class="n">${h.value!=null?inr(h.value):inr(h.cost)+' <small>at cost</small>'}</td>
  <td class="n ${h.pl>=0?'up':'dn'}">${h.pl!=null?inr(h.pl)+' <small>'+pct(h.pl/h.cost*100)+'</small>':''}${h.nifty?`<small class="sub">Same in Nifty ${pct((h.nifty/h.cost-1)*100)}</small>`:''}</td>
  <td class="n">${R.total?Math.round((h.value??h.cost)/R.total*100)+'%':''}</td><td>${flag(h)}</td>
  <td class="btns"><button type="button" class="sm" data-sell="${esc(h.sym)}">Sold</button> <button type="button" class="sm" data-open="${esc(h.sym)}" aria-expanded="${open.has(h.sym)}">${open.has(h.sym)?'Hide':h.lots.length+' purchase'+(h.lots.length>1?'s':'')}</button></td></tr>
  ${open.has(h.sym)?h.lots.map(l=>`<tr class="lot"><td>Bought ${fdate(l.date)}<small class="sub">${l.lt?'Long-term':'Long-term from '+esc(fdate(isoOf(ltFrom(l.date))))}</small></td><td class="n">${qn(l.qty)}</td><td class="n">${inr(l.price,2)}</td><td></td><td></td><td class="n ${l.gain>=0?'up':'dn'}">${l.gain!=null?inr(l.gain):''}</td><td></td><td></td><td class="btns"><button type="button" class="sm" data-edit="${esc(l.id)}">Edit</button> <button type="button" class="sm" data-del="${esc(l.id)}">Delete</button></td></tr>`).join('')+(h.news.length?`<tr class="lot"><td colspan="9">${newsList(h.news.slice(0,3))}</td></tr>`:''):''}`).join('')}</tbody></table>`;
 renderBonds(R);renderSold();renderWatch();
}
function renderBonds(R){const B=R.B||[];
 $('bondTable').innerHTML=!B.length?'<div class="empty">No bonds. Add one below if you buy one.</div>':
 `<table class="stack"><thead><tr><th>Bond</th><th class="n">Qty</th><th class="n">Bought at</th><th class="n">Last price</th><th class="n">Value</th><th class="n">Interest a year</th><th>Pays back</th><th></th></tr></thead><tbody>${B.map(b=>`
  <tr class="row"><td><b>${esc(b.name)}</b>${b.isin?`<small class="sub">${esc(b.isin)}</small>`:''}</td><td class="n">${qn(b.qty)}</td><td class="n">${inr(b.price,2)}</td>
  <td class="n">${inr(b.mark,2)}${b.markDate?`<small class="sub">as of ${esc(fdate(b.markDate))}</small>`:''}</td><td class="n">${inr(b.value)}</td>
  <td class="n">${inr(b.interest)}${b.coupon?`<small class="sub">${esc(b.coupon)}% on ${inr(b.face)}</small>`:''}</td>
  <td>${b.maturity?`${inr(b.back)} on ${fdate(b.maturity)}`:''}</td>
  <td class="btns"><button type="button" class="sm" data-bedit="${esc(b.id)}">Edit</button> <button type="button" class="sm" data-bmat="${esc(b.id)}">Matured</button> <button type="button" class="sm" data-bdel="${esc(b.id)}">Delete</button></td></tr>`).join('')}</tbody></table>`}
function renderSold(){const X=(Array.isArray(P.sold)?P.sold:[]).slice().sort((a,b)=>a.sellDate<b.sellDate?1:-1);
 $('soldBox').hidden=!X.length;if(!X.length)return;$('soldSum').textContent=`Past sales (${X.length})`;
 $('soldTable').innerHTML=`<table class="stack"><thead><tr><th>Stock</th><th>Bought</th><th>Sold</th><th class="n">Gain</th><th class="n">Nifty</th><th></th></tr></thead><tbody>${X.map(x=>{const a=ixAt(x.buyDate),b=ixAt(x.sellDate),g=x.qty*(x.sellPrice-x.buyPrice);
  return `<tr class="row"><td><b>${esc(x.sym)}</b> <small>${qn(x.qty)}</small></td><td>${fdate(x.buyDate)} <small class="sub">${inr(x.buyPrice,2)}</small></td><td>${fdate(x.sellDate)} <small class="sub">${inr(x.sellPrice,2)}${isLT(x.buyDate,x.sellDate)?' · long-term':' · short-term'}</small></td>
  <td class="n ${g>=0?'up':'dn'}">${inr(g)} <small>${sp(x.sellPrice/x.buyPrice-1)}</small></td><td class="n">${a&&b?sp(b/a-1):''}</td><td class="btns">${x.id?`<button type="button" class="sm" data-unsold="${esc(x.id)}">Remove</button>`:''}</td></tr>`}).join('')}</tbody></table>`}
/* Your own list of stocks you might buy: price, the past year against the Nifty, and news. No signals. */
function renderWatch(){
 const held=new Set(P.lots.filter(l=>l&&l.sym).map(l=>norm(l.sym)));
 const W=P.watch.filter(w=>w&&w.sym).map(w=>{const sym=norm(w.sym),st=stock(sym),c=st&&Array.isArray(st.c)?st.c.map(Number):[],n=c.length;
  const r=n>250?c[n-1]/c[n-250]-1:null,a=n>250?ixAt(st.d[n-250]):null,b=n?ixAt(st.d[n-1]):null;
  return{sym,note:String(w.note||''),held:held.has(sym),last:n?c[n-1]:null,r,ir:a&&b?b/a-1:null,err:!n&&!!(M&&M.errors&&M.errors[sym]),news:st&&Array.isArray(st.news)?st.news:[]}});
 $('watchTable').innerHTML=!W.length?'<div class="empty">Nothing on your watchlist. Add stocks you might want to own one day.</div>':
 `<table class="stack"><thead><tr><th>Stock</th><th class="n">Last price</th><th class="n">1 year</th><th class="n">Nifty, 1 year</th><th></th></tr></thead><tbody>${W.map(w=>`
  <tr class="row"><td><b>${esc(w.sym)}</b>${w.held?' <small class="mut">you hold this</small>':''}${w.note?`<small class="sub">${esc(w.note)}</small>`:''}</td>
  <td class="n">${w.last!=null?inr(w.last,2):w.err?'<span class="mut">Symbol not found</span>':'Waiting'}</td><td class="n ${w.r>=0?'up':'dn'}">${sp(w.r)}</td><td class="n">${sp(w.ir)}</td>
  <td class="btns"><button type="button" class="sm" data-open="${esc('w:'+w.sym)}">${open.has('w:'+w.sym)?'Hide news':'News'}</button> <button type="button" class="sm" data-unwatch="${esc(w.sym)}" aria-label="Remove ${esc(w.sym)} from watchlist">Remove</button></td></tr>
  ${open.has('w:'+w.sym)?`<tr class="lot"><td colspan="5">${newsList(w.news.slice(0,5))||'<span class="mut">No recent news.</span>'}</td></tr>`:''}`).join('')}</tbody></table>`;
}
const open=new Set();

function toast(msg,undo){const t=$('toast');t.querySelector('span').textContent=msg;const b=t.querySelector('button');b.hidden=!undo;b.onclick=()=>{t.hidden=true;if(undo)undo()};t.hidden=false;clearTimeout(toast.k);toast.k=setTimeout(()=>{t.hidden=true},8000)}
const setSync=t=>{$('sync').textContent=t};

/* ---------- events ---------- */
$('fDate').value=today();
const resetLot=()=>{editId=null;$('lotForm').reset();$('fDate').value=today();$('fAdd').textContent='Add';$('addSum').textContent='Add a purchase';$('fCancel').hidden=true};
$('lotForm').addEventListener('submit',e=>{e.preventDefault();
 const sym=norm($('fSym').value),qty=+$('fQty').value,price=+$('fPrice').value,date=$('fDate').value;
 if(!sym||!/^[A-Z0-9&_\-.]+$/.test(sym)){toast('Enter a symbol such as INFY, or INFY.BO for BSE.');return}
 if(!(qty>0)||!(price>0)||!date){toast('Fill in quantity, price and date.');return}
 if(date>today()){toast('The buy date is in the future.');return}
 const id=editId||newId(),was=editId,lot={id,sym,qty,price,date},paid=!was&&$('fPaid').checked?Math.round(qty*price*100)/100:0;
 save(p=>{const i=p.lots.findIndex(l=>l.id===id);if(i>=0)p.lots[i]=lot;else p.lots.push(lot);if(paid)p.cash=Math.round(Math.max(0,(+p.cash||0)-paid)*100)/100},`${was?'Edit':'Add'} ${sym} lot`,
  ()=>{resetLot();$('addBox').open=false;toast((was?`Updated ${sym}.`:`Added ${num(qty,4)} ${sym}${paid?` and took ${inr(paid)} from your cash`:''}.`)+expectPrice(sym))})});
$('planForm').addEventListener('submit',e=>{e.preventDefault();
 const core=norm($('pCore').value),coreTarget=Math.round(+$('pTarget').value),reserve=+$('pReserve').value||0,cap=+$('pCap').value;
 if(!core||!/^[A-Z0-9&_\-.]+$/.test(core)){toast('Enter the ETF symbol, such as NIFTYBEES.');return}
 if(!(coreTarget>=0&&coreTarget<=100)){toast('The index share has to be between 0 and 100.');return}
 if(!(cap>0&&cap<=100)||reserve<0){toast('Check the cash reserve and the cap for one stock.');return}
 save(p=>{const old=(p.plan&&typeof p.plan==='object')?p.plan:{};p.plan={...PLAN_DEFAULT,...old,core,coreTarget,reserve,cap,deploy:old.deploy||{from:today()}}},'Change the plan',()=>{$('planBox').open=false;toast('Plan saved.'+expectPrice(core))})});
$('watchForm').addEventListener('submit',e=>{e.preventDefault();
 const sym=norm($('wSym').value),note=$('wNote').value.trim().slice(0,120);
 if(!sym||!/^[A-Z0-9&_\-.]+$/.test(sym)){toast('Enter an NSE symbol such as TCS, or TCS.BO for BSE.');return}
 if(P.watch.some(w=>w&&norm(w.sym)===sym)){toast(`${sym} is already on your watchlist.`);return}
 save(p=>{p.watch=(Array.isArray(p.watch)?p.watch:[]).filter(w=>w&&norm(w.sym)!==sym);p.watch.push(note?{sym,note}:{sym})},`Watch ${sym}`,()=>{$('watchForm').reset();toast(`Watching ${sym}.`+expectPrice(sym))})});
$('cashForm').addEventListener('submit',e=>{e.preventDefault();const v=+$('cashIn').value;
 if(!(v>=0)||$('cashIn').value===''){toast('Enter your cash as a number, such as 25000.');return}
 save(p=>{p.cash=Math.round(v*100)/100},`Set cash to ${v}`,()=>{$('cashForm').hidden=true;toast(`Cash set to ${inr(v,2)}.`)})});
let sellSym=null;
/* A sale comes out of your oldest shares first, as your broker does (FIFO), so gains and losses match your tax statement. */
function fifoSell(lots,sym,qty,price,date){const out=[];let left=qty;
 for(const l of lots.filter(x=>x&&norm(x.sym)===sym).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0)){if(left<=1e-9)break;const u=Math.min(+l.qty,left);left-=u;
  out.push({lot:l,u,rec:{id:newId(),sym,qty:Math.round(u*1e4)/1e4,buyPrice:+l.price,buyDate:l.date,sellPrice:price,sellDate:date}})}
 return out}
$('sellForm').addEventListener('submit',e=>{e.preventDefault();
 const sym=sellSym,have=P.lots.filter(x=>x&&norm(x.sym)===sym).reduce((a,l)=>a+ +l.qty,0);if(!sym||!have){$('sellForm').hidden=true;return}
 const qty=+$('sQty').value,price=+$('sPrice').value,date=$('sDate').value;
 if(!(qty>0)||qty>have+1e-9){toast(`Enter a quantity up to ${qn(have)}.`);return}
 if(!(price>0)||!date||date>today()){toast('Fill in the sell price and a date up to today.');return}
 const parts=fifoSell(P.lots,sym,qty,price,date);if(parts.some(x=>date<x.lot.date)){toast('The sell date is before the oldest shares were bought.');return}
 const before=P.lots.filter(x=>x&&norm(x.sym)===sym).map(x=>({...x})),ids=parts.map(x=>x.rec.id),amt=Math.round(qty*price*100)/100;
 save(p=>{for(const x of parts){const i=p.lots.findIndex(l=>l.id===x.lot.id);if(i<0)continue;const left=Math.round((+p.lots[i].qty-x.u)*1e4)/1e4;if(left>0)p.lots[i]={...p.lots[i],qty:left};else p.lots.splice(i,1)}
  p.sold=(Array.isArray(p.sold)?p.sold:[]).concat(parts.map(x=>x.rec));p.cash=Math.round(((+p.cash||0)+amt)*100)/100},`Sold ${qty} ${sym}`,
  ()=>{$('sellForm').hidden=true;sellSym=null;toast(`Recorded the sale of ${qn(qty)} ${sym}, oldest shares first, and added ${inr(amt)} to your cash.`,
   ()=>save(p=>{p.lots=p.lots.filter(l=>norm(l.sym)!==sym).concat(before);p.sold=(p.sold||[]).filter(x=>!ids.includes(x.id));p.cash=Math.round(((+p.cash||0)-amt)*100)/100},`Undo sale of ${sym}`))})});
$('sellCancel').onclick=()=>{$('sellForm').hidden=true;sellSym=null};
$('cashCancel').onclick=()=>{$('cashForm').hidden=true};
$('fCancel').onclick=()=>{resetLot();$('addBox').open=false};
let bondId=null;
const resetBond=()=>{bondId=null;$('bondForm').reset();$('bDate').value=today();$('bFace').value=1000;$('bAdd').textContent='Add';$('bondSum').textContent='Add a bond';$('bCancel').hidden=true;$('bPaidL').hidden=false};
resetBond();
$('bondForm').addEventListener('submit',e=>{e.preventDefault();
 const name=$('bName').value.trim().slice(0,60),isin=$('bIsin').value.trim().toUpperCase().slice(0,12),qty=+$('bQty').value,face=+$('bFace').value||1000,price=+$('bPrice').value,date=$('bDate').value,
  coupon=+$('bCoupon').value,maturity=$('bMat').value,mark=$('bMark').value===''?null:+$('bMark').value;
 if(!name){toast('Give the bond a name, such as the one on your statement.');return}
 if(!(qty>0)||!(price>0)||!date||date>today()){toast('Fill in quantity, buy price and a buy date up to today.');return}
 if(!(coupon>=0&&coupon<50)||!maturity||maturity<=date){toast('Fill in the interest rate and a maturity date after the buy date.');return}
 const was=bondId,id=was||newId(),old=was?(P.bonds||[]).find(x=>x.id===was):null;
 const b={id,name,...(isin?{isin}:{}),qty,face,price,date,coupon,maturity,mark:mark>0?mark:(old?old.mark:price),markDate:mark>0&&(!old||mark!==+old.mark)?today():(old&&old.markDate)||date};
 const paid=!was&&$('bPaid').checked?Math.round(qty*price*100)/100:0;
 save(p=>{p.bonds=Array.isArray(p.bonds)?p.bonds:[];const i=p.bonds.findIndex(x=>x.id===id);if(i>=0)p.bonds[i]=b;else p.bonds.push(b);if(paid)p.cash=Math.round(Math.max(0,(+p.cash||0)-paid)*100)/100},`${was?'Edit':'Add'} bond ${name}`,
  ()=>{resetBond();$('bondBox').open=false;toast(was?`Updated ${name}.`:`Added ${name}${paid?` and took ${inr(paid)} from your cash`:''}.`)})});
$('bCancel').onclick=()=>{resetBond();$('bondBox').open=false};

$('connForm').addEventListener('submit',e=>{e.preventDefault();
 conn={owner:$('gOwner').value.trim(),repo:$('gRepo').value.trim(),token:$('gToken').value.trim()};
 try{localStorage.setItem(CK,JSON.stringify(conn))}catch(err){}
 $('gToken').value='';loadAll()});
$('gForget').onclick=()=>{try{localStorage.removeItem(CK)}catch(err){}conn=null;P=null;M=null;sha=null;setSync('Disconnected. The token was removed from this browser.');render()};
document.addEventListener('visibilitychange',async()=>{if(document.visibilityState==='visible'&&P&&Date.now()-loadedAt>6e5){try{await loadMarket();syncLine();render()}catch(e){}}});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(false){}
 else if(b.id==='cashEdit'){$('cashIn').value=+P.cash||0;$('cashForm').hidden=false;$('cashIn').focus()}
 else if(b.dataset.unwatch){const sym=b.dataset.unwatch;
  const w=P.watch.find(x=>x&&norm(x.sym)===sym);if(!w)return;
  save(p=>{p.watch=(p.watch||[]).filter(x=>x&&norm(x.sym)!==sym)},`Unwatch ${sym}`,()=>toast(`Removed ${sym} from your watchlist`,()=>save(p=>{(p.watch=Array.isArray(p.watch)?p.watch:[]).push(w)},`Watch ${sym}`)))}
 else if(b.dataset.open){const s=b.dataset.open;open.has(s)?open.delete(s):open.add(s);render()}
 else if(b.dataset.edit){const l=P.lots.find(x=>x.id===b.dataset.edit);if(!l)return;editId=l.id;$('fSym').value=l.sym;$('fQty').value=l.qty;$('fPrice').value=l.price;$('fDate').value=l.date;
  $('fAdd').textContent='Save';$('addSum').textContent='Edit purchase';$('fCancel').hidden=false;$('addBox').open=true;$('fSym').focus()}
 else if(b.dataset.sell){const sym=b.dataset.sell,have=P.lots.filter(x=>x&&norm(x.sym)===sym).reduce((a,l)=>a+ +l.qty,0);if(!have)return;sellSym=sym;
  $('sellHead').textContent=`Sold ${sym}: you hold ${qn(have)}. A sale comes out of your oldest shares first, as your broker does.`;$('sQty').value=have;$('sQty').max=have;$('sPrice').value=lastPrice(sym)??'';$('sDate').value=today();$('sellForm').hidden=false;$('sQty').focus()}
 else if(b.dataset.bedit){const x=(P.bonds||[]).find(y=>y.id===b.dataset.bedit);if(!x)return;bondId=x.id;
  $('bName').value=x.name||'';$('bIsin').value=x.isin||'';$('bQty').value=x.qty;$('bFace').value=x.face||1000;$('bPrice').value=x.price;$('bDate').value=x.date;$('bCoupon').value=x.coupon??'';$('bMat').value=x.maturity||'';$('bMark').value=x.mark??'';
  $('bAdd').textContent='Save';$('bondSum').textContent='Edit bond';$('bCancel').hidden=false;$('bPaidL').hidden=true;$('bondBox').open=true;$('bMark').focus()}
 else if(b.dataset.bmat){const x=(P.bonds||[]).find(y=>y.id===b.dataset.bmat);if(!x)return;const back=Math.round(+x.qty*(+x.face||1000)*100)/100;
  save(p=>{p.bonds=(p.bonds||[]).filter(y=>y.id!==x.id);p.cash=Math.round(((+p.cash||0)+back)*100)/100},`Bond ${x.name} matured`,
   ()=>toast(`${x.name} paid back: ${inr(back)} added to your cash.`,()=>save(p=>{(p.bonds=Array.isArray(p.bonds)?p.bonds:[]).push(x);p.cash=Math.round(((+p.cash||0)-back)*100)/100},`Undo ${x.name} maturity`)))}
 else if(b.dataset.bdel){const x=(P.bonds||[]).find(y=>y.id===b.dataset.bdel);if(!x)return;
  save(p=>{p.bonds=(p.bonds||[]).filter(y=>y.id!==x.id)},`Delete bond ${x.name}`,()=>toast(`Deleted ${x.name}. Cash is unchanged.`,()=>save(p=>{(p.bonds=Array.isArray(p.bonds)?p.bonds:[]).push(x)},`Restore bond ${x.name}`)))}
 else if(b.dataset.unsold){const x=(P.sold||[]).find(y=>y.id===b.dataset.unsold);if(!x)return;
  save(p=>{p.sold=(p.sold||[]).filter(y=>y.id!==x.id)},`Remove ${x.sym} sale record`,()=>toast(`Removed the ${x.sym} sale record. Holdings and cash are unchanged.`,()=>save(p=>{(p.sold=Array.isArray(p.sold)?p.sold:[]).push(x)},`Restore ${x.sym} sale record`)))}
 else if(b.dataset.del){const l=P.lots.find(x=>x.id===b.dataset.del);if(!l)return;
  save(p=>{p.lots=p.lots.filter(x=>x.id!==l.id)},`Delete ${l.sym} lot`,()=>toast(`Deleted ${num(l.qty)} ${l.sym} bought ${fdate(l.date)}`,()=>save(p=>{p.lots.push(l)},`Restore ${l.sym} lot`)))}
});

/* For the daily job: the same plan, read without a browser, so its "What to do" list matches this page. */
if(globalThis.PF_HEADLESS)globalThis.PF_HEADLESS.run=()=>{const H=holdingsOf();return{R:review(H),H,vn:vsNifty(H),M}};

/* ---------- start ---------- */
try{conn=JSON.parse(localStorage.getItem(CK))}catch(e){conn=null}
if(conn&&conn.token)loadAll();else{conn=null;render()}
}
