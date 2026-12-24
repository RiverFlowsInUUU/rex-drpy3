// Rex 沙箱探针 · 放到 modules.rexnow.app 测试页跑（入口「沙箱探针」）
// 目的：确认 Rex 模块脚本环境能不能 eval / new Function / AsyncFunction、WebAssembly、TextEncoder、URL，
//       以及连续多个 HTTP 请求总共能跑多久。
var WidgetMetadata = {
  id: "rex.probe.sandbox",
  title: "Rex 沙箱探针",
  version: "1.0.0",
  requiredVersion: "0.0.1",
  description: "测模块脚本环境：eval / AsyncFunction / WebAssembly / TextEncoder / 连续 HTTP 耗时",
  author: "RiverFlowsInUUU",
  modules: [
    {
      id: "probe",
      title: "沙箱探针",
      functionName: "runProbe",
      params: [
        { name: "url", title: "请求地址", type: "input", value: "https://www.baidu.com/" },
        { name: "count", title: "连续请求次数", type: "input", value: "3" },
        { name: "concurrent", title: "并发请求数", type: "input", value: "3" }
      ]
    }
  ]
};

function safe(fn) {
  try { return fn(); } catch (e) { return "ERR: " + String(e && e.message || e).slice(0, 120); }
}
function safeAsync(fn) {
  return Promise.resolve().then(fn).catch(function (e) { return "ERR: " + String(e && e.message || e).slice(0, 120); });
}

async function runProbe(params) {
  var url = (params.url || "https://www.baidu.com/").trim();
  var count = Math.max(1, Math.min(20, Number(params.count) || 3));
  var conc = Math.max(1, Math.min(10, Number(params.concurrent) || 3));
  var out = [];

  // ---- A. 语言特性 ----
  out.push(["js.eval", safe(function () { return eval("6*7"); })]);
  out.push(["js.indirectEval", safe(function () { var e = eval; return e("1+2"); })]);
  out.push(["js.newFunction", safe(function () { return new Function("a", "b", "return a+b")(2, 3); })]);
  out.push(["js.AsyncFunction", await safeAsync(async function () {
    var AF = Object.getPrototypeOf(async function () {}).constructor;
    return await new AF("return await Promise.resolve(42)")();
  })]);
  out.push(["js.withStatement", safe(function () { return new Function("o", "with(o){ return x }")({ x: 7 }); })]);
  out.push(["js.WebAssembly", safe(function () { return typeof WebAssembly; })]);
  out.push(["js.wasmModule", await safeAsync(async function () {
    if (typeof WebAssembly === "undefined" || !WebAssembly.Module) return "no WebAssembly";
    var m = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    return "ok exports=" + (WebAssembly.Module.exports(m) || []).length;
  })]);

  // ---- B. 环境对象 ----
  var names = ["TextEncoder", "TextDecoder", "URL", "URLSearchParams", "setTimeout", "setInterval",
    "queueMicrotask", "atob", "btoa", "structuredClone", "fetch", "require", "process", "Buffer",
    "console", "globalThis", "Promise", "Intl"];
  for (var i = 0; i < names.length; i++) {
    (function (n) { out.push(["env." + n, safe(function () { return typeof (globalThis[n]); })]); })(names[i]);
  }
  out.push(["env.console.log", safe(function () { return typeof console.log; })]);
  out.push(["env.console.info", safe(function () { return typeof console.info; })]);
  out.push(["env.console.warn", safe(function () { return typeof console.warn; })]);
  out.push(["env.console.error", safe(function () { return typeof console.error; })]);

  // ---- C. Widget 面 ----
  out.push(["widget.keys", safe(function () { return Object.keys(Widget).join(","); })]);
  out.push(["widget.storage", safe(function () {
    Widget.storage.set("probe_k", { v: 1 });
    var g = Widget.storage.get("probe_k");
    Widget.storage.remove("probe_k");
    return JSON.stringify(g);
  })]);
  out.push(["widget.sharedCache", safe(function () { return typeof Widget.sharedCache; })]);
  out.push(["widget.html.load", safe(function () {
    var $ = Widget.html.load("<div class='a'>hi</div>");
    return $(".a").text();
  })]);

  // ---- D. 连续 HTTP 耗时 ----
  var total = 0, okCount = 0, firstLen = -1, seqLog = [];
  for (var i = 0; i < count; i++) {
    var t0 = Date.now();
    try {
      var r = await Widget.http.request({ url: url, method: "GET", timeout: 20, decodable: false });
      var ms = Date.now() - t0; total += ms; okCount++;
      var body = r && r.data;
      var len = typeof body === "string" ? body.length : (body == null ? 0 : JSON.stringify(body).length);
      if (firstLen < 0) firstLen = len;
      seqLog.push("#" + (i + 1) + " " + ms + "ms " + (r && r.statusCode) + " len=" + len);
    } catch (e) {
      var ms2 = Date.now() - t0; total += ms2;
      seqLog.push("#" + (i + 1) + " " + ms2 + "ms ERR " + String(e && e.message || e).slice(0, 60));
    }
  }
  out.push(["http.sequential", seqLog.join(" | ")]);
  out.push(["http.sequential.totalMs", total + "ms, ok " + okCount + "/" + count + ", firstLen " + firstLen]);

  // ---- E. 并发 HTTP ----
  var tc = Date.now();
  var rs = await Promise.all(Array.apply(null, { length: conc }).map(function () {
    return Widget.http.request({ url: url, method: "GET", timeout: 20, decodable: false })
      .then(function (r) { return "ok " + (r && r.statusCode); })
      .catch(function (e) { return "ERR " + String(e && e.message || e).slice(0, 40); });
  }));
  out.push(["http.concurrent." + conc, (Date.now() - tc) + "ms  " + rs.join(" / ")]);

  // ---- F. 汇总 + 打印 ----
  var summary = {};
  for (var j = 0; j < out.length; j++) {
    summary[out[j][0]] = out[j][1];
    console.log("[probe] " + out[j][0] + " = " + out[j][1]);
  }
  console.log("[probe] SUMMARY " + JSON.stringify(summary));

  // 返回成卡片，方便在「返回数据」里直接看
  return out.map(function (kv, idx) {
    return {
      id: "probe:" + idx,
      type: "url",
      link: "probe:" + idx,
      title: kv[0],
      subtitle: String(kv[1]).slice(0, 100),
      description: String(kv[1])
    };
  });
}

async function loadDetail(link) {
  return { id: link || "probe", type: "url", link: link, title: String(link), description: "" };
}
