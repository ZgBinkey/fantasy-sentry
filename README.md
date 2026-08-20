# 狂想哨 FantasySentry

> 免费、无服务器的网站监控 + 状态页 + 设备告警，全部跑在 Cloudflare 免费额度内。

![License](https://img.shields.io/badge/license-MIT-blue)
![Cloudflare](https://img.shields.io/badge/Cloudflare-Free-orange)

基于 [UptimeFlare](https://github.com/lyc8503/UptimeFlare) (MIT) 二次开发，新增了**管理后台**、**设备告警入口**与**多通道通知**能力。

## 功能

- **网站监控**: 最多 50 个监控项，每分钟自动检查，HTTP/HTTPS/TCP 都支持
- **状态页**: 90 天可用率、延迟图表、故障历史、维护窗口，手机/桌面自适应
- **管理后台**: Web 界面添加/编辑/删除监控项，配置通知渠道，查看告警日志
- **设备告警入口**: 给设备一个地址，设备告警时发一个请求，直达企业微信/个人微信
- **多通道通知**: 企业微信群机器人、Server酱、自定义 Webhook，可同时多通道推送
- **告警日志**: 每次告警记录到 D1，可查询排查

## 快速开始

### 1. Fork 并部署

1. Fork 本项目到你的 GitHub
2. 在 Cloudflare 控制台创建 API Token（需要: Workers Scripts 编辑、D1 编辑、Pages 编辑、Durable Objects 编辑、Account Settings 读取）
3. 在 Fork 的仓库 Settings → Secrets 中配置:
   - CLOUDFLARE_API_TOKEN (必填)
   - CLOUDFLARE_ACCOUNT_ID (可选)
4. 在 Actions 页面手动运行 **Deploy to Cloudflare**
5. 部署完成后设置密钥:

`ash
npx wrangler secret put ALERT_KEY        # 设备调用密钥
npx wrangler secret put ADMIN_KEY        # 管理后台密钥
`

### 2. 访问

- **状态页**: https://你的项目名.pages.dev
- **管理后台**: https://你的项目名.pages.dev/admin
- **设备告警**: https://你的项目名.pages.dev/api/alert?key=ALERT_KEY&msg=告警内容&src=设备名

### 3. 管理后台

访问 /admin，输入 ADMIN_KEY 登录后可以:
- 添加/编辑/删除监控项
- 配置通知渠道（企业微信 Webhook、Server酱 SendKey、自定义 Webhook）
- 测试通知是否正常
- 查看设备告警日志

## 设备告警

任何有 HTTP 能力的设备都可以发送告警:

`ash
# GET 请求
curl "https://你的项目名.pages.dev/api/alert?key=ALERT_KEY&msg=温度过高&src=厨房传感器&level=warn"

# POST JSON
curl -X POST https://你的项目名.pages.dev/api/alert \
  -H "Content-Type: application/json" \
  -d '{"key":"ALERT_KEY","msg":"服务挂了","src":"NAS","level":"error"}'
`

参数说明:
- key: 与 ALERT_KEY 一致才放行
- msg: 告警内容（必填）
- src: 来源标识，默认 "设备"
- level: info / warn / rror

## 通知渠道

在管理后台 Web 界面配置，支持:

| 渠道 | 说明 |
|------|------|
| 企业微信群机器人 | Webhook URL，推送到企业微信群 |
| Server酱 SendKey | 推送到个人微信 |
| 自定义 Webhook | 任意 HTTP 地址，POST JSON |

可同时配置多个渠道，告警时全部推送。

## 本地开发

`ash
npm install
cd worker && npm install && cd ..

# 创建 D1 数据库
npx wrangler d1 create fantasysentry_d1
# 把返回的 database_id 填入 worker/wrangler.toml 和 wrangler.toml

# 初始化表结构
npx wrangler d1 execute fantasysentry_d1 --remote --file=init.sql

# 部署 Worker
cd worker && npx wrangler deploy && cd ..

# 构建并部署 Pages
npx vercel build
npx @cloudflare/next-on-pages --skip-build
npx wrangler pages deploy .vercel\output\static --project-name fantasysentry
`

## 技术栈

- **前端**: Next.js 14 + Mantine v7
- **后端**: Cloudflare Workers + D1 + Durable Objects
- **部署**: Cloudflare Pages + Workers
- **监控**: 每分钟 Cron 触发，支持 HTTP/HTTPS/TCP

## 致谢

- [UptimeFlare](https://github.com/lyc8503/UptimeFlare) by lyc8503 (MIT)

## License

[MIT](./LICENSE)
