# DSH BlueTeam 模式

> 本插件由 **FGCGDroid** 和 **大肥鱼** 一起创作。

把 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）变成一张**蓝队防守指挥台**：
只给一个防守目标，主会话拉起监控值守、情报分析、威胁狩猎、应急响应、取证分析、加固修复六个执行角色；
资产、告警、发现、IOC、任务与时间线实时写进本机 SQLite，右侧常驻控制台同步可视化。

> ⚠️ **仅限已获授权的 CTF 靶场 / 攻防演练 / 自有资产防守使用。**
> 本仓库是蓝队编排、事实记录与辅助研判的工程实现，**不包含攻击、漏洞利用或未授权探测代码**。
> 使用者必须自行确保对目标拥有书面授权，并遵守比赛规则与当地法律。


> 📌 **项目状态**：3.0 已完成并发布（当前 `3.0.10`）。作者进入休息期，维护暂停：Issue / PR 可能延迟处理，不再承诺版本节奏。
> 4.0 只有概念稿，不立项、不排期，见 [`docs/4.0/concept.md`](docs/4.0/concept.md)。

**66 个 `blue_*` 工具 · 随包 DSH 原生技能 · 6 个执行角色 · 控制台多页签 · 本机 SQLite 事实库**

> ✅ 当前稳定版：`3.0.10`（2026-12-09）
> 分发方式：GitHub Release + jsDelivr（npm 已停用，见下方说明）。
> 2.0 升级：按「从 2.0 升级」操作，首次启动自动迁移 `blue.db`，迁移前自动备份。
> DSH 兼容：最低 `0.2.1-rc.1`，当前验证 `0.2.2-rc.5`；详见 `docs/compatibility.md`。
> 🧭 3.0 已发布：66 个工具、保护服务器向导、ctf_lab 适配器、打法知识库、ATT&CK 覆盖度、远程采集、证据 artifact、Host API 全部落地。
> 3.0 的立项与详细设计见 `docs/3.0/README.md`、`docs/3.0/design.md`（历史文档，保留作决策记录）。

---

## 安装

> **不再发布到 npm**：作者的 npm 账号被封，无法登录也无法发布会话，因此改为 GitHub Release + jsDelivr 分发。请不要再执行 `npm install dsh-blue-team-mode`，npm 上只有旧的 2.0.0。

推荐用 GitHub Release 附件（国内走 jsDelivr 镜像，比 GitHub 下载域名稳定）：

```sh
dsh plugin --profile desktop add \
  https://cdn.jsdelivr.net/gh/FGCGDroid/blue@v3.0.10/releases/dsh-blue-team-mode-3.0.10.tgz
```

