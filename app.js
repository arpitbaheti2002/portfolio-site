'use strict';
{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DEF={cash:0,stcg:20,ltcg:12.5,exempt:125000,booked:0,cess:4,lo:30,hi:70};
const GH='https://api.github.com',CK='pf-github';
let conn=null,P=null,sha=null,M=null,an={},sel=null,editId=null,dirty=false,saving=Promise.resolve(),loadedAt=0;

/* label stacked table cells on phones */
new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document.body,{childList:true,subtree:true});
const pad=n=>String(n).padStart(2,'0');
const isoOf=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const dOf=s=>{const [y,m,d]=String(s).split('-').map(Number);return new Date(y,m-1,d)};
const today=()=>isoOf(new Date());
const daysBetween=(a,b)=>Math.round((dOf(b)-dOf(a))/864e5);
const ltFrom=s=>{const d=dOf(s);d.setFullYear(d.getFullYear()+1);d.setDate(d.getDate()+1);return isoOf(d)};
const inr=(n,dp=0)=>(n<0?'−':'')+'₹'+Math.abs(n).toLocaleString('en-IN',{maximumFractionDigits:dp,minimumFractionDigits:dp});
const num=(n,dp=2)=>Number(n).toLocaleString('en-IN',{maximumFractionDigits:dp,minimumFractionDigits:dp});
const pct=n=>(Math.abs(n)<.05?'':n>0?'+':'−')+Math.abs(n).toFixed(1)+'%';
const fdate=s=>dOf(s).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
const norm=s=>String(s||'').trim().toUpperCase().replace(/^(NSE|BSE):/,'').replace(/\.NS$/,'');
const sid=s=>norm(s).replace(/[^A-Z0-9_\-~:@+]/g,'_')||'X';
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
function rng(seed){return()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646}}
function series(seed,start,drift){const r=rng(seed),days=[],x=new Date();x.setHours(0,0,0,0);x.setDate(x.getDate()-1);
 while(days.length<300){if(x.getDay()%6)days.unshift(isoOf(x));x.setDate(x.getDate()-1)}
 let p=start;const c=days.map((_,i)=>{p*=1+drift(i/300)+(r()-.5)*.028;return +p.toFixed(2)});return{d:days,c}}
const DEMO=(()=>{
 const px={DEMOTECH:series(9,1400,t=>t<.72?.0024:-.0045),DEMOBANK:series(11,820,()=>.0013),DEMOAUTO:series(23,560,()=>-.0016),DEMOFMCG:series(31,2300,t=>t<.9?.002:-.004)};
 const Q={};for(const k in px)Q[k]={sym:k,...px[k],news:[]};
 const L=(s,i,q)=>({sym:s,qty:q,price:+(px[s].c[i]*.99).toFixed(2),date:px[s].d[i]});
 return{cfg:{main:{cash:60000}},lots:{a:L('DEMOTECH',72,40),b:L('DEMOBANK',18,60),c:L('DEMOBANK',250,25)},watch:{DEMOAUTO:{sym:'DEMOAUTO',note:'Waiting for a turn'},DEMOFMCG:{sym:'DEMOFMCG',note:'Buy on a dip'}},px:Q};
})();
function sma(a,n){const r=a.map(()=>null);let s=0;for(let i=0;i<a.length;i++){s+=a[i];if(i>=n)s-=a[i-n];if(i>=n-1)r[i]=s/n}return r}
function ema(a,n){const r=a.map(()=>null),f=a.findIndex(v=>v!=null);if(f<0||a.length-f<n)return r;const k=2/(n+1);let e=0;for(let i=f;i<f+n;i++)e+=a[i];e/=n;r[f+n-1]=e;for(let i=f+n;i<a.length;i++){e=a[i]*k+e*(1-k);r[i]=e}return r}
function rsi(c,n=14){const r=c.map(()=>null);if(c.length<=n)return r;let g=0,l=0;for(let i=1;i<=n;i++){const d=c[i]-c[i-1];if(d>0)g+=d;else l-=d}g/=n;l/=n;r[n]=l===0?100:100-100/(1+g/l);for(let i=n+1;i<c.length;i++){const d=c[i]-c[i-1];g=(g*(n-1)+Math.max(d,0))/n;l=(l*(n-1)+Math.max(-d,0))/n;r[i]=l===0?100:100-100/(1+g/l)}return r}

