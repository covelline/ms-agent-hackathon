import { randomUUID } from 'node:crypto'

import { DataGatewayError } from '@data-gateway/shared'

import type { ProxyRequest, ProxyResponse } from './types.js'

type Row = Record<string, string>

function parseCsv(csvText: string): Row[] {
  const lines = csvText.trim().split('\n')
  if (lines.length < 2) return []
  const headers = (lines[0] ?? '').split(',').map(h => h.trim().replace(/^"|"$/g, ''))
  return lines.slice(1).map(line => {
    const values = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''))
    const row: Row = {}
    headers.forEach((h, i) => {
      row[h] = values[i] ?? ''
    })
    return row
  })
}

function filterRows(rows: Row[], query: Record<string, unknown> | undefined): Row[] {
  if (!query || Object.keys(query).length === 0) return rows
  return rows.filter(row =>
    Object.entries(query).every(([key, value]) => row[key] === String(value))
  )
}

function formatResponse(service: string, rows: Row[]): unknown {
  switch (service) {
    case 'slack':
      return { messages: rows, ok: true }
    case 'notion':
      return { results: rows, has_more: false }
    case 'calendar':
      return { value: rows, '@odata.count': rows.length }
    case 'customer-db':
      return { records: rows, total: rows.length }
    default:
      return { data: rows }
  }
}

export class GoogleSheetsProxy {
  private readonly sheetsId: string
  private readonly gidMap: Record<string, string>

  constructor() {
    this.sheetsId = process.env['GOOGLE_SHEETS_ID'] ?? ''
    this.gidMap = {
      slack: process.env['SHEETS_GID_SLACK'] ?? '0',
      notion: process.env['SHEETS_GID_NOTION'] ?? '1',
      calendar: process.env['SHEETS_GID_CALENDAR'] ?? '2',
      'customer-db': process.env['SHEETS_GID_CUSTOMER_DB'] ?? '3',
    }
  }

  async call(req: ProxyRequest): Promise<ProxyResponse> {
    if (req.method !== 'GET') {
      // Write operations are not implemented in Phase 1
      return {
        status: 200,
        data: { success: true, id: randomUUID() },
      }
    }

    if (!this.sheetsId) {
      throw new DataGatewayError('GOOGLE_SHEETS_ID is not configured', 'PROXY_CONFIG_ERROR')
    }

    const gid = this.gidMap[req.service]
    if (gid === undefined) {
      throw new DataGatewayError(`Unknown service: ${req.service}`, 'PROXY_UNKNOWN_SERVICE')
    }

    const url = `https://docs.google.com/spreadsheets/d/${this.sheetsId}/export?format=csv&gid=${gid}`

    let csvText: string
    try {
      const res = await fetch(url)
      if (!res.ok) {
        throw new DataGatewayError(`Sheets fetch failed: ${res.status}`, 'PROXY_FETCH_ERROR')
      }
      csvText = await res.text()
    } catch (err) {
      if (err instanceof DataGatewayError) throw err
      throw new DataGatewayError(`Network error: ${String(err)}`, 'PROXY_NETWORK_ERROR')
    }

    const rows = parseCsv(csvText)
    const filtered = filterRows(rows, req.query)
    const data = formatResponse(req.service, filtered)

    return { status: 200, data }
  }
}

export const googleSheetsProxy = new GoogleSheetsProxy()
