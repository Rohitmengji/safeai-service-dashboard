import express from 'express'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

type UsageRecord = {
  date: string
  service: string
  region: string
  requests: number
  errors: number
  p95_ms: number | null
  cost_usd: number
}

function isUsageRecord(value: unknown): value is UsageRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return typeof record.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(record.date)
    && typeof record.service === 'string'
    && typeof record.region === 'string'
    && Number.isInteger(record.requests) && Number(record.requests) >= 0
    && Number.isInteger(record.errors) && Number(record.errors) >= 0
    && (record.p95_ms === null || (typeof record.p95_ms === 'number' && Number.isFinite(record.p95_ms) && record.p95_ms >= 0))
    && typeof record.cost_usd === 'number' && Number.isFinite(record.cost_usd)
}

const app = express()
const port = Number(process.env.PORT ?? 4000)
const datasetPath = resolve(process.cwd(), 'data/service-usage.json')

app.get('/api/usage', async (_request, response) => {
  try {
    const contents = await readFile(datasetPath, 'utf8')
    const records: unknown = JSON.parse(contents)

    if (!Array.isArray(records) || !records.every(isUsageRecord)) {
      response.status(500).json({ error: 'The service usage dataset must be an array of valid service usage records.' })
      return
    }

    response.json(records)
  } catch (error) {
    console.error('Unable to read service usage dataset:', error)
    response.status(500).json({ error: 'Unable to load the service usage dataset.' })
  }
})

app.listen(port, () => {
  console.log(`SafeAI API listening at http://localhost:${port}`)
})
