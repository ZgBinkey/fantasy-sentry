import { NextRequest } from 'next/server'
import { NotifyConfig, getNotifyConfig, saveNotifyConfig, validateNotifyConfig } from '@/worker/src/notify'
import { handleAlert } from '@/worker/src/alert'

export const runtime = 'edge'

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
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

function normalizeBody(body: any): { cfg: NotifyConfig | null; error: string | null } {
  if (!body || typeof body !== 'object') return { cfg: null, error: '请求体必须是 JSON 对象' }

  const toItems = (v: any, isSct: boolean): any[] => {
    if (!Array.isArray(v)) return []
    return v
      .map((item: any) => {
        if (typeof item === 'string') {
          return isSct ? { key: item.trim(), note: '' } : { url: item.trim(), note: '' }
        }
        const note = str(item.note)
        if (isSct) {
          return { key: str(item.key ?? item.url), note }
        }
        return {
          url: str(item.url),
          note,
          payload: item.payload === undefined || item.payload === null ? undefined : str(item.payload),
        }
      })
      .filter((item: any) => (isSct ? item.key : item.url))
  }

  const cfg: NotifyConfig = {
    webhooks: toItems(body.webhooks, false),
    sctKeys: toItems(body.sctKeys, true),
  }
  const error = validateNotifyConfig(cfg)
  return error ? { cfg: null, error } : { cfg, error: null }
}

export default async function handler(req: NextRequest): Promise<Response> {
  if (!isAuthed(req)) return json({ ok: false, error: '密钥无效' }, 401)

  // 测试发送:用当前已保存的配置发一条测试告警
  if (req.method === 'POST' && new URL(req.url).searchParams.get('test') === '1') {
    const env = process.env as any
    const key = env.ALERT_KEY as string
    if (!key) return json({ ok: false, error: 'ALERT_KEY 未配置' }, 500)
    const fake = new Request(
      'https://fantasysentry.test/api/alert?key=' +
        encodeURIComponent(key) +
        '&msg=' +
        encodeURIComponent('【测试】通知渠道配置成功,你已能收到告警') +
        '&src=后台测试&level=info'
    )
    return handleAlert(fake, env)
  }

  if (req.method === 'GET') {
    const cfg = await getNotifyConfig(process.env as any)
    return json({ ok: true, config: cfg })
  }

  if (req.method === 'POST') {
    let body: any
    try {
      body = await req.json()
    } catch {
      return json({ ok: false, error: 'JSON 解析失败' }, 400)
    }
    const { cfg, error } = normalizeBody(body)
    if (error || !cfg) return json({ ok: false, error: error ?? '参数错误' }, 400)

    await saveNotifyConfig(process.env as any, cfg)
    return json({ ok: true, config: cfg })
  }

  return json({ ok: false, error: '不支持的请求方法' }, 405)
}
