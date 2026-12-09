```text
╔══════════════════════════════════════╗
║                                      ║
║   D S H   B L U E T E A M            ║
║   蓝 队 防 守 指 挥 台                ║
║                                      ║
║   detect → record → approve → verify ║
║                                      ║
╚══════════════════════════════════════╝
```

# 把 DeepSeek Harness 变成蓝队指挥台

`v3.0.10` · `MIT` · `Node ≥ 22.13` · `DSH ≥ 0.2.1-rc.1` · `66 tools`

> 只给一个防守目标。
> 主会话指挥六个执行角色，资产、告警、发现、IOC、任务与时间线落进本机 SQLite，右侧控制台同步可见。

作者：FGCGDroid、大肥鱼 ｜ 状态：3.0 已发布，维护暂停 ｜ 截图：[控制台](docs/console.png) · [全屏](docs/fullscreen.png)

**仅限已获授权的 CTF 靶场、攻防演练、自有资产防守。**
本仓库是蓝队编排、事实记录与辅助研判的工程实现，不含攻击、漏洞利用或未授权探测代码。

---

## 01 / 设计原则

```text
看见     告警、资产、IOC、任务，全部进事实库，不留在聊天记录里
记录     时间线 SHA-256 哈希链，事后能自证没被改过
审批     高风险动作人工放行，模型不替你做决定
验证     控制扫描 + 证据校验，不靠“已完成”三个字
```

> 这不是又一个扫描器。
> 它把 **判断、动作、证据** 串成一条可追溯的线。

---

## 02 / 一次防守长什么样

```text
T+0    发「防御自检」，授权门禁通过
T+1    发防守目标与范围，engagement 建立，scope 自动入库
T+5    monitor / hunt 开工，资产与告警开始滚动
T+12   某台 Web 出现 WebShell 特征，落告警与发现
T+18   ir 生成隔离任务 → high → pending_approval
T+20   你在控制台点「批准」，任务才真正派发
T+30   处置完成，报告生成，证据包签名，时间线可核验
```

每一步都有库里的记录，不靠谁记得。

---

## 03 / 架构

```mermaid
flowchart LR
  A["主会话<br/>指挥 · 核对"] --> B["六个执行角色<br/>monitor / intel / hunt<br/>ir / forensics / hardening"]
  B --> C[("SQLite 事实库<br/>资产 · 告警 · 任务<br/>时间线 · 证据")]
  C --> D["右侧控制台<br/>12 页签"]
  C --> E["报告 / 证据包<br/>Ed25519 签名"]
  R["remote/ 独立程序<br/>SSH 采集 · 封禁"] -. 可选 .-> C
  A -. 派发 .-> B
  B -. 回报 .-> A
```

```text
边界在工具层收口：
能读什么、能写什么、什么必须人工放行，不靠提示词自觉。
```

---

## 04 / 30 秒开始

```sh
dsh plugin --profile desktop add \
  https://cdn.jsdelivr.net/gh/FGCGDroid/blue@v3.0.10/releases/dsh-blue-team-mode-3.0.10.tgz
```

```text
1. 重启一次 dsh web
2. 助手栏选择预设「蓝队防御模式」
3. 第一条消息发：防御自检
4. 然后直接发防守目标
```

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

## 05 / 六个角色

```text
monitor     盯告警与可用性，先止血再深挖
intel       把外部情报转成可检测的 IOC 与规则
hunt        主动狩猎，验证可疑行为
ir          应急处置，隔离、封禁、恢复
forensics   取证与时间线还原
hardening   加固基线与修复建议
```

主会话只做指挥。动手任务带 `role` 和 `agent_preset`，通过 `subagent` 派发；worker 没有审批、派发、报告和目标绑定权限。

---

## 06 / 控制台

```text
态势    资产 / 告警 / 发现 / IOC / 任务统计
案件    级别、标题、状态、负责人
防线    控制分、检测规则、CVE 包、遥测源
图谱    资产风险分、关联 CVE、关联发现
告警    级别、来源、状态、时间
资产    关键级别、地址、端口、服务
发现    严重级别、类型、状态
任务    优先级、角色、状态、任务书
IOC     类型、值、置信度、来源
诱饵    类型、目标、状态、到期、命中
时间线  时间、主体、动作、对象
报告    Markdown，一键导出
```

拖拽左边界调宽，标题栏全屏，`Esc` 退出。Host 侧通过 `POST /blue/api` 桥接，浏览器不直接碰数据库。

---

## 07 / 工具族

```text
目标与范围   engagement / scope / asset
告警与研判   alert / triage / incident
狩猎与检测   hunt / detection / attack
任务与自主   task / autopilot / claim
证据与审计   evidence / audit / anchor
诱饵与蜜罐   decoy / tarpit / honeypot
遥测与网关   telemetry / otlp / gateway
CVE 与加固   cve / hardening
响应         response / control
报告         report / export
```

共 66 个 `blue_*` 工具、19 个技能、8 个预设。

---

## 08 / 远程防控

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

被控机只要有 SSH 和能读日志的账号，不需要装 agent。

---

## 09 / 安全边界

```text
- 主会话和执行角色都不挂 bash / pwsh / fs / web
- 文件读取只走 blue_*，有路径闸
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

## 10 / 数据在哪

```text
$DSH_HOME/blue/
├── blue.db
├── session-bindings.json
├── reports/
└── decoy-events.jsonl
```

```text
不要提交到公开仓库：
真实目标与资产清单  真实凭据  客户日志与样本  演练战绩  诱饵 token
```

插件默认不上传任何数据；外部情报查询由用户显式调用。

---

## 11 / 已知问题

3.0.8 / 3.0.9 的发布包漏了 `v3/`，导致控制台样式丢失、面板偏移，检查更新报「未知 op」。

3.0.10 已修复，并在 `scripts/validate.mjs` 中增加打包内容校验。

```text
受影响：3.0.8、3.0.9
不受影响：3.0.7 及更早
修复版本：3.0.10
```

---

## 12 / 文档

```text
视觉版说明   docs/README-premium.md
文档索引     docs/README.md
远程防控     remote/README.md
更新记录     CHANGELOG.md
架构说明     docs/architecture.md
工具地图     docs/tool-map.md
开发说明     docs/development.md
已知问题     docs/known-issues.md
安全问题     SECURITY.md
问题反馈     https://github.com/FGCGDroid/blue/issues
```

---

## 13 / 合规

面向授权范围内的防守：CTF 靶场、攻防演练、企业自检、教学研究。

未获授权的扫描、探测、入侵或数据获取均属违法，与本项目作者无关。

MIT，见 [LICENSE](LICENSE)。
