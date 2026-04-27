import { useEffect, useState, useCallback } from 'react'
import { api, type EscalationItem } from '../api'

export function EscalationPage() {
  const [items, setItems] = useState<EscalationItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const load = useCallback(() => {
    setLoading(true)
    api.getEscalations('pending')
      .then(setItems)
      .catch(e => setError(String(e)))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { load() }, [load])

  const resolve = async (id: string, action: 'approve' | 'reject') => {
    const reason = action === 'reject'
      ? window.prompt('拒否理由を入力してください (任意):') ?? undefined
      : undefined
    try {
      await api.resolveEscalation(id, action, reason)
      load()
    } catch (e) {
      setError(String(e))
    }
  }

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <h1 style={{ margin: 0 }}>エスカレーション承認</h1>
        <button onClick={load} disabled={loading} style={btnStyle('#6b7280')}>
          {loading ? '読み込み中...' : '更新'}
        </button>
      </div>
      {error && <p style={{ color: 'red' }}>{error}</p>}
      {items.length === 0 && !loading && <p style={{ color: '#6b7280' }}>承認待ちのエスカレーションはありません</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {items.map(item => (
          <div key={item.id} style={{
            background: '#fff',
            border: '1px solid #e5e7eb',
            borderRadius: 8,
            padding: 20,
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontWeight: 'bold', fontSize: 16 }}>
                  {item.decision.service} — {item.decision.method} {item.decision.path}
                </div>
                <div style={{ color: '#6b7280', fontSize: 14, marginTop: 4 }}>
                  ユーザー: {item.decision.userEmail ?? item.decision.userId}
                </div>
                {item.decision.taskContext && (
                  <div style={{ marginTop: 8, background: '#f9fafb', padding: 12, borderRadius: 4, fontSize: 14 }}>
                    タスク文脈: {item.decision.taskContext}
                  </div>
                )}
                {item.decision.reason && (
                  <div style={{ marginTop: 8, color: '#374151', fontSize: 14 }}>
                    理由: {item.decision.reason}
                  </div>
                )}
                {item.recommendedAction && (
                  <div style={{ marginTop: 8, color: '#059669', fontSize: 14 }}>
                    推奨アクション: {item.recommendedAction}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button onClick={() => resolve(item.id, 'approve')} style={btnStyle('#10b981')}>
                  承認
                </button>
                <button onClick={() => resolve(item.id, 'reject')} style={btnStyle('#ef4444')}>
                  拒否
                </button>
              </div>
            </div>
            <div style={{ marginTop: 12, fontSize: 12, color: '#9ca3af' }}>
              ID: {item.id} | 作成: {new Date(item.createdAt).toLocaleString('ja-JP')} | 有効期限: {new Date(item.expiresAt).toLocaleString('ja-JP')}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function btnStyle(color: string): React.CSSProperties {
  return {
    background: color,
    color: '#fff',
    border: 'none',
    borderRadius: 6,
    padding: '8px 16px',
    cursor: 'pointer',
    fontWeight: 'bold',
    fontSize: 14,
  }
}
