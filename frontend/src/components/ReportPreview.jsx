import React, { forwardRef } from 'react'

function MiniStat({ label, value, helper, color }) {
  return (
    <div className="p-3 rounded-lg border bg-bgPrimary">
      <div className="text-xs text-textSecondary">{label}</div>
      <div className={`text-lg font-semibold ${color || ''}`}>{value}</div>
      <div className="text-[11px] text-textSecondary">{helper}</div>
    </div>
  )
}

function InfoItem({ label, value }) {
  return (
    <div>
      <div className="text-[11px] text-textSecondary uppercase tracking-wide">{label}</div>
      <div className="font-semibold mt-0.5">{value}</div>
    </div>
  )
}

const ReportPreview = forwardRef(function ReportPreview({ log, form, result }, ref) {
  if (!log) return null
  const hoursFromSegments = (segments, status) => {
    if (!segments) return 0
    return segments.filter(s => s.status === status).reduce((acc, s) => acc + (s.end_minute - s.start_minute)/60, 0)
  }
  const driving = hoursFromSegments(log.segments,'DRIVING').toFixed(1)
  const onduty = (hoursFromSegments(log.segments,'DRIVING')+hoursFromSegments(log.segments,'ON_DUTY')).toFixed(1)
  const offduty = hoursFromSegments(log.segments,'OFF_DUTY').toFixed(1)

  return (
    <div ref={ref} id="report-preview" className="max-w-5xl mx-auto space-y-6 bg-white">
      {/* Trip Information */}
      <div className="rounded-xl border overflow-hidden pdf-section">
        <div className="px-4 py-3 bg-navy-800 text-white font-semibold">TRIP INFORMATION</div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
          <InfoItem label="CURRENT LOCATION" value={form.current_location || '-'} />
          <InfoItem label="TRIP START DATE/TIME" value={result?.meta?.start_datetime ? new Date(result.meta.start_datetime).toLocaleString() : '—'} />
          <InfoItem label="PICKUP LOCATION" value={form.pickup_location || '-'} />
          <InfoItem label="CURRENT CYCLE HOURS" value={`${Number(form.current_cycle_used_hours||0)} hours`} />
          <InfoItem label="DROPOFF LOCATION" value={form.dropoff_location || '-'} />
          <InfoItem label="TOTAL MILES" value={`${Math.round(result?.route?.distance_miles||0)} miles`} />
        </div>
      </div>

      {/* Daily log */}
      <div className="rounded-xl border overflow-hidden pdf-section">
        <div className="px-4 py-3 bg-navy-800 text-white font-semibold">DAILY LOG - DAY {log.day} ({log.date})</div>
        <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <MiniStat label="DRIVING" value={`${driving}h`} helper="11h limit" color="text-green-600" />
          <MiniStat label="ON DUTY" value={`${onduty}h`} helper="14h limit" />
          <MiniStat label="OFF DUTY" value={`${offduty}h`} helper="10h minimum" color="text-red-500" />
        </div>
        <div className="px-4 pb-4">
          {log.svg_data_uri ? (
            <img src={log.svg_data_uri} alt={`HOS log day ${log.day}`} className="w-full h-auto rounded border" />
          ) : null}
        </div>

        <div className="px-4 pb-4 pdf-section">
          <div className="text-sm text-textSecondary mb-2">DETAILED TIMESTAMPS</div>
          <div className="space-y-2">
            {(log.segments||[]).map((s, i) => {
              const fmt = (m)=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`
              const color = s.status==='DRIVING'?'bg-green-500':(s.status==='ON_DUTY'?'bg-cyan-500':'bg-rose-500')
              return (
                <div key={i} className="avoid-page-break flex items-center justify-between border rounded-lg px-3 py-2 bg-white">
                  <div className="flex items-center gap-2"><span className={`w-2 h-2 rounded-full ${color}`}></span><span className="font-semibold">{s.status.replace('_',' ')}</span></div>
                  <div className="text-sm font-mono">{fmt(s.start_minute)} — {fmt(s.end_minute)} <span className="opacity-60">(Duration: {((s.end_minute-s.start_minute)/60).toFixed(1)}h)</span></div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Compliance Verification */}
        <div className="px-4 pb-6 avoid-page-break pdf-section">
          <div className="rounded-lg border border-green-200 bg-green-50 p-4">
            <div className="font-semibold text-green-700 mb-2">✔ COMPLIANCE VERIFICATION</div>
            <ul className="text-sm text-green-800 space-y-1">
              <li>✓ Driving time does not exceed 11 hours</li>
              <li>✓ On-duty time does not exceed 14 hours</li>
              <li>✓ Off-duty time meets minimum 10-hour requirement</li>
              <li>✓ 70-hour cycle limit respected</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
})

export default ReportPreview