function analyze(sym,data,c0){
 const p=data.px[sid(sym)];if(!p||!Array.isArray(p.c)||p.c.length<2)return{sym,none:true};
 const c=p.c.map(Number),d=p.d,n=c.length,last=c[n-1];
 const s50=sma(c,50),s200=sma(c,200),r=rsi(c),e12=ema(c,12),e26=ema(c,26);
 const m=c.map((_,i)=>e12[i]!=null&&e26[i]!=null?e12[i]-e26[i]:null),sg=ema(m,9);
 const A={sym,n,last,date:d[n-1],chg:(last/c[n-2]-1)*100,s50,s200,r,m,sg,c,d,reasons:[],score:0,checks:0};
 const yr=c.slice(-250);A.hi=Math.max(...yr);A.lo=Math.min(...yr);
 const add=(v,h,t)=>{A.score+=v;A.checks++;A.reasons.push({v,h,t})};
 const L=k=>k[n-1];
 if(L(s200)!=null){const up=last>L(s200),p=Math.abs((last/L(s200)-1)*100).toFixed(1);add(up?1:-1,'Long run',up?`Going up. Today's price is ${p}% above its average for the past 10 months.`:`Going down. Today's price is ${p}% below its average for the past 10 months.`)}
 else if(L(s50)!=null){const up=last>L(s50);add(up?1:-1,'Long run',`${up?'Going up':'Going down'}. Today's price is ${up?'above':'below'} its average for the past 2 months. There are only ${n} days of prices, so the 10-month view isn't ready yet.`)}
 if(L(s50)!=null&&L(s200)!=null){const up=L(s50)>L(s200);let x=-1;for(let i=n-1;i>n-11&&i>0;i--){if(s200[i-1]!=null&&(s50[i]>s200[i])!==(s50[i-1]>s200[i-1])){x=n-1-i;break}}
  const when=x<0?'':x===0?' This changed today.':` This changed ${x} trading day${x>1?'s':''} ago.`;
  add(up?1:-1,'Last 2 months',(up?'Stronger than the long run. Prices in the last 2 months have been higher than over the past 10 months.':'Weaker than the long run. Prices in the last 2 months have been lower than over the past 10 months.')+when)}
 if(L(m)!=null&&L(sg)!=null){const up=L(m)>L(sg);let fresh=false;for(let i=n-1;i>n-4&&i>0;i--)if(m[i-1]!=null&&sg[i-1]!=null&&(m[i]>sg[i])!==(m[i-1]>sg[i-1]))fresh=true;
  add(up?1:-1,'Last few weeks',(up?'Picking up speed. The price has been rising faster lately.':'Losing speed. The price has been rising slower, or falling, lately.')+(fresh?' This turned in the last 3 days.':''))}
 if(L(r)!=null){const v=L(r);if(v<c0.lo)add(1,'Recent drop','Fell a lot, fast. Sharp drops like this often bounce back a little.');else if(v>c0.hi)add(-1,'Recent rise','Rose a lot, fast. Sharp rises like this often cool off a little.');else add(0,'Recent moves','Normal. No sharp rise or drop recently.')}
 A.sig=A.score>=2?'Buy':A.score<=-2?'Sell':'Hold';
 A.stale=daysBetween(A.date,today())>5;
 return A;
}

function signs(a){const g=a.reasons.filter(r=>r.v>0).length,b=a.reasons.filter(r=>r.v<0).length,pl=(k,w)=>`${k} ${w}${k===1?'':'s'}`;
 return g&&b?`${pl(g,'good sign')} and ${pl(b,'warning')}`:g?pl(g,'good sign'):b?pl(b,'warning'):'no clear signs either way'}
