/* MadFutShop HQ v2 – tabs, privacy, Site page (pack opener, codes, SBCs) and Claude's inbox */
(() => {
'use strict';
const H = window.HQ; if(!H) return;
const $ = s => document.querySelector(s);
const esc = H.esc, nfmt = H.nfmt, money = H.money;
const PACK_API = 'https://script.google.com/macros/s/AKfycbwW25Fz5r9Ywy0gLT3bxVHr2nO24osyCNZ5t5a-grEmX9FQ9h-SwcohUlLLR1L6gX8a/exec';
const WHEEL = 'https://script.google.com/macros/s/AKfycbyJ6BtRSmq3P8CGmbfz_PUno5hvdr2FpzJpK2P-Ox2E-OwHIYddDWczLWhDpcnk4SvR/exec';
const CNT = 'https://countapi.mileshilliard.com/api/v1/get/';
const EXL = { year:['Whole Shop For A Year',1], pick91:['Free 91+ Of Your Choice',10], ubt:['Unlimited Bot Trades',12], upk:['Unlimited Packs',12],
  cr10:['£10 Store Credit',25], bt25:['25 Free Bot Trades',80], d25:['25% Discount',20], bt5:['5 Free Bot Trades',100], d10:['10% Discount',50] };
const SBCS = ['austrian-bundesliga','ferran-torres','ainhoa-marin','malen-serie-a','raphinha','mbappe','pascal-gross','nicolas-jackson','claudia-pina','michael-olise','fullkrug','calo','chloe-kelly','sinayoko','varane','zola','blaszczykowski','malen-world-potm','konsa-world-potm','kane-world-potm','zabiri'];
const SBC_NAMES = {'austrian-bundesliga':'Austrian Bundesliga (Sara)','ferran-torres':'Ferran Torres POTM','ainhoa-marin':'Ainhoa Marín POTM','malen-serie-a':'Donyell Malen POTM (Serie A)','raphinha':'Raphinha POTM','mbappe':'Kylian Mbappé POTM','pascal-gross':'Pascal Groß POTM','nicolas-jackson':'Nicolas Jackson POTM','claudia-pina':'Claudia Pina POTM'};
const nice = id => SBC_NAMES[id] || id.split('-').map(w=>w==='potm'?'POTM':w[0].toUpperCase()+w.slice(1)).join(' ');
const demo = () => H.S.demo;
const ls = (k,v) => { try { if(v===undefined) return localStorage.getItem(k); localStorage.setItem(k,v); } catch { return null; } };

/* ---------------- tabs ---------------- */
let siteAt = 0;
function show(pg){
  if(pg==='inbox' || !['store','site','fc'].includes(pg)) pg='store';   // Inbox tab removed: customer messages live in Morning HQ
  document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('on', b.dataset.pg===pg));
  ['store','site','inbox','fc'].forEach(p=>{ const el=document.getElementById('pg'+p[0].toUpperCase()+p.slice(1)); if(el) el.hidden = p!==pg; });
  document.body.classList.toggle('fcOn', pg==='fc');
  ls('mfs_hq_tab', pg); window.scrollTo({top:0});
  if(pg==='store') window.dispatchEvent(new Event('resize'));
  if(pg==='site' && Date.now()-siteAt > 20000){ siteAt=Date.now(); pollPack(); pollCounters(false).then(renderCodeEditor); pollSpins(); pollWheel(); pollHqStats(); }
  if(pg==='fc' && !$('#fcFrame')){ const f=document.createElement('iframe'); f.id='fcFrame'; f.src='fc.html?embed=1&v=10'; f.title='FutCentral HQ'; f.scrolling='no';
    f.addEventListener('load', fitFc); $('#pgFc').appendChild(f); }
  if(pg==='fc') fitFc();
}
// FutCentral sits in the page flow and grows to its full height, so the page scrolls normally (no overlay on top of other tabs)
function fitFc(){
  const f = $('#fcFrame'); if(!f) return;
  try { const doc = f.contentDocument; if(!doc || !doc.body) return;
    const h = Math.max(doc.body.scrollHeight, doc.documentElement.scrollHeight);
    if(h > 50 && Math.abs(h - f.offsetHeight) > 2) f.style.height = h + 'px';
    if(!f._ro && window.ResizeObserver){ f._ro = new ResizeObserver(fitFc); f._ro.observe(doc.body); }
  } catch {}
}
setInterval(()=>{ if(document.body.classList.contains('fcOn')) fitFc(); }, 1500);
document.querySelectorAll('#tabs button').forEach(b=>b.addEventListener('click',()=>show(b.dataset.pg)));
/* on a phone the tab bar lives directly under <body> so iPhone always draws it at the bottom; on a big screen it sits in the header */
{ const tabs=$('#tabs'), hdr=$('header.top'), app=$('#app'), mq=matchMedia('(max-width:700px)');
  const place=()=>{ if(mq.matches){ if(tabs.parentNode!==document.body) app.after(tabs); } else if(tabs.parentNode!==hdr){ hdr.insertBefore(tabs, hdr.querySelector('.spacer')); } };
  place(); mq.addEventListener ? mq.addEventListener('change', place) : mq.addListener(place); }

/* ---------------- privacy: tap to reveal for 3 s ---------------- */
let revT=null, revI=null;
function reveal(){
  document.body.classList.add('reveal'); let n=3; $('#revealN').textContent=n;
  clearTimeout(revT); clearInterval(revI);
  revI=setInterval(()=>{ n--; if(n>0) $('#revealN').textContent=n; },1000);
  revT=setTimeout(()=>{ document.body.classList.remove('reveal'); clearInterval(revI); },3000);
}
document.addEventListener('click', e => { if(e.target.closest('.pv, .mk-f, #btnEye')) { e.preventDefault(); reveal(); } }, true);
document.addEventListener('visibilitychange', () => { if(document.hidden){ document.body.classList.remove('reveal'); } });

/* ---------------- helpers ---------------- */
async function getJSON(u){ const r=await fetch(u+(u.includes('?')?'&':'?')+'_='+Date.now()); if(!r.ok) throw new Error(r.status); return r.json(); }
async function cnt(key){ try { const d=await getJSON(CNT+encodeURIComponent(key)); return +d.value||0; } catch { return null; } }
const tile = (l,v,s='') => `<div class="tile"><div class="l">${l}</div><div class="v">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
const rows = (list, fmt) => list.length ? list.map((r,i)=>`<div class="row"><span class="rk">${i+1}</span><div class="rn"><div>${esc(r[0])}</div></div><div class="rv">${fmt(r)}</div></div>`).join('') : '<div class="empty">Nothing yet</div>';

/* ---------------- pack opener ---------------- */
let packMode = ls('mfs_hq_pm') || 'live', lbBoard='today', packData=null;
document.querySelectorAll('#packMode button').forEach(b=>{ b.classList.toggle('on', b.dataset.m===packMode); b.onclick=()=>{ packMode=b.dataset.m; ls('mfs_hq_pm',packMode); document.querySelectorAll('#packMode button').forEach(x=>x.classList.toggle('on',x===b)); pollPack(); }; });
document.querySelectorAll('#lbSeg button').forEach(b=>b.onclick=()=>{ lbBoard=b.dataset.b; document.querySelectorAll('#lbSeg button').forEach(x=>x.classList.toggle('on',x===b)); renderPack(); });

async function pollPack(){
  if(demo()){ packData = demoPack(); return renderPack(); }
  const t = packMode==='test' ? '&test=1' : '';
  try {
    const [tot, lb, list] = await Promise.all([ getJSON(PACK_API+'?x=1'+t), getJSON(PACK_API+'?lb=1'+t), getJSON(PACK_API+'?list=1'+t) ]);
    packData = {tot, lb, list, err:null};
  } catch(e){ packData = Object.assign(packData||{}, {err:'Could not reach the pack stats backend right now.'}); }
  renderPack();
}
function renderPack(){
  const d = packData; if(!d) return;
  const T = d.tot || {}, lb = d.lb || {}, L = d.list || {};
  const ban = $('#packBanner');
  if(d.err){ ban.hidden=false; ban.textContent='⚠️ '+d.err; }
  else if(!T.packs && packMode==='live'){ ban.hidden=false; ban.textContent='🚀 Pack mode goes live on 20 December. These numbers will start moving as soon as players open packs. Switch to Test to see your test runs.'; }
  else ban.hidden=true;
  $('#packSub').textContent = `madfutshop.com/packs · ${packMode==='test'?'TEST data from your preview link':'live players'} · updated ${T.updated? H.ago(Date.parse(T.updated)) : '—'}`;
  $('#packTiles').innerHTML =
    tile('Packs opened', nfmt(T.packs), `${nfmt(lb.players)} players`) +
    tile('Cards pulled', nfmt(T.cards), `pack value ${money(T.value||0,0)}`) +
    tile('Walkouts', nfmt(T.walkouts), T.packs? ((T.walkouts||0)/T.packs*100).toFixed(1)+'% of packs':'') +
    tile('Cards added to basket', nfmt(T.added), `${nfmt(T.untradeables)} untradeables · ${nfmt(T.promos)} promos`);
  const ex = T.ex || {};
  $('#exList').innerHTML = Object.entries(EXL).map(([k,[n,lim]])=>{ const c=+ex[k]||0;
    return `<div class="xrow"><span>${esc(n)}</span><b class="num">${c} / ${lim}</b><div class="bar"><i style="width:${Math.min(100,c/lim*100)}%"></i></div></div>`; }).join('');
  const board = lb[lbBoard] || [];
  const unit = {today:' packs',week:' packs',spent:'',bought:' cards',walk:' walkouts'}[lbBoard];
  $('#lbList').innerHTML = rows(board, r => lbBoard==='spent' ? money(+r[1]||0) : nfmt(r[1])+`<small>${unit.trim()}</small>`);
  $('#bestList').innerHTML = rows((L.best||[]).slice(0,8), r => `${esc(r[1])}<small>${esc(r[2]||'')}</small>`);
  $('#topPulls').innerHTML = rows((L.top||[]).slice(0,8), r => `${nfmt(r[3])}×<small>${esc(r[1])} ${esc(r[2]==='sp'?'special':r[2]==='pr'?'promo':'gold')}</small>`);
}

/* ---------------- codes + SBC counters ---------------- */
let codes = null, codesAt = 0, cntAt = 0;
async function loadCodes(){
  if(demo()) return [{name:'30× FC Pro Live Pack',code:'ROEYPB',backups:['BCCWQU','MMMFWF']},{name:'x3 Random Special Pack',code:'GHSWAZ',backups:['EMKNTC']},{name:'100 FC Pro Live',code:'OKYFIF',backups:[]}];
  const h = await (await fetch('https://madfutshop.com/MadFutCodes?_='+Date.now())).text();
  const out=[], seen=new Set();
  for(const m of h.matchAll(/name:'((?:[^'\\]|\\.)*)',code:'([^']*)'(?:,backups:\[([^\]]*)\])?/g)){
    const code=m[2]; if(seen.has(code)) continue; seen.add(code);
    out.push({name:m[1].replace(/\\'/g,"'"), code, backups:(m[3]||'').match(/[A-Z0-9]{4,}/g)||[]});
  }
  return out;
}
async function pollCounters(force){
  if(!force && Date.now()-cntAt < 60000) return; cntAt = Date.now();
  // totals
  const keys = ['codes_copied','codes_worked','codes_posted','codes_visits','sbc_views','sbc_done','sbc_worked','sbc_bundles'];
  const tv = demo() ? [1840,622,214,9310,15200,2105,1388,410] : await Promise.all(keys.map(k=>cnt('madfutshop_st_'+k)));
  const T = Object.fromEntries(keys.map((k,i)=>[k,tv[i]]));
  const f = v => v==null ? '—' : nfmt(v);
  $('#codeTiles').innerHTML = tile('Codes copied',f(T.codes_copied)) + tile('Said "it worked"',f(T.codes_worked)) + tile('Codes posted',f(T.codes_posted),'all-time') + tile('Page visits',f(T.codes_visits),'one per device per day');
  $('#sbcTiles').innerHTML = tile('Solutions viewed',f(T.sbc_views)) + tile('SBCs completed',f(T.sbc_done)) + tile('Said it worked',f(T.sbc_worked)) + tile('Card bundles added',f(T.sbc_bundles));
  // code list
  try { if(!codes || Date.now()-codesAt>300000){ codes = await loadCodes(); codesAt=Date.now(); } } catch { codes = codes || []; }
  const live = (codes||[]).filter(c=>/^[A-Z0-9]{4,}$/.test(c.code));
  const cs = demo() ? live.map((_,i)=>[220-i*60, 140-i*40]) : await Promise.all(live.map(c=>Promise.all([cnt('madfutshop_st_ccopy_'+c.code), cnt('madfutshop_up_'+c.code)])));
  $('#codesTag').textContent = `${live.length} live codes · ${(codes||[]).length-live.length} coming soon`;
  $('#codesTbl').innerHTML = live.length ? '<tr><th>Code</th><th>Reward</th><th>Backups</th><th style="text-align:right">Copied</th><th style="text-align:right">Worked</th></tr>' +
    live.map((c,i)=>`<tr><td><code>${esc(c.code)}</code></td><td>${esc(c.name)}</td><td><small>${c.backups.length ? esc(c.backups.slice(0,4).join(' · '))+(c.backups.length>4?` +${c.backups.length-4}`:'') : '—'}</small></td><td class="n">${f(cs[i][0])}</td><td class="n">${f(cs[i][1])}</td></tr>`).join('')
    : '<tr><td class="empty">Could not read the codes list from madfutshop.com/MadFutCodes.</td></tr>';
  // sbc table
  const ss = demo() ? SBCS.map((_,i)=>[900-i*35, 120-i*5, 80-i*3]) : await Promise.all(SBCS.map(id=>Promise.all([cnt('madfutshop_st_sview_'+id), cnt('madfutshop_st_sdone_'+id), cnt('madfutshop_sbc_up_'+id)])));
  const order = SBCS.map((id,i)=>[id,ss[i]]).sort((a,b)=>(b[1][0]||0)-(a[1][0]||0));
  $('#sbcTbl').innerHTML = '<tr><th>SBC</th><th style="text-align:right">Views</th><th style="text-align:right">Completed</th><th style="text-align:right">Worked</th></tr>' +
    order.map(([id,v])=>`<tr><td>${esc(nice(id))}</td><td class="n">${f(v[0])}</td><td class="n">${f(v[1])}</td><td class="n">${f(v[2])}</td></tr>`).join('');
}

/* ---------------- spin wheel ---------------- */
async function pollSpins(){
  let w;
  if(demo()) w = ['UNLIMITED CARDS','UNLIMITED PACKS','5% OFF','UNLIMITED LTM POINTS','x50 BOT TRADES','UNLIMITED COINS'].map((p,i)=>({prize:p, ig:i%3?'':'bonus'}));
  else { try { w = (await getJSON(WHEEL+'?action=recent')).wins || []; } catch { w = null; } }
  if(!w){ $('#spinList').innerHTML='<div class="empty">Could not reach the wheel backend right now.</div>'; return; }
  const c={}; w.forEach(x=>c[x.prize]=(c[x.prize]||0)+1);
  $('#spinTag').textContent = `last ${w.length} spins`;
  $('#spinList').innerHTML = Object.entries(c).sort((a,b)=>b[1]-a[1]).map(([p,n],i)=>`<div class="row"><span class="rk">${i+1}</span><div class="rn"><div>${esc(p)}</div><div class="mini"><i style="width:${n/w.length*100}%"></i></div></div><div class="rv">${n}<small>of last ${w.length}</small></div></div>`).join('') || '<div class="empty">No spins yet</div>';
}

/* ---------------- HQ backend: key, daily pack chart, codes editor, spin totals ---------------- */
const hqKey = () => ls('mfs_hq_key') || '';
async function hqPost(body){ const r=await fetch(PACK_API,{method:'POST',body:JSON.stringify(Object.assign({k:hqKey()},body))}); return r.json(); }
function bars(el, pts){ const max=Math.max(1,...pts.map(p=>p[1])); el.innerHTML = pts.map(p=>`<div title="${esc(p[0])}: ${nfmt(p[1])}"><b>${p[1]?nfmt(p[1]):''}</b><i style="height:${p[1]/max*100}%"></i><span>${esc(p[2]||'')}</span></div>`).join(''); }
const dshort = k => { const m=String(k).match(/(\d{4})-?(\d\d)-?(\d\d)/); return m? `${+m[3]}/${+m[2]}` : String(k); };
let statsAt=0;
async function pollHqStats(){
  if(demo()){ bars($('#packDaily'), Array.from({length:30},(_,i)=>['d',Math.round(800+Math.random()*1500+i*60), i%5===4?`${i+1}/12`:''])); $('#packDailyTag').textContent='last 30 days · sample'; return; }
  if(!hqKey()){ $('#packDaily').innerHTML='<div class="empty" style="width:100%">Add your HQ key in the Codes section below to see this.</div>'; return; }
  if(Date.now()-statsAt<60000) return; statsAt=Date.now();
  try { const d = await hqPost({hq:'stats'});
    if(!d.ok){ $('#packDaily').innerHTML=`<div class="empty" style="width:100%">${d.err==='key'?'The HQ key doesn\'t match the one in your Apps Script.':'Backend update not installed yet.'}</div>`; return; }
    const days=(d.days||[]).slice(-30); bars($('#packDaily'), days.map((r,i)=>[r[0], r[1], (i%5===4||i===days.length-1)?dshort(r[0]):'']));
    const o=d.orders||{}; $('#packDailyTag').textContent = `last 30 days · pulled cards bought: ${nfmt(o.paid)} orders, ${money(o.value||0)} (${nfmt(o.today)} today)`;
  } catch { $('#packDaily').innerHTML='<div class="empty" style="width:100%">Could not reach the stats backend.</div>'; }
}
async function pollWheel(){
  let d=null;
  if(demo()) d={spins:2410,bonusSpins:640,igBonus:655,today:84,todayIg:19,days:Object.fromEntries(Array.from({length:14},(_,i)=>['2026-12-'+String(i+4).padStart(2,'0'),60+Math.round(Math.random()*120)]))};
  else { try { d=await getJSON(WHEEL+'?action=hqstats'); } catch {} }
  if(!d || d.spins==null){ $('#spinTiles').innerHTML='<div class="empty" style="grid-column:1/-1">Spin totals appear once the wheel add-on (wheel-hq.gs) is installed.</div>'; $('#spinDaily').innerHTML=''; return; }
  $('#spinTiles').innerHTML = tile('Spins today', nfmt(d.today), `${nfmt(d.todayIg)} Instagram bonus entries`) + tile('All-time spins', nfmt(d.spins), `${nfmt(d.bonusSpins)} bonus spins`) + tile('Instagram handles collected', nfmt(d.igBonus)) + tile('Spins per day (avg)', nfmt(Object.values(d.days||{}).reduce((a,b)=>a+b,0)/Math.max(1,Object.keys(d.days||{}).length)));
  const ks=Object.keys(d.days||{}).sort().slice(-21); bars($('#spinDaily'), ks.map((k,i)=>[k,d.days[k],(i%4===3||i===ks.length-1)?dshort(k):'']));
}
/* codes editor */
let draft=null;
async function renderCodeEditor(){
  const box=$('#codesEdit'); if(!box) return;
  if(!hqKey()){ box.innerHTML=`<div class="banner"><div style="margin-bottom:8px">🔑 Enter your HQ key to edit codes from here (the HQ_KEY you set in your Apps Script).</div><div class="keybox"><input id="hqKeyIn" type="password" placeholder="HQ key"><button class="btn btn-gold" id="hqKeySave">Unlock</button><span id="hqKeyMsg"></span></div></div>`;
    $('#hqKeySave').onclick=async()=>{ const k=$('#hqKeyIn').value.trim(); if(!k) return; ls('mfs_hq_key',k); $('#hqKeyMsg').textContent='Checking…';
      try{ const r=await hqPost({hq:'ping'}); if(r.ok){ statsAt=0; if(window.chrome&&chrome.storage&&chrome.runtime&&chrome.runtime.id) chrome.storage.local.set({hqKey:k}); renderCodeEditor(); pollHqStats(); } else { localStorage.removeItem('mfs_hq_key'); $('#hqKeyMsg').innerHTML='<span class="errmsg">Wrong key, or the backend update isn\'t installed yet.</span>'; } }
      catch{ localStorage.removeItem('mfs_hq_key'); $('#hqKeyMsg').innerHTML='<span class="errmsg">Could not reach the backend.</span>'; } };
    return; }
  if(!draft){ let remote=null; try{ remote=await getJSON(PACK_API+'?hq=codes'); }catch{}
    draft = (remote && remote.codes && remote.codes.length) ? remote.codes : (codes||[]).map(c=>({name:c.name, code:/^[A-Z0-9]{4,}$/.test(c.code)?c.code:'', backups:c.backups, soon:!/^[A-Z0-9]{4,}$/.test(c.code)}));
    draft._src = (remote && remote.codes && remote.codes.length) ? `saved ${remote.updated? H.ago(Date.parse(remote.updated)) : ''}` : 'copied from the live page, not saved yet'; }
  box.innerHTML = `<div class="edbar"><b>✏️ Edit codes</b><small style="color:var(--dim)">${esc(draft._src||'')}</small><span style="flex:1"></span><button class="btn btn-ghost" id="cdAdd">+ Add code</button><button class="btn btn-gold" id="cdSave">Save to site</button><span id="cdMsg"></span></div>
    <div class="scroll"><table class="tbl ed"><tr><th>Reward</th><th>Code</th><th>Backups (comma separated)</th><th>Soon</th><th></th></tr>${draft.map((c,i)=>`<tr data-i="${i}"><td><input data-f="name" value="${esc(c.name)}"></td><td><input data-f="code" value="${esc(c.soon?'':c.code)}" ${c.soon?'disabled':''} style="text-transform:uppercase"></td><td><input data-f="backups" value="${esc((c.backups||[]).join(', '))}" style="text-transform:uppercase"></td><td><input type="checkbox" data-f="soon" ${c.soon?'checked':''}></td><td><button class="x" data-del="${i}">✕</button></td></tr>`).join('')}</table></div>`;
  box.querySelectorAll('input').forEach(inp=>inp.addEventListener('input',()=>{ const i=+inp.closest('tr').dataset.i, f=inp.dataset.f, c=draft[i];
    if(f==='soon'){ c.soon=inp.checked; renderCodeEditor(); } else if(f==='backups') c.backups=inp.value.split(/[\s,]+/).filter(Boolean); else c[f]=inp.value; }));
  box.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{ if(confirm('Remove this code from the list?')){ draft.splice(+b.dataset.del,1); renderCodeEditor(); } });
  $('#cdAdd').onclick=()=>{ draft.unshift({name:'',code:'',backups:[],soon:false}); renderCodeEditor(); };
  $('#cdSave').onclick=async()=>{ const m=$('#cdMsg'); m.innerHTML='Saving…';
    try{ const r=await hqPost({hq:'codes', codes:draft.map(({name,code,backups,soon})=>({name,code,backups,soon}))});
      if(r.ok){ m.innerHTML=`<span class="okmsg">✓ Saved ${r.saved} codes. The Codes page shows them on its next load.</span>`; draft=null; codesAt=0; setTimeout(renderCodeEditor,1500); }
      else m.innerHTML=`<span class="errmsg">${r.err==='key'?'Key rejected.':esc(r.err||'Not saved')}</span>`; }
    catch{ m.innerHTML='<span class="errmsg">Could not reach the backend.</span>'; } };
}

/* ---------------- Claude's inbox ---------------- */
let inbox = null, inboxFilter = 'open';
const doneSet = () => { try { return new Set(JSON.parse(ls('mfs_hq_done')||'[]')); } catch { return new Set(); } };
document.querySelectorAll('#inboxFilter button').forEach(b=>b.onclick=()=>{ inboxFilter=b.dataset.f; document.querySelectorAll('#inboxFilter button').forEach(x=>x.classList.toggle('on',x===b)); renderInbox(); });
async function loadInbox(){
  if(!document.getElementById('inboxList')) return;   // Inbox tab removed (v11)
  if(!inbox && !demo()){ try { const c=JSON.parse(ls('mfs_hq_inbox')||'null'); if(c){ inbox=c; renderInbox(); } } catch {} }   // show the last copy instantly
  if(demo()) inbox = demoInbox();
  else if(!(window.chrome&&chrome.runtime&&chrome.runtime.id)){ try { const r = hqKey() ? await hqPost({hq:'get',slot:'inbox'}) : null; inbox = (r&&r.data) || {updated:null, items:[], note: hqKey()?'unavailable':'nokey'}; } catch { inbox = {updated:null, items:[], note:'unavailable'}; } }
  else { try { inbox = await getJSON('inbox.json?'+Date.now()); } catch { inbox = {updated:null, items:[], note:'unavailable'}; } }
  if(!demo() && inbox && !inbox.note) ls('mfs_hq_inbox', JSON.stringify(inbox));
  renderInbox();
}
function renderInbox(){
  if(!document.getElementById('inboxList')) return;
  const d = inbox || {items:[]}, done = doneSet();
  const items = (d.items||[]).slice().sort((a,b)=>({urgent:0,high:1,normal:2}[a.severity]??3)-({urgent:0,high:1,normal:2}[b.severity]??3) || Date.parse(b.received||0)-Date.parse(a.received||0));
  const open = items.filter(i=>!done.has(i.id));
  const badge = $('#inboxBadge'); badge.textContent = open.length; badge.classList.toggle('show', open.length>0);
  $('#inboxSub').textContent = d.note==='nokey' ? 'Enter your HQ key (Site tab → Codes) to see Claude\'s inbox check on this phone.' : d.note==='unavailable' ? 'The inbox file could not be read. Claude\'s inbox check only shows on the Mac where it runs.' :
    d.updated ? `Checked ${H.ago(Date.parse(d.updated))} · ${d.checked||'Instagram + Discord'}` : 'No inbox check has finished yet. Claude needs your Mac awake with Chrome open to read Instagram and Discord.';
  const list = items.filter(i => inboxFilter==='all' || (inboxFilter==='open' ? !done.has(i.id) : done.has(i.id)));
  const icon = s => s==='discord' ? '💬' : s==='instagram' ? '📸' : '✉️';
  $('#inboxList').innerHTML = list.length ? list.map(i=>`<div class="msg ${esc(i.severity||'normal')}">
      <div class="src">${icon(i.source)}</div>
      <div><h4><span class="sev ${esc(i.severity||'normal')}">${esc(i.severity||'normal')}</span>${esc(i.from||'Someone')}<small style="color:var(--dim);font-weight:500">${esc(i.account||i.source||'')}</small></h4>
        <p>${esc(i.summary||'')}</p>${i.suggested?`<div class="sug">💡 ${esc(i.suggested)}</div>`:''}
        ${i.reply?`<div class="reply"><div class="rh">Suggested reply<button data-copy="${esc(i.id)}">Copy</button></div><div class="rt">${esc(i.reply)}</div></div>`:''}
        <div class="meta">${esc(i.category||'')} · ${i.received? H.ago(Date.parse(i.received)) : ''}</div></div>
      <div class="act">${i.link?`<a href="${esc(i.link)}" target="_blank" rel="noopener">Open ↗</a>`:''}<button data-done="${esc(i.id)}">${done.has(i.id)?'↩ Undo':'✓ Done'}</button></div>
    </div>`).join('') : `<div class="card empty">${inboxFilter==='open' ? '🎉 Nothing needs you right now.' : 'Nothing here.'}</div>`;
}
/* copy a suggested reply (works in the iPhone app too) */
function copyText(t){
  if(navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
  return new Promise((res,rej)=>{ const ta=document.createElement('textarea'); ta.value=t; ta.setAttribute('readonly',''); ta.style.cssText='position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0,t.length); const ok=document.execCommand('copy'); ta.remove(); ok?res():rej(); });
}
document.addEventListener('click', e => { const b=e.target.closest('[data-copy]'); if(!b) return;
  const it=((inbox&&inbox.items)||[]).find(x=>String(x.id)===b.dataset.copy); if(!it||!it.reply) return;
  copyText(it.reply).then(()=>{ b.textContent='Copied ✓'; b.classList.add('ok'); }).catch(()=>{ b.textContent='Select & copy'; })
    .finally(()=>setTimeout(()=>{ b.textContent='Copy'; b.classList.remove('ok'); },2000)); });
document.addEventListener('click', e => { const b=e.target.closest('[data-done]'); if(!b) return; const s=doneSet(), id=b.dataset.done; s.has(id)?s.delete(id):s.add(id); ls('mfs_hq_done', JSON.stringify([...s])); renderInbox(); });

/* ---------------- demo data ---------------- */
function demoPack(){ const n=Date.now();
  return { tot:{packs:48213,cards:241065,value:1840212,walkouts:1934,untradeables:30122,promos:4120,added:2318,updated:new Date(n-8000).toISOString(),ex:{d10:31,bt5:58,d25:9,bt25:22,cr10:7,ubt:3,upk:2,pick91:1,year:0}},
    lb:{players:3120,today:[['Jack',812,'a1'],['Daan',640,'b2'],['Oisín',512,'c3'],['Leo',388,'d4'],['Max',301,'e5']],week:[['Daan',4210],['Jack',3980],['Finn',2440]],spent:[['Ryan',142.5],['Leo',96],['Adam',61.99]],bought:[['Ryan',31],['Leo',20]],walk:[['Jack',41],['Daan',33]]},
    list:{best:[['Kacper','Mbappé 97','score 97'],['Noah','Messi 96','score 96'],['Liam','Haaland 95','score 95']],top:[['Bellingham',91,'sp',412],['Saka',88,'g',388],['Rice',87,'g',350]]} };
}
function demoInbox(){ const n=Date.now(); return { updated:new Date(n-12*60000).toISOString(), checked:'Instagram @madfutstore27 + Discord', items:[
  {id:'d1',source:'instagram',account:'@madfutstore27',from:'@kyl3_fut',severity:'urgent',category:'Order problem',summary:'Paid £55 for the Christmas Deal 2 hours ago and says nothing arrived in game. Sent order #68241 and a screenshot.',suggested:'Check order #68241 delivery and reply with the fix or a Discord ticket link.',reply:'On it man, checking order #68241 now. Open a ticket in our Discord and I\'ll sort it there.',received:new Date(n-2*3600000).toISOString(),link:'https://www.instagram.com/direct/inbox/'},
  {id:'d2',source:'discord',account:'MadFutShop server',from:'TomTheTrader',severity:'high',category:'Chargeback threat',summary:'Says he will open a PayPal dispute if his bot trades aren\'t added today.',suggested:'Reply calmly with the delivery status before he files the dispute.',reply:'No need for that bro, your bot trades are getting added today. I\'ll message you the second they\'re in.',received:new Date(n-50*60000).toISOString()},
  {id:'d3',source:'instagram',account:'@madfut.apps',from:'@futpartners',severity:'normal',category:'Collab offer',summary:'Creator with 80k followers wants a paid shout-out swap in January.',reply:'Sounds good, send me your rates and stats and we\'ll sort a date.',received:new Date(n-5*3600000).toISOString()}]}; }

/* ---------------- loops ---------------- */
setInterval(()=>{ if(!H.S.ready || H.S.paused) return;
  if(!$('#pgSite').hidden){ pollPack(); pollCounters(false); pollSpins(); pollHqStats(); if(Date.now()%60000<10000) pollWheel(); }
}, 10000);
setInterval(()=>{ if(H.S.ready) loadInbox(); }, 60000);
{ const hp=(location.hash.match(/^#(store|site|inbox|fc)$/)||[])[1]; show(hp||ls('mfs_hq_tab')||'store'); }
const wait = setInterval(()=>{ if(!H.S.ready) return; clearInterval(wait); loadInbox(); }, 300);
const EXT = !!(window.chrome && chrome.storage && chrome.runtime && chrome.runtime.id);
if(EXT && hqKey()) chrome.storage.local.set({hqKey: hqKey()});
})();
