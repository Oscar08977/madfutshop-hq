
(() => {
'use strict';
/* fonts load without blocking the first paint */
try { const fc=document.getElementById('fontcss'); if(fc) fc.media='all'; } catch {}
/* ====================== config / state ====================== */
const CFG_KEY = 'mfs_hq_cfg_v1';
const REFRESH_MS = 10000;
const DAY = 864e5;
const TIERS = [10,25,40,55,70,90,125,170,220];
const TIER_COLORS = {10:'#C98A4B',25:'#CFD8E6',40:'#FFD76A',55:'#34E3A0',70:'#22D3EE',90:'#4C7DFF',125:'#A855F7',170:'#FF2D87',220:'#FF5C3A'};
const CAT_COLORS = ['#FFD76A','#22D3EE','#FF2D87','#8B5CF6','#34E3A0','#FF8A3C','#4C7DFF','#CFD8E6'];
const PAID = new Set(['PAID','PARTIALLY_REFUNDED']);

const store = {
  load(){ try { return JSON.parse(localStorage.getItem(CFG_KEY)) || null; } catch { return null; } },
  save(c){ try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch {} },
  clear(){ try { localStorage.removeItem(CFG_KEY); } catch {} }
};
let cfg = store.load() || { storeId:'71178600', token:'', target:250, launch:'2026-12-13', sound:true };

const S = {
  orders:new Map(), carts:[], customersTotal:null, newCustToday:null, coupons:[],
  products:null, traffic:null, currency:'GBP', lastPollSec:0, lastSlow:0, lastProducts:0,
  paused:false, busy:false, demo:false, ready:false, nextAt:0, errors:{}, perm:{}, newIds:new Set(), lastOk:0
};

/* ====================== helpers ====================== */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let fmtCache = {};
function money(v, dp){ const k = S.currency + (dp ?? 'a');
  if(!fmtCache[k]) fmtCache[k] = new Intl.NumberFormat('en-GB',{style:'currency',currency:S.currency,minimumFractionDigits:dp ?? 2,maximumFractionDigits:dp ?? 2});
  return fmtCache[k].format(v || 0); }
const moneyShort = v => Math.abs(v) >= 10000 ? money(v,0) : money(v);
const maskFirst = s => String(s).replace(/\d/,'*');
const nfmt = v => new Intl.NumberFormat('en-GB').format(Math.round(v||0));
const sod = (t=Date.now()) => { const d=new Date(t); d.setHours(0,0,0,0); return d.getTime(); };
const startOfWeek = () => { const d=new Date(); const off=(d.getDay()+6)%7; return sod(Date.now()-off*DAY); };
const startOfMonth = () => { const d=new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); };
function parseEcwidDate(s){ if(!s) return 0; const m=String(s).match(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)\s*([+-]\d\d):?(\d\d)$/);
  return m ? Date.parse(`${m[1]}T${m[2]}${m[3]}:${m[4]}`) : (Date.parse(s) || 0); }
const oTs = o => o._ts || (o._ts = o.createTimestamp ? o.createTimestamp*1000 : parseEcwidDate(o.createDate));
const oRev = o => Math.max(0, (+o.total||0) - (+o.refundedAmount||0));
const isPaid = o => PAID.has(o.paymentStatus);
const flag = cc => cc && /^[A-Z]{2}$/i.test(cc) ? String.fromCodePoint(...[...cc.toUpperCase()].map(c=>127397+c.charCodeAt())) : '🌐';
function ago(t){ const s=Math.max(0,(Date.now()-t)/1000); if(s<45) return 'just now'; if(s<3600) return Math.round(s/60)+' min ago';
  if(s<86400) return Math.round(s/3600)+' h ago'; return Math.round(s/86400)+' d ago'; }
function regionName(cc){ try { return new Intl.DisplayNames(['en'],{type:'region'}).of(cc); } catch { return cc; } }
function firstName(o){ const n=(o.billingPerson&&o.billingPerson.name)||(o.shippingPerson&&o.shippingPerson.name)||''; return n.trim().split(/\s+/)[0] || (o.email ? o.email.split('@')[0] : 'Customer'); }