function holdings(data,c0){
 const g={};for(const [id,l] of Object.entries(data.lots)){const s=norm(l.sym);(g[s]??={sym:s,lots:[]}).lots.push({id,...l,qty:+l.qty,price:+l.price})}
 return Object.values(g).map(h=>{h.lots.sort((a,b)=>a.date<b.date?-1:1);h.qty=h.lots.reduce((a,l)=>a+l.qty,0);h.cost=h.lots.reduce((a,l)=>a+l.qty*l.price,0);h.avg=h.qty?h.cost/h.qty:0;
  const A=an[h.sym];h.last=A&&!A.none?A.last:null;h.value=h.last!=null?h.qty*h.last:null;h.pl=h.value!=null?h.value-h.cost:null;tax(h,c0);return h}).sort((a,b)=>(b.value??b.cost)-(a.value??a.cost));
}
function tax(h,c0){
 const t=today();let st=0,lt=0;h.soon=[];h.next=null;
 for(const l of h.lots){l.lt=ltFrom(l.date);l.isLT=t>=l.lt;l.gain=h.last!=null?(h.last-l.price)*l.qty:null;
  if(!l.isLT&&(!h.next||l.lt<h.next))h.next=l.lt;
  if(l.gain==null)continue;if(l.isLT)lt+=l.gain;else{st+=l.gain;const w=daysBetween(t,l.lt);if(l.gain>0&&w<=60)h.soon.push({...l,wait:w})}}
 if(h.last==null)return;
 let s=st,g=lt;if(s<0&&g>0){const o=Math.min(-s,g);g-=o;s+=o}
 const left=Math.max(0,c0.exempt-c0.booked),cess=1+c0.cess/100;
 h.st=st;h.lt=lt;h.stTax=Math.max(0,s)*c0.stcg/100*cess;h.ltTax=Math.max(0,g-left)*c0.ltcg/100*cess;h.covered=Math.min(Math.max(0,g),left);h.tax=h.stTax+h.ltTax;
 h.save=h.soon.reduce((a,l)=>a+l.gain*(c0.stcg-c0.ltcg)/100*cess,0);
}
function waitText(h,c0){if(!h.soon.length)return'';const l=h.soon.reduce((a,b)=>a.wait<b.wait?a:b);const q=h.soon.reduce((a,b)=>a+b.qty,0),g=h.soon.reduce((a,b)=>a+b.gain,0);
 return `${num(q,0)} shares turn long-term on ${fdate(l.lt)}${l.wait>0?`, ${l.wait} days away`:''}. Waiting would cut the rate on their ${inr(g)} gain from ${c0.stcg}% to ${c0.ltcg}%, roughly ${inr(h.save)} less tax.`}


