/* FutCentral HQ – data collector shared by the dashboard page and the background worker.
   Reads YouTube (@fc27central) and TikTok (@fc27central) straight from the public pages in Oscar's own Chrome. */
var FC = (function () {
  'use strict';
  var YT = 'https://www.youtube.com/@fc27central', TT = 'https://www.tiktok.com/@fc27central';
  var DAY = 864e5;
  var mem = { ytKey: null, ytVer: null, ttSec: null, ttAll: {}, ttFullAt: 0, ytViews: {} };

  function num(x) { return x == null ? null : +String(x).replace(/[^\d.]/g, '') || 0; }
  function parseAbbr(n, unit) { n = parseFloat(String(n).replace(/,/g, '')); unit = (unit || '').toLowerCase();
    return Math.round(n * (/^(k|thousand)/.test(unit) ? 1e3 : /^(m|million)/.test(unit) ? 1e6 : /^(b|billion)/.test(unit) ? 1e9 : 1)); }

  /* ---------------- TikTok ---------------- */
  /* TikTok is only read live in Chrome on the Mac; phones/tablets use the last synced numbers instead */
  function macChrome() { try { var ua = navigator.userAgent || ''; return /Macintosh|Mac OS X/.test(ua) && !/iPhone|iPad|iPod|Android|Mobile/.test(ua) && (navigator.maxTouchPoints || 0) < 2 && /Chrome\//.test(ua); } catch (e) { return false; } }
  async function tiktok(opts) {
    opts = opts || {};
    if (!macChrome()) throw new Error('live TikTok only runs in Chrome on the Mac');
    var html = await (await fetch(TT + '?lang=en', { credentials: 'include', cache: 'no-store' })).text();
    var m = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) throw new Error('TikTok page could not be read');
    var u; try { u = JSON.parse(m[1]).__DEFAULT_SCOPE__['webapp.user-detail'].userInfo; } catch (e) { throw new Error('TikTok page could not be read'); }
    if (!u || !u.user) throw new Error('TikTok page could not be read');
    var s2 = u.statsV2 || {}, s = u.stats || {};
    var res = { followers: num(s2.followerCount || s.followerCount), likes: num(s2.heartCount || s.heartCount), videos: num(s2.videoCount || s.videoCount),
      avatar: u.user && (u.user.avatarMedium || u.user.avatarThumb), name: u.user && u.user.nickname };
    mem.ttSec = u.user.secUid;
    var full = opts.full || !mem.ttFullAt || Date.now() - mem.ttFullAt > 10 * 60000;
    var cursor = 0, items = [];
    for (var p = 0; p < (full ? 10 : 1); p++) {
      var r = await fetch('https://www.tiktok.com/api/post/item_list/?aid=1988&count=35&cursor=' + cursor + '&secUid=' + encodeURIComponent(mem.ttSec), { credentials: 'include', cache: 'no-store' });
      var txt = await r.text(), d = null;
      try { d = txt ? JSON.parse(txt) : null; } catch (e) { d = null; }
      if (!d) break;   // TikTok sometimes answers with an empty body: keep what we have
      (d.itemList || []).forEach(function (i) { items.push(i); });
      if (!d.hasMore) break; cursor = d.cursor;
    }
    if (full && items.length) { mem.ttAll = {}; mem.ttFullAt = Date.now(); }
    items.forEach(function (i) {
      var st = i.statsV2 || i.stats || {};
      mem.ttAll[i.id] = { id: i.id, t: i.createTime * 1000, desc: i.desc || '', views: num(st.playCount), likes: num(st.diggCount), comments: num(st.commentCount), shares: num(st.shareCount),
        cover: i.video && (i.video.cover || i.video.originCover || i.video.dynamicCover), url: TT + '/video/' + i.id };
    });
    var all = Object.keys(mem.ttAll).map(function (k) { return mem.ttAll[k]; }).sort(function (a, b) { return b.t - a.t; });
    res.items = all;
    res.totalViews = all.reduce(function (a, v) { return a + (v.views || 0); }, 0);
    res.complete = all.length >= (res.videos || 0) - 2;   // all posts counted (pinned/hidden can differ by 1-2)
    return res;
  }

  /* ---------------- YouTube ---------------- */
  async function youtube(opts) {
    opts = opts || {};
    var html = await (await fetch(YT + '/shorts', { credentials: 'include', cache: 'no-store' })).text();
    mem.ytKey = (html.match(/"INNERTUBE_API_KEY":"([^"]+)"/) || [])[1] || mem.ytKey;
    mem.ytVer = (html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/) || [])[1] || mem.ytVer;
    var subM = html.match(/"accessibilityLabel":"([\d.,]+)\s*(thousand|million|K|M)?\s*subscribers/i) || html.match(/([\d.,]+)\s*(K|M)?\s*subscribers/);
    var res = { subs: subM ? parseAbbr(subM[1], subM[2]) : null, shorts: [] };
    var m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (m) {
      var seen = {};
      (function walk(o) {
        if (!o || typeof o !== 'object') return;
        if (o.shortsLockupViewModel) {
          var v = o.shortsLockupViewModel, id = (JSON.stringify(v.onTap || {}).match(/"videoId":"([^"]+)"/) || [])[1];
          if (id && !seen[id]) { seen[id] = 1;
            var a = (v.accessibilityText || '').match(/([\d.,]+)\s*(thousand|million|billion)?\s*views/i);
            res.shorts.push({ id: id, title: (v.overlayMetadata && v.overlayMetadata.primaryText && v.overlayMetadata.primaryText.content) || '', views: a ? parseAbbr(a[1], a[2]) : null, approx: true,
              thumb: 'https://i.ytimg.com/vi/' + id + '/oar2.jpg', url: 'https://www.youtube.com/shorts/' + id }); }
          return;
        }
        for (var k in o) walk(o[k]);
      })(JSON.parse(m[1]));
    }
    // exact views + publish time for the newest Shorts
    var n = opts.exactCount || 24, list = res.shorts.slice(0, n);
    for (var i = 0; i < list.length; i += 6) {
      await Promise.all(list.slice(i, i + 6).map(async function (s) {
        try {
          var r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false' + (mem.ytKey ? '&key=' + mem.ytKey : ''), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: mem.ytVer || '2.20261215.00.00', hl: 'en' } }, videoId: s.id }) });
          var d = await r.json();
          if (d.videoDetails && d.videoDetails.viewCount) { s.views = +d.videoDetails.viewCount; s.approx = false; mem.ytViews[s.id] = s.views; }
          var mf = d.microformat && d.microformat.playerMicroformatRenderer;
          if (mf) s.t = Date.parse(mf.publishDate || mf.uploadDate);
        } catch (e) {}
      }));
    }
    res.recentSum = list.reduce(function (a, s) { return a + (s.approx ? 0 : s.views || 0); }, 0);
    res.recentIds = list.filter(function (s) { return !s.approx; }).map(function (s) { return s.id; }).join(',');
    try {
      var ab = await (await fetch(YT + '/about', { credentials: 'include', cache: 'no-store' })).text();
      var vm = ab.match(/"viewCountText":"([\d,]+) views"/) || ab.match(/([\d,]{5,}) views/);
      if (vm) res.totalViews = +vm[1].replace(/,/g, '');
    } catch (e) {}
    return res;
  }

  /* ---------------- snapshots (chrome.storage.local) ---------------- */
  function sget(k) { return new Promise(function (r) { chrome.storage.local.get(k, function (o) { r(o[k]); }); }); }
  function sset(o) { return new Promise(function (r) { chrome.storage.local.set(o, r); }); }

  async function snapshot(yt, tt) {
    var snaps = (await sget('fcSnaps')) || [], now = Date.now();
    var s = { t: now };
    if (yt) { s.yv = yt.totalViews || null; s.ys = yt.subs; s.yr = yt.recentSum; s.yi = yt.recentIds; }
    if (tt) { s.tv = tt.complete ? tt.totalViews : null; s.tf = tt.followers; s.tl = tt.likes; }
    var last = snaps[snaps.length - 1];
    if (last && now - last.t < 50000) snaps[snaps.length - 1] = Object.assign(last, s); else snaps.push(s);
    // keep every point for 48 h, then one per hour, for 400 days
    var cut = now - 2 * DAY, out = [], lastHour = -1;
    snaps.forEach(function (p) {
      if (p.t >= cut) return out.push(p);
      if (p.t < now - 400 * DAY) return;
      var h = Math.floor(p.t / 36e5); if (h !== lastHour) { out.push(p); lastHour = h; }
    });
    await sset({ fcSnaps: out });
    return out;
  }

  async function collect(opts) {
    var r = await Promise.allSettled([youtube(opts), tiktok(opts)]);
    var yt = r[0].status === 'fulfilled' ? r[0].value : null, tt = r[1].status === 'fulfilled' ? r[1].value : null;
    var snaps = await snapshot(yt, tt);
    return { yt: yt, tt: tt, snaps: snaps, ytErr: r[0].reason && String(r[0].reason.message || r[0].reason), ttErr: r[1].reason && String(r[1].reason.message || r[1].reason) };
  }

  return { macChrome: macChrome, collect: collect, youtube: youtube, tiktok: tiktok, snapshot: snapshot, sget: sget, sset: sset, DAY: DAY };
})();
