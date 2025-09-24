import React, { useMemo, useState } from 'react'
import axios from 'axios'
import DatePicker from 'react-datepicker'
import 'react-datepicker/dist/react-datepicker.css'
import { MapContainer, TileLayer, Polyline, Marker, Popup } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

export default function App() {
  const [form, setForm] = useState({
    current_location: '',
    pickup_location: '',
    dropoff_location: '',
    current_cycle_used_hours: '',
    start_datetime: null,
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((f) => ({ ...f, [name]: value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setResult(null)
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
    } catch (err) {
      setError(err?.response?.data?.error || err.message)
    } finally {
      setLoading(false)
    }
  }

  const polyline = useMemo(() => {
    if (!result?.route?.polyline?.length) return []
    return result.route.polyline.map(([lng, lat]) => [lat, lng]) // ensure [lat, lng]
  }, [result])

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="px-6 py-4 bg-brand-600 text-white shadow">
        <h1 className="text-xl font-semibold">HOS Trip Planner</h1>
      </header>
      <main className="p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-white p-4 rounded shadow col-span-1">
          <h2 className="font-semibold mb-3">Plan Trip</h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-sm text-gray-600">Current Location (City, ST)</label>
              <input name="current_location" value={form.current_location} onChange={handleChange} className="mt-1 w-full border rounded px-3 py-2" placeholder="Dallas, TX" required />
            </div>
            <div>
              <label className="block text-sm text-gray-600">Pickup Location (City, ST)</label>
              <input name="pickup_location" value={form.pickup_location} onChange={handleChange} className="mt-1 w-full border rounded px-3 py-2" placeholder="Oklahoma City, OK" required />
            </div>
            <div>
              <label className="block text-sm text-gray-600">Dropoff Location (City, ST)</label>
              <input name="dropoff_location" value={form.dropoff_location} onChange={handleChange} className="mt-1 w-full border rounded px-3 py-2" placeholder="Denver, CO" required />
            </div>
            <div>
              <label className="block text-sm text-gray-600">Current Cycle Used (hours)</label>
              <input name="current_cycle_used_hours" type="number" min="0" step="0.25" value={form.current_cycle_used_hours} onChange={handleChange} className="mt-1 w-full border rounded px-3 py-2" placeholder="e.g., 32" required />
            </div>
            <div>
              <label className="block text-sm text-gray-600">Start Date/Time (optional)</label>
              <DatePicker
                selected={form.start_datetime}
                onChange={(d) => setForm((f) => ({ ...f, start_datetime: d }))}
                showTimeSelect
                timeIntervals={15}
                dateFormat="Pp"
                className="mt-1 w-full border rounded px-3 py-2"
                placeholderText="Defaults to now"
              />
            </div>
            <button disabled={loading} className="w-full bg-brand-600 hover:bg-brand-700 text-white rounded px-4 py-2">
              {loading ? 'Planning…' : 'Plan Trip'}
            </button>
            {error && <p className="text-red-600 text-sm">{error}</p>}
          </form>
        </section>
        <section className="bg-white p-0 rounded shadow col-span-2 overflow-hidden">
          <div className="h-96">
            <MapContainer center={[39.5, -98.35]} zoom={4} style={{ height: '100%', width: '100%' }}>
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
              {polyline.length > 0 && (
                <Polyline positions={polyline} pathOptions={{ color: '#3778f2', weight: 4 }} />
              )}
              {(result?.route?.stops || []).map((s, idx) => (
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
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4 border-t">
            <Stat label="Distance" value={result?.route?.distance_miles ? `${result.route.distance_miles.toFixed(1)} mi` : '--'} />
            <Stat label="Duration" value={result?.route?.duration_hours ? `${result.route.duration_hours.toFixed(1)} h` : '--'} />
            <Stat label="Stops" value={result?.route?.stops?.length ?? '--'} />
          </div>
        </section>
      </main>
      <section className="px-6 pb-10">
        <div className="bg-white rounded shadow p-4">
          <h2 className="font-semibold mb-3">Daily Logs</h2>
          {!result?.logs?.length && <p className="text-gray-600 text-sm">No logs yet. Submit the form to generate logs.</p>}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(result?.logs || []).map((log, idx) => (
              <div key={idx} className="border rounded p-3">
                <div className="text-sm text-gray-600">Day {log.day} — {log.date}</div>
                <div className="mt-2 h-40 bg-gray-100 rounded flex items-center justify-center text-gray-500 text-sm">
                  {/* Placeholder: Frontend will render SVG grid later from data */}
                  Log grid preview
                </div>
                {log.pdf_url && (
                  <a className="mt-2 inline-block text-brand-600 hover:underline text-sm" href={log.pdf_url} target="_blank" rel="noreferrer">Download PDF</a>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}

function Stat({ label, value }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-gray-500">{label}</div>
      <div className="text-lg font-semibold">{value}</div>
    </div>
  )
}
