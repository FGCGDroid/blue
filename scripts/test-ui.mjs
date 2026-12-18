/**
 * UI 半侧离线测试：Host 路由 + Client 注册逻辑。
 *
 * 运行：node scripts/test-ui.mjs
 */
import { PassThrough } from 'node:stream'
import { rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { BlueStore } from '../lib/store.js'
import { apply as applyHost } from '../lib/ui.js'
import { writeBindings } from '../lib/bindings.js'
import { otlpAuthorized } from '../lib/otlp.js'

const root = fileURLToPath(new URL('../.tmp/ui-test', import.meta.url))
rmSync(root, { recursive: true, force: true })
const store = new BlueStore(root)
const engagement = store.openEngagement('控制台测试', ['10.10.0.0/24'])
store.addAsset(engagement.id, { name: 'web01', address: '10.10.0.5', kind: 'web', port: 80, criticality: 'critical' })
store.addAlert(engagement.id, { title: 'WebShell 上传', severity: 'critical', source: 'waf', raw: 'POST /upload' })
store.addFinding(engagement.id, { title: '上传点无校验', severity: 'high', category: 'upload', evidence: 'POST /upload' })
store.createTask(engagement.id, { role: 'ir', title: '处置上传点', priority: 'P0', brief: 'x' })

const routes = []
const ctx = {
  blueTeam: store,
  webServer: {
    register(route) { routes.push(route); return () => {} },
  },
  effect(fn) { fn() },
  get(name) { return name === 'blueTeamMode' ? { version: '1.0.0', skills: 16, root } : undefined },
}
applyHost(ctx)
if (!routes.some((route) => route.path === '/blue/api') || !routes.some((route) => route.path === '/blue/otlp/v1/logs') || !routes.some((route) => route.path === '/blue/console.css')) {
  throw new Error('Host UI 路由未注册')
}

function callApi(payload, headerOverride) {
  return new Promise((resolve, reject) => {
    const req = new PassThrough()
    req.method = 'POST'
    req.headers = Object.assign({
      origin: 'http://127.0.0.1:51074',
      host: '127.0.0.1:51074',
      'sec-fetch-site': 'same-origin',
      'x-blue-console': '1',
    }, headerOverride || {})
    req.socket = { remoteAddress: '127.0.0.1' }
    let status = 0
    const res = {
      writeHead(code) { status = code },
      end(chunk) {
        try { resolve({ status, body: JSON.parse(String(chunk ?? '')) }) } catch (error) { reject(error) }
      },
    }
    routes.find((route) => route.path === '/blue/api').handler(req, res).catch(reject)
    req.end(JSON.stringify(payload))
  })
}

const rebind = await callApi({ op: 'overview', session: 'S1' }, { host: 'evil.example:51074', origin: 'http://evil.example:51074' })
if (rebind.status !== 403) throw new Error('DNS rebinding 应被拒绝')
const badOrigin = await callApi({ op: 'overview', session: 'S1' }, { origin: 'http://evil.example' })
if (badOrigin.status !== 403) throw new Error('跨站 Origin 应被拒绝')
const noHeader = await callApi({ op: 'overview', session: 'S1' }, { 'x-blue-console': '', origin: '', 'sec-fetch-site': '' })
if (noHeader.status !== 403) throw new Error('缺少控制台头且无同源信号应被拒绝')
const legacyClient = await callApi({ op: 'overview', session: 'S1' }, { 'x-blue-console': '' })
if (legacyClient.status !== 200) throw new Error('旧版同源前端应兼容')
const crossSite = await callApi({ op: 'overview', session: 'S1' }, { 'sec-fetch-site': 'cross-site' })
if (crossSite.status !== 403) throw new Error('跨站 fetch 应被拒绝')

process.env.BLUE_ALLOWED_HOSTS = 'console.example'
const allowedExtra = await callApi({ op: 'overview', session: 'S1' }, { host: 'console.example:51074', origin: 'http://console.example:51074' })
if (allowedExtra.status !== 200) throw new Error('BLUE_ALLOWED_HOSTS 放行失败')
delete process.env.BLUE_ALLOWED_HOSTS

process.env.BLUE_OTLP_TOKEN = 'otlp-token-123'
if (!otlpAuthorized({ authorization: 'Bearer otlp-token-123' })) throw new Error('OTLP token 应通过')
if (otlpAuthorized({ authorization: 'Bearer otlp-token-124' })) throw new Error('错误 OTLP token 应拒绝')
if (otlpAuthorized({ 'x-blue-token': 'short' })) throw new Error('长度不符的 OTLP token 应拒绝')
delete process.env.BLUE_OTLP_TOKEN

const overview = await callApi({ op: 'overview', session: 'S1' })
if (overview.status !== 200 || !overview.body.ok || overview.body.engagement.name !== '控制台测试') {
  throw new Error('overview 失败：' + JSON.stringify(overview.body))
}
if (overview.body.alerts.length !== 1 || overview.body.assets.length !== 1) throw new Error('overview 数据不完整')
if (!Array.isArray(overview.body.knowledge)) throw new Error('overview 缺少 knowledge 字段')

// bug 回归：「导入内置打法」必须能命中 knowledgeSeed，且 overview 要带回打法库供控制台渲染。
const seeded = await callApi({ op: 'knowledgeSeed', session: 'S1' })
if (seeded.status !== 200 || !seeded.body.ok || !(seeded.body.total > 0)) {
  throw new Error('knowledgeSeed 失败：' + JSON.stringify(seeded.body).slice(0, 300))
}
const afterSeed = await callApi({ op: 'overview', session: 'S1' })
if (!Array.isArray(afterSeed.body.knowledge) || afterSeed.body.knowledge.length < seeded.body.total) {
  throw new Error('overview 未返回已导入的打法库')
}
const seededAgain = await callApi({ op: 'knowledgeSeed', session: 'S1' })
if (!seededAgain.body.ok || seededAgain.body.created !== 0) throw new Error('knowledgeSeed 应幂等')
const defendable = afterSeed.body.knowledge.find((entry) => entry.defense && entry.defense.action !== 'na')
if (!defendable) throw new Error('打法库中没有可生成防御任务的条目')
const defended = await callApi({ op: 'knowledgeDefend', session: 'S1', entry: defendable.id })
if (!defended.body.ok || !defended.body.task) throw new Error('knowledgeDefend 失败：' + JSON.stringify(defended.body).slice(0, 300))
const uiIncident = store.addIncident(engagement.id, { title: '控制台案件', severity: 'high' })
const updatedIncident = await callApi({ op: 'updateIncident', session: 'S1', incident: uiIncident.id, status: 'contained' })
if (!updatedIncident.body.ok || updatedIncident.body.incident.status !== 'contained') throw new Error('updateIncident 失败')
if (!updatedIncident.body.snapshot.incidents.some((item) => item.id === uiIncident.id && item.status === 'contained')) {
  throw new Error('updateIncident 未刷新 snapshot')
}
const decoyLog = fileURLToPath(new URL('../.tmp/ui-test/decoy-events.jsonl', import.meta.url))
writeFileSync(decoyLog, JSON.stringify({
  at: '2026-11-13T19:03:00+08:00',
  decoy: 'ui-decoy',
  remote: '127.0.0.1',
  method: 'GET',
  path: '/admin',
  status: 200,
}) + '\n')
const syncedDecoy = await callApi({ op: 'syncDecoys', session: 'S1', path: decoyLog, authorized: true })
if (!syncedDecoy.body.ok || syncedDecoy.body.created !== 1 || syncedDecoy.body.inserted !== 1) {
  throw new Error('syncDecoys 失败：' + JSON.stringify(syncedDecoy.body))
}
if (!syncedDecoy.body.snapshot.decoys.some((item) => item.name === 'ui-decoy')) throw new Error('syncDecoys 未刷新 snapshot')

const opened = await callApi({ op: 'openEngagement', session: 'S1', name: '控制台测试二', scope: '10.0.0.0/24' })
if (!opened.body.ok || opened.body.engagement.name !== '控制台测试二') throw new Error('openEngagement 失败')
const bound = await callApi({ op: 'bindEngagement', session: 'S1', engagement: engagement.id })
if (!bound.body.ok || bound.body.engagement.name !== '控制台测试') throw new Error('bindEngagement 失败')

const plan = await callApi({ op: 'plan', session: 'S1' })
if (!plan.body.ok || plan.body.created < 1) throw new Error('plan 失败')

const tasks = plan.body.snapshot.tasks
const queued = tasks.find((task) => task.status === 'queued')
if (!queued) throw new Error('plan 未生成排队任务')
const claim = await callApi({ op: 'claim', session: 'S1', task: queued.id })
if (!claim.body.ok || !claim.body.prompt || claim.body.task.status !== 'dispatched') throw new Error('claim 失败')

const alert = plan.body.snapshot.alerts[0]
const triage = await callApi({ op: 'triageAlert', session: 'S1', alert: alert.id, status: 'investigating', note: '确认' })
if (!triage.body.ok || triage.body.alert.status !== 'investigating') throw new Error('triageAlert 失败')

const done = await callApi({ op: 'updateTask', session: 'S1', task: claim.body.task.id, status: 'done', result: '已处置' })
if (!done.body.ok || done.body.task.status !== 'done') throw new Error('updateTask 失败')

const report = await callApi({ op: 'report', session: 'S1' })
if (!report.body.ok || !String(report.body.markdown).includes('# 蓝队防守报告')) throw new Error('report 失败')

// bug 回归：会话绑定到不存在的目标时不能静默切到其他目标。
writeBindings(root, { S1: 'ENG-MISSING' })
const stale = await callApi({ op: 'overview', session: 'S1' })
if (stale.status !== 400 || !String(stale.body.error).includes('已不存在')) {
  throw new Error('失效会话绑定未明确报错：' + JSON.stringify(stale))
}
writeBindings(root, { S1: engagement.id })

// bug 回归：「开始保护」与远程防御相关 op 走 v3 host-api，不得再报未知 op。
const protectedStart = await callApi({ op: 'protectStart', session: 'S-PROTECT', target: '10.0.0.5' })
if (protectedStart.status !== 200 || !protectedStart.body.ok || !protectedStart.body.engagement?.id) {
  throw new Error('protectStart 失败：' + JSON.stringify(protectedStart).slice(0, 400))
}
const protectSnapshot = await callApi({ op: 'overview', session: 'S-PROTECT' })
if (!protectSnapshot.body.engagement || protectSnapshot.body.engagement.id !== protectedStart.body.engagement.id) {
  throw new Error('protectStart 后会话未绑定到新目标')
}
const rinfo0 = await callApi({ op: 'remoteInfo', session: 'S-PROTECT' })
if (rinfo0.status !== 200 || !rinfo0.body.ok || rinfo0.body.available !== true) {
  throw new Error('remoteInfo 失败：' + JSON.stringify(rinfo0).slice(0, 300))
}
const unban0 = await callApi({ op: 'remoteUnban', session: 'S-PROTECT', ip: '' })
if (unban0.status !== 200 || unban0.body.ok !== false || String(unban0.body.error || '').includes('未知 op')) {
  throw new Error('remoteUnban 未实现或异常：' + JSON.stringify(unban0).slice(0, 300))
}
const fakeKey = fileURLToPath(new URL('../.tmp/ui-test/fake-key', import.meta.url))
writeFileSync(fakeKey, 'test-only')
const rsetup = await callApi({ op: 'remoteSetup', session: 'S-PROTECT', host: '10.0.0.5', user: 'root', key_path: fakeKey, port: 22 })
if (rsetup.status !== 200 || !rsetup.body.ok || rsetup.body.host !== '10.0.0.5') {
  throw new Error('remoteSetup 失败：' + JSON.stringify(rsetup).slice(0, 300))
}
const rinfo1 = await callApi({ op: 'remoteInfo', session: 'S-PROTECT' })
if (!rinfo1.body.ssh || rinfo1.body.ssh.host !== '10.0.0.5') throw new Error('remoteInfo 未反映已保存配置')
const rtest = await callApi({ op: 'remoteTest', session: 'S-PROTECT', host: '10.0.0.5', user: 'root', key_path: '', port: 22 })
if (rtest.status !== 200 || String(rtest.body.error || '').includes('未知 op')) throw new Error('remoteTest 未实现')
const rprepare = await callApi({ op: 'remotePrepare', session: 'S-PROTECT', host: '10.0.0.5' })
if (rprepare.status !== 200 || !rprepare.body.ok || !rprepare.body.task) throw new Error('remotePrepare 失败')
const runatt = await callApi({ op: 'remoteUnattended', session: 'S-PROTECT', host: '10.0.0.5', allow_ips: [], collector_url: 'http://127.0.0.1:9080' })
if (runatt.status !== 400 || !String(runatt.body.error || '').includes('白名单')) {
  throw new Error('remoteUnattended 未执行白名单校验：' + JSON.stringify(runatt).slice(0, 300))
}

/* —— Client 注册逻辑 —— */
const bodies = []
const ReactStub = {
  Fragment: 'Fragment',
  createElement(type, props, ...children) { return { type, props: Object.assign({}, props || {}, { children }) } },
  useState(value) { return [value, () => {}] },
  useReducer(init) { return [typeof init === 'function' ? init() : init, () => {}] },
  useEffect() {},
}
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      const module = definition.factory((name) => {
        if (name === 'react') return ReactStub
        throw new Error('unexpected require: ' + name)
      })
      globalThis.__blueClient = module
    },
  },
}
await import('../lib/client.js?test=' + Date.now())
const client = globalThis.__blueClient
if (typeof client.apply !== 'function') throw new Error('client 未导出 apply')
const clientCtx = {
  effect(fn) { fn() },
  locale: {
    bind() { return (key, params) => (params ? key + JSON.stringify(params) : key) },
    register() { return () => {} },
  },
  slots: {
    inject(_name, callback) { callback(); return () => {} },
    register(definition, component) { bodies.push({ definition, component }); return () => {} },
  },
}
client.apply(clientCtx)
if (!bodies.some((item) => item.definition.name === 'shell.overlay' && item.definition.id === 'blue-console')) {
  throw new Error('独立 shell.overlay 面板未注册')
}
if (bodies.some((item) => item.definition.name === 'sidebar.right.pane.tab')) {
  throw new Error('仍注册了文件式 tab body')
}
if (bodies.some((item) => item.definition.name === 'sidebar.footer.action')) {
  throw new Error('左下角入口仍在注册')
}
const header = bodies.find((item) => item.definition.name === 'conversation.session.header.actions')
if (!header) throw new Error('header action 未注册')
const headerElement = header.component({ sessionId: 'S1' })
if (typeof headerElement.type !== 'function') throw new Error('header 组件无效')
const headerButton = headerElement.type(headerElement.props)
if (typeof headerButton.props.onClick !== 'function') throw new Error('header 按钮不可点击')
headerButton.props.onClick()

store.close()
console.log('✓ UI 冒烟测试通过：/blue/api + 独立 shell.overlay 面板 + 头部入口/全面浏览')
