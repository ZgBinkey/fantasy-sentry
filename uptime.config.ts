// 狂想哨 FantasySentry - 默认配置
// 完整可选项见 uptime.config.full.ts
import { MaintenanceConfig, PageConfig, WorkerConfig } from './types/config'

const pageConfig: PageConfig = {
  title: '狂想哨 · 状态页',
  logo: '/logo.svg',
  links: [
    { link: '/incidents', label: '历史故障' },
    { link: '/admin', label: '管理后台' },
  ],
}

const workerConfig: WorkerConfig = {
  kvWriteCooldownMinutes: 3,
  monitors: [
    {
      id: 'example',
      name: '示例站点 example.com',
      method: 'GET',
      target: 'https://example.com',
      expectedCodes: [200],
      timeout: 10000,
    },
  ],
  // 通知:支持同时配多个渠道(数组)
  // 示例 A:企业微信群机器人 —— 把 url 换成你自己群机器人的 webhook 地址
  // 示例 B:Server酱 —— 把 url 换成 https://sctapi.ftqq.com/你的SendKey.send
  notification: {
    webhook: [
      // {
      //   url: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=你的群机器人key',
      //   method: 'POST',
      //   payloadType: 'json',
      //   payload: { msgtype: 'text', text: { content: '$MSG' } },
      // },
      // {
      //   url: 'https://sctapi.ftqq.com/你的SendKey.send',
      //   payloadType: 'param',
      //   payload: { title: '狂想哨告警', desp: '$MSG' },
      // },
    ],
    timeZone: 'Asia/Shanghai',
    gracePeriod: 3,
  },
}

const maintenances: MaintenanceConfig[] = []

export { maintenances, pageConfig, workerConfig }
