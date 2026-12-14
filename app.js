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
 P.lots=P.lots||[];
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
 setSync(up?`Prices last updated ${up.toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}. They refresh every weekday at 5:15 PM.`:'No prices yet. They arrive with the next daily update.');
}
/* Only lots are changed here; cash, watchlist and settings in the file are kept as they are. */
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
function anaRow(h){const a=h.an,p=stock(h.sym);
 return `<tr class="ana"><td colspan="8"><div class="anabox">
  <p class="verdict"><span class="chip ${a.sig}">${a.sig}</span> ${esc(signs(a))}. Here is each check:</p>
  ${candleSvg(p,a)}
  <ul class="reasons">${a.reasons.map(r=>`<li class="${r.v>0?'p':r.v<0?'m':'z'}"><span class="vh">${r.v>0?'Good sign. ':r.v<0?'Warning. ':'Neutral. '}</span><b>${esc(r.h)}${r.w>1?' (counts double)':''}:</b> ${esc(r.t)} <small>${esc(r.tech)}</small></li>`).join('')}</ul>
  <p class="foot">Worked out from daily prices up to ${esc(fdate(lastDate(h.sym)))}. Buy needs at least 3 more points for than against, Sell at least 3 more against. Rule-based analysis, not investment advice.</p>
 </div></td></tr>`}
function lastPrice(sym){const s=M&&M.stocks&&M.stocks[sym];return s&&Array.isArray(s.c)&&s.c.length?+s.c[s.c.length-1]:null}
function render(){
 const on=!!P;$('connect').hidden=on;$('holdings').hidden=!on;$('gForget').hidden=!conn;
 if(!on){$('figs').innerHTML='';return}
 const g={};for(const l of P.lots){if(!l||!l.id)continue;const s=norm(l.sym);(g[s]??={sym:s,lots:[]}).lots.push({...l,qty:+l.qty,price:+l.price})}
 const H=Object.values(g).map(h=>{h.lots.sort((a,b)=>a.date<b.date?-1:1);h.qty=h.lots.reduce((a,l)=>a+l.qty,0);h.cost=h.lots.reduce((a,l)=>a+l.qty*l.price,0);h.avg=h.qty?h.cost/h.qty:0;
  h.last=lastPrice(h.sym);{const st=stock(h.sym);const a=st&&st.c?analyse(st):null;h.an=a&&!a.none?a:null}h.value=h.last!=null?h.qty*h.last:null;h.pl=h.value!=null?h.value-h.cost:null;h.lots.forEach(l=>{l.gain=h.last!=null?(h.last-l.price)*l.qty:null});return h})
  .sort((a,b)=>(b.value??b.cost)-(a.value??a.cost));
 const cost=H.reduce((a,h)=>a+h.cost,0),val=H.reduce((a,h)=>a+(h.value??h.cost),0),pl=H.reduce((a,h)=>a+(h.pl??0),0),pcost=H.reduce((a,h)=>a+(h.pl!=null?h.cost:0),0);
 $('figs').innerHTML=H.length?[[inr(val),'Current value'],[inr(cost),'Invested'],[`<span class="${pl>=0?'g':'l'}">${inr(pl)}</span>`,'Gain'+(pcost?' '+pct(pl/pcost*100):'')]]
  .map(([v,k])=>`<div class="fig"><b>${v}</b><span>${k}</span></div>`).join(''):'';
 $('holdTable').innerHTML=!H.length?'<div class="empty">No holdings yet. Add your first purchase below.</div>':
 `<table class="stack"><thead><tr><th>Stock</th><th class="n">Qty</th><th class="n">Avg price</th><th class="n">Last price</th><th class="n">Value</th><th class="n">Gain</th><th>Verdict</th><th></th></tr></thead><tbody>${H.map(h=>`
  <tr class="row"><td><b>${esc(h.sym)}</b></td><td class="n">${num(h.qty)}</td><td class="n">${inr(h.avg,2)}</td><td class="n">${h.last!=null?inr(h.last,2):M&&M.errors&&M.errors[h.sym]?'No live price':'Waiting'}</td><td class="n">${h.value!=null?inr(h.value):inr(h.cost)+' <small>at cost</small>'}</td><td class="n ${h.pl>=0?'up':'dn'}">${h.pl!=null?inr(h.pl)+' <small>'+pct(h.pl/h.cost*100)+'</small>':''}</td><td>${verdictCell(h)}</td>
  <td><button type="button" class="sm" data-open="${esc(h.sym)}" aria-expanded="${open.has(h.sym)}">${open.has(h.sym)?'Hide':h.lots.length+' purchase'+(h.lots.length>1?'s':'')}</button></td></tr>
  ${open.has(h.sym)?h.lots.map(l=>`<tr class="lot"><td>Bought ${fdate(l.date)}</td><td class="n">${num(l.qty)}</td><td class="n">${inr(l.price,2)}</td><td></td><td></td><td class="n ${l.gain>=0?'up':'dn'}">${l.gain!=null?inr(l.gain):''}</td><td></td><td><button type="button" class="sm" data-edit="${esc(l.id)}">Edit</button> <button type="button" class="sm" data-del="${esc(l.id)}">Delete</button></td></tr>`).join(''):''}${h.an?`<tr class="sum"><td colspan="8"><b class="${h.an.sig}">${h.an.sig}:</b> ${esc(h.an.summary)}</td></tr>`:''}${ana.has(h.sym)&&h.an?anaRow(h):''}`).join('')}</tbody></table>`;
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
$('fCancel').onclick=()=>{resetLot();$('addBox').open=false};

$('connForm').addEventListener('submit',e=>{e.preventDefault();
 conn={owner:$('gOwner').value.trim(),repo:$('gRepo').value.trim(),token:$('gToken').value.trim()};
 try{localStorage.setItem(CK,JSON.stringify(conn))}catch(err){}
 $('gToken').value='';loadAll()});
$('gForget').onclick=()=>{try{localStorage.removeItem(CK)}catch(err){}conn=null;P=null;M=null;sha=null;setSync('Disconnected. The token was removed from this browser.');render()};
document.addEventListener('visibilitychange',async()=>{if(document.visibilityState==='visible'&&P&&Date.now()-loadedAt>6e5){try{await loadMarket();syncLine();render()}catch(e){}}});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.ana){const s=b.dataset.ana;ana.has(s)?ana.delete(s):ana.add(s);render()}
 else if(b.dataset.open){const s=b.dataset.open;open.has(s)?open.delete(s):open.add(s);render()}
 else if(b.dataset.edit){const l=P.lots.find(x=>x.id===b.dataset.edit);if(!l)return;editId=l.id;$('fSym').value=l.sym;$('fQty').value=l.qty;$('fPrice').value=l.price;$('fDate').value=l.date;
  $('fAdd').textContent='Save';$('addSum').textContent='Edit purchase';$('fCancel').hidden=false;$('addBox').open=true;$('fSym').focus()}
 else if(b.dataset.del){const l=P.lots.find(x=>x.id===b.dataset.del);if(!l)return;
  save(p=>{p.lots=p.lots.filter(x=>x.id!==l.id)},`Delete ${l.sym} lot`,()=>toast(`Deleted ${num(l.qty)} ${l.sym} bought ${fdate(l.date)}`,()=>save(p=>{p.lots.push(l)},`Restore ${l.sym} lot`)))}
});

/* ---------- start ---------- */
try{conn=JSON.parse(localStorage.getItem(CK))}catch(e){conn=null}
if(conn&&conn.token)loadAll();else{conn=null;render()}
}
