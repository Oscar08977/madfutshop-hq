/* FutCentral HQ – screen. On the Mac it measures live; on the phone it reads the Mac's numbers from the private relay. */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const DAY = 864e5, HOUR = 36e5, MIN = 6e4;
const API = 'https://script.google.com/macros/s/AKfycbwW25Fz5r9Ywy0gLT3bxVHr2nO24osyCNZ5t5a-grEmX9FQ9h-SwcohUlLLR1L6gX8a/exec';
const DEMO = /demo/.test(location.hash);
const EXT = !!(window.chrome && chrome.storage && chrome.runtime && chrome.runtime.id);
/* live reading (TikTok + YouTube pages) only in Chrome on the Mac; everywhere else (iPhone) use the numbers the Mac synced */
const LIVE = EXT && !DEMO && FC.macChrome();
const REMOTE = !LIVE && !DEMO;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf = v => v==null||isNaN(v) ? '—' : new Intl.NumberFormat('en-GB').format(Math.round(v));
const short = v => v==null ? '—' : v>=1e6 ? (v/1e6).toFixed(v>=1e7?1:2).replace(/\.?0+$/,'')+'M' : v>=1e4 ? (v/1e3).toFixed(1).replace(/\.0$/,'')+'K' : nf(v);
const ago = t => { const s=(Date.now()-t)/1000; return s<60?'just now':s<3600?Math.round(s/60)+' min ago':s<86400?Math.round(s/3600)+' h ago':Math.round(s/86400)+' d ago'; };
const ls = (k,v) => { try { if(v===undefined) return JSON.parse(localStorage.getItem(k)||'null'); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };
const hqKey = () => { try { return localStorage.getItem('mfs_hq_key') || ''; } catch { return ''; } };
async function hq(body){ const r = await fetch(API,{method:'POST',body:JSON.stringify(Object.assign({k:hqKey()},body))}); return r.json(); }

let M=null, period=ls('fc_period')||'7d', lastOk=0, busy=false;
let yt=null, tt=null, snaps=[], hist=null, errs={}, ytAt=0, salesToday=null, ttLast=null;
const anim=new WeakMap();
function count(el,to,fmt=nf){ if(!el) return; const from=anim.get(el); anim.set(el,to); if(from==null||to==null||from===to){ el.textContent=fmt(to); return; }
  const t0=performance.now(); const step=n=>{ const p=Math.min(1,(n-t0)/800), e=1-Math.pow(1-p,4); el.textContent=fmt(from+(to-from)*e); if(p<1) requestAnimationFrame(step); }; requestAnimationFrame(step);
  const card=el.closest('.card'); if(card&&to>from){ card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash'); } }

/* ---------------- data ---------------- */
async function loadHist(){ try { hist = await (await fetch('fc-history.json?'+Date.now())).json(); } catch { hist=null; } }
async function tick(force){
  if(busy) return; busy=true;
  try {
    if(REMOTE){
      if(!hqKey()){ showKeyBox(); return; }
      const r = await hq({hq:'get', slot:'fc'});
      if(r && r.err==='key'){ showKeyBox('That key was not accepted.'); return; }
      if(r && r.data){ M = phoneTT(r.data); lastOk = M.at; } else { errs.relay='No data from your Mac yet. Open MadFutShop HQ in Chrome on your Mac once (with your HQ key entered) and it starts sending.'; }
    } else if(DEMO){ M = FCM.build({yt:demoYT(), tt:demoTT(), snaps:demoSnaps(), hist, salesToday:132.5}); lastOk=Date.now(); }
    else {
      let ttOk=false;
      const jobs=[FC.tiktok({full:force}).then(v=>{tt=v; ttOk=true; delete errs.tt;}).catch(e=>errs.tt='TikTok: '+e.message)];
      if(force||Date.now()-ytAt>45000){ ytAt=Date.now(); jobs.push(FC.youtube({exactCount:24}).then(v=>{yt=v; delete errs.yt;}).catch(e=>errs.yt='YouTube: '+e.message)); }
      await Promise.all(jobs); snaps = await FC.snapshot(yt, tt);
      if(!ttLast) ttLast = (await FC.sget('fcTTLast')) || null;
      M = FCM.build({yt, tt, snaps, hist, errs:Object.assign({},errs), salesToday, ttLast}); lastOk=Date.now();
      const nl = FCM.ttLast(ttLast, M, ttOk); if(nl!==ttLast){ ttLast=nl; FC.sset({fcTTLast:nl}); }
    }
    render();
  } catch(e){ errs.load = 'Could not load: '+e.message; renderErr(); }
  finally { busy=false; }
}

/* phone: never fetch TikTok here. Use what the Mac synced, and keep this phone's own copy of the last good TikTok numbers */
function phoneTT(m){
  const key='fc_tt_phone', today=FCM.dkey(Date.now()); let last=ls(key);
  if(m.followers && m.followers.tt!=null){ last={at:m.at, day:FCM.dkey(m.at), followers:m.followers.tt, all:m.all&&m.all.tt,
    today: m.today&&m.today.tt ? m.today.tt.v : (last&&last.day===FCM.dkey(m.at)?last.today:null), v60: m.v60&&m.v60.tt ? m.v60.tt.v : null, syncedAt: (m.today&&m.today.tt&&m.today.tt.synced)||m.at};
    ls(key,last); }
  else if(last){ m.followers=m.followers||{}; m.followers.tt=last.followers; m.all=m.all||{}; if(m.all.tt==null) m.all.tt=last.all;
    if(m.today && !m.today.tt && last.day===today && last.today!=null) m.today.tt={v:last.today, full:true, synced:last.syncedAt}; }
  if(m.errs) delete m.errs.tt;   // TikTok read errors on the Mac are not something to fix on the phone
  return m;
}

/* ---------------- render ---------------- */
function renderErr(){ const e=Object.values(Object.assign({}, errs, M&&M.errs||{})); const eb=$('#errs'); eb.style.display=e.length?'block':'none'; eb.textContent=e.join(' · ');
  $('#live').className='live'+(e.length>=2?' err':''); $('#live span').textContent = DEMO?'DEMO':REMOTE?'SYNCED':e.length>=2?'OFFLINE':'LIVE'; }
function render(){
  if(!M) return; renderErr(); delete errs.relay;
  if(M.tt && M.tt.avatar && !$('#logo img')) $('#logo').innerHTML = `<img src="${esc(M.tt.avatar)}" alt="">`;
  const fy=M.followers.yt, ft=M.followers.tt, tot=(fy||0)+(ft||0);
  count($('#fTotal'), tot||null); $('#fY').textContent=nf(fy); $('#fT').textContent=nf(ft);
  if(tot){ $('#fSplitY').style.width=(fy/tot*100)+'%'; $('#fSplitT').style.width=(ft/tot*100)+'%'; }
  $('#fToday').innerHTML = M.followers.today!=null ? `<span class="up">▲ ${nf(M.followers.today)}</span> today` : '';
  const TL = M.ttLast;
  const ttTxt = t => t ? nf(t.v)+(t.synced?` <small class="syn">synced ${ago(t.synced)}</small>`:'')
    : TL&&TL.at ? `<small class="syn">synced ${ago(TL.at)}</small>` : '<small class="syn">waiting for Mac</small>';
  const pair = (o, el, sub, label) => { const y=o.yt, t=o.tt; count($(el), y||t ? (y?y.v:0)+(t?t.v:0) : null);
    $(sub).innerHTML = y||t ? `<span class="dot yt"></span>${nf(y&&y.v)} &nbsp;<span class="dot tt"></span>${ttTxt(t)}${label?` · ${label}`:((y&&!y.full)?' · still filling up':'')}` : 'collecting… (needs a few minutes)'; };
  pair(M.v60, '#v60', '#v60s', ''); pair(M.today, '#vToday', '#vTodayS', 'since midnight');
  count($('#vAll'), M.all.yt||M.all.tt ? (M.all.yt||0)+(M.all.tt||0) : null, short);
  $('#vAllS').innerHTML = `<span class="dot yt"></span>${short(M.all.yt)} &nbsp;<span class="dot tt"></span>${short(M.all.tt)}`;
  renderPeriods(); renderChart(); renderVids(); renderSched();
  $('#upd').textContent = lastOk ? (REMOTE?'From your Mac · ':'Updated ')+ago(lastOk) : 'Connecting…';
}
function renderPeriods(){
  const P = FCM.PERIODS;
  $('#ptabs').innerHTML = P.map(([k,l])=>`<button data-p="${k}" class="${k===period?'on':''}">${l}</button>`).join('');
  const C = M.periods;
  const fmt=(v,ap)=> v==null?'<span class="na">—</span>':nf(v)+(ap?`<small>${esc(ap)}</small>`:'');
  const sum=(a,b,x,y)=> a==null&&b==null?'<span class="na">—</span>':nf((a||0)+(b||0))+((a==null||b==null)?`<small>${a==null?'TikTok only':'YouTube only'}</small>`:(x||y)?'<small>≈</small>':'');
  const rows=[
    ['👁 Total views',k=>sum(C[k].ytV,C[k].ttV,C[k].ap.ytV,C[k].ap.ttV),'tot'],
    ['<span class="dot yt"></span>YouTube views',k=>fmt(C[k].ytV,C[k].ap.ytV)],
    ['<span class="dot tt"></span>TikTok views',k=>fmt(C[k].ttV,C[k].ap.ttV)],
    ['👥 Followers <small>total · then new</small>',k=>sum(C[k].ytF,C[k].ttF,C[k].ap.ytF,C[k].ap.ttF),'tot'],
    ['<span class="dot yt"></span>YouTube subscribers',k=>fmt(C[k].ytF,C[k].ap.ytF)],
    ['<span class="dot tt"></span>TikTok followers',k=>fmt(C[k].ttF,C[k].ap.ttF)],
    ['🎬 Videos posted',k=>C[k].ytN==null&&C[k].ttN==null?'<span class="na">—</span>':`${C[k].ytN??'—'} <small>YT · TT ${C[k].ttN??'—'}</small>`]];
  $('#ptable').innerHTML = '<tr><th></th>'+P.map(([k,l])=>`<th class="${k===period?'on':''}">${l}</th>`).join('')+'</tr>'+
    rows.map(r=>`<tr class="${r[2]||''}"><td>${r[0]}</td>${P.map(([k])=>`<td class="${k===period?'on':''}">${r[1](k)}</td>`).join('')}</tr>`).join('');
  $('#pnote').innerHTML = M.histUpdated?`Studio numbers synced ${ago(Date.parse(M.histUpdated))}`:'';
  $('#ptabs').querySelectorAll('button').forEach(b=>b.onclick=()=>{ period=b.dataset.p; ls('fc_period',period); renderPeriods(); });
}
function renderChart(){ const out=M.chart||[], max=Math.max(1,...out.map(o=>o.y+o.t));
  $('#bars').innerHTML = out.map(o=>`<div title="YouTube ${nf(o.y)} · TikTok ${nf(o.t)}"><i class="t" style="height:${o.t/max*92}%"></i><i class="y" style="height:${o.y/max*92}%"></i><span>${o.l}</span></div>`).join(''); }
function renderVids(){
  const card=(s,img,fb,title,stats,vel,top)=>`<a class="vid" href="${esc(s.url)}" target="_blank" rel="noopener"><div class="th" style="background-image:url('${esc(img||'')}')${fb?`,url('${esc(fb)}')`:''}">${s.t&&Date.now()-s.t<DAY?'<span class="badge">NEW</span>':''}${vel===top&&top>0?'<span class="hot">🔥 fastest</span>':''}<div class="vw">${short(s.views)}<small>views${vel?` · ${nf(vel)}/h`:''}</small></div></div><div class="meta"><div class="ti">${esc((title||'').replace(/#\S+/g,'').trim())}</div><div class="st">${stats}</div></div></a>`;
  if(M.yt){ const L=M.yt.shorts, v=L.map(s=>s.t?s.views/Math.max(1,(Date.now()-s.t)/HOUR):0), top=Math.max(...v,0);
    $('#ytTag').textContent=`${M.yt.count} recent · exact views`;
    $('#ytVids').innerHTML = L.map((s,i)=>card(s,s.thumb,`https://i.ytimg.com/vi/${s.id}/hqdefault.jpg`,s.title,`<span>${s.t?ago(s.t):''}</span>`,v[i],top)).join('') || '<div class="empty">No Shorts found</div>'; }
  if(M.tt){ const L=M.tt.items, v=L.map(s=>s.views/Math.max(1,(Date.now()-s.t)/HOUR)), top=Math.max(...v,0);
    $('#ttTag').textContent=`${nf(M.tt.videos)} videos · ${short(M.tt.likes)} likes`;
    $('#ttVids').innerHTML = L.map((s,i)=>card(s,s.cover,null,s.desc,`<span>❤ ${short(s.likes)} · 💬 ${short(s.comments)}</span><span>${ago(s.t)}</span>`,v[i],top)).join('') || '<div class="empty">No TikToks found</div>'; }
}

/* ---------------- schedule (shared with the phone through your backend when the HQ key is set) ---------------- */
const DEFAULTS=[{id:'v1',text:'Post FutCentral video #1',time:'12:00',auto:'video1'},{id:'v2',text:'Post FutCentral video #2',time:'18:00',auto:'video2'},{id:'gym',text:'Gym',time:''},{id:'sales',text:'MadFutShop sales £100+ (happy at £150)',time:'',auto:'sales'}];
const dkey = FCM.dkey;
function sched(){ const s=ls('fc_sched')||{}; s.daily=s.daily||DEFAULTS; s.days=s.days||{}; return s; }
let schedPush=null;
function saveSched(s){ s.ts=Date.now(); const cut=dkey(Date.now()-30*DAY); Object.keys(s.days).forEach(d=>{ if(d<cut) delete s.days[d]; }); ls('fc_sched',s);
  if(hqKey()&&!DEMO){ clearTimeout(schedPush); schedPush=setTimeout(()=>hq({hq:'sched_put',data:s}).catch(()=>{}),600); } }
async function pullSched(){ if(!hqKey()||DEMO) return; try{ const r=await hq({hq:'sched_get'}); const remote=r&&r.data, local=ls('fc_sched');
  if(remote && (!local||!local.ts||remote.ts>local.ts)) ls('fc_sched',remote); else if(local&&local.ts&&(!remote||local.ts>remote.ts)) hq({hq:'sched_put',data:local}).catch(()=>{}); }catch{} }
let selDay=dkey(Date.now());
function tasksFor(day){ const s=sched(), d=s.days[day]||{done:{},extra:[]}, up=(M&&M.uploads&&M.uploads[day])||0;
  const sales = salesToday!=null ? salesToday : (M && M.salesToday);
  return [...s.daily, ...(d.extra||[])].sort((a,b)=>(a.time||'99').localeCompare(b.time||'99')).map(t=>{ let done=!!(d.done||{})[t.id], note='';
    if(t.auto==='video1'){ if(up>=1) done=true; note=`${up} posted`; }
    if(t.auto==='video2'){ if(up>=2) done=true; note=`${up} posted`; }
    if(t.auto==='sales'&&day===dkey(Date.now())&&sales!=null){ if(sales>=100) done=true; note='£'+(+sales).toFixed(2)+' today'; }
    return {...t,done,note}; }); }
function renderSched(){
  const days=[...Array(7)].map((_,i)=>dkey(Date.now()-(6-i)*DAY)), c=2*Math.PI*12;
  $('#week').innerHTML=days.map(d=>{ const ts=tasksFor(d), pct=ts.length?ts.filter(t=>t.done).length/ts.length:0, dt=new Date(d+'T12:00:00');
    return `<div class="day ${d===selDay?'sel':''}" data-d="${d}"><div class="d">${dt.toLocaleDateString('en-GB',{weekday:'short'})}</div><div class="n">${dt.getDate()}</div><svg class="ring" viewBox="0 0 30 30"><circle cx="15" cy="15" r="12" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="3"/><circle cx="15" cy="15" r="12" fill="none" stroke="${pct>=1?'#34E3A0':'#FFD76A'}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c*(1-pct)}" transform="rotate(-90 15 15)"/></svg></div>`; }).join('');
  $('#week').querySelectorAll('.day').forEach(el=>el.onclick=()=>{ selDay=el.dataset.d; renderSched(); });
  const ts=tasksFor(selDay), done=ts.filter(t=>t.done).length;
  $('#schedTag').textContent=(selDay===dkey(Date.now())?'Today':new Date(selDay+'T12:00:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'short'}))+` · ${done}/${ts.length}`;
  let streak=0; for(let i=0;i<30;i++){ const t=tasksFor(dkey(Date.now()-i*DAY)); if(t.length&&t.every(x=>x.done)) streak++; else if(i>0) break; }
  const v7=days.reduce((a,d)=>a+((M&&M.uploads&&M.uploads[d])||0),0);
  $('#streak').innerHTML=`<span>🔥 <b>${streak}</b> day streak</span><span>🎬 <b>${v7}</b>/14 videos this week</span>`;
  $('#tasks').innerHTML=ts.map(t=>`<div class="task ${t.done?'done':''}"><button class="chk" data-tog="${esc(t.id)}">${t.done?'✓':''}</button><div><div class="tt-text">${esc(t.text)}</div>${t.note?`<div class="tt-sub">${esc(t.note)}</div>`:''}</div>${t.auto?'<span class="auto">AUTO</span>':`<span class="time">${esc(t.time||'')}</span>`}<button class="del" data-del="${esc(t.id)}" title="Remove">✕</button></div>`).join('')||'<div class="empty">No tasks</div>';
  $('#tasks').querySelectorAll('[data-tog]').forEach(b=>b.onclick=()=>{ const s=sched(), d=s.days[selDay]=s.days[selDay]||{done:{},extra:[]}; d.done=d.done||{}; d.done[b.dataset.tog]=!d.done[b.dataset.tog]; saveSched(s); renderSched(); });
  $('#tasks').querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{ const id=b.dataset.del, s=sched();
    if(s.daily.some(x=>x.id===id)){ if(!confirm('Remove this from your daily tasks (every day)?')) return; s.daily=s.daily.filter(x=>x.id!==id); }
    else { const d=s.days[selDay]; if(d) d.extra=(d.extra||[]).filter(x=>x.id!==id); }
    saveSched(s); renderSched(); });
}
$('#addForm').addEventListener('submit',e=>{ e.preventDefault(); const text=$('#addText').value.trim(); if(!text) return;
  const s=sched(), d=s.days[selDay]=s.days[selDay]||{done:{},extra:[]}; d.extra=d.extra||[]; d.extra.push({id:'x'+Date.now(),text,time:$('#addTime').value});
  saveSched(s); $('#addText').value=''; $('#addTime').value=''; renderSched(); });

/* MadFutShop sales today from the store connection saved on this device */
async function pollSales(){ try { const cfg=JSON.parse(localStorage.getItem('mfs_hq_cfg_v1')||'null'); if(!cfg||!(cfg.token||cfg.proxy)) return;
  const params={createdFrom:Math.floor(FCM.sod()/1000), limit:100}; let d;
  if(cfg.proxy){ const r=await hq({hq:'ecwid', path:'orders', params}); if(!r.ok||r.status>=400) return; d=JSON.parse(r.body); }
  else { const r=await fetch(`https://app.ecwid.com/api/v3/${encodeURIComponent(cfg.storeId)}/orders?createdFrom=${params.createdFrom}&limit=100`,{headers:{Authorization:'Bearer '+cfg.token}}); if(!r.ok) return; d=await r.json(); }
  salesToday=(d.items||[]).filter(o=>o.paymentStatus==='PAID'||o.paymentStatus==='PARTIALLY_REFUNDED').reduce((a,o)=>a+(+o.total||0)-(+o.refundedAmount||0),0); } catch {} }

/* phone: HQ key box */
function showKeyBox(msg){ const eb=$('#errs'); eb.style.display='block';
  eb.innerHTML=`🔑 Enter your HQ key to load FutCentral stats from your Mac.${msg?` <b>${esc(msg)}</b>`:''}<form id="kf" style="display:flex;gap:8px;margin-top:10px"><input id="kin" type="password" placeholder="HQ key" style="flex:1;background:#17181f;border:1px solid #2a2c37;border-radius:10px;padding:10px;color:#fff"><button class="btn">Unlock</button></form>`;
  $('#kf').onsubmit=e=>{ e.preventDefault(); const k=$('#kin').value.trim(); if(!k) return; localStorage.setItem('mfs_hq_key',k); eb.style.display='none'; pullSched().then(()=>tick(true)); }; }

/* demo data */
function demoYT(){ const n=Date.now(); return {subs:25500,totalViews:12665867+Math.round(Math.random()*90),recentSum:0,shorts:['PLAYERS WHO PLAYED FOR REAL MADRID & BARCELONA XI!','BARCELONA XI IF RATINGS WERE SHIRT NUMBERS!','MAN CITY XI IF RATINGS WERE SHIRT NUMBERS!','ARSENAL XI BASED ON CURRENT FORM','LIVERPOOL XI RATINGS BASED ON FORM','BEST XI OF PLAYERS UNDER 21'].map((t,i)=>({id:'d'+i,title:t,views:[20905,13400,33100,48200,91200,27700][i],t:n-[9,33,57,80,104,128][i]*HOUR,thumb:'',url:'#'}))}; }
function demoTT(){ const n=Date.now(); return {followers:23985,likes:485495,videos:103,totalViews:5212000+Math.round(Math.random()*50),complete:true,items:['Players Who Have Played For Both Real Madrid & Barcelona','Barcelona’s XI If Their Ratings Were Their Shirt Numbers','Man City XI if ratings were shirt numbers','Arsenal XI based on current form','Liverpool XI ratings on form','Best U21 XI'].map((d,i)=>({id:'t'+i,desc:d,views:[3680,12500,22100,40100,77800,18800][i],likes:[210,880,1500,2900,5100,1200][i],comments:[12,40,77,160,240,51][i],t:n-[10,31,55,79,103,127][i]*HOUR,cover:'',url:'#'}))}; }
function demoSnaps(){ const n=Date.now(), o=[]; for(let i=200;i>=0;i--) o.push({t:n-i*MIN,yv:12665867-i*55,ys:25500,yr:500000-i*40,yi:'a',tv:5212000-i*35,tf:23985-Math.floor(i/30)}); return o; }

/* loop */
$('#refresh').onclick=()=>tick(true);
setInterval(()=>{ const d=new Date(); $('#clock').textContent=d.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'})+' · '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}); if(lastOk) $('#upd').textContent=(REMOTE?'From your Mac · ':'Updated ')+ago(lastOk); },1000);
(async()=>{
  if(LIVE) snaps=(await FC.sget('fcSnaps'))||[];
  if(!REMOTE) await loadHist();
  await pullSched(); renderSched(); await tick(true);
  pollSales().then(renderSched);
  setInterval(()=>{ if(!document.hidden) tick(false); }, REMOTE?20000:15000);
  setInterval(()=>{ pollSales(); if(!REMOTE) loadHist(); pullSched().then(renderSched); }, 120000);
})();
})();
