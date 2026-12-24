# rex-drpy3 — 把 drpy3（TVBox 源引擎）塞进单个 Rex 资源模块的可行性原型

2026-12-24 · 只读调研 + 本地实测产物 · 未接任何桥接服务器

## 这仓库里有什么

| 文件 | 用途 |
|---|---|
| `probe/rex-sandbox-probe.js` | **Rex 沙箱探针**（5.9 KB，纯探测）。确认 Rex 模块脚本环境能不能 eval / new Function / AsyncFunction、WebAssembly / TextEncoder，以及连续 HTTP 的时间预算 |
| `proto/rex-drpy3.js` | **drpy3 原型模块 v0.2.0**（821 KB，单文件）：内嵌 drpy3 引擎 + 2 条映匣风格规则；`loadResource` 会 **搜索 → 详情 → 播放解析 → 页面嗅探 → m3u8 实测验证**，只返回能播的线路 |

## 怎么在 Rex 测试页跑

打开 <https://modules.rexnow.app>（模块测试），把下面任一 **raw 链接** 从「从链接导入」加进去（或直接把文件拖进去）：

- 探针：`https://raw.githubusercontent.com/RiverFlowsInUUU/rex-drpy3/main/probe/rex-sandbox-probe.js`
- 原型：`https://raw.githubusercontent.com/RiverFlowsInUUU/rex-drpy3/main/proto/rex-drpy3.js`

（进 Rex App 里用：设置 → 模块 → 添加模块，填同样的链接。**先跑探针，再跑原型。**）

## 探针怎么判断「通过」

选入口「沙箱探针」，看「请求与日志」里 `[probe] ...` 行：

| 指标 | 期望 | 含义 |
|---|---|---|
| `js.eval` | `42` | eval 可用 |
| `js.newFunction` | `5` | new Function 可用（drpy3 装载 drpy2 规则靠它） |
| `js.AsyncFunction` | `42` | async 函数构造器可用（drpy3 的 js: 片段靠它） |
| `js.withStatement` | `7` | with 语句可用（drpy3 片段作用域） |
| `js.WebAssembly` / `js.wasmModule` | `object` / `ok exports=0` | 原生 wasm（可选） |
| `env.TextEncoder` / `env.URL` / `env.setTimeout` | 可能 `undefined`（正常，原型自带兜底） | 有没有 Web API |
| `http.sequential` / `http.sequential.totalMs` | 每行耗时 + 总耗时 | 连续请求耗时 / 模块时间预算参考 |
| `http.concurrent.3` | 有耗时 + ok | 并发是否可行 |

**go / no-go 只看前四项**：有一项是 `ERR: ...` 这条路线在当前 Rex 引擎上就跑不起来。
（官方静态校验脚本规定模块源码不能超过 1 MiB，原型 821 KB，在限内。）

## 原型 v0.2.0 怎么判断「通过」

入口有三个：

1. **引擎自检（probeEngine，keyword=庆余年）**
   - `engine.errors = []`；capabilities 里 req/pdfh/pdfa/pd/pdfl/joinUrl 都是 `host`
   - `search.total` ≥ 10；`resolve.verified` ≥ 2
2. **搜索（search，keyword=庆余年）** → 约 20 条卡片
3. **资源（loadResource，seriesName=庆余年, type=tv, episode=1）** → 返回 2–3 条**已实测可播**的 m3u8，例如：
   - `360zy直连 · 360zy` → `https://vod2.maowushi.com/20240516/zN7aNzzK/index.m3u8`
   - `huyazy(js片段) · hym3u8` → `https://1080p.huyall.com/play/6dBlmVNa/index.m3u8`
   - `huyazy(js片段) · hyyun` → `https://hd.kuktxu.com/play/6dBlmVNa/index.m3u8`
   - 日志里每条候选都有 `[proto] verify ... : OK m3u8 #EXTM3U <字节数>`；**不是可播 m3u8 的候选会显示 ✗ 并被丢掉**

### 本地（官方 node runner）实测成绩（2026-12-24，v0.2.0）