/* animated numbers */
const animState = new WeakMap();
function animate(el, to, format){
  if(!el) return; const from = animState.get(el) ?? 0; animState.set(el, to);
  if(from === to){ el.textContent = format(to); return; }
  const t0 = performance.now(), dur = 900;
  const step = now => { const p=Math.min(1,(now-t0)/dur), e=1-Math.pow(1-p,4);
    el.textContent = format(from + (to-from)*e); if(p<1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function flashCard(id){ const el=document.getElementById(id); if(!el) return; el.classList.remove('updated'); void el.offsetWidth; el.classList.add('updated'); }

/* ====================== Ecwid API ====================== */
const BACKEND = 'https://script.google.com/macros/s/AKfycbwW25Fz5r9Ywy0gLT3bxVHr2nO24osyCNZ5t5a-grEmX9FQ9h-SwcohUlLLR1L6gX8a/exec';
let pq = [], pqT = null;
function apiProxy(path, params){
  return new Promise((res, rej) => { pq.push({path, params, res, rej}); if(!pqT) pqT = setTimeout(flushProxy, 30); });
}
async function flushProxy(){
  const batch = pq.splice(0, 20); pqT = pq.length ? setTimeout(flushProxy, 0) : null;
  let k=''; try{ k=localStorage.getItem('mfs_hq_key')||''; }catch{}
  const fail = msg => batch.forEach(b => b.rej(new Error(msg)));
  if(!k) return fail('Your HQ key is missing on this device. Use the setup code from your Mac again.');
  let d;
  try { const r = await fetch(BACKEND, {method:'POST', body: JSON.stringify({hq:'ecwid_batch', k, calls: batch.map(b=>({path:b.path, params:b.params}))})}); d = await r.json(); }
  catch(e){ return fail('Could not reach your backend (check your internet connection).'); }
  if(!d || !d.ok) return fail(d && d.err==='key' ? 'Your HQ key was not accepted.' : d && d.err==='no ECWID_TOKEN' ? 'Your backend has no store token (ECWID_TOKEN).' : 'Backend: '+(d&&d.err||'no answer'));
  batch.forEach((b, i) => { const x = (d.results||[])[i] || {};
    if(x.status===401||x.status===403) b.rej(new Error(`Ecwid refused access (${x.status}) – this data needs an extra permission on your store token.`));
    else if(!x.status || x.status>=400) b.rej(new Error('Ecwid error '+(x.status||x.err)));
    else { try { b.res(JSON.parse(x.body)); } catch(e){ b.rej(new Error('Unreadable Ecwid answer')); } } });
}
async function api(path, params={}){
  if(cfg.proxy) return apiProxy(path, Object.fromEntries(Object.entries(params).filter(([,v])=>v!==undefined&&v!==null)));
  const u = new URL(`https://app.ecwid.com/api/v3/${encodeURIComponent(cfg.storeId)}/${path}`);
  for(const [k,v] of Object.entries(params)) if(v!==undefined && v!==null) u.searchParams.set(k, v);
  let r;
  try { r = await fetch(u.toString(), {headers:{'Authorization':'Bearer '+cfg.token}}); }
  catch(e){ throw new Error('Could not reach Ecwid (network or browser blocked the request).'); }
  if(!r.ok){ let t=''; try{ t=(await r.text()).slice(0,160);}catch{}
    if(r.status===401 || r.status===403) throw new Error(`Ecwid refused access (${r.status}) – check the token and that it has the right read scope. ${t}`);
    throw new Error(`Ecwid error ${r.status}: ${t}`); }
  return r.json();
}
async function fetchAll(path, params={}, max=3000){
  // first page tells us the total; the rest are fetched at the same time (on the phone they travel in one backend call)
  const first = await api(path, {...params, limit:100, offset:0});
  const out = [...(first.items||[])]; const total = Math.min(first.total||0, max);
  if(!out.length || out.length >= total) return out;
  const offs = []; for(let o=out.length; o<total; o+=100) offs.push(o);
  const pages = await Promise.all(offs.map(o => api(path, {...params, limit:100, offset:o})));
  pages.forEach(d => out.push(...(d.items||[])));
  return out;
}

/* ====================== polling ====================== */
/* a 401/403 on optional data (customers, traffic stats, coupons) just means the token is missing that read scope:
   no red error box for it, only a small note in Settings */
const SCOPES = { customers:'read_customers', stats:'read_store_stats', coupons:'read_discount_coupons' };
async function safe(key, fn){
  try { await fn(); delete S.errors[key]; delete S.perm[key]; }
  catch(e){ if(SCOPES[key] && /refused access \((401|403)\)/.test(e.message)){ S.perm[key] = true; delete S.errors[key]; } else S.errors[key] = e.message; }
}
function renderPermNote(){
  const el = document.getElementById('permNote'); if(!el) return;
  const need = Object.keys(S.perm).filter(k=>S.perm[k]).map(k=>SCOPES[k]);
  el.style.display = need.length ? 'block' : 'none';
  el.innerHTML = need.length ? 'ℹ️ Some numbers are hidden: your Ecwid token needs ' + need.map(n=>`<code>${n}</code>`).join(' / ') + ' permission.' : '';
}

async function poll(initial){
  if(S.demo) return demoPoll(initial);
  const nowSec = Math.floor(Date.now()/1000);
  const tasks = [];
  // orders: full window once, then only changes
  tasks.push(safe('orders', async () => {
    let list;
    if(initial || !S.lastPollSec){
      const from = Math.floor(Math.min(sod(Date.now()-30*DAY), startOfMonth(), launchTs())/1000);
      list = await fetchAll('orders', {createdFrom:from});
    } else {
      list = await fetchAll('orders', {updatedFrom:S.lastPollSec-60}, 500);
    }
    mergeOrders(list, initial);
    S.lastPollSec = nowSec;
  }));
  tasks.push(safe('carts', async () => {
    S.carts = await fetchAll('carts', {createdFrom:nowSec-86400, showHidden:'false'}, 500);
  }));
  const slowDue = initial || Date.now()-S.lastSlow > 30000;
  if(slowDue){
    S.lastSlow = Date.now();
    tasks.push(safe('customers', async () => {
      const [all, today] = await Promise.all([ api('customers',{limit:1}), api('customers',{limit:1, createdFrom:Math.floor(sod()/1000)}) ]);
      S.customersTotal = all.total ?? null; S.newCustToday = today.total ?? null;
    }));
    tasks.push(safe('coupons', async () => { S.coupons = await fetchAll('discount_coupons', {}, 500); }));
    tasks.push(safe('stats', async () => { S.traffic = await loadTraffic(); }));
    if(initial) tasks.push(safe('profile', async () => {
      const p = await api('profile'); const c = p?.formatsAndUnits?.currency; if(c && /^[A-Z]{3}$/.test(c)){ S.currency=c; fmtCache={}; }
    }));
  }
  if(initial || Date.now()-S.lastProducts > 300000){
    S.lastProducts = Date.now();
    tasks.push(safe('products', async () => { S.products = await fetchAll('products', {}, 3000); }));
  }
  await Promise.all(tasks);
}
async function loadTraffic(){
  const d = await api('reports/allTraffic', {startedFrom:Math.floor(sod()/1000), endedAt:Math.floor(Date.now()/1000), timeScaleValue:'day'});
  const val = x => +(x.dataValue ?? x.value ?? x.count ?? 0);
  const id = x => String(x.dataId ?? x.dataType ?? '').toLowerCase();
  const agg = d.aggregatedData || [];
  let v = agg.find(a => /visitor/.test(id(a)) && !/new|return/.test(id(a)));
  let visitors = v ? val(v) : null;
  if(visitors==null && Array.isArray(d.dataset)){ let s=0, f=false;
    for(const pt of d.dataset) for(const dp of (pt.data||pt.datapoints||[])) if(/visitor/.test(id(dp)) && !/new|return/.test(id(dp))){ s+=val(dp); f=true; }
    if(f) visitors=s; }
  if(visitors==null && agg.length) visitors = val(agg[0]);
  return visitors==null ? null : {visitors, ids: agg.map(id).join(','), at: Date.now(), day: sod()};
}
function launchTs(){ const t = Date.parse((cfg.launch||'2026-12-13')+'T00:00:00'); return isNaN(t) ? sod(Date.now()-30*DAY) : t; }

function mergeOrders(list, initial){
  const fresh = [];
  for(const o of list){
    if(o.paymentStatus==='INCOMPLETE'){ S.orders.delete(o.id); continue; }
    const had = S.orders.has(o.id); const prev = S.orders.get(o.id);
    S.orders.set(o.id, o);
    if(!initial && S.ready){
      const becamePaid = prev && !isPaid(prev) && isPaid(o);
      if((!had && Date.now()-oTs(o) < 30*60000) || becamePaid) fresh.push(o);
    }
  }
  // drop very old
  const cutoff = Math.min(sod(Date.now()-31*DAY), startOfMonth(), launchTs());
  for(const [id,o] of S.orders) if(oTs(o) < cutoff) S.orders.delete(id);
  fresh.sort((a,b)=>oTs(a)-oTs(b)).forEach(celebrate);
}

const CACHE_KEY='mfs_hq_cache_v1'; let cacheSavedAt=0;
function saveCache(){
  if(S.demo || Date.now()-cacheSavedAt < 20000) return; cacheSavedAt = Date.now();
  const slim = o => ({id:o.id, orderNumber:o.orderNumber, total:o.total, refundedAmount:o.refundedAmount, paymentStatus:o.paymentStatus, createTimestamp:o.createTimestamp, createDate:o.createDate,
    items:(o.items||[]).map(i=>({name:i.name, price:i.price, quantity:i.quantity, sku:i.sku})), billingPerson:o.billingPerson?{name:(o.billingPerson.name||'').split(' ')[0], countryCode:o.billingPerson.countryCode}:null});
  const c = { at:Date.now(), storeId:cfg.storeId, lastPollSec:S.lastPollSec, orders:[...S.orders.values()].map(slim), carts:S.carts.map(x=>({total:x.total, email:x.email?1:''})),
    customersTotal:S.customersTotal, newCustToday:S.newCustToday, coupons:S.coupons.map(x=>({code:x.code,name:x.name,orderCount:x.orderCount,discountType:x.discountType,discount:x.discount,status:x.status})),
    products:S.products?S.products.map(p=>({enabled:p.enabled, unlimited:p.unlimited, quantity:p.quantity})):null, traffic:S.traffic, currency:S.currency };
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch {}
}
function loadCache(){
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY)||'null'); if(!c || c.storeId!==cfg.storeId || Date.now()-c.at > 3*DAY) return false;
    c.orders.forEach(o=>S.orders.set(o.id,o)); S.carts=c.carts||[]; S.customersTotal=c.customersTotal; S.newCustToday=c.newCustToday; S.coupons=c.coupons||[];
    S.products=c.products; S.traffic=(c.traffic && c.traffic.day===sod()) ? c.traffic : null; if(c.currency){ S.currency=c.currency; fmtCache={}; } S.lastPollSec=c.lastPollSec||0; S.lastOk=c.at; return true; } catch { return false; }
}
async function cycle(initial=false){
  if(S.busy) return; S.busy = true; setLive();
  try { await poll(initial); S.lastOk = Date.now(); }
  finally { S.busy=false; S.nextAt = Date.now()+REFRESH_MS; S.ready = true; render(); setLive(); saveCache(); }
}

