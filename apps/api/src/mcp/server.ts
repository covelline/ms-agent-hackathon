import { randomUUID } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { ProxyInputSchema, handleProxyTool } from './tools/proxy.js'
import {
  CheckEscalationInputSchema,
  handleCheckEscalationTool,
} from './tools/check-escalation.js'
import type { User } from '@data-gateway/shared'

// ---------------------------------------------------------------------------
// Session store: one transport instance per MCP session (required for SSE)
// MCP Streamable HTTP flow:
//   1. POST /mcp  initialize      → creates session, returns JSON + mcp-session-id header
//   2. GET  /mcp  (mcp-session-id) → SSE stream for server→client notifications
//   3. POST /mcp  (mcp-session-id) → tool calls return JSON
// ---------------------------------------------------------------------------

interface SessionEntry {
  transport: WebStandardStreamableHTTPServerTransport
  userId: string
  createdAt: number
}

const sessions = new Map<string, SessionEntry>()

// Clean up sessions older than 2 hours every 30 minutes
const cleanup = setInterval(() => {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000
  for (const [id, entry] of sessions) {
    if (entry.createdAt < cutoff) sessions.delete(id)
  }
}, 30 * 60 * 1000)
// Don't keep the process alive just for this timer
if (cleanup.unref) cleanup.unref()

export function createMcpServer(user: User): McpServer {
  const server = new McpServer({
    name: 'data-gateway',
    version: '0.1.0',
  })

  server.registerTool(
    'data_gateway_proxy',
    {
      description: `Data Gateway 経由でサービスを呼び出します。
リクエストはポリシーに基づいて allow / deny / escalate されます。
エスカレーションが必要な場合は escalation_id を返します。data_gateway_check_escalation でポーリングしてください。
ポーリングは poll_after_seconds 後に行い、2〜3回ポーリングしても pending の場合はユーザーに報告してタスクを中断してください。`,
      inputSchema: ProxyInputSchema,
    },
    async (args) => {
      const result = await handleProxyTool(args, user)
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
      }
    },
  )

  server.registerTool(
    'data_gateway_check_escalation',
    {
      description: `エスカレーションのステータスを確認します。
data_gateway_proxy で escalation_pending が返った後、poll_after_seconds 秒後に呼び出してください。
approved / rejected / timeout が返ったら適切に処理してください。`,
      inputSchema: CheckEscalationInputSchema,
    },
    async (args) => {
      const result = await handleCheckEscalationTool(args)
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
      }
    },
  )

  return server
}

export async function handleMcpRequest(request: Request, user: User): Promise<Response> {
  const existingSessionId = request.headers.get('mcp-session-id')

  // Reuse existing session (GET SSE or subsequent POSTs)
  if (existingSessionId) {
    const entry = sessions.get(existingSessionId)
    if (!entry) {
      return new Response(
        JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Session not found or expired. Please reinitialize.' } }),
        { status: 404, headers: { 'Content-Type': 'application/json' } },
      )
    }
    if (entry.userId !== user.id) {
      return new Response('Forbidden', { status: 403 })
    }
    return entry.transport.handleRequest(request)
  }

  // New session: only initialize should arrive without a session ID
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
    onsessioninitialized: (sessionId) => {
      sessions.set(sessionId, {
        transport,
        userId: user.id,
        createdAt: Date.now(),
      })
    },
  })

  const server = createMcpServer(user)
  await server.connect(transport)
  return transport.handleRequest(request)
}