`validate.mjs` → `issues: []`；`run-module.mjs --mode live`：

- search(庆余年) → 24 条，约 2.6 s
- loadDetail(drpy:1:56849) → 庆余年 第二季，72 个 episodeItem（36 个带 m3u8 videoUrl）
- loadResource(庆余年, episode=1) → **3 条已验证线路，约 6.4–8.6 s**（另用 curl 独立复验：3 条都 200 + `#EXTM3U`）
- loadResource(三体, episode=1) → 3 条已验证线路，约 12.5 s
- probeEngine → engine.errors=[] / search.total=19 / resolve.verified=3

## v0.2.0 改了什么

- **播放解析 + 验证**（`loadResource` 新流程）：
  1. `search` → 片名匹配（前 2 条规则）
  2. `detail(vod_id)` → 取目标分集的各条线路 URL → 逐条 `play(flag, url)`
  3. 候选地址 → `resolvePlayable`：
     - 直链（`.m3u8` / `.mp4`）→ 发 GET 实测：**HTTP 200 且正文含 `#EXTM3U`** 才算可播
     - 非直链（播放页 / 分享页）→ GET 页面 → 挖 `player_aaaa`（苹果CMS 标准变量，支持 encrypt 0/1/2）→ 裸 `m3u8` URL 正则 → `"url":"...m3u8..."` → 逐条实测；还有 `<iframe src>` 就递归一层
  4. 只把验证通过的地址返回；**验证失败的一律不返回**（日志里能看到 ✗）
- **换了 2 条内嵌规则**（原来的 jszyapi / 量子资源 199 在本地网络已不可播，见下）：
  - `rules/rule-decl.js`：`360zy.com`（苹果CMS）声明式 `json:` 一级/搜索 + 1 行通用二级片段 → 播放地址是**直链 m3u8**
  - `rules/rule-js.js`：`huyazy.com`，一级/二级/搜索全是 `js:` 片段（`await request(input)`）→ 二级给出 2 条线路（一条 /play 页、一条直链）
  - `rules/rule-199-await.js` 留在仓库作参考，但**不再内嵌**：量子资源 199 的播放地址是 `v.cdnlz28.com/share/...`（404）和 `v.cdnlz28.com/.../index.m3u8`（404）；jszyapi 的播放域名 `vv.jisuzyv.com` 从本地 TLS 直接断开（WAF 444）。这两个站点不可播，验证层会把它们全部过滤掉。
- `loadDetail` 的 episodeItems：只有本身就是 m3u8/mp4 的线路才带 `videoUrl`，页面型线路不带给（交给 loadResource 解析）

## 原型里塞了什么 / 怎么做的

- `src/` 全部源码：`entry.mjs`（esbuild 入口）→ `build.mjs` 把 drpy3 的 `dist/drpy3.js`（含 peer 链 + core-lite 库包）打成 IIFE；`rex-htmlparser.js` 是 drpy3 的 jsoup 四件套，`cheerio.load` 换成 Rex 的 `Widget.html.load`；`assemble.mjs` 把 `glue.js` 拼到 bundle 后面并嵌规则。
- `glue.js`：HostEnv = `req → Widget.http.request`（毫秒→秒、3–40 s 限幅、GET data 拼 query、POST body、重定向、错误不抛返 {content:'',headers:{error}}）、`pdfh/pdfa/pd/pdfl` → Rex 内置 cheerio、`joinUrl` 自实现（沙箱没有 URL 全局）、`store → Widget.storage`、`log → console`。
- 全局补丁：`TextEncoder/TextDecoder/JSONPath/模板/muban` 从 drpy3 的 core-lite 库包挂到 globalThis。
- **无 syncReq**：drpy2 规则默认走 load2x 的「同步 HTTP 桥」→ 在 glue 里把 `src.is2x` 置 false，让 js: 片段走异步 `request`；因此这类规则片段必须写成 `await request(...)`。

## 已知限制