/* ====================== metrics ====================== */
function compute(){
  const now = Date.now(), t0 = sod(), y0 = t0-DAY, w0 = startOfWeek(), m0 = startOfMonth(), d30 = sod(now-29*DAY);
  const all = [...S.orders.values()];
  const paid = all.filter(isPaid);
  const sum = arr => arr.reduce((a,o)=>a+oRev(o),0);
  const inR = (arr,a,b=Infinity) => arr.filter(o=>{const t=oTs(o); return t>=a && t<b;});
  const today = inR(paid,t0), yestSoFar = inR(paid,y0,now-DAY), yestAll = inR(paid,y0,t0);
  const last30 = inR(paid,d30);
  const m = {
    revToday:sum(today), ordToday:today.length, revYSoFar:sum(yestSoFar), ordYSoFar:yestSoFar.length, revY:sum(yestAll),
    week:inR(paid,w0), month:inR(paid,m0), last30, sum
  };
  m.aovToday = m.ordToday ? m.revToday/m.ordToday : 0;
  m.aov30 = last30.length ? sum(last30)/last30.length : 0;
  // hourly cumulative
  const hT = Array(25).fill(0), hY = Array(25).fill(0);
  for(const o of today){ const h=new Date(oTs(o)).getHours(); for(let i=h+1;i<25;i++) hT[i]+=oRev(o); }
  for(const o of yestAll){ const h=new Date(oTs(o)).getHours(); for(let i=h+1;i<25;i++) hY[i]+=oRev(o); }
  const nd = new Date(); m.nowIdx = nd.getHours() + nd.getMinutes()/60;
  // add partial current hour to today point
  m.hT = hT; m.hY = hY;
  m.todayCur = m.revToday;
  // daily 30
  m.days = []; for(let i=29;i>=0;i--){ const a=sod(now-i*DAY), b=a+DAY+3600000; const os=paid.filter(o=>{const t=oTs(o);return t>=a && t<b && sod(t)===a;});
    m.days.push({t:a, rev:sum(os), n:os.length}); }
  // items aggregations
  const prod = new Map(), cats = new Map(), tiers = Object.fromEntries(TIERS.map(t=>[t,{n:0,rev:0}])), cty = new Map();
  const lt = launchTs();
  for(const o of last30){
    const cc = (o.billingPerson&&o.billingPerson.countryCode) || (o.shippingPerson&&o.shippingPerson.countryCode) || '';
    if(cc){ const c=cty.get(cc)||{n:0,rev:0}; c.n++; c.rev+=oRev(o); cty.set(cc,c); }
    for(const it of (o.items||[])){
      const q=+it.quantity||1, r=(+it.price||0)*q, name=it.name||'Item';
      const p=prod.get(name)||{n:0,rev:0}; p.n+=q; p.rev+=r; prod.set(name,p);
      const cat=category(name); const c=cats.get(cat)||0; cats.set(cat,c+r);
    }
  }
  for(const o of paid){ if(oTs(o)<lt) continue;
    for(const it of (o.items||[])){ const tier=tierOf(it); if(tier){ tiers[tier].n += +it.quantity||1; tiers[tier].rev += (+it.price||0)*(+it.quantity||1); } } }
  m.prod=[...prod].sort((a,b)=>b[1].rev-a[1].rev); m.cats=[...cats].sort((a,b)=>b[1]-a[1]); m.tiers=tiers;
  m.cty=[...cty].sort((a,b)=>b[1].n-a[1].n);
  // payment status 30d (all statuses)
  const ps = {}; for(const o of all){ if(oTs(o)<d30) continue; const s=o.paymentStatus||'OTHER'; ps[s]=ps[s]||{n:0,v:0}; ps[s].n++; ps[s].v+=+o.total||0; }
  m.ps = ps;
  const awaiting = all.filter(o=>o.paymentStatus==='AWAITING_PAYMENT' && oTs(o)>=now-DAY);
  m.awaitN = awaiting.length; m.awaitV = awaiting.reduce((a,o)=>a+(+o.total||0),0);
  m.feed = all.slice().sort((a,b)=>oTs(b)-oTs(a)).slice(0,25);
  return m;
}
function tierOf(it){
  const name = it.name || ''; if(!/christmas\s*deal/i.test(name) && !/^PS\d+/i.test(it.sku||'')) return null;
  const mm = name.match(/(?:£|PS|GBP\s?)(\d{2,3})/i) || (it.sku||'').match(/(\d{2,3})/);
  let v = mm ? +mm[1] : Math.round(+it.price||0);
  if(TIERS.includes(v)) return v;
  // nearest tier by price
  const p = +it.price||0; let best=null, bd=1e9; for(const t of TIERS){ const d=Math.abs(t-p); if(d<bd){bd=d;best=t;} }
  return bd <= Math.max(3, best*.25) ? best : null;
}
function category(n){
  const s=n.toLowerCase();
  if(s.includes('christmas') && s.includes('deal')) return 'Christmas Deals';
  if(s.includes('christmas')) return 'Christmas Bundles';
  if(s.includes('bundle')) return 'Unlimited Bundles';
  if(s.includes('bot trade')) return 'Bot Trades';
  if(s.includes('ltm')) return 'LTM Points';
  if(s.includes('season pass')) return 'Season Passes';
  if(s.includes('pack')) return 'Packs';
  if(s.includes('card') || s.includes('coin')) return 'Cards & Coins';
  return 'Other';
}