/* ---------- data views ---------- */
function view(){
 if(!P)return{...DEMO,demo:true};
 const lots={},watch={},px={};
 (P.lots||[]).forEach(l=>{if(l&&l.id)lots[l.id]=l});
 (P.watch||[]).forEach(w=>{if(w&&w.sym)watch[sid(w.sym)]=w});
 for(const [k,v] of Object.entries((M&&M.stocks)||{}))if(v&&Array.isArray(v.c)&&Array.isArray(v.d))px[sid(k)]={...v,sym:norm(k)};else if(v)px[sid(k)]={sym:norm(k),news:v.news||[]};
 return{cfg:{main:{...(P.settings||{}),cash:P.cash}},lots,watch,px};
}
const cfg=d=>{const o={...DEF,...((d||view()).cfg.main||{})};for(const k in DEF){const v=Number(o[k]);o[k]=o[k]!==''&&o[k]!=null&&isFinite(v)?v:DEF[k]}return o};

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
 catch(e){if(e.status===404&&!(await repoExists())){throw e}if(e.status===404){P={cash:0,lots:[],watch:[],settings:{}};sha=null}else throw e}
 P.lots=P.lots||[];P.watch=P.watch||[];P.settings=P.settings||{};
}
async function repoExists(){try{await gh('');return true}catch(e){return false}}
async function loadMarket(){
 try{M=await (await gh('/contents/data/market.json',{accept:'application/vnd.github.raw+json'})).json();loadedAt=Date.now()}
 catch(e){if(e.status===404)M={stocks:{},errors:{}};else throw e}
}
async function loadAll(){
 if(!conn)return;setSync('Loading your data from GitHub…');
 try{await loadPortfolio();await loadMarket();syncLine();fillSettings(true)}
 catch(e){P=null;M=null;setSync('Couldn\'t load your data: '+why(e))}
 render();
}
function syncLine(){
 if(!P){setSync('Not connected. Showing sample data.');return}
 const up=M&&M.updated?new Date(M.updated):null,errs=Object.keys((M&&M.errors)||{});
 setSync(`Connected to ${conn.owner}/${conn.repo}. `+(up?`Prices and news updated ${up.toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}. `:'No prices fetched yet. ')+'The update job runs every weekday at 5:15 PM.'+(errs.length?` ${errs.length} ${errs.length>1?'stocks':'stock'} had fetch problems, see Data.`:''));
}
function save(mut,msg,after){
 if(!P){toast('Connect your data repo in Data first.');return Promise.resolve(false)}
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
function expectPrices(sym){if(M&&M.stocks&&M.stocks[norm(sym)]&&M.stocks[norm(sym)].c)return'';clearTimeout(pending);pending=setTimeout(async()=>{try{await loadMarket();syncLine();render()}catch(e){}},240000);return' Its prices and news arrive in a few minutes, once the update job runs.'}

/* ---------- render ---------- */
const ago=iso=>{if(!iso)return'';const h=(Date.now()-new Date(iso))/36e5;return h<1?'just now':h<24?Math.floor(h)+' h ago':Math.floor(h/24)+' d ago'};
const safeUrl=u=>/^https:\/\//.test(String(u||''))?String(u):null;
function render(){
 const data=view(),c0=cfg(data),isDemo=!!data.demo;$('demoBar').hidden=!isDemo;
 document.querySelectorAll('#lotForm button,#cashForm button,#watchForm button,#setForm button').forEach(b=>{if(b.id!=='fCancel')b.disabled=isDemo});
 const syms=[...new Set([...Object.values(data.lots).map(l=>norm(l.sym)),...Object.values(data.watch).map(w=>norm(w.sym))])].filter(Boolean);
 an={};syms.forEach(s=>{an[s]=analyze(s,data,c0);const p=data.px[sid(s)];an[s].news=(p&&p.news)||[];an[s].name=p&&p.name});
 const H=holdings(data,c0),held=new Set(H.map(h=>h.sym)),HM=Object.fromEntries(H.map(h=>[h.sym,h]));
 const hv=H.reduce((a,h)=>a+(h.value??h.cost),0),cost=H.reduce((a,h)=>a+h.cost,0),pl=H.reduce((a,h)=>a+(h.pl??0),0),unpriced=H.filter(h=>h.value==null).length;
 const asOf=Object.values(an).filter(a=>!a.none).map(a=>a.date).sort().pop();
 $('figs').innerHTML=[
  [inr(hv+c0.cash),'Total, holdings plus cash'],[inr(hv),unpriced?`Holdings (${unpriced} at cost, no price yet)`:'Holdings at last close'],
  [`<span class="${pl>=0?'g':'l'}">${inr(pl)}</span>`,`Unrealised gain, ${cost?pct(pl/cost*100):'0%'} on ${inr(cost)}`],[inr(c0.cash),'Cash available']
 ].map(([b,s])=>`<div class="fig"><b>${b}</b><span>${esc(s)}</span></div>`).join('');
 const A=Object.values(an),sells=A.filter(a=>a.sig==='Sell'&&held.has(a.sym)),buys=A.filter(a=>a.sig==='Buy'),none=A.filter(a=>a.none);
 const parts=[];if(sells.length)parts.push(`${sells.length} of your holdings ${sells.length>1?'show':'shows'} a sell signal`);if(buys.length)parts.push(`${buys.length} ${buys.length>1?'stocks show':'stock shows'} a buy signal`);
 $('find').textContent=!syms.length?'Add what you hold and what you\'re watching. Prices and news then update every weekday by themselves.':(parts.length?parts.join(', and ')+'.':'No strong signals right now; everything reads as Hold.')+(asOf?` Closes as of ${fdate(asOf)}.`:'')+(none.length?` ${none.length} ${none.length>1?'stocks are':'stock is'} waiting for prices.`:'');

 const rank=a=>a.none?9:a.sig==='Sell'&&held.has(a.sym)?0:a.sig==='Buy'?1:a.sig==='Hold'?2:3;
 const list=A.sort((x,y)=>rank(x)-rank(y)||(y.score??0)-(x.score??0));
 if(!list.length){$('sigList').innerHTML='<div class="empty">Nothing to check yet. Add a holding or a watchlist stock below.</div>';$('detail').hidden=true}
 else{
  if(!sel||!an[sel])sel=list[0].sym;
  $('sigList').innerHTML=list.map(a=>{const h=HM[a.sym];let tx='';
   if(h&&!a.none){const w=waitText(h,c0);tx=a.sig==='Sell'&&w?`<span class="warn">${esc(w)}</span>`:(h.pl<0?`Selling today books a ${inr(-h.pl)} loss, so no tax.`:`If sold today: about ${inr(h.tax)} tax on a ${inr(h.pl)} gain.`)+(h.next?` Long-term from ${fdate(h.next)}.`:' All long-term.')}
   else if(!h&&a.sig==='Buy'&&c0.cash>0)tx=`Your cash covers up to ${num(Math.floor(c0.cash/a.last),0)} shares.`;
   const top=a.none?'Waiting for prices from the daily update.':!a.reasons.length?`Only ${a.n} days of prices, too few for a signal.`:(t=>t.h+': '+t.t)(a.reasons.find(r=>r.v!==0&&(a.sig==='Buy'?r.v>0:a.sig==='Sell'?r.v<0:true))||a.reasons[0]);
   const nw=a.news[0];
   return `<button type="button" class="sig" data-s="${esc(a.sym)}" aria-current="${a.sym===sel}"><span class="sym">${esc(a.sym)}<small>${h?'Holding':'Watching'}</small></span>
   <span class="pxc">${a.none?'<small>No price yet</small>':`${inr(a.last,2)}<small class="${a.chg>=0?'up':'dn'}">${pct(a.chg)} on ${fdate(a.date)}${a.stale?', out of date':''}</small>`}</span>
   <span class="chip ${a.none?'none':a.sig}">${a.none?'No data':a.sig}</span>
   <span><span class="why">${esc(top)}</span>${tx?`<span class="tx" style="display:block">${tx}</span>`:''}${nw?`<span class="hl">News ${esc(ago(nw.at))}: ${esc(nw.t)}</span>`:''}</span></button>`}).join('');
  renderDetail(c0,HM);
 }

 if(!H.length)$('holdTable').innerHTML='<div class="empty">No holdings yet. Add each purchase above as a lot.</div>';
 else $('holdTable').innerHTML=`<table class="stack"><thead><tr><th>Symbol</th><th class="n">Qty</th><th class="n">Avg price</th><th class="n">Last</th><th class="n">Value</th><th class="n">Gain</th><th>Long-term</th><th></th></tr></thead><tbody>${H.map(h=>`
  <tr><td><b>${esc(h.sym)}</b></td><td class="n">${num(h.qty,0)}</td><td class="n">${inr(h.avg,2)}</td><td class="n">${h.last!=null?inr(h.last,2):'No price'}</td><td class="n">${h.value!=null?inr(h.value):''}</td><td class="n ${h.pl>=0?'up':'dn'}">${h.pl!=null?inr(h.pl)+' '+pct(h.pl/h.cost*100):''}</td><td>${h.next?'Short-term until '+fdate(h.next):'All long-term'}</td><td></td></tr>
  ${h.lots.map(l=>`<tr class="lot"><td>Bought ${fdate(l.date)}</td><td class="n">${num(l.qty,0)}</td><td class="n">${inr(l.price,2)}</td><td></td><td></td><td class="n ${l.gain>=0?'up':'dn'}">${l.gain!=null?inr(l.gain):''}</td><td>${l.isLT?'Long-term':'Long-term from '+fdate(l.lt)}</td><td>${isDemo?'':`<button type="button" class="sm" data-edit="${esc(l.id)}">Edit</button> <button type="button" class="sm" data-del="${esc(l.id)}">Delete</button>`}</td></tr>`).join('')}`).join('')}</tbody></table>`;
 const tot=hv+c0.cash;
 $('alloc').innerHTML=tot>0?`<h3>Where your money sits</h3>`+[...H.map(h=>[h.sym,h.value??h.cost,'']),['Cash',c0.cash,'cash']].map(([s,v,k])=>`<div class="bar ${k}"><span>${esc(s)}</span><i style="width:${Math.max(.5,v/tot*100).toFixed(1)}%"></i><span>${(v/tot*100).toFixed(1)}%</span></div>`).join(''):'';

 const W=Object.values(data.watch);
 $('watchList').innerHTML=W.length?W.map(w=>`<li>${esc(norm(w.sym))}${w.note?` <span>${esc(w.note)}</span>`:''}${isDemo?'':`<button type="button" aria-label="Remove ${esc(w.sym)}" data-unwatch="${esc(norm(w.sym))}">×</button>`}</li>`).join(''):'<li style="border-style:dashed;padding:8px 14px">Nothing on your watchlist yet</li>';
 const ideas=W.map(w=>an[norm(w.sym)]).filter(a=>a&&a.sig==='Buy'&&!held.has(a.sym));
 $('ideas').innerHTML=ideas.length?`<h3 style="margin-top:22px">Buy ideas</h3><table><thead><tr><th>Symbol</th><th class="n">Last</th><th>Signs</th><th class="n">Your cash covers</th></tr></thead><tbody>${ideas.map(a=>`<tr><td><b>${esc(a.sym)}</b></td><td class="n">${inr(a.last,2)}</td><td>${esc(signs(a))}</td><td class="n">${num(Math.floor(c0.cash/a.last),0)} shares</td></tr>`).join('')}</tbody></table>`:'';

 const errs=(M&&M.errors)||{};
 $('coverage').innerHTML=syms.length?`<table class="stack"><thead><tr><th>Symbol</th><th class="n">Days</th><th>Latest close</th><th>Status</th></tr></thead><tbody>${syms.map(s=>{const a=an[s];
  const st=errs[s]&&a.none?'<span class="bad">Fetch failed. Check the symbol.</span>':a.none?'<span class="bad">Waiting for the update job</span>':a.stale?'<span class="bad">Out of date</span>':a.n<200?`<span class="bad">${a.n} days, short of 200</span>`:'<span class="ok">Ready</span>';
  return `<tr><td><b>${esc(s)}</b></td><td class="n">${a.none?0:a.n}</td><td>${a.none?'':fdate(a.date)+' · '+inr(a.last,2)}</td><td>${st}</td></tr>`}).join('')}</tbody></table>`:'';
 fillSettings(false);
}

function renderDetail(c0,HM){
 const a=an[sel];$('detail').hidden=!a;if(!a)return;const h=HM[a.sym];
 $('dTitle').textContent=(a.name&&a.name!==a.sym?a.name+' · ':'')+(a.none?`${a.sym}: no prices yet`:`${a.sym}: ${a.sig}. ${signs(a)[0].toUpperCase()+signs(a).slice(1)}.`);
 $('dNews').innerHTML=a.news.length?a.news.map(n=>{const u=safeUrl(n.u);return `<li>${u?`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n.t)}</a>`:esc(n.t)}<small>${esc(n.s||'')}${n.at?' · '+esc(ago(n.at)):''}</small></li>`}).join(''):`<li><small>${view().demo?'Headlines show here once you connect your data.':'No headlines from the last three weeks.'}</small></li>`;
 if(a.none){$('dFacts').innerHTML='';$('tFacts').innerHTML='';$('dReasons').innerHTML='<li class="z">Prices arrive with the next run of the update job.</li>';$('dTax').innerHTML='';drawCharts();return}
 const L=k=>k[a.n-1],f=(v,dp=2)=>v==null?'Not enough data':inr(v,dp);
 const box=x=>x.map(([k,v])=>`<div>${k}<b>${esc(v)}</b></div>`).join('');
 $('dFacts').innerHTML=box([['Last close',`${inr(a.last,2)} on ${fdate(a.date)}`],['Low and high, past 12 months',`${inr(a.lo)} to ${inr(a.hi)}`]]);
 $('tFacts').innerHTML=box([['2-month average (50-day)',f(L(a.s50))],['10-month average (200-day)',f(L(a.s200))],['RSI 14',L(a.r)==null?'Not enough data':L(a.r).toFixed(1)],['MACD vs signal',L(a.sg)==null?'Not enough data':num(L(a.m))+' vs '+num(L(a.sg))]]);
 $('dReasons').innerHTML=a.reasons.map(r=>`<li class="${r.v>0?'p':r.v<0?'m':'z'}"><span class="vh">${r.v>0?'Good sign. ':r.v<0?'Warning. ':'Neutral. '}</span><b>${esc(r.h)}:</b> ${esc(r.t)}</li>`).join('')+(a.stale?'<li class="z bad">These closes are more than 5 days old. Check the update job in your data repo.</li>':'');
 if(h){const w=waitText(h,c0);
  $('dTax').innerHTML=`<h3 style="margin-top:18px">If you sold all ${num(h.qty,0)} shares today</h3>
  <div class="facts"><div>Short-term gain<b>${inr(h.st)}</b></div><div>Long-term gain<b>${inr(h.lt)}</b></div><div>Estimated tax<b>${inr(h.tax)}</b></div><div>Exemption used<b>${inr(h.covered)}</b></div></div>
  ${w?`<p class="warn">${esc(w)}</p>`:''}${h.st<0?'<p>A short-term loss can be set against any capital gain this year.</p>':''}${h.lt<0?'<p>A long-term loss can only be set against long-term gains.</p>':''}`}
 else $('dTax').innerHTML=c0.cash>0?`<p style="margin-top:14px">Not held. Your cash covers up to ${num(Math.floor(c0.cash/a.last),0)} shares at the last close.</p>`:'';
 drawCharts();
}
function drawCharts(){
 const a=an[sel],svg=$('chart'),rs=$('rsiChart');if(!a||a.none){svg.innerHTML='';rs.innerHTML='';return}
 const w=svg.clientWidth||600,h=250,R=104,Lp=8,T=14,B=24,k=Math.max(0,a.n-250),idx=[];for(let i=k;i<a.n;i++)idx.push(i);
 const vals=idx.flatMap(i=>[a.c[i],a.s50[i],a.s200[i]]).filter(v=>v!=null);const mn=Math.min(...vals),mx=Math.max(...vals),pd=(mx-mn)*.06||1;
 const X=i=>Lp+(i-k)/Math.max(1,a.n-1-k)*(w-Lp-R),Y=v=>T+(1-(v-mn+pd)/(mx-mn+2*pd))*(h-T-B);
 const path=(arr,yf)=>{let s='',on=false;for(const i of idx){const v=arr[i];if(v==null){on=false;continue}s+=(on?'L':'M')+X(i).toFixed(1)+' '+yf(v).toFixed(1);on=true}return s};
 const labs=[[a.c,'Price','ln-p','var(--ink)'],[a.s50,'2-month avg','ln-a','var(--slate)'],[a.s200,'10-month avg','ln-b','var(--acc)']].filter(x=>x[0][a.n-1]!=null).map(x=>({...x,y:Y(x[0][a.n-1])})).sort((p,q)=>p.y-q.y);
 for(let i=1;i<labs.length;i++)if(labs[i].y-labs[i-1].y<15)labs[i].y=labs[i-1].y+15;
 const gl=[0,.5,1].map(f=>{const v=mn-pd+f*(mx-mn+2*pd),y=Y(v);return `<line x1="${Lp}" x2="${w-R}" y1="${y}" y2="${y}"/><text class="t" x="${Lp+2}" y="${y-4}">${esc(inr(v))}</text>`}).join('');
 svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.setAttribute('height',h);
 svg.innerHTML=`<g class="grid">${gl}</g>`+labs.map(l=>`<path class="${l[2]}" d="${path(l[0],Y)}"/>`).join('')+labs.map(l=>`<text class="tl" x="${w-R+6}" y="${l.y+4}" fill="${l[3]}">${esc(l[1])}</text>`).join('')
  +`<text class="t" x="${Lp}" y="${h-6}">${esc(fdate(a.d[k]))}</text><text class="t" x="${w-R}" y="${h-6}" text-anchor="end">${esc(fdate(a.d[a.n-1]))}</text>`;
 const c0=cfg(),rh=96,RT=8,RB=8,RY=v=>RT+(1-v/100)*(rh-RT-RB);rs.setAttribute('viewBox',`0 0 ${w} ${rh}`);rs.setAttribute('height',rh);
 const lv=a.r[a.n-1];
 rs.innerHTML=`<g class="grid">${[c0.lo,c0.hi].map(v=>`<line x1="${Lp}" x2="${w-R}" y1="${RY(v)}" y2="${RY(v)}" stroke-dasharray="4 4"/><text class="t" x="${w-R+6}" y="${RY(v)+4}">${v}</text>`).join('')}</g><path class="ln-a" d="${path(a.r,RY)}"/>`
  +(lv!=null?`<text class="tl" x="${Lp+2}" y="${RT+12}" fill="var(--slate)">RSI ${lv.toFixed(0)} (above ${c0.hi}: rose fast, below ${c0.lo}: fell fast)</text>`:'');
}

