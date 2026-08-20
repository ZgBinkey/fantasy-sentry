// ---------- FantasySentry:通知渠道配置(后台网页可管理,存 D1) ----------

export type WebhookItem = {
  url: string
  note: string
  // 可选 JSON 消息模板,支持 $MSG 占位符;留空使用企微兼容默认格式
  payload?: string
}

export type SctItem = {
  key: string
  note: string
}

export type NotifyConfig = {
  // 通用 Webhook(企微机器人、云之家、钉钉等,POST JSON)
  webhooks: WebhookItem[]
  // Server酱 SendKey,可配多个
  sctKeys: SctItem[]
}

export const NOTIFY_CONFIG_KEY = 'notify_config'
export const DEFAULT_PAYLOAD = '{"msgtype":"text","text":{"content":"$MSG"}}'

export interface NotifyEnv {
  WECOM_WEBHOOK?: string
  SCT_KEY?: string
  UPTIMEFLARE_D1: D1Database
}

export function getDefaultNotifyConfig(env: NotifyEnv): NotifyConfig {
  const cfg: NotifyConfig = { webhooks: [], sctKeys: [] }
  if (env.WECOM_WEBHOOK) cfg.webhooks.push({ url: env.WECOM_WEBHOOK, note: '环境变量 WECOM_WEBHOOK' })
  if (env.SCT_KEY) cfg.sctKeys.push({ key: env.SCT_KEY, note: '环境变量 SCT_KEY' })
  return cfg
}

/** 从 D1 读取后台配置的通知渠道;没有配置时回退到环境变量。兼容旧版字符串数组格式。 */
export async function getNotifyConfig(env: NotifyEnv): Promise<NotifyConfig> {
  try {
    const row = await env.UPTIMEFLARE_D1.prepare(
      'SELECT value FROM uptimeflare WHERE key = ?'
    )
      .bind(NOTIFY_CONFIG_KEY)
      .first<{ value: string }>()
    if (row?.value) {
      const parsed = JSON.parse(row.value)
      // 新版格式
      if (Array.isArray(parsed.webhooks) || Array.isArray(parsed.sctKeys)) {
        return {
          webhooks: Array.isArray(parsed.webhooks)
            ? parsed.webhooks.map(normalizeWebhookItem)
            : [],
          sctKeys: Array.isArray(parsed.sctKeys) ? parsed.sctKeys.map(normalizeSctItem) : [],
        }
      }
      // 旧版格式(字符串数组)自动迁移
      const migrated: NotifyConfig = { webhooks: [], sctKeys: [] }
      if (Array.isArray(parsed.wecomWebhooks)) {
        migrated.webhooks = parsed.wecomWebhooks.map((url: string) => ({ url: String(url), note: '' }))
      }
      if (Array.isArray(parsed.sctKeys)) {
        migrated.sctKeys = parsed.sctKeys.map((key: string) => ({ key: String(key), note: '' }))
      }
      return migrated
    }
  } catch (e) {
    console.log('read notify_config failed, fallback to env:', e)
  }
  return getDefaultNotifyConfig(env)
}

function normalizeWebhookItem(item: any): WebhookItem {
  if (typeof item === 'string') return { url: item, note: '' }
  return {
    url: String(item?.url ?? ''),
    note: String(item?.note ?? ''),
    payload: item?.payload ? String(item.payload) : undefined,
  }
}

function normalizeSctItem(item: any): SctItem {
  if (typeof item === 'string') return { key: item, note: '' }
  return {
    key: String(item?.key ?? item?.url ?? ''),
    note: String(item?.note ?? ''),
  }
}

export async function saveNotifyConfig(env: NotifyEnv, cfg: NotifyConfig): Promise<void> {
  await env.UPTIMEFLARE_D1.prepare(
    'INSERT INTO uptimeflare (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  )
    .bind(NOTIFY_CONFIG_KEY, JSON.stringify(cfg))
    .run()
}

export function validateNotifyConfig(cfg: NotifyConfig): string | null {
  if (!cfg || typeof cfg !== 'object') return '配置格式错误'
  if (!Array.isArray(cfg.webhooks) || !Array.isArray(cfg.sctKeys)) return '配置格式错误'
  for (const item of cfg.webhooks) {
    const url = String(item?.url ?? '').trim()
    if (!url) return 'Webhook 地址不能为空'
    if (!/^https?:\/\//i.test(url)) return 'Webhook 地址必须以 http:// 或 https:// 开头'
    if (item.payload && String(item.payload).trim()) {
      try {
        const parsed = JSON.parse(String(item.payload))
        if (parsed === null || typeof parsed !== 'object') return '消息模板必须是 JSON 对象'
      } catch {
        return '消息模板不是合法的 JSON'
      }
    }
  }
  for (const item of cfg.sctKeys) {
    const key = String(item?.key ?? '').trim()
    if (!key) return 'Server酱 SendKey 不能为空'
    if (!/^[A-Za-z0-9]+$/.test(key)) return 'Server酱 SendKey 只能包含字母和数字'
  }
  return null
}

export type NotifyResult = { channel: string; status?: number; error?: string }

/** 递归替换 payload 中的 $MSG 占位符 */
function applyPlaceholders(value: any, msg: string): any {
  if (typeof value === 'string') return value.replace(/\$MSG/g, msg)
  if (Array.isArray(value)) return value.map((v) => applyPlaceholders(v, msg))
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {}
    for (const k of Object.keys(value)) out[k] = applyPlaceholders(value[k], msg)
    return out
  }
  return value
}

/** 按配置的渠道发送告警文本,返回每个渠道的结果 */
export async function sendNotifications(env: NotifyEnv, text: string): Promise<NotifyResult[]> {
  const cfg = await getNotifyConfig(env)
  const results: NotifyResult[] = []

  for (const item of cfg.webhooks) {
    const url = String(item?.url ?? '').trim()
    if (!url) continue
    try {
      let body: string
      let contentType = 'application/json'
      const payloadRaw = String(item?.payload ?? '').trim() || DEFAULT_PAYLOAD
      try {
        const templated = applyPlaceholders(JSON.parse(payloadRaw), text)
        body = JSON.stringify(templated)
      } catch {
        // 模板解析失败时退化为纯文本
        body = applyPlaceholders(payloadRaw, text)
        contentType = 'text/plain'
      }
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': contentType },
        body,
      })
      results.push({ channel: 'webhook', status: r.status })
    } catch (e) {
      results.push({ channel: 'webhook', error: String(e) })
    }
  }

  for (const item of cfg.sctKeys) {
    const key = String(item?.key ?? '').trim()
    if (!key) continue
    try {
      const qs = new URLSearchParams({ title: '狂想哨告警', desp: text })
      const r = await fetch(`https://sctapi.ftqq.com/${key}.send?${qs}`, { method: 'POST' })
      results.push({ channel: 'sct', status: r.status })
    } catch (e) {
      results.push({ channel: 'sct', error: String(e) })
    }
  }

  return results
}
