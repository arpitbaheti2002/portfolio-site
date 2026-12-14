'use strict';
/* Rule-based technical analysis of daily candles. Returns one verdict plus plain-language reasons.
   Each check scores -1, 0 or +1 times its weight. Total >= +3 is Buy, <= -3 is Sell, else Hold. */
window.analyse=(function(){
const sma=(a,n)=>{const r=a.map(()=>null);let s=0;for(let i=0;i<a.length;i++){s+=a[i];if(i>=n)s-=a[i-n];if(i>=n-1)r[i]=s/n}return r};
const ema=(a,n)=>{const r=a.map(()=>null),f=a.findIndex(v=>v!=null);if(f<0||a.length-f<n)return r;const k=2/(n+1);let e=0;for(let i=f;i<f+n;i++)e+=a[i];e/=n;r[f+n-1]=e;for(let i=f+n;i<a.length;i++){e=a[i]*k+e*(1-k);r[i]=e}return r};
const rsi=(c,n=14)=>{const r=c.map(()=>null);if(c.length<=n)return r;let g=0,l=0;for(let i=1;i<=n;i++){const d=c[i]-c[i-1];if(d>0)g+=d;else l-=d}g/=n;l/=n;r[n]=l===0?100:100-100/(1+g/l);
 for(let i=n+1;i<c.length;i++){const d=c[i]-c[i-1];g=(g*(n-1)+Math.max(d,0))/n;l=(l*(n-1)+Math.max(-d,0))/n;r[i]=l===0?100:100-100/(1+g/l)}return r};
const sd=(a,n,i)=>{let m=0;for(let k=i-n+1;k<=i;k++)m+=a[k];m/=n;let v=0;for(let k=i-n+1;k<=i;k++)v+=(a[k]-m)**2;return Math.sqrt(v/n)};
const P=x=>Math.abs(x).toFixed(1)+'%';

function candles(o,h,l,c){
 const n=c.length;if(n<8)return null;
 const C=i=>({o:o[i],h:h[i],l:l[i],c:c[i],body:Math.abs(c[i]-o[i]),rng:Math.max(h[i]-l[i],1e-9),up:c[i]>o[i],dn:c[i]<o[i],top:h[i]-Math.max(o[i],c[i]),bot:Math.min(o[i],c[i])-l[i]});
 const t=C(n-1),y=C(n-2),z=C(n-3);
 const fell=c[n-2]<c[n-7]*0.98,rose=c[n-2]>c[n-7]*1.02;
 if(z.dn&&z.body>0.5*z.rng&&y.body<0.35*z.body&&t.up&&t.c>(z.o+z.c)/2)return{v:1,name:'Morning star',t:'A big red day, a small pause, then a strong green day. Buyers have taken over from sellers.'};
 if(z.up&&z.body>0.5*z.rng&&y.body<0.35*z.body&&t.dn&&t.c<(z.o+z.c)/2)return{v:-1,name:'Evening star',t:'A big green day, a small pause, then a strong red day. Sellers have taken over from buyers.'};
 if(y.dn&&t.up&&t.o<=y.c&&t.c>=y.o&&t.body>y.body)return{v:1,name:'Bullish engulfing',t:'Today\'s green candle fully covers yesterday\'s red one. Buyers pushed back hard.'};
 if(y.up&&t.dn&&t.o>=y.c&&t.c<=y.o&&t.body>y.body)return{v:-1,name:'Bearish engulfing',t:'Today\'s red candle fully covers yesterday\'s green one. Sellers pushed back hard.'};
 if(fell&&t.bot>=2*t.body&&t.top<=Math.max(t.body,0.1*t.rng)&&t.body<0.4*t.rng)return{v:1,name:'Hammer',t:'After a fall, the price dipped during the day but buyers pulled it back up. Often a sign the fall is ending.'};
 if(rose&&t.top>=2*t.body&&t.bot<=Math.max(t.body,0.1*t.rng)&&t.body<0.4*t.rng)return{v:-1,name:'Shooting star',t:'After a rise, the price jumped during the day but sellers pushed it back down. Often a sign the rise is tiring.'};
 if(y.dn&&t.up&&t.o<y.l&&t.c>(y.o+y.c)/2&&t.c<y.o)return{v:1,name:'Piercing line',t:'After a red day, the price opened lower but closed above the middle of that red day. Buyers stepped in.'};
 if(y.up&&t.dn&&t.o>y.h&&t.c<(y.o+y.c)/2&&t.c>y.o)return{v:-1,name:'Dark cloud cover',t:'After a green day, the price opened higher but closed below the middle of that green day. Sellers stepped in.'};
 if(t.body<=0.1*t.rng)return{v:0,name:'Doji',t:'Today opened and closed at almost the same price. Buyers and sellers are evenly matched.'};
 return{v:0,name:'',t:'No clear pattern in the last three days.'};
}

return function(p){
 const c=(p.c||[]).map(Number),n=c.length;if(n<30)return{none:true,n};
 const o=(p.o||c).map(Number),h=(p.h||c).map(Number),l=(p.l||c).map(Number),v=(p.v||[]).map(Number),last=c[n-1];
 const s50=sma(c,50),s200=sma(c,200),e20=ema(c,20),r=rsi(c),e12=ema(c,12),e26=ema(c,26);
 const m=c.map((_,i)=>e12[i]!=null&&e26[i]!=null?e12[i]-e26[i]:null),sg=ema(m,9),L=a=>a[n-1];
 const R=[];let score=0;
 const add=(val,w,head,txt,tech,sh)=>{score+=val*w;R.push({v:val,w,h:head,t:txt,tech,s:sh})};

 // 1. Long-term trend, counts double
 if(L(s200)!=null){const up=last>L(s200);add(up?1:-1,2,'Long-term trend',`${up?'Going up':'Going down'}. The price is ${P((last/L(s200)-1)*100)} ${up?'above':'below'} its average of the past 10 months.`,'Price vs 200-day moving average',up?'long-term trend is up':'long-term trend is down')}
 // 2. Medium-term trend
 if(L(s50)!=null&&L(s200)!=null){const up=L(s50)>L(s200);let x=-1;for(let i=n-1;i>n-21&&i>0;i--){if(s200[i-1]!=null&&(s50[i]>s200[i])!==(s50[i-1]>s200[i-1])){x=n-1-i;break}}
  add(up?1:-1,1,'Medium-term trend',(up?'Stronger. The last 2 months have traded above the 10-month average.':'Weaker. The last 2 months have traded below the 10-month average.')+(x>=0?` This flipped ${x?x+' trading days ago':'today'}.`:''),`50-day vs 200-day moving average${x>=0?(up?', golden cross':', death cross'):''}`,up?'last 2 months are stronger than the 10-month average':'last 2 months are weaker than the 10-month average')}
 // 3. Short-term trend
 if(L(e20)!=null&&e20[n-6]!=null){const above=last>L(e20),rising=L(e20)>e20[n-6];
  add(above&&rising?1:!above&&!rising?-1:0,1,'Short-term trend',above&&rising?'Rising. The price is above its 1-month average, and that average is climbing.':!above&&!rising?'Falling. The price is below its 1-month average, and that average is dropping.':'Mixed. The price and its 1-month average point in different directions.','Price and slope of 20-day EMA',above&&rising?'rising this month':!above&&!rising?'falling this month':'')}
 // 4. RSI
 if(L(r)!=null){const x=L(r);add(x<30?1:x>70?-1:0,1,'Recent moves',x<30?'Oversold. It has fallen a lot, fast, and often bounces from here.':x>70?'Overbought. It has risen a lot, fast, and often cools off from here.':x<45?'Soft but not extreme.':x>60?'Firm but not extreme.':'Normal. No sharp rise or fall recently.',`RSI 14 is ${x.toFixed(0)} (below 30 oversold, above 70 overbought)`,x<30?'oversold, so it may bounce':x>70?'overbought, so it may cool off':'')}
 // 5. MACD
 if(L(m)!=null&&L(sg)!=null){const up=L(m)>L(sg);let fresh=false;for(let i=n-1;i>n-4&&i>0;i--)if(m[i-1]!=null&&sg[i-1]!=null&&(m[i]>sg[i])!==(m[i-1]>sg[i-1]))fresh=true;
  add(up?1:-1,1,'Momentum',(up?'Picking up. The price has been rising faster lately.':'Fading. The price has been rising slower, or falling, lately.')+(fresh?' This turned in the last 3 days.':''),'MACD 12/26/9 vs its signal line',up?'momentum is picking up':'momentum is fading')}
 // 6. Bollinger Bands
 if(n>=20){const mid=sma(c,20)[n-1],s=sd(c,20,n-1),lo=mid-2*s,hi=mid+2*s;
  add(last<lo?1:last>hi?-1:0,1,'Stretch',last<lo?'Stretched down. The price is unusually far below its normal range and often snaps back.':last>hi?'Stretched up. The price is unusually far above its normal range and often slips back.':'Inside its normal range.','Bollinger Bands 20, 2',last<lo?'price is stretched down and may snap back':last>hi?'price is stretched up and may slip back':'')}
 // 7. Volume behind the moves
 if(v.length===n&&n>=21&&v.slice(-20).some(x=>x>0)){let up=0,dn=0;for(let i=n-20;i<n;i++){if(c[i]>c[i-1])up+=v[i];else if(c[i]<c[i-1])dn+=v[i]}
  const q=dn?up/dn:9;add(q>1.3?1:q<0.77?-1:0,1,'Volume',q>1.3?'More shares change hands on up days than down days. Buyers are keener.':q<0.77?'More shares change hands on down days than up days. Sellers are keener.':'Trading is balanced between up days and down days.','Up-day vs down-day volume, last 20 sessions',q>1.3?'buyers are keener on volume':q<0.77?'sellers are keener on volume':'')}
 // 8. Candlestick pattern
 const cp=p.o&&p.h&&p.l?candles(o,h,l,c):null;
 if(cp)add(cp.v,1,'Candles',cp.t,cp.name?cp.name+' pattern':'Last 3 candles checked for common patterns',cp.v>0?`today's candle is a ${cp.name.toLowerCase()}, a sign buyers stepped in`:cp.v<0?`today's candle is a ${cp.name.toLowerCase()}, a sign sellers stepped in`:'');

 const list=v=>{const x=R.filter(r=>r.v===v&&r.s).map(r=>r.s);return x.length<2?x.join(''):x.slice(0,-1).join(', ')+' and '+x[x.length-1]};
 const pro=list(1),con=list(-1),cap=t=>t[0].toUpperCase()+t.slice(1);
 const sig=score>=3?'Buy':score<=-3?'Sell':'Hold';
 const summary=sig==='Buy'?cap(pro||'more checks point up than down')+'.'+(con?` Against it: ${con}.`:''):
  sig==='Sell'?cap(con||'more checks point down than up')+'.'+(pro?` In its favour: ${pro}.`:''):
  (pro&&con?`Mixed. In its favour: ${pro}. Against it: ${con}.`:pro?`Leaning up, but not enough for Buy: ${pro}.`:con?`Leaning down, but not enough for Sell: ${con}.`:'No check points clearly either way.');
 const yr=c.slice(-250),hi52=Math.max(...yr),lo52=Math.min(...yr);
 return{n,last,score,max:R.reduce((a,x)=>a+x.w,0),reasons:R,sig,summary,
  good:R.filter(x=>x.v>0).length,bad:R.filter(x=>x.v<0).length,hi52,lo52,s50,s200,e20};
};
})();
