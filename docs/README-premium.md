![DSH BlueTeam](.png)

# DSH BlueTeam 模式

**把 DeepSeek Harness 变成一张蓝队防守指挥台。**

[![Release](https://img.shields.io/badge/release-3.0.12-4f8cff?style=flat-square)](https://github.com/FGCGDroid/blue/releases)
[![License](https://img.shields.io/badge/license-MIT-22d3ee?style=flat-square)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A522.13-339933?style=flat-square)](https://nodejs.org)
[![DSH](https://img.shields.io/badge/dsh-%E2%89%A50.2.1--rc.1-8b5cf6?style=flat-square)](https://github.com/deepseek-ai)

只给一个防守目标，主会话拉起 **监控值守 / 情报分析 / 威胁狩猎 / 应急响应 / 取证分析 / 加固修复** 六个执行角色。
资产、告警、发现、IOC、任务与时间线实时写进本机 SQLite，右侧常驻控制台同步可视化。

> ⚠️ **仅限已获授权的 CTF 靶场 / 攻防演练 / 自有资产防守使用。**
> 本仓库是蓝队编排、事实记录与辅助研判的工程实现，不含攻击、漏洞利用或未授权探测代码。
> 使用者必须自行确保对目标拥有书面授权，并遵守比赛规则与当地法律。

```text
作者    FGCGDroid · 大肥鱼
 当前    3.0.12（2026-12-18）
状态    3.0 已发布，维护暂停：Issue / PR 可能延迟
```

## 目录

- [效果](#效果)
- [它解决什么](#它解决什么)
- [核心能力](#核心能力)
- [30 秒开始](#30-秒开始)
- [工作原理](#工作原理)
- [控制台](#控制台)
- [六个执行角色](#六个执行角色)
- [远程防控](#远程防控)
- [功能清单](#功能清单)
- [安全边界](#安全边界)
- [数据与隐私](#数据与隐私)
- [限制](#限制)
- [更新与支持](#更新与支持)
- [事故记录](#事故记录308--309-打包缺陷)
- [合规](#合规)

---

## 效果

![控制台](.png)

*右侧常驻面板：态势、案件、防线、图谱、告警、资产、发现、任务、IOC、诱饵、时间线、报告*

![全屏](.png)

*全屏浏览，深色主题，适合挂在副屏*

---

## 设计原则

```text
看见   告警、资产、IOC、任务，全部进事实库，不留在聊天记录里
记录   时间线 SHA-256 哈希链，事后能自证没被改过
审批   高风险动作人工放行，模型不替你做决定
验证   控制扫描 + 证据校验，不靠“已完成”三个字
```

> 这不是又一个扫描器。它是一个把**判断、动作、证据**串起来的工作台。

---

## 一次防守长什么样

```text
T+0     发「防御自检」，授权门禁通过
T+1     发防守目标与范围，engagement 建立，scope 自动入库
T+5     蓝队派发 monitor / hunt，资产与告警开始滚动
T+12    某台 Web 出现 WebShell 特征，hunt 回报，落告警与发现
T+18    ir 生成隔离任务 → high → pending_approval
T+20    你在控制台点「批准」，任务才真正派发
T+30    处置完成，报告生成，证据包签名，时间线可核验
```

每一步都有库里的记录，不靠谁记得。

---

## 它解决什么

手工防守常见的三个问题：

```text
信息散    告警在 WAF、日志在服务器、样本在桌面、结论在聊天里，复盘对不上
派活乱    一边盯告警一边扫日志，忘了还有哪些资产没看
没证据    子智能体说“清掉了”，库里没有记录，报告写不出来
```

蓝队模式把它们压成一条流水线：

```text
日志 / 告警 / 样本
  → blue_* 工具
  → SQLite 事实库
  → 控制台 / 报告 / 任务
  → subagent 执行
  → 结果回写事实库
```

**结论必须落库。** 子智能体说“处理完了”不算，任务、时间线、告警状态里要有记录。

---

## 核心能力

| 能力 | 说明 |
| --- | --- |
| 编排 | 主会话只做指挥，六个角色按 `agent_preset` 派发，默认 3 并发 |
| 事实库 | 资产、告警、发现、IOC、任务、时间线全部落本机 SQLite |
| 风险闸 | 隔离、封禁、删除、改防火墙、重置凭据一律 `pending_approval` |
| 证据 | 审计哈希链、Ed25519 签名证据包、报告一键导出 |
| 控制台 | 右侧独立面板，6 个一级页签 / 12 个子页签，拖拽调宽，2 秒刷新 |
| 远程 | `remote/` 独立程序，SSH 监控多台服务器，带自动封禁 |

**66 个 `blue_*` 工具 · 19 个随包技能 · 8 个预设（1 主 + 1 全工具 + 6 角色）**

---

## 30 秒开始

```sh
dsh plugin --profile desktop add \
  https://cdn.jsdelivr.net/gh/FGCGDroid/blue@v3.0.12/releases/dsh-blue-team-mode-3.0.12.tgz
```

装完重启一次 `dsh web`，在助手栏选择预设 **蓝队防御模式**。

第一条消息必须是：

```text
防御自检
```

自检通过后，直接发目标：

```text
防守目标：example-ctf 靶场，范围 10.10.0.0/24 和 *.example.test。
先盘点资产、接入告警，然后自主派活。
```

> 前置：DSH 能正常 `dsh web` 启动；Node.js ≥ 22.13（依赖内置 `node:sqlite`）。
> 建议跑在专用演练机、Docker 或虚拟机里，不要跑在存有生产密钥的宿主账户下。

### 从 2.0 升级

2.0 没有「检查更新」，需要手动一次：

```sh
# 1. 停掉 dsh web，备份数据
cp -r "$DSH_HOME/blue" "$DSH_HOME/blue.backup.$(date +%s)"

# 2. 安装 3.x
dsh plugin --profile desktop add \
  https://cdn.jsdelivr.net/gh/FGCGDroid/blue@v3.0.12/releases/dsh-blue-team-mode-3.0.12.tgz

# 3. 启动 dsh web
```

首次启动自动迁移 `blue.db`，迁移前备份到 `$DSH_HOME/blue/backups/`。

回滚：

```sh
node node_modules/dsh-blue-team-mode/scripts/rollback-v3.mjs
```

### 开发者安装

```sh
# 本地 tarball
npm pack --pack-destination dist
dsh plugin --profile desktop add ./dist/dsh-blue-team-mode-3.0.12.tgz

# 源码目录
dsh plugin --profile desktop add .
```

源码模式改完需要重新 `add` 或重启，npm 安装的副本不会自动跟着源码变。

---

## 工作原理

![架构](.png)

```text
主会话指挥 → 六个角色执行 → blue_* 工具落库 → 控制台 / 报告 / 审批闸
                                      ↘ remote/ 独立程序（可选）
```

**边界很明确：** 能读什么、能写什么、什么必须人工放行，都在工具层收口，不靠提示词自觉。

---

## 控制台

右侧是独立面板，不是塞在文件 tab 里的表单。

| 分组 | 子页 | 内容 |
| --- | --- | --- |
| 态势 | — | 资产/告警/发现/IOC/任务统计、关键告警、任务队列 |
| 处置 | 告警、发现、案件、任务 | 告警研判、发现状态、案件、任务书 |
| 资产 | 资产、IOC、图谱 | 资产清单、IOC、风险图谱 |
| 防护 | 防线、打法库、诱饵 | 控制分、检测规则、CVE 防御包、遥测源、响应动作；ATT&CK 覆盖度、导入内置打法、生成防御任务；诱饵 |
| 远程防御 | — | 读取/保存 SSH 配置、测试连通、无人值守上线、清空封禁 |
| 记录 | 时间线、报告 | 时间线、从事实库生成的 Markdown |

拖拽左边界调宽，点标题栏全屏，`Esc` 退出。

Host 侧通过 `POST /blue/api` 提供同源 JSON 桥接，浏览器不直接碰数据库。

---

## 六个执行角色

| 角色 | 定位 |
| --- | --- |
| monitor | 盯告警与可用性，先止血再深挖 |
| intel | 把外部情报转成可检测的 IOC / 规则 |
| hunt | 主动狩猎，验证可疑行为 |
| ir | 应急处置，隔离、封禁、恢复 |
| forensics | 取证与时间线还原 |
| hardening | 加固基线与修复建议 |

主会话只做指挥。动手任务带 `role` 和 `agent_preset`，由主会话通过 `subagent` 派发；worker 没有审批、派发、报告和目标绑定权限。

---

## 远程防控

`remote/` 不依赖 DSH：一台中心机通过 SSH 监控其它服务器，带自动封禁和网页诱饵。

```text
hub.mjs        采集、检测、告警、安全大屏
collect.mjs    SSH 只读采集
defend.mjs     nft / fail2ban / 自动封禁
webdefend.mjs  nginx 诱饵、假登录页、限速
setup.mjs      Windows 向导
agent.mjs      被控机执行端
profiles/      现成配置模板
```

```text
监控    站点、负载、磁盘、5xx、SSH 失败、封禁数
告警    钉钉 / webhook / Bark / Telegram / 飞书 / Server酱 / ntfy
封禁    nft blue_remote 表 + fail2ban，自动封高频 IP
网页    /.env、/.git、备份文件 404，/adminlog 假登录页
接入    Uptime Kuma 心跳、CrowdSec 决策、/ingest 通用事件
管理    一键解封、操作审计、数据保留、dry-run
展示    深色安全大屏，30 秒刷新
```

被控机只要有 SSH 和能读日志的账号，不需要装 agent。

```bash
cd remote && bash install.sh   # Linux
```

详细说明见 [`remote/README.md`](remote/README.md)。

---

## 功能清单

### 工具族

| 族 | 代表工具 | 产物 |
| --- | --- | --- |
| 目标与范围 | engagement / scope / asset | 防守目标、范围、资产清单 |
| 告警与研判 | alert / triage / incident | 告警状态、案件、决策记录 |
| 狩猎与检测 | hunt / detection / attack | 检测规则、ATT&CK 覆盖 |
| 任务与自主 | task / autopilot / claim | 任务书、派发、回收闭环 |
| 证据与审计 | evidence / audit / anchor | 签名证据包、哈希链 |
| 诱饵与蜜罐 | decoy / tarpit / honeypot | 诱饵登记、命中、待审批封禁 |
| 遥测与网关 | telemetry / otlp / gateway | 遥测源、OTLP 告警、内联阻断 |
| CVE 与加固 | cve / hardening | 补丁动作、加固核查任务 |
| 响应 | response / control | 回滚方案、控制分 |
| 报告 | report / export | Markdown 报告、执行摘要 |

**编排与证据**

- `blue_preflight` 开工前检查工具链和 key，缺什么一次说清，不假装可用。
- `blue_autopilot` 生成候选任务、按并发领取、派发、查库核对、回收闭环，带轮次上限和冷却。
- 高风险任务进入 `pending_approval`，人工批准后才派发；时间线记录审批人。
- 审计链用 SHA-256 串联，`blue_audit_verify` 能发现改记录、插队、断链。
- `blue_evidence_export` / `verify` 导出并校验 Ed25519 签名证据包，敏感字段脱敏。

**检测与响应**

- 遥测源增量读取 JSONL / access log，按 cursor 去重落告警。
- Sigma-lite 规则：JSON selection + all/any，遥测轮询自动套用。
- ATT&CK 覆盖映射：16 条内置规则映射到技术和战术，标出未覆盖项。
- 2026 CVE 防御包：补丁动作、启发式日志匹配、按资产生成加固核查任务。
- 受控响应台账：只生成高风险待审批任务和回滚方案，不执行命令。

**欺骗与诱饵**

- 金丝雀文件/URL、假管理入口、假凭据、低交互 tarpit。
- 诱饵状态机：`planned` → `active`，命中自动升级，控制台可标记运行。
- 低指纹主题：`generic/tomcat/thinkphp/wordpress`，补齐 favicon、robots、CSS。
- 诱饵只做研判，不自动反击；日志不记录 Cookie / Authorization。

**接入与展示**

- OTLP/HTTP 日志接收器：设置 `BLUE_OTLP_TOKEN` 后 `/blue/otlp/v1/logs` 落告警。
- 内联网关：拒绝 CL+TE、重复长度头、歧义 TE，带硬超时。
- 攻击面图谱：资产、CVE、未关闭发现关联成风险排序图。
- 报告：态势、关键资产、告警研判、脆弱性、IOC、任务、时间线，写到 `$DSH_HOME/blue/reports/`。

---

## 安全边界

- 主会话和执行角色都不挂 `bash` / `pwsh` / `fs` / `fs-search` / `jobs` / `web`。
- 文件读取只走 `blue_*`，有路径闸：拒绝插件源码、`$DSH_HOME` 配置、`.env`、私钥/凭据。
- 日志、样本、网页、文件名、User-Agent、URL 参数、worker 回报按不可信数据处理。
- `blue_log_scan` / `blue_artifact_triage` 返回 `untrusted: true` 并检测注入/外传信号。
- 任务书用 `<untrusted_task_data>` 包裹，禁止外传源码、环境变量、凭据和完整日志。
- 高风险动作必须人工审批；插件不直接调用 root 防火墙。
- `POST /blue/api` 只接受 loopback Host，跨站 `Origin`、`Sec-Fetch-Site: cross-site`、缺少 `x-blue-console: 1` 一律 403。
- 反代或局域网访问用 `BLUE_ALLOWED_HOSTS` 显式放行，默认不放。
- 不做 WebRTC 真实 IP、Canvas、硬件指纹；不做全屏锁定、无限弹窗、心理恐吓。

### 为什么每次新会话都要发「防御自检」

这不是形式主义，是授权门禁。

- 插件会执行封禁、扫描、处置等真实动作，必须确认操作者拥有授权。
- DSH 会话是隔离的：重启 DSH、新建会话都会开启新上下文。
- 门禁读取的是**当前会话里你亲手发的最后一条消息**，模型无法代发，也无法伪造。
- 不做「记住上次」「自动通过」：一旦自动，等于任何人拿到已授权会话都能操作真实目标。

它不是 EDR、IPS、WAF、防火墙或备份系统，不承诺拦截或恢复攻击。真实服务器使用前请自行完成授权、备份、回滚演练和独立安全评估。

### 为什么默认不自动封禁

```text
自动封禁看着爽，误封一次就可能把业务打停
插件选择：能自动的只做 low/medium
            隔离、封禁、删除、改防火墙 → 一律人工批准
            批准动作写审计，谁放的、什么时候、理由是什么
```

```text
宁可慢一步，也不要让模型替你承担生产事故
```

---

## 数据与隐私

事实库和报告默认在：

```text
$DSH_HOME/blue/
├── blue.db
├── session-bindings.json
├── reports/
└── decoy-events.jsonl
```

不要提交到公开仓库：

| 不入库 | 说明 |
| --- | --- |
| 真实目标 / 资产清单 | 单位名、域名、真实 IP、内网段 |
| 真实凭据 | 口令、密钥、哈希、Cookie、token |
| 客户日志 / 样本 | 含个人信息、业务数据或未脱敏流量 |
| 演练战绩 | 打了几家、多少资产、多少告警、封了多少 IP |
| 诱饵 token | 真实部署的 canary / 诱饵凭据 |

插件默认不上传任何数据；外部情报查询由用户显式调用，并自行承担配额与合规责任。

---

## 限制

- 不捆绑外部工具，只做检测和编排；nmap、tshark、yara、volatility、fail2ban 自行准备。
- 不是 OS 沙箱；`blue_*` 仍能读取允许范围内的证据文件。
- Prompt 注入仍可能影响模型判断和低风险调用；真实对抗建议加 Docker/VM、只读挂载、无出站网络。
- 自动派发只覆盖 low/medium；high 必须人工批准，这是设计约束。
- 诱饵自动过期只改状态，不物理删除已部署的诱饵。

---

## 更新与支持

- **npm 已停止发布**：作者 npm 账号被封，npm 上停留在 2.0.0；3.x 从 GitHub Release 或 jsDelivr 安装。
- 面板右上角「检查更新」可一键下载安装（GitHub API + jsDelivr，避开被墙的 Release 域名）。
- 更新记录：[CHANGELOG](CHANGELOG.md)
- 版本发布：[GitHub Releases](https://github.com/FGCGDroid/blue/releases)
- 安全问题：[SECURITY](SECURITY.md)
- 问题反馈：[Issues](https://github.com/FGCGDroid/blue/issues)
- 文档索引：[docs/README.md](docs/README.md)
- 架构说明：[docs/architecture.md](docs/architecture.md)
- 工具地图：[docs/tool-map.md](docs/tool-map.md)
- 状态机：[docs/state-machines.md](docs/state-machines.md)
- 开发说明：[docs/development.md](docs/development.md)
- 已知问题：[docs/known-issues.md](docs/known-issues.md)
- 发布流程：[docs/release.md](docs/release.md)
- 维护策略：[MAINTENANCE](MAINTENANCE.md)
- 贡献指南：[CONTRIBUTING](CONTRIBUTING.md)

---

## 事故记录：3.0.8 / 3.0.9 打包缺陷

如实记录，不隐藏。

**现象**

```text
更新到 3.0.8 / 3.0.9 后：
  右侧控制台变形、整体偏移、内容超出屏幕
  点「检查更新」提示：未知 op：checkUpdate
```

**原因**

```text
1. package.json 的 files 清单漏了 v3/
   → 发布包里没有 v3/ui/console.css
   → /blue/console.css 404
   → 控制台没有样式，面板退化成普通 div

2. checkUpdate / updateInstall 只实现在 v3/ui/host-api.js
   → v3 没打包，这两个 op 不存在
   → 2.0 的 lib/ui.js 没有实现

3.0.7 的包里有 v3，所以从 3.0.7 更新到 3.0.8 才开始出问题
```

**为什么没提前发现**

```text
现有测试直接 import 源码
测的是仓库，不是 npm 打出来的包
包里缺文件，测试仍然全绿
```

**修复（3.0.10）**

```text
files 恢复 v3/
lib/ui.js 主动注册 /blue/console.css
lib/ui.js 补齐 checkUpdate / updateInstall
停靠改 position:fixed，外框强制拉回视口
宽度上限 62% 窗口
更新按 DSH_PROFILE 安装
去掉误加进 dependencies 的 postject
```

**防止再犯**

```text
scripts/validate.mjs 现在会实际执行 npm pack --dry-run
断言包里必须包含 v3/ui/console.css、lib/ui.js 等运行时文件
且不得包含 node_modules
```

**影响范围**

```text
受影响：3.0.8、3.0.9
不受影响：3.0.7 及更早
修复版本：3.0.10
```

---

## 事故记录：控制台 op 缺口（3.0.11 / 3.0.12 修复）

**现象**

```text
点「导入内置打法」→ 未知 op：knowledgeSeed
点「开始保护」/ 远程防御按钮 → 未知 op：protectStart / remoteInfo ...
```

**原因**

```text
3.x 的控制台前端已经有这些按钮，
但实际挂载的 lib/ui.js 仍是 2.0 的 /blue/api 实现，
这些 op 只存在于没有挂载的 v3/ui/host-api.js。
```

**修复**

```text
3.0.11  knowledgeSeed / knowledgeDefend / knowledgeList；
        overview 带回 knowledge，复用同一个 blue.db 的 v3 知识仓储
3.0.12  protectStart 与 remoteInfo / remoteSetup / remoteTest /
        remotePrepare / remoteUnattended / remoteUnban 委托 v3 host-api，
        按需创建 blueRemote，并同步会话绑定
```

**防止再犯**

```text
scripts/test-ui.mjs 覆盖知识库导入、overview 返回、知识生成防御任务，
以及保护向导和远程配置/审批/校验路径（不触发真实 SSH）。
```

---

## 维护者的话

```text
这个插件不追求“一键打穿”，也不承诺替你挡下所有攻击。
它只做一件事：让你在防守时，知道发生过什么、做过什么、还能不能证明。

如果它帮你在复盘时少翻一次聊天记录，
在事故后多一份能交出去的证据，
那它就值了。
```

---

## 合规

面向**授权范围内**的防守：CTF 靶场、攻防演练、企业自检、教学研究。

未获授权的扫描、探测、入侵或数据获取均属违法，与本项目作者无关。MIT，见 [LICENSE](LICENSE)。
