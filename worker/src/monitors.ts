import type { Env } from './index'
import { MonitorTarget } from '../../types/config'
import { workerConfig } from '../../uptime.config'

// ---------- FantasySentry:监控项表读写(后台管理落库) ----------

export type MonitorRow = {
  id: string
  name: string
  method: string
  target: string
  expected_codes: string
  timeout: number
  headers: string
  body: string
  response_keyword: string
  response_forbidden_keyword: string
  tooltip: string
  status_page_link: string
  hide_latency_chart: number
  check_proxy: string
  check_proxy_fallback: number
  created_at: number
  updated_at: number
}

const MONITOR_COLUMNS =
  'id, name, method, target, expected_codes, timeout, headers, body, response_keyword, response_forbidden_keyword, tooltip, status_page_link, hide_latency_chart, check_proxy, check_proxy_fallback, created_at, updated_at'

function parseJsonArray(s: string | null | undefined): never[] | number[] | string[] {
  if (!s) return []
  try {
    const v = JSON.parse(s)
    return Array.isArray(v) ? (v as never[]) : []
  } catch {
    return []
  }
}

function parseJsonObject(s: string | null | undefined): Record<string, string | number> {
  if (!s) return {}
  try {
    const v = JSON.parse(s)
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string | number>) : {}
  } catch {
    return {}
  }
}

export function rowToMonitor(row: MonitorRow): MonitorTarget {
  const monitor: MonitorTarget = {
    id: row.id,
    name: row.name,
    method: row.method || 'GET',
    target: row.target,
  }
  const expectedCodes = parseJsonArray(row.expected_codes)
  if (expectedCodes.length) monitor.expectedCodes = expectedCodes as number[]
  if (row.timeout) monitor.timeout = row.timeout
  const headers = parseJsonObject(row.headers)
  if (Object.keys(headers).length) monitor.headers = headers
  if (row.body) monitor.body = row.body
  if (row.response_keyword) monitor.responseKeyword = row.response_keyword
  if (row.response_forbidden_keyword) monitor.responseForbiddenKeyword = row.response_forbidden_keyword
  if (row.tooltip) monitor.tooltip = row.tooltip
  if (row.status_page_link) monitor.statusPageLink = row.status_page_link
  if (row.hide_latency_chart) monitor.hideLatencyChart = true
  if (row.check_proxy) monitor.checkProxy = row.check_proxy
  if (row.check_proxy_fallback) monitor.checkProxyFallback = true
  return monitor
}

export function monitorToRow(m: MonitorTarget, ts: number): MonitorRow {
  return {
    id: m.id,
    name: m.name,
    method: m.method ?? 'GET',
    target: m.target,
    expected_codes: JSON.stringify(m.expectedCodes ?? []),
    timeout: m.timeout ?? 10000,
    headers: JSON.stringify(m.headers ?? {}),
    body: m.body ?? '',
    response_keyword: m.responseKeyword ?? '',
    response_forbidden_keyword: m.responseForbiddenKeyword ?? '',
    tooltip: m.tooltip ?? '',
    status_page_link: m.statusPageLink ?? '',
    hide_latency_chart: m.hideLatencyChart ? 1 : 0,
    check_proxy: m.checkProxy ?? '',
    check_proxy_fallback: m.checkProxyFallback ? 1 : 0,
    created_at: ts,
    updated_at: ts,
  }
}

async function seedFromConfig(env: Env): Promise<void> {
  const monitors = workerConfig.monitors
  if (!monitors.length) return
  const now = Math.round(Date.now() / 1000)
  const stmt = env.UPTIMEFLARE_D1.prepare(
    `INSERT OR IGNORE INTO monitors (${MONITOR_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
  const batch = monitors.map((m) =>
    stmt.bind(
      m.id,
      m.name,
      m.method ?? 'GET',
      m.target,
      JSON.stringify(m.expectedCodes ?? []),
      m.timeout ?? 10000,
      JSON.stringify(m.headers ?? {}),
      m.body ?? '',
      m.responseKeyword ?? '',
      m.responseForbiddenKeyword ?? '',
      m.tooltip ?? '',
      m.statusPageLink ?? '',
      m.hideLatencyChart ? 1 : 0,
      m.checkProxy ?? '',
      m.checkProxyFallback ? 1 : 0,
      now,
      now
    )
  )
  await env.UPTIMEFLARE_D1.batch(batch)
  // 标记已初始化,避免用户清空后又被配置文件重新灌入
  await env.UPTIMEFLARE_D1.prepare(
    'INSERT INTO uptimeflare (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  )
    .bind('monitors_seeded', '1')
    .run()
}

async function isSeeded(env: Env): Promise<boolean> {
  const row = await env.UPTIMEFLARE_D1.prepare(
    "SELECT value FROM uptimeflare WHERE key = 'monitors_seeded'"
  ).first<{ value: string }>()
  return !!row?.value
}

/**
 * 读取监控列表:D1 表优先,首次启动从默认配置灌入;表被用户清空后不再回填。
 */
export async function getMonitors(env: Env): Promise<MonitorTarget[]> {
  try {
    const { results } = await env.UPTIMEFLARE_D1.prepare(
      'SELECT * FROM monitors ORDER BY created_at ASC, id ASC'
    ).all<MonitorRow>()
    if (results && results.length > 0) return results.map(rowToMonitor)
  } catch (e) {
    console.log('monitors table unavailable, falling back to config:', e)
    return workerConfig.monitors
  }
  // 表存在但为空:首次启动才灌默认配置
  try {
    if (!(await isSeeded(env))) {
      await seedFromConfig(env)
      const { results } = await env.UPTIMEFLARE_D1.prepare(
        'SELECT * FROM monitors ORDER BY created_at ASC, id ASC'
      ).all<MonitorRow>()
      if (results && results.length > 0) return results.map(rowToMonitor)
    }
  } catch (e) {
    console.log('seed monitors failed:', e)
  }
  return []
}
