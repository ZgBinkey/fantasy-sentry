# 狂想哨 FantasySentry

> 免费、无服务器的网站监控 + 状态页 + 设备告警入口,全部跑在 Cloudflare 免费额度内。

基于 [UptimeFlare](https://github.com/lyc8503/UptimeFlare)(MIT)二次开发,新增了**设备告警入口**与**中文微信通知**能力。

## 功能

- **网站监控**:最多 50 个监控项,每分钟自动检查,HTTP/HTTPS/TCP 都支持。
- **状态页**:90 天可用率、延迟图表、故障历史、维护窗口,手机/桌面自适应。
- **设备告警入口(新增)**:给设备一个地址,设备告警时发一个请求,告警直达你的企业微信 / 个人微信。
- **通知渠道(新增预设)**:企业微信群机器人、Server酱(个人微信)开箱即用,可同时多通道。
- **告警日志(新增)**:每次告警记录到 D1,可查询,方便排查设备抽风。
- **中文化**:默认中文界面 + 中文配置注释。

## 快速开始(10 分钟)

### 方式一:GitHub Actions 自动部署(推荐)

1. **Fork 本项目**到你的 GitHub。
2. 在 Cloudflare 控制台创建一个 API Token(需要:`Account / Workers Scripts 编辑`、`D1 编辑`、`Pages 编辑`、`Durable Objects 编辑`,外加 `Account Settings 读取`)。
3. 在你 fork 的仓库里配置 Secrets:`CLOUDFLARE_API_TOKEN`(必填)、`CLOUDFLARE_ACCOUNT_ID`(可选,不填会自动探测)。
4. 在 Actions 页面手动运行 **Deploy to Cloudflare**,等 5~10 分钟。
5. 完成后你会得到:
   - 状态页:`https://fantasysentry.pages.dev`(部署名可在 `deploy.tf` / 工作流里改)
   - Worker 告警地址:`https://fantasysentry_worker.你的用户名.workers.dev/alert`
6. 设置 Worker 密钥:

```bash
npx wrangler secret put ALERT_KEY      # 设备调用密钥
npx wrangler secret put WECOM_WEBHOOK  # 企业微信群机器人 webhook(可选)
npx wrangler secret put SCT_KEY        # Server酱 SendKey(可选)
```

   > 需要先 `npx wrangler login`。密钥也可以通过 Cloudflare 控制台 → Worker → 设置 → 变量和机密 直接填。

### 方式二:本地部署(熟悉命令行的选择)

```bash
npm install && cd worker && npm install && cd ..
npx wrangler login
npx wrangler d1 create fantasysentry_d1     # 记下 database_id,填进 worker/wrangler.toml 和 wrangler.toml
npx wrangler d1 execute fantasysentry_d1 --file=init.sql
cd worker && npx wrangler deploy
cd .. && npx @cloudflare/next-on-pages && npx wrangler pages deploy .vercel/output/static --project-name fantasysentry
npx wrangler secret put ALERT_KEY -n fantasysentry_worker
npx wrangler secret put WECOM_WEBHOOK -n fantasysentry_worker
npx wrangler secret put SCT_KEY -n fantasysentry_worker
```

## 配置监控项

编辑根目录 `uptime.config.ts`:

```ts
monitors: [
  {
    id: 'myblog',                 // 唯一 id,改了历史会重算
    name: '我的博客',
    method: 'GET',
    target: 'https://example.com',
    expectedCodes: [200],         // 期望状态码
    timeout: 10000,               // 毫秒
    responseKeyword: 'ok',        // 可选:响应必须包含的关键词
  },
]
```

## 配置通知(企微 / Server酱)

`uptime.config.ts` 里的 `notification.webhook` 支持数组,可多个通道同时推送:

```ts
notification: {
  webhook: [
    // 企业微信群机器人(把 url 换成你自己的 webhook)
    {
      url: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=你的群机器人key',
      method: 'POST',
      payloadType: 'json',
      payload: { msgtype: 'text', text: { content: '$MSG' } },
    },
    // Server酱(个人微信,把 url 换成 sctapi.ftqq.com/你的SendKey.send)
    {
      url: 'https://sctapi.ftqq.com/你的SendKey.send',
      payloadType: 'param',
      payload: { title: '狂想哨告警', desp: '$MSG' },
    },
  ],
  timeZone: 'Asia/Shanghai',
  gracePeriod: 3,   // 连续失败 3 分钟才通知,防误报
}
```

> `$MSG` 会被替换为可读的告警文本。

## 设备告警入口(核心新增)

设备(智能家居 / NAS / 树莓派 / 服务器脚本……)只要有 HTTP 能力,告警时打一个地址即可:

```bash
# 最简 GET
curl "https://fantasysentry_worker.你的用户名.workers.dev/alert?key=ALERT_KEY&msg=温度过高&src=厨房传感器"

# 支持级别
curl "https://fantasysentry_worker.你的用户名.workers.dev/alert?key=ALERT_KEY&msg=磁盘空间不足&src=NAS&level=warn"

# 也支持 POST JSON
curl -X POST https://fantasysentry_worker.你的用户名.workers.dev/alert \
  -H "Content-Type: application/json" \
  -d '{"key":"ALERT_KEY","msg":"服务挂了","src":"web","level":"error"}'
```

- `key`:与 `ALERT_KEY` 一致才放行。
- `msg`:告警内容(必填)。
- `src`:来源,默认“设备”。
- `level`:`info` / `warn` / `error`,会显示不同图标。

## 查询告警日志

```bash
curl "https://fantasysentry_worker.你的用户名.workers.dev/logs?key=ALERT_KEY&limit=50"
```

返回最近 50 条告警记录(时间、来源、内容、级别)。

## 安全说明

- `/alert` 和 `/logs` 都需要密钥,密钥不匹配直接拒绝。
- 同一密钥每分钟最多 20 条,防设备死循环轰炸。
- 通道密钥(企微 webhook、Server酱 SendKey)用 Cloudflare Secrets 保存,不写进代码。

## 授权

- 本项目基于 [UptimeFlare](https://github.com/lyc8503/UptimeFlare)(MIT)二次开发,上游版权归原作者 lyc8503 所有。
- 本项目代码同样以 [MIT](./LICENSE) 授权。
