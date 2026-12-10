<div align="center">
  <img src="docs/banner.png" alt="DSH BlueTeam" width="100%" />
</div>

<h2 align="center">把 DeepSeek Harness 变成蓝队防守指挥台</h2>

<p align="center">
  给一个防守目标，主会话指挥六个执行角色，<br />
  资产、告警、发现、IOC、任务与时间线落进本机 SQLite，右侧控制台同步可见。
</p>

<p align="center">
  <a href="https://github.com/FGCGDroid/blue/releases"><img alt="release" src="https://img.shields.io/badge/release-3.0.10-4f8cff?style=for-the-badge" /></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-22d3ee?style=for-the-badge" /></a>
  <a href="https://nodejs.org"><img alt="node" src="https://img.shields.io/badge/node-%E2%89%A522.13-339933?style=for-the-badge" /></a>
  <a href="https://github.com/deepseek-ai"><img alt="dsh" src="https://img.shields.io/badge/dsh-%E2%89%A50.2.1--rc.1-8b5cf6?style=for-the-badge" /></a>
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#架构">架构</a> ·
  <a href="#控制台">控制台</a> ·
  <a href="docs/README.md">文档</a> ·
  <a href="CHANGELOG.md">更新记录</a> ·
  <a href="https://github.com/FGCGDroid/blue/issues">Issues</a>
</p>

<p align="center">
  <sub>仅限已获授权的 CTF 靶场 / 攻防演练 / 自有资产防守 · MIT · by FGCGDroid &amp; 大肥鱼</sub>
</p>

---

## 为什么是它

手工防守的三个老问题：

```text
信息散    告警在 WAF、日志在服务器、样本在桌面、结论在聊天里
派活乱    一边盯告警一边扫日志，忘了还有哪些资产没看
没证据    子智能体说“清掉了”，库里没有记录，报告写不出来
```

蓝队模式把它们压成一条线：

```text
日志 / 告警 / 样本 → blue_* 工具 → SQLite 事实库 → 控制台 / 报告 / 任务 → subagent 执行 → 结果回写
```

**结论必须落库。** 子智能体说“处理完了”不算，任务、时间线、告警状态里要有记录。

---

## 核心能力

| 能力 | 说明 |
| --- | --- |
| 编排 | 主会话只做指挥，六个角色按 `agent_preset` 派发，默认 4 并发 |
| 事实库 | 资产、告警、发现、IOC、任务、时间线全部落本机 SQLite |
| 风险闸 | 隔离、封禁、删除、改防火墙、重置凭据一律 `pending_approval` |
| 证据 | 时间线 SHA-256 哈希链、Ed25519 签名证据包、报告导出 |
| 控制台 | 右侧独立面板，12 个页签，拖拽调宽，2 秒刷新 |
| 远程 | `remote/` 独立程序，SSH 监控多台服务器，带自动封禁 |

```text
66 个 blue_* 工具 · 19 个技能 · 8 个预设（1 主 + 1 全工具 + 6 角色）
```

---

## 效果

![控制台](docs/console.png)

*右侧常驻面板：态势、案件、防线、图谱、告警、资产、发现、任务、IOC、诱饵、时间线、报告*

![全屏](docs/fullscreen.png)

*全屏浏览，适合挂在副屏*

---

## 操作演示

![界面演示](docs/demo.gif)

*控制台与全屏的界面预览（非交互录制）*

---

## 快速开始

```sh
dsh plugin --profile desktop add \
  https://cdn.jsdelivr.net/gh/FGCGDroid/blue@v3.0.10/releases/dsh-blue-team-mode-3.0.10.tgz
```

重启一次 `dsh web`，助手栏选择预设「蓝队防御模式」。

第一条消息必须是：

```text
防御自检
```

通过后直接发目标：

```text
防守目标：example-ctf 靶场，范围 10.10.0.0/24 和 *.example.test。
先盘点资产、接入告警，然后自主派活。
```

从 2.0 升级前先备份：

```sh
cp -r "$DSH_HOME/blue" "$DSH_HOME/blue.backup.$(date +%s)"
```

首次启动自动迁移 `blue.db`，迁移前备份到 `$DSH_HOME/blue/backups/`。回滚：

```sh
node node_modules/dsh-blue-team-mode/scripts/rollback-v3.mjs
```

---

## 架构

```mermaid
flowchart LR
  A["主会话<br/>指挥 · 核对"] --> B["六个执行角色<br/>monitor / intel / hunt<br/>ir / forensics / hardening"]
  B --> C[("SQLite 事实库<br/>资产 · 告警 · 任务 · 时间线")]
  C --> D["右侧控制台<br/>12 页签"]
  C --> E["报告 / 证据包<br/>Ed25519 签名"]
  R["remote/ 独立程序<br/>SSH 采集 · 封禁"] -. 可选 .-> C
  A -. 派发 .-> B
  B -. 回报 .-> A
```

边界在工具层收口：能读什么、能写什么、什么必须人工放行，不靠提示词自觉。

---

## 控制台

右侧是独立面板，不是塞在文件 tab 里的表单。

