/* Long-term page: progress curves + decade plan. Data and model parameters: training/progress.json.
   Model and sources: training/research/progression-*.md. Exposes window.IronmanCurves.mount(), called by app.js. */
(function(){
'use strict';
const S=['slow','median','fast'], YEAR=365.25*864e5;
let P, D, T0, AGE0;

// ---- model ----
const sat=(t,tau)=>1-Math.exp(-t/tau);
const vo2=v=>-4.6+0.182258*v+0.000104*v*v;
const share=t=>0.8+0.1894393*Math.exp(-0.012778*t)+0.2989558*Math.exp(-0.1932605*t);
const vdotOf=(d,t)=>vo2(d/t)/share(t);                       // Daniels: metres, minutes
function raceTime(d,V){ let a=2,b=700; for(let i=0;i<60;i++){ const m=(a+b)/2; if(vdotOf(d,m)>V) a=m; else b=m; } return a; }
const speedUp=(s,t)=>P.run.gain[s].reduce((m,g,i)=>m*(1+g*sat(t,P.run.tau[i])),1);
const gain=(o,s,t)=>1+o.gain[s]*sat(t,o.tau);
const lift=(o,s,t)=>{ const top=o.regain?o.regain[s][0]:o.base, tr=o.regain?o.regain[s][1]:1; return (top-(top-o.base)*Math.exp(-t/tr))*gain(o,s,t); };
const HM=21097.5;
const at={
  hm:(s,t)=>raceTime(HM,P.run.vdot)/speedUp(s,t), k10:(s,t)=>raceTime(10000,P.run.vdot)/speedUp(s,t), k5:(s,t)=>raceTime(5000,P.run.vdot)/speedUp(s,t),
  mar:(s,t)=>1.04*raceTime(42195,P.run.vdot)/speedUp(s,t),   // +4%: formulas are too optimistic for the marathon
  thr:(s,t)=>P.run.threshold_sec/60/speedUp(s,t),
  bench:(s,t)=>lift(P.bench,s,t), squat:(s,t)=>lift(P.squat,s,t), deadlift:(s,t)=>lift(P.deadlift,s,t),
  css:(s,t)=>P.css.base*(1-P.css.gain[s]*sat(t,P.css.tau)), ftp:(s,t)=>P.ftp.base*gain(P.ftp,s,t)
};
// flat 90 km at 78% of FTP: rider 78 kg + bike 10 kg, CdA 0.30, Crr 0.0045, air 1.16
function bikeMin(ftp){ const w=0.78*ftp*78; let a=1,b=20; for(let i=0;i<50;i++){ const v=(a+b)/2; if(v*(0.174*v*v+0.0045*88*9.81)<w) a=v; else b=v; } return 90000/a/60; }
const triModel=(s,t)=>[(at.css(s,t)+6)*19/60, 6, bikeMin(at.ftp(s,t)), at.hm(s,t)*1.10];
const tOf=iso=>(new Date(iso+'T00:00')-new Date(P.start+'T00:00'))/YEAR;

// ---- formatting and SVG ----
function hms(min){ const s=Math.round(min*60), h=Math.floor(s/3600), m=Math.floor(s%3600/60), x=s%60; return h? `${h}:${String(m).padStart(2,'0')}:${String(x).padStart(2,'0')}` : `${m}:${String(x).padStart(2,'0')}`; }
function hm(min){ const m=Math.round(min); return `${Math.floor(m/60)}:${String(m%60).padStart(2,'0')}`; }
function pace(minPerKm){ const s=Math.round(minPerKm*60); return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`; }
function css(sec){ const s=Math.round(sec); return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`; }
function when(t){ const y=T0+t; const yr=Math.floor(y+1e-6); const mo=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Math.floor((y-yr)*12+1e-6)]; return `${mo} ${yr} · age ${Math.floor(AGE0+t)}`; }
const NS='http://www.w3.org/2000/svg';
function el(tag, attrs, parent){ const e=document.createElementNS(NS,tag); for(const k in attrs) e.setAttribute(k, attrs[k]); if(parent) parent.appendChild(e); return e; }

function niceTicks(lo, hi, n){
  const span=hi-lo, step0=span/n, mag=Math.pow(10,Math.floor(Math.log10(step0)));
  const step=[1,2,2.5,5,10].map(f=>f*mag).find(s=>s>=step0) || 10*mag;
  const out=[]; for(let v=Math.ceil(lo/step)*step; v<=hi+1e-9; v+=step) out.push(+v.toFixed(6)); return out;
}

function fanChart(id, cfg){
  const host=document.getElementById(id);
  const tip=document.createElement('div'); tip.className='tip'; tip.hidden=true; host.appendChild(tip);
  let svg=null, idx=null;
  function draw(){
    if(svg) svg.remove();
    const W=Math.max(280, host.clientWidth), H=cfg.height || 300;
    const m={l:52, r:cfg.right || 92, t:14, b:40};
    svg=el('svg',{viewBox:`0 0 ${W} ${H}`, tabindex:0, role:'img', 'aria-label':host.getAttribute('aria-label')+'. Use left and right arrow keys to read values.'});
    host.insertBefore(svg, tip);
    const xs=D.t, xmin=cfg.xmin ?? 0, xmax=10;
    const all=[...S.flatMap(s=>cfg.data[s]), ...(cfg.history||[]).map(h=>h.v), ...(cfg.targets||[]).map(h=>h.v), ...(cfg.refs||[]).flatMap(r=>r.band? r.band : [r.v])];
    let lo=Math.min(...all), hi=Math.max(...all); const pad=(hi-lo)*0.06; lo-=pad; hi+=pad;
    if(cfg.yDomain){ lo=cfg.yDomain[0]; hi=cfg.yDomain[1]; }
    const X=t=> m.l + (t-xmin)/(xmax-xmin)*(W-m.l-m.r);
    const Y=v=> cfg.invert ? m.t + (v-lo)/(hi-lo)*(H-m.t-m.b) : H-m.b - (v-lo)/(hi-lo)*(H-m.t-m.b);
    // grid + y ticks
    const g=el('g',{},svg);
    niceTicks(lo,hi,cfg.ticks||5).forEach(v=>{ el('line',{x1:m.l,x2:W-m.r,y1:Y(v),y2:Y(v),stroke:'var(--grid)','stroke-width':1},g); const tx=el('text',{x:m.l-8,y:Y(v)+3.5,'text-anchor':'end'},g); tx.textContent=cfg.yFmt(v); });
    // x ticks
    const xt=[...(xmin<0?[xmin]:[]),...(W-m.l-m.r<400?[0,5,10]:[0,2,4,6,8,10])];
    xt.forEach(t=>{ const x=X(t); el('line',{x1:x,x2:x,y1:H-m.b,y2:H-m.b+4,stroke:'var(--grid)'},g);
      if(t<0) return;
      const a=el('text',{x, y:H-m.b+16,'text-anchor':'middle'},g); a.textContent='Dec ’'+String(Math.floor(T0+t+1e-6)).slice(2);
      const b=el('text',{x, y:H-m.b+30,'text-anchor':'middle', style:'fill:var(--faint)'},g); b.textContent='age '+Math.floor(AGE0+t); });
    el('line',{x1:m.l,x2:W-m.r,y1:H-m.b,y2:H-m.b,stroke:'var(--border)'},g);
    // reference lines / bands
    (cfg.refs||[]).forEach(r=>{
      if(r.band){ el('rect',{x:m.l,width:W-m.l-m.r,y:Math.min(Y(r.band[0]),Y(r.band[1])),height:Math.abs(Y(r.band[0])-Y(r.band[1])),fill:'var(--ref)','fill-opacity':0.10},g);
        const t=el('text',{x:m.l+6,y:Math.min(Y(r.band[0]),Y(r.band[1]))-4,class:'reflab'},g); t.textContent=r.label; }
      else { el('line',{x1:m.l,x2:W-m.r,y1:Y(r.v),y2:Y(r.v),stroke:'var(--ref)','stroke-width':1,'stroke-opacity':0.7},g);
        const t=el('text',{x:m.l+6,y:Y(r.v)-4,class:'reflab'},g); t.textContent=r.label; }
    });
    const col=cfg.color;
    const path=arr=> arr.map((v,i)=>`${i?'L':'M'}${X(xs[i]).toFixed(1)},${Y(v).toFixed(1)}`).join('');
    const band=path(cfg.data.fast)+cfg.data.slow.slice().reverse().map((v,i,a)=>`L${X(xs[a.length-1-i]).toFixed(1)},${Y(v).toFixed(1)}`).join('')+'Z';
    el('path',{d:band,fill:col,'fill-opacity':0.13,stroke:'none'},svg);
    ['slow','fast'].forEach(s=> el('path',{d:path(cfg.data[s]),fill:'none',stroke:col,'stroke-width':1,'stroke-opacity':0.6,'stroke-linejoin':'round'},svg));
    el('path',{d:path(cfg.data.median),fill:'none',stroke:col,'stroke-width':2,'stroke-linejoin':'round','stroke-linecap':'round'},svg);
    // history
    if(cfg.history && cfg.history.length){
      const hp=cfg.history.map((h,i)=>`${i?'L':'M'}${X(h.t)},${Y(h.v)}`).join('');
      el('path',{d:hp,fill:'none',stroke:'var(--muted)','stroke-width':1.5},svg);
      cfg.history.forEach(h=>{ el('circle',{cx:X(h.t),cy:Y(h.v),r:3.5,fill:'var(--muted)',stroke:'var(--surface)','stroke-width':2},svg); });
      if(cfg.historyLabel){ const h0=cfg.history[0]; const tl=el('text',{x:X(h0.t)+2,y:Y(h0.v)+(cfg.invert?-10:16)},svg); tl.textContent=cfg.historyLabel; }
    }
    // plan targets: filled = current, hollow = under review
    (cfg.targets||[]).forEach(p=>{ const x=X(p.t), y=Y(p.v), q=5;
      const d=el('path',{d:`M${x},${y-q}L${x+q},${y}L${x},${y+q}L${x-q},${y}Z`,fill:p.review?'var(--surface)':'var(--target)',stroke:'var(--target)','stroke-width':1.5},svg);
      d.appendChild(document.createElementNS(NS,'title')).textContent='Plan target'; });
    // end markers + labels (leader lines if nudged)
    const n=xs.length-1; const ends=['fast','median','slow'].map(s=>({s,v:cfg.data[s][n],y:Y(cfg.data[s][n])})).sort((a,b)=>a.y-b.y);
    for(let i=1;i<ends.length;i++){ if(ends[i].ly===undefined) ends[i].ly=ends[i].y; }
    ends[0].ly=ends[0].y; for(let i=1;i<ends.length;i++){ ends[i].ly=Math.max(ends[i].y, ends[i-1].ly+14); }
    ends.forEach(e=>{
      el('circle',{cx:X(10),cy:e.y,r:e.s==='median'?4.5:3.5,fill:col,stroke:'var(--surface)','stroke-width':2},svg);
      if(Math.abs(e.ly-e.y)>3) el('line',{x1:X(10)+5,y1:e.y,x2:X(10)+10,y2:e.ly,stroke:'var(--faint)','stroke-width':1},svg);
      const t=el('text',{x:X(10)+12,y:e.ly+4,class:e.s==='median'?'end':''},svg); t.textContent=`${e.s} ${cfg.fmt(e.v)}`;
    });
    // crosshair layer
    const ch=el('line',{y1:m.t,y2:H-m.b,stroke:'var(--faint)','stroke-width':1,visibility:'hidden'},svg);
    const hl=S.map(s=>el('circle',{r:4,fill:col,stroke:'var(--surface)','stroke-width':2,visibility:'hidden'},svg));
    const hit=el('rect',{x:m.l,y:m.t,width:W-m.l-m.r,height:H-m.t-m.b,fill:'transparent'},svg);
    function show(i){
      idx=i; const x=X(xs[i]);
      ch.setAttribute('x1',x); ch.setAttribute('x2',x); ch.setAttribute('visibility','visible');
      S.forEach((s,k)=>{ hl[k].setAttribute('cx',x); hl[k].setAttribute('cy',Y(cfg.data[s][i])); hl[k].setAttribute('visibility','visible'); });
      tip.replaceChildren();
      const w=document.createElement('div'); w.className='when'; w.textContent=when(xs[i]) + (xs[i]>0?` · +${xs[i]} y`:''); tip.appendChild(w);
      ['fast','median','slow'].forEach(s=>{ const r=document.createElement('div'); r.className='row';
        const st=document.createElement('strong'); st.textContent=cfg.fmt(cfg.data[s][i]);
        const em=document.createElement('em'); const k=document.createElement('i'); k.style.background=col; k.style.opacity=s==='median'?1:0.6; em.appendChild(k); em.appendChild(document.createTextNode(s));
        r.appendChild(st); r.appendChild(em); tip.appendChild(r); });
      const tg=(cfg.targets||[]).find(p=>Math.abs(p.t-xs[i])<0.13);
      if(tg){ const r=document.createElement('div'); r.className='row'; const st=document.createElement('strong'); st.textContent=cfg.fmt(tg.v); const em=document.createElement('em'); em.textContent=tg.review?'plan (review)':'plan'; r.appendChild(st); r.appendChild(em); tip.appendChild(r); }
      tip.hidden=false;
      const scale=host.clientWidth/W; const px=x*scale; const tw=tip.offsetWidth;
      tip.style.left = (px+12+tw > host.clientWidth ? px-12-tw : px+12) + 'px';
      tip.style.top = (m.t*scale) + 'px';
    }
    function hide(){ ch.setAttribute('visibility','hidden'); hl.forEach(h=>h.setAttribute('visibility','hidden')); tip.hidden=true; }
    function nearest(evt){ const r=svg.getBoundingClientRect(); const x=(evt.clientX-r.left)*(W/r.width); let best=0,bd=1e9; xs.forEach((t,i)=>{ const d=Math.abs(X(t)-x); if(d<bd){bd=d;best=i;} }); return best; }
    hit.addEventListener('pointermove',e=>show(nearest(e)));
    hit.addEventListener('pointerdown',e=>show(nearest(e)));
    hit.addEventListener('pointerleave',hide);
    svg.addEventListener('focus',()=>show(idx ?? 4));
    svg.addEventListener('blur',hide);
    svg.addEventListener('keydown',e=>{ if(e.key==='ArrowRight'){ show(Math.min(xs.length-1,(idx??0)+1)); e.preventDefault(); } if(e.key==='ArrowLeft'){ show(Math.max(0,(idx??0)-1)); e.preventDefault(); } if(e.key==='Escape') hide(); });
  }
  draw();
  if('ResizeObserver' in window){ let w=host.clientWidth; new ResizeObserver(()=>{ if(Math.abs(host.clientWidth-w)>2){ w=host.clientWidth; draw(); } }).observe(host); }
}

function triChart(id){
  const host=document.getElementById(id);
  const tip=document.createElement('div'); tip.className='tip'; tip.hidden=true; host.appendChild(tip);
  let svg=null;
  const model=t=>['fast','median','slow'].map(s=>({s, legs:triModel(s,t)}));
  const groups=[{label:'Goa 70.3 · Nov 2027 (age 23) · plan range', rows:Object.keys(P.goa).reverse().map(k=>({s:k, legs:P.goa[k]}))},
    {label:'Similar flat race · Dec 2031 (age 27) · model', rows:model(5)}];
  const nRows=groups.reduce((a,g)=>a+g.rows.length,0);
  const legs=[['swim','var(--swim)'],['trans','var(--transit)'],['bike','var(--bike)'],['run','var(--run)']];
  function draw(){
    if(svg) svg.remove();
    const W=Math.max(300, host.clientWidth); const bar=22, rowGap=12, groupGap=34, labW=70;
    const H=24 + nRows*bar + (nRows-groups.length)*rowGap + (groups.length-1)*groupGap + 52;
    const m={l:labW, r:64, t:22, b:30};
    svg=el('svg',{viewBox:`0 0 ${W} ${H}`},null); host.insertBefore(svg, tip);
    const maxMin=420; const X=v=> m.l + v/maxMin*(W-m.l-m.r);
    for(let h=0; h<=7; h++){ const x=X(h*60); el('line',{x1:x,x2:x,y1:m.t,y2:H-m.b,stroke:'var(--grid)'},svg); const t=el('text',{x,y:H-m.b+16,'text-anchor':'middle'},svg); t.textContent=h+'h'; }
    let y=m.t;
    groups.forEach((gp,gi)=>{
      const head=el('text',{x:0,y:y-8,style:'fill:var(--text);font-weight:500'},svg); head.textContent=gp.label;
      gp.rows.forEach(({s,legs:lg})=>{
        const segs=[['swim',lg[0]],['trans',lg[1]],['bike',lg[2]],['run',lg[3]]], total=lg.reduce((a,b)=>a+b,0);
        const lab=el('text',{x:0,y:y+bar/2+4},svg); lab.textContent=s;
        let acc=0;
        segs.forEach(([k,v],j)=>{
          const x0=X(acc), x1=X(acc+v); const w=Math.max(1,x1-x0-(j<segs.length-1?2:0)); const color=legs.find(l=>l[0]===k)[1];
          let d;
          if(j===segs.length-1){ const rr=4; d=`M${x0},${y}H${x0+w-rr}Q${x0+w},${y} ${x0+w},${y+rr}V${y+bar-rr}Q${x0+w},${y+bar} ${x0+w-rr},${y+bar}H${x0}Z`; }
          else d=`M${x0},${y}H${x0+w}V${y+bar}H${x0}Z`;
          const p=el('path',{d,fill:color,tabindex:0},svg);
          const name={swim:'Swim 1.9 km',trans:'Transitions',bike:'Bike 90 km',run:'Run 21.1 km'}[k];
          const txt=v>=60?hm(v):Math.round(v)+' min';
          if(w>(v>=60?40:52) && k!=='trans'){ const tl=el('text',{x:x0+w/2,y:y+bar/2+4,'text-anchor':'middle',style:'fill:var(--on-fill);font-weight:500;pointer-events:none'},svg); tl.textContent=txt; }
          const showTip=(evt)=>{ tip.replaceChildren(); const w1=document.createElement('div'); w1.className='when'; w1.textContent=`${gp.label} · ${s}`; tip.appendChild(w1);
            const row=document.createElement('div'); row.className='row'; const st=document.createElement('strong'); st.textContent=txt; const em=document.createElement('em'); const kk=document.createElement('i'); kk.style.background=color; em.appendChild(kk); em.appendChild(document.createTextNode(name)); row.appendChild(st); row.appendChild(em); tip.appendChild(row);
            tip.hidden=false; const scale=host.clientWidth/W; const px=(x0+w/2)*scale; const tw=tip.offsetWidth; tip.style.left=Math.max(0,Math.min(host.clientWidth-tw, px-tw/2))+'px'; tip.style.top=((y+bar+6)*scale)+'px';
            p.setAttribute('fill-opacity',0.8); };
          p.addEventListener('pointermove',showTip); p.addEventListener('focus',showTip);
          const off=()=>{ tip.hidden=true; p.setAttribute('fill-opacity',1); }; p.addEventListener('pointerleave',off); p.addEventListener('blur',off);
          acc+=v;
        });
        const tot=el('text',{x:X(acc)+8,y:y+bar/2+4,class:'end'},svg); tot.textContent=hm(total);
        y+=bar+rowGap;
      });
      y+=groupGap-rowGap;
    });
  }
  draw();
  if('ResizeObserver' in window){ let w=host.clientWidth; new ResizeObserver(()=>{ if(Math.abs(host.clientWidth-w)>2){ w=host.clientWidth; draw(); } }).observe(host); }
}

const g=id=>document.getElementById(id);
const get=u=>fetch(window.appUrl(u)).then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); });
function row(cells, cls){ const tr=document.createElement('tr'); cells.forEach((c,i)=>{ const td=document.createElement('td'); td.textContent=c; const k=cls&&cls(i); if(k) td.className=k; tr.appendChild(td); }); return tr; }

