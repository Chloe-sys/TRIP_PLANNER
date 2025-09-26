import React, { useMemo, useState, useRef, useEffect } from 'react'
import axios from 'axios'
import DatePicker from 'react-datepicker'
import 'react-datepicker/dist/react-datepicker.css'
import { MapContainer, TileLayer, Polyline, Marker, Popup, Tooltip, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { toast } from 'react-hot-toast'
import L from 'leaflet'
import ReportPreview from './components/ReportPreview'
import History from './components/History'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'

// Fix default Leaflet marker icons in Vite
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
})

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '')

export default function App() {
  const [form, setForm] = useState({
    current_location: '',
    pickup_location: '',
    dropoff_location: '',
    current_cycle_used_hours: 0,
    start_datetime: null,
  })
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [activeTab, setActiveTab] = useState('map') // 'map' | 'logs'
  const [exportLog, setExportLog] = useState(null)
  // Hidden direct-export renderer state
  const [directExportLog, setDirectExportLog] = useState(null)
  // Export queue for user-initiated saves (one-by-one, sequential)
  const [exportQueue, setExportQueue] = useState([])
  const [exporting, setExporting] = useState(false)
  // Safer default: do not upload PDFs to backend unless user opts-in
  const [uploadEnabled, setUploadEnabled] = useState(false)
  // Limit: allow only 2 PDF downloads per computed plan
  const [downloadedCount, setDownloadedCount] = useState(0)
  const hiddenRef = useRef(null)

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((f) => ({ ...f, [name]: value }))
  }

  // Reset per-plan counters when a new plan (document_id) is computed
  useEffect(() => {
    if (!result?.meta?.document_id) return
    setDownloadedCount(0)
    setExportQueue([])
    setExporting(false)
    setDirectExportLog(null)
  }, [result?.meta?.document_id])

  // Simple stat card used under the map
  function Stat({ label, value, suffix = '', accent }) {
    return (
      <div>
        <div className="text-xs uppercase tracking-wide text-textSecondary">{label}</div>
        <div className={"text-lg font-semibold " + (accent==='time' ? 'text-green-600' : '')}>{value}</div>
        {suffix && <div className="text-[11px] text-textSecondary">{suffix}</div>}
      </div>
    )
  }

  // Render a jsPDF header bar that matches the mock
  const drawPdfHeader = (pdf, pageW, margin, compliant, meta) => {
    const headerH = 48
    // Navy bar
    pdf.setFillColor(11, 35, 68)
    pdf.rect(0, 0, pageW, headerH, 'F')
    // Title
    pdf.setTextColor(255,255,255)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(14)
    pdf.text('HOS COMPLIANCE EXPORT', margin, 30)
    // Compliance pill
    const pillW = 98, pillH = 20
    const pillX = margin + 235
    const pillY = 18
    pdf.setFillColor(compliant ? 22 : 250, compliant ? 163 : 173, compliant ? 74 : 53) // green or yellowish
    if (pdf.roundedRect) {
      pdf.roundedRect(pillX, pillY, pillW, pillH, 8, 8, 'F')
    } else {
      pdf.rect(pillX, pillY, pillW, pillH, 'F')
    }
    pdf.setTextColor(255,255,255)
    pdf.setFontSize(11)
    pdf.setFont('helvetica', 'bold')
    pdf.text(compliant ? 'HOS COMPLIANT' : 'REVIEW', pillX + pillW/2, pillY + 14, { align: 'center' })
    // Right generated and document id
    const gen = meta?.generated_at ? new Date(meta.generated_at).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : ''
    const doc = meta?.document_id || ''
    pdf.setTextColor(225,231,239)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(10)
    if (gen) pdf.text(`Generated: ${gen}`, pageW - margin, 18, { align: 'right' })
    if (doc) pdf.text(`Document ID: ${doc}`, pageW - margin, 32, { align: 'right' })
    return headerH
  }

  // Export the entire preview as one canvas and paginate with smart avoidance of splitting key blocks
  const exportNodeToPdf = async (node, filename, compliant, meta) => {
    const pdf = new jsPDF({ orientation: 'p', unit: 'pt', format: 'letter' })
    const pageW = pdf.internal.pageSize.getWidth()
    const pageH = pdf.internal.pageSize.getHeight()
    const margin = 36
    const maxW = pageW - margin * 2
    const headerH = drawPdfHeader(pdf, pageW, margin, compliant, meta)
    const contentTop = margin + headerH + 8
    const contentHeightPerPage = pageH - contentTop - margin

    // Ensure white background for capture
    const prevBg = node.style.backgroundColor
    node.style.backgroundColor = '#ffffff'
    const scale = 1
    const baseRect = node.getBoundingClientRect()
    const canvas = await html2canvas(node, { scale, useCORS: true, backgroundColor: '#ffffff', windowWidth: node.scrollWidth, windowHeight: node.scrollHeight })
    node.style.backgroundColor = prevBg

    const imgW = canvas.width
    const imgH = canvas.height
    const ratio = maxW / imgW
    const renderW = maxW
    const renderH = imgH * ratio

    // Collect ranges (in render units) for blocks we should avoid splitting
    const blockers = Array.from(node.querySelectorAll('.avoid-page-break')).map(el => {
      const r = el.getBoundingClientRect()
      const topPx = (r.top - baseRect.top) * scale // canvas pixel space
      const bottomPx = (r.bottom - baseRect.top) * scale
      const top = topPx * ratio // render unit
      const bottom = bottomPx * ratio
      return { top, bottom, height: bottom - top }
    }).filter(b => b.height > 0)

    let remaining = renderH
    let offsetY = 0
    let first = true
    while (remaining > 0) {
      let sliceH = Math.min(contentHeightPerPage, remaining)
      // Avoid splitting through any blocker
      const currentTop = offsetY
      const currentBottom = offsetY + sliceH
      // Find first blocker that crosses the boundary
      const crossing = blockers.find(b => b.top < currentBottom && b.bottom > currentTop && !(b.top >= currentTop && b.bottom <= currentBottom))
      if (crossing) {
        const roomAbove = Math.max(0, crossing.top - currentTop - 8)
        if (roomAbove >= 100) {
          sliceH = roomAbove // finish before the block so it starts on next page
        } else if (crossing.height <= contentHeightPerPage) {
          // Move whole block to next page: output nothing on this page
          sliceH = Math.max(0, roomAbove)
        }
      }

      // If sliceH is too tiny (e.g., because we deferred a whole block), push to next page
      if (sliceH < 40 && remaining > 40) {
        if (!first) {
          pdf.addPage()
          drawPdfHeader(pdf, pageW, margin, compliant, meta)
        }
        offsetY += sliceH
        remaining -= sliceH
        first = false
        continue
      }

      const sY = offsetY / ratio
      const sH = sliceH / ratio
      const pageCanvas = document.createElement('canvas')
      pageCanvas.width = imgW
      pageCanvas.height = sH
      const ctx = pageCanvas.getContext('2d')
      ctx.drawImage(canvas, 0, sY, imgW, sH, 0, 0, imgW, sH)
      const pageImg = pageCanvas.toDataURL('image/png')

      if (!first) {
        pdf.addPage()
        drawPdfHeader(pdf, pageW, margin, compliant, meta)
      }
      pdf.addImage(pageImg, 'PNG', margin, contentTop, renderW, sliceH, undefined, 'FAST')

      remaining -= sliceH
      offsetY += sliceH
      first = false
    }

    pdf.save(filename)
    return pdf
  }

  const uploadPdfToBackend = async (documentId, pdf) => {
    try {
      if (!uploadEnabled) return // download-only mode by default
      if (!documentId || !pdf) return
      const ab = pdf.output('arraybuffer')
      const b = new Blob([ab], { type: 'application/pdf' })
      // Avoid uploading very large PDFs that could exceed server limits
      if (b.size > 6 * 1024 * 1024) {
        console.warn('PDF too large to upload (skipping):', b.size)
        return
      }
      // Convert to data URI base64 for JSON upload for simplicity
      const buf = await b.arrayBuffer()
      let binary = ''
      const bytes = new Uint8Array(buf)
      const chunk = 0x8000
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
      }
      const b64 = btoa(binary)
      const dataUri = `data:application/pdf;base64,${b64}`
      await axios.post(`${API_BASE}/api/trips/${encodeURIComponent(documentId)}/pdf`, { pdf_data_uri: dataUri })
    } catch (e) {
      // non-blocking; only log
      console.warn('PDF upload failed', e)
    }
  }

  // Helper to export a specific log without opening the modal
  const saveLogAsPdf = (log) => {
    // Enforce max 2 downloads per plan
    const inFlight = (directExportLog ? 1 : 0) + exportQueue.length + downloadedCount
    if (inFlight >= 2) {
      toast("You can download up to 2 PDFs per plan. Use Report Preview for the rest.")
      return
    }
    // If an export is in progress, enqueue; otherwise start immediately
    if (directExportLog || exporting) {
      setExportQueue((q) => [...q, log])
    } else {
      setExporting(true)
      setDirectExportLog(log)
    }
  }

  // When directExportLog is set, render hidden ReportPreview and export to PDF
  useEffect(() => {
    if (!directExportLog) return
    const node = hiddenRef.current
    if (!node) return
    const tId = toast.loading(`Exporting Day ${directExportLog.day}...`)
    exportNodeToPdf(node, `HOS-Day-${directExportLog.day}.pdf`, !!directExportLog.compliant, result?.meta)
      .then((pdf) => {
        // Upload to backend with size guard handled inside (only if enabled)
        setDownloadedCount((c) => c + 1)
        return uploadPdfToBackend(result?.meta?.document_id, pdf)
      })
      .catch((e) => {
        console.warn('PDF export error', e)
        toast.error('Failed to generate PDF')
      })
      .finally(() => {
        // small delay to give browser/renderer breathing room between jobs
        setTimeout(() => {
          toast.dismiss(tId)
          // Respect the max-downloads limit when moving to next queued item
          if (exportQueue.length > 0 && downloadedCount + 1 < 2) {
            const [next, ...rest] = exportQueue
            setExportQueue(rest)
            setDirectExportLog(next)
          } else {
            setExporting(false)
            setDirectExportLog(null)
            if (downloadedCount + 1 >= 2 && exportQueue.length > 0) {
              setExportQueue([])
              toast("Download limit reached (2). Use Report Preview for remaining days.")
            }
          }
        }, 150)
      })
  }, [directExportLog])

  function hoursFromSegments(segments, status) {
    if (!segments) return 0
    return segments.filter(s => s.status === status).reduce((acc, s) => acc + (s.end_minute - s.start_minute)/60, 0)
  }

  function MiniStat({ label, value, helper, color }) {
    return (
      <div className="p-3 rounded-lg border bg-bgPrimary">
        <div className="text-xs text-textSecondary">{label}</div>
        <div className={`text-lg font-semibold ${color || ''}`}>{value}</div>
        <div className="text-[11px] text-textSecondary">{helper}</div>
      </div>
    )
  }

  // Removed unused InfoItem component

  function ExportModal({ onClose, log, form, result }) {
    if (!log) return null
    const previewRef = useRef(null)
    const download = async () => {
      // Render the preview DOM to a PDF so the PDF matches the preview exactly
      const node = previewRef.current
      if (!node) return
      const tId = toast.loading('Generating PDF...')
      try {
        const pdf = await exportNodeToPdf(node, `HOS-Day-${log.day}.pdf`, !!log.compliant, result?.meta)
        // Fire-and-forget upload to backend
        uploadPdfToBackend(result?.meta?.document_id, pdf)
        toast.success('PDF downloaded')
      } catch (e) {
        console.error(e)
        toast.error('Failed to generate PDF')
      } finally {
        toast.dismiss(tId)
      }
    }
    const printNow = () => {
      const w = window.open('', '_blank')
      if (!w) return
      w.document.write(`<img src='${log.svg_data_uri || ''}' style='width:100%'/>`)
      w.document.close(); w.focus(); w.print();
    }
    const driving = hoursFromSegments(log.segments,'DRIVING').toFixed(1)
    const onduty = (hoursFromSegments(log.segments,'DRIVING')+hoursFromSegments(log.segments,'ON_DUTY')).toFixed(1)
    const offduty = hoursFromSegments(log.segments,'OFF_DUTY').toFixed(1)
    return (
      <div className="fixed inset-0 z-50">
        <div className="absolute inset-0 bg-black/50" onClick={onClose}></div>
        <div className="absolute inset-x-4 md:inset-x-16 lg:inset-x-32 top-10 bottom-10 bg-white rounded-xl shadow-2xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-navy-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="text-lg font-semibold">HOS COMPLIANCE EXPORT</div>
              <span className={`text-xs px-2 py-0.5 rounded-full ${log.compliant ? 'bg-green-600/90' : 'bg-yellow-500/90'}`}>{log.compliant ? 'HOS COMPLIANT' : 'REVIEW'}</span>
            </div>
            <div className="flex items-center gap-4">
              <div className="hidden md:block text-xs text-white/80 text-right">
                <div>Generated: {result?.meta?.generated_at ? new Date(result.meta.generated_at).toLocaleDateString(undefined, { weekday:'long', month:'long', day:'numeric', year:'numeric' }) : '—'}</div>
                <div className="opacity-80">Document ID: {result?.meta?.document_id || '—'}</div>
              </div>
              <button className="ml-2 text-white/80 hover:text-white" onClick={onClose}>✕</button>
            </div>
          </div>
          <div className="flex-1 overflow-auto p-4 bg-slate-50">
            <ReportPreview ref={previewRef} log={log} form={form} result={result} />
          </div>
        </div>
      </div>
    )
  }

  const handleSlider = (e) => {
    const v = Number(e.target.value)
    setForm((f) => ({ ...f, current_cycle_used_hours: v }))
  }

  const reset = () => {
    setForm({ current_location: '', pickup_location: '', dropoff_location: '', current_cycle_used_hours: 0, start_datetime: null })
    setResult(null)
    toast('Form reset', { icon: '↺' })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setResult(null)
    const plan = async () => {
      setLoading(true)
      try {
        const payload = {
          current_location: form.current_location,
          pickup_location: form.pickup_location,
          dropoff_location: form.dropoff_location,
          current_cycle_used_hours: Number(form.current_cycle_used_hours||0),
          start_datetime: form.start_datetime ? new Date(form.start_datetime).toISOString() : null,
        }
        const res = await axios.post(`${API_BASE}/api/plan-trip`, payload)
        setResult(res.data)
        setActiveTab('logs')
        toast.success('Plan generated')
      } catch (err) {
        console.error(err)
        const status = err?.response?.status
        const detail = err?.response?.data?.detail || ''
        const isInvalidCity = status === 400 || status === 422 || /invalid\s*city|geocod|not\s*found|unable\s*to\s*locate/i.test(detail + ' ' + (err?.message || ''))
        if (isInvalidCity) {
          toast.error('Invalid city. Please check your Current, Pickup, and Dropoff locations.')
        } else {
          toast.error('Failed to plan trip. Please try again.')
        }
      } finally {
        setLoading(false)
      }
    }
    plan()
  }

  const polyline = useMemo(() => {
    if (!result?.route?.polyline?.length) return []
    return result.route.polyline.map(([lng, lat]) => [lat, lng]) // ensure [lat, lng]
  }, [result])

  const startLatLng = useMemo(() => (polyline.length ? polyline[0] : null), [polyline])
  const endLatLng = useMemo(() => (polyline.length ? polyline[polyline.length-1] : null), [polyline])

  function bearingDeg(a, b){
    const toRad = d => d * Math.PI/180
    const toDeg = r => r * 180/Math.PI
    const [lat1, lon1] = a
    const [lat2, lon2] = b
    const y = Math.sin(toRad(lon2-lon1)) * Math.cos(toRad(lat2))
    const x = Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.cos(toRad(lon2-lon1)) + Math.sin(toRad(lat1))*Math.sin(toRad(lat2))
    return (toDeg(Math.atan2(y, x)) + 360) % 360
  }

  const arrivalInfo = useMemo(() => {
    if (!result?.route?.duration_hours) return null
    const start = form.start_datetime ? new Date(form.start_datetime) : new Date()
    const ms = Number(result.route.duration_hours || 0) * 3600 * 1000
    return new Date(start.getTime() + ms)
  }, [form.start_datetime, result])

  const startInfo = useMemo(() => {
    return form.start_datetime ? new Date(form.start_datetime) : new Date()
  }, [form.start_datetime])

  // Helper map child to fit bounds to the route polyline
  function FitToPolyline({ positions }) {
    const map = useMap()
    useEffect(() => {
      if (!positions || positions.length < 2) return
      const bounds = positions.reduce((acc, p) => {
        if (!acc) return [[p[0], p[1]],[p[0], p[1]]]
        return [[Math.min(acc[0][0], p[0]), Math.min(acc[0][1], p[1])],[Math.max(acc[1][0], p[0]), Math.max(acc[1][1], p[1])]]
      }, null)
      if (bounds) map.fitBounds(bounds, { padding: [40, 40] })
    }, [positions, map])
    return null
  }

  // Removed unused Stepper component

  return (
    <div className="min-h-screen bg-bgPrimary text-textPrimary">
      {/* App Header */}
      <header className="bg-navy-900 text-white">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold tracking-wide">HOS TRIP PLANNER</h1>
            <p className="text-[11px] opacity-80">Compliant routes, safe drives</p>
          </div>
          <nav className="hidden md:flex items-center gap-6 text-sm">
            <a href="https://www.fmcsa.dot.gov/regulations/hours-service/summary-hours-service-regulations" target="_blank" rel="noreferrer" className="hover:text-primary">About HOS</a>
          </nav>
        </div>
      </header>
      {/* Hidden renderer for direct PDF export (off-screen) */}
      {directExportLog && (
        <div style={{ position: 'absolute', left: -99999, top: 0 }}>
          <ReportPreview ref={hiddenRef} log={directExportLog} form={form} result={result} />
        </div>
      )}

      {/* View toggle and main content wrapper */}
      <div className="max-w-6xl mx-auto px-4 pt-6">
        <div className="inline-flex bg-white border rounded-full shadow-sm overflow-hidden">
          <button onClick={() => setActiveTab('map')} className={`px-4 py-2 text-sm ${activeTab==='map' ? 'bg-primary text-white' : 'text-textSecondary'}`}>MAP VIEW</button>
          <button onClick={() => setActiveTab('logs')} className={`px-4 py-2 text-sm ${activeTab==='logs' ? 'bg-primary text-white' : 'text-textSecondary'}`}>LOGS VIEW</button>
        </div>
      </div>
      <main className="max-w-6xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-bgPrimary p-4 rounded-xl shadow border border-slate-200 col-span-1">
          <h2 className="font-semibold mb-1 text-textPrimary">Plan Your Trip</h2>
          <p className="text-xs uppercase tracking-wide text-primary">Ensure HOS compliance for safe transport</p>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-sm text-textSecondary">Current Location (City, ST)</label>
              <input name="current_location" value={form.current_location} onChange={handleChange} className="mt-1 w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary" placeholder="Dallas, TX" required />
            </div>
            <div>
              <label className="block text-sm text-textSecondary">Pickup Location (City, ST)</label>
              <input name="pickup_location" value={form.pickup_location} onChange={handleChange} className="mt-1 w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary" placeholder="Oklahoma City, OK" required />
            </div>
            <div>
              <label className="block text-sm text-textSecondary">Dropoff Location (City, ST)</label>
              <input name="dropoff_location" value={form.dropoff_location} onChange={handleChange} className="mt-1 w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary" placeholder="Denver, CO" required />
            </div>
            <div>
              <div className="flex items-center justify-between text-sm text-textSecondary">
                <label className="font-medium text-textPrimary">Current Cycle Hours Used</label>
                <span className="text-primary font-semibold">{form.current_cycle_used_hours}h</span>
              </div>
              <input type="range" min="0" max="70" step="1" value={form.current_cycle_used_hours} onChange={handleSlider} className="w-full" />
              <div className="flex justify-between text-[11px] text-textSecondary"><span>0h</span><span className="text-red-500">70h (HOS LIMIT)</span></div>
            </div>
            <div>
              <label className="block text-sm text-textSecondary">Start Date/Time (optional)</label>
              <DatePicker
                selected={form.start_datetime}
                onChange={(d) => setForm((f) => ({ ...f, start_datetime: d }))}
                showTimeSelect
                timeIntervals={15}
                dateFormat="Pp"
                className="mt-1 w-full border rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary"
                placeholderText="Defaults to now"
              />
            </div>
            <button disabled={loading} className="w-full bg-primary hover:brightness-110 text-white rounded-lg px-4 py-3 font-semibold shadow">
              {loading ? 'Generating Trip Plan…' : 'Generate Trip Plan'}
            </button>
            <div className="flex justify-between items-center">
              <div className="text-[11px] text-textSecondary">Route optimization via OpenRouteService API</div>
              <button type="button" onClick={reset} className="text-sm px-3 py-1 rounded bg-primary text-white">Reset Trip</button>
            </div>
          </form>
        </section>
      <section className="bg-bgPrimary p-0 rounded-xl shadow border border-slate-200 col-span-2 overflow-hidden">
          {activeTab === 'map' ? (
            <>
              <div className="h-96">
                <MapContainer center={[39.5, -98.35]} zoom={4} style={{ height: '100%', width: '100%' }}>
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
                  {polyline.length > 0 && (
                    <>
                      <FitToPolyline positions={polyline} />
                      <Polyline positions={polyline} pathOptions={{ color: '#00A2FF', weight: 5 }} />
                      {polyline.length > 1 && polyline.filter((_,i)=> i%25===0 && i<polyline.length-1).map((p, i)=>{
                        const q = polyline[Math.min(polyline.length-1, (i*25)+1)]
                        const deg = bearingDeg(p, q)
                        const html = `<span style="display:inline-block;transform: rotate(${deg}deg);color:#0ea5e9;font-size:14px">➤</span>`
                        return (
                          <Marker key={`arr-${i}`} position={p} icon={L.divIcon({className:'dir-arrow', html, iconSize:[14,14], iconAnchor:[7,7]})} />
                        )
                      })}
                      {startLatLng && (
                        <Marker position={startLatLng} icon={L.divIcon({className:'truck-start', html:'<div style="font-size:18px">🚚</div>', iconSize:[18,18], iconAnchor:[9,9]})}>
                          <Popup>Start</Popup>
                          <Tooltip direction="top" offset={[0,-6]} permanent={false}>Start</Tooltip>
                        </Marker>
                      )}
                      {endLatLng && (
                        <Marker position={endLatLng} icon={L.divIcon({className:'truck-end', html:'<div style=\"font-size:18px\">🏁</div>', iconSize:[18,18], iconAnchor:[9,9]})}>
                          <Popup>End</Popup>
                          <Tooltip direction="top" offset={[0,-6]} permanent={false}>End</Tooltip>
                        </Marker>
                      )}
                      {(result?.route?.stops || []).filter(s => s && s.lat != null && s.lng != null).map((s, idx) => (
                        <Marker key={idx} position={[s.lat, s.lng]} icon={L.divIcon({
                          className:'stop-dot',
                          html:'<div style="width:10px;height:10px;border-radius:9999px;background:#f59e0b;border:1px solid #ffffff;box-shadow:0 0 0 1px rgba(0,0,0,0.2)"></div>',
                          iconSize:[10,10], iconAnchor:[5,5]
                        })}>
                          <Popup>
                            <div className="text-sm">
                              <div className="font-semibold">{s.type}</div>
                              {s.label && <div>{s.label}</div>}
                              {s.at && <div>At: {new Date(s.at).toLocaleString()}</div>}
                              {s.duration_minutes && <div>Duration: {s.duration_minutes} min</div>}
                            </div>
                          </Popup>
                          <Tooltip direction="top" offset={[0,-6]} permanent={false}>{s.label || s.type}</Tooltip>
                        </Marker>
                      ))}
                    </>
                  )}
                </MapContainer>
              </div>
              {result && (
                <div className="p-4 grid grid-cols-1 md:grid-cols-4 gap-4 border-t bg-bgSecondary/50">
                  <Stat label="Start Day" value={startInfo ? startInfo.toLocaleDateString(undefined,{month:'short', day:'numeric'}) : '--'} suffix={startInfo ? startInfo.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) : ''} />
                  <Stat label="Miles Traveled" value={result?.route?.distance_miles ? `${Math.round(result.route.distance_miles)}` : '--'} suffix="miles" />
                  <Stat label="Fuel Stops" value={`${(result?.route?.stops || []).filter(s=>s.type==='FUEL').length}`} suffix="locations" />
                  <Stat label="Arrival Date" value={arrivalInfo ? arrivalInfo.toLocaleDateString(undefined,{month:'short', day:'numeric'}) : '--'} suffix={arrivalInfo ? arrivalInfo.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) : ''} />
                </div>
              )}
                </>
              ) : (
                <div className="h-full p-4 overflow-auto">
                  {!result?.logs?.length && (
                    <div className="h-full flex items-center justify-center text-textSecondary">No logs yet. Submit the form to generate logs.</div>
                  )}
                  {result?.logs?.length ? (
                    <div className="mb-3 flex items-center justify-end gap-3">
                      <label className="text-xs flex items-center gap-2">
                        <input type="checkbox" checked={uploadEnabled} onChange={(e)=>setUploadEnabled(e.target.checked)} />
                        Also upload to backend
                      </label>
                    </div>
                  ) : null}
                  <div className="space-y-4">
                    {(result?.logs || []).map((log, idx) => (
                      <div key={idx} className="rounded-xl shadow border border-slate-200 overflow-hidden">
                        <div className="px-4 py-3 bg-navy-800 text-white flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span>📅</span>
                            <div className="font-semibold">Day {log.day}</div>
                            <div className="text-white/80 text-sm">{log.date}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`text-xs px-2 py-0.5 rounded-full ${log.compliant ? 'bg-green-600/90' : 'bg-yellow-500/90'}`}>{log.compliant ? 'COMPLIANT' : 'REVIEW'}</span>
                            <button
                              type="button"
                              className="text-xs bg-white/10 hover:bg-white/20 px-2 py-1 rounded border border-white/20"
                              onClick={() => setExportLog(log)}
                            >
                              REPORT PREVIEW
                            </button>
                            <button
                              type="button"
                              className="text-xs bg-white text-slate-900 border border-white/40 hover:bg-slate-100 px-2 py-1 rounded font-semibold"
                              onClick={() => saveLogAsPdf(log)}
                            >
                              SAVE AS PDF
                            </button>
                          </div>
                        </div>
                        <div className="p-4">
                          <div className="rounded-lg border bg-white overflow-hidden">
                            {log.svg_data_uri ? (
                              <img src={log.svg_data_uri} alt={`HOS log day ${log.day}`} className="w-full h-auto" />
                            ) : (
                              <div className="h-40 bg-bgSecondary flex items-center justify-center text-textSecondary">Log preview unavailable</div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
          
        </section>
      </main>
      {/* Report Preview Modal */}
      {exportLog && (
        <ExportModal onClose={() => setExportLog(null)} log={exportLog} form={form} result={result} />
      )}

      {/* Floating History toggle */}
      {activeTab !== 'history' ? (
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className="fixed bottom-4 right-4 px-3 py-2 rounded-full bg-navy-800 text-white shadow-lg border border-white/10"
        >
          History
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setActiveTab('logs')}
          className="fixed bottom-4 right-4 px-3 py-2 rounded-full bg-navy-800 text-white shadow-lg border border-white/10"
        >
          Close History
        </button>
      )}

      {/* History overlay */}
      {activeTab === 'history' && (
        <div className="fixed inset-0 z-40 bg-white overflow-auto">
          <div className="sticky top-0 z-10 px-4 py-3 bg-navy-900 text-white flex items-center justify-between shadow">
            <div className="font-semibold">Trip History</div>
            <div className="flex items-center gap-2">
              <button className="bg-white/10 hover:bg-white/20 px-3 py-1 rounded" onClick={() => setActiveTab('logs')}>Close</button>
            </div>
          </div>
          <History />
        </div>
      )}
    </div>
  )
}
