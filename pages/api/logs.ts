import { NextRequest } from 'next/server'
import { handleLogs } from '@/worker/src/alert'

export const runtime = 'edge'

// 告警日志查询:GET /api/logs?key=xxx&limit=50
export default async function handler(req: NextRequest): Promise<Response> {
  return handleLogs(req, process.env as any)
}