const ro=new ResizeObserver(()=>drawCharts());ro.observe($('chartBox'));

/* ---------- settings ---------- */
const SF={sStcg:'stcg',sLtcg:'ltcg',sEx:'exempt',sBooked:'booked',sCess:'cess',sLo:'lo',sHi:'hi'};
function fillSettings(force){const c0=cfg();if(force||(!dirty&&!$('setForm').contains(document.activeElement)))for(const id in SF)$(id).value=c0[SF[id]];
 if(force||document.activeElement!==$('cCash'))$('cCash').value=c0.cash||''}
$('setForm').addEventListener('input',()=>{dirty=true});

function toast(msg,undo){const t=$('toast');t.querySelector('span').textContent=msg;const b=t.querySelector('button');b.hidden=!undo;b.onclick=()=>{t.hidden=true;if(undo)undo()};t.hidden=false;clearTimeout(toast.k);toast.k=setTimeout(()=>{t.hidden=true},8000)}
const setSync=t=>{$('sync').textContent=t};

/* ---------- events ---------- */
$('fDate').value=today();
const resetLot=()=>{editId=null;$('lotForm').reset();$('fDate').value=today();$('fAdd').textContent='Add lot';$('fCancel').hidden=true};
$('lotForm').addEventListener('submit',e=>{e.preventDefault();
 const sym=norm($('fSym').value),qty=+$('fQty').value,price=+$('fPrice').value,date=$('fDate').value;
 if(!sym||!/^[A-Z0-9&_\-.]+$/.test(sym)){toast('Enter a symbol such as INFY, or INFY.BO for BSE.');return}
 if(!(qty>0)||!(price>0)||!date){toast('Fill in quantity, price and date.');return}
 if(date>today()){toast('The buy date is in the future.');return}
 const id=editId||newId(),was=editId,lot={id,sym,qty,price,date};
 save(p=>{const i=p.lots.findIndex(l=>l.id===id);if(i>=0)p.lots[i]=lot;else p.lots.push(lot)},`${was?'Edit':'Add'} ${sym} lot`,()=>{sel=sym;resetLot();toast((was?`Updated ${sym}.`:`Added ${num(qty,0)} ${sym}.`)+expectPrices(sym))})});
