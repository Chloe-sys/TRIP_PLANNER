import React, { useEffect } from 'react'

export default function Toasts({ toasts = [], onDismiss }) {
  useEffect(() => {
    const timers = toasts.map(t => setTimeout(() => onDismiss(t.id), t.ttl || 3500))
    return () => timers.forEach(clearTimeout)
  }, [toasts, onDismiss])

  return (
    <div className="fixed top-4 right-4 z-50 space-y-3">
      {toasts.map(t => (
        <div key={t.id} className={`min-w-[260px] max-w-[360px] rounded-lg shadow-card px-4 py-3 text-white flex items-start gap-3 ${
          t.type === 'success' ? 'bg-[color:var(--toast-success,#28A745)]' : t.type === 'warning' ? 'bg-[color:var(--toast-warning,#FFC107)] text-black' : 'bg-[color:var(--toast-error,#ef4444)]'
        }`}>
          <div className="text-lg">{t.type === 'success' ? '✓' : t.type === 'warning' ? '⚠️' : '⛔'}</div>
          <div className="flex-1">
            <div className="font-semibold leading-tight">{t.title}</div>
            {t.message && <div className="text-sm opacity-90 mt-0.5">{t.message}</div>}
          </div>
          <button aria-label="Dismiss" className="opacity-80 hover:opacity-100" onClick={() => onDismiss(t.id)}>✕</button>
        </div>
      ))}
    </div>
  )
}
