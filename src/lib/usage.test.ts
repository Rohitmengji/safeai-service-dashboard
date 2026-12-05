import { describe, expect, it } from 'vitest'
import { ALL_SERVICES, analyzeUsage, filterRecords, getDailyLatency, getMetrics, type UsageRecord } from './usage'
import sourceRows from '../../data/service-usage.json'

const sample: UsageRecord[] = [
  { date: '2026-10-02', service: 'payments-api', region: 'ap-south-1', requests: 100, errors: 5, p95_ms: null, cost_usd: 10 },
  { date: '2026-10-02', service: 'payments-api', region: 'ap-south-1', requests: 100, errors: 5, p95_ms: null, cost_usd: 10 },
  { date: '2026-10-01', service: 'Payments-API', region: 'ap-south-1', requests: 500, errors: 8, p95_ms: 46, cost_usd: 12 },
  { date: '2026-10-03', service: 'search', region: 'ap-southeast-1', requests: 50, errors: 10, p95_ms: 900, cost_usd: -20 },
]

describe('service usage analysis', () => {
  it('handles an empty dataset without inventing records or latency points', () => {
    const result = analyzeUsage([])

    expect(result.uniqueRecords).toEqual([])
    expect(result.serviceOptions).toEqual([])
    expect(getMetrics(result.uniqueRecords)).toEqual({
      requests: 0,
      errors: 0,
      errorRate: 0,
      validCost: 0,
      excludedCosts: 0,
      recordCount: 0,
    })
    expect(getDailyLatency(result.uniqueRecords)).toEqual([])
  })

  it('removes exact duplicates from calculations while retaining raw input and isolating unverified services', () => {
    const result = analyzeUsage(sample)
    const filteredPayments = filterRecords(result.uniqueRecords, 'payments-api')
    const unverified = filterRecords(result.uniqueRecords, 'unverified:Payments-API')

    expect(sample).toHaveLength(4)
    expect(result.uniqueRecords).toHaveLength(3)
    expect(result.quality.duplicateRows).toBe(1)
    expect(filteredPayments).toHaveLength(1)
    expect(unverified).toHaveLength(1)
    expect(unverified[0].service).toBe('Payments-API')
  })

  it('keeps null latency missing and excludes negative cost from valid cost totals', () => {
    const result = analyzeUsage(sample)
    const metrics = getMetrics(filterRecords(result.uniqueRecords, ALL_SERVICES))
    const trend = getDailyLatency(filterRecords(result.uniqueRecords, 'payments-api'))

    expect(result.quality.missingLatencyRows).toBe(1)
    expect(result.quality.invalidCostRows).toHaveLength(1)
    expect(metrics.validCost).toBe(22)
    expect(metrics.excludedCosts).toBe(1)
    expect(metrics.requests).toBe(650)
    expect(metrics.errorRate).toBeCloseTo((23 / 650) * 100)
    expect(trend[0].p95_ms).toBeNull()
  })

  it('shows a gap when a service has no record for a day between observations', () => {
    const records: UsageRecord[] = [
      { date: '2026-10-18', service: 'web-gateway', region: 'ap-south-1', requests: 100, errors: 1, p95_ms: 42, cost_usd: 10 },
      { date: '2026-10-20', service: 'web-gateway', region: 'ap-south-1', requests: 120, errors: 2, p95_ms: 46, cost_usd: 12 },
    ]

    expect(getDailyLatency(records)).toEqual([
      { date: '2026-10-18', p95_ms: 42 },
      { date: '2026-10-19', p95_ms: null },
      { date: '2026-10-20', p95_ms: 46 },
    ])
  })

  it('audits the supplied source totals and keeps the October 19 classification separate', () => {
    const suppliedRecords = sourceRows as UsageRecord[]
    const result = analyzeUsage(suppliedRecords)
    const allMetrics = getMetrics(result.uniqueRecords)
    const normalPayments = filterRecords(result.uniqueRecords, 'payments-api')
    const unverifiedPayments = filterRecords(result.uniqueRecords, 'unverified:Payments-API')

    expect(suppliedRecords).toHaveLength(241)
    expect(result.uniqueRecords).toHaveLength(240)
    expect(result.quality.duplicateRows).toBe(1)
    expect(allMetrics.requests).toBe(44_817_354)
    expect(allMetrics.errors).toBe(168_255)
    expect(allMetrics.validCost).toBeCloseTo(16_860.28, 2)
    expect(normalPayments).toHaveLength(30)
    expect(normalPayments.some((record) => record.service === 'Payments-API')).toBe(false)
    expect(unverifiedPayments).toHaveLength(1)
    expect(unverifiedPayments[0].date).toBe('2026-10-19')
    expect(unverifiedPayments[0].service).toBe('Payments-API')
    expect(unverifiedPayments[0].requests).toBe(588_035)
  })

  it('keeps the missing October 19 web-gateway service-day as a chart gap', () => {
    const suppliedRecords = sourceRows as UsageRecord[]
    const analysis = analyzeUsage(suppliedRecords)
    const gatewayTrend = getDailyLatency(filterRecords(analysis.uniqueRecords, 'web-gateway'))

    expect(gatewayTrend.find((day) => day.date === '2026-10-19')?.p95_ms).toBeNull()
  })
})
