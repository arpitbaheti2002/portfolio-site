'use strict';
{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const GH='https://api.github.com',CK='pf-github';
let conn=null,P=null,sha=null,M=null,TR=null,editId=null,saving=Promise.resolve(),loadedAt=0;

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
 P.lots=P.lots||[];P.watch=Array.isArray(P.watch)?P.watch:[];if(!P.watchSkip||typeof P.watchSkip!=='object')P.watchSkip={};
}
async function loadMarket(){
 try{M=await (await gh('/contents/data/market.json',{accept:'application/vnd.github.raw+json'})).json();loadedAt=Date.now()}
 catch(e){if(e.status===404)M={stocks:{}};else throw e}
 try{TR=await (await gh('/contents/data/track.json',{accept:'application/vnd.github.raw+json'})).json()}catch(e){TR=null}
}
async function loadAll(){
 setSync('Loading…');
 try{await loadPortfolio();await loadMarket();syncLine()}
 catch(e){P=null;M=null;setSync('Couldn\'t load your data: '+why(e))}
 render();
}
function syncLine(){
 const up=M&&M.updated?new Date(M.updated):null;
 setSync(up?`Prices last updated ${up.toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}. They refresh every weekday at the 9:15 AM open, using the last finished day.`:'No prices yet. They arrive with the next daily update.');
}
/* Only lots, cash, the watchlist and watchSkip are changed here; settings in the file are kept as they are. */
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

/* ---------- render ---------- */
function stock(sym){return M&&M.stocks&&M.stocks[sym]}
function lastDate(sym){const s=stock(sym);return s&&Array.isArray(s.d)&&s.d.length?s.d[s.d.length-1]:null}
const signs=a=>{const z=a.reasons.length-a.good-a.bad,pl=(k,w)=>`${k} ${w}${k===1?'':'s'}`;return [a.good&&pl(a.good,'good sign'),a.bad&&pl(a.bad,'warning'),z&&pl(z,'neutral')].filter(Boolean).join(', ')};
function verdictCell(h){if(!h.an)return h.last==null?'<span class="mut">None</span>':'<span class="mut">Too little data</span>';
 return `<button type="button" class="chip ${h.an.sig}" data-ana="${esc(h.sym)}" aria-expanded="${ana.has(h.sym)}">${h.an.sig} <small>${ana.has(h.sym)?'▴':'▾'}</small></button>`}
