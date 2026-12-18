/**
 * dsh-blue-team-mode —— 右侧栏控制台的 Host 半侧
 *
 * 提供 `POST /blue/api` 同源 JSON 桥接：
 *   · 读：态势、资产、告警、发现、IOC、任务、时间线、报告、技能/版本；
 *   · 写：绑定/新建防守目标、研判告警、更新发现、建任务、领取/完成/阻塞任务、
 *         登记 IOC/资产、调整自主派发并发。
 *
 * 浏览器半侧不直接碰 SQLite；所有写入仍走 `ctx.blueTeam`，与智能体工具共享同一份事实。
 */
import { inferRisk, initialStatusForRisk, planCandidates } from './plan.js'
import { buildTaskSpec } from './taskspec.js'
import { readBindings, writeBindings } from './bindings.js'
import { ROLE_PROMPTS, buildTaskPrompt, normalizeRole, presetForRole, roleTitle } from './playbooks.js'
import { syncDecoyEvents } from './decoy-sync.js'
import { listControls, evaluateControls } from './controls.js'
import { listTelemetrySources, pollTelemetry } from './telemetry.js'
import { listResponses } from './response.js'
import { ruleFromRow } from './detection.js'
import { exportEvidence } from './evidence.js'
import { cveSummary, listCves } from './cve-pack.js'
import { planCveCampaign } from './cve-campaign.js'
import { buildRiskGraph } from './graph.js'
import { importScopeAssets } from './inventory.js'
import { ingestOtlp, otlpAuthorized } from './otlp.js'
import { registerConsoleCss } from '../v3/ui/console-css.js'
import { BlueStoreV3 } from '../v3/store.js'
import { defendEntry, seedTechniqueLibrary } from '../v3/app/knowledge/service.js'
import { handleApi as handleV3Api } from '../v3/ui/host-api.js'
import { createRemoteService } from '../v3/remote.js'
import { join } from 'node:path'
import { homedir, tmpdir } from 'node:os'
import { readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'

/** Cordis 插件名。 */
export const name = 'blue-ui'

/** 硬依赖：事实库 + 浏览器 HTTP 载体。 */
export const inject = ['blueTeam', 'webServer']

const MAX_BODY_BYTES = 4 * 1024 * 1024

let updateCache = { at: 0, tag: '' }

// 打法库仓储只在 v3 store 里。按需打开同一个 blue.db 的 v3 句柄，
// 这样 3.x 控制台的 knowledgeSeed / knowledgeDefend / overview.knowledge 才真正可用。
const knowledgeStores = new WeakMap()
const remoteServices = new WeakMap()

function knowledgeStoreFor(store) {
  let v3 = knowledgeStores.get(store)
  if (v3 === undefined) {
    v3 = new BlueStoreV3(store.root)
    knowledgeStores.set(store, v3)
  }
  return v3
}

function closeKnowledgeStore(store) {
  const v3 = knowledgeStores.get(store)
  if (v3 === undefined) return
  knowledgeStores.delete(store)
  remoteServices.delete(store)
  try { v3.close() } catch { /* ignore close errors */ }
}

function remoteServiceFor(store) {
  let remote = remoteServices.get(store)
  if (remote === undefined) {
    remote = createRemoteService(knowledgeStoreFor(store))
    remoteServices.set(store, remote)
  }
  return remote
}

/**
 * lib/ui.js 原本的 /blue/api 只实现了 2.0 时代的 op。3.x 控制台的
 * 「开始保护」与远程防御按钮走 v3 host-api；这些 op 统一委托过去，
 * 并把 v3 的会话绑定（存在 meta）同步回本文件的绑定文件。
 */
const V3_DELEGATED_OPS = new Set([
  'protectStart', 'remoteInfo', 'remotePrepare', 'remoteSetup',
  'remoteTest', 'remoteUnattended', 'remoteUnban',
])

function v3HostContext(ctx, store) {
  return {
    get(name) {
      if (name === 'blueRemote') return remoteServiceFor(store)
      return typeof ctx.get === 'function' ? ctx.get(name) : undefined
    },
  }
}

function mirrorBinding(store, request, result) {
  const session = typeof request.session === 'string' ? request.session : ''
  if (session === '') return
  const id = result && result.engagement && typeof result.engagement.id === 'string'
    ? result.engagement.id
    : result && result.snapshot && result.snapshot.engagement && typeof result.snapshot.engagement.id === 'string'
      ? result.snapshot.engagement.id
      : ''
  if (id === '') return
  const map = readBindings(store.root)
  if (map[session] === id) return
  map[session] = id
  writeBindings(store.root, map)
}

async function fetchLatestTag() {
  const now = Date.now()
  if (updateCache.tag !== '' && now - updateCache.at < 60000) return updateCache.tag
  const res = await fetch('https://api.github.com/repos/FGCGDroid/blue/releases/latest', {
    headers: { 'user-agent': 'dsh-blue-team-mode', accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(6000),
  })
  if (!res.ok) throw new Error('update api ' + res.status)
  const info = await res.json()
  const tag = String(info.tag_name || '').replace(/^v/, '')
  if (!/^\d+\.\d+\.\d+$/.test(tag)) throw new Error('bad latest tag')
  updateCache = { at: now, tag }
  return tag
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function splitHost(value) {
  const raw = String(value || '').trim().toLowerCase()
  if (raw === '') return { name: '', port: '' }
  if (raw.startsWith('[')) {
    const end = raw.indexOf(']')
    if (end === -1) return { name: raw, port: '' }
    return { name: raw.slice(0, end + 1), port: raw.slice(end + 1).replace(/^:/, '') }
  }
  const idx = raw.lastIndexOf(':')
  if (idx === -1) return { name: raw, port: '' }
  return { name: raw.slice(0, idx), port: raw.slice(idx + 1) }
}

function allowedHosts() {
  const set = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])
  const extra = String(process.env.BLUE_ALLOWED_HOSTS || '')
  for (const item of extra.split(',')) {
    const name = splitHost(item).name
    if (name !== '') set.add(name)
  }
  return set
}

function sameOrigin(req) {
  const host = splitHost(req.headers.host)
  const allowed = allowedHosts()
  if (host.name === '' || !allowed.has(host.name)) return false

  const origin = req.headers.origin
  if (typeof origin === 'string' && origin !== '') {
    try {
      const parsed = new URL(origin)
      if (!allowed.has(parsed.hostname.toLowerCase())) return false
      if (parsed.port !== '' && host.port !== '' && parsed.port !== host.port) return false
    } catch {
      return false
    }
  }

  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase()
  if (site !== '' && site !== 'same-origin' && site !== 'none') return false

  return true
}

function listEngagements(store) {
  return store.listEngagements().map((item) => ({
    id: item.id,
    name: item.name,
    scope: item.scope,
    status: item.status,
    created_at: item.created_at,
    stats: item.stats,
  }))
}

function resolveEngagement(store, request) {
  const explicit = typeof request.engagement === 'string' ? request.engagement.trim() : ''
  if (explicit !== '') return store.getEngagement(explicit)
  const session = typeof request.session === 'string' ? request.session : ''
  if (session !== '') {
    const id = readBindings(store.root)[session]
    if (typeof id === 'string' && id !== '') {
      const hit = store.getEngagement(id)
      if (hit !== null) return hit
      // 会话已绑定但目标不存在：不要静默切到别的目标。
      throw new Error('会话绑定的防守目标已不存在：' + id)
    }
  }
  const active = store.listEngagements().filter((item) => item.status === 'active')
  return active.length > 0 ? active[0] : null
}

function slotsOf(store, engagementId) {
  const value = Number(store.getMeta('slots:' + engagementId, 3))
  return Number.isFinite(value) ? Math.min(Math.max(Math.trunc(value), 1), 8) : 3
}

function snapshot(ctx, store, request) {
  const engagement = resolveEngagement(store, request)
  if (engagement === null) {
    return {
      ok: true,
      engagement: null,
      engagements: listEngagements(store),
      version: ctx.get('blueTeamMode')?.version ?? null,
      skills: ctx.get('blueTeamMode')?.skills ?? 0,
      audit: null,
      controls: { rows: [], total: 0, passed: 0, failed: 0, unknown: 0, score: 0 },
      telemetry: [],
      responses: [],
      detection_rules: [],
      knowledge: [],
      cve: { summary: cveSummary(), items: [] },
      graph: { summary: { assets: 0, exposed_assets: 0, cve_matches: 0, edges: 0, high_risk_assets: 0, unverified_matches: 0 }, assets: [], cves: [], edges: [] },
      note: '还没有绑定防守目标。可以在控制台新建，或在会话里调用 blue_engagement_open。',
    }
  }
  if (process.env.BLUE_DECOY_EVENTS) {
    try { syncDecoyEvents(store, engagement.id, '', { authorized: true }) } catch { /* 日志未就绪时忽略 */ }
  }
  try {
    if (listTelemetrySources(store, engagement.id).some((source) => source.status === 'active')) {
      pollTelemetry(store, engagement.id, { maxAlerts: 100 })
    }
  } catch { /* 遥测源暂时不可读时保留 health 里的错误 */ }
  let knowledge = []
  try { knowledge = knowledgeStoreFor(store).knowledge.list(engagement.id, { limit: 500 }) } catch { /* 打法库不可读不拖垮整张快照 */ }
  const stats = store.stats(engagement.id)
  const maxSlots = slotsOf(store, engagement.id)
  return {
    ok: true,
    engagement: {
      id: engagement.id,
      name: engagement.name,
      scope: engagement.scope,
      note: engagement.note,
      status: engagement.status,
      created_at: engagement.created_at,
      stats,
    },
    engagements: listEngagements(store),
    stats,
    slots: { max: maxSlots, active: stats.tasks_active, queued: stats.tasks_queued },
    assets: store.queryAssets(engagement.id, { limit: 80 }),
    alerts: store.listAlerts(engagement.id, { limit: 80 }),
    findings: store.listFindings(engagement.id, { limit: 80 }),
    iocs: store.listIocs(engagement.id, { limit: 120 }),
    incidents: store.listIncidents(engagement.id, { limit: 120 }),
    decisions: store.listDecisions(engagement.id, { limit: 80 }),
    decoys: store.listDecoys(engagement.id, { limit: 120 }),
    decoy_hits: store.listDecoyHits(engagement.id, { limit: 200 }),
    tasks: store.listTasks(engagement.id, { limit: 120 }),
    timeline: store.listTimeline(engagement.id, 40),
    audit: store.verifyTimeline(engagement.id),
    controls: listControls(store, engagement.id),
    telemetry: listTelemetrySources(store, engagement.id),
    responses: listResponses(store, engagement.id, { limit: 80 }),
    detection_rules: store.sql('SELECT * FROM detection_rules WHERE engagement_id = ? ORDER BY rule_key')
      .all(engagement.id).map((row) => ({ ...ruleFromRow(row), enabled: Boolean(row.enabled) })),
    knowledge,
    cve: { summary: cveSummary(), items: listCves() },
    graph: buildRiskGraph(store, engagement.id),
    version: ctx.get('blueTeamMode')?.version ?? null,
    skills: ctx.get('blueTeamMode')?.skills ?? 0,
    data_root: ctx.get('blueTeamMode')?.root ?? store.root,
  }
}

async function handle(ctx, store, request) {
  const op = typeof request.op === 'string' ? request.op : ''
  if (op === 'overview') return snapshot(ctx, store, request)

  if (V3_DELEGATED_OPS.has(op)) {
    const result = await handleV3Api(v3HostContext(ctx, store), knowledgeStoreFor(store), request)
    mirrorBinding(store, request, result)
    return result
  }

  if (op === 'checkUpdate') {
    const current = String(ctx.get('blueTeamMode')?.version || '')
    try {
      const latest = await fetchLatestTag()
      return {
        ok: true,
        current,
        latest,
        url: 'https://github.com/FGCGDroid/blue/releases/tag/v' + latest,
        updateAvailable: latest !== current,
      }
    } catch (error) {
      return { ok: false, current, error: String(error && error.message ? error.message : error) }
    }
  }

  if (op === 'updateInstall') {
    const current = String(ctx.get('blueTeamMode')?.version || '')
    const profile = String(process.env.DSH_PROFILE || 'desktop')
    try {
      const latest = await fetchLatestTag()
      const asset = 'https://cdn.jsdelivr.net/gh/FGCGDroid/blue@v' + latest + '/releases/dsh-blue-team-mode-' + latest + '.tgz'
      let dl = null
      let lastError = null
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          dl = await fetch(asset, { signal: AbortSignal.timeout(120000) })
          if (dl.ok) break
          lastError = new Error('download ' + dl.status)
        } catch (error) { lastError = error }
      }
      if (!dl || !dl.ok) throw lastError || new Error('download failed')
      const buf = Buffer.from(await dl.arrayBuffer())
      const file = join(tmpdir(), 'dsh-blue-team-mode-' + latest + '.tgz')
      writeFileSync(file, buf)
      const cmd = process.platform === 'win32' ? 'dsh.cmd' : 'dsh'
      const result = await new Promise((resolve) => {
        const child = spawn(cmd, ['plugin', '--profile', profile, 'add', file], { cwd: homedir(), shell: true })
        let output = ''
        const timer = setTimeout(() => { child.kill(); resolve({ ok: false, error: 'install timeout', output }) }, 180000)
        child.stdout.on('data', (chunk) => { output += String(chunk) })
        child.stderr.on('data', (chunk) => { output += String(chunk) })
        child.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, code, output: output.slice(-800) }) })
        child.on('error', (error) => { clearTimeout(timer); resolve({ ok: false, error: String(error.message || error), output }) })
      })
      let installed = ''
      try {
        const pkgPath = join(homedir(), '.dsh', 'profiles', profile, 'node_modules', 'dsh-blue-team-mode', 'package.json')
        installed = String(JSON.parse(readFileSync(pkgPath, 'utf8')).version || '')
      } catch { installed = '' }
      return { ...result, current, latest, profile, installed, needRestart: result.ok === true }
    } catch (error) {
      const msg = String(error && error.message ? error.message : error)
      return { ok: false, current, profile, error: /timeout|abort/i.test(msg) ? '更新源连接超时，请稍后重试' : msg }
    }
  }

  if (op === 'clientGraph') {
    const service = ctx.get('clientModules')
    return { ok: true, graph: service && typeof service.graph === 'function' ? service.graph() : null }
  }

  if (op === 'openEngagement') {
    const name = typeof request.name === 'string' ? request.name.trim() : ''
    if (name === '') throw new Error('name 不能为空')
    const scope = Array.isArray(request.scope)
      ? request.scope
      : typeof request.scope === 'string' && request.scope.trim() !== ''
        ? request.scope.split(/[\s,]+/).filter(Boolean)
        : []
    const engagement = store.openEngagement(name, scope, typeof request.note === 'string' ? request.note : '')
    importScopeAssets(store, engagement)
    const session = typeof request.session === 'string' ? request.session : ''
    if (session !== '') {
      const map = readBindings(store.root)
      map[session] = engagement.id
      writeBindings(store.root, map)
    }
    return snapshot(ctx, store, { ...request, engagement: engagement.id })
  }

  if (op === 'bindEngagement') {
    const id = typeof request.engagement === 'string' ? request.engagement : ''
    const engagement = store.getEngagement(id)
    if (engagement === null) throw new Error('防守目标不存在：' + id)
    const session = typeof request.session === 'string' ? request.session : ''
    if (session !== '') {
      const map = readBindings(store.root)
      map[session] = engagement.id
      writeBindings(store.root, map)
    }
    return snapshot(ctx, store, { ...request, engagement: engagement.id })
  }

  const engagement = resolveEngagement(store, request)
  if (engagement === null) throw new Error('还没有绑定防守目标')
  const id = engagement.id

  if (op === 'knowledgeList') return { ok: true, entries: knowledgeStoreFor(store).knowledge.list(id, { limit: request.limit }) }
  if (op === 'knowledgeSeed') return { ok: true, ...seedTechniqueLibrary(knowledgeStoreFor(store), id) }
  if (op === 'knowledgeDefend') {
    const result = defendEntry(knowledgeStoreFor(store), id, String(request.entry || request.id || ''))
    if (result === null) throw new Error('知识条目不存在')
    return { ok: true, ...result }
  }

  if (op === 'report') {
    return { ok: true, markdown: store.report(id) }
  }

  if (op === 'plan') {
    const candidates = planCandidates(store, id)
    const tasks = candidates.map((candidate) => store.createTask(id, { ...candidate, actor: 'console' }))
    return { ok: true, created: tasks.length, tasks, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'claim') {
    if (ctx.get('blueTeamMode')?.compat?.agent_preset === false) {
      throw new Error('当前 DSH 低于 0.2.1-rc.1，subagent 不支持 agent_preset；请升级 DSH 或使用任务书手工执行')
    }
    const taskId = typeof request.task === 'string' ? request.task : ''
    const task = store.getTask(taskId)
    if (task === null || task.engagement_id !== id) throw new Error('任务不存在：' + taskId)
    const updated = store.updateTask(taskId, { status: 'dispatched', assignee: task.role, actor: 'console', note: 'console claim' })
    const role = normalizeRole(updated.role)
    return {
      ok: true,
      task: updated,
      role_title: roleTitle(role),
      agent_preset: presetForRole(role),
      prompt: buildTaskPrompt(updated, ROLE_PROMPTS[role]),
      task_spec: buildTaskSpec(updated),
      note: '把 prompt 交给指挥官，让它原样调用 subagent；控制台不能代替 Agent 发起委派。',
    }
  }

  if (op === 'updateTask') {
    const taskId = typeof request.task === 'string' ? request.task : ''
    const task = store.getTask(taskId)
    if (task === null || task.engagement_id !== id) throw new Error('任务不存在：' + taskId)
    const updated = store.updateTask(taskId, {
      status: typeof request.status === 'string' ? request.status : task.status,
      result: typeof request.result === 'string' ? request.result : task.result,
      note: typeof request.note === 'string' ? request.note : task.note,
      actor: 'console',
    })
    return { ok: true, task: updated, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'approveTask') {
    const taskId = typeof request.task === 'string' ? request.task : ''
    const task = store.getTask(taskId)
    if (task === null || task.engagement_id !== id) throw new Error('任务不存在：' + taskId)
    const updated = store.approveTask(taskId, {
      actor: typeof request.actor === 'string' && request.actor.trim() !== '' ? request.actor : 'console',
      note: typeof request.note === 'string' ? request.note : 'console approved',
    })
    return { ok: true, task: updated, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'controlScan') {
    const controls = evaluateControls(store, id)
    return { ok: true, controls, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'telemetryPoll') {
    const results = pollTelemetry(store, id, { maxAlerts: 200 })
    return { ok: true, results, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'updateDecoy') {
    const decoy = store.getDecoy(request.decoy)
    if (decoy === null || decoy.engagement_id !== id) throw new Error('诱饵不存在：' + request.decoy)
    const status = request.status === 'active' ? 'active' : request.status === 'retired' ? 'retired' : decoy.status
    const updated = store.updateDecoy(decoy.id, { status, actor: 'console', note: request.note })
    return { ok: true, decoy: updated, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'syncDecoys') {
    const result = syncDecoyEvents(store, id, typeof request.path === 'string' ? request.path : '', {
      authorized: request.authorized === true,
      maxEvents: Number(request.max_events) || 2000,
      maxHits: Number(request.max_hits) || 200,
    })
    return { ok: true, ...result, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'updateIncident') {
    const incidentId = typeof request.incident === 'string' ? request.incident : ''
    const incident = store.getIncident(incidentId)
    if (incident === null || incident.engagement_id !== id) throw new Error('案件不存在：' + incidentId)
    const updated = store.updateIncident(incidentId, {
      status: typeof request.status === 'string' ? request.status : incident.status,
      severity: typeof request.severity === 'string' ? request.severity : incident.severity,
      owner: typeof request.owner === 'string' ? request.owner : incident.owner,
      summary: typeof request.summary === 'string' ? request.summary : incident.summary,
      actor: 'console',
    })
    return { ok: true, incident: updated, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'createTask') {
    const title = typeof request.title === 'string' ? request.title.trim() : ''
    if (title === '') throw new Error('title 不能为空')
    const role = normalizeRole(request.role)
    const risk = inferRisk({ ...request, role, title })
    const task = store.createTask(id, {
      role,
      title,
      brief: typeof request.brief === 'string' ? request.brief : '',
      priority: typeof request.priority === 'string' ? request.priority : 'P2',
      acceptance: typeof request.acceptance === 'string' ? request.acceptance : '',
      risk_level: risk,
      requires_approval: risk === 'high',
      status: initialStatusForRisk(risk),
      actor: 'console',
    })
    return { ok: true, task, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'triageAlert') {
    const alertId = typeof request.alert === 'string' ? request.alert : ''
    const alert = store.updateAlert(alertId, {
      status: typeof request.status === 'string' ? request.status : undefined,
      severity: typeof request.severity === 'string' ? request.severity : undefined,
      confidence: typeof request.confidence === 'string' ? request.confidence : undefined,
      task_id: typeof request.task_id === 'string' ? request.task_id : undefined,
      assignee: typeof request.assignee === 'string' ? request.assignee : undefined,
      note: typeof request.note === 'string' ? request.note : undefined,
      actor: 'console',
    })
    return { ok: true, alert, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'updateFinding') {
    const findingId = typeof request.finding === 'string' ? request.finding : ''
    const finding = store.updateFinding(findingId, {
      status: typeof request.status === 'string' ? request.status : undefined,
      severity: typeof request.severity === 'string' ? request.severity : undefined,
      confidence: typeof request.confidence === 'string' ? request.confidence : undefined,
      source: typeof request.source === 'string' ? request.source : undefined,
      task_id: typeof request.task_id === 'string' ? request.task_id : undefined,
      evidence: typeof request.evidence === 'string' ? request.evidence : undefined,
      recommendation: typeof request.recommendation === 'string' ? request.recommendation : undefined,
      actor: 'console',
    })
    return { ok: true, finding, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'addIoc') {
    const value = typeof request.value === 'string' ? request.value.trim() : ''
    if (value === '') throw new Error('value 不能为空')
    const ioc = store.addIoc(id, {
      type: typeof request.type === 'string' ? request.type : 'ip',
      value,
      confidence: typeof request.confidence === 'string' ? request.confidence : 'medium',
      source: typeof request.source === 'string' ? request.source : 'console',
      note: typeof request.note === 'string' ? request.note : '',
    })
    return { ok: true, ioc, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'addAsset') {
    const name = typeof request.name === 'string' ? request.name.trim() : ''
    if (name === '') throw new Error('name 不能为空')
    const asset = store.addAsset(id, {
      name,
      address: typeof request.address === 'string' ? request.address : '',
      kind: typeof request.kind === 'string' ? request.kind : 'host',
      port: Number.isInteger(request.port) ? request.port : undefined,
      service: typeof request.service === 'string' ? request.service : '',
      criticality: typeof request.criticality === 'string' ? request.criticality : 'medium',
      owner: typeof request.owner === 'string' ? request.owner : '',
      evidence: typeof request.evidence === 'string' ? request.evidence : 'console',
    })
    return { ok: true, asset, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'addFinding') {
    const title = typeof request.title === 'string' ? request.title.trim() : ''
    if (title === '') throw new Error('title 不能为空')
    const finding = store.addFinding(id, {
      title,
      severity: typeof request.severity === 'string' ? request.severity : 'medium',
      category: typeof request.category === 'string' ? request.category : 'other',
      confidence: typeof request.confidence === 'string' ? request.confidence : 'medium',
      source: typeof request.source === 'string' ? request.source : 'console',
      task_id: typeof request.task_id === 'string' ? request.task_id : null,
      evidence: typeof request.evidence === 'string' ? request.evidence : 'console',
      recommendation: typeof request.recommendation === 'string' ? request.recommendation : '',
      actor: 'console',
    })
    return { ok: true, finding, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'cveCampaign') {
    const result = planCveCampaign(store, id, { create: true, asset: request.asset, cve: request.cve })
    return { ok: true, ...result, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'exportEvidence') {
    const result = exportEvidence(store, id, { path: request.path, actor: 'console' })
    return { ok: true, ...result, snapshot: snapshot(ctx, store, request) }
  }

  if (op === 'setSlots') {
    const value = Number(request.slots)
    const next = Math.min(Math.max(Number.isFinite(value) ? Math.trunc(value) : 3, 1), 8)
    store.setMeta('slots:' + id, next)
    store.addTimeline(id, { actor: 'console', action: 'autopilot_slots', target: engagement.name, detail: `max=${next}` })
    return { ok: true, slots: { max: next }, snapshot: snapshot(ctx, store, request) }
  }

  throw new Error('未知 op：' + op)
}

export function apply(ctx) {
  const store = ctx.blueTeam
  ctx.effect(() => registerConsoleCss(ctx))
  ctx.effect(() => () => closeKnowledgeStore(store))
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/blue/api',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'POST only' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { ok: false, error: 'cross-origin request rejected' })
        return
      }
      const consoleHeader = String(req.headers['x-blue-console'] || '') === '1'
      if (!consoleHeader) {
        // 兼容旧版前端缓存：无自定义头时，必须同时满足同源 Origin 与 Sec-Fetch-Site: same-origin
        const origin = String(req.headers.origin || '')
        const site = String(req.headers['sec-fetch-site'] || '').toLowerCase()
        if (origin === '' || site !== 'same-origin') {
          sendJson(res, 403, { ok: false, error: 'missing console header' })
          return
        }
      }
      try {
        const raw = await readBody(req)
        const text = raw.trim()
        const request = text === '' ? {} : JSON.parse(text)
        if (request === null || typeof request !== 'object' || Array.isArray(request)) {
          throw new Error('请求体必须是 JSON 对象')
        }
        sendJson(res, 200, await handle(ctx, store, request))
      } catch (error) {
        sendJson(res, 400, { ok: false, error: error && error.message ? error.message : String(error) })
      }
    },
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/blue/otlp/v1/logs',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'POST only' })
        return
      }
      if (String(process.env.BLUE_OTLP_TOKEN || '') === '') {
        sendJson(res, 503, { ok: false, error: 'OTLP receiver disabled: BLUE_OTLP_TOKEN is not set' })
        return
      }
      if (!otlpAuthorized(req.headers || {})) {
        sendJson(res, 401, { ok: false, error: 'invalid OTLP token' })
        return
      }
      try {
        const url = new URL(String(req.url || '/'), 'http://127.0.0.1')
        const engagementId = String(url.searchParams.get('engagement') || req.headers['x-blue-engagement'] || '')
        if (engagementId === '') throw new Error('missing ?engagement= or x-blue-engagement')
        if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
          throw new Error('OTLP receiver accepts JSON only')
        }
        const raw = await readBody(req)
        const payload = JSON.parse(raw)
        const result = ingestOtlp(store, engagementId, payload)
        sendJson(res, 200, { partialSuccess: { rejectedLogRecords: result.skipped } })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: error && error.message ? error.message : String(error) })
      }
    },
  }))
}

export default { name, inject, apply }
