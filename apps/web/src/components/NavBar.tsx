import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { getStoredApiKey, setStoredApiKey } from '../api'

const links = [
  { to: '/', label: 'ダッシュボード' },
  { to: '/escalations', label: 'エスカレーション' },
  { to: '/audit', label: '監査ログ' },
]

export function NavBar() {
  const location = useLocation()
  const [apiKey, setApiKey] = useState(getStoredApiKey)
  const [editing, setEditing] = useState(!getStoredApiKey())

  const handleSave = () => {
    setStoredApiKey(apiKey)
    setEditing(false)
    window.location.reload()
  }

  return (
    <nav style={{
      background: '#1e293b',
      color: '#fff',
      padding: '0 24px',
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      height: 56,
    }}>
      <span style={{ fontWeight: 'bold', marginRight: 24, fontSize: 18 }}>Data Gateway</span>
      {links.map(link => (
        <Link
          key={link.to}
          to={link.to}
          style={{
            color: location.pathname === link.to ? '#fff' : '#94a3b8',
            textDecoration: 'none',
            padding: '4px 12px',
            borderRadius: 4,
            background: location.pathname === link.to ? '#334155' : 'transparent',
            fontSize: 14,
          }}
        >
          {link.label}
        </Link>
      ))}
      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
        {editing ? (
          <>
            <input
              type="password"
              placeholder="Admin API Key"
              value={apiKey}
              onChange={e => setApiKey(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSave()}
              style={{
                padding: '4px 8px',
                borderRadius: 4,
                border: 'none',
                fontSize: 13,
                width: 260,
              }}
              autoFocus
            />
            <button
              onClick={handleSave}
              style={{ padding: '4px 10px', borderRadius: 4, border: 'none', cursor: 'pointer', background: '#3b82f6', color: '#fff', fontSize: 13 }}
            >
              保存
            </button>
          </>
        ) : (
          <button
            onClick={() => setEditing(true)}
            style={{ padding: '4px 10px', borderRadius: 4, border: 'none', cursor: 'pointer', background: '#334155', color: '#94a3b8', fontSize: 13 }}
          >
            API Key: {apiKey ? `${apiKey.slice(0, 14)}...` : '未設定'}
          </button>
        )}
      </div>
    </nav>
  )
}