function fill(id, cols){
  [[0,'Now'],[1,'+1 y'],[2,'+2 y'],[3,'+3 y'],[5,'+5 y'],[8,'+8 y'],[10,'+10 y']].forEach(([t,lab])=>{
    const cells=[`${lab} · ${Math.floor(T0+t)}`, Math.floor(AGE0+t)];
    cols.forEach(([k,f])=>S.forEach(s=>cells.push(f(at[k](s,t)))));
    g(id).appendChild(row(cells,i=>i===0?'':(i>1&&(i-2)%3===1?'mid':'dim')));
  });
}

function draw(lifting){
  const kg=v=>Math.round(v)+' kg', n=v=>Math.round(v);
  const targets=k=>P.targets[k].map(p=>({t:tOf(p.date),v:p.v,review:p.review}));
  const hist=name=>{ const best={}; ((lifting.trajectories||{})[name]||[]).forEach(p=>{ const m=p.date.slice(0,7); if(!best[m]||p.e1rm>best[m].v) best[m]={t:tOf(p.date),v:p.e1rm}; }); return Object.keys(best).sort().map(m=>best[m]); };
  // numbers used in the text
  const w=1.05, v={ hmNow:hm(at.hm('median',0)), hmMed:hm(at.hm('median',10)), hmFast:hm(at.hm('fast',10)), hmFastW:hm(at.hm('fast',10)/w), k10Med:pace(at.k10('median',10)),
    benchMed:n(at.bench('median',10)), squatMed:n(at.squat('median',10)), dlMed:n(at.deadlift('median',10)), hm27:hm(at.hm('median',1)), hm27f:hm(at.hm('fast',1)),
    sofar:Math.round((P.run.history[0].hm/P.run.history[P.run.history.length-1].hm-1)*100)+'%' };
  document.querySelectorAll('.curves [data-v]').forEach(e=>{ e.textContent=v[e.dataset.v]; });

  const bars=[
    ['5K','19:00','k5',19,pace,1],['10K','39:00','k10',39,pace,1],['Half marathon','1:25','hm',85,hm,1],['Marathon','3:10','mar',190,hm,1],
    ['Bench','117 kg','bench',117,kg,0],['Squat','159 kg','squat',159,kg,0],['Deadlift','186 kg','deadlift',186,kg,0]];
  bars.forEach(([name,bar,k,val,f,run])=>{
    const fast=at[k]('fast',10), best=run?fast/w:fast, ok=run?best<=val:best>=val;
    const gap=run?(best/val-1)*100:0;
    g('t-bars').appendChild(row([name,bar,f(at[k]('median',0)),f(at[k]('median',10)),f(fast),run?f(best):'–', ok?'reached':'short by '+gap.toFixed(gap<1?1:0)+'%'],i=>i===1?'mid':(i===6?(ok?'yes':'no'):'dim')));
  });
  ['running','strength'].forEach(k=>P.ladder[k].forEach(r=>g('t-ladder').appendChild(row(r,i=>i===0?'':(i===1?'mid':(k==='strength'&&r[0]==='Bench'?'':'rev'))))));

  fanChart('c-run',{ data:D.hm, color:'var(--run)', invert:true, xmin:-0.85, height:340, yFmt:hm, fmt:hm, ticks:6,
    history:P.run.history.map(h=>({t:tOf(h.date),v:h.hm})), historyLabel:'Mar 10K', targets:targets('hm'),
    refs:[{v:120,label:''},{v:85,label:'1:25 · 95th percentile'}] });
  const L=(id,k,name,refs)=>fanChart(id,{ data:D[k], color:'var(--strength)', height:250, right:90, xmin:-0.85, yFmt:x=>x, fmt:kg, ticks:4, history:hist(name), targets:targets(k), refs });
  L('c-bench','bench','Bench Press (Barbell)',[{v:100,label:'100 kg goal'},{band:[117,124],label:'advanced 117–124'}]);
  L('c-squat','squat','Squat (Barbell)',[{v:125,label:'old best ~125'},{band:[159,168],label:'advanced 159–168'}]);
  L('c-deadlift','deadlift','Deadlift (Barbell)',[{band:[186,196],label:'advanced 186–196'}]);
  fanChart('c-css',{ data:D.css, color:'var(--swim)', invert:true, height:230, right:84, yFmt:css, fmt:css, ticks:4 });
  fanChart('c-ftp',{ data:D.ftp, color:'var(--bike)', height:230, right:84, yFmt:x=>x.toFixed(1), fmt:x=>x.toFixed(1), ticks:4,
    refs:[{v:3.19,label:'active, not a cyclist · 3.2'},{v:4.17,label:'trained ~8 h/wk · 4.2'}] });
  triChart('c-tri');
  fill('t-run',[['hm',hm],['k10',pace],['thr',pace]]);
  fill('t-lift',[['bench',n],['squat',n],['deadlift',n]]);
}

window.IronmanCurves={ mount(){
  return Promise.all([get('training/progress.json'), get('training/lifting.json').catch(()=>({}))]).then(([p,l])=>{
    P=p; const d=new Date(P.start+'T00:00'); T0=d.getFullYear()+(d-new Date(d.getFullYear(),0,1))/YEAR; AGE0=(d-new Date(P.dob+'T00:00'))/YEAR;
    D={t:Array.from({length:41},(_,i)=>i/4)};
    ['hm','bench','squat','deadlift','css','ftp'].forEach(k=>{ D[k]={}; S.forEach(s=>{ D[k][s]=D.t.map(t=>at[k](s,t)); }); });
    draw(l);
  });
} };
})();