/* ====================== render ====================== */
let lastRev = null, lastOrd = null;
function render(){
  const m = compute();
  // hero
  animate($('#revToday'), m.revToday, v=>money(v));
  const d = m.revYSoFar ? (m.revToday-m.revYSoFar)/m.revYSoFar*100 : (m.revToday ? 100 : 0);
  const de = $('#revDelta'); de.className = 'delta ' + (m.revToday===m.revYSoFar ? 'flat' : d>0 ? 'up' : 'down');
  de.textContent = (m.revYSoFar===0 && m.revToday===0) ? '±0%' : (m.revYSoFar===0 ? '▲ new' : (d>=0?'▲ ':'▼ ') + Math.abs(d).toFixed(0)+'%');
  $('#revSub').textContent = `vs ${money(m.revYSoFar)} yesterday by now · ${money(m.revY)} all of yesterday`;
  const tgt = +cfg.target||0, pct = tgt ? m.revToday/tgt*100 : 0;
  $('#goalTxt').textContent = `${money(m.revToday,0)} / ${money(tgt,0)}`;
  $('#goalPct').textContent = tgt ? (pct>=100 ? '🎉 Target smashed · '+pct.toFixed(0)+'%' : pct.toFixed(0)+'%') : '—';
  $('#goalBar').style.width = Math.min(100,pct)+'%';
  $('#goal').classList.toggle('done', pct>=100);
  if(lastRev!==null && m.revToday!==lastRev) flashCard('cHero');
  lastRev = m.revToday;

  // kpis
  animate($('#kOrders'), m.ordToday, v=>nfmt(v));
  $('#kOrdersSub').innerHTML = `Yesterday by now: <b>${m.ordYSoFar}</b>`;
  if(lastOrd!==null && m.ordToday!==lastOrd) flashCard('cOrders'); lastOrd = m.ordToday;
  animate($('#kAov'), m.aovToday, v=>money(v));
  $('#kAovSub').innerHTML = `30-day average: <b>${money(m.aov30)}</b>`;
  /* only today's count: a number saved on an earlier day (or one that stopped refreshing) is never shown as today's */
  if(S.traffic && S.traffic.visitors!=null && (S.demo || S.traffic.day===sod())){
    animate($('#kVisitors'), S.traffic.visitors, v=>nfmt(v));
    const conv = S.traffic.visitors ? m.ordToday/S.traffic.visitors*100 : 0;
    const age = S.traffic.at ? Math.round((Date.now()-S.traffic.at)/60000) : 0;
    const stale = !S.demo && (age >= 3 || S.errors.stats);
    $('#kVisitorsSub').innerHTML = (S.traffic.visitors ? `Conversion: <b>${conv.toFixed(1)}%</b>` : `Ecwid's visitor stats can lag by a few hours`)
      + (stale ? ` · <span style="color:var(--gold)">updated ${age<1?'just now':age<60?age+'m ago':Math.floor(age/60)+'h ago'}${S.errors.stats?', refresh failed':''}</span>` : '');
  } else { $('#kVisitors').textContent='—'; $('#kVisitorsSub').textContent = S.perm.stats ? 'Needs a permission (see Settings)' : 'No traffic data yet'; }
  const cartV = S.carts.reduce((a,c)=>a+(+c.total||0),0);
  animate($('#kCarts'), S.carts.length, v=>nfmt(v));
  const withEmail = S.carts.filter(c=>c.email).length;
  $('#kCartsSub').innerHTML = `<b>${money(cartV)}</b> left in carts · ${withEmail} with email`;

  // strip
  const pw=m.sum(m.week), pm=m.sum(m.month), p30=m.sum(m.last30);
  animate($('#sWeek'), pw, v=>moneyShort(v)); $('#sWeekSub').textContent = `${m.week.length} orders`;
  animate($('#sMonth'), pm, v=>moneyShort(v)); $('#sMonthSub').textContent = `${m.month.length} orders`;
  animate($('#s30'), p30, v=>moneyShort(v)); $('#s30Sub').textContent = `${m.last30.length} orders`;
  if(S.customersTotal!=null && !S.perm.customers){ animate($('#sCust'), S.customersTotal, v=>nfmt(v)); $('#sCustSub').textContent = `+${S.newCustToday??0} new today`; }
  else if(S.perm.customers){ $('#sCust').textContent='—'; $('#sCustSub').textContent='Needs a permission (see Settings)'; }
  animate($('#sAwait'), m.awaitN, v=>nfmt(v)); $('#sAwaitSub').textContent = money(m.awaitV);
  if(S.products){ const live=S.products.filter(p=>p.enabled!==false);
    const low=live.filter(p=>!p.unlimited && p.quantity!=null && p.quantity<=5);
    animate($('#sProd'), live.length, v=>nfmt(v));
    $('#sProdSub').textContent = low.length ? `⚠️ ${low.length} low / out of stock` : 'All stocked'; }

  drawToday(m); draw30(m); renderFeed(m); renderTiers(m); renderCats(m); renderPay(m); renderTop(m); renderCty(m); renderCoupons();
  // errors
  const errs = Object.entries(S.errors);
  const eb = $('#errors'); eb.style.display = errs.length ? 'block' : 'none';
  eb.innerHTML = errs.map(([k,v])=>`<b>${esc(k)}:</b> ${esc(v)}`).join('<br>');
  renderPermNote();
  document.title = `${money(m.revToday,0)} today · MadFutShop HQ`;
}

function renderFeed(m){
  const el = $('#feed');
  if(!m.feed.length){ el.innerHTML = '<div class="empty">No orders in the last 30 days yet.</div>'; return; }
  $('#feedCount').textContent = `${m.ordToday} paid today`;
  el.innerHTML = m.feed.map(o => {
    const items = (o.items||[]).map(i=>(i.quantity>1?i.quantity+'× ':'')+i.name).join(', ');
    const cc = (o.billingPerson&&o.billingPerson.countryCode)||'';
    const st = o.paymentStatus||''; const nm = firstName(o);
    return `<div class="order ${S.newIds.has(o.id)?'new':''}" data-ts="${oTs(o)}">
      <div class="av" title="${esc(regionName(cc)||'')}">${flag(cc)}</div>
      <div style="min-width:0"><div class="o-top"><span>#${esc(o.orderNumber||o.id)} · ${esc(nm)}</span><span class="st ${esc(st)}">${esc(st.replace('_',' ').toLowerCase())}</span></div>
      <div class="o-items" title="${esc(items)}">${esc(items)||'—'}</div></div>
      <div class="o-right"><div class="o-amt">${money(+o.total||0)}</div><div class="o-ago">${ago(oTs(o))}</div></div></div>`;
  }).join('');
}
function renderTiers(m){
  const max = Math.max(1, ...TIERS.map(t=>m.tiers[t].n));
  $('#tiersTag').textContent = 'since ' + new Date(launchTs()).toLocaleDateString('en-GB',{day:'numeric',month:'short'}) + ' · ' + money(TIERS.reduce((a,t)=>a+m.tiers[t].rev,0),0);
  const el = $('#tiers');
  if(!el.children.length) el.innerHTML = TIERS.map(t=>`<div class="tier" style="--c:${TIER_COLORS[t]}"><div class="t-n" data-n>0</div><div class="t-track"><div class="t-col" data-col style="height:3%"></div></div><div class="t-p">£${t}</div><div class="t-r" data-r>£0</div></div>`).join('');
  [...el.children].forEach((c,i)=>{ const t=TIERS[i], v=m.tiers[t];
    animate(c.querySelector('[data-n]'), v.n, x=>nfmt(x));
    c.querySelector('[data-col]').style.height = Math.max(3, v.n/max*100)+'%';
    c.querySelector('[data-r]').textContent = money(v.rev,0); });
}
function renderCats(m){
  const total = m.cats.reduce((a,c)=>a+c[1],0);
  animate($('#donutTotal'), total, v=>moneyShort(v));
  $('#catLeg').innerHTML = m.cats.length ? m.cats.slice(0,7).map(([n,v],i)=>`<div><i style="background:${CAT_COLORS[i%8]}"></i><span>${esc(n)}</span><b>${total?Math.round(v/total*100):0}%</b></div>`).join('') : '<div class="empty" style="padding:8px 0">No sales yet</div>';
  drawDonut($('#chDonut canvas'), m.cats.slice(0,7).map(c=>c[1]));
}
function renderPay(m){
  const order = ['PAID','AWAITING_PAYMENT','PARTIALLY_REFUNDED','REFUNDED','CANCELLED'];
  const col = {PAID:'var(--green)',AWAITING_PAYMENT:'var(--gold)',PARTIALLY_REFUNDED:'var(--orange)',REFUNDED:'var(--red)',CANCELLED:'#8a3550'};
  const keys = [...new Set([...order.filter(k=>m.ps[k]), ...Object.keys(m.ps)])];
  const tot = keys.reduce((a,k)=>a+m.ps[k].n,0)||1;
  $('#payStack').innerHTML = keys.map(k=>`<i style="width:${m.ps[k].n/tot*100}%;background:${col[k]||'#555'}"></i>`).join('');
  $('#payList').innerHTML = keys.length ? keys.map(k=>`<div class="p-row"><span><span class="st ${k}">${k.replace('_',' ').toLowerCase()}</span></span><span><b>${m.ps[k].n}</b> <span style="color:var(--dim);font-size:12.5px">· ${money(m.ps[k].v,0)}</span></span></div>`).join('') : '<div class="empty">No orders yet</div>';
}
function renderTop(m){
  const top = m.prod.slice(0,8), max = top[0]?.[1].rev || 1;
  $('#topList').innerHTML = top.length ? top.map(([n,v],i)=>`<div class="row"><span class="rk">${i+1}</span><div class="rn"><div class="pv" title="">${esc(n)}</div><div class="mini"><i style="width:${v.rev/max*100}%"></i></div></div><div class="rv"><span class="mk-f">${maskFirst(money(v.rev,0))}</span><span class="mk-r">${money(v.rev,0)}</span><small class="pv">${nfmt(v.n)} sold</small></div></div>`).join('') : '<div class="empty">No sales yet</div>';
}
function renderCty(m){
  const top = m.cty.slice(0,7), max = top[0]?.[1].n || 1;
  $('#ctyList').innerHTML = top.length ? top.map(([cc,v],i)=>`<div class="row"><span class="rk" style="font-size:18px">${flag(cc)}</span><div class="rn"><div>${esc(regionName(cc))}</div><div class="mini"><i style="width:${v.n/max*100}%"></i></div></div><div class="rv">${v.n}<small>${money(v.rev,0)}</small></div></div>`).join('') : '<div class="empty">No country data yet</div>';
}
function renderCoupons(){
  const list = S.coupons.slice().sort((a,b)=>(b.orderCount||0)-(a.orderCount||0)).slice(0,6);
  const desc = c => c.discountType==='PERCENT' ? `${c.discount}% off` : c.discountType==='ABS' ? `${money(c.discount)} off` : c.discountType==='SHIPPING' ? 'Free shipping' : (c.discountType||'').toLowerCase().replace(/_/g,' ');
  $('#cpnList').innerHTML = list.length ? list.map(c=>`<div class="coupon"><code>${esc(c.code)}</code><span>${esc(c.name||desc(c))}${c.status&&c.status!=='ACTIVE'?' · '+esc(c.status.toLowerCase()):''}</span><b>${nfmt(c.orderCount||0)}×</b></div>`).join('')
    : `<div class="empty">${S.perm.coupons ? 'Needs a permission (see Settings)' : 'No coupons found'}</div>`;
}

