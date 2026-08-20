import { useEffect, useState } from 'react'
import Head from 'next/head'
import { Inter } from 'next/font/google'
import {
  Alert, Badge, Box, Button, Card, Center, Code, Container, Group, Modal, NumberInput,
  PasswordInput, Select, SimpleGrid, Switch, Table, Text, TextInput, Textarea, Title, Tooltip,
} from '@mantine/core'
import {
  IconAlertTriangle, IconBell, IconCircleCheck, IconExternalLink, IconHistory, IconLock,
  IconLogout, IconPencil, IconPlus, IconRefresh, IconTerminal2, IconTrash,
} from '@tabler/icons-react'
import Header from '@/components/Header'
import Footer from '@/components/Footer'
import { pageConfig } from '@/uptime.config'

const inter = Inter({ subsets: ['latin'] })

const STATUS_STORAGE_KEY = 'fs_admin_key'
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']

type MonitorItem = {
  id: string
  name: string
  method: string
  target: string
  expectedCodes?: number[]
  timeout: number
  headers?: Record<string, string | number>
  body?: string
  responseKeyword?: string
  responseForbiddenKeyword?: string
  tooltip?: string
  statusPageLink?: string
  hideLatencyChart?: boolean
  status: { up: boolean | null; latency: number | null; message: string }
}

type FormState = {
  id: string
  name: string
  method: string
  target: string
  timeout: number | string
  expectedCodes: string
  headers: string
  body: string
  responseKeyword: string
  responseForbiddenKeyword: string
  tooltip: string
  statusPageLink: string
  hideLatencyChart: boolean
}

function emptyForm(): FormState {
  return {
    id: '',
    name: '',
    method: 'GET',
    target: '',
    timeout: 10000,
    expectedCodes: '',
    headers: '',
    body: '',
    responseKeyword: '',
    responseForbiddenKeyword: '',
    tooltip: '',
    statusPageLink: '',
    hideLatencyChart: false,
  }
}

function formFromMonitor(m: MonitorItem): FormState {
  return {
    id: m.id,
    name: m.name,
    method: m.method,
    target: m.target,
    timeout: m.timeout ?? 10000,
    expectedCodes: (m.expectedCodes || []).join(', '),
    headers: m.headers && Object.keys(m.headers).length ? JSON.stringify(m.headers, null, 2) : '',
    body: m.body || '',
    responseKeyword: m.responseKeyword || '',
    responseForbiddenKeyword: m.responseForbiddenKeyword || '',
    tooltip: m.tooltip || '',
    statusPageLink: m.statusPageLink || '',
    hideLatencyChart: !!m.hideLatencyChart,
  }
}

type WebhookItem = { url: string; note: string; payload?: string }
type SctItem = { key: string; note: string }

