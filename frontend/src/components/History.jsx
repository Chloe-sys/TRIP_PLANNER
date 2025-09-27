import React, { useEffect, useMemo, useRef, useState } from 'react'
import axios from 'axios'
import ReportPreview from './ReportPreview'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '')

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
  // Hidden renderer for exporting a specific day from history
  const previewRef = useRef(null)
  const [exportLog, setExportLog] = useState(null)
  // Trip-level export ref
  const tripRef = useRef(null)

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

  // PDF header renderer (copied from App to keep identical look)
  const drawPdfHeader = (pdf, pageW, margin, compliant, meta) => {
    const headerH = 48
    pdf.setFillColor(11, 35, 68)
    pdf.rect(0, 0, pageW, headerH, 'F')
    pdf.setTextColor(255,255,255)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(14)
    pdf.text('HOS COMPLIANCE EXPORT', margin, 30)
    const pillW = 98, pillH = 20
    const pillX = margin + 235
    const pillY = 18
    pdf.setFillColor(compliant ? 22 : 250, compliant ? 163 : 173, compliant ? 74 : 53)
    if (pdf.roundedRect) {
      pdf.roundedRect(pillX, pillY, pillW, pillH, 8, 8, 'F')
    } else {
      pdf.rect(pillX, pillY, pillW, pillH, 'F')
    }
    pdf.setTextColor(255,255,255)
    pdf.setFontSize(11)
    pdf.setFont('helvetica', 'bold')
    pdf.text(compliant ? 'HOS COMPLIANT' : 'REVIEW', pillX + pillW/2, pillY + 14, { align: 'center' })
    const gen = meta?.generated_at ? new Date(meta.generated_at).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : ''
    const doc = meta?.document_id || ''
    pdf.setTextColor(225,231,239)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(10)
    if (gen) pdf.text(`Generated: ${gen}`, pageW - margin, 18, { align: 'right' })
    if (doc) pdf.text(`Document ID: ${doc}`, pageW - margin, 32, { align: 'right' })
    return headerH
  }

  const exportNodeToPdf = async (node, filename, compliant, meta) => {
    const pdf = new jsPDF({ orientation: 'p', unit: 'pt', format: 'letter' })
    const pageW = pdf.internal.pageSize.getWidth()
    const pageH = pdf.internal.pageSize.getHeight()
    const margin = 36
    const maxW = pageW - margin * 2
    const headerH = drawPdfHeader(pdf, pageW, margin, compliant, meta)
    const contentTop = margin + headerH + 8
    const contentHeightPerPage = pageH - contentTop - margin

    // Chunked export to avoid memory spikes and match layout closely
    const blocks = Array.from(node.querySelectorAll('.trip-block'))
    let remaining = contentHeightPerPage
    let usedOnPage = 0
    const spacer = 24

    for (const el of blocks) {
      const prevBg = el.style.backgroundColor
      el.style.backgroundColor = '#ffffff'
      const scale = 2
      const canvas = await html2canvas(el, { scale, useCORS: true, backgroundColor: '#ffffff', windowWidth: el.scrollWidth, windowHeight: el.scrollHeight })
      el.style.backgroundColor = prevBg

      const imgW = canvas.width
      const imgH = canvas.height
      const ratio = maxW / imgW
      const renderW = maxW
      const renderH = imgH * ratio

      let drawn = 0
      while (drawn < renderH) {
        if (drawn === 0 && remaining < Math.min(renderH, contentHeightPerPage)) {
          pdf.addPage()
          drawPdfHeader(pdf, pageW, margin, compliant, meta)
          remaining = contentHeightPerPage
          usedOnPage = 0
        }

        const sliceH = Math.min(remaining, renderH - drawn)
        const sY = drawn / ratio
        const sH = sliceH / ratio

        const pageCanvas = document.createElement('canvas')
        pageCanvas.width = imgW
        pageCanvas.height = sH
        const ctx = pageCanvas.getContext('2d')
        ctx.drawImage(canvas, 0, sY, imgW, sH, 0, 0, imgW, sH)
        const pageImg = pageCanvas.toDataURL('image/png')

        const y = contentTop + usedOnPage
        pdf.addImage(pageImg, 'PNG', margin, y, renderW, sliceH, undefined, 'FAST')

        drawn += sliceH
        remaining -= sliceH
        usedOnPage += sliceH

        if (drawn < renderH) {
          pdf.addPage()
          drawPdfHeader(pdf, pageW, margin, compliant, meta)
          remaining = contentHeightPerPage
          usedOnPage = 0
        }
      }

      // spacing between blocks
      if (remaining < spacer) {
        pdf.addPage()
        drawPdfHeader(pdf, pageW, margin, compliant, meta)
        remaining = contentHeightPerPage
        usedOnPage = 0
      } else {
        remaining -= spacer
        usedOnPage += spacer
      }
    }

    pdf.save(filename)
    return pdf
  }

  const downloadWholeTrip = async () => {
    if (!tripRef.current || !data) return
    const meta = { generated_at: data.generated_at, document_id: documentId, start_datetime: data.start_datetime }
    await exportNodeToPdf(tripRef.current, `Trip-${documentId}.pdf`, !!(data.logs||[]).every(l=>l.compliant), meta)
  }

  useEffect(() => {
    if (!exportLog || !data) return
    const node = previewRef.current
    if (!node) return
    const meta = { generated_at: data.generated_at, document_id, start_datetime: data.start_datetime }
    exportNodeToPdf(node, `HOS-Day-${exportLog.day}.pdf`, !!exportLog.compliant, meta)
      .finally(() => setExportLog(null))
  }, [exportLog, data])

  if (!documentId) return null
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/50" onClick={onClose}></div>
      <div className="absolute inset-x-4 md:inset-x-16 lg:inset-x-32 top-10 bottom-10 bg-white rounded-xl shadow-2xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 bg-navy-900 text-white flex items-center justify-between">
          <div className="font-semibold">Trip Details — {documentId}</div>
          <div className="flex items-center gap-2">
            <button className="bg-white/10 hover:bg-white/20 px-3 py-1 rounded" onClick={downloadWholeTrip}>Download Trip PDF</button>
            <button className="ml-2 bg-white/10 hover:bg-white/20 px-3 py-1 rounded" onClick={onClose}>✕</button>
          </div>
        </div>
        <div className="flex-1 overflow-auto p-4" ref={tripRef}>
          {loading && <div>Loading…</div>}
          {error && <div className="text-red-600">{error}</div>}
          {data && (
            <div className="space-y-4">
              <div className="trip-block grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <Info label="Generated" value={new Date(data.generated_at).toLocaleString()} />
                <Info label="Start" value={new Date(data.start_datetime).toLocaleString()} />
                <Info label="From" value={data.current_location} />
                <Info label="Pickup" value={data.pickup_location} />
                <Info label="Dropoff" value={data.dropoff_location} />
                <Info label="Miles" value={`${Math.round(data.distance_miles)} mi`} />
              </div>
              <div className="trip-block">
                <div className="font-semibold mb-2">Stops</div>
                <div className="rounded border overflow-hidden avoid-page-break">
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
                    <div key={idx} className="trip-block rounded border avoid-page-break">
                      <div className="px-3 py-2 bg-navy-800 text-white flex items-center justify-between">
                        <div className="font-semibold">Day {l.day} — {l.date}</div>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${l.compliant ? 'bg-green-600/90' : 'bg-yellow-500/90'}`}>{l.compliant ? 'COMPLIANT' : 'REVIEW'}</span>
                      </div>
                      <div className="p-3">
                        {l.svg_data_uri ? (
                          <img src={l.svg_data_uri} alt={`Day ${l.day}`} className="w-full rounded border" />
                        ) : null}
                        {/* Per-day download removed; use header 'Download Trip PDF' */}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
          {/* Hidden renderer for exporting */}
          {exportLog && (
            <div style={{ position: 'absolute', left: -99999, top: 0 }}>
              <ReportPreview
                ref={previewRef}
                log={exportLog}
                form={{
                  current_location: data?.current_location || '-',
                  pickup_location: data?.pickup_location || '-',
                  dropoff_location: data?.dropoff_location || '-',
                  current_cycle_used_hours: data?.cycle_used_hours || 0,
                }}
                result={{
                  meta: { generated_at: data?.generated_at, document_id, start_datetime: data?.start_datetime },
                  route: { distance_miles: data?.distance_miles || 0 },
                }}
              />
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
