import { useEffect, useState } from 'react'
import { api, type DashboardStats } from '../api'

export function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.getStats()
      .then(setStats)
      .catch(e => setError(String(e)))
  }, [])

  return (
    <div style={{ padding: 24 }}>
      <h1>Data Gateway ダッシュボード</h1>
      {error && <p style={{ color: 'red' }}>エラー: {error}</p>}
      {stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginTop: 24 }}>
          <StatCard label="承認待ちエスカレーション" value={stats.pendingEscalations} color="#f59e0b" />
          <StatCard label="今日の判断件数" value={stats.totalDecisionsToday} color="#3b82f6" />
          <StatCard label="今日の許可" value={stats.allowedToday} color="#10b981" />
          <StatCard label="今日の拒否" value={stats.deniedToday} color="#ef4444" />
          <StatCard label="今日のエスカレーション" value={stats.escalatedToday} color="#8b5cf6" />
        </div>
      )}
    </div>
  )
}

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{
      background: '#fff',
      border: '1px solid #e5e7eb',
      borderRadius: 8,
      padding: 20,
      borderLeft: `4px solid ${color}`,
    }}>
      <div style={{ fontSize: 28, fontWeight: 'bold', color }}>{value}</div>
      <div style={{ fontSize: 14, color: '#6b7280', marginTop: 4 }}>{label}</div>
    </div>
  )
}