$('fCancel').onclick=resetLot;
$('cashForm').addEventListener('submit',e=>{e.preventDefault();const v=+$('cCash').value||0;save(p=>{p.cash=v},'Update cash',()=>toast('Cash set to '+inr(v)))});
$('setForm').addEventListener('submit',e=>{e.preventDefault();const o={};for(const id in SF){const v=$(id).value;if(v!=='')o[SF[id]]=+v}
 save(p=>{p.settings={...p.settings,...o}},'Update settings',()=>{dirty=false;toast('Settings saved')})});
$('watchForm').addEventListener('submit',e=>{e.preventDefault();const sym=norm($('wSym').value);
 if(!sym||!/^[A-Z0-9&_\-.]+$/.test(sym)){toast('Enter a symbol such as TCS, or TCS.BO for BSE.');return}
 const note=$('wNote').value.trim();
 save(p=>{p.watch=p.watch.filter(w=>norm(w.sym)!==sym);p.watch.push({sym,note})},`Watch ${sym}`,()=>{$('watchForm').reset();toast(`Watching ${sym}.`+expectPrices(sym))})});

$('connForm').addEventListener('submit',e=>{e.preventDefault();
 const tk=$('gToken').value.trim()||(conn&&conn.token)||'';if(!tk){toast('Paste your token first.');return}
 conn={owner:$('gOwner').value.trim(),repo:$('gRepo').value.trim(),token:tk};
 try{localStorage.setItem(CK,JSON.stringify(conn))}catch(err){}
 $('gToken').value='';$('gToken').placeholder='Saved in this browser';loadAll()});