/* ====================== charts ====================== */
function prep(canvas){
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio||1;
  canvas.width = Math.max(1, r.width*dpr); canvas.height = Math.max(1, r.height*dpr);
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,r.width,r.height);
  return {ctx, w:r.width, h:r.height};
}
function niceMax(v){ if(v<=0) return 10; const p=Math.pow(10,Math.floor(Math.log10(v))); const n=v/p; return (n<=1?1:n<=2?2:n<=5?5:10)*p; }
function axes(ctx, w, h, pad, max, fmt){
  ctx.font = '500 11px Satoshi, system-ui'; ctx.fillStyle = '#6E679C'; ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 1;
  for(let i=0;i<=4;i++){ const y = pad.t + (h-pad.t-pad.b)*(1-i/4); ctx.beginPath(); ctx.moveTo(pad.l,y); ctx.lineTo(w-pad.r,y); ctx.stroke();
    ctx.textAlign='right'; ctx.textBaseline='middle'; ctx.fillText(fmt(max*i/4), pad.l-8, y); }
}
let todayCache=null, d30Cache=null;
function drawToday(m){
  todayCache = m; const host=$('#chToday'), cv=host.querySelector('canvas'); if(cv.clientWidth<60) return; const {ctx,w,h}=prep(cv);
  const pad={l:58,r:16,t:12,b:26}; const max = niceMax(Math.max(m.hY[24], m.revToday, 1)*1.08);
  axes(ctx,w,h,pad,max,v=>money(v,0));
  const X = i => pad.l + (w-pad.l-pad.r)*i/24, Y = v => pad.t + (h-pad.t-pad.b)*(1-v/max);
  ctx.textAlign='center'; ctx.textBaseline='top'; ctx.fillStyle='#6E679C';
  for(let i=0;i<=24;i+=3) ctx.fillText(String(i).padStart(2,'0')+':00', X(i), h-pad.b+8);
  // yesterday dashed
  ctx.setLineDash([5,5]); ctx.strokeStyle='rgba(162,155,208,.55)'; ctx.lineWidth=2; ctx.beginPath();
  m.hY.forEach((v,i)=> i? ctx.lineTo(X(i),Y(v)) : ctx.moveTo(X(i),Y(v))); ctx.stroke(); ctx.setLineDash([]);
  // today
  const pts = []; const ni = m.nowIdx;
  for(let i=0;i<=Math.floor(ni);i++) pts.push([X(i), Y(m.hT[i])]);
  pts.push([X(ni), Y(m.revToday)]);
  const g = ctx.createLinearGradient(0,pad.t,0,h-pad.b); g.addColorStop(0,'rgba(255,200,60,.38)'); g.addColorStop(1,'rgba(255,200,60,0)');
  ctx.beginPath(); smooth(ctx, pts); ctx.lineTo(pts[pts.length-1][0], h-pad.b); ctx.lineTo(pts[0][0], h-pad.b); ctx.closePath(); ctx.fillStyle=g; ctx.fill();
  ctx.beginPath(); smooth(ctx, pts); ctx.strokeStyle='#FFD76A'; ctx.lineWidth=3; ctx.shadowColor='rgba(255,190,0,.8)'; ctx.shadowBlur=14; ctx.stroke(); ctx.shadowBlur=0;
  const [lx,ly]=pts[pts.length-1]; const pulse=(Math.sin(Date.now()/300)+1)/2;
  ctx.beginPath(); ctx.arc(lx,ly,7+pulse*6,0,Math.PI*2); ctx.fillStyle=`rgba(255,215,106,${.25-pulse*.15})`; ctx.fill();
  ctx.beginPath(); ctx.arc(lx,ly,5,0,Math.PI*2); ctx.fillStyle='#FFF1BE'; ctx.fill();
  host._hit = {X, Y, pad, w, h};
}
function smooth(ctx, pts){ ctx.moveTo(pts[0][0],pts[0][1]);
  for(let i=1;i<pts.length;i++){ const [x0,y0]=pts[i-1],[x1,y1]=pts[i]; const cx=(x0+x1)/2; ctx.bezierCurveTo(cx,y0,cx,y1,x1,y1); } }
