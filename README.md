# DSH BlueTeam 模式

把 DeepSeek Harness 变成一张蓝队防守指挥台。

给一个防守目标，主会话指挥六个执行角色（监控值守、情报分析、威胁狩猎、应急响应、取证分析、加固修复），资产、告警、发现、IOC、任务与时间线实时写进本机 SQLite，右侧常驻控制台同步可视化。

作者：FGCGDroid、大肥鱼
当前版本：3.0.10（2026-12-09）
状态：3.0 已发布，维护暂停，Issue / PR 可能延迟

**仅限已获授权的 CTF 靶场、攻防演练、自有资产防守。**
本仓库是蓝队编排、事实记录与辅助研判的工程实现，不含攻击、漏洞利用或未授权探测代码。使用者必须自行确保对目标拥有书面授权。

## 安装

```sh
dsh plugin --profile desktop add \
  https://cdn.jsdelivr.net/gh/FGCGDroid/blue@v3.0.10/releases/dsh-blue-team-mode-3.0.10.tgz
```

装完重启一次 `dsh web`，在助手栏选择预设「蓝队防御模式」。

要求：DSH 能正常启动，Node.js ≥ 22.13。

从 2.0 升级前先备份：

```sh
cp -r "$DSH_HOME/blue" "$DSH_HOME/blue.backup.$(date +%s)"
```

首次启动会自动迁移 `blue.db`，迁移前备份到 `$DSH_HOME/blue/backups/`。

回滚：

```sh
node node_modules/dsh-blue-team-mode/scripts/rollback-v3.mjs
```

## 第一次使用

第一条消息必须是：

```text
防御自检
```

这是授权门禁，读取的是你当前会话亲手发的最后一条消息，模型无法代发。

通过后直接发目标：

```text
防守目标：example-ctf 靶场，范围 10.10.0.0/24 和 *.example.test。
先盘点资产、接入告警，然后自主派活。
```

## 它能做什么

- **一套角色分工**：主会话只做指挥，六个执行角色按预设派发，默认 4 并发。
- **事实库**：资产、告警、发现、IOC、任务、时间线全部落本机 SQLite，结论必须写库。
- **风险闸**：隔离、封禁、删除、改防火墙、重置凭据一律进入 `pending_approval`，人工批准后才派发。
- **证据**：时间线 SHA-256 哈希链、Ed25519 签名证据包、报告一键导出。
- **右侧控制台**：态势、案件、防线、图谱、告警、资产、发现、任务、IOC、诱饵、时间线、报告，共 12 个页签，拖拽调宽、可全屏。
- **检测与响应**：遥测接入、Sigma-lite 规则、ATT&CK 覆盖、CVE 防御包、受控响应台账。
- **欺骗与诱饵**：金丝雀、假管理入口、低交互 tarpit，命中只告警，不自动反击。
- **远程防控**：`remote/` 可不依赖 DSH，通过 SSH 监控多台服务器，带自动封禁与安全大屏。

共 66 个 `blue_*` 工具、19 个技能、8 个预设。

## 安全边界

- 主会话和执行角色都不挂 `bash` / `pwsh` / `fs` / `web`，文件读取只走 `blue_*`。
- 日志、样本、网页、文件名、User-Agent、worker 回报按不可信数据处理。
- 高风险动作必须人工审批，插件不直接调用 root 防火墙。
- `POST /blue/api` 只接受 loopback Host，跨站 Origin、`Sec-Fetch-Site: cross-site`、缺少 `x-blue-console: 1` 一律 403。
- 反代或局域网访问用 `BLUE_ALLOWED_HOSTS` 显式放行，默认不放。
- 不做 WebRTC 真实 IP、Canvas、硬件指纹，不做全屏锁定、无限弹窗、心理恐吓。

它不是 EDR、IPS、WAF、防火墙或备份系统，不承诺拦截或恢复攻击。

## 数据在哪

```text
$DSH_HOME/blue/
├── blue.db
├── session-bindings.json
├── reports/
└── decoy-events.jsonl
```

不要把这些提交到公开仓库：真实目标与资产清单、真实凭据、客户日志与样本、演练战绩、诱饵 token。

插件默认不上传任何数据。

## 已知问题

3.0.8 / 3.0.9 的发布包漏了 `v3/`，导致控制台样式丢失、面板偏移，检查更新报「未知 op」。3.0.10 已修复，并在 `scripts/validate.mjs` 中增加了打包内容校验。

受影响：3.0.8、3.0.9。修复版本：3.0.10。

## 文档

- 视觉版说明：[docs/README-premium.md](docs/README-premium.md)
- 文档索引：[docs/README.md](docs/README.md)
- 远程防控：[remote/README.md](remote/README.md)
- 更新记录：[CHANGELOG.md](CHANGELOG.md)
- 架构说明：[docs/architecture.md](docs/architecture.md)
- 工具地图：[docs/tool-map.md](docs/tool-map.md)
- 开发说明：[docs/development.md](docs/development.md)
- 已知问题：[docs/known-issues.md](docs/known-issues.md)
- 安全问题：[SECURITY.md](SECURITY.md)
- 问题反馈：https://github.com/FGCGDroid/blue/issues

## 合规

面向授权范围内的防守：CTF 靶场、攻防演练、企业自检、教学研究。

未获授权的扫描、探测、入侵或数据获取均属违法，与本项目作者无关。

MIT，见 [LICENSE](LICENSE)。