- **没有真机验证**（本机 Windows 无 Rex App）；本地只过了官方 Node runner + curl 复验。真机以探针为准。
- 无本地代理 / 嗅探：需要 localProxy / sniff 的源在 Rex 里没有落点。
- 只覆盖 drpy（JS）规则；268 个 Python 源跑不了。
- 时间：一次 loadResource ≈ 5–13 s（搜索 2 条规则 + detail + 验证）。
- drpy3 引擎按 hjdhnx/drpy3（MIT）2026-12-24 快照打包；升级引擎改 `src/build.mjs` 重新打包。

## v0.3.0 — 227 条 drpy 规则批量实测（2026-12-24）

用 drpy3 引擎 + await 改写 + resolvePlayable（页面嗅探 + #EXTM3U 实测）把 227 条映匣 drpy 规则逐条跑了一遍（init → 分类 → 搜索 → 详情 → 播放验证），另补了 drpy2 兼容全局（HOST / rule / rule_fetch_params / MY_CATE / cateObj / searchObj / getItem…）。

结果：**227 条里死/失效 226 条，1 条通过（360.js「人人影视」 https://www.rttks.com）**。

| 结果 | 条数 | 说明 |
|---|---|---|
| 通过（搜索有结果→详情→至少 1 条 #EXTM3U 验过） | 1 | 360.js 人人影视（muban 模板规则，已改写成 await 版内嵌） |
| 到详情但播放验证失败（verify_fail） | 12 | 多为音频源（m4a/mp3，不是 m3u8）或播放页/链接已死 |
| detail 失败 | 9 | 选择器/片段不兼容或页面改版 |
| 无条目（home/cat 空或搜索空） | 160 | 多数站点已改版 / 返回 HTML / JSON 解析失败 |
| 超时 / 其他 | 9+4+1 | |

环境修复后（补全局后）报错从「HOST/MY_CATE/rule_fetch_params is not defined」转为「响应体不是合法 JSON / Unexpected token <」，说明失分主要来自源站本身失效，不是适配缺全局。

v0.3.0 内嵌的 3 条源：360zy直连、huyazy(js片段)、人人影视（360.js await 版）= v0.2 的 2 条 + 这次扫描唯一通过的 1 条。


---

## 多源池（v0.3.0，2026-12-24 晚）— `pool/rex-drpy3-pool.js`

- raw：`https://raw.githubusercontent.com/RiverFlowsInUUU/rex-drpy3/main/pool/rex-drpy3-pool.js`（833 KB，1 MiB 限内）
- 引擎：和原型同一个 drpy3 bundle + 同一套 glue；**验证改成并行**（候选最多 8 个并发验证，验证超时 6 s），整体 8–9 s 出结果（之前串行 14–28 s）。
- 内嵌 4 条实测可用的源：
  | 源 | 类型 | 说明 |
  |---|---|---|
  | 360zy直连 | 苹果CMS 声明式 | 直链 m3u8 |
  | huyazy(js片段) | 苹果CMS + js: 片段 | 二级给 /play 页 + 直链 m3u8 |
  | 人人影视(360)（映匣规则 360.js，await 改写） | 模板型 drpy 规则 | 46 集，多线路 m3u8 |
  | 听书·bookan（映匣规则 322.js） | drpy 规则 | 有声书 m4a |
- 入口同原型：`search`（搜索）、`loadResource`（stream，搜索→详情→播放→并发验证）、`probeEngine`（自检）。
- 本地实测（官方 node runner，live）：search 庆余年 11 条 / 2.4 s；search 三体 18 条 / 3.2 s；loadResource 庆余年 ep1 → **4 条已验证线路 / 8.3 s**（人人影视 极速②③④ + huyazy hyyun）。

### 227 条映匣 drpy 规则批量实测结果（2026-12-24）

做法：drpy3 引擎（async 宿主、无 syncReq）+ 自动把 `request(`/`fetch(`/`post(` 改成 `(await …)` + 每个候选地址实测 HTTP 200 且正文含 `#EXTM3U`（或 video/audio 直链）。
口径：init → home（分类）→ category → search（庆余年/三体/斗罗大陆）→ detail → play → 实测验证。

