import { useEffect, useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ALL_SERVICES,
  analyzeUsage,
  filterRecords,
  getDailyLatency,
  getMetrics,
  getSearchInsight,
  type UsageRecord,
} from './lib/usage'

const numberFormat = new Intl.NumberFormat('en-US')
const currencyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit' })

function formatDate(value: string) {
  return dateFormat.format(new Date(`${value}T00:00:00`))
}

function App() {
  const [records, setRecords] = useState<UsageRecord[] | null>(null)
  const [loadingError, setLoadingError] = useState('')
  const [selectedService, setSelectedService] = useState(ALL_SERVICES)

  useEffect(() => {
    const controller = new AbortController()
    const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? ''
    fetch(`${apiBaseUrl}/api/usage`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('The service usage data could not be loaded.')
        return response.json() as Promise<UsageRecord[]>
      })
      .then(setRecords)
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setLoadingError(error instanceof Error ? error.message : 'Something went wrong loading the data.')
      })
    return () => controller.abort()
  }, [])

  const analysis = useMemo(() => (records ? analyzeUsage(records) : null), [records])
  const filteredRecords = useMemo(
    () => (analysis ? filterRecords(analysis.uniqueRecords, selectedService) : []),
    [analysis, selectedService],
  )
  const metrics = useMemo(() => getMetrics(filteredRecords), [filteredRecords])
  const searchInsight = useMemo(
    () => (analysis ? getSearchInsight(analysis.uniqueRecords) : null),
    [analysis],
  )

  if (!records && !loadingError) {
    return <main className="page-shell"><p className="loading-state" role="status">Loading service usage…</p></main>
  }

  if (loadingError || !analysis) {
    return (
      <main className="page-shell">
        <section className="error-state" role="alert">
          <span className="eyebrow">DATA CONNECTION</span>
          <h1>We couldn’t load service usage.</h1>
          <p>{loadingError || 'No usage data was returned by the API.'}</p>
          <p>Start the app from the project root with <code>npm run dev</code>.</p>
        </section>
      </main>
    )
  }

  const sourceRecords = records ?? []
  const selectedOption = analysis.serviceOptions.find((option) => option.key === selectedService)
  const chartService = selectedService === ALL_SERVICES ? 'search' : selectedService
  const chartRecords = filterRecords(analysis.uniqueRecords, chartService)
  const chartData = getDailyLatency(chartRecords)
  const chartTitle = selectedService === ALL_SERVICES
    ? 'Search · operational watch'
    : selectedOption?.label ?? 'Selected service'
  const totalDays = new Set(sourceRecords.map((record) => record.date)).size
  const dateStart = sourceRecords.reduce((min, record) => record.date < min ? record.date : min, sourceRecords[0].date)
  const dateEnd = sourceRecords.reduce((max, record) => record.date > max ? record.date : max, sourceRecords[0].date)
  const latestSearchP95 = filterRecords(analysis.uniqueRecords, 'search')
    .filter((record) => record.p95_ms !== null)
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1)?.p95_ms

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="SafeAI service health home">
          <span className="brand-mark" aria-hidden="true"><span /></span>
          <span>SafeAI</span>
          <span className="brand-divider">/</span>
          <span className="brand-section">Service health</span>
        </a>
        <div className="topbar-status"><span className="status-dot" /> OPERATIONS OVERVIEW</div>
      </header>

      <div className="content" id="top">
        <section className="intro" aria-labelledby="page-title">
          <div>
            <p className="eyebrow">SERVICE OPERATIONS <span className="eyebrow-rule" /></p>
            <h1 id="page-title">A clear view of service health.</h1>
            <p className="intro-copy">Thirty days of usage, reliability and spend across your services.</p>
          </div>
          <div className="period-chip"><span className="period-icon" aria-hidden="true">◷</span>{formatDate(dateStart)} — {formatDate(dateEnd)} <span className="period-days">{totalDays} DAYS</span></div>
        </section>

        <section className="insight-card" aria-labelledby="insight-title">
          <div className="insight-icon" aria-hidden="true"><span>↗</span></div>
          <div className="insight-content">
            <div className="insight-heading"><span className="insight-label">NEEDS ATTENTION</span><span className="insight-service">SEARCH</span></div>
            <h2 id="insight-title">Search latency is trending sharply upward.</h2>
            {searchInsight ? (
              <p>Average daily p95 moved from <strong>{Math.round(searchInsight.previousAverage)} ms</strong> to <strong>{Math.round(searchInsight.latestAverage)} ms</strong> across the latest two 7-day periods (latest: {formatDate(searchInsight.firstDate)}–{formatDate(searchInsight.lastDate)}), a <strong>{Math.round(searchInsight.changePercent)}% increase</strong>.</p>
            ) : (
              <p>There isn’t enough search latency history to compare two complete 7-day periods.</p>
            )}
          </div>
          <div className="insight-current"><span>LATEST P95</span><strong>{latestSearchP95 == null ? '—' : `${numberFormat.format(latestSearchP95)} ms`}</strong></div>
        </section>

        <section className="metrics-grid" aria-label="Usage summary" aria-live="polite">
          <article className="metric-card">
            <div className="metric-top"><span className="metric-icon requests-icon" aria-hidden="true">↗</span><span className="metric-caption">VOLUME</span></div>
            <p className="metric-label">Total requests</p>
            <p className="metric-value">{numberFormat.format(metrics.requests)}</p>
            <p className="metric-foot">{metrics.recordCount} unique service-days in view</p>
          </article>
          <article className="metric-card">
            <div className="metric-top"><span className="metric-icon errors-icon" aria-hidden="true">!</span><span className="metric-caption">RELIABILITY</span></div>
            <p className="metric-label">Weighted error rate</p>
            <p className="metric-value">{metrics.errorRate.toFixed(2)}<span className="metric-unit">%</span></p>
            <p className="metric-foot">{numberFormat.format(metrics.errors)} errors / {numberFormat.format(metrics.requests)} requests</p>
          </article>
          <article className="metric-card">
            <div className="metric-top"><span className="metric-icon cost-icon" aria-hidden="true">$</span><span className="metric-caption">COST</span></div>
            <p className="metric-label">Valid total cost</p>
            <p className="metric-value">{currencyFormat.format(metrics.validCost)}</p>
            <p className="metric-foot">{metrics.excludedCosts ? `${metrics.excludedCosts} invalid cost excluded` : 'Negative cost entries excluded'}</p>
          </article>
        </section>

        <section className="panel chart-panel" aria-labelledby="latency-title">
          <div className="panel-header chart-header">
            <div>
              <p className="eyebrow">LATENCY <span className="eyebrow-rule" /></p>
              <h2 id="latency-title">Daily p95 response time</h2>
              <p className="panel-subtitle">{chartTitle} <span className="subtitle-separator">·</span> milliseconds</p>
            </div>
            <div className="filter-control">
              <label htmlFor="service-filter">SERVICE</label>
              <select id="service-filter" value={selectedService} onChange={(event) => setSelectedService(event.target.value)}>
                <option value={ALL_SERVICES}>All services</option>
                {analysis.serviceOptions.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
              </select>
            </div>
          </div>
          {selectedService === ALL_SERVICES && <p className="chart-note">The chart follows Search as the current operational watch; summary metrics include all unique records.</p>}
          <div className="chart-wrap" role="img" aria-label={`${chartTitle} p95 response time over ${chartData.length} days. Missing latency values are left as gaps.`}>
            {chartData.length ? (
              <ResponsiveContainer width="100%" height="100%" minHeight={260}>
                <LineChart data={chartData} margin={{ top: 12, right: 16, left: 4, bottom: 4 }}>
                  <CartesianGrid stroke="#27332c" strokeDasharray="3 6" vertical={false} />
                  <XAxis dataKey="date" tickFormatter={formatDate} tickLine={false} axisLine={false} tick={{ fill: '#849187', fontSize: 11 }} minTickGap={28} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: '#849187', fontSize: 11 }} width={52} tickFormatter={(value: number) => `${value}`} />
                  <Tooltip
                    labelFormatter={(label) => formatDate(String(label))}
                    formatter={(value) => [value === null ? 'Missing' : `${numberFormat.format(Number(value))} ms`, 'p95 latency']}
                    contentStyle={{ background: '#171f1a', border: '1px solid #344239', borderRadius: 10, color: '#f1f5ef' }}
                    labelStyle={{ color: '#bac5ba', marginBottom: 4 }}
                  />
                  <Line type="monotone" dataKey="p95_ms" name="p95 latency" stroke="#69d5a0" strokeWidth={2.5} dot={{ fill: '#101713', stroke: '#69d5a0', strokeWidth: 2, r: 3 }} activeDot={{ r: 5, fill: '#b7f0d1', stroke: '#101713', strokeWidth: 2 }} connectNulls={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : <div className="empty-chart">No latency readings are available for this service.</div>}
          </div>
          <div className="sr-only">
            <table>
              <caption>{chartTitle} daily p95 latency values; missing values indicate no reported reading.</caption>
              <thead><tr><th scope="col">Date</th><th scope="col">p95 latency</th></tr></thead>
              <tbody>{chartData.map((day) => <tr key={day.date}><th scope="row">{formatDate(day.date)}</th><td>{day.p95_ms === null ? 'Missing' : `${day.p95_ms} ms`}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="chart-legend"><span className="legend-line" /> P95 latency <span className="legend-gap">Gaps indicate missing source values</span></div>
        </section>

        <section className="quality-section" aria-labelledby="quality-title">
          <div className="quality-heading">
            <div><p className="eyebrow">DATA INTEGRITY <span className="eyebrow-rule" /></p><h2 id="quality-title">Records to review</h2></div>
            <span className="quality-count">{analysis.quality.duplicateRows + analysis.quality.unverifiedRecords.length + analysis.quality.missingLatencyRows + analysis.quality.invalidCostRows.length + analysis.quality.outOfOrderRows} FLAGS</span>
          </div>
          <div className="quality-grid">
            <article className="quality-card">
              <span className="quality-indicator amber" aria-hidden="true">!</span>
              <div><h3>Unverified service classification</h3><p><code>Payments-API</code> on Oct 19 is kept under its original name and excluded from normal <code>payments-api</code> metrics.</p>
                {analysis.quality.unverifiedRecords.map((record) => <div className="raw-record" key={`${record.date}-${record.service}`}><span>{record.date} · {record.region}</span><strong>{numberFormat.format(record.requests)} req</strong><span>{numberFormat.format(record.errors)} errors</span><span>{record.p95_ms === null ? '— ms p95' : `${numberFormat.format(record.p95_ms)} ms p95`}</span><span>{currencyFormat.format(record.cost_usd)}</span></div>)}
              </div>
            </article>
            <article className="quality-card">
              <span className="quality-indicator amber" aria-hidden="true">!</span>
              <div><h3>Cost &amp; latency anomalies</h3><p>{analysis.quality.invalidCostRows.length} negative cost entry excluded from valid cost totals; {analysis.quality.missingLatencyRows} latency values remain missing.</p>
                {analysis.quality.invalidCostRows.map((record) => <div className="quality-detail" key={`cost-${record.date}-${record.service}`}>{record.date} · {record.service}: {currencyFormat.format(record.cost_usd)} excluded</div>)}
                <div className="quality-detail">Null p95 values are preserved as missing and shown as chart gaps.</div>
              </div>
            </article>
            <article className="quality-card">
              <span className="quality-indicator blue" aria-hidden="true">↻</span>
              <div><h3>Duplicate &amp; ordering checks</h3><p>{analysis.quality.duplicateRows} exact duplicate removed from analytical calculations; source remains available through the API.</p>
                <div className="quality-detail">{analysis.quality.outOfOrderRows} out-of-order date transition sorted chronologically for the chart.</div>
              </div>
            </article>
          </div>
          <p className="source-note">Source: <code>data/service-usage.json</code> · raw records are served unchanged by the API · {sourceRecords.length} source records</p>
        </section>

        <footer className="footer"><span>SAFEAI SERVICE OPERATIONS</span><span>30-DAY USAGE SNAPSHOT <span className="footer-separator">/</span> OCT 2026</span></footer>
      </div>
    </main>
  )
}

export default App