export default function AdminPage() {
  const [key, setKey] = useState('')
  const [authed, setAuthed] = useState(false)
  const [checking, setChecking] = useState(false)
  const [loginError, setLoginError] = useState('')

  const [monitors, setMonitors] = useState<MonitorItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const [notify, setNotify] = useState<{ webhooks: WebhookItem[]; sctKeys: SctItem[] }>({
    webhooks: [],
    sctKeys: [],
  })
  const [notifyMsg, setNotifyMsg] = useState('')
  const [notifyErr, setNotifyErr] = useState('')
  const [notifySaving, setNotifySaving] = useState(false)
  const [notifyTesting, setNotifyTesting] = useState(false)

  // 新增/编辑 Webhook 与 Server酱 的弹窗状态
  const [whModal, setWhModal] = useState(false)
  const [whEditIndex, setWhEditIndex] = useState<number | null>(null)
  const [whForm, setWhForm] = useState({ url: '', note: '', payload: '' })
  const [sctModal, setSctModal] = useState(false)
  const [sctEditIndex, setSctEditIndex] = useState<number | null>(null)
  const [sctForm, setSctForm] = useState({ key: '', note: '' })

  const siteOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://fantasysentry.itmax.site'
  const alertUrl = siteOrigin + '/api/alert'

  async function fetchMonitors(k: string): Promise<boolean> {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/admin/monitors', { headers: { 'x-admin-key': k } })
      const data = (await res.json()) as any
      if (!res.ok) throw new Error(data.error || '加载失败')
      setMonitors(data.monitors || [])
      return true
    } catch (e: any) {
      setError(String(e?.message || e))
      return false
    } finally {
      setLoading(false)
    }
  }

  async function loadNotify() {
    try {
      const res = await fetch('/api/admin/notify', { headers: { 'x-admin-key': key } })
      const data = (await res.json()) as any
      if (res.ok && data.config) {
        setNotify({
          webhooks: (data.config.webhooks || []).map((w: any) => ({
            url: w.url ?? '',
            note: w.note ?? '',
            payload: w.payload ?? '',
          })),
          sctKeys: (data.config.sctKeys || []).map((s: any) => ({
            key: s.key ?? '',
            note: s.note ?? '',
          })),
        })
      }
    } catch (e) {
      /* 忽略加载失败 */
    }
  }

  useEffect(() => {
    const saved = sessionStorage.getItem(STATUS_STORAGE_KEY)
    if (saved) {
      setKey(saved)
      setAuthed(true)
      fetchMonitors(saved)
      loadNotify()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey])

  async function handleLogin() {
    setLoginError('')
    setChecking(true)
    const ok = await fetchMonitors(key)
    setChecking(false)
    if (ok) {
      setAuthed(true)
      sessionStorage.setItem(STATUS_STORAGE_KEY, key)
      loadNotify()
    } else {
      setLoginError('密钥错误,请检查后重试')
    }
  }

  function handleLogout() {
    sessionStorage.removeItem(STATUS_STORAGE_KEY)
    setAuthed(false)
    setKey('')
    setMonitors([])
    setLoginError('')
  }

  function openCreate() {
    setForm(emptyForm())
    setEditingId(null)
    setFormError('')
    setModalOpen(true)
  }

  function openEdit(m: MonitorItem) {
    setForm(formFromMonitor(m))
    setEditingId(m.id)
    setFormError('')
    setModalOpen(true)
  }

  async function handleSave() {
    setSaving(true)
    setFormError('')
    try {
      const res = await fetch('/api/admin/monitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
        body: JSON.stringify(form),
      })
      const data = (await res.json()) as any
      if (!res.ok) throw new Error(data.error || '保存失败')
      setModalOpen(false)
      setRefreshKey((n) => n + 1)
    } catch (e: any) {
      setFormError(String(e?.message || e))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id: string, name: string) {
    if (!window.confirm(`确定删除监控「${name}」吗?该监控的历史数据也会一并清理。`)) return
    setError('')
    try {
      const res = await fetch(`/api/admin/monitors?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'x-admin-key': key },
      })
      const data = (await res.json()) as any
      if (!res.ok) throw new Error(data.error || '删除失败')
      setRefreshKey((n) => n + 1)
    } catch (e: any) {
      setError(String(e?.message || e))
    }
  }

  // ---------- 通知渠道:Webhook 列表操作 ----------
  function openAddWebhook() {
    setWhForm({ url: '', note: '', payload: '' })
    setWhEditIndex(null)
    setWhModal(true)
  }

  function openEditWebhook(index: number) {
    const item = notify.webhooks[index]
    setWhForm({ url: item.url, note: item.note, payload: item.payload ?? '' })
    setWhEditIndex(index)
    setWhModal(true)
  }

  function handleSaveWebhook() {
    const url = whForm.url.trim()
    if (!/^https?:\/\//i.test(url)) {
      setNotifyErr('Webhook 地址必须以 http:// 或 https:// 开头')
      return
    }
    setNotifyErr('')
    const item: WebhookItem = { url, note: whForm.note.trim(), payload: whForm.payload.trim() || undefined }
    setNotify((prev) => {
      const webhooks = [...prev.webhooks]
      if (whEditIndex === null) webhooks.push(item)
      else webhooks[whEditIndex] = item
      return { ...prev, webhooks }
    })
    setWhModal(false)
  }

  function handleDeleteWebhook(index: number) {
    setNotify((prev) => ({ ...prev, webhooks: prev.webhooks.filter((_, i) => i !== index) }))
  }

  // ---------- 通知渠道:Server酱 列表操作 ----------
  function openAddSct() {
    setSctForm({ key: '', note: '' })
    setSctEditIndex(null)
    setSctModal(true)
  }

  function openEditSct(index: number) {
    const item = notify.sctKeys[index]
    setSctForm({ key: item.key, note: item.note })
    setSctEditIndex(index)
    setSctModal(true)
  }

  function handleSaveSct() {
    const keyVal = sctForm.key.trim()
    if (!/^[A-Za-z0-9]+$/.test(keyVal)) {
      setNotifyErr('SendKey 只能包含字母和数字')
      return
    }
    setNotifyErr('')
    const item: SctItem = { key: keyVal, note: sctForm.note.trim() }
    setNotify((prev) => {
      const sctKeys = [...prev.sctKeys]
      if (sctEditIndex === null) sctKeys.push(item)
      else sctKeys[sctEditIndex] = item
      return { ...prev, sctKeys }
    })
    setSctModal(false)
  }

  function handleDeleteSct(index: number) {
    setNotify((prev) => ({ ...prev, sctKeys: prev.sctKeys.filter((_, i) => i !== index) }))
  }  // ---------- 保存 / 测试 ----------
  async function handleSaveNotify() {
    setNotifyMsg('')
    setNotifyErr('')
    setNotifySaving(true)
    try {
      const res = await fetch('/api/admin/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
        body: JSON.stringify({
          webhooks: notify.webhooks,
          sctKeys: notify.sctKeys,
        }),
      })
      const data = (await res.json()) as any
      if (!res.ok) throw new Error(data.error || '保存失败')
      setNotifyMsg('通知设置已保存,立即生效')
    } catch (e: any) {
      setNotifyErr(String(e?.message || e))
    } finally {
      setNotifySaving(false)
    }
  }

  async function handleTestNotify() {
    setNotifyMsg('')
    setNotifyErr('')
    setNotifyTesting(true)
    try {
      const res = await fetch('/api/admin/notify?test=1', {
        method: 'POST',
        headers: { 'x-admin-key': key },
      })
      const data = (await res.json()) as any
      if (!res.ok) throw new Error(data.error || '测试失败')
      const results = data.results || []
      if (results.length === 0) {
        setNotifyErr(data.warning || '没有可用的通知渠道,请先添加并保存配置')
      } else {
        setNotifyMsg('测试成功: ' + results.map((r: any) => r.channel + (r.status ? ' ' + r.status : '')).join(', '))
      }
    } catch (e: any) {
      setNotifyErr(String(e?.message || e))
    } finally {
      setNotifyTesting(false)
    }
  }

  const upCount = monitors.filter((m) => m.status.up === true).length
  const downCount = monitors.filter((m) => m.status.up === false).length

  return (
    <>
      <Head>
        <title>管理后台 · {pageConfig.title}</title>
        <link rel="icon" href={pageConfig.favicon ?? '/favicon.png'} />
      </Head>
      <main className={inter.className}>
        <Header />
        <Container size="md" py="xl">
          <Group justify="space-between" mb="md" wrap="wrap">
            <Title order={2}>监控管理后台</Title>
            {authed && (
              <Button variant="default" leftSection={<IconLogout size={16} />} onClick={handleLogout}>
                退出登录
              </Button>
            )}
          </Group>

          {!authed && (
            <Center mih="60vh">
              <Card shadow="sm" p="xl" radius="md" withBorder style={{ width: '100%', maxWidth: 420 }}>
                <Group mb="md" justify="center">
                  <IconLock size={28} color="var(--mantine-color-indigo-6)" />
                </Group>
                <Title order={4} ta="center" mb="xs">
                  管理员登录
                </Title>
                <Text size="sm" c="dimmed" ta="center" mb="lg">
                  请输入你的后台密钥(部署时设置的 ALERT_KEY / ADMIN_KEY)
                </Text>
                <PasswordInput
                  placeholder="后台密钥"
                  value={key}
                  onChange={(e) => setKey(e.currentTarget.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
                  mb="sm"
                />
                {loginError && (
                  <Text size="sm" c="red" mb="sm">
                    {loginError}
                  </Text>
                )}
                <Button fullWidth onClick={handleLogin} loading={checking}>
                  进入后台
                </Button>
              </Card>
            </Center>
          )}

          {authed && (
            <>
              <Group mb="md" gap="sm" wrap="wrap">
                <Badge size="lg" color={downCount > 0 ? 'red' : 'green'} leftSection={<IconCircleCheck size={14} />}>
                  在线 {upCount} / {monitors.length}
                </Badge>
                {downCount > 0 && (
                  <Badge size="lg" color="red" leftSection={<IconAlertTriangle size={14} />}>
                    故障 {downCount}
                  </Badge>
                )}
                <Button variant="default" leftSection={<IconRefresh size={16} />} onClick={() => setRefreshKey((n) => n + 1)} loading={loading}>
                  刷新
                </Button>
                <Button leftSection={<IconPlus size={16} />} onClick={openCreate}>
                  新增监控
                </Button>
              </Group>

              {error && (
                <Alert color="red" mb="md" icon={<IconAlertTriangle size={16} />}>
                  {error}
                </Alert>
              )}

              <Alert color="blue" mb="md" icon={<IconBell size={16} />}>
                Worker 每分钟自动检查一次所有监控项,新增/修改/删除会在 1 分钟内自动生效,无需重新部署。
              </Alert>

              <Card shadow="sm" p="md" radius="md" withBorder>
                {monitors.length === 0 ? (
                  <Center py="lg">
                    <Text c="dimmed">还没有任何监控,点击「新增监控」开始配置。</Text>
                  </Center>
                ) : (
                  <Box style={{ overflowX: 'auto' }}>
                    <Table striped highlightOnHover verticalSpacing="sm">
                      <Table.Thead>
                        <Table.Tr>
                          <Table.Th>名称</Table.Th>
                          <Table.Th>目标</Table.Th>
                          <Table.Th>方法</Table.Th>
                          <Table.Th>状态</Table.Th>
                          <Table.Th>延迟</Table.Th>
                          <Table.Th style={{ width: 130 }}>操作</Table.Th>
                        </Table.Tr>
                      </Table.Thead>
                      <Table.Tbody>
                        {monitors.map((m) => (
                          <Table.Tr key={m.id}>
                            <Table.Td>
                              <Text fw={600}>{m.name}</Text>
                              <Text size="xs" c="dimmed">
                                {m.id}
                              </Text>
                            </Table.Td>
                            <Table.Td>
                              <a href={m.target} target="_blank" rel="noreferrer" style={{ wordBreak: 'break-all' }}>
                                {m.target} <IconExternalLink size={12} style={{ verticalAlign: 'middle' }} />
                              </a>
                            </Table.Td>
                            <Table.Td>
                              <Badge variant="light" color="gray">
                                {m.method}
                              </Badge>
                            </Table.Td>
                            <Table.Td>
                              {m.status.up === null ? (
                                <Badge variant="light" color="gray">
                                  等待检查
                                </Badge>
                              ) : m.status.up ? (
                                <Badge color="green">在线</Badge>
                              ) : (
                                <Tooltip label={m.status.message} withArrow>
                                  <Badge color="red">故障</Badge>
                                </Tooltip>
                              )}
                            </Table.Td>
                            <Table.Td>{m.status.latency !== null ? `${m.status.latency} ms` : '-'}</Table.Td>
                            <Table.Td>
                              <Group gap="xs" wrap="nowrap">
                                <Button size="xs" variant="light" leftSection={<IconPencil size={14} />} onClick={() => openEdit(m)}>
                                  编辑
                                </Button>
                                <Button size="xs" variant="light" color="red" leftSection={<IconTrash size={14} />} onClick={() => handleDelete(m.id, m.name)}>
                                  删除
                                </Button>
                              </Group>
                            </Table.Td>
                          </Table.Tr>
                        ))}
                      </Table.Tbody>
                    </Table>
                  </Box>
                )}
              </Card>              <Card shadow="sm" p="md" radius="md" withBorder mt="lg">
                <Group mb="xs" justify="space-between" wrap="wrap">
                  <Group gap="xs">
                    <IconBell size={20} color="var(--mantine-color-indigo-6)" />
                    <Title order={4}>通知设置(推送渠道)</Title>
                  </Group>
                  <Group gap="xs">
                    <Button variant="default" size="xs" leftSection={<IconBell size={14} />} onClick={handleTestNotify} loading={notifyTesting}>
                      发送测试
                    </Button>
                    <Button size="xs" leftSection={<IconLock size={14} />} onClick={handleSaveNotify} loading={notifySaving}>
                      保存通知设置
                    </Button>
                  </Group>
                </Group>
                <Text size="sm" c="dimmed" mb="md">
                  兼容任意 Webhook(企业微信、云之家、钉钉、飞书自定义机器人等,POST JSON)与 Server酱。配置后,监控状态变化和设备告警都会推送到这些渠道,保存立即生效。
                </Text>

                <Group justify="space-between" mb="xs" wrap="wrap">
                  <Text fw={600} size="sm">
                    通用 Webhook
                  </Text>
                  <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={openAddWebhook}>
                    添加 Webhook
                  </Button>
                </Group>
                {notify.webhooks.length === 0 ? (
                  <Text size="sm" c="dimmed" mb="md">
                    还没有 Webhook,点击「添加 Webhook」配置第一个(例如你的企业微信/云之家机器人地址)。
                  </Text>
                ) : (
                  <Table striped highlightOnHover verticalSpacing="xs" mb="md">
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th style={{ width: 160 }}>备注</Table.Th>
                        <Table.Th>Webhook 地址</Table.Th>
                        <Table.Th style={{ width: 130 }}>操作</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {notify.webhooks.map((w, i) => (
                        <Table.Tr key={i}>
                          <Table.Td>
                            <Text size="sm" fw={500}>
                              {w.note || '(未命名)'}
                            </Text>
                            {w.payload && (
                              <Text size="xs" c="dimmed" style={{ wordBreak: 'break-all' }}>
                                {w.payload}
                              </Text>
                            )}
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm" style={{ wordBreak: 'break-all' }}>
                              {w.url}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Group gap="xs" wrap="nowrap">
                              <Button size="xs" variant="light" leftSection={<IconPencil size={14} />} onClick={() => openEditWebhook(i)}>
                                编辑
                              </Button>
                              <Button size="xs" variant="light" color="red" leftSection={<IconTrash size={14} />} onClick={() => handleDeleteWebhook(i)}>
                                删除
                              </Button>
                            </Group>
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                )}

                <Group justify="space-between" mb="xs" wrap="wrap">
                  <Text fw={600} size="sm">
                    Server酱 SendKey
                  </Text>
                  <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={openAddSct}>
                    添加 SendKey
                  </Button>
                </Group>
                {notify.sctKeys.length === 0 ? (
                  <Text size="sm" c="dimmed">
                    还没有 SendKey,点击「添加 SendKey」配置(在 sct.ftqq.com 登录后获取)。
                  </Text>
                ) : (
                  <Table striped highlightOnHover verticalSpacing="xs">
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th style={{ width: 160 }}>备注</Table.Th>
                        <Table.Th>SendKey</Table.Th>
                        <Table.Th style={{ width: 130 }}>操作</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {notify.sctKeys.map((s, i) => (
                        <Table.Tr key={i}>
                          <Table.Td>
                            <Text size="sm" fw={500}>
                              {s.note || '(未命名)'}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm" style={{ wordBreak: 'break-all' }}>
                              {s.key}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Group gap="xs" wrap="nowrap">
                              <Button size="xs" variant="light" leftSection={<IconPencil size={14} />} onClick={() => openEditSct(i)}>
                                编辑
                              </Button>
                              <Button size="xs" variant="light" color="red" leftSection={<IconTrash size={14} />} onClick={() => handleDeleteSct(i)}>
                                删除
                              </Button>
                            </Group>
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                )}

                {notifyMsg && (
                  <Alert color="green" mt="md" icon={<IconCircleCheck size={16} />}>
                    {notifyMsg}
                  </Alert>
                )}
                {notifyErr && (
                  <Alert color="red" mt="md" icon={<IconAlertTriangle size={16} />}>
                    {notifyErr}
                  </Alert>
                )}
              </Card>              <Card shadow="sm" p="md" radius="md" withBorder mt="lg">
                <Group mb="xs">
                  <IconTerminal2 size={20} color="var(--mantine-color-indigo-6)" />
                  <Title order={4}>设备告警接入</Title>
                </Group>
                <Text size="sm" c="dimmed" mb="sm">
                  把下面这个地址配置到你的设备/脚本里,有告警时请求它,通知渠道(Webhook/Server酱)就会收到消息并记录日志。
                </Text>
                <Box mb="xs">
                  <Text size="xs" c="dimmed" mb={4}>
                    写入地址(需带密钥):
                  </Text>
                  <Code block>{`GET  ${alertUrl}?key=${key || '你的密钥'}&msg=网关掉线了&src=书房路由器&level=error`}</Code>
                </Box>
                <Box mb="xs">
                  <Text size="xs" c="dimmed" mb={4}>
                    或者用 POST JSON:
                  </Text>
                  <Code block>{`curl -X POST '${alertUrl}' -H 'Content-Type: application/json' -d '{"key":"${key || '你的密钥'}","msg":"温度过高 85°C","src":"NAS","level":"warn"}'`}</Code>
                </Box>
                <Box>
                  <Text size="xs" c="dimmed" mb={4}>
                    查询告警日志:
                  </Text>
                  <Code block>{`${siteOrigin}/api/logs?key=${key || '你的密钥'}&limit=20`}</Code>
                </Box>
              </Card>

              <Modal opened={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? '编辑监控' : '新增监控'} size="lg">
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <TextInput
                    label="ID(唯一标识,只能含字母数字-_)*"
                    description={editingId ? '编辑时不可修改' : '例如: my-website'}
                    value={form.id}
                    onChange={(e) => setForm({ ...form, id: e.currentTarget.value })}
                    disabled={!!editingId}
                    required
                  />
                  <TextInput
                    label="名称 *"
                    placeholder="例如: 我的网站"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.currentTarget.value })}
                    required
                  />
                  <Select
                    label="请求方法"
                    data={METHODS}
                    value={form.method}
                    onChange={(v) => setForm({ ...form, method: v || 'GET' })}
                  />
                  <NumberInput
                    label="超时时间(毫秒)"
                    min={1000}
                    max={60000}
                    step={1000}
                    value={form.timeout}
                    onChange={(v) => setForm({ ...form, timeout: v })}
                  />
                </SimpleGrid>
                <TextInput
                  label="目标地址 *"
                  placeholder="https://example.com"
                  value={form.target}
                  onChange={(e) => setForm({ ...form, target: e.currentTarget.value })}
                  mt="sm"
                  required
                />
                <SimpleGrid cols={{ base: 1, sm: 2 }} mt="sm">
                  <TextInput
                    label="期望状态码(逗号分隔,留空表示 2xx)"
                    placeholder="200, 301"
                    value={form.expectedCodes}
                    onChange={(e) => setForm({ ...form, expectedCodes: e.currentTarget.value })}
                  />
                  <TextInput
                    label="备注(鼠标悬停显示)"
                    placeholder="生产环境主站"
                    value={form.tooltip}
                    onChange={(e) => setForm({ ...form, tooltip: e.currentTarget.value })}
                  />
                </SimpleGrid>
                <Textarea
                  label="请求头(JSON,可选)"
                  placeholder={'{"Authorization": "Bearer xxx"}'}
                  value={form.headers}
                  onChange={(e) => setForm({ ...form, headers: e.currentTarget.value })}
                  mt="sm"
                  autosize
                  minRows={1}
                  maxRows={4}
                />
                <Textarea
                  label="请求体(可选,非 GET 请求时发送)"
                  placeholder='{"hello":"world"}'
                  value={form.body}
                  onChange={(e) => setForm({ ...form, body: e.currentTarget.value })}
                  mt="sm"
                  autosize
                  minRows={1}
                  maxRows={4}
                />
                <SimpleGrid cols={{ base: 1, sm: 2 }} mt="sm">
                  <TextInput
                    label="必须包含的关键字(可选)"
                    placeholder="例如: OK"
                    value={form.responseKeyword}
                    onChange={(e) => setForm({ ...form, responseKeyword: e.currentTarget.value })}
                  />
                  <TextInput
                    label="禁止包含的关键字(可选)"
                    placeholder="例如: ERROR"
                    value={form.responseForbiddenKeyword}
                    onChange={(e) => setForm({ ...form, responseForbiddenKeyword: e.currentTarget.value })}
                  />
                  <TextInput
                    label="状态页链接(可选)"
                    placeholder="https://status.example.com"
                    value={form.statusPageLink}
                    onChange={(e) => setForm({ ...form, statusPageLink: e.currentTarget.value })}
                  />
                  <Box pt="xl">
                    <Switch
                      label="隐藏延迟图表"
                      checked={form.hideLatencyChart}
                      onChange={(e) => setForm({ ...form, hideLatencyChart: e.currentTarget.checked })}
                    />
                  </Box>
                </SimpleGrid>

                {formError && (
                  <Text size="sm" c="red" mt="sm">
                    {formError}
                  </Text>
                )}
                <Group justify="end" mt="lg">
                  <Button variant="default" onClick={() => setModalOpen(false)}>
                    取消
                  </Button>
                  <Button onClick={handleSave} loading={saving}>
                    保存
                  </Button>
                </Group>
              </Modal>              <Modal opened={whModal} onClose={() => setWhModal(false)} title={whEditIndex === null ? '添加 Webhook' : '编辑 Webhook'}>
                <TextInput
                  label="Webhook 地址 *"
                  placeholder="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..."
                  value={whForm.url}
                  onChange={(e) => setWhForm({ ...whForm, url: e.currentTarget.value })}
                  mb="sm"
                />
                <TextInput
                  label="备注(可选)"
                  placeholder="例如: 企业微信-运维群 / 云之家"
                  value={whForm.note}
                  onChange={(e) => setWhForm({ ...whForm, note: e.currentTarget.value })}
                  mb="sm"
                />
                <Textarea
                  label="消息模板(可选,JSON,支持 $MSG 占位符)"
                  description='留空使用默认: {"msgtype":"text","text":{"content":"$MSG"}}'
                  placeholder={'{"msgtype":"text","text":{"content":"$MSG"}}'}
                  value={whForm.payload}
                  onChange={(e) => setWhForm({ ...whForm, payload: e.currentTarget.value })}
                  autosize
                  minRows={2}
                  maxRows={5}
                />
                {notifyErr && whModal && (
                  <Text size="sm" c="red" mt="sm">
                    {notifyErr}
                  </Text>
                )}
                <Group justify="end" mt="lg">
                  <Button variant="default" onClick={() => setWhModal(false)}>
                    取消
                  </Button>
                  <Button onClick={handleSaveWebhook}>确定</Button>
                </Group>
              </Modal>

              <Modal opened={sctModal} onClose={() => setSctModal(false)} title={sctEditIndex === null ? '添加 SendKey' : '编辑 SendKey'}>
                <TextInput
                  label="SendKey *"
                  placeholder="SCT123456..."
                  value={sctForm.key}
                  onChange={(e) => setSctForm({ ...sctForm, key: e.currentTarget.value })}
                  mb="sm"
                />
                <TextInput
                  label="备注(可选)"
                  placeholder="例如: 我的微信"
                  value={sctForm.note}
                  onChange={(e) => setSctForm({ ...sctForm, note: e.currentTarget.value })}
                  mb="sm"
                />
                {notifyErr && sctModal && (
                  <Text size="sm" c="red" mt="sm">
                    {notifyErr}
                  </Text>
                )}
                <Group justify="end" mt="lg">
                  <Button variant="default" onClick={() => setSctModal(false)}>
                    取消
                  </Button>
                  <Button onClick={handleSaveSct}>确定</Button>
                </Group>
              </Modal>
            </>
          )}

          <Box mt="xl">
            <Group gap="xs" justify="center">
              <IconHistory size={14} />
              <Text size="sm" c="dimmed" ta="center">
                后台地址:{siteOrigin}/admin · 小提示:收藏本页,密钥保存在本浏览器中
              </Text>
            </Group>
          </Box>
        </Container>
        <Footer />
      </main>
    </>
  )
}