| 结果 | 条数 |
|---|---|
| **通过（拿到已实测可播地址）** | **5**（314/397 重复 → 去重 4）+ 360.js 单独补测通过 = **共 5 条不同的** |
| verify_fail（拿到候选地址但实测不通过） | 12 |
| no_eps / detail_fail / play_nourl / timeout / fatal | 5 / 7 / 1 / 9 / 1 |
| no_items（首页有分类但分类无内容） | 82 |
| empty（init 后啥也没拿到） | 79 |
| err（解析报错：JSON 不合法、rule_fetch_params 未定义、片段语法错等） | 31 |

- 通过明细：360.js 人人影视（影视，m3u8）；322.js 听书·bookan（听书，m4a）；314/397.js A8音乐（mp4，互重）；319.js 蜻蜓FM（mp3，直播电台）；329.js 黑猫（网易 flv）。
- 其中**能被片名搜索命中的只有 360.js 和 322.js**（其余 3 条只能按分类浏览），所以池子里只放了这 2 条 + 2 条 CMS 直连规则。
- 剩下的 12 条 verify_fail 中大多数要「嗅探/需要 Referer 或动态 key」或者候选本身是死的（例：199 量子资源 share 页 404）。
- 结论：映匣这两份订阅（xinyi-box / gao）里的 drpy 规则已经大面积失效（≈97% 过不了全链路实测），**真能用的就这 5 条**。

## 全量规则池 v0.4.0（2026-12-24 晚）— `all/rex-drpy3-all-1.js` + `all/rex-drpy3-all-2.js`

- 把 **228 条映匣 drpy 规则**（227 条扫描集合 + 360.js）+ 360zy直连 + huyazy(js片段) = **230 条全量**装进模块，**不做前置筛断**（能不能播由搜索/验证环节现场决定）。
- 规则文本 gzip+base64 内嵌，运行时用 drpy3 core-lite 里的 pako 解压；按官方 1 MiB 静态校验上限自动切成 2 个模块：
  - `all/rex-drpy3-all-1.js` — 103 条 · 1,032,172 字节
  - `all/rex-drpy3-all-2.js` — 127 条 · 1,030,732 字节
- 两个模块源码都在 1 MiB（1,048,576 字符）以内；`validate.mjs` issues: []。
- 本地 runner 实测（live）：chunk1 search「庆余年」→ 21 条 / 5.1 s（59 个请求）；chunk2 → 14 条 / 5.1 s；chunk1 loadResource → 候选 2 条都验不过（量子资源的 share/m3u8 死链）→ 0 条（不挑源，能不能播由验证环节决定）。
- 入口同原型：`search` / `loadDetail` / `loadResource` / `probeEngine`。

### v0.4.1 修「loadResource 一条线路都没有」

- 原因：`resolve` 只取「片名匹配得分前 2 条规则」去详情/播放；前 2 条恰好是死源（360影视 / 量子资源）时，就一条线路都出不来。
- 修：改为 **放宽到前 8 条匹配规则并发**（每规则取 3 条线路、最多 16 个候选并发验证），验证通过就收；同时把已知能用的规则**分散**到两个包里（包1 含 人人影视 / 360zy直连；包2 含 huyazy / 听书 等）。
- 本地 runner live 实测（庆余年 ep1）：包1 → 2 条已验证线路（人人影视 道长在线 → play.modujx13.com…m3u8、360zy直连 → vod2.maowushi.com…m3u8）11.3 s；包2 → 2 条（huyazy hyyun / hym3u8）8.4 s。

### v0.4.2 修「搜索只剩 2 个源」（drpy3 片段作用域缺 drpy2 老全局）