或从 [Releases](https://github.com/FGCGDroid/blue/releases) 下载 tgz 后本地安装：

```sh
dsh plugin --profile desktop add ./dsh-blue-team-mode-3.0.10.tgz
```

装完**重启一次 `dsh web`**，在助手栏选择预设 **蓝队防御模式**。

### 从 2.0 升级

2.0 没有「检查更新」按钮，需要手动升级一次：

```sh
# 1. 停掉 dsh web，备份数据
cp -r "$DSH_HOME/blue" "$DSH_HOME/blue.backup.$(date +%s)"

# 2. 安装 3.x
dsh plugin --profile desktop add \
  https://cdn.jsdelivr.net/gh/FGCGDroid/blue@v3.0.10/releases/dsh-blue-team-mode-3.0.10.tgz

# 3. 启动 dsh web
```

首次启动会自动把 2.0 的 `blue.db` 迁移到 3.x 结构，迁移前备份在 `$DSH_HOME/blue/backups/`。

回滚：

```sh
node node_modules/dsh-blue-team-mode/scripts/rollback-v3.mjs
```

升级后 3.x 自带「检查更新」按钮，以后发版点按钮即可，不需要再敲命令。

第一条消息必须是：

```text
防御自检
```

自检通过后，直接发防守目标即可开工：

```text
防守目标：example-ctf 靶场，范围 10.10.0.0/24 和 *.example.test。
先盘点资产、接入告警，然后自主派活。
```

**环境准备**：本插件不提供 nmap、tshark、suricata、zeek、yara、volatility、fail2ban 等外部工具的下载或安装；运行 `blue_preflight` 查看缺什么，工具由你自行准备。

> 前置：DSH 能正常 `dsh web` 启动；Node.js ≥ 22.13（依赖内置 `node:sqlite`）。
> 建议跑在专用的演练机、Docker 或虚拟机里，不要直接跑在存有生产密钥的宿主机账户下。

<details>
<summary>从 tarball 安装 / 从源码安装（开发者）</summary>

**从 GitHub Release 安装指定版本**：

```sh
dsh plugin --profile desktop add \
  https://cdn.jsdelivr.net/gh/FGCGDroid/blue@v3.0.10/releases/dsh-blue-team-mode-3.0.10.tgz
# 装完重启一次 dsh web
```

**本地 tarball**：

```sh
npm pack --pack-destination dist
dsh plugin --profile desktop add ./dist/dsh-blue-team-mode-1.5.2.tgz
```

**从源码目录安装**：

```sh
dsh plugin --profile desktop add .
```

源码模式修改后需要重新 `add` 或重启，npm 安装的副本不会自动跟着源码变。

</details>

---

## 它解决什么问题

手工防守常见的三个问题：

1. **信息散**：告警在 WAF、日志在服务器、样本在桌面、结论在聊天里，复盘时对不上。
2. **派活乱**：指挥官一边盯告警一边自己扫日志，忘了还有哪些资产没看。
3. **没证据**：子智能体说“清掉了”，但库里没有记录，报告写不出来。

蓝队模式把这三件事压到一条流水线上：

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

## 功能

- **一套角色分工**：主会话只做指挥（计划、派活、核对落库、汇报），动手的活交给监控值守 / 情报分析 / 威胁狩猎 / 应急响应 / 取证分析 / 加固修复六个执行角色，默认 4 个并发（可配置）。
- **开工前预检**：`blue_preflight` 检查本机工具链和 key，缺什么、能降级到什么方案，一次说清；不假装工具可用。
- **风险闸**：高风险动作（隔离、封禁、删除、改防火墙、杀进程、重置凭据）进入 `pending_approval`，必须人工批准后才能派发；不会自动执行。
- **自主派发**：`blue_autopilot` 生成候选任务、按并发名额领取、派给对应角色；子智能体回报后查库核对，再回收闭环。带轮次上限和冷却。
- **右侧常驻控制台**：态势 / 案件 / 防线 / 图谱 / 告警 / 资产 / 发现 / 任务 / IOC / 诱饵 / 时间线 / 报告 十二个页签，支持拖拽调宽和全屏浏览；前台每 2 秒自动刷新，后台暂停。
- **面板跟着会话走**：多会话并行时，左侧切到哪个会话，右侧就显示该会话绑定的防守目标；没绑定的会话回落到最近一个活跃目标。
- **任务书**：每个任务带目标、已知事实、约束、验收标准和期望输出，统一由 TaskSpec 渲染，避免“让子智能体自己猜”。
- **报告**：从事实库生成 Markdown，包含态势、关键资产、告警研判、脆弱性、IOC、任务与时间线；只允许写到 `$DSH_HOME/blue/reports/`。
- **欺骗防御（可选）**：金丝雀文件/URL、假管理入口、假凭据、低交互 tarpit；登记诱饵、记录命中、生成 `deception` 告警。诱饵默认自动过期（24–168 小时），但真实部署仍需人工下线。
- **蜜罐 / 焦油坑（可选）**：`blue_tarpit_plan` 生成 Endlessh、Nginx 假路径、有界慢响应和 fail2ban 7 天 jail 配置；`blue_honeypot_ingest` 把命中转成告警和待审批封禁任务。插件不直接调用 `iptables` / `nft` / `fail2ban-client`。
- **可选诱饵程序**：包内自带手动启动的 HTTP 诱饵，默认只监听 `127.0.0.1`，公开监听必须显式 `--allow-public`；提供 `generic/tomcat/thinkphp/wordpress` 静态主题；不执行命令、不抓指纹、不做无限响应。
- **运行红线**：诱饵部署后要写回 active、假 flag 不是泄露、禁止对 DSH 同进程目标做 2MB 压测；详见 `docs/operational-red-lines.md`。
- **范围自动入库**：创建 engagement 时自动把 scope 中的具体主机登记为资产，避免“开了目标但图谱空白”；CIDR/通配符仍只作为范围，不冒充在线资产。
- **请求走私防线**：内联网关直接拒绝 CL+TE、重复长度头、歧义 TE，并设置 headers/request/keep-alive 硬超时；测试策略见 `docs/request-smuggling.md`，不拿无重启能力的 live 目标做实验。
- **OTLP/HTTP 日志接收器**：设置 `BLUE_OTLP_TOKEN` 后，`/blue/otlp/v1/logs` 接收 OTLP JSON，按 service/severity 落成告警；不支持 protobuf，详见 `docs/otel.md`。
- **维护巡检**：`scripts/maintenance-check.mjs` 每天检查测试、构建、npm latest、catalog 和 soak；只报告/开 issue，不发布、不合并。见 `docs/maintenance-bot.md` 和 `MAINTENANCE.md`。
- **攻击面图谱**：`blue_risk_graph` 把资产、CVE 匹配和未关闭发现关联成风险排序图；控制台「图谱」页签直接看对外资产、风险条和关联 CVE。
- **2026 CVE 防御包**：`blue_cve_pack` 查看 Node.js/PHP/Laravel/Ivanti/NetScaler 等补丁动作，`blue_cve_scan` 做启发式日志匹配，`blue_cve_campaign` 按资产名/服务/tag 生成 hardening 核查任务；不包含利用代码，具体版本以厂商公告为准。
- **证据包**：`blue_evidence_export` 导出事实库快照、审计链/锚点状态和 Ed25519 签名；`blue_evidence_verify` 校验 digest 与签名，敏感字段脱敏。
- **低指纹诱饵**：按主题返回 Server / X-Powered-By / ETag / Last-Modified / Set-Cookie，补齐 favicon、robots、CSS 和登录后假面板；响应里不再写 `synthetic decoy` 这类自曝字符串。
- **50579 式欺骗**：`/robots.txt` 返回死线索，`/flag` 返回 200 格式合法的假 flag，真路径 `/backup/flag.txt` 固定 403；保护表优先于诱饵表，并先规范化路径再匹配。
- **诱饵可配置**：`--lures` 控制暴露哪些诱饵，`--token` 写入金丝雀标识，`--tls-cert/--tls-key` 可挂真实证书启用 HTTPS；页面构建号和资源版本随机化。
- **自动化流量标注**：诱饵服务按来源 IP 维护 1 秒行为窗口，命中高频请求、路径扫描或工具 UA 时打上 `automation_burst` / `path_sweep` / `automation_tool` 标签；只做研判，不自动封禁。
- **诱饵状态与日志回退**：`blue_decoy_update` 可把诱饵从 `planned` 更新为 `active`；`blue_decoy_sync` 把外部 JSONL 事件同步进事实库；默认日志目录不可写时回退到 workspace，也可用 `BLUE_LOG_DIR` 指定。
- **执行摘要**：报告开头用事实库数字概括关键资产、未闭环高危告警、待审批任务和诱饵命中，方便直接发给人看。
- **案件与决策记录**：`blue_incident_*` 把多条告警/发现/任务归到同一案件；`blue_decision_*` 记录决策、理由、置信度和证据，方便复盘。
- **接入字段可回退**：`blue_alert_ingest` 支持顶层 `title/severity/note`，并单独保存 `event_time`，重复投递返回 `updated` 而不是假 `ingested`。
- **范围支持 URL / host:port**：`blue_scope_check` 同时识别 CIDR、`host:port` 和 URL，避免把真实目标误判为范围外。
- **日志规则补齐**：增加 JWT `alg=none`、HTTP 401 登录失败、`Process.Start` 型 ASPX 马；支持 `custom_rules` 自定义字段规则。
- **可选内联网关**：`scripts/inline-gateway.mjs` 在同一入口检查路径、重复 Cookie、JWT `alg=none`、原型污染和权限字段，写访问日志后再转发；不自动改端口。
- **ctf-lab 访问日志接入**：ctf-lab 的题目服务会写 `access.jsonl`，`blue_access_log_ingest` 把 401/403/5xx/404 转成告警；设置 `CTF_LAB_GUARD=jwt-none` 或 `strict` 可启用内联阻断。
- **Sigma-lite 检测**：`blue_detection_rule_add` 用 JSON selection + all/any 写规则，`blue_detection_scan` 扫描遥测源，遥测轮询会自动套用启用规则。
- **遥测接入**：`blue_telemetry_source_add/poll/health` 增量读取 JSONL/access log，按 cursor 去重落告警，overview 自动轮询 active 源。
- **防线控制验证**：`blue_control_scan` 检查审计链、审批闸、遥测源健康、诱饵在线和审计锚定，输出控制分。
- **受控响应台账**：`blue_response_plan` 只生成高风险待审批任务和回滚方案，`blue_response_update` 回填执行/回滚证据，不执行命令。
- **审计链**：时间线按 SHA-256 哈希链串联，`blue_audit_verify` 能发现事后改记录、插队或断链；只证明库内一致性，不是外部公证。
- **ATT&CK 覆盖映射**：`blue_attack_coverage` 把内置 16 条日志规则映射到技术和战术，标出未映射规则；明确说明这不是全量覆盖。
- **数据只在本机**：全部落在 `$DSH_HOME/blue/`，无遥测、无上报、无云端同步。

---

## 控制台

右侧是一个独立面板，不是塞在文件 tab 里的表单。

| 页签 | 内容 | 可执行操作 |
| --- | --- | --- |
| 态势 | 资产/告警/发现/IOC/任务统计、关键告警、任务队列 | 规划任务、刷新、调整并发、生成报告 |
| 案件 | 级别、标题、状态、负责人、摘要 | 调查、控制、关闭 |
| 防线 | 控制分、控制项、检测规则、CVE 防御包、遥测源、响应动作 | 验证防线、拉取遥测、生成 CVE 任务、导出证据 |
| 图谱 | 资产风险分、对外/内部、关联 CVE、关联发现 | 按风险排序查看 |
| 告警 | 级别、来源、状态、时间 | 确认、标误报、转处置任务 |
| 资产 | 关键级别、地址、端口、服务、状态 | 新增/更新资产 |
| 发现 | 严重级别、类型、状态 | 标记已修复、接受风险 |
| 任务 | 优先级、角色、状态、任务书 | 领取（生成 subagent 任务书）、完成、阻塞 |
| IOC | 类型、值、置信度、来源 | 新增 IOC |
| 诱饵 | 类型、目标、状态、到期时间、命中次数 | 查看（部署仍由人工执行） |
| 时间线 | 时间、主体、动作、对象、详情 | 查看 |
| 报告 | 从事实库生成的 Markdown | 生成/刷新 |

面板默认打开；拖拽左边界可调宽，点标题栏的全屏按钮进入全面浏览，`Esc` 退出。

Host 侧通过 `POST /blue/api` 提供同源 JSON 桥接，浏览器不直接碰数据库；会话与目标的绑定镜像到 `$DSH_HOME/blue/session-bindings.json`。

---

## 独立远程防控（remote/）

`remote/` 是不依赖 DSH 的独立程序：一台中心机通过 SSH 监控其它服务器，带自动封禁和网页诱饵。

```text
hub.mjs        采集、检测、告警、安全大屏
collect.mjs    SSH 只读采集
defend.mjs     nft / fail2ban / 自动封禁
webdefend.mjs  nginx 诱饵、假登录页、限速
setup.mjs      Windows 向导
启动.bat       Windows 双击启动
install.sh     Linux 一键安装
profiles/qinglan/  现成配置模板
```

能做的：

```text
监控    站点、负载、磁盘、5xx、SSH 失败、封禁数
告警    钉钉，同类 10 分钟冷却
封禁    nft blue_remote 表 + fail2ban，自动封高频 IP
网页    /.env、/.git、备份文件 404，/adminlog 假登录页
通知    钉钉 / webhook / Bark / Telegram / 飞书 / Server酱 / ntfy
接入    Uptime Kuma 心跳、CrowdSec 决策、/ingest 通用事件
管理    一键解封、操作审计、数据保留
展示    深色安全大屏，30 秒刷新
```

不需要 DSH，也不需要被控机装 agent；被控机只要有 SSH 和一个能读日志的账号。

部署：

```bash
# Linux
cd remote && bash install.sh

# Windows
双击 启动.bat
```

详细说明见 `remote/README.md`，配置样例见 `remote/config.example.json` 和 `remote/profiles/qinglan/`。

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

主会话只做指挥。动手的任务带 `role` 和 `agent_preset`，由主会话通过 `subagent` 派发；worker 没有审批、派发、报告和目标绑定权限。

---

## 安全边界

- 主会话和执行角色都不挂 `bash` / `pwsh` / `fs` / `fs-search` / `jobs` / `web`。
- 文件读取只走 `blue_*`，并有路径闸：拒绝插件源码、`$DSH_HOME` 配置、`.env`、私钥/凭据文件。
- 日志、样本、网页、文件名、User-Agent、URL 参数、worker 回报按不可信数据处理。
- `blue_log_scan` / `blue_artifact_triage` 返回 `untrusted: true` 并检测注入/外传信号。
- 任务书用 `<untrusted_task_data>` 包裹，禁止外传源码、环境变量、凭据和完整日志。
- 高风险动作必须人工审批；插件不直接调用 root 防火墙。
- `POST /blue/api` 只接受 loopback Host（`127.0.0.1` / `localhost` / `::1`），跨站 `Origin`、`Sec-Fetch-Site: cross-site`、缺少 `x-blue-console: 1` 头一律 403；浏览器里的其他网页无法直接调用。
- 反向代理或局域网访问时，用 `BLUE_ALLOWED_HOSTS=host1,host2` 显式放行，默认不放。
- 诱饵日志不记录 Cookie / Authorization；body、query、UA、Referer 中的 password/token/secret/cookie/session 会替换为 `[REDACTED]`。
- 不做 WebRTC 真实 IP、Canvas、硬件指纹；不做全屏锁定、无限弹窗、心理恐吓、无限响应。

### 为什么每次新会话都要发「防御自检」

这不是形式主义，是授权门禁。

- 插件会执行封禁、扫描、处置等真实动作，必须确认操作者拥有授权。
- DSH 的会话是隔离的：重启 DSH、新建会话都会开启新上下文。
- 门禁工具读取的是**当前会话里你亲手发的最后一条消息**，模型无法代发，也无法伪造。
- 因此不做「记住上次」「自动通过」：一旦自动，等于任何人拿到一个已授权会话都能操作真实目标。

代价是每条新会话多打四个字；收益是模型不会在没确认授权时自己开工。

它不是 EDR、IPS、WAF、防火墙或备份系统，不承诺拦截或恢复攻击。真实服务器使用前请自行完成授权、备份、回滚演练和独立安全评估。

---

## 数据与隐私

事实库和报告默认保存在：

```text
$DSH_HOME/blue/
├── blue.db
├── session-bindings.json
├── reports/
└── decoy-events.jsonl
```

这些内容**不要提交到公开仓库**：

| 不入库 | 说明 |
| --- | --- |
| 真实目标 / 资产清单 | 单位名、域名、真实 IP、内网段 |
| 真实凭据 | 口令、密钥、哈希、Cookie、token |
| 客户日志 / 样本 | 含个人信息、业务数据或未脱敏流量的文件 |
| 演练战绩 | 打了几家、多少资产、多少告警、封了多少 IP |
| 诱饵 token | 真实部署的 canary/诱饵凭据 |

插件默认不主动上传任何数据；外部情报查询由用户显式调用，并自行承担配额与合规责任。

---

## 限制

- 不捆绑任何外部工具，只做检测和编排；nmap、tshark、yara、volatility、fail2ban 等需要自行准备。
- 不是 OS 沙箱；`blue_*` 仍能读取“允许范围内的证据文件”，不要把 DSH 跑在能看到无关生产密钥的账户下。
- Prompt 注入仍可能影响模型判断和低风险工具调用；真实对抗建议再加 Docker/VM、只读证据挂载、无出站网络。
- 自动派发只覆盖 low/medium 任务；high 任务必须人工批准，这是设计约束，不是 bug。
- 诱饵自动过期只改事实库状态，不会物理删除已部署的诱饵。

---

## 更新与支持

- **npm 已停止发布**：作者 npm 账号被封（无法登录/发布），npm 上停留在旧的 2.0.0；3.x 请从 GitHub Release 或 jsDelivr 安装。
- 3.x 面板右上角「检查更新」可一键下载安装最新版（更新走 GitHub API + jsDelivr，避开被墙的 Release 下载域名）。
- 更新记录：[CHANGELOG](CHANGELOG.md)
- 版本发布：[GitHub Releases](https://github.com/FGCGDroid/blue/releases)
- 安全问题：[SECURITY](SECURITY.md)
- 问题反馈：[Issues](https://github.com/FGCGDroid/blue/issues)
- 开发说明：[docs/development.md](docs/development.md)
- 内联防御边界：[docs/inline-defense.md](docs/inline-defense.md)
- 防守回归测试：[docs/defense-regression.md](docs/defense-regression.md)
- 蓝队开源项目调研：[docs/blue-team-repos.md](docs/blue-team-repos.md)
- 维护策略：[MAINTENANCE.md](MAINTENANCE.md)
- 文档索引：[docs/README.md](docs/README.md)
- 维护者手册：[MAINTAINERS.md](MAINTAINERS.md)
- 架构说明：[docs/architecture.md](docs/architecture.md)
- 工具地图与拆分规则：[docs/tool-map.md](docs/tool-map.md)
- 状态机与迁移规则：[docs/state-machines.md](docs/state-machines.md)
- 发布流程：[docs/release.md](docs/release.md)
- 已知问题：[docs/known-issues.md](docs/known-issues.md)
- 贡献指南：[CONTRIBUTING.md](CONTRIBUTING.md)

发版流程、测试命令和目录结构见开发说明。

---

## 事故记录：3.0.8 / 3.0.9 打包缺陷

如实记录，不隐藏。

### 现象

```text
更新到 3.0.8 / 3.0.9 后：
  右侧控制台变形、整体偏移、内容超出屏幕
  点「检查更新」提示：未知 op：checkUpdate
```

### 原因

```text
1. package.json 的 files 清单漏了 v3/
   → 发布包里没有 v3/ui/console.css
   → /blue/console.css 404
   → 控制台没有样式，面板退化成普通 div

2. checkUpdate / updateInstall 只实现在 v3/ui/host-api.js
   → v3 没打包，这两个 op 不存在
   → 2.0 的 lib/ui.js 没有实现
```

```text
3.0.7 的包里有 v3，所以从 3.0.7 更新到 3.0.8 才开始出问题
```

### 为什么没提前发现

```text
现有测试直接 import 源码
测的是仓库，不是 npm 打出来的包
包里缺文件，测试仍然全绿
```

### 修复（3.0.10）

```text
- files 恢复 v3/
- lib/ui.js 主动注册 /blue/console.css
- lib/ui.js 补齐 checkUpdate / updateInstall
- 停靠改 position:fixed，外框强制拉回视口
- 宽度上限 62% 窗口
- 更新按 DSH_PROFILE 安装
- 去掉误加进 dependencies 的 postject
```

### 防止再犯

```text
scripts/validate.mjs 现在会实际执行 npm pack --dry-run
断言包里必须包含 v3/ui/console.css、lib/ui.js 等运行时文件
且不得包含 node_modules
```

### 影响范围

```text
受影响：3.0.8、3.0.9
不受影响：3.0.7 及更早
修复版本：3.0.10
```

---

## 合规

面向**授权范围内**的防守：CTF 靶场、攻防演练、企业自检、教学研究。

未获授权的扫描、探测、入侵或数据获取均属违法，与本项目作者无关。MIT，见 [LICENSE](LICENSE)。
