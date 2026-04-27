import { useEffect, useState } from 'react'
import { api, type DecisionItem } from '../api'

const decisionColor: Record<string, string> = {
  allowed: '#10b981',
  denied: '#ef4444',
  escalated: '#f59e0b',
}

export function AuditPage() {
  const [items, setItems] = useState<DecisionItem[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.getDecisions(100)
      .then(setItems)
      .catch(e => setError(String(e)))
  }, [])

  return (
    <div style={{ padding: 24 }}>
      <h1>監査ログ</h1>
      {error && <p style={{ color: 'red' }}>{error}</p>}
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <thead>
          <tr style={{ background: '#f9fafb', textAlign: 'left' }}>
            {['日時', 'ユーザー', 'サービス', 'メソッド', 'パス', '判断', 'ステージ', 'LLM呼'].map(h => (
              <th key={h} style={{ padding: '10px 12px', borderBottom: '1px solid #e5e7eb' }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map(item => (
            <tr key={item.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
              <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                {new Date(item.createdAt).toLocaleString('ja-JP')}
              </td>
              <td style={{ padding: '10px 12px' }}>{item.userEmail ?? item.userId.slice(0, 8)}</td>
              <td style={{ padding: '10px 12px' }}>{item.service}</td>
              <td style={{ padding: '10px 12px' }}>{item.method}</td>
              <td style={{ padding: '10px 12px', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.path}
              </td>
              <td style={{ padding: '10px 12px' }}>
                <span style={{
                  background: decisionColor[item.decision] ?? '#6b7280',
                  color: '#fff',
                  borderRadius: 4,
                  padding: '2px 8px',
                  fontSize: 12,
                  fontWeight: 'bold',
                }}>
                  {item.decision}
                </span>
              </td>
              <td style={{ padding: '10px 12px' }}>{item.decisionStage}</td>
              <td style={{ padding: '10px 12px' }}>{item.llmCalls}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
