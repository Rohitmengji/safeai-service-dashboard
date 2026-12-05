export type UsageRecord = {
  date: string
  service: string
  region: string
  requests: number
  errors: number
  p95_ms: number | null
  cost_usd: number
}

export type ServiceOption = {
  key: string
  label: string
}

export type DashboardMetrics = {
  requests: number
  errors: number
  errorRate: number
  validCost: number
  excludedCosts: number
  recordCount: number
}

export type DailyLatency = {
  date: string
  p95_ms: number | null
}

export type DataQuality = {
  duplicateRows: number
  unverifiedRecords: UsageRecord[]
  missingLatencyRows: number
  invalidCostRows: UsageRecord[]
  outOfOrderRows: number
}

export const ALL_SERVICES = 'all'
export const UNVERIFIED_PREFIX = 'unverified:'

export function serviceKey(record: UsageRecord): string {
  const normalizedName = record.service.trim().toLowerCase()
  if (record.service !== normalizedName) {
    return `${UNVERIFIED_PREFIX}${record.service}`
  }
  return normalizedName
}

function stableRecordKey(record: UsageRecord): string {
  return JSON.stringify(Object.keys(record).sort().map((key) => [key, record[key as keyof UsageRecord]]))
}

export function analyzeUsage(records: UsageRecord[]) {
  const seen = new Set<string>()
  const uniqueRecords: UsageRecord[] = []
  let duplicateRows = 0

  for (const record of records) {
    const key = stableRecordKey(record)
    if (seen.has(key)) {
      duplicateRows += 1
      continue
    }
    seen.add(key)
    uniqueRecords.push(record)
  }

  const unverifiedRecords = uniqueRecords.filter((record) => serviceKey(record).startsWith(UNVERIFIED_PREFIX))
  const invalidCostRows = uniqueRecords.filter((record) => record.cost_usd < 0)
  const missingLatencyRows = uniqueRecords.filter((record) => record.p95_ms === null).length
  const outOfOrderRows = uniqueRecords.reduce((count, record, index) => {
    if (index === 0) return count
    return record.date < uniqueRecords[index - 1].date ? count + 1 : count
  }, 0)

  const optionsByKey = new Map<string, ServiceOption>()
  for (const record of uniqueRecords) {
    const key = serviceKey(record)
    optionsByKey.set(key, {
      key,
      label: key.startsWith(UNVERIFIED_PREFIX)
        ? `${record.service} · unverified`
        : record.service,
    })
  }

  return {
    uniqueRecords,
    serviceOptions: [...optionsByKey.values()].sort((a, b) => a.label.localeCompare(b.label)),
    quality: {
      duplicateRows,
      unverifiedRecords,
      missingLatencyRows,
      invalidCostRows,
      outOfOrderRows,
    } satisfies DataQuality,
  }
}

export function filterRecords(records: UsageRecord[], selectedService: string): UsageRecord[] {
  if (selectedService === ALL_SERVICES) return records
  return records.filter((record) => serviceKey(record) === selectedService)
}

export function getMetrics(records: UsageRecord[]): DashboardMetrics {
  const requests = records.reduce((sum, record) => sum + record.requests, 0)
  const errors = records.reduce((sum, record) => sum + record.errors, 0)
  const validCost = records.reduce((sum, record) => sum + (record.cost_usd >= 0 ? record.cost_usd : 0), 0)

  return {
    requests,
    errors,
    errorRate: requests === 0 ? 0 : (errors / requests) * 100,
    validCost,
    excludedCosts: records.filter((record) => record.cost_usd < 0).length,
    recordCount: records.length,
  }
}

export function getDailyLatency(records: UsageRecord[]): DailyLatency[] {
  if (records.length === 0) return []

  const byDate = new Map(records.map((record) => [record.date, record.p95_ms]))
  const sortedDates = [...byDate.keys()].sort()
  const first = new Date(`${sortedDates[0]}T00:00:00Z`)
  const last = new Date(`${sortedDates[sortedDates.length - 1]}T00:00:00Z`)
  const days: DailyLatency[] = []

  for (let timestamp = first.getTime(); timestamp <= last.getTime(); timestamp += 86_400_000) {
    const date = new Date(timestamp).toISOString().slice(0, 10)
    days.push({ date, p95_ms: byDate.get(date) ?? null })
  }

  return days
}

export function getSearchInsight(records: UsageRecord[]) {
  const searchRecords = records
    .filter((record) => serviceKey(record) === 'search' && record.p95_ms !== null)
    .sort((a, b) => a.date.localeCompare(b.date))

  if (searchRecords.length < 14) return null

  const previous = searchRecords.slice(-14, -7)
  const latest = searchRecords.slice(-7)
  const average = (items: UsageRecord[]) => items.reduce((sum, item) => sum + (item.p95_ms ?? 0), 0) / items.length
  const previousAverage = average(previous)
  const latestAverage = average(latest)

  return {
    previousAverage,
    latestAverage,
    changePercent: previousAverage === 0 ? 0 : ((latestAverage - previousAverage) / previousAverage) * 100,
    firstDate: latest[0].date,
    lastDate: latest[latest.length - 1].date,
  }
}
