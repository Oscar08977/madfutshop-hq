/* FutCentral HQ – turns raw readings into everything the screen shows. Runs on the Mac (page + background);
   the phone app receives the finished model through the private relay. */
var FCM = (function () {
  'use strict';
  var DAY = 864e5, HOUR = 36e5, MIN = 6e4;
  var PERIODS = [['all', 'All time'], ['month', 'This month'], ['28d', '28 days'], ['14d', '14 days'], ['7d', '7 days'], ['3d', '3 days'], ['24h', '24 hours']];
  function sod(t) { var d = new Date(t == null ? Date.now() : t); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function dkey(t) { var d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  function build(st) {
    var yt = st.yt, tt = st.tt, snaps = st.snaps || [], hist = st.hist, now = Date.now();
    function valAt(key, t) { var b = null; for (var i = 0; i < snaps.length; i++) { var s = snaps[i]; if (s.t > t) break; if (s[key] != null) b = s; } return b; }
    function firstWith(key) { for (var i = 0; i < snaps.length; i++) if (snaps[i][key] != null) return snaps[i]; return null; }
    function lastWith(key) { for (var i = snaps.length - 1; i >= 0; i--) if (snaps[i][key] != null) return snaps[i]; return null; }
    function delta(key, start, end) {
      end = end == null ? now : end;
      var last = end >= now - MIN ? lastWith(key) : valAt(key, end); if (!last) return null;
      var a = valAt(key, start), full = true;
      if (!a || start - a.t > Math.max(70 * MIN, (end - start) * 0.08)) { a = firstWith(key); full = !!a && a.t <= start + Math.max(5 * MIN, (end - start) * 0.03); }
      if (!a || a.t >= last.t) return { v: 0, full: false, since: a ? a.t : now };
      return { v: Math.max(0, last[key] - a[key]), full: full, since: a.t };
    }
    function ytDelta(start, end) {
      end = end == null ? now : end;
      var d1 = delta('yv', start, end), sum = 0, prev = null, since = null;
      for (var i = 0; i < snaps.length; i++) { var s = snaps[i];
        if (s.t < start - 2 * MIN) { if (s.yr != null) prev = s; continue; }
        if (s.t > end) break; if (s.yr == null) continue;
        if (prev && prev.yi === s.yi) sum += Math.max(0, s.yr - prev.yr);
        if (since == null) since = prev ? prev.t : s.t; prev = s; }
      if (!d1 && since == null) return null;
      return { v: Math.max(d1 ? d1.v : 0, sum), full: d1 ? d1.full : (since != null && since <= start + 5 * MIN), since: d1 ? d1.since : since };
    }
    function ttDelta(s, e) { return delta('tv', s, e); }
    function ytSubs() { var live = yt && yt.subs, h = hist && hist.yt && hist.yt.subs, at = hist && hist.yt && Date.parse(hist.yt.subsAt || hist.updated);
      if (h && at && now - at < 12 * HOUR && (!live || Math.abs(live - h) < 150)) return live && live > h + 99 ? live : h; return live; }
    function startOf(p) { return p === 'month' ? new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime() : p === '24h' ? now - DAY : now - parseInt(p, 10) * DAY; }
    function histYT(start) { var days = (hist && hist.yt && hist.yt.days) || []; if (!days.length) return null;
      var sk = dkey(start), v = 0, s = 0, last = null;
      days.forEach(function (r) { if (r[0] >= sk) { v += +r[1] || 0; s += (+r[2] || 0) - (+r[3] || 0); } last = r[0]; });
      return { views: v, subs: s, lastDay: last }; }
    function ago(t) { var s = (now - t) / 1000; return s < 3600 ? Math.round(s / 60) + ' min' : s < 86400 ? Math.round(s / 3600) + ' h' : Math.round(s / 86400) + ' d'; }
    function cell(p) {
      var r = { ytV: null, ttV: null, ytF: null, ttF: null, ytN: null, ttN: null, ap: {} };
      if (p === 'all') { r.ytV = yt && yt.totalViews; r.ttV = tt && tt.complete ? tt.totalViews : null; r.ytF = ytSubs(); r.ttF = tt && tt.followers;
        r.ytN = hist && hist.yt && hist.yt.videos || null; r.ttN = tt && tt.videos; return r; }
      var start = startOf(p), sd = ytDelta(start), h = histYT(start);
      if (sd && sd.full) r.ytV = sd.v;
      else if (h) { var after = h.lastDay ? new Date(h.lastDay + 'T00:00:00').getTime() + DAY : start, live = ytDelta(Math.max(after, start)); r.ytV = h.views + (live ? live.v : 0); r.ap.ytV = '≈'; }
      else if (sd) { r.ytV = sd.v; r.ap.ytV = 'since ' + ago(sd.since); }
      var td = ttDelta(start), tp = hist && hist.tt && hist.tt.periods && hist.tt.periods[{ '3d': '3', '7d': '7', '14d': '14', '28d': '28', month: 'month' }[p]];
      if (td && td.full) r.ttV = td.v; else if (tp && tp.views != null) { r.ttV = tp.views; r.ap.ttV = '≈ Studio'; } else if (td) { r.ttV = td.v; r.ap.ttV = 'since ' + ago(td.since); }
      var yf = delta('ys', start); if (h && !(yf && yf.full)) { r.ytF = h.subs; r.ap.ytF = '≈'; } else if (yf) { r.ytF = yf.v; if (!yf.full) r.ap.ytF = 'since ' + ago(yf.since); }
      var tf = delta('tf', start); if (tf && tf.full) r.ttF = tf.v; else if (tp && tp.followers != null) { r.ttF = tp.followers; r.ap.ttF = '≈ Studio'; } else if (tf) { r.ttF = tf.v; r.ap.ttF = 'since ' + ago(tf.since); }
      r.ytN = yt ? yt.shorts.filter(function (s) { return s.t && s.t >= start; }).length : null;
      r.ttN = tt ? tt.items.filter(function (i) { return i.t >= start; }).length : null;
      return r;
    }
    var m = { at: now, errs: st.errs || {}, periods: {} };
    var TL = st.ttLast || null;   // last good TikTok reading (kept by the Mac)
    m.followers = { yt: ytSubs(), tt: tt && tt.followers };
    var fdY = delta('ys', sod()), fdT = delta('tf', sod()); m.followers.today = (fdY || fdT) ? (fdY ? fdY.v : 0) + (fdT ? fdT.v : 0) : null;
    function pack(d) { return d ? { v: d.v, full: d.full, since: d.since } : null; }
    m.v60 = { yt: pack(ytDelta(now - HOUR)), tt: pack(ttDelta(now - HOUR)) };
    m.today = { yt: pack(ytDelta(sod())), tt: pack(ttDelta(sod())) };
    m.all = { yt: yt && yt.totalViews, tt: tt && tt.complete ? tt.totalViews : null };
    // TikTok not readable right now: fall back to the last synced numbers
    if (TL) {
      if (m.followers.tt == null && TL.followers != null) m.followers.tt = TL.followers;
      if (m.all.tt == null && TL.all != null) m.all.tt = TL.all;
      if (!m.today.tt && TL.today != null && TL.day === dkey(now)) m.today.tt = { v: TL.today, full: true, since: sod(), synced: TL.at };
      if (!m.v60.tt && TL.v60 != null && now - TL.at < 2 * HOUR) m.v60.tt = { v: TL.v60, full: true, since: now - HOUR, synced: TL.at };
      if (!tt && m.errs.tt) m.errs.tt = 'TikTok: showing last synced numbers (' + ago(TL.at) + ' ago)';
    }
    m.ttLast = TL;
    PERIODS.forEach(function (p) { m.periods[p[0]] = cell(p[0]); });
    m.chart = [];
    for (var i = 17; i >= 0; i--) { var e = now - i * 10 * MIN, s = e - 10 * MIN, y = ytDelta(s, e), t = ttDelta(s, e), cov = snaps.length && snaps[0].t <= s;
      m.chart.push({ y: cov && y ? y.v : 0, t: cov && t ? t.v : 0, l: i % 3 === 0 ? new Date(e).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '' }); }
    m.firstSnap = snaps.length ? snaps[0].t : null;
    m.histUpdated = hist && hist.updated || null;
    m.yt = yt ? { count: yt.shorts.length, shorts: yt.shorts.slice(0, 12).map(function (s) { return { id: s.id, title: s.title, views: s.views, t: s.t || null, thumb: s.thumb, url: s.url }; }) } : null;
    m.tt = tt ? { videos: tt.videos, likes: tt.likes, avatar: tt.avatar, items: tt.items.slice(0, 12).map(function (s) { return { id: s.id, desc: s.desc, views: s.views, likes: s.likes, comments: s.comments, t: s.t, cover: s.cover, url: s.url }; }) } : null;
    // uploads per day (for the schedule's auto ticks), last 14 days
    m.uploads = {};
    for (var d = 0; d < 14; d++) { var a = sod(now - d * DAY), b = a + DAY;
      var yc = yt ? yt.shorts.filter(function (s) { return s.t >= a && s.t < b; }).length : 0, tc = tt ? tt.items.filter(function (s) { return s.t >= a && s.t < b; }).length : 0;
      m.uploads[dkey(a)] = Math.max(yc, tc); }
    if (st.salesToday != null) m.salesToday = st.salesToday;
    return m;
  }
  /* remember the last good TikTok numbers so a failed read (or the phone) still has something real to show */
  function ttLast(prev, m, ttOk) {
    if (!ttOk || !m) return prev || null;
    var now = Date.now(), t = { at: now, day: dkey(now), followers: m.followers.tt, all: m.all.tt != null ? m.all.tt : (prev && prev.all) };
    if (m.today.tt && !m.today.tt.synced) t.today = m.today.tt.v; else if (prev && prev.day === t.day) t.today = prev.today;
    if (m.v60.tt && !m.v60.tt.synced) t.v60 = m.v60.tt.v;
    return t;
  }
  return { build: build, ttLast: ttLast, PERIODS: PERIODS, dkey: dkey, sod: sod };
})();
