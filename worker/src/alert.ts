// ---------- FantasySentry:设备告警入口(Worker 与 Pages 共用) ----------

import { sendNotifications } from './notify'

export interface AlertEnv {
  ALERT_KEY?: string
  WECOM_WEBHOOK?: string
  SCT_KEY?: string
  UPTIMEFLARE_D1: D1Database
}

export function json(obj: unknown, status = 200): Response {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}

export async function parseAlertInput(
  request: Request,
  url: URL
): Promise<{ key: string; msg: string; src: string; level: string }> {
  const p = new URLSearchParams(url.search)
  if (request.method === 'POST') {
    try {
      const ct = request.headers.get('content-type') || ''
      if (ct.includes('application/json')) {
        const body: any = await request.json()
        if (body && typeof body === 'object') {
          for (const k of ['key', 'msg', 'src', 'level'] as const) {
            if (body[k] != null && !p.has(k)) p.set(k, String(body[k]))
          }
        }
      } else {
        const form = await request.formData()
        for (const k of ['key', 'msg', 'src', 'level'] as const) {
          const v = form.get(k)
          if (v != null && !p.has(k)) p.set(k, String(v))
        }
      }
    } catch (e) {
      // 忽略解析失败,继续使用 query 参数
    }
  }
  return {
    key: p.get('key') ?? '',
    msg: p.get('msg') ?? '',
    src: p.get('src') ?? '设备',
    level: p.get('level') ?? 'info',
  }
}

export async function handleAlert(request: Request, env: AlertEnv): Promise<Response> {
  const { key, msg, src, level } = await parseAlertInput(request, new URL(request.url))

  if (!env.ALERT_KEY) {
    return json({ ok: false, error: 'ALERT_KEY 未配置:先执行 wrangler secret put ALERT_KEY' }, 500)
  }
  if (!key || key !== env.ALERT_KEY) return json({ ok: false, error: '密钥无效' }, 401)
  if (!msg) return json({ ok: false, error: '缺少 msg 参数' }, 400)

  const ts = Date.now()

  // 限流:同一密钥 1 分钟内最多 20 条(与企微机器人额度对齐)
  const cnt = await env.UPTIMEFLARE_D1.prepare(
    'SELECT COUNT(*) AS c FROM alert_log WHERE key_name = ? AND ts > ?'
  )
    .bind('alert', ts - 60000)
    .first('c')
  if (cnt && Number(cnt) >= 20) {
    return json({ ok: false, error: '频率超限:每分钟最多 20 条' }, 429)
  }

  const levelIcon = { info: 'ℹ️', warn: '⚠️', error: '🔴' }[level] || '🔔'
  const timeStr = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ts))
  const text = `${levelIcon}【${src}】${msg}\n时间: ${timeStr}`
  // 按后台配置的渠道发送(企业微信群机器人 / Server酱)
  const results = await sendNotifications(env, text)

  // 记录日志
  try {
    await env.UPTIMEFLARE_D1.prepare(
      'INSERT INTO alert_log (key_name, src, msg, level, ts) VALUES (?, ?, ?, ?, ?)'
    )
      .bind('alert', src, msg, level, ts)
      .run()
  } catch (e) {
    results.push({ channel: 'log', error: String(e) })
  }

  // 没有可用的通知通道时,仍返回成功(日志已落库),提示去后台配置推送渠道
  if (results.length === 0) {
    return json({
      ok: true,
      logged: true,
      warning: '告警已记录,但未配置通知渠道:请到管理后台配置企业微信 webhook 或 Server酱',
    })
  }
  return json({ ok: true, results })
}

export async function handleLogs(request: Request, env: AlertEnv): Promise<Response> {
  const url = new URL(request.url)
  const key = url.searchParams.get('key') ?? ''
  if (!env.ALERT_KEY || key !== env.ALERT_KEY) return json({ ok: false, error: '密钥无效' }, 401)
  const n = Number(url.searchParams.get('limit') ?? 50)
  const limit = Math.min(Number.isFinite(n) && n > 0 ? Math.floor(n) : 50, 200)
  const rows = await env.UPTIMEFLARE_D1.prepare(
    'SELECT id, src, msg, level, ts FROM alert_log ORDER BY id DESC LIMIT ?'
  )
    .bind(limit)
    .all()
  return json({ ok: true, logs: rows.results })
}
