/* ============================================================================
 * Rex × drpy3 原型模块（glue 部分，紧跟在 esbuild 打出来的 REXDRPY3 bundle 后面）
 *   - HostEnv：req → Widget.http.request；pdfh/pdfa/pd/pdfl → Widget.html.load（Rex 内置 cheerio）；
 *              store → Widget.storage；log → console
 *   - 无 syncReq：drpy2 规则的 js: 片段必须已改写成 await（见 rules/rule-*.js）
 *   - loadResource：search → detail → play → **页面嗅探 + m3u8 验证（#EXTM3U / HTTP 200）** 只返回能播的
 * ========================================================================== */

var __REX_RULES = /*__RULES__*/;

var __drpyCtl = (function () {
  var core = REXDRPY3.core;
  // ---- 1) 引擎/库要用的全局（Rex 沙箱没有 TextEncoder/TextDecoder/URL/JSONPath/模板） ----
  try {
    if (typeof globalThis.TextEncoder === 'undefined' && core.TextEncoder) globalThis.TextEncoder = core.TextEncoder;
    if (typeof globalThis.TextDecoder === 'undefined' && core.TextDecoder) globalThis.TextDecoder = core.TextDecoder;
    if (typeof globalThis.JSONPath === 'undefined' && core.JSONPath) globalThis.JSONPath = core.JSONPath;
    if (typeof globalThis.模板 === 'undefined' && core['模板']) globalThis.模板 = core['模板'];
    if (typeof globalThis.muban === 'undefined' && core['模板'] && core['模板'].getMubans) globalThis.muban = core['模板'].getMubans();
  } catch (e) {}
  try {
    REXDRPY3.setHtmlLoader(function (html) { return Widget.html.load(html); });
  } catch (e) {}

  // ---- 2) 小工具 ----
  function toText(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v); } catch (e) { return String(v); }
  }
  function appendQuery(url, data) {
    var qs = [];
    for (var k in data) {
      if (Object.prototype.hasOwnProperty.call(data, k) && data[k] !== undefined && data[k] !== null) {
        qs.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(data[k])));
      }
    }
    if (!qs.length) return url;
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + qs.join('&');
  }
  function b64ToBytes(b64) {
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    var s = String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
    var out = [], buf = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === '=') break;
      var v = chars.indexOf(c);
      if (v < 0) continue;
      buf = (buf << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
    }
    return new Uint8Array(out);
  }
  function utf8FromBytes(u8) {
    var out = '', i = 0;
    while (i < u8.length) {
      var c = u8[i++];
      if (c < 0x80) out += String.fromCharCode(c);
      else if (c < 0xE0) out += String.fromCharCode(((c & 31) << 6) | (u8[i++] & 63));
      else if (c < 0xF0) out += String.fromCharCode(((c & 15) << 12) | ((u8[i++] & 63) << 6) | (u8[i++] & 63));
      else { var cp = ((c & 7) << 18) | ((u8[i++] & 63) << 12) | ((u8[i++] & 63) << 6) | (u8[i++] & 63); cp -= 0x10000; out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 1023)); }
    }
    return out;
  }
  function b64DecodeStr(s) { try { return utf8FromBytes(b64ToBytes(s)); } catch (e) { return ''; } }
  function originOf(u) {
    var m = /^(https?:\/\/[^\/]+)/.exec(String(u || ''));
    return m ? m[1] : '';
  }
  function includesAny(s, arr) { for (var i = 0; i < arr.length; i++) if (s.indexOf(arr[i]) >= 0) return true; return false; }

  // ---- 3) HostEnv.req → Widget.http.request ----
  async function rexReq(url, options) {
    var o = options || {};
    try {
      var method = String(o.method || 'GET').toUpperCase();
      var headers = {};
      if (o.headers) {
        for (var hk in o.headers) {
          if (Object.prototype.hasOwnProperty.call(o.headers, hk) && o.headers[hk] != null) headers[hk] = String(o.headers[hk]);
        }
      }
      var finalUrl = String(url);
      var reqOpts = { url: finalUrl, method: method, headers: headers };
      var tmoMs = Number(o.timeout) > 0 ? Number(o.timeout) : 15000;
      reqOpts.timeout = Math.max(3, Math.min(40, Math.round(tmoMs / 1000)));
      var isBodyMethod = (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE');
      if (o.data != null && typeof o.data === 'object' && !Array.isArray(o.data)) {
        if (!isBodyMethod) finalUrl = appendQuery(finalUrl, o.data);
        else reqOpts.data = o.data;
      } else if (o.body != null && o.body !== '') {
        reqOpts.data = typeof o.body === 'string' ? o.body : toText(o.body);
      }
      if (o.redirect === 0) reqOpts.allow_redirects = false;
      var wantBase64 = (o.buffer === 2);
      var wantBytes = (o.buffer === 1);
      if (wantBase64 || wantBytes) reqOpts.base64Data = true;
      else reqOpts.decodable = false;
      reqOpts.url = finalUrl;
      var r = await Widget.http.request(reqOpts);
      var data = r && r.data;
      var content;
      if (wantBytes) content = b64ToBytes(toText(data));
      else if (wantBase64) content = toText(data);
      else content = toText(data);
      var hs = {};
      if (r && r.headers) { for (var k2 in r.headers) hs[k2] = String(r.headers[k2]); }
      hs.status = 'HTTP/1.1 ' + (r ? r.statusCode : 0);
      return { content: content, headers: hs };
    } catch (e) {
      return { content: '', headers: { error: String(e && e.message || e).slice(0, 200) } };
    }
  }
  function joinUrl(base, path) {
    base = base == null ? '' : String(base);
    path = path == null ? '' : String(path);
    if (!path) return base;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(path)) return path;
    if (path.indexOf('//') === 0) { var pm = /^([a-zA-Z][\w+.-]*:)?/.exec(base); return (pm && pm[0] ? pm[0] : '') + path; }
    var bm = /^([a-zA-Z][\w+.-]*:\/\/[^\/?#]*)([^?#]*)/.exec(base);
    if (!bm) return base + path;
    var origin = bm[1], bpath = bm[2] || '/';
    if (path.charAt(0) === '/') return origin + path;
    if (path.charAt(0) === '?') return origin + bpath + path;
    var dir = bpath.substring(0, bpath.lastIndexOf('/') + 1);
    var segs = (dir + path).split('/'), outSeg = [];
    for (var si = 0; si < segs.length; si++) {
      var s = segs[si];
      if (s === '.') continue;
      if (s === '..') { if (outSeg.length > 1) outSeg.pop(); continue; }
      outSeg.push(s);
    }
    return origin + outSeg.join('/');
  }

  // ---- 4) HostEnv：pdf 四件套走 Rex 内置 cheerio ----
  function makeHost() {
    return {
      engine: 'rex-module',
      version: '0.3.0',
      req: rexReq,
      joinUrl: joinUrl,
      pdfh: function (html, parse, base) { return new REXDRPY3.jsoup(base || '').pdfh(html, parse, base || ''); },
      pdfa: function (html, parse) { return new REXDRPY3.jsoup('').pdfa(html, parse); },
      pd: function (html, parse, base) { return new REXDRPY3.jsoup(base || '').pd(html, parse, base || ''); },
      pdfl: function (html, parse, lt, lu, mu) { return new REXDRPY3.jsoup(mu || '').pdfl(html, parse, lt, lu, mu || ''); },
      store: {
        get: function (ns, k, def) {
          try { var v = Widget.storage.get('drpy:' + ns + ':' + k); return v == null ? def : v; } catch (e) { return def; }
        },
        set: function (ns, k, v) { try { Widget.storage.set('drpy:' + ns + ':' + k, v); } catch (e) {} return v; },
        delete: function (ns, k) { try { Widget.storage.remove('drpy:' + ns + ':' + k); } catch (e) {} }
      },
      log: function () {
        try { console.log.apply(console, ['[drpy3]'].concat(Array.prototype.slice.call(arguments))); } catch (e) {}
      },
      getProxy: async function () { return ''; }
    };
  }

  // ---- 5) 引擎 + 规则装载 ----
  var state = null;
  async function ensure() {
    if (state) return state;
    var st = { rt: null, srcs: [], errors: [] };
    try {
      st.rt = new REXDRPY3.Runtime(makeHost());
      try { REXDRPY3.exposeRuntimeGlobals(st.rt); } catch (e) {}
    } catch (e) { st.errors.push('runtime: ' + String(e && e.message || e)); }
    for (var i = 0; i < __REX_RULES.length; i++) {
      var rr = __REX_RULES[i];
      try {
        var src = await st.rt.load(rr.code, { key: 'rex_rule_' + i });
        if (src && src.is2x) src.is2x = false;   // 关闭 load2x 同步桥开关：js: 片段走异步 request
        try { await src.init(''); } catch (e) { st.errors.push(rr.title + ' init: ' + String(e && e.message || e).slice(0, 120)); }
        st.srcs[i] = src;
      } catch (e) {
        st.errors.push(rr.title + ' load: ' + String(e && e.message || e).slice(0, 120));
      }
    }
    state = st;
    return st;
  }
  function norm(s) {
    return String(s || '').toLowerCase().replace(/[\s:：·\-—_（）()【】\[\]，,。.！!？?'"“”‘’《》<>|/\\.]+/g, '');
  }

  // ---- 6) 搜索 ----
  async function searchAll(keyword) {
    var st = await ensure();
    var out = [];
    var jobs = [];
    for (var i = 0; i < st.srcs.length; i++) {
      (function (idx) {
        var src = st.srcs[idx];
        if (!src) return;
        jobs.push((async function () {
          try {
            var r = await src.search(keyword, false, 1);
            var list = (r && r.list) || [];
            for (var k = 0; k < list.length; k++) out.push({ ruleIdx: idx, ruleTitle: __REX_RULES[idx].title, vod: list[k] });
          } catch (e) {
            try { console.log('[drpy3] search fail ' + __REX_RULES[idx].title + ': ' + String(e && e.message || e).slice(0, 140)); } catch (_) {}
          }
        })());
      })(i);
    }
    await Promise.all(jobs);
    return out;
  }
  function pickMatches(cands, keyword) {
    var nk = norm(keyword);
    var scored = [];
    for (var i = 0; i < cands.length; i++) {
      var name = norm(cands[i].vod && cands[i].vod.vod_name);
      if (!name) continue;
      var score = 0;
      if (name === nk) score = 100;
      else if (name.indexOf(nk) === 0 || nk.indexOf(name) === 0) score = 80;
      else if (name.indexOf(nk) >= 0) score = 60;
      else if (nk.indexOf(name) >= 0) score = 50;
      if (score) scored.push({ score: score, c: cands[i] });
    }
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.map(function (x) { return x.c; });
  }
  function parsePlayLines(vod) {
    var froms = String((vod && vod.vod_play_from) || '').split('$$$');
    var urls = String((vod && vod.vod_play_url) || '').split('$$$');
    var lines = [];
    for (var i = 0; i < Math.max(froms.length, urls.length); i++) {
      var eps = [];
      var raw = urls[i] || '';
      if (raw) {
        var arr = raw.split('#');
        for (var j = 0; j < arr.length; j++) {
          var p = arr[j];
          var cut = p.indexOf('$');
          var title = cut >= 0 ? p.slice(0, cut) : ('第' + (j + 1) + '集');
          var url = cut >= 0 ? p.slice(cut + 1) : p;
          eps.push({ title: title, url: url });
        }
      }
      lines.push({ name: froms[i] || ('线路' + (i + 1)), eps: eps });
    }
    return lines;
  }

  // ---- 7) 播放地址解析 + 验证（新增） ----
  var VERIFY_UA = 'Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/90.0.4430.91 Mobile Safari/537.36';
  async function rexGet(url, headers, timeoutSec) {
    try {
      var opts = { url: String(url), method: 'GET', headers: headers || {}, timeout: Math.max(3, Math.min(20, Number(timeoutSec) || 12)), decodable: false };
      var r = await Widget.http.request(opts);
      return { status: r ? r.statusCode : 0, text: toText(r && r.data), headers: (r && r.headers) || {} };
    } catch (e) {
      return { status: 0, text: '', error: String(e && e.message || e) };
    }
  }
  function looksLikeMedia(u) { return /\.m3u8(\?|#|$)/i.test(u) || /\.mp4(\?|#|$)/i.test(u); }
  function isM3u8Text(t) { return typeof t === 'string' && t.indexOf('#EXTM3U') >= 0; }

  // 从二级页 HTML 里挖候选播放地址：player_aaaa(苹果CMS) / 裸 m3u8 URL / "url":"..." 
  function extractPlayCandidates(html) {
    var out = [];
    function push(u) {
      u = String(u || '').trim().replace(/^\/+/, '//').replace(/\\\//g, '/');
      if (!u) return;
      if (!/^https?:/.test(u) && !/^\.?\//.test(u)) return;
      if (out.indexOf(u) < 0) out.push(u);
    }
    // 1) player_aaaa = {...}（苹果CMS 播放页标准变量）
    var idx = html.indexOf('player_aaaa');
    if (idx >= 0) {
      var s = html.substring(idx, Math.min(html.length, idx + 20000));
      var b = s.indexOf('{');
      if (b >= 0) {
        var depth = 0, end = -1, inStr = false, qc = '';
        for (var i = b; i < s.length; i++) {
          var ch = s.charAt(i);
          if (inStr) { if (ch === '\\') { i++; continue; } if (ch === qc) inStr = false; continue; }
          if (ch === '"' || ch === "'") { inStr = true; qc = ch; continue; }
          if (ch === '{') depth++;
          else if (ch === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
        }
        if (end > 0) {
          var raw = s.substring(b, end);
          try {
            var obj = JSON.parse(raw);
            var u = obj && obj.url;
            if (typeof u === 'string' && u) {
              var enc = Number(obj.encrypt) || 0;
              if (enc === 1) push(b64DecodeStr(u));
              else if (enc === 2) { try { push(decodeURIComponent(u)); } catch (e) { push(u); } }
              else push(u);
            }
          } catch (e) {
            var mu = /"url"\s*:\s*"([^"]+)"/.exec(raw);
            if (mu) push(mu[1].replace(/\\\//g, '/'));
          }
        }
      }
    }
    // 2) 裸 m3u8 URL
    var re1 = /https?:\/\/[^\s"'<>\\]+?\.m3u8(?:\?[^\s"'<>\\]*)?/g;
    var m;
    while ((m = re1.exec(html)) !== null) push(m[0]);
    // 3) JSON 里 "url":"...m3u8..." 之类（转义斜杠已处理）
    var re2 = /"url"\s*:\s*"([^"]+?\.m3u8[^"]*)"/gi;
    while ((m = re2.exec(html)) !== null) push(m[1].replace(/\\\//g, '/'));
    return out;
  }
  function extractIframe(html) {
    var m = /<iframe[^>]+src\s*=\s*["']([^"']+)["']/i.exec(html || '');
    return m ? m[1] : '';
  }

  // 验证一个候选 URL 是不是真能播的 m3u8：HTTP 200 且正文含 #EXTM3U
  async function verifyMedia(url, referer) {
    var hdrs = { 'User-Agent': VERIFY_UA };
    if (referer) hdrs['Referer'] = referer;
    var r = await rexGet(url, hdrs, 12);
    if (r.status === 200 && isM3u8Text(r.text)) return { url: url, detail: 'm3u8 #EXTM3U ' + r.text.length + 'B' };
    return null;
  }

  // 候选 URL → 最终可播 m3u8（直链验证 / 二级页嗅探 player_aaaa / m3u8 正则 / iframe 一层）
  async function resolvePlayable(candidate, referer, depth) {
    depth = depth || 0;
    var cand = String(candidate || '').trim();
    if (!cand) return null;
    if (looksLikeMedia(cand)) {
      var ok = await verifyMedia(cand, referer);
      if (ok) return ok;
      if (/\.m3u8/i.test(cand)) return null;   // 直链 m3u8 都不行就不再当页面抓
    }
    if (depth > 1) return null;
    var pr = await rexGet(cand, { 'User-Agent': VERIFY_UA, 'Referer': referer || originOf(cand) + '/' }, 12);
    if (pr.status !== 200 || !pr.text) return null;
    var cands = extractPlayCandidates(pr.text);
    for (var i = 0; i < cands.length; i++) {
      var u = cands[i];
      if (!/^https?:/.test(u)) u = joinUrl(cand, u);
      var v = await verifyMedia(u, referer || originOf(cand) + '/');
      if (v) return v;
    }
    var ifr = extractIframe(pr.text);
    if (ifr) {
      var ifrAbs = /^https?:/.test(ifr) ? ifr : joinUrl(cand, ifr);
      return await resolvePlayable(ifrAbs, referer, depth + 1);
    }
    return null;
  }

  // ---- 8) 主流程：keyword → 匹配 → detail → play → 验证 ----
  async function resolve(keyword, episode, deadline) {
    var st = await ensure();
    var cands = await searchAll(keyword);
    var matches = pickMatches(cands, keyword);
    if (!matches.length) return { keyword: keyword, matches: 0, resources: [] };
    var picked = [], seen = {};
    for (var i = 0; i < matches.length && picked.length < 2; i++) {
      var m = matches[i];
      if (seen[m.ruleIdx]) continue;
      seen[m.ruleIdx] = 1; picked.push(m);
    }
    // 1) 每条规则：detail → 目标分集 → 每线路 play() 得到候选地址
    var raws = [];   // {ruleIdx, ruleTitle, line, epTitle, url, vodName, referer}
    for (var pi = 0; pi < picked.length; pi++) {
      var c = picked[pi];
      if (deadline && Date.now() > deadline) break;
      try {
        var d = await st.srcs[c.ruleIdx].detail(c.vod.vod_id);
        var v = (d && d.list && d.list[0]) || {};
        var lines = parsePlayLines(v);
        for (var li = 0; li < lines.length; li++) {
          var line = lines[li];
          if (!line.eps.length) continue;
          var epIdx = 0;
          if (episode > 0) epIdx = Math.min(episode - 1, line.eps.length - 1);
          var ep = line.eps[epIdx];
          var pl = null;
          try { pl = await st.srcs[c.ruleIdx].play(line.name, ep.url, []); } catch (e) { pl = null; }
          var urls = [];
          if (pl && pl.urls && pl.urls.length >= 2) {
            for (var u = 0; u + 1 < pl.urls.length; u += 2) urls.push({ name: pl.urls[u] || line.name, url: String(pl.urls[u + 1]) });
          } else if (pl && pl.url) {
            urls.push({ name: line.name, url: String(pl.url) });
          } else {
            urls.push({ name: line.name, url: String(ep.url) });
          }
          for (var k = 0; k < urls.length; k++) {
            raws.push({ ruleIdx: c.ruleIdx, ruleTitle: c.ruleTitle, line: urls[k].name, epTitle: ep.title, vodName: String(v.vod_name || keyword), url: urls[k].url, referer: (__REX_RULES[c.ruleIdx].host || originOf(urls[k].url) + '/') + '/' });
          }
        }
      } catch (e) {
        try { console.log('[drpy3] detail fail #' + c.ruleIdx + ': ' + String(e && e.message || e).slice(0, 140)); } catch (_) {}
      }
    }
    // 2) 逐个候选：解析 + 验证（去重 url）
    var resources = [], tried = {}, nVerify = 0;
    for (var ri = 0; ri < raws.length; ri++) {
      var raw = raws[ri];
      if (tried[raw.url]) continue;
      tried[raw.url] = 1;
      if (deadline && Date.now() > deadline) break;
      nVerify++;
      var vres = null;
      try { vres = await resolvePlayable(raw.url, raw.referer, 0); } catch (e) { vres = null; }
      try { console.log('[proto] verify ' + raw.ruleTitle + ' · ' + raw.line + ' : ' + (vres ? 'OK ' + vres.detail : '✗ 不是可播 m3u8') + ' (' + String(raw.url).slice(0, 100) + ')'); } catch (_) {}
      if (!vres) continue;
      if (resources.some(function (x) { return x.url === vres.url; })) continue;
      resources.push({ name: raw.ruleTitle + ' · ' + raw.line, url: vres.url, description: raw.vodName + ' · ' + raw.epTitle, playerType: 'system' });
      if (resources.length >= 4) break;
    }
    return { keyword: keyword, matches: matches.length, resources: resources, candidates: raws.length };
  }

  return { ensure: ensure, searchAll: searchAll, pickMatches: pickMatches, parsePlayLines: parsePlayLines, resolve: resolve, resolvePlayable: resolvePlayable, verifyMedia: verifyMedia, extractPlayCandidates: extractPlayCandidates, norm: norm };
})();

/* ================================ Rex 入口 ================================ */
var WidgetMetadata = {
  id: 'rex.drpy3.proto',
  title: 'drpy3 引擎原型（映匣源）',
  version: '0.3.0',
  requiredVersion: '0.0.1',
  description: 'drpy3 原型 v0.3.0：内嵌 3 条源（360zy、huyazy、227 条扫描里唯一通过的「人人影视」）；loadResource=搜索→详情→播放→页面嗅探→m3u8 实测验证',
  author: 'RiverFlowsInUUU',
  modules: [
    { id: 'loadResource', title: '资源（drpy3）', functionName: 'loadResource', type: 'stream', params: [] },
    { id: 'probe', title: '引擎自检', functionName: 'probeEngine', params: [{ name: 'keyword', title: '测试片名', type: 'input', value: '庆余年' }] }
  ],
  search: {
    id: 'search', title: '搜索（drpy3）', functionName: 'search',
    params: [{ name: 'keyword', title: '关键词', type: 'input', value: '庆余年' }, { name: 'page', title: '页码', type: 'page' }]
  }
};

async function probeEngine(params) {
  var kw = String((params && params.keyword) || '庆余年');
  var t0 = Date.now();
  var out = [];
  var st = await __drpyCtl.ensure();
  out.push(['engine.version', REXDRPY3.VERSION || '?']);
  out.push(['engine.errors', JSON.stringify(st.errors)]);
  try { out.push(['engine.capabilities', JSON.stringify(st.rt.capabilities)]); } catch (e) { out.push(['engine.capabilities', 'ERR ' + e]); }
  out.push(['rules', __REX_RULES.map(function (r) { return r.title; }).join(' | ')]);
  out.push(['env.TextEncoder', typeof TextEncoder]);
  out.push(['env.URL', typeof URL]);
  out.push(['env.setTimeout', typeof setTimeout]);
  var cands = await __drpyCtl.searchAll(kw);
  out.push(['search.total', cands.length + ' (' + (Date.now() - t0) + 'ms)']);
  try {
    var rs = await __drpyCtl.resolve(kw, 1, Date.now() + 45000);
    out.push(['resolve.verified', rs.resources.length + ' / 候选 ' + (rs.candidates || 0) + ' (' + (Date.now() - t0) + 'ms)']);
    for (var i = 0; i < Math.min(6, rs.resources.length); i++) out.push(['resource#' + i, rs.resources[i].name + ' → ' + String(rs.resources[i].url).slice(0, 130)]);
  } catch (e) { out.push(['resolve', 'ERR ' + String(e && e.message || e)]); }
  for (var j = 0; j < out.length; j++) console.log('[proto] ' + out[j][0] + ' = ' + out[j][1]);
  return out.map(function (kv, idx) {
    return { id: 'proto:' + idx, type: 'url', link: 'proto:' + idx, title: kv[0], subtitle: String(kv[1]).slice(0, 100), description: String(kv[1]) };
  });
}

async function search(params) {
  var kw = String((params && params.keyword) || '');
  if (!kw) return [];
  var t0 = Date.now();
  var cands = await __drpyCtl.searchAll(kw);
  try { console.log('[proto] search "' + kw + '": ' + cands.length + ' 条, ' + (Date.now() - t0) + 'ms'); } catch (e) {}
  var seen = {}, out = [];
  for (var i = 0; i < cands.length; i++) {
    var c = cands[i], v = c.vod || {};
    var key = __drpyCtl.norm(v.vod_name) + '|' + (v.vod_year || '');
    if (seen[key]) continue; seen[key] = 1;
    out.push({
      id: 'drpy:' + c.ruleIdx + ':' + String(v.vod_id), type: 'url',
      link: 'drpy:' + c.ruleIdx + ':' + encodeURIComponent(String(v.vod_id)),
      title: String(v.vod_name || ''),
      subtitle: (v.vod_remarks || '') + ' · ' + c.ruleTitle,
      description: String(v.vod_content || v.vod_blurb || '').slice(0, 200),
      coverUrl: v.vod_pic ? String(v.vod_pic) : ''
    });
  }
  return out.slice(0, 60);
}

async function loadDetail(link) {
  var m = /^drpy:(\d+):(.+)$/.exec(String(link || ''));
  if (!m) throw new Error('无法识别的详情链接: ' + link);
  var idx = Number(m[1]);
  var vodId = decodeURIComponent(m[2]);
  var st = await __drpyCtl.ensure();
  var src = st.srcs[idx];
  if (!src) throw new Error('规则未加载: ' + idx);
  var d = await src.detail(vodId);
  var v = (d && d.list && d.list[0]) || {};
  var lines = __drpyCtl.parsePlayLines(v);
  var episodes = [];
  for (var li = 0; li < lines.length; li++) {
    var line = lines[li];
    for (var ei = 0; ei < line.eps.length; ei++) {
      var ep = line.eps[ei];
      var item = { id: 'ep:' + li + ':' + ei, type: 'url', title: line.name + ' · ' + ep.title, episode: ei + 1 };
      if (/\.m3u8(\?|#|$)/i.test(ep.url) || /\.mp4(\?|#|$)/i.test(ep.url)) item.videoUrl = String(ep.url);
      episodes.push(item);
    }
  }
  return {
    id: String(link), type: 'url', link: String(link),
    title: String(v.vod_name || vodId),
    description: String(v.vod_content || v.vod_blurb || ''),
    coverUrl: v.vod_pic ? String(v.vod_pic) : '',
    episodeItems: episodes.slice(0, 80)
  };
}

async function loadResource(params) {
  var p = params || {};
  var keyword = String(p.seriesName || p.title || p.episodeName || '');
  if (!keyword) return [];
  var t0 = Date.now();
  var episode = Number(p.episode) || 0;
  try { console.log('[proto] loadResource keyword=' + keyword + ' type=' + (p.type || '') + ' season=' + (p.season || '') + ' episode=' + (p.episode || '')); } catch (e) {}
  try {
    var rs = await __drpyCtl.resolve(keyword, episode, t0 + 45000);
    try { console.log('[proto] loadResource → ' + rs.resources.length + ' 条已验证线路 (候选 ' + (rs.candidates || 0) + '), ' + (Date.now() - t0) + 'ms'); } catch (e) {}
    return rs.resources;
  } catch (e) {
    try { console.log('[proto] loadResource ERR ' + String(e && e.message || e)); } catch (_) {}
    return [];
  }
}
