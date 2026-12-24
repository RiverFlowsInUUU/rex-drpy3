# rex-drpy3 — 把 drpy3（TVBox 源引擎）塞进单个 Rex 资源模块的可行性原型

2026-12-24 · 只读调研 + 本地实测产物 · 未接任何桥接服务器

## 这个仓库有两个文件

| 文件 | 用途 |
|---|---|
| `probe/rex-sandbox-probe.js` | **Rex 沙箱探针**（5.9 KB，纯探测）。确认 Rex 模块脚本环境能不能 eval / new Function / AsyncFunction、WebAssembly / TextEncoder，以及连续 HTTP 的时间预算 |
| `proto/rex-drpy3.js` | **drpy3 原型模块**（817 KB，单文件）：内嵌 drpy3 引擎 + 2 条映匣源规则（1 条声明式 + 1 条 js: 片段 await 改写），对外提供 搜索 / 详情 / loadResource |

## 怎么在 Rex 测试页跑

打开 <https://modules.rexnow.app>（模块测试），把下面任一 **raw 链接** 从「从链接导入」加进去（或直接把文件拖进去）：

- 探针：`https://raw.githubusercontent.com/RiverFlowsInUUU/rex-drpy3/main/probe/rex-sandbox-probe.js`
- 原型：`https://raw.githubusercontent.com/RiverFlowsInUUU/rex-drpy3/main/proto/rex-drpy3.js`

（进 Rex App 里用：设置 → 模块 → 添加模块，填同样的链接。**先跑探针，再跑原型。**）

## 探针怎么判断「通过」

选入口「沙箱探针」，看「请求与日志」里 `[probe] ...` 行（也可以看「返回数据」里的卡片，每条标题就是指标名）：

| 指标 | 期望 | 含义 |
|---|---|---|
| `js.eval` | `42` | eval 可用 |
| `js.newFunction` | `5` | new Function 可用（drpy3 装载 drpy2 规则靠它） |
| `js.AsyncFunction` | `42` | async 函数构造器可用（drpy3 的 js: 片段靠它） |
| `js.withStatement` | `7` | with 语句可用（drpy3 片段作用域） |
| `js.WebAssembly` / `js.wasmModule` | `object` / `ok exports=0` | 原生 wasm（可选，加密源用得到） |
| `env.TextEncoder` / `env.URL` / `env.setTimeout` | 可能 `undefined`（正常，原型里自带兜底） | 有没有 Web API |
| `http.sequential` | 每行 `#n XXms 200 len=...` | 连续请求逐条耗时 |
| `http.sequential.totalMs` | 记录总耗时 | 用来估「模块能跑多久」 |
| `http.concurrent.3` | 有耗时 + ok | 并发是否可行 |

**go / no-go 只看前四项**：`js.eval`、`js.newFunction`、`js.AsyncFunction`、`js.withStatement` 只要有一项是 `ERR: ...`，drpy3 这条路线在当前 Rex 引擎上就跑不起来。

（另：官方静态校验脚本规定模块源码 **不能超过 1 MiB**，我们 817 KB，在限内但已接近。）

## 原型模块怎么判断「通过」

测试页左栏会出现三个入口：

1. **引擎自检（probeEngine，参数 keyword=庆余年）**
   - 期望日志：`engine.errors = []`、`engine.capabilities` 里 req/pdfh/pdfa/pd/pdfl/joinUrl 都是 `host`、`search.total` ≥ 20、`resolve.resources` ≥ 2
2. **搜索（search，keyword=庆余年）**
   - 期望：「返回数据」≈ 24 条卡片（庆余年 第二季 / 第一季 特别版 …），来源标注 `jszyapi直连` / `量子资源`
3. **资源（loadResource，进 App 时由 Rex 调用；参数 seriesName=庆余年, type=tv, episode=1）**
   - 期望：≥ 2 条线路，例如 `jszyapi直连 · jsyun`、`jszyapi直连 · jsm3u8`、`量子资源 · liangzi`、`量子资源 · lzm3u8`
   - 真机：在 Rex 里放一条能播的 m3u8 即算通过

### 本地（官方 node runner）实测成绩（2026-12-24）

用官方 skill 的 `validate.mjs` + `run-module.mjs --mode live` 跑的（这是 Node vm 上下文，**不等于真机 JSC**）：

- `validate.mjs` → `issues: []`
- search(庆余年) → 24 条，约 2.6 s（2 个请求）
- loadDetail("drpy:0:56056") → 庆余年 第二季，72 个 episodeItem
- loadResource(庆余年, episode=1) → 4 条线路（jszyapi 2 条 + 量子资源 2 条），约 4.8–9 s

## 原型里塞了什么 / 怎么做的

- `src/` 是全部源码：`entry.mjs`（esbuild 入口）→ `build.mjs` 把 drpy3 的 `dist/drpy3.js`（含 peer 链 + core-lite 库包）打成 IIFE；`rex-htmlparser.js` 是 drpy3 的 jsoup 四件套，`cheerio.load` 换成 Rex 的 `Widget.html.load`；`assemble.mjs` 把 `glue.js` 拼到 bundle 后面并嵌 2 条规则。
- `glue.js`：HostEnv = `req → Widget.http.request`（毫秒→秒、3–40 s 限幅、GET data 拼 query、POST body、重定向、错误不抛返 {content:'',headers:{error}}）、`pdfh/pdfa/pd/pdfl` → Rex 内置 cheerio、`joinUrl` 自实现（沙箱没有 URL 全局，缺它会拼错图片地址）、`store → Widget.storage`、`log → console`。
- 全局补丁：`TextEncoder/TextDecoder/JSONPath/模板/muban` 从 drpy3 的 core-lite 库包挂到 globalThis（drpy3 宿主指南 §9 的要求）。
- **无 syncReq**：drpy2 规则默认走 load2x 的「同步 HTTP 桥」，沙箱没有同步 HTTP → 在 glue 里把 `src.is2x` 置 false，让 js: 片段走异步 `request`；因此这类规则的片段必须改写为 `await request(...)`（见 `src/rules/rule-199-await.js`，就是把 `request(` 改成 `await request(`）。
- 两条内嵌规则：`src/rules/rule-decl.js`（对 jszyapi 的 CMS 声明式 json: 一级/搜索 + 1 行通用二级片段）、`src/rules/rule-199-await.js`（映匣 yingxia-sources 里的「量子资源」规则，await 改写版）。

## 已知限制（写在前面）

- **没有真机验证**：本机是 Windows，没有 Rex App；本地只过了官方 Node runner。真机 JSC 行为以探针为准。
- 无本地代理/嗅探：需要 localProxy / sniff 的源在 Rex 里没有落点。
- 只覆盖 drpy（JS）规则；268 个 Python 源跑不了。
- 时间：一次 loadResource = 搜索 + 详情 + 播放，实测 4.8–9 s；模块整体时限未公开，需要真机看。
- drpy3 引擎按 hjdhnx/drpy3（MIT）2026-12-24 快照打包，升级引擎改 `src/build.mjs` 重新打包即可。
