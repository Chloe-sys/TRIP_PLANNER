import React, { useEffect, useMemo, useState } from 'react'
import axios from 'axios'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

function Row({ t, onOpen }) {
  return (
    <tr className="border-b last:border-b-0">
      <td className="px-3 py-2 font-mono text-xs">{t.document_id}</td>
      <td className="px-3 py-2 whitespace-nowrap">{new Date(t.generated_at).toLocaleString()}</td>
      <td className="px-3 py-2 whitespace-nowrap">{new Date(t.start_datetime).toLocaleString()}</td>
      <td className="px-3 py-2">{t.current_location}</td>
      <td className="px-3 py-2">{t.dropoff_location}</td>
      <td className="px-3 py-2 text-right">{Math.round(t.distance_miles)}</td>
      <td className="px-3 py-2 text-center"><span className={`text-[11px] px-2 py-0.5 rounded-full ${t.all_compliant ? 'bg-green-600/90 text-white' : 'bg-yellow-500/90'}`}>{t.all_compliant ? 'COMPLIANT' : 'REVIEW'}</span></td>
      <td className="px-3 py-2 text-center">{t.has_pdf ? '✓' : '—'}</td>
      <td className="px-3 py-2 text-right">
        <button className="text-xs px-2 py-1 rounded bg-white border" onClick={() => onOpen(t.document_id)}>View</button>
      </td>
    </tr>
  )
}

