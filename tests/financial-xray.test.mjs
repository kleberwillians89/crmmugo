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