$('gForget').onclick=()=>{try{localStorage.removeItem(CK)}catch(err){}conn=null;P=null;M=null;sha=null;$('gToken').value='';$('gToken').placeholder='github_pat_…';setSync('Token removed from this browser. Showing sample data.');render()};
$('fetchNow').onclick=async()=>{if(!P){toast('Connect your data repo first.');return}
 try{await gh('/actions/workflows/update.yml/dispatches',{method:'POST',body:JSON.stringify({ref:'main'})});toast('Update started. New prices and news arrive in a few minutes.');expectPrices('__none__')}
 catch(e){toast(e.status===403||e.status===404?'The token needs Actions read and write to start the job. You can also run it from the Actions tab on GitHub.':'Couldn\'t start the job: '+why(e))}};
document.addEventListener('visibilitychange',async()=>{if(document.visibilityState==='visible'&&P&&Date.now()-loadedAt>6e5){try{await loadMarket();syncLine();render()}catch(e){}}});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.s){sel=b.dataset.s;render();$('detail').scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}
 else if(b.dataset.edit){const l=(P.lots||[]).find(x=>x.id===b.dataset.edit);if(!l)return;editId=l.id;$('fSym').value=l.sym;$('fQty').value=l.qty;$('fPrice').value=l.price;$('fDate').value=l.date;$('fAdd').textContent='Save lot';$('fCancel').hidden=false;$('fSym').focus()}
 else if(b.dataset.del){const l=(P.lots||[]).find(x=>x.id===b.dataset.del);if(!l)return;
  save(p=>{p.lots=p.lots.filter(x=>x.id!==l.id)},`Delete ${l.sym} lot`,()=>toast(`Deleted ${num(l.qty,0)} ${l.sym} bought ${fdate(l.date)}`,()=>save(p=>{p.lots.push(l)},`Restore ${l.sym} lot`)))}
 else if(b.dataset.unwatch){const s=b.dataset.unwatch,w=(P.watch||[]).find(x=>norm(x.sym)===s);if(!w)return;
  save(p=>{p.watch=p.watch.filter(x=>norm(x.sym)!==s)},`Unwatch ${s}`,()=>toast(`Removed ${s}`,()=>save(p=>{p.watch.push(w)},`Watch ${s}`)))}
});

/* ---------- start ---------- */
try{conn=JSON.parse(localStorage.getItem(CK))}catch(e){conn=null}
if(conn&&conn.token){$('gOwner').value=conn.owner||'';$('gRepo').value=conn.repo||'portfolio-data';$('gToken').placeholder='Saved in this browser';$('gToken').required=false;loadAll()}
else{conn=null;setSync('Not connected. Showing sample data.');fillSettings(true);render()}
}
