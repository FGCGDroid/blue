# 发布流程（3.0）

> 最后更新：2026-12-18，对应 3.0.11
> **npm 已停用**：作者 npm 账号被封，无法登录和发布；3.x 只走 GitHub Release + jsDelivr。

## 当前发布状态

```text
稳定版：3.0.11
npm latest：2.0.0（冻结，不再更新）
GitHub Release：v3.0.11
更新分发：cdn.jsdelivr.net/gh/FGCGDroid/blue@vX.Y.Z/releases/*.tgz
分支：main（3.0-dev / 2.0-dev 为历史开发线）
```

## 分发方式

```text
1. GitHub Release 附件（留档、给人手动下载）
2. 仓库 releases/ 目录（同样的 tgz，供 jsDelivr 直接读）
```

`objects.githubusercontent.com` 在部分网络不可达，所以**更新按钮不走 Release 下载域名**，只走 jsDelivr。

## 发版步骤

先把功能/修复代码单独提交并通过检查；下面只做版本号和发布材料：

```bash
# 1. 改版本号：package.json、package-lock.json、update.json
#    同时同步 README.md / docs/ 里写死的当前版本号与 CHANGELOG.md
VERSION=3.0.11   # 替换成本次版本号

# 2. 打包（prepack 会自动运行 node scripts/build.mjs）
mkdir -p dist
npm pack --pack-destination dist

# 3. 放进仓库（jsDelivr 从这里读）
mkdir -p releases
cp "dist/dsh-blue-team-mode-$VERSION.tgz" releases/

# 4. 改 update.json：version / url / asset 指向新 tag
# 5. 提交、打 tag、推送
#    不要 git add -A：工作区可能有私钥、数据库等未跟踪文件
git add package.json package-lock.json update.json CHANGELOG.md README.md docs releases
git commit -m "release: $VERSION"
git tag "v$VERSION"
git push && git push origin "v$VERSION"

# 6. GitHub Release（可选但建议留档）
gh release create "v$VERSION" --title "v$VERSION" --notes "..." "releases/dsh-blue-team-mode-$VERSION.tgz"
```

## 更新按钮的工作方式

```text
检查：GET api.github.com/repos/FGCGDroid/blue/releases/latest（60 秒缓存）
比较：tag 与当前版本
下载：cdn.jsdelivr.net/gh/FGCGDroid/blue@v<tag>/releases/dsh-blue-team-mode-<tag>.tgz
安装：dsh plugin --profile <当前 profile> add <下载文件>（取 DSH_PROFILE，默认 desktop）
重启：由用户手动重启 DSH（不做自动重启，避免 Windows 文件占用导致崩溃）
```

更新按钮以 GitHub 最新 Release 的 tag 为准，不读取分支上的 `update.json`；该文件作为兼容清单仍需随版本更新。

## 发布前检查

```bash
node scripts/test-tools.mjs
node scripts/test-ui.mjs
node scripts/validate.mjs
node scripts/build.mjs
```

`validate.mjs` 会实际执行 `npm pack --dry-run`，检查必需运行时文件（含 `v3/ui/console.css`）是否进包。

## 版本号规则

```text
文档/元数据：patch
兼容性修复：patch
新功能：minor
破坏性变更：major
```

## 回滚

```bash
# 安装已知可用 tag 的 tgz（3.0.8 / 3.0.9 有打包缺陷，跳过）
dsh plugin --profile desktop add \
  https://cdn.jsdelivr.net/gh/FGCGDroid/blue@v3.0.7/releases/dsh-blue-team-mode-3.0.7.tgz
```

数据回滚（2.0 → 3.0 迁移）：

```bash
node node_modules/dsh-blue-team-mode/scripts/rollback-v3.mjs
```

## 不要做的事

```text
不要 npm publish（账号不可用）
不要把 tgz 传到 GitHub Release 后只给 Release 链接（国内下载域名超时）
不要跳过 tag 与 GitHub Release（更新按钮取最新 Release 的 tag）
不要忘记同步 update.json、README.md 和 docs/ 中的当前版本号
```
