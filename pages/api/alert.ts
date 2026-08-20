import { NextRequest } from 'next/server'
import { handleAlert } from '@/worker/src/alert'

export const runtime = 'edge'

// 国内可访问的设备告警入口:https://fantasysentry.itmax.site/api/alert
export default async function handler(req: NextRequest): Promise<Response> {
  return handleAlert(req, process.env as any)
}