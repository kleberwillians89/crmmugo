import assert from 'node:assert/strict'
import test from 'node:test'
import { averageOf, expenseGap, forecastTotals, monthlyTotals, parseXRay } from '../src/lib/financialXRay.js'

const sample = {
  kind: 'mugo-raio-x', months: ['2026-09', '2026-10'], monthLabels: { '2026-09': 'set', '2026-10': 'out' },
  revenueByClient: [{ client: 'A', values: [1000, 2000] }, { client: 'B', values: [500, 0] }],
  expensesByMonth: [
    { group: 'Mugo', category: 'Salário', values: [300, 300] },
    { group: 'Pessoal', category: 'Mercado', values: [400, 200] },
    { group: 'Dívidas', category: 'Empréstimo', values: [100, 0] },
    { group: 'Família', category: 'Ajuda', values: [0, -50] },
    { group: 'Sócios', category: 'Sócio', values: [0, 1000] },
  ],
  whereIsEachExpense: [],
  forecast: { months: ['2026-12'], revenue: [{ values: [3000] }], mugoCosts: [{ values: [1000] }], personalCosts: [{ values: [2500] }] },
}

test('rejeita arquivo que não é o Raio-X', () => {
  assert.throws(() => parseXRay('{"kind":"outro"}'), /não é o Raio-X/)
  assert.throws(() => parseXRay('xx'), /Não consegui ler/)
})

test('separa receita, Mugô, sócios e pessoal por mês', () => {
  const [set, out] = monthlyTotals(parseXRay(JSON.stringify(sample)))
  assert.deepEqual([set.revenue, set.mugo, set.personal, set.partners, set.balance], [1500, 300, 500, 0, 700])
  assert.deepEqual([out.revenue, out.family, out.personal, out.balance], [2000, 50, 200, 550])
  assert.equal(averageOf([set, out], ['2026-09', '2026-10']).balance, 625)
})

test('previsão mostra o que sobra depois da Mugô e da casa', () => {
  const [dez] = forecastTotals(sample.forecast)
  assert.deepEqual([dez.revenue, dez.afterMugo, dez.balance], [3000, 2000, -500])
})

test('diferença entre planilha e real', () => {
  assert.equal(expenseGap({ planned: 500, real: 1570 }), 1070)
  assert.equal(expenseGap({ planned: null, real: 10 }), null)
})

test('tabela do Raio-X só deixa administradores lerem e gravarem', async () => {
  const fs = await import('node:fs')
  const sql = fs.readFileSync('supabase/migrations/202612080002_financial_xray_snapshots.sql', 'utf8')
  assert.match(sql, /enable row level security/)
  assert.match(sql, /public\.is_admin\(\)/)
  assert.match(sql, /current_organization_id\(\)/)
  assert.match(sql, /revoke all on public\.financial_xray_snapshots from anon/)
})

test('resumos para a tela simples', async () => {
  const { categoryAverages, overBudget, clientSummary, forecastAssumptions } = await import('../src/lib/financialXRay.js')
  const data = { ...sample, whereIsEachExpense: [{ item: 'FM', planned: 500, real: 1570 }, { item: 'Gás', planned: 120, real: 112 }],
    forecast: { ...sample.forecast, revenue: [{ name: 'A', values: [1000], assumption: 'Novo. SUPOSIÇÃO: começa em dez.' }] } }
  const avg = categoryAverages(data, ['2026-09', '2026-10'])
  assert.deepEqual(avg.map((row) => [row.category, row.side, row.average]), [['Sócio', 'partners', 500], ['Salário', 'mugo', 300], ['Mercado', 'house', 300], ['Empréstimo', 'house', 50]])
  assert.deepEqual(overBudget(data).map((row) => [row.item, row.gap]), [['FM', 1070]])
  assert.deepEqual(clientSummary(data).map((row) => [row.client, row.active]), [['A', true], ['B', false]])
  assert.deepEqual(forecastAssumptions(data.forecast), [{ name: 'A', text: 'começa em dez.' }])
})