function candleSvg(p,a){
 const N=Math.min(120,a.n),k=a.n-N,W=640,H=230,T=10,B=22,R=78,cw=(W-R)/N,
  lo=Math.min(...p.l.slice(k).map(Number),...[a.s50,a.s200].flatMap(x=>x.slice(k).filter(v=>v!=null))),
  hi=Math.max(...p.h.slice(k).map(Number),...[a.s50,a.s200].flatMap(x=>x.slice(k).filter(v=>v!=null))),pd=(hi-lo)*.05||1,
  Y=v=>T+(1-(v-lo+pd)/(hi-lo+2*pd))*(H-T-B),X=i=>(i-k+.5)*cw;
 let g='';for(let i=k;i<a.n;i++){const o=+p.o[i],c=+p.c[i],up=c>=o;g+=`<line class="wk" x1="${X(i).toFixed(1)}" x2="${X(i).toFixed(1)}" y1="${Y(+p.h[i]).toFixed(1)}" y2="${Y(+p.l[i]).toFixed(1)}"/><rect class="${up?'cu':'cd'}" x="${(X(i)-cw*.35).toFixed(1)}" width="${Math.max(1,cw*.7).toFixed(1)}" y="${Y(Math.max(o,c)).toFixed(1)}" height="${Math.max(1,Math.abs(Y(o)-Y(c))).toFixed(1)}"/>`}
 const line=(arr,cl)=>{let d='',on=false;for(let i=k;i<a.n;i++){const v=arr[i];if(v==null){on=false;continue}d+=(on?'L':'M')+X(i).toFixed(1)+' '+Y(v).toFixed(1);on=true}return d?`<path class="${cl}" d="${d}"/>`:''};
 const labs=[[a.s50,'2-month avg','ma1'],[a.s200,'10-month avg','ma2']].filter(x=>x[0][a.n-1]!=null).map(x=>({t:x[1],c:x[2],y:Y(x[0][a.n-1])})).sort((p,q)=>p.y-q.y);
 for(let i=1;i<labs.length;i++)if(labs[i].y-labs[i-1].y<14)labs[i].y=labs[i-1].y+14;
 return `<svg class="cand" viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily candles for the last ${N} trading days with 2-month and 10-month averages">
  <g class="grid">${[lo,(lo+hi)/2,hi].map(v=>`<line x1="0" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${W-R+6}" y="${Y(v)+4}">${esc(inr(v))}</text>`).join('')}</g>
  ${g}${line(a.s50,'ma1')}${line(a.s200,'ma2')}${labs.map(l=>`<text class="lab ${l.c}" x="2" y="${l.y-4}">${l.t}</text>`).join('')}
  <text class="ax" x="0" y="${H-6}">${esc(fdate(p.d[k]))}</text><text class="ax" x="${W-R}" y="${H-6}" text-anchor="end">${esc(fdate(p.d[a.n-1]))}</text></svg>`}
function anaRow(h,cs=8){const a=h.an,p=stock(h.sym);
 return `<tr class="ana"><td colspan="${cs}"><div class="anabox">
  <p class="verdict"><span class="chip ${a.sig}">${a.sig}</span> ${esc(signs(a))}. Here is each check:</p>
  ${candleSvg(p,a)}
  <ul class="reasons">${a.reasons.map(r=>`<li class="${r.v>0?'p':r.v<0?'m':'z'}"><span class="vh">${r.v>0?'Good sign. ':r.v<0?'Warning. ':'Neutral. '}</span><b>${esc(r.h)}${r.w>1?' (counts double)':''}:</b> ${esc(r.t)} <small>${esc(r.tech)}</small></li>`).join('')}</ul>
  ${h.news&&h.news.length?`<h4 class="nh">Recent news</h4><ul class="news">${h.news.slice(0,3).map(n=>`<li><a href="${/^https:\/\//.test(n.u)?esc(n.u):'#'}" target="_blank" rel="noopener noreferrer">${esc(n.t)}</a> <small>${esc(n.s||'')}${n.at?' · '+esc(fdate(n.at.slice(0,10))):''}</small></li>`).join('')}</ul>`:''}
  <p class="foot">Worked out from daily prices up to ${esc(fdate(lastDate(h.sym)))}. Buy needs at least 3 more points for than against, Sell at least 3 more against. Rule-based analysis, not investment advice.</p>
 </div></td></tr>`}
const sumRow=(h,cs)=>h.an?`<tr class="sum"><td colspan="${cs}"><b class="${h.an.sig}">${h.an.sig}:</b> ${esc(h.an.summary)}</td></tr>`:'';
const skipped=sym=>{const d=P.watchSkip&&P.watchSkip[sym];return !!d&&(Date.now()-new Date(d))/864e5<30};
const whyLine=a=>a.why&&a.why[0]?`${a.why[0].t} on ${fdate(a.why[0].d)}`:'';
function watchList(){
 const held=new Set(P.lots.filter(l=>l&&l.sym).map(l=>norm(l.sym))),seen=new Set(),L=[];
 for(const w of P.watch){if(!w||!w.sym)continue;const sym=norm(w.sym);if(seen.has(sym))continue;seen.add(sym);L.push({sym,note:String(w.note||''),auto:false,held:held.has(sym)})}
 for(const a of (M&&Array.isArray(M.auto)?M.auto:[])){if(!a||!a.sym)continue;const sym=norm(a.sym);if(seen.has(sym)||held.has(sym)||skipped(sym))continue;seen.add(sym);L.push({sym,note:whyLine(a),auto:true,src:a})}
 return L}
function renderWatch(){
 const W=watchList().map(w=>{const st=stock(w.sym),c=st&&Array.isArray(st.c)?st.c.map(Number):[],a=c.length>=30?analyse(st):null;
  return{...w,p:st,last:c.length?c[c.length-1]:null,chg:c.length>1?(c[c.length-1]/c[c.length-2]-1)*100:null,
   err:!c.length&&!!(M&&M.errors&&M.errors[w.sym]),news:st&&Array.isArray(st.news)?st.news:[],an:a&&!a.none?a:null}});
 const rank={Buy:0,Hold:1,Sell:2};W.sort((x,y)=>(x.an?rank[x.an.sig]:3)-(y.an?rank[y.an.sig]:3)||(y.an?y.an.score:0)-(x.an?x.an.score:0));
 $('watchTable').innerHTML=!W.length?'<div class="empty">Nothing on your watchlist yet. The daily scan adds stocks that stand out, and you can add your own below.</div>':
 `<table class="stack"><thead><tr><th>Stock</th><th class="n">Last price</th><th class="n">Day change</th><th>Verdict</th><th></th></tr></thead><tbody>${W.map(w=>`
  <tr class="row"><td><b>${esc(w.sym)}</b>${w.held?' <small class="mut">you hold this</small>':''}${w.note?`<small class="sub">${w.auto?'Added by the daily scan: ':''}${esc(w.note)}</small>`:''}</td>
  <td class="n">${w.last!=null?inr(w.last,2):w.err?'<span class="mut">Symbol not found</span>':'Waiting'}</td><td class="n ${w.chg>=0?'up':'dn'}">${w.chg!=null?pct(w.chg):''}</td>
  <td>${verdictCell(w)}</td><td class="btns">${w.auto?`<button type="button" class="sm" data-keep="${esc(w.sym)}" aria-label="Keep ${esc(w.sym)} on your watchlist">Keep</button> `:''}<button type="button" class="sm" data-unwatch="${esc(w.sym)}" data-auto="${w.auto?1:''}" aria-label="Remove ${esc(w.sym)} from watchlist">Remove</button></td></tr>
  ${sumRow(w,5)}${ana.has(w.sym)&&w.an?anaRow(w,5):''}`).join('')}</tbody></table>`;
 const sc=M&&M.scan;$('scanNote').textContent=sc&&sc.date?`Last scan: ${sc.scanned} large NSE companies on ${fdate(sc.date)}.${sc.error?' The latest scan failed, so this list is from the one before.':''}`:'';
 return W;
}
/* Nifty 50 closes, by date. */
function ixAt(d){const x=M&&M.index;if(!x||!Array.isArray(x.d)||!x.d.length||d<x.d[0])return null;let lo=0,hi=x.d.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(x.d[m]<=d)lo=m;else hi=m-1}return +x.c[lo]}
function ixNow(){const x=M&&M.index;return x&&Array.isArray(x.c)&&x.c.length?+x.c[x.c.length-1]:null}
/* The same money in the Nifty: each buy puts the same amount in on the same day, each sale takes the same amount out. */
function vsNifty(H){const now=ixNow();if(!now)return null;let units=0,val=0,sales=0;
 for(const h of H){h.nifty=0;let ok=true;for(const l of h.lots){const n=ixAt(l.date);if(!n){ok=false;break}h.nifty+=l.qty*l.price/n*now}
  if(!ok){h.nifty=null;continue}units+=h.nifty/now;val+=h.value??h.cost}
 for(const x of Array.isArray(P.sold)?P.sold:[]){const a=ixAt(x.buyDate),b=ixAt(x.sellDate);if(!a||!b)continue;units+=x.qty*x.buyPrice/a-x.qty*x.sellPrice/b;sales++}
 return{shadow:units*now,val,sales}}
const sp=x=>x==null?'':(x>=0?'+':'−')+Math.abs(x*100).toFixed(1)+'%';
/* Report card of buy ideas, kept by the daily job (track.js in portfolio-data). */
function winRate(){const s=TR&&TR.version===2&&TR.summary;return s&&s.closed?`${Math.round(s.winRate*100)}% <small>${s.wins} of ${s.closed}</small>`:'<small>No idea sold yet</small>'}
function renderTrack(){
 const S=TR&&TR.version===2&&TR.state,s=TR&&TR.summary;
 if(!S){$('trackSum').textContent='The report card starts with the next weekday run at the 9:15 AM open.';$('trackOpen').innerHTML=$('trackTable').innerHTML=$('trackLog').innerHTML='';return}
 const O=S.positions||[],C=(S.closed||[]).slice().reverse(),pd=S.pending,now=ixNow();
 $('trackSum').textContent=(s.closed?`${s.wins} of ${s.closed} closed ideas made money, a win rate of ${Math.round(s.winRate*100)}%, with an average return of ${sp(s.avgReturn)}.`:
  'No idea has been sold yet, so there is no win rate yet. An idea stays open until a sell rule closes it.')+
  ` ${O.length} open${pd?`, and ${pd.sym} waiting for a buy at up to ${inr(pd.limit,2)} until ${fdate(pd.until)}`:''}.`;
 $('trackOpen').innerHTML=!O.length?'':`<h3>Open</h3><table class="stack"><thead><tr><th>Stock</th><th>Bought</th><th class="n">Buy price</th><th class="n">Now</th><th class="n">Return</th><th class="n">Nifty since</th><th>Sells if it closes</th></tr></thead><tbody>${O.map(p=>{
  const last=lastPrice(p.sym),r=last!=null?last/p.entry-1:null,lvl=p.peak>=p.entry*1.15?[p.peak*.9,'10% under its best']:[p.entry*.9,'stop loss'];
  return `<tr class="row"><td><b>${esc(p.sym)}</b> <small>${num(p.qty)}</small></td><td>${fdate(p.opened)}</td><td class="n">${inr(p.entry,2)}</td><td class="n">${last!=null?inr(last,2):''}</td><td class="n ${r>=0?'up':'dn'}">${sp(r)}</td><td class="n">${p.index&&now?sp(now/p.index-1):''}</td><td>below ${inr(lvl[0],2)} <small class="sub">${lvl[1]}</small></td></tr>`}).join('')}</tbody></table>`;
 $('trackTable').innerHTML=!C.length?'':`<h3>Closed</h3><table class="stack"><thead><tr><th>Stock</th><th>Bought</th><th>Sold</th><th class="n">Days</th><th class="n">Return</th><th class="n">Nifty</th><th>Result</th></tr></thead><tbody>${C.map(c=>`
  <tr class="row"><td><b>${esc(c.sym)}</b> <small>${num(c.qty)}</small></td><td>${fdate(c.opened)} <small class="sub">${inr(c.entry,2)}</small></td><td>${fdate(c.closed)} <small class="sub">${inr(c.exit,2)}</small></td><td class="n">${c.days}</td>
  <td class="n ${c.ret>=0?'up':'dn'}">${sp(c.ret)}</td><td class="n">${sp(c.nifty)}</td><td><span class="chip ${c.win?'Buy':'Sell'}">${c.win?'Win':'Loss'}</span> <small class="sub">${esc(c.why)}</small></td></tr>`).join('')}</tbody></table>`;
 const L=(S.log||[]).slice(-12).reverse();
 $('trackLog').innerHTML=!L.length?'':`<details><summary>Recent activity</summary><ul class="news">${L.map(x=>`<li>${fdate(x.date)}: ${esc(x.text)}</li>`).join('')}</ul></details>`;
}
/* Today's idea, written by the daily job. */
function renderTrades(){
 const t=TR&&TR.version===2&&TR.today;
 if(!t){$('tradeList').innerHTML='<p class="mut">The first idea comes with the next weekday run at the 9:15 AM open.</p>';return}
 const chip={Buy:'Buy',Sell:'Sell',Bought:'Buy',Lapsed:'None',Waiting:'Hold',None:'None'},lbl={None:'No action'};
 $('tradeList').innerHTML=`<p class="mut">Based on the ${fdate(t.date)} close. Free cash ${inr(t.free)}${t.committed?`, after ${inr(t.committed)} set aside for open ideas in stocks you don't hold`:''}.</p>`+
  t.events.map(e=>`<div class="trade"><span class="chip ${chip[e.kind]||'None'}">${lbl[e.kind]||esc(e.kind)}</span><div><b>${esc(e.text)}</b>${e.detail?`<p>${esc(e.detail)}</p>`:''}${e.why&&e.why.length?`<ul>${e.why.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>`:''}</div></div>`).join('');
}
function renderSold(){const X=(Array.isArray(P.sold)?P.sold:[]).slice().sort((a,b)=>a.sellDate<b.sellDate?1:-1);
 $('soldBox').hidden=!X.length;if(!X.length)return;$('soldSum').textContent=`Past sales (${X.length})`;
 $('soldTable').innerHTML=`<table class="stack"><thead><tr><th>Stock</th><th>Bought</th><th>Sold</th><th class="n">Gain</th><th class="n">Nifty</th><th></th></tr></thead><tbody>${X.map(x=>{const a=ixAt(x.buyDate),b=ixAt(x.sellDate),g=x.qty*(x.sellPrice-x.buyPrice);
  return `<tr class="row"><td><b>${esc(x.sym)}</b> <small>${num(x.qty)}</small></td><td>${fdate(x.buyDate)} <small class="sub">${inr(x.buyPrice,2)}</small></td><td>${fdate(x.sellDate)} <small class="sub">${inr(x.sellPrice,2)}</small></td>
  <td class="n ${g>=0?'up':'dn'}">${inr(g)} <small>${sp(x.sellPrice/x.buyPrice-1)}</small></td><td class="n">${a&&b?sp(b/a-1):''}</td><td>${x.id?`<button type="button" class="sm" data-unsold="${esc(x.id)}">Remove</button>`:''}</td></tr>`}).join('')}</tbody></table>`}
function lastPrice(sym){const s=M&&M.stocks&&M.stocks[sym];return s&&Array.isArray(s.c)&&s.c.length?+s.c[s.c.length-1]:null}
function render(){
 const on=!!P;$('connect').hidden=on;$('holdings').hidden=!on;$('trades').hidden=!on;$('track').hidden=!on;$('watch').hidden=!on;$('gForget').hidden=!conn;
 if(!on){$('figs').innerHTML='';return}
 const g={};for(const l of P.lots){if(!l||!l.id)continue;const s=norm(l.sym);(g[s]??={sym:s,lots:[]}).lots.push({...l,qty:+l.qty,price:+l.price})}
 const H=Object.values(g).map(h=>{h.lots.sort((a,b)=>a.date<b.date?-1:1);h.qty=h.lots.reduce((a,l)=>a+l.qty,0);h.cost=h.lots.reduce((a,l)=>a+l.qty*l.price,0);h.avg=h.qty?h.cost/h.qty:0;
  h.last=lastPrice(h.sym);h.p=stock(h.sym);{const st=stock(h.sym);const a=st&&st.c?analyse(st):null;h.an=a&&!a.none?a:null}h.value=h.last!=null?h.qty*h.last:null;h.pl=h.value!=null?h.value-h.cost:null;h.lots.forEach(l=>{l.gain=h.last!=null?(h.last-l.price)*l.qty:null});return h})
  .sort((a,b)=>(b.value??b.cost)-(a.value??a.cost));
 const cost=H.reduce((a,h)=>a+h.cost,0),val=H.reduce((a,h)=>a+(h.value??h.cost),0),pl=H.reduce((a,h)=>a+(h.pl??0),0),pcost=H.reduce((a,h)=>a+(h.pl!=null?h.cost:0),0);
 const vn=vsNifty(H),vd=vn?vn.val-vn.shadow:0;
 $('niftyLine').textContent=vn&&vn.shadow>0?`If every buy had gone into the Nifty 50 the same day, and every sale had taken the same amount out, that money would be worth ${inr(vn.shadow)} today. Your holdings are worth ${inr(vn.val)}, so you're ${inr(Math.abs(vd))} ${vd>=0?'ahead':'behind'}.${vn.sales?` This counts ${vn.sales} past sale${vn.sales>1?'s':''}.`:''}`:'';
 $('figs').innerHTML=[[inr(val),'Current value'],[inr(cost),'Invested'],[`<span class="${pl>=0?'g':'l'}">${inr(pl)}</span>`,'Gain'+(pcost?' '+pct(pl/pcost*100):'')],[inr(+P.cash||0),'Cash available <button type="button" class="lnk" id="cashEdit">Edit</button>'],...(vn&&vn.shadow>0?[[`<span class="${vd>=0?'g':'l'}">${inr(Math.abs(vd))}</span> <small>${Math.abs((vn.val/vn.shadow-1)*100).toFixed(1)}%</small>`,(vd>=0?'Ahead of':'Behind')+' the Nifty 50']]:[]),[winRate(),'Report card win rate']]
  .map(([v,k])=>`<div class="fig"><b>${v}</b><span>${k}</span></div>`).join('');
 $('holdTable').innerHTML=!H.length?'<div class="empty">No holdings yet. Add your first purchase below.</div>':
 `<table class="stack"><thead><tr><th>Stock</th><th class="n">Qty</th><th class="n">Avg price</th><th class="n">Last price</th><th class="n">Value</th><th class="n">Gain</th><th>Verdict</th><th></th></tr></thead><tbody>${H.map(h=>`
  <tr class="row"><td><b>${esc(h.sym)}</b></td><td class="n">${num(h.qty)}</td><td class="n">${inr(h.avg,2)}</td><td class="n">${h.last!=null?inr(h.last,2):M&&M.errors&&M.errors[h.sym]?'No live price':'Waiting'}</td><td class="n">${h.value!=null?inr(h.value):inr(h.cost)+' <small>at cost</small>'}</td><td class="n ${h.pl>=0?'up':'dn'}">${h.pl!=null?inr(h.pl)+' <small>'+pct(h.pl/h.cost*100)+'</small>':''}${h.nifty?`<small class="sub">Same in Nifty ${pct((h.nifty/h.cost-1)*100)}</small>`:''}</td><td>${verdictCell(h)}</td>
  <td><button type="button" class="sm" data-open="${esc(h.sym)}" aria-expanded="${open.has(h.sym)}">${open.has(h.sym)?'Hide':h.lots.length+' purchase'+(h.lots.length>1?'s':'')}</button></td></tr>
  ${open.has(h.sym)?h.lots.map(l=>`<tr class="lot"><td>Bought ${fdate(l.date)}</td><td class="n">${num(l.qty)}</td><td class="n">${inr(l.price,2)}</td><td></td><td></td><td class="n ${l.gain>=0?'up':'dn'}">${l.gain!=null?inr(l.gain):''}</td><td></td><td><button type="button" class="sm" data-sell="${esc(l.id)}">Sold</button> <button type="button" class="sm" data-edit="${esc(l.id)}">Edit</button> <button type="button" class="sm" data-del="${esc(l.id)}">Delete</button></td></tr>`).join(''):''}${sumRow(h,8)}${ana.has(h.sym)&&h.an?anaRow(h):''}`).join('')}</tbody></table>`;
 renderWatch();renderTrades();renderTrack();renderSold();
}
const open=new Set(),ana=new Set();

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
 const id=editId||newId(),was=editId,lot={id,sym,qty,price,date};
 save(p=>{const i=p.lots.findIndex(l=>l.id===id);if(i>=0)p.lots[i]=lot;else p.lots.push(lot)},`${was?'Edit':'Add'} ${sym} lot`,()=>{resetLot();$('addBox').open=false;toast((was?`Updated ${sym}.`:`Added ${num(qty)} ${sym}.`)+expectPrice(sym))})});
