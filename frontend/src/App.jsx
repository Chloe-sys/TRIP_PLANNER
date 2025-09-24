import React, { useMemo, useState } from 'react'
import axios from 'axios'
import DatePicker from 'react-datepicker'
import 'react-datepicker/dist/react-datepicker.css'
import { MapContainer, TileLayer, Polyline, Marker, Popup, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { Toaster, toast } from 'react-hot-toast'
import L from 'leaflet'

// Fix default Leaflet marker icons in Vite
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
})

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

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

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((f) => ({ ...f, [name]: value }))
  }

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
    const id = toast.loading('Planning trip…')
    try {
      const payload = {
        current_location: form.current_location,
        pickup_location: form.pickup_location,
        dropoff_location: form.dropoff_location,
        current_cycle_used_hours: Number(form.current_cycle_used_hours || 0),
      }
      if (form.start_datetime) {
        payload.start_datetime = form.start_datetime.toISOString()
      }
      const { data } = await axios.post(`${API_BASE}/api/plan-trip`, payload)
      setResult(data)
      setActiveTab('logs')
      toast.success('Trip planned successfully', { id })
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message, { id })
    } finally {
      setLoading(false)
    }
  }

  const polyline = useMemo(() => {
    if (!result?.route?.polyline?.length) return []
    return result.route.polyline.map(([lng, lat]) => [lat, lng]) // ensure [lat, lng]
  }, [result])

  const arrivalInfo = useMemo(() => {
    const drop = (result?.route?.stops || []).find(s => s?.type === 'DROPOFF')
    return drop ? new Date(drop.at) : null
  }, [result])

  return (
    <div className="min-h-screen" style={{ background: 'linear-gradient(135deg, #e6f0ff 0%, #F8F9FA 40%, #ffffff 100%)' }}>
      <Toaster position="top-right" />
      <header className="px-6 py-4 bg-navy-900 text-white shadow">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded bg-primary flex items-center justify-center">🚛</div>
            <div>
              <h1 className="text-xl font-semibold tracking-wide">HOS TRIP PLANNER</h1>
              <p className="text-xs opacity-80">Compliant routes, safe drives</p>
            </div>
          </div>
          <nav className="hidden md:flex items-center gap-6 text-sm">
            <a href="#home" className="hover:text-primary">Home</a>
            <a href="https://www.fmcsa.dot.gov/regulations/hours-service/summary-hours-service-regulations" target="_blank" rel="noreferrer" className="hover:text-primary">About HOS</a>
          </nav>
        </div>
      </header>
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
          <div className="h-96">
            {activeTab === 'map' ? (
              <div className="h-full relative">
                {/* Stylish gradient background overlay */}
                <div className="absolute inset-0 rounded-none" style={{background: 'linear-gradient(180deg, #0B2344 0%, #0B2344 60%, #007BFF33 100%)'}}></div>
                {/* subtle grid */}
                <div className="absolute inset-0 opacity-20" style={{backgroundImage: 'linear-gradient(#ffffff14 1px, transparent 1px), linear-gradient(90deg, #ffffff14 1px, transparent 1px)', backgroundSize: '40px 40px'}}></div>
                <MapContainer center={[39.5, -98.35]} zoom={4} style={{ height: '100%', width: '100%' }}>
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
                  {polyline.length > 0 && (
                    <>
                      <FitToPolyline positions={polyline} />
                      <Polyline positions={polyline} pathOptions={{ color: '#00A2FF', weight: 5 }} />
                    </>
                  )}
                {(result?.route?.stops || []).filter(s => s && s.lat != null && s.lng != null).map((s, idx) => (
                  <Marker key={idx} position={[s.lat, s.lng]}>
                    <Popup>
                      <div className="text-sm">
                        <div className="font-semibold">{s.type}</div>
                        {s.label && <div>{s.label}</div>}
                        {s.at && <div>At: {new Date(s.at).toLocaleString()}</div>}
                        {s.duration_minutes && <div>Duration: {s.duration_minutes} min</div>}
                      </div>
                    </Popup>
                  </Marker>
                ))}
                </MapContainer>
                {/* Top-right compliance badge */}
                {result && (
                  <div className="absolute top-3 right-3 bg-green-500 text-white text-xs font-semibold px-3 py-1 rounded-full shadow">
                    HOS COMPLIANT
                  </div>
                )}
                {/* Progress bar & stepper */}
                {result && (
                  <div className="absolute bottom-4 left-4 right-4">
                    <Stepper stops={result.route?.stops || []} />
                    <div className="mt-3 bg-white/10 backdrop-blur rounded-md p-2">
                      <div className="flex items-center justify-between text-xs text-white/90">
                        <span>Trip Progress</span>
                        <span>Day {1} of {Math.max(1, result.logs?.length || 1)}</span>
                      </div>
                      <div className="mt-1 h-2 bg-white/20 rounded-full overflow-hidden">
                        <div className="h-full bg-primary" style={{ width: `${Math.min(100, (polyline.length ? 60 : 0))}%` }}></div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="h-full p-4 overflow-auto">
                {!result?.logs?.length && (
                  <div className="h-full flex items-center justify-center text-textSecondary">No logs yet. Submit the form to generate logs.</div>
                )}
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
                          <span className="text-xs bg-green-600/90 px-2 py-0.5 rounded-full">COMPLIANT</span>
                          {log.pdf_url && (
                            <a className="text-xs bg-white/10 hover:bg-white/20 px-2 py-1 rounded border border-white/20" href={log.pdf_url} download={`hos-log-day-${log.day}.pdf`}>EXPORT</a>
                          )}
                        </div>
                      </div>
                      <div className="p-4">
                        <div className="rounded-lg border bg-white overflow-hidden">
                          {log.svg_data_uri ? (
                            <img src={log.svg_data_uri} alt={`HOS log day ${log.day}`} className="w-full" />
                          ) : (
                            <div className="h-40 bg-bgSecondary flex items-center justify-center text-textSecondary">Log preview unavailable</div>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-4 mt-3">
                          <MiniStat label="DRIVING" value={hoursFromSegments(log.segments, 'DRIVING').toFixed(1) + 'h'} helper="of 11h limit" color="text-green-600" />
                          <MiniStat label="ON DUTY" value={(hoursFromSegments(log.segments, 'ON_DUTY') + hoursFromSegments(log.segments, 'DRIVING')).toFixed(1) + 'h'} helper="of 14h limit" />
                          <MiniStat label="OFF DUTY" value={hoursFromSegments(log.segments, 'OFF_DUTY').toFixed(1) + 'h'} helper="min 10h required" color="text-red-500" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-4 gap-4 border-t bg-bgSecondary/50">
            <Stat label="Distance" value={result?.route?.distance_miles ? `${Math.round(result.route.distance_miles)}` : '--'} suffix="miles" />
            <Stat label="Driving Time" value={result?.route?.duration_hours ? `${result.route.duration_hours.toFixed(1)}` : '--'} suffix="total hours" accent="time" />
            <Stat label="Fuel Stops" value={`${(result?.route?.stops || []).filter(s=>s.type==='FUEL').length}`} suffix="locations" />
            <Stat label="Arrival" value={arrivalInfo ? arrivalInfo.toLocaleDateString(undefined,{month:'short', day:'numeric'}) : '--'} suffix={arrivalInfo ? arrivalInfo.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) : ''} />
          </div>
        </section>
      </main>
      {/* Simple footer to align with mock */}
      <footer className="bg-navy-900 text-white px-6 py-4 mt-6">
        <div className="max-w-6xl mx-auto flex items-center justify-between text-sm">
          <div>
            <span className="opacity-80">Powered by AI | Built with </span>
            <span className="font-semibold">Django</span>
            <span className="opacity-80"> + </span>
            <span className="font-semibold">React</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="https://www.fmcsa.dot.gov/regulations/hours-service/summary-hours-service-regulations" target="_blank" rel="noreferrer" className="hover:text-primary">FMCSA Guide</a>
            <button type="button" onClick={reset} className="px-3 py-1 rounded bg-primary">Reset Trip</button>
          </div>
        </div>
      </footer>
    </div>
  )
}

function Stat({ label, value, suffix = '', accent }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-textSecondary">{label}</div>
      <div className={"text-lg font-semibold " + (accent==='time' ? 'text-green-600' : '')}>{value}</div>
      {suffix && <div className="text-[11px] text-textSecondary">{suffix}</div>}
    </div>
  )
}

function FitToPolyline({ positions }) {
  const map = useMap()
  React.useEffect(() => {
    if (!positions || positions.length < 2) return
    const bounds = positions.reduce((acc, p) => {
      if (!acc) return [[p[0], p[1]],[p[0], p[1]]]
      return [[Math.min(acc[0][0], p[0]), Math.min(acc[0][1], p[1])],[Math.max(acc[1][0], p[0]), Math.max(acc[1][1], p[1])]]
    }, null)
    if (bounds) map.fitBounds(bounds, { padding: [40, 40] })
  }, [positions, map])
  return null
}

function Stepper({ stops }) {
  const icons = ['✈️','⛽','🛌','📦','🏁']
  const items = stops && stops.length ? stops.slice(0,5) : new Array(5).fill(null)
  return (
    <div className="w-full bg-white/10 rounded-lg p-3">
      <div className="flex items-center justify-between">
        {items.map((s, i) => (
          <div key={i} className="flex-1 flex items-center">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-sm ${s? 'bg-primary' : 'bg-white/20'}`}>{icons[i%icons.length]}</div>
            {i < items.length-1 && <div className="flex-1 h-1 mx-2 rounded-full" style={{background: 'linear-gradient(90deg, #00A2FF, #6610F2)'}}></div>}
          </div>
        ))}
      </div>
    </div>
  )
}