test('edição da previsão e do histórico não altera o original', async () => {
  const lib = await import('../src/lib/financialXRay.js')
  const data = { ...sample, forecast: { months: ['2026-12', '2027-01'], revenue: [{ name: 'A', values: [1000, 1000] }], mugoCosts: [], personalCosts: [{ name: 'Casa', values: [500, 500] }] } }
  let next = lib.setForecastValue(data, 'revenue', 0, 1, '2500')
  next = lib.updateForecastLine(next, 'revenue', 0, { name: 'Cliente A' })
  next = lib.addForecastLine(next, 'mugoCosts', 'Contador')
  next = lib.setForecastValue(next, 'mugoCosts', 0, 0, 400)
  next = lib.removeForecastLine(next, 'personalCosts', 0)
  assert.deepEqual(lib.forecastTotals(next.forecast).map((row) => row.balance), [600, 2500])
  assert.equal(next.forecast.revenue[0].name, 'Cliente A')
  assert.equal(data.forecast.revenue[0].values[1], 1000)
  assert.equal(data.forecast.personalCosts.length, 1)
  const edited = lib.setHistoryValue(sample, 'expense', 1, 0, 900)
  assert.equal(lib.monthlyTotals(edited)[0].personal, 1000)
  assert.equal(sample.expensesByMonth[1].values[0], 400)
  const why = lib.explainAverage(sample, ['2026-09', '2026-10'])
  assert.deepEqual(why.clients.map((row) => [row.label, row.value]), [['A', 1500], ['B', 250]])
  assert.equal(why.family, 25)
  assert.deepEqual(why.house.map((row) => row.label), ['Mercado', 'Empréstimo'])
})

test('filtro de mês: um mês só ou a média', async () => {
  const lib = await import('../src/lib/financialXRay.js')
  const totals = lib.monthlyTotals(sample)
  assert.equal(lib.averageOf(totals, ['2026-10']).balance, 550)
  assert.deepEqual(lib.clientSummary({ ...sample, forecast: { revenue: [] } }, ['2026-09']).map((row) => [row.client, row.total]), [['A', 1000], ['B', 500]])
  assert.deepEqual(lib.categoryAverages(sample, ['2026-10']).map((row) => [row.category, row.average]), [['Sócio', 1000], ['Salário', 300], ['Mercado', 200]])
})

test('mês só da previsão vira uma visão igual à do Resumo', async () => {
  const { forecastMonthView } = await import('../src/lib/financialXRay.js')
  const forecast = { months: ['2026-12', '2027-01'], revenue: [{ name: 'A', values: [3000, 0] }, { name: 'B', values: [1000, 500] }], mugoCosts: [{ name: 'Kaio', values: [1000, 1000] }], personalCosts: [{ name: 'Aluguel', values: [2000, 1500] }] }
  const dez = forecastMonthView(forecast, '2026-12')
  assert.deepEqual([dez.average.revenue, dez.average.mugo, dez.average.personal, dez.average.balance], [4000, 1000, 2000, 1000])
  assert.deepEqual(dez.clients.map((row) => row.client), ['A', 'B'])
  assert.deepEqual(forecastMonthView(forecast, '2027-01').why.clients.map((row) => row.label), ['B'])
  assert.equal(forecastMonthView(forecast, '2026-11'), null)
})

test('teto de gastos: real nos meses com extrato, previsto nos futuros', async () => {
  const { capStatus, setSpendingCap, spendingCaps } = await import('../src/lib/financialXRay.js')
  const data = structuredClone(sample)
  data.expensesByMonth.push({ group: 'Pessoal', category: 'FM', values: [900, 700] }, { group: 'Pessoal', category: 'Restaurantes, delivery', values: [100, 300] })
  data.forecast.personalCosts = [{ name: 'Mercado', values: [3000] }, { name: 'Restaurantes e delivery', values: [500] }]
  assert.equal(capStatus(data, ['2026-09'])[0].over, false) // sem teto definido, nunca alerta
  data.spendingCaps = [
    { name: 'Mercado', keywords: ['mercado'], limit: 2500 },
    { name: 'FM', keywords: ['fm'], limit: 800 },
    { name: 'Delivery', keywords: ['restaurante', 'delivery'], limit: 800 },
  ]
  const [mercado, fm, delivery] = capStatus(data, ['2026-09', '2026-10'])
  assert.deepEqual([mercado.spent, fm.spent, delivery.spent], [300, 800, 200])
  assert.equal(fm.over, false)
  const dez = capStatus(data, ['2026-12'])
  assert.deepEqual(dez.map((row) => [row.spent, row.over, row.planned]), [[3000, true, true], [0, false, true], [500, false, true]])
  const edited = setSpendingCap(data, 1, { limit: 600 })
  assert.equal(spendingCaps(data)[1].limit, 800)
  assert.equal(spendingCaps(sample)[1].limit, 0)
  assert.equal(capStatus(edited, ['2026-09'])[1].over, true)
})