$('watchForm').addEventListener('submit',e=>{e.preventDefault();
 const sym=norm($('wSym').value),note=$('wNote').value.trim().slice(0,120);
 if(!sym||!/^[A-Z0-9&_\-.]+$/.test(sym)){toast('Enter an NSE symbol such as TCS, or TCS.BO for BSE.');return}
 if(P.watch.some(w=>w&&norm(w.sym)===sym)){toast(`${sym} is already on your watchlist.`);return}
 save(p=>{p.watch=(Array.isArray(p.watch)?p.watch:[]).filter(w=>w&&norm(w.sym)!==sym);p.watch.push(note?{sym,note}:{sym})},`Watch ${sym}`,()=>{$('watchForm').reset();toast(`Watching ${sym}.`+expectPrice(sym))})});
$('cashForm').addEventListener('submit',e=>{e.preventDefault();const v=+$('cashIn').value;
 if(!(v>=0)||$('cashIn').value===''){toast('Enter your cash as a number, such as 25000.');return}
 save(p=>{p.cash=Math.round(v*100)/100},`Set cash to ${v}`,()=>{$('cashForm').hidden=true;toast(`Cash set to ${inr(v,2)}.`)})});
let sellId=null;
$('sellForm').addEventListener('submit',e=>{e.preventDefault();
 const l=P.lots.find(x=>x.id===sellId);if(!l){$('sellForm').hidden=true;return}
 const qty=+$('sQty').value,price=+$('sPrice').value,date=$('sDate').value;
 if(!(qty>0)||qty>+l.qty+1e-9){toast(`Enter a quantity up to ${num(l.qty,4)}.`);return}
 if(!(price>0)||!date){toast('Fill in the sell price and date.');return}
 if(date<l.date||date>today()){toast('The sell date has to be between the buy date and today.');return}
 const rec={id:newId(),sym:norm(l.sym),qty,buyPrice:+l.price,buyDate:l.date,sellPrice:price,sellDate:date},amt=Math.round(qty*price*100)/100;
 save(p=>{const i=p.lots.findIndex(x=>x.id===l.id);if(i<0)return;const left=Math.round((+p.lots[i].qty-qty)*1e4)/1e4;if(left>0)p.lots[i]={...p.lots[i],qty:left};else p.lots.splice(i,1);
  p.sold=(Array.isArray(p.sold)?p.sold:[]).concat(rec);p.cash=Math.round(((+p.cash||0)+amt)*100)/100},`Sold ${qty} ${rec.sym}`,
  ()=>{$('sellForm').hidden=true;sellId=null;toast(`Recorded the sale of ${num(qty,4)} ${rec.sym} and added ${inr(amt)} to your cash.`,()=>save(p=>{const i=p.lots.findIndex(x=>x.id===l.id);if(i>=0)p.lots[i]=l;else p.lots.push(l);p.sold=(p.sold||[]).filter(x=>x.id!==rec.id);p.cash=Math.round(((+p.cash||0)-amt)*100)/100},`Undo sale of ${rec.sym}`))})});