function draw30(m){
  d30Cache = m; const host=$('#ch30'), cv=host.querySelector('canvas'); const {ctx,w,h}=prep(cv);
  if(cv.clientWidth<60) return; const pad={l:58,r:10,t:12,b:26}; const vals=m.days.map(d=>d.rev); const max=niceMax(Math.max(...vals,1)*1.08);
  axes(ctx,w,h,pad,max,v=>money(v,0));
  const bw=(w-pad.l-pad.r)/vals.length; const rects=[];
  const best = vals.indexOf(Math.max(...vals));
  $('#best30').textContent = vals[best] ? `best day: ${new Date(m.days[best].t).toLocaleDateString('en-GB',{day:'numeric',month:'short'})} · ${money(vals[best],0)}` : '';
  vals.forEach((v,i)=>{ const x=pad.l+i*bw+bw*.18, bwi=bw*.64, y=pad.t+(h-pad.t-pad.b)*(1-v/max), bh=h-pad.b-y;
    const today = i===vals.length-1; const g=ctx.createLinearGradient(0,y,0,h-pad.b);
    if(today){ g.addColorStop(0,'#FFF1BE'); g.addColorStop(1,'#FF8A3C'); ctx.shadowColor='rgba(255,170,0,.8)'; ctx.shadowBlur=16; }
    else if(i===best){ g.addColorStop(0,'#FF2D87'); g.addColorStop(1,'rgba(255,45,135,.25)'); }
    else { g.addColorStop(0,'#8B5CF6'); g.addColorStop(1,'rgba(34,211,238,.25)'); }
    ctx.fillStyle=g; roundRect(ctx,x,y,bwi,Math.max(bh,2),Math.min(6,bwi/2)); ctx.fill(); ctx.shadowBlur=0;
    rects.push({x:pad.l+i*bw, w:bw, d:m.days[i]});
    if(i%5===4 || today){ ctx.fillStyle='#6E679C'; ctx.font='500 11px Satoshi, system-ui'; ctx.textAlign='center'; ctx.textBaseline='top';
      ctx.fillText(today?'Today':new Date(m.days[i].t).toLocaleDateString('en-GB',{day:'numeric',month:'short'}), x+bwi/2, h-pad.b+8); }
  });
  host._rects = rects;
}
function roundRect(ctx,x,y,w,h,r){ r=Math.max(0,Math.min(r,w/2,h/2)); if(w<=0||h<=0) return; ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.lineTo(x+w,y+h); ctx.lineTo(x,y+h); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
function drawDonut(cv, vals){
  if(cv.clientWidth<60) return; const {ctx,w,h}=prep(cv); const cx=w/2, cy=h/2, R=Math.min(w,h)/2-6, r=R-18; const tot=vals.reduce((a,b)=>a+b,0);
  if(!tot){ ctx.beginPath(); ctx.arc(cx,cy,(R+r)/2,0,Math.PI*2); ctx.strokeStyle='rgba(255,255,255,.07)'; ctx.lineWidth=R-r; ctx.stroke(); return; }
  let a=-Math.PI/2; vals.forEach((v,i)=>{ const s=v/tot*Math.PI*2; ctx.beginPath(); ctx.arc(cx,cy,(R+r)/2,a+.02,a+s-.02); ctx.strokeStyle=CAT_COLORS[i%8]; ctx.lineWidth=R-r; ctx.lineCap='round';
    ctx.shadowColor=CAT_COLORS[i%8]; ctx.shadowBlur=10; ctx.stroke(); ctx.shadowBlur=0; a+=s; });
}
// tooltips
function tip(host, html, x, y){ const t=host.querySelector('.tooltip'); if(!html){ t.style.opacity=0; return; }
  t.innerHTML=html; t.style.opacity=1; const hw=host.clientWidth; const tw=t.offsetWidth; t.style.left=Math.min(hw-tw-4, Math.max(4, x-tw/2))+'px'; t.style.top=Math.max(0,y-58)+'px'; }
$('#ch30').addEventListener('mousemove', e=>{ const host=e.currentTarget, rc=host.getBoundingClientRect(), x=e.clientX-rc.left;
  const hit=(host._rects||[]).find(r=>x>=r.x && x<r.x+r.w);
  tip(host, hit ? `${new Date(hit.d.t).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})}<br><b>${money(hit.d.rev)}</b> · ${hit.d.n} orders` : '', x, e.clientY-rc.top); });
$('#ch30').addEventListener('mouseleave', e=>tip(e.currentTarget,''));
$('#chToday').addEventListener('mousemove', e=>{ const host=e.currentTarget, rc=host.getBoundingClientRect(), x=e.clientX-rc.left; const H=host._hit, m=todayCache; if(!H||!m) return;
  const i=Math.round((x-H.pad.l)/(H.w-H.pad.l-H.pad.r)*24); if(i<0||i>24) return tip(host,'');
  const tv = i<=m.nowIdx ? (i>=Math.floor(m.nowIdx)+1 ? m.revToday : m.hT[i]) : null;
  tip(host, `By ${String(i).padStart(2,'0')}:00<br>Today <b>${tv==null?'—':money(tv)}</b><br><span style="color:#A29BD0">Yesterday ${money(m.hY[i])}</span>`, x, e.clientY-rc.top); });
$('#chToday').addEventListener('mouseleave', e=>tip(e.currentTarget,''));
// keep the "now" dot pulsing
let todayOnScreen = true;
try { new IntersectionObserver(es=>{ todayOnScreen = es[0].isIntersecting; }).observe(document.getElementById('cToday')); } catch {}
setInterval(()=>{ if(todayCache && todayOnScreen && document.visibilityState==='visible' && !$('#app').hidden && !document.getElementById('pgStore').hidden) drawToday(todayCache); }, 120);
let rz; window.addEventListener('resize', ()=>{ clearTimeout(rz); rz=setTimeout(()=>{ if(S.ready) render(); },150); });

/* ====================== celebrations ====================== */
let audioCtx=null;
function chaChing(){
  if(!cfg.sound) return;
  try { audioCtx = audioCtx || new (window.AudioContext||window.webkitAudioContext)(); if(audioCtx.state==='suspended') audioCtx.resume();
    const t=audioCtx.currentTime;
    [[1318.5,0,.22],[1975.5,.08,.22],[2637,.16,.18],[3136,.26,.12]].forEach(([f,d,v])=>{ const o=audioCtx.createOscillator(), g=audioCtx.createGain();
      o.type='triangle'; o.frequency.value=f; g.gain.setValueAtTime(0,t+d); g.gain.linearRampToValueAtTime(v,t+d+.01); g.gain.exponentialRampToValueAtTime(.0008,t+d+.5);
      o.connect(g).connect(audioCtx.destination); o.start(t+d); o.stop(t+d+.55); });
  } catch {}
}
function celebrate(o){
  S.newIds.add(o.id); setTimeout(()=>S.newIds.delete(o.id), 60000);
  const paid = isPaid(o);
  toast(paid ? '💰' : '🕒', `${paid?'New order':'Order placed'} · ${money(+o.total||0)}`, `#${o.orderNumber||o.id} · ${firstName(o)} ${flag((o.billingPerson||{}).countryCode)} · ${(o.items||[]).map(i=>i.name).slice(0,2).join(', ')}`);
  if(paid){ confetti(); chaChing(); }
  flashTitle(`💰 ${money(+o.total||0)} order!`);
}
function toast(icon, title, sub){
  const t=document.createElement('div'); t.className='toast'; t.innerHTML=`<div class="ti">${icon}</div><div><b>${esc(title)}</b><small>${esc(sub)}</small></div>`;
  $('#toasts').prepend(t); setTimeout(()=>{ t.classList.add('out'); setTimeout(()=>t.remove(),400); }, 7000);
}
let titleTimer=null;
function flashTitle(msg){ clearInterval(titleTimer); let n=0; const base=document.title;
  titleTimer=setInterval(()=>{ document.title = n%2 ? base : msg; if(++n>9){ clearInterval(titleTimer); } }, 900); }
const cf = $('#confetti'), cfx = cf.getContext('2d'); let parts=[], cfRun=false;
function confetti(){
  const W=cf.width=innerWidth, H=cf.height=innerHeight; const cols=['#FFD76A','#FFB800','#22D3EE','#FF2D87','#8B5CF6','#34E3A0','#fff'];
  for(let i=0;i<180;i++) parts.push({x:W*(.3+Math.random()*.4), y:H*.25, vx:(Math.random()-.5)*16, vy:-Math.random()*14-4, g:.35+Math.random()*.2, s:5+Math.random()*7, r:Math.random()*6, vr:(Math.random()-.5)*.3, c:cols[i%cols.length], l:160+Math.random()*60, coin:Math.random()<.18});
  if(!cfRun){ cfRun=true; requestAnimationFrame(cfStep); }
}
function cfStep(){
  cfx.clearRect(0,0,cf.width,cf.height);
  parts = parts.filter(p=>p.l-->0 && p.y<cf.height+40);
  for(const p of parts){ p.vy+=p.g; p.vx*=.99; p.x+=p.vx; p.y+=p.vy; p.r+=p.vr;
    cfx.save(); cfx.translate(p.x,p.y); cfx.rotate(p.r); cfx.globalAlpha=Math.min(1,p.l/40);
    if(p.coin){ cfx.beginPath(); cfx.ellipse(0,0,p.s*.9,p.s*.9*Math.abs(Math.cos(p.r*2)),0,0,Math.PI*2); cfx.fillStyle='#FFC83D'; cfx.fill(); cfx.strokeStyle='#B8860B'; cfx.lineWidth=1.5; cfx.stroke(); }
    else { cfx.fillStyle=p.c; cfx.fillRect(-p.s/2,-p.s/4,p.s,p.s/2); }
    cfx.restore(); }
  if(parts.length) requestAnimationFrame(cfStep); else { cfRun=false; cfx.clearRect(0,0,cf.width,cf.height); }
}

/* ====================== live status / ring ====================== */
function setLive(){
  const p=$('#livePill'), errs=Object.keys(S.errors).length;
  p.className = 'live' + (S.paused?' paused':'') + (!S.paused && errs && S.errors.orders ? ' err':'');
  p.querySelector('span').textContent = S.paused ? 'PAUSED' : (S.errors.orders ? 'ERROR' : (S.busy ? 'SYNCING' : 'LIVE'));
  $('#btnPause').innerHTML = S.paused ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5v14l12-7z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
  $('#btnSound').classList.toggle('off', !cfg.sound);
}
setInterval(()=>{
  if($('#app').hidden) return;
  const d=new Date(); $('#clock').textContent = d.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'}) + ' · ' + d.toLocaleTimeString('en-GB');
  if(S.lastOk) $('#lastUpd').textContent = 'Updated ' + (Date.now()-S.lastOk<2000 ? 'just now' : Math.round((Date.now()-S.lastOk)/1000)+'s ago');
  const left = S.paused ? REFRESH_MS : Math.max(0, S.nextAt-Date.now());
  $('#ringArc').style.strokeDashoffset = (100.5*(1-left/REFRESH_MS)).toFixed(1);
  $('#ringNum').textContent = S.paused ? '❚❚' : (S.busy ? '⟳' : Math.ceil(left/1000));
  document.querySelectorAll('.order[data-ts]').forEach(el=>{ const a=el.querySelector('.o-ago'); if(a) a.textContent=ago(+el.dataset.ts); });
  if(!S.paused && !S.busy && S.ready && Date.now()>=S.nextAt) cycle(false);
}, 250);

/* ====================== demo mode ====================== */
const DEMO_PRODUCTS = [
  ...TIERS.map(t=>[`£${t} MadFut Christmas Deal`, t, t<=40?7:t<=90?4:t<=125?2:1]),
  ['Christmas Packs Bundle',19.99,5],['Christmas Coins Bundle',14.99,4],['Christmas Cards Bundle',17.99,4],['Christmas Untradeable Cards Bundle',24.99,3],
  ['Unlimited Bot Trades & Packs Bundle',34.99,3],['Unlimited Coins & Cards Bundle',29.99,3],['Unlimited Packs & Coins Bundle',29.99,2],
  ['Unlimited MadFut 27 LTM Points',29.99,3],['1M LTM Points',12.99,4],['500K LTM Points',7.99,5],['100K LTM Points',2.99,6],
  ['Unlimited MadFut 27 Bot Trades',24.99,3],['x1000 Bot Trades',9.99,5],['x250 Bot Trades',3.99,6],
  ['x100 MadFut Season Pass',6.99,3],['x500 MadFut Season Pass',19.99,2]
];
const DEMO_CC = [['GB',30],['IE',8],['US',12],['NL',6],['DE',6],['FR',5],['ES',4],['IT',3],['AU',3],['CA',3],['PL',2],['PT',2]];
const DEMO_NAMES = ['Jack','Liam','Noah','Callum','Ethan','Harry','Oisín','Daan','Lucas','Mateo','Leo','Finn','Kacper','Ryan','Adam','Josh','Tom','Sean','Max','Ollie'];
const wpick = arr => { const tot=arr.reduce((a,x)=>a+x[x.length-1],0); let r=Math.random()*tot; for(const x of arr){ r-=x[x.length-1]; if(r<=0) return x; } return arr[0]; };
let demoSeq = 4100;
function demoOrder(ts){
  const n = Math.random()<.78 ? 1 : 2; const items=[]; for(let i=0;i<n;i++){ const p=wpick(DEMO_PRODUCTS); if(p[0].includes('Christmas') && ts<launchTs()) { i--; continue; } items.push({name:p[0], price:p[1], quantity:1}); }
  const total = +items.reduce((a,i)=>a+i.price*i.quantity,0).toFixed(2); const r=Math.random();
  const st = r<.86?'PAID': r<.93?'AWAITING_PAYMENT': r<.97?'CANCELLED':'REFUNDED'; const id=++demoSeq;
  return {id, orderNumber:id, createTimestamp:Math.floor(ts/1000), total, paymentStatus:st, items,
    billingPerson:{name:DEMO_NAMES[Math.floor(Math.random()*DEMO_NAMES.length)]+' X', countryCode:wpick(DEMO_CC)[0]}, email:'demo@example.com'};
}
function demoPoll(initial){
  if(initial){
    S.orders.clear(); const now=Date.now(); const list=[];
    for(let d=34; d>=0; d--){ const day=sod(now-d*DAY); const xmas = day>=launchTs();
      const n = Math.round((xmas?16:8) + Math.random()*8 + (xmas?(day-launchTs())/DAY*1.2:0));
      for(let i=0;i<n;i++){ const hour = wpick([[0,1],[2,.5],[6,1],[9,2],[12,3],[15,4],[17,6],[19,7],[21,6],[23,3]])[0] + Math.random()*2;
        const ts = day + Math.min(23.99,hour)*3600000 + Math.random()*1e5; if(ts<now) list.push(demoOrder(ts)); } }
    list.sort((a,b)=>a.createTimestamp-b.createTimestamp); list.forEach(o=>{ o.id=o.orderNumber=++demoSeq; S.orders.set(o.id,o); });
    S.customersTotal = 4812; S.newCustToday = 9 + Math.floor(Math.random()*6);
    S.coupons = [{code:'WHEEL10',name:'Spin-the-wheel · 10% off',orderCount:214,discountType:'PERCENT',discount:10,status:'ACTIVE'},{code:'XMAS15',name:'Christmas 15% off',orderCount:131,discountType:'PERCENT',discount:15,status:'ACTIVE'},{code:'SPINFREE',name:'Wheel prize · free item',orderCount:88,status:'ACTIVE'},{code:'INSTA5',name:'Instagram bonus spin · £5 off',orderCount:61,discountType:'ABS',discount:5,status:'ACTIVE'},{code:'MADFUT5',name:'£5 off',orderCount:40,discountType:'ABS',discount:5,status:'PAUSED'}];
    S.products = Array.from({length:118},(_,i)=>({enabled:true, unlimited:i>3, quantity:i<3?2:50}));
  } else if(Math.random()<.4){ const o=demoOrder(Date.now()); S.orders.set(o.id,o); celebrate(o); }
  const frac = (Date.now()-sod())/DAY;
  S.traffic = {visitors: Math.round(1450*frac + 40)};
  S.carts = Array.from({length: 5+Math.floor(Math.random()*4)}, ()=>({total:[9.99,19.99,25,40,14.99,55][Math.floor(Math.random()*6)], email: Math.random()<.6?'x':''}));
  S.lastPollSec = Math.floor(Date.now()/1000);
}

/* ====================== boot / UI ====================== */
function showApp(demo){
  S.demo = demo; $('#setup').hidden = true; $('#setup').style.display='none'; $('#app').hidden = false;
  $('#demoPill').style.display = demo ? 'inline-flex' : 'none';
  S.orders.clear(); S.ready=false; S.lastPollSec=0; S.errors={}; S.perm={};
  if(!demo && loadCache()){ S.ready=true; render(); setLive(); cycle(false); }   // show the last numbers instantly, then catch up
  else cycle(true);
}
async function connect(){
  const err = $('#setupErr'); err.style.display='none';
  const storeId = $('#inStore').value.trim(), token = $('#inToken').value.trim();
  if(!/^\d+$/.test(storeId)){ err.textContent='Store ID should be a number (yours is 71178600).'; err.style.display='block'; return; }
  if(!token){ err.textContent='Paste your Ecwid secret token first.'; err.style.display='block'; return; }
  const btn=$('#btnConnect'); btn.textContent='Checking…'; btn.disabled=true;
  const prev = {...cfg}; cfg = {...cfg, storeId, token, target:+$('#inTarget').value||0};
  try { await api('orders', {limit:1}); store.save(cfg); chaChing(); showApp(false); }
  catch(e){ cfg = prev; err.innerHTML = esc(e.message) + (/reach Ecwid/.test(e.message) ? '<br><br>If this keeps happening, check your internet connection, and that an ad-blocker isn\'t blocking app.ecwid.com.' : ''); err.style.display='block'; }
  finally { btn.textContent='Connect & go live ⚡'; btn.disabled=false; }
}
$('#btnConnect').onclick = connect;
$('#inToken').addEventListener('keydown', e=>{ if(e.key==='Enter') connect(); });
$('#btnDemo').onclick = () => { cfg.target = +$('#inTarget').value||250; showApp(true); };
$('#btnRefresh').onclick = () => cycle(false);
$('#btnPause').onclick = () => { S.paused=!S.paused; if(!S.paused) S.nextAt=Date.now(); setLive(); };
$('#btnSound').onclick = () => { cfg.sound=!cfg.sound; if(!S.demo) store.save(cfg); setLive(); if(cfg.sound) chaChing(); };
$('#btnFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
$('#btnSettings').onclick = () => { $('#mTarget').value=cfg.target; $('#mLaunch').value=cfg.launch||''; $('#modal').classList.add('open'); };
$('#mClose').onclick = () => $('#modal').classList.remove('open');
$('#modal').onclick = e => { if(e.target.id==='modal') $('#modal').classList.remove('open'); };
$('#mSave').onclick = () => { const relaunch = $('#mLaunch').value !== cfg.launch; cfg.target=+$('#mTarget').value||0; cfg.launch=$('#mLaunch').value||cfg.launch;
  if(!S.demo) store.save(cfg); $('#modal').classList.remove('open'); if(relaunch && !S.demo){ S.lastPollSec=0; cycle(true); } else render(); };
$('#mLock').onclick = () => { if(!confirm('Remove the saved token from this browser?')) return; store.clear(); location.reload(); };
document.addEventListener('keydown', e => { if(e.target.tagName==='INPUT') return; const k=e.key.toLowerCase();
  if(k==='r') cycle(false); if(k==='p') $('#btnPause').click(); if(k==='f') $('#btnFull').click(); });
document.addEventListener('pointerdown', ()=>{ if(audioCtx && audioCtx.state==='suspended') audioCtx.resume(); }, {once:false});

window.HQ = { get cfg(){return cfg;}, S, money, esc, nfmt, animate, flag, ago, toast, chaChing };
/* ---------- phone setup code ---------- */
const APP_URL = 'https://oscar08977.github.io/madfutshop-hq/dashboard.html';
function makeSetupCode(){ let k=''; try{ k=localStorage.getItem('mfs_hq_key')||''; }catch{}
  const b = btoa(unescape(encodeURIComponent(JSON.stringify({s:cfg.storeId,t:cfg.token,g:cfg.target,k}))));
  return 'HQ1.'+b.replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); }
function readSetupCode(code){ code=String(code||'').trim().replace(/^.*#setup=/,''); if(!code) throw new Error('Paste the setup code first.'); if(!code.startsWith('HQ1.')) throw new Error('That is not a setup code. It should start with HQ1.');
  let b=code.slice(4).replace(/-/g,'+').replace(/_/g,'/'); while(b.length%4) b+='=';
  let d; try { d=JSON.parse(decodeURIComponent(escape(atob(b)))); } catch(e){ throw new Error('The setup code is incomplete or got changed while copying. Copy it again from your Mac (it is about '+(code.length>40?'':'')+'150+ characters long).'); } if(!d.t && !d.k) throw new Error('This setup code is empty. Connect the store on your Mac first.'); return d; }
async function applySetup(code){
  const err=$('#setupErr'), msg=$('#setupMsg'), btn=$('#btnSetup'); err.style.display='none';
  const say=(t,bad)=>{ if(msg){ msg.style.color=bad?'#ffb4c2':'var(--muted)'; msg.textContent=t; msg.scrollIntoView({block:'center',behavior:'smooth'}); } };
  btn.disabled=true; btn.textContent='Connecting…'; say('Reading your setup code…');
  try { const d=readSetupCode(code);
    $('#inStore').value=d.s||'71178600'; $('#inToken').value=d.t; if(d.g) $('#inTarget').value=d.g;
    if(d.k){ try{ localStorage.setItem('mfs_hq_key', d.k); }catch{} }
    try{ history.replaceState(null,'',location.pathname); }catch{}
    say('Code OK. Connecting to your store…');
    const ext = !!(window.chrome && chrome.runtime && chrome.runtime.id);
    cfg = {...cfg, storeId:$('#inStore').value.trim(), token: ext ? d.t : '', proxy: !ext, target:+$('#inTarget').value||0};
    try { await api('orders', {limit:1}); }
    catch(e){ throw new Error('Your store refused the connection: '+e.message); }
    store.save(cfg); say('✓ Connected! Opening your dashboard…'); setTimeout(()=>showApp(false), 400);
  } catch(e){ say('⚠️ '+e.message, true); }
  finally { btn.disabled=false; btn.textContent='Use setup code'; }
}
$('#btnSetup').onclick=()=>applySetup($('#inSetup').value);
$('#mPhone').onclick=()=>{ if(!cfg.token){ alert('Connect your store first.'); return; }
  const code=makeSetupCode(), link=APP_URL+'#setup='+code; $('#phoneCode').value=code; $('#phoneBox').hidden=false;
  const draw=()=>{ try { const q=qrcode(0,'L'); q.addData(link); q.make(); $('#qrBox').innerHTML=q.createSvgTag({cellSize:4,margin:2}); } catch(e){ $('#qrBox').textContent='QR could not be drawn, use the code below.'; } };
  if(window.qrcode) return draw();   // the QR library only loads when it's needed
  const sc=document.createElement('script'); sc.src='qrcode.js?v=6'; sc.onload=draw; sc.onerror=draw; document.head.appendChild(sc); };
$('#phoneCopy').onclick=()=>{ $('#phoneCode').select(); (navigator.clipboard? navigator.clipboard.writeText($('#phoneCode').value) : Promise.reject()).then(()=>{ $('#phoneCopy').textContent='Copied ✓'; }).catch(()=>document.execCommand('copy')); };
// boot
$('#inTarget').value = cfg.target ?? 250;
if(/#setup=HQ1\./.test(location.hash)) applySetup(location.hash);
else if(/[?&#]demo\b/.test(location.href)) showApp(true);
else if(cfg.token || cfg.proxy){ if(cfg.token) $('#inToken').value = cfg.token; showApp(false); }
})();