function DetailModal({ documentId, onClose }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!documentId) return
    setLoading(true)
    setError('')
    axios.get(`${API_BASE}/api/trips/${encodeURIComponent(documentId)}?include_pdf=true`).then(r => {
      setData(r.data)
    }).catch(e => {
      setError('Failed to load trip')
    }).finally(() => setLoading(false))
  }, [documentId])

  const downloadStoredPdf = () => {
    if (!data?.pdf_data_uri) return
    const a = document.createElement('a')
    a.href = data.pdf_data_uri
    a.download = `${data.document_id}.pdf`
    a.click()
  }

  if (!documentId) return null
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/50" onClick={onClose}></div>
      <div className="absolute inset-x-4 md:inset-x-16 lg:inset-x-32 top-10 bottom-10 bg-white rounded-xl shadow-2xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 bg-navy-900 text-white flex items-center justify-between">
          <div className="font-semibold">Trip Details — {documentId}</div>
          <div className="flex items-center gap-2">
            <button className="bg-white/10 hover:bg-white/20 px-3 py-1 rounded" disabled={!data?.pdf_data_uri} onClick={downloadStoredPdf}>Download Stored PDF</button>
            <button className="ml-2 bg-white/10 hover:bg-white/20 px-3 py-1 rounded" onClick={onClose}>✕</button>
          </div>
        </div>
        <div className="flex-1 overflow-auto p-4">
          {loading && <div>Loading…</div>}
          {error && <div className="text-red-600">{error}</div>}
          {data && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <Info label="Generated" value={new Date(data.generated_at).toLocaleString()} />
                <Info label="Start" value={new Date(data.start_datetime).toLocaleString()} />
                <Info label="From" value={data.current_location} />
                <Info label="Pickup" value={data.pickup_location} />
                <Info label="Dropoff" value={data.dropoff_location} />
                <Info label="Miles" value={`${Math.round(data.distance_miles)} mi`} />
              </div>
              <div>
                <div className="font-semibold mb-2">Stops</div>
                <div className="rounded border overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-100">
                      <tr>
                        <th className="px-2 py-1 text-left">Type</th>
                        <th className="px-2 py-1 text-left">At</th>
                        <th className="px-2 py-1 text-left">Label</th>
                        <th className="px-2 py-1 text-right">Duration</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.stops||[]).map((s, i) => (
                        <tr key={i} className="border-t">
                          <td className="px-2 py-1">{s.type}</td>
                          <td className="px-2 py-1 whitespace-nowrap">{new Date(s.at).toLocaleString()}</td>
                          <td className="px-2 py-1">{s.label || '—'}</td>
                          <td className="px-2 py-1 text-right">{s.duration_minutes || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div>
                <div className="font-semibold mb-2">Logs</div>
                <div className="space-y-3">
                  {(data.logs||[]).map((l, idx) => (
                    <div key={idx} className="rounded border">
                      <div className="px-3 py-2 bg-navy-800 text-white flex items-center justify-between">
                        <div className="font-semibold">Day {l.day} — {l.date}</div>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${l.compliant ? 'bg-green-600/90' : 'bg-yellow-500/90'}`}>{l.compliant ? 'COMPLIANT' : 'REVIEW'}</span>
                      </div>
                      <div className="p-3">
                        {l.svg_data_uri ? (
                          <img src={l.svg_data_uri} alt={`Day ${l.day}`} className="w-full rounded border" />
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Info({ label, value }) {
  return (
    <div>
      <div className="text-[11px] text-textSecondary uppercase tracking-wide">{label}</div>
      <div className="font-semibold mt-0.5">{value}</div>
    </div>
  )
}

export default function History() {
  const [rows, setRows] = useState([])
  const [count, setCount] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [q, setQ] = useState('')
  const [compliant, setCompliant] = useState('') // '', 'true', 'false'
  const [loading, setLoading] = useState(false)
  const [openId, setOpenId] = useState(null)

  const fetchData = () => {
    setLoading(true)
    const params = new URLSearchParams()
    params.set('page', String(page))
    params.set('page_size', String(pageSize))
    if (q.trim()) params.set('q', q.trim())
    if (compliant) params.set('compliant', compliant)
    axios.get(`${API_BASE}/api/trips?${params.toString()}`).then(r => {
      setRows(r.data.results || [])
      setCount(r.data.count || 0)
    }).finally(() => setLoading(false))
  }

  useEffect(() => { fetchData() /* eslint-disable-line */ }, [page, pageSize, compliant])

  const totalPages = Math.max(1, Math.ceil(count / pageSize))

  return (
    <div className="max-w-6xl mx-auto p-4 space-y-4">
      <div className="flex flex-col sm:flex-row gap-2 sm:items-end justify-between">
        <div className="flex items-end gap-2">
          <div>
            <div className="text-[11px] uppercase text-textSecondary">Search</div>
            <input value={q} onChange={e=>setQ(e.target.value)} className="border rounded px-2 py-1" placeholder="Document ID or city" />
          </div>
          <button className="px-3 py-1 rounded bg-primary text-white" onClick={()=>{ setPage(1); fetchData(); }}>Search</button>
        </div>
        <div className="flex items-end gap-2">
          <div>
            <div className="text-[11px] uppercase text-textSecondary">Compliant</div>
            <select value={compliant} onChange={e=>{ setPage(1); setCompliant(e.target.value); }} className="border rounded px-2 py-1">
              <option value="">All</option>
              <option value="true">Compliant</option>
              <option value="false">Review</option>
            </select>
          </div>
          <div>
            <div className="text-[11px] uppercase text-textSecondary">Page Size</div>
            <select value={pageSize} onChange={e=>{ setPage(1); setPageSize(Number(e.target.value)); }} className="border rounded px-2 py-1">
              {[10,20,50].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="rounded-xl border overflow-hidden bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-100">
            <tr>
              <th className="px-3 py-2 text-left">Document ID</th>
              <th className="px-3 py-2 text-left">Generated</th>
              <th className="px-3 py-2 text-left">Start</th>
              <th className="px-3 py-2 text-left">From</th>
              <th className="px-3 py-2 text-left">To</th>
              <th className="px-3 py-2 text-right">Miles</th>
              <th className="px-3 py-2 text-center">Status</th>
              <th className="px-3 py-2 text-center">PDF</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td className="px-3 py-6 text-center" colSpan={9}>Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td className="px-3 py-6 text-center" colSpan={9}>No trips</td></tr>
            ) : (
              rows.map((t) => <Row key={t.document_id} t={t} onOpen={setOpenId} />)
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between">
        <div className="text-sm text-textSecondary">{count} total</div>
        <div className="flex items-center gap-2">
          <button disabled={page<=1} onClick={()=>setPage(p=>Math.max(1,p-1))} className="px-2 py-1 rounded border bg-white disabled:opacity-50">Prev</button>
          <div className="text-sm">Page {page} / {totalPages}</div>
          <button disabled={page>=totalPages} onClick={()=>setPage(p=>Math.min(totalPages,p+1))} className="px-2 py-1 rounded border bg-white disabled:opacity-50">Next</button>
        </div>
      </div>

      {openId && <DetailModal documentId={openId} onClose={()=>setOpenId(null)} />}
    </div>
  )
}
