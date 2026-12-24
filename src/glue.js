/* ============================================================================
 * Rex × drpy3 原型模块（glue 部分，紧跟在 esbuild 打出来的 REXDRPY3 bundle 后面）
 *   - HostEnv：req → Widget.http.request；pdfh/pdfa/pd/pdfl → Widget.html.load（Rex 内置 cheerio）；
 *              store → Widget.storage；log → console
 *   - 无 syncReq：drpy2 规则的 js: 片段必须已改写成 await（见 rules/rule-199-await.js）
 *   - 入参是 JS 对象；返回值按 Rex 模块协议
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
  function enc(v) { try { return encodeURIComponent(String(v)); } catch (e) { return ''; } }
  function dec(v) { try { return decodeURIComponent(String(v)); } catch (e) { return String(v); } }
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
      // timeout: drpy 毫秒 → Rex 秒（Rex 允许 3–40 秒）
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
      else reqOpts.decodable = false; // 让 data 保持文本（引擎自己 JSON.parse）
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
      version: '0.1.0',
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
        set: function (ns, k, v) {
          try { Widget.storage.set('drpy:' + ns + ':' + k, v); } catch (e) {}
          return v;
        },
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
        if (src && src.is2x) src.is2x = false;   // 关闭 load2x 的同步桥开关：js: 片段走异步 request（须已 await 化）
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

  // ---- 6) 对外：搜索 / 详情 / 播放 ----
  async function searchAll(keyword, deadline) {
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
            for (var k = 0; k < list.length; k++) {
              var v = list[k];
              out.push({ ruleIdx: idx, ruleTitle: __REX_RULES[idx].title, vod: v });
            }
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
  async function resolve(keyword, episode) {
    var st = await ensure();
    var cands = await searchAll(keyword, 0);
    var matches = pickMatches(cands, keyword);
    if (!matches.length) return { keyword: keyword, matches: 0, resources: [], lines: [] };
    // 取前 2 个匹配的规则来源（去重同 ruleIdx）
    var picked = [], seen = {};
    for (var i = 0; i < matches.length && picked.length < 2; i++) {
      var m = matches[i];
      if (seen[m.ruleIdx]) continue;
      seen[m.ruleIdx] = 1; picked.push(m);
    }
    var resources = [];
    for (var pi = 0; pi < picked.length; pi++) {
      var c = picked[pi];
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
          try {
            var pl = await st.srcs[c.ruleIdx].play(line.name, ep.url, []);
            if (pl && pl.urls && pl.urls.length >= 2) {
              for (var u = 0; u + 1 < pl.urls.length; u += 2) {
                resources.push({ name: c.ruleTitle + ' · ' + (pl.urls[u] || line.name), url: String(pl.urls[u + 1]), description: (v.vod_name || keyword) + ' · ' + ep.title, playerType: 'system' });
              }
            } else if (pl && pl.url) {
              resources.push({ name: c.ruleTitle + ' · ' + line.name, url: String(pl.url), description: (v.vod_name || keyword) + ' · ' + ep.title, playerType: 'system' });
            }
          } catch (e) { /* 单线路失败跳过 */ }
        }
      } catch (e) {
        try { console.log('[drpy3] detail fail #' + c.ruleIdx + ': ' + String(e && e.message || e).slice(0, 140)); } catch (_) {}
      }
    }
    return { keyword: keyword, matches: matches.length, resources: resources };
  }

  return {
    ensure: ensure,
    searchAll: searchAll,
    pickMatches: pickMatches,
    parsePlayLines: parsePlayLines,
    resolve: resolve,
    norm: norm
  };
})();

/* ================================ Rex 入口 ================================ */
var WidgetMetadata = {
  id: 'rex.drpy3.proto',
  title: 'drpy3 引擎原型（映匣源）',
  version: '0.1.0',
  requiredVersion: '0.0.1',
  description: '把 drpy3 引擎塞进单个 Rex 模块的可行性原型：内嵌 2 条映匣源规则（1 条声明式 + 1 条 js: await 改写）',
  author: 'RiverFlowsInUUU',
  modules: [
    {
      id: 'loadResource', title: '资源（drpy3）', functionName: 'loadResource', type: 'stream',
      params: []
    },
    {
      id: 'probe', title: '引擎自检', functionName: 'probeEngine',
      params: [{ name: 'keyword', title: '测试片名', type: 'input', value: '庆余年' }]
    }
  ],
  search: {
    id: 'search', title: '搜索（drpy3）', functionName: 'search',
    params: [{ name: 'keyword', title: '关键词', type: 'input', value: '庆余年' },
             { name: 'page', title: '页码', type: 'page' }]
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
  out.push(['env.TextEncoder', typeof TextEncoder] );
  out.push(['env.TextDecoder', typeof TextDecoder] );
  out.push(['env.URL', typeof URL] );
  out.push(['env.setTimeout', typeof setTimeout] );
  var cands = await __drpyCtl.searchAll(kw, 0);
  out.push(['search.total', cands.length + ' (' + (Date.now() - t0) + 'ms)']);
  try {
    var rs = await __drpyCtl.resolve(kw, 1);
    out.push(['resolve.resources', rs.resources.length + ' (' + (Date.now() - t0) + 'ms)']);
    for (var i = 0; i < Math.min(5, rs.resources.length); i++) out.push(['resource#' + i, rs.resources[i].name + ' → ' + String(rs.resources[i].url).slice(0, 120)]);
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
  var cands = await __drpyCtl.searchAll(kw, 0);
  try { console.log('[proto] search "' + kw + '": ' + cands.length + ' 条, ' + (Date.now() - t0) + 'ms'); } catch (e) {}
  // 同片名去重（优先精确）
  var seen = {}, out = [];
  for (var i = 0; i < cands.length; i++) {
    var c = cands[i], v = c.vod || {};
    var key = __drpyCtl.norm(v.vod_name) + '|' + (v.vod_year || '');
    if (seen[key]) continue; seen[key] = 1;
    out.push({
      id: 'drpy:' + c.ruleIdx + ':' + String(v.vod_id),
      type: 'url',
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
      episodes.push({ id: 'ep:' + li + ':' + ei, type: 'url', title: line.name + ' · ' + ep.title, episode: ei + 1, videoUrl: String(ep.url) });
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
    var rs = await __drpyCtl.resolve(keyword, episode);
    try { console.log('[proto] loadResource → ' + rs.resources.length + ' 条线路, ' + (Date.now() - t0) + 'ms'); } catch (e) {}
    return rs.resources;
  } catch (e) {
    try { console.log('[proto] loadResource ERR ' + String(e && e.message || e)); } catch (_) {}
    return [];
  }
}