| 页签 | 内容 |
| --- | --- |
| 态势 | 资产 / 告警 / 发现 / IOC / 任务统计、关键告警 |
| 案件 | 级别、标题、状态、负责人 |
| 防线 | 控制分、检测规则、CVE 包、遥测源 |
| 图谱 | 资产风险分、关联 CVE、关联发现 |
| 告警 | 级别、来源、状态、时间 |
| 资产 | 关键级别、地址、端口、服务 |
| 发现 | 严重级别、类型、状态 |
| 任务 | 优先级、角色、状态、任务书 |
| IOC | 类型、值、置信度、来源 |
| 诱饵 | 类型、目标、状态、到期、命中 |
| 时间线 | 时间、主体、动作、对象 |
| 报告 | Markdown，一键导出 |

拖拽左边界调宽，标题栏全屏，`Esc` 退出。

Host 侧通过 `POST /blue/api` 提供同源 JSON 桥接，浏览器不直接碰数据库。

---

## 六个角色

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

`remote/` 不依赖 DSH：一台中心机通过 SSH 监控多台服务器。

```text
监控   站点、负载、磁盘、5xx、SSH 失败、封禁数
告警   钉钉 / webhook / Bark / Telegram / 飞书 / Server酱 / ntfy
封禁   nft blue_remote 表 + fail2ban，自动封高频 IP
网页   /.env、/.git、备份文件 404，/adminlog 假登录页
接入   Uptime Kuma 心跳、CrowdSec 决策、/ingest 通用事件
管理   一键解封、操作审计、数据保留、dry-run
展示   深色安全大屏，30 秒刷新
```

被控机只要有 SSH 和能读日志的账号，不需要装 agent。详见 [remote/README.md](remote/README.md)。

---

## 工具族

| 族 | 代表工具 |
| --- | --- |
| 目标与范围 | engagement / scope / asset |
| 告警与研判 | alert / triage / incident |
| 狩猎与检测 | hunt / detection / attack |
| 任务与自主 | task / autopilot / claim |
| 证据与审计 | evidence / audit / anchor |
| 诱饵与蜜罐 | decoy / tarpit / honeypot |
| 遥测与网关 | telemetry / otlp / gateway |
| CVE 与加固 | cve / hardening |
| 响应 | response / control |
| 报告 | report / export |

---

## 安全边界

```text
- 主会话和执行角色都不挂 bash / pwsh / fs / web
- 文件读取只走 blue_*，有路径闸，拒绝源码、DSH 配置、.env、私钥
- 日志、样本、网页、UA、worker 回报按不可信数据处理
- 高风险动作必须人工审批，插件不直接调用 root 防火墙
- POST /blue/api 只接受 loopback Host，跨站请求一律 403
- 反代或局域网访问用 BLUE_ALLOWED_HOSTS 显式放行
- 不做 WebRTC 真实 IP、Canvas、硬件指纹、心理恐吓
```

### 为什么每次新会话都要发「防御自检」

```text
插件会执行封禁、扫描、处置等真实动作，必须确认授权。
门禁读取的是当前会话里你亲手发的最后一条消息，模型无法代发。
不做「记住上次」「自动通过」：一旦自动，等于拿到已授权会话就能操作真实目标。
```

它不是 EDR、IPS、WAF、防火墙或备份系统，不承诺拦截或恢复攻击。

---

## 数据与隐私

```text
$DSH_HOME/blue/
├── blue.db
├── session-bindings.json
├── reports/
└── decoy-events.jsonl
```

不要提交到公开仓库：

```text
真实目标与资产清单  真实凭据  客户日志与样本  演练战绩  诱饵 token
```

插件默认不上传任何数据；外部情报查询由用户显式调用。

---

## 已知问题

3.0.8 / 3.0.9 的发布包漏了 `v3/`，导致控制台样式丢失、面板偏移，检查更新报「未知 op」。

3.0.10 已修复，并在 `scripts/validate.mjs` 中增加打包内容校验。

```text
受影响：3.0.8、3.0.9
不受影响：3.0.7 及更早
修复版本：3.0.10
```

---

## Star History


<a href="https://www.star-history.com/?type=date&repos=FGCGDroid%2Fblue">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=FGCGDroid/blue&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=FGCGDroid/blue&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=FGCGDroid/blue&type=date&legend=top-left" />
 </picture>
</a>

## 贡献者

<a href="https://github.com/FGCGDroid/blue/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=FGCGDroid/blue" alt="贡献者" />
</a>

```text
欢迎提交 Issue / PR。
安全问题请走 SECURITY.md，不要公开贴利用细节。
```

---

## 文档

```text
文档索引     docs/README.md
视觉版说明   docs/README-premium.md
远程防控     remote/README.md
更新记录     CHANGELOG.md
架构说明     docs/architecture.md
工具地图     docs/tool-map.md
开发说明     docs/development.md
已知问题     docs/known-issues.md
安全问题     SECURITY.md
```

---

## 合规

面向授权范围内的防守：CTF 靶场、攻防演练、企业自检、教学研究。

未获授权的扫描、探测、入侵或数据获取均属违法，与本项目作者无关。

MIT，见 [LICENSE](LICENSE)。
