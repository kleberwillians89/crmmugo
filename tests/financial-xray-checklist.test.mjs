import assert from 'node:assert/strict'
import test from 'node:test'
import { setForecastValue } from '../src/lib/financialXRay.js'
import { monthChecklist, setForecastDone } from '../src/lib/financialXRayChecklist.js'

const sample = { forecast: {} }

test('recebido e pago: check por linha e por mês', async () => {
  
  const data = structuredClone(sample)
  data.forecast = { months: ['2026-12', '2027-01'], revenue: [{ name: 'A', values: [3000, 3000] }, { name: 'B', values: [0, 500] }], mugoCosts: [{ name: 'Salário', values: [1000, 1000] }], personalCosts: [{ name: 'Aluguel', values: [2000, 1500] }] }
  let list = monthChecklist(data.forecast, '2026-12')
  assert.deepEqual([list.receive.length, list.pay.length, list.toReceive, list.toPay, list.received, list.paid], [1, 2, 3000, 3000, 0, 0])
  const marked = setForecastDone(setForecastDone(data, 'revenue', 0, 0, true), 'personalCosts', 0, 0, true)
  list = monthChecklist(marked.forecast, '2026-12')
  assert.deepEqual([list.received, list.paid, list.cash], [3000, 2000, 1000])
  assert.equal(monthChecklist(marked.forecast, '2027-01').received, 0)
  assert.equal(data.forecast.revenue[0].done, undefined)
  const edited = setForecastValue(marked, 'revenue', 0, 0, 3500)
  assert.equal(monthChecklist(edited.forecast, '2026-12').received, 3500)
  assert.equal(monthChecklist(data.forecast, '2027-03'), null)
})
