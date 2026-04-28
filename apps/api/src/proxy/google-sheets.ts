import { randomUUID } from 'node:crypto'

import { DataGatewayError } from '@data-gateway/shared'

import type { ProxyRequest, ProxyResponse } from './types.js'

type Row = Record<string, string>

function parseCsvRow(line: string): string[] {
  const fields: string[] = []
  let i = 0
  while (i <= line.length) {
    if (i === line.length) {
      fields.push('')
      break
    }
    if (line[i] === '"') {
      i++ // skip opening quote
      let field = ''
      while (i < line.length) {
        if (line[i] === '"' && line[i + 1] === '"') {
          field += '"'
          i += 2
        } else if (line[i] === '"') {
          i++ // skip closing quote
          break
        } else {
          field += line[i++]
        }
      }
      fields.push(field)
      if (line[i] === ',') i++ // skip separator
    } else {
      const end = line.indexOf(',', i)
      if (end === -1) {
        fields.push(line.slice(i).trim())
        break
      }
      fields.push(line.slice(i, end).trim())
      i = end + 1
    }
  }
  return fields
}

function parseCsv(csvText: string): Row[] {
  // Strip BOM that Google Sheets adds to CSV exports
  const text = csvText.replace(/^﻿/, '').trim()
  const lines = text.split(/\r?\n/)
  if (lines.length < 2) return []
  const headers = parseCsvRow(lines[0] ?? '').map(h => h.trim())
  return lines.slice(1).filter(line => line.trim() !== '').map(line => {
    const values = parseCsvRow(line)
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

    // Extract query params from path (e.g. /conversations.history?channel=general)
    // and merge with explicit req.query (explicit takes precedence)
    const pathQuery = req.path.includes('?')
      ? Object.fromEntries(new URLSearchParams(req.path.split('?')[1] ?? ''))
      : {}
    const effectiveQuery = Object.keys(req.query ?? {}).length > 0
      ? req.query
      : Object.keys(pathQuery).length > 0 ? pathQuery : undefined

    const filtered = filterRows(rows, effectiveQuery)
    const data = formatResponse(req.service, filtered)

    return { status: 200, data }
  }
}

export const googleSheetsProxy = new GoogleSheetsProxy()
