import { NextRequest } from 'next/server'
import { getMonitors, monitorToRow } from '@/worker/src/monitors'
import { CompactedMonitorStateWrapper, getFromStore, setToStore } from '@/worker/src/store'
import { MonitorTarget } from '@/types/config'

export const runtime = 'edge'

const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}

function getDb(): D1Database {
  return (process.env as any).UPTIMEFLARE_D1 as D1Database
}

function isAuthed(req: NextRequest): boolean {
  const expected = (process.env as any).ADMIN_KEY as string | undefined
  if (!expected) return false
  const url = new URL(req.url)
  const provided =
    req.headers.get('x-admin-key') ??
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ??
    url.searchParams.get('key') ??
    ''
  return provided === expected
}

function str(v: any): string {
  return v === undefined || v === null ? '' : String(v).trim()
}

function normalizeAndValidate(body: any): { monitor: MonitorTarget | null; error: string | null } {
  if (!body || typeof body !== 'object') return { monitor: null, error: '请求体必须是 JSON 对象' }
  const id = str(body.id)
  if (!ID_RE.test(id)) return { monitor: null, error: 'id 只能包含字母、数字、-、_ 且不超过 64 个字符' }
  const name = str(body.name)
  if (!name) return { monitor: null, error: '名称不能为空' }
  const target = str(body.target)
  if (!/^https?:\/\//i.test(target)) return { monitor: null, error: '目标地址必须以 http:// 或 https:// 开头' }
  const method = str(body.method || 'GET').toUpperCase()
  if (!METHODS.includes(method)) return { monitor: null, error: `不支持的请求方法: ${method}` }

  let timeout =
    body.timeout === undefined || body.timeout === '' || body.timeout === null
      ? 10000
      : Number(body.timeout)
  if (!Number.isFinite(timeout) || timeout < 1000 || timeout > 60000) {
    return { monitor: null, error: '超时时间需在 1000-60000 毫秒之间' }
  }
  timeout = Math.round(timeout)

  let expectedCodes: number[] = []
  if (body.expectedCodes !== undefined && body.expectedCodes !== null && str(body.expectedCodes) !== '') {
    const raw = Array.isArray(body.expectedCodes)
      ? body.expectedCodes
      : String(body.expectedCodes)
          .split(/[,，\s]+/)
          .filter(Boolean)
    const codes = raw.map(Number)
    if (codes.some((n: number) => !Number.isInteger(n) || n < 100 || n > 599)) {
      return { monitor: null, error: '期望状态码必须是 100-599 的数字,用逗号分隔' }
    }
    expectedCodes = codes
  }

  let headers: Record<string, string | number> | undefined
  const headersRaw = str(body.headers)
  if (headersRaw) {
    try {
      const parsed = JSON.parse(headersRaw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { monitor: null, error: '请求头必须是 JSON 对象,例如 {"Content-Type":"application/json"}' }
      }
      headers = parsed
    } catch {
      return { monitor: null, error: '请求头不是合法的 JSON' }
    }
  }

  const monitor: MonitorTarget = { id, name, method, target, timeout }
  if (expectedCodes.length) monitor.expectedCodes = expectedCodes
  if (headers && Object.keys(headers).length) monitor.headers = headers
  const responseKeyword = str(body.responseKeyword)
  if (responseKeyword) monitor.responseKeyword = responseKeyword
  const responseForbiddenKeyword = str(body.responseForbiddenKeyword)
  if (responseForbiddenKeyword) monitor.responseForbiddenKeyword = responseForbiddenKeyword
  const tooltip = str(body.tooltip)
  if (tooltip) monitor.tooltip = tooltip
  const statusPageLink = str(body.statusPageLink)
  if (statusPageLink) monitor.statusPageLink = statusPageLink
  const bodyText = str(body.body)
  if (bodyText) monitor.body = bodyText
  if (body.hideLatencyChart) monitor.hideLatencyChart = true
  const checkProxy = str(body.checkProxy)
  if (checkProxy) monitor.checkProxy = checkProxy
  if (body.checkProxyFallback) monitor.checkProxyFallback = true
  return { monitor, error: null }
}

const UPSERT_SQL = `INSERT INTO monitors (id, name, method, target, expected_codes, timeout, headers, body, response_keyword, response_forbidden_keyword, tooltip, status_page_link, hide_latency_chart, check_proxy, check_proxy_fallback, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
  name=excluded.name, method=excluded.method, target=excluded.target,
  expected_codes=excluded.expected_codes, timeout=excluded.timeout, headers=excluded.headers,
  body=excluded.body, response_keyword=excluded.response_keyword,
  response_forbidden_keyword=excluded.response_forbidden_keyword, tooltip=excluded.tooltip,
  status_page_link=excluded.status_page_link, hide_latency_chart=excluded.hide_latency_chart,
  check_proxy=excluded.check_proxy, check_proxy_fallback=excluded.check_proxy_fallback,
  updated_at=excluded.updated_at`

export default async function handler(req: NextRequest): Promise<Response> {
  const db = getDb()
  if (!isAuthed(req)) return json({ ok: false, error: '密钥无效' }, 401)

  const method = req.method
  const url = new URL(req.url)

  if (method === 'GET') {
    const monitors = await getMonitors(process.env as any)
    const compactedState = new CompactedMonitorStateWrapper(
      await getFromStore(process.env as any, 'state')
    )
    const list = monitors.map((m: any) => {
      const status: { up: boolean | null; latency: number | null; message: string } = {
        up: null,
        latency: null,
        message: '',
      }
      try {
        if (compactedState.incidentLen(m.id) > 0) {
          const last = compactedState.getIncident(m.id, compactedState.incidentLen(m.id) - 1)
          status.up = last.end !== null
          status.message = status.up ? 'OK' : last.error[last.error.length - 1]
        }
        if (compactedState.latencyLen(m.id) > 0) {
          status.latency = compactedState.getLastLatency(m.id).ping
        }
      } catch (e) {
        /* 忽略单个监控的状态读取失败 */
      }
      return { ...m, status }
    })
    return json({ ok: true, monitors: list })
  }

  if (method === 'POST') {
    let body: any
    try {
      body = await req.json()
    } catch {
      return json({ ok: false, error: 'JSON 解析失败' }, 400)
    }
    const { monitor, error } = normalizeAndValidate(body)
    if (error || !monitor) return json({ ok: false, error: error ?? '参数错误' }, 400)

    const now = Math.round(Date.now() / 1000)
    const existing = await db
      .prepare('SELECT created_at FROM monitors WHERE id = ?')
      .bind(monitor.id)
      .first<{ created_at: number }>()
    const row = monitorToRow(monitor, existing?.created_at ?? now)
    row.updated_at = now

    await db
      .prepare(UPSERT_SQL)
      .bind(
        row.id, row.name, row.method, row.target, row.expected_codes, row.timeout, row.headers,
        row.body, row.response_keyword, row.response_forbidden_keyword, row.tooltip,
        row.status_page_link, row.hide_latency_chart, row.check_proxy, row.check_proxy_fallback,
        row.created_at, row.updated_at
      )
      .run()
    return json({ ok: true, id: monitor.id })
  }

  if (method === 'DELETE') {
    const id = url.searchParams.get('id') ?? ''
    if (!id) return json({ ok: false, error: '缺少 id 参数' }, 400)

    const raw = await getFromStore(process.env as any, 'state')
    if (raw) {
      try {
        const wrapper = new CompactedMonitorStateWrapper(raw)
        delete wrapper.data.incident[id]
        delete wrapper.data.latency[id]
        await setToStore(process.env as any, 'state', wrapper.getCompactedStateStr())
      } catch (e) {
        console.log('state cleanup failed:', e)
      }
    }
    await db.prepare('DELETE FROM monitors WHERE id = ?').bind(id).run()
    return json({ ok: true })
  }

  return json({ ok: false, error: '不支持的请求方法' }, 405)
}