- 根因：drpy3 的 `js:` 片段作用域（`with(scope)`）没有 drpy2 的老全局名——`HOST`、`MY_CATE`、`cateObj`、`searchObj`、`rule_fetch_params`、`getItem/setItem/clearItem`、`RKEY`、`RULE_CK`、`buildUrl/buildQueryString`、`rule`。扫描时这些名字挂在 globalThis 上所以能出结果；模块里 103 条规则并发共用一个 runtime，不能用全局（会串台），于是 52 条规则直接报 `HOST is not defined`，只剩 2 条声明式源能搜。
- 修法（改 drpy3 源码，重新 build）：`src/drpy3/rules/jsFragment.js` 的 scope 里按**每次调用**注入上述老名字（HOST=rule.host、MY_CATE=tid、cateObj={tid,pg}、searchObj={wd,quick,pg}、rule_fetch_params=fetch_params=ctx.fetchParams、getItem/setItem→ctx.store、RULE_CK='cookie'、buildUrl…）；`context.js` 加 `tid/quick` 字段、`lifecycle.js` 的 category 把 `tid` 传进 ctx。drpy3 自测 80/81 通过（唯一 fail 是 qjs-bundle 预构建的可选测试，与本次改动无关）。
- 另外：`resolve` 的规则挑选从「前 8 条」改成「前 12 条 + 优先用上次产出过可播线路的规则」（记在 Widget.storage 的 `drpy_good_rules`）；`RULE_CK` 也补进 scope。
- 本地 runner live 实测（庆余年 ep1）：包1 → 2 条已验证线路（人人影视·道长在线、360zy直连）9.6 s；包2 → 2 条（huyazy hyyun/hym3u8）10.2 s。
- 本地再扫 228 条搜索（无 globalThis 注入，直接走修好的 scope）：**12 条能出搜索结果**（199 量子资源 18、360 人人影视 12、332/333 爱看机器人 10、390 8、261 4、273 3、270 1、398 1、315 1、188 1、322 1）。其余 139 条「静默 0」里：58 条本来就没配搜索（`搜索:''` / searchable:0）、46 条本机网络失败（fetch failed/超时）、12 条 404、5 条页面含关键词但选择器解析失败、13 条 200 但页面无关键词、5 条 200 但响应过小；另 77 条有报错（27 JSON 不合法、23 JSON 输入意外结束、8 超时等）。
- 注意：本机 Windows 直连访问不到不少源站（DNS 超时 / Let's Encrypt YE1/YE2 中间证书在 Windows 不信任 / 个别站 WAF），软路由上 nslookup 也返回 198.18.x.x 假 IP —— 所以「本机能搜到多少」低于真机（真机走手机网络/代理）。上面的 12 条是本机能测出的下限，不是真机实际上限。

---

## v1.0.0 单文件 lite 模块（2026-12-24 晚）— `lite/rex-drpy3-lite.js`

- **单文件**（888 KB，1 MiB 内），**所有顶层名字加了 `__RDPY3_` / `rdp3` 前缀**（`__RDPY3_ENGINE`、`__RDPY3_RULES`、`__RDPY3_CTL`、`rdp3Search`、`rdp3ProbeEngine`；`loadResource` / `loadDetail` 是协议固定名，不能改）。
- 只装**实测能搜到结果的 14 条源**：12 条 drpy 规则（量子资源、人人影视、爱看机器人、爱看机器人3、360影视×2、RRDY網、团长资源、DJ音乐×2、酷云77、博看听书）+ 360zy直连 + huyazy(js片段)。
- 为什么之前 all-1 / all-2 只剩 huyazy：**两个模块脚本共享同一全局作用域**，顶层 `WidgetMetadata`、`__REX_RULES`、`__drpyCtl`、`search`、`loadDetail`、`loadResource`、`probeEngine` 全部同名 → 后加载的 all-2 覆盖 all-1。**旧的两个包已废弃，请从 Rex 里移除 all-1 / all-2（以及旧 proto），只留这一个 lite 文件。**
- 本地 runner live 实测（庆余年）：`rdp3Search` → 30 条（量子资源 16、人人影视 8、360影视 4、huyazy 1、团长资源 1）；`loadResource`（ep1）→ **4 条已验证线路**（huyazy hyyun / hym3u8、人人影视 极速②③），11.7 s；`validate.mjs` issues: []。