$('sellCancel').onclick=()=>{$('sellForm').hidden=true;sellId=null};
$('cashCancel').onclick=()=>{$('cashForm').hidden=true};
$('fCancel').onclick=()=>{resetLot();$('addBox').open=false};

$('connForm').addEventListener('submit',e=>{e.preventDefault();
 conn={owner:$('gOwner').value.trim(),repo:$('gRepo').value.trim(),token:$('gToken').value.trim()};
 try{localStorage.setItem(CK,JSON.stringify(conn))}catch(err){}
 $('gToken').value='';loadAll()});
$('gForget').onclick=()=>{try{localStorage.removeItem(CK)}catch(err){}conn=null;P=null;M=null;sha=null;setSync('Disconnected. The token was removed from this browser.');render()};
document.addEventListener('visibilitychange',async()=>{if(document.visibilityState==='visible'&&P&&Date.now()-loadedAt>6e5){try{await loadMarket();syncLine();render()}catch(e){}}});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.ana){const s=b.dataset.ana;ana.has(s)?ana.delete(s):ana.add(s);render()}
 else if(b.id==='cashEdit'){$('cashIn').value=+P.cash||0;$('cashForm').hidden=false;$('cashIn').focus()}
 else if(b.dataset.unwatch){const sym=b.dataset.unwatch;
  if(b.dataset.auto){save(p=>{p.watchSkip={...(p.watchSkip||{}),[sym]:today()}},`Hide ${sym} from the automatic watchlist`,()=>toast(`Removed ${sym}. The scan won't add it again for 30 days`,()=>save(p=>{const k={...(p.watchSkip||{})};delete k[sym];p.watchSkip=k},`Show ${sym} again`)));return}
  const w=P.watch.find(x=>x&&norm(x.sym)===sym);if(!w)return;
  save(p=>{p.watch=(p.watch||[]).filter(x=>x&&norm(x.sym)!==sym)},`Unwatch ${sym}`,()=>toast(`Removed ${sym} from your watchlist`,()=>save(p=>{(p.watch=Array.isArray(p.watch)?p.watch:[]).push(w)},`Watch ${sym}`)))}
 else if(b.dataset.keep){const sym=b.dataset.keep,a=(M&&M.auto||[]).find(x=>x&&norm(x.sym)===sym),note=a&&whyLine(a)?'Picked by the scan: '+whyLine(a):'';
  save(p=>{p.watch=(Array.isArray(p.watch)?p.watch:[]).filter(w=>w&&norm(w.sym)!==sym);p.watch.push(note?{sym,note}:{sym})},`Keep ${sym} on the watchlist`,()=>toast(`${sym} stays on your watchlist until you remove it.`))}
 else if(b.dataset.open){const s=b.dataset.open;open.has(s)?open.delete(s):open.add(s);render()}
 else if(b.dataset.edit){const l=P.lots.find(x=>x.id===b.dataset.edit);if(!l)return;editId=l.id;$('fSym').value=l.sym;$('fQty').value=l.qty;$('fPrice').value=l.price;$('fDate').value=l.date;
  $('fAdd').textContent='Save';$('addSum').textContent='Edit purchase';$('fCancel').hidden=false;$('addBox').open=true;$('fSym').focus()}
 else if(b.dataset.sell){const l=P.lots.find(x=>x.id===b.dataset.sell);if(!l)return;sellId=l.id;
  $('sellHead').textContent=`Sold ${l.sym} bought ${fdate(l.date)} at ${inr(+l.price,2)}`;$('sQty').value=l.qty;$('sQty').max=l.qty;$('sPrice').value=lastPrice(norm(l.sym))??'';$('sDate').value=today();$('sellForm').hidden=false;$('sQty').focus()}
 else if(b.dataset.unsold){const x=(P.sold||[]).find(y=>y.id===b.dataset.unsold);if(!x)return;
  save(p=>{p.sold=(p.sold||[]).filter(y=>y.id!==x.id)},`Remove ${x.sym} sale record`,()=>toast(`Removed the ${x.sym} sale record. Holdings and cash are unchanged.`,()=>save(p=>{(p.sold=Array.isArray(p.sold)?p.sold:[]).push(x)},`Restore ${x.sym} sale record`)))}
 else if(b.dataset.del){const l=P.lots.find(x=>x.id===b.dataset.del);if(!l)return;
  save(p=>{p.lots=p.lots.filter(x=>x.id!==l.id)},`Delete ${l.sym} lot`,()=>toast(`Deleted ${num(l.qty)} ${l.sym} bought ${fdate(l.date)}`,()=>save(p=>{p.lots.push(l)},`Restore ${l.sym} lot`)))}
});

/* ---------- start ---------- */
try{conn=JSON.parse(localStorage.getItem(CK))}catch(e){conn=null}
if(conn&&conn.token)loadAll();else{conn=null;render()}
}
