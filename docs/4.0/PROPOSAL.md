# BLUE 4.0 落地方案（建议稿）

> 结论：方向不变，路线改为「垂直切片 + 并行发布」。
> 不做一次性全量重构；3.x 继续稳定发布，4.0 以新包并行推进。

## 一、先定 4.0.0 的范围

4.0.0 = 一条完整闭环 + 两台主机。其余能力全部后置。

必须交付：

```text
1. Kernel + Contracts
2. Storage v2 + 迁移框架
3. Governance：主体 / 角色 / 能力 / 范围 / 风险 / 审批绑定
4. Agent Registry（六个角色）+ Task Engine
5. Workflow Engine v0：JSON DAG，不可变版本，执行日志，恢复
6. Evidence Engine：哈希链 + Ed25519 + 导出/验证
7. Gateway v0：主机身份、签名通信、心跳、策略同步、事件补传
8. Console 最小集：Live Ops / Approvals / Workflow Runs / Evidence
9. 只读迁移工具 + 对照报告
```

不进入 4.0.0：

```text
15 个页面全部
拖拽式 Workflow Studio 完整版
10 种节点
Temporal / LangGraph / n8n / Dify 运行时
OPA 部署
多租户、SSO
历史数据原地改写
```

## 二、4.0 MVP：一条闭环

```text
告警接入
  → Monitor Agent 研判
  → 风险条件
  → Approval（绑定参数 + 版本 + Hash）
  → 授权后的处置任务
  → 结果验证
  → 证据落库
```

只做这一条，跑通、可恢复、可验证、无重复高风险动作，再扩节点和页面。

## 三、架构定调

### 3.1 仓库

```text
apps/plugin         唯一发布包（DSH 插件）
apps/console        前端
packages/*          内部包，esbuild 编译到 dist
adapters/dsh        DSH / Cordis 唯一适配层
```

- 只发布 `apps/plugin` 的 tgz
- `validate.mjs` 继续校验打包内容
- 不为了目录形状搬动 3.x 源码；先新增，再替换
- 旧 `lib/` 保留，直到对应模块有了新实现并通过测试

### 3.2 语言与依赖

```text
新代码 TypeScript strict
旧代码 JS 不动
前端 React + Vite
数据库 node:sqlite（不引 better-sqlite3）
校验 JSON Schema 或 Zod 二选一，不混用
测试 Node test runner + Playwright（仅前端）
```

### 3.3 五平面

单进程，五个模块，接口隔离：

```text
presentation → application → domain
                    ↑
              adapters（DSH / sqlite / gateway）
```

Domain 不 import DSH / Cordis / SQLite / React。

### 3.4 工作流

```text
第一批节点：Start / Agent / Task / Approval / Tool / End
第二批：Condition / Merge / Delay / Data
禁止：eval、任意 JS、Shell 节点
条件：受限比较运算，不是表达式引擎
定义版本不可变，实例绑定 definition_version + hash
高风险副作用必须带 idempotency_key
恢复时：读 journal；已完成的副作用不重放
审批绑定：run_id + step_id + 参数 hash + 目标 hash + 定义版本
```

### 3.5 Gateway

```text
主机身份：每台主机独立 Ed25519 密钥
注册：一次性 enrollment token，之后只能续签
通信：HTTPS + 消息签名 + 单调序号 + 时间窗
防重放：sequence + nonce + 过期时间
策略：中心签名，主机校验签名和版本，旧版本拒绝
离线：本地已授权继续；不新增远程操作；事件进 outbox；恢复补传
撤销：中心吊销列表，主机定期拉取；失效身份拒绝新任务
```

### 3.6 实时

先做 spike 验证 DSH webServer 能否挂 SSE。

```text
能 → SSE + event_id + Last-Event-ID + 去重
不能 → 轮询 + cursor
两种都保留快照接口
```

## 四、阶段计划（约 12–16 周，单人 + AI）

### Phase 0：审计与 spike（1–2 周）

交付：

```text
docs/4.0/audit/*.md          10 份审计
docs/4.0/references/*.md     每项目 1 页决策记录
docs/4.0/licenses.md         许可证 + 使用方式
docs/4.0/spikes.md           DSH 能力验证结论
```

spike 清单：

```text
SSE 长连接
React Flow 注入体积
TS 产物打进插件
cordis.patch.yml 生成
node:sqlite 迁移 + WAL
重启后工作流恢复
```

验收：每项结论都有文件路径、命令、实际输出。

### Phase 1：底座（2–3 周）

```text
Kernel：模块注册 / 生命周期 / 事件 / 错误 / 配置
Contracts：agent / task / workflow / approval / event / evidence
Storage：版本表、迁移、备份、完整性检查、仓储接口
Governance：Principal / Role / Capability / Scope / Risk
```

验收：默认拒绝、越权测试、审批参数绑定、迁移回滚测试。

### Phase 2：Agent + Task + Workflow v0（3–4 周）

```text
六个 Agent 注册
Task：创建 / 队列 / 派发 / 超时 / 取消 / 结果验证
Workflow：JSON DAG + 6 节点 + journal + 恢复
```

验收：MVP 闭环端到端；重启恢复；高风险副作用只执行一次。

### Phase 3：Gateway（2–3 周）

```text
主机身份、注册、签名通信、心跳、策略同步
任务下发、事件 outbox、断线补传、吊销
```

验收：两台主机真实闭环，再测 10 台。

### Phase 4：Console（2–3 周）

```text
Live Ops → Approvals → Workflow Runs → Evidence
Workflow Studio 先用 JSON 编辑 + 只读图
React Flow 拖拽编辑放 4.0.1
```

### Phase 5：迁移与发布（2 周）

```text
只读迁移 3.x，对照报告
E2E + 安全 + 迁移 + 混沌测试
4.0.0-rc → 4.0.0
```

## 五、验收标准

```text
1. 一条工作流完整跑通并出证据包
2. 审批参数改动后必须重新审批
3. DSH 重启后运行中的工作流可恢复
4. 高风险动作不重复执行
5. Gateway 断网重连后事件不丢
6. 两台主机真实通信，策略签名校验生效
7. 3.x 旧库只读迁移，失败可回退
8. 打包产物通过 validate
9. P0 安全问题 0 个
```

## 六、明确不做什么

```text
不部署 Temporal / LangGraph / n8n / Dify
不引入 OPA 二进制
不把 15 个页面一次做完
不一次搬动旧代码
不让工作流执行任意表达式
不重写 4.0 之外的 3.x 稳定分支
```

## 七、风险

| 风险 | 对策 |
| --- | --- |
| 范围膨胀 | 4.0.0 范围冻结，新增需求进 4.1 |
| 调研拖延 | 每个项目 1 页，限时完成 |
| DSH 能力不支持 | Phase 0 spike 先验证，失败就降级方案 |
| 工作流重复副作用 | 幂等键 + journal + 高风险人工确认 |
| Gateway 身份与重放 | 签名 + 序号 + 时间窗 + 吊销 |
| 打包再次漏文件 | validate 实际检查 tgz 内容 |
| 迁移损坏旧数据 | 只读旧库，先备份，对照报告，可回滚 |

## 八、第一周做什么

```text
1. 审计 3.x：入口、工具、路由、数据库、安全边界
2. 四个 spike：SSE、React Flow 注入、TS 打包、sqlite 迁移
3. 每个参考项目一页决策记录 + 许可证使用方式
4. 输出 Phase 1 详细接口清单
```

Phase 0 通过后再写第一行业务代码。
