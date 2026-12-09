import assert from 'node:assert/strict'
import test from 'node:test'
import { expenseOperations, linkForecast, snapshotWithoutLinks, unsavedCosts } from '../src/lib/xrayExpenseLink.js'

const raw = { forecast: { months: ['2026-12', '2027-01'], revenue: [{ name: 'Cliente', values: [1000, 1000] }],
  mugoCosts: [{ name: 'Antigo', values: [1, 1] }], personalCosts: [{ name: 'Antigo casa', values: [2, 2] }] } }
const exp = (id, name, area) => ({ id, name, financial_scope: area })
const inst = (id, expense, due, amount, status = 'pending', paid = 0) => ({ id, expense_id: expense.id, expenses: expense, due_date: due, amount, status, paid_amount: paid })
const aluguel = exp('e1', 'Aluguel', 'household'), salario = exp('e2', 'Salário Ana', 'business'), luz = exp('e3', 'Luz', 'household')
const rows = [
  inst('i1', aluguel, '2026-12-05', 500, 'paid', 500), inst('i2', aluguel, '2027-01-05', 600),
  inst('i3', salario, '2026-12-05', 400), inst('i4', salario, '2027-01-05', 400),
  inst('i5', luz, '2026-12-15', 100), inst('i6', luz, '2026-12-20', 50), inst('i7', luz, '2027-01-15', 80, 'cancelled'),
  inst('i8', aluguel, '2027-03-05', 999),
]

test('gastos da previsão vêm das parcelas de Despesas', () => {
  const linked = linkForecast(raw, rows)
  assert.deepEqual(linked.forecast.personalCosts.map((l) => [l.name, l.values, l.done]), [['Aluguel', [500, 600], [true, false]], ['Luz', [150, 0], [false, false]]])
  assert.deepEqual(linked.forecast.mugoCosts.map((l) => [l.name, l.values]), [['Salário Ana', [400, 400]]])
  assert.deepEqual(linked.forecast.revenue, raw.forecast.revenue)
  assert.equal(raw.forecast.mugoCosts[0].name, 'Antigo')
})

test('editar no Raio-X vira operação em Despesas', () => {
  const before = linkForecast(raw, rows)
  const after = structuredClone(before)
  const [aluguelLine, luzLine] = after.forecast.personalCosts
  aluguelLine.values[1] = 650 // valor
  aluguelLine.done[1] = true // check pago
  aluguelLine.name = 'Aluguel + condomínio' // nome
  luzLine.values[0] = 0 // zerar = cancelar
  luzLine.values[1] = 90 // mês sem parcela = criar
  after.forecast.mugoCosts = [] // apagar linha = cancelar parcelas em aberto
  after.forecast.personalCosts.push({ name: 'Gás', values: [60, 0] }) // linha nova = criar
  const ops = expenseOperations(before, after).map((op) => [op.type, op.row?.id || op.expenseId || op.name, op.amount ?? op.name ?? null])
  assert.deepEqual(ops, [
    ['cancel', 'i3', null], ['cancel', 'i4', null],
    ['rename', 'e1', 'Aluguel + condomínio'],
    ['amount', 'i2', 650], ['pay', 'i2', 650],
    ['cancel', 'i5', null], ['cancel', 'i6', null], ['create', 'Luz', 90],
    ['create', 'Gás', 60],
  ])
})

test('desmarcar pago reabre e nada muda quando nada mudou', () => {
  const before = linkForecast(raw, rows)
  assert.deepEqual(expenseOperations(before, before), [])
  const after = { ...before, forecast: { ...before.forecast, personalCosts: before.forecast.personalCosts.map((l, i) => (i === 0 ? { ...l, done: [false, false] } : l)) } }
  assert.deepEqual(expenseOperations(before, after).map((op) => [op.type, op.row.id]), [['unpay', 'i1']])
})

test('a foto do Raio-X não guarda os gastos ligados', () => {
  const saved = snapshotWithoutLinks(linkForecast(raw, rows), raw)
  assert.deepEqual(saved.forecast.mugoCosts, raw.forecast.mugoCosts)
  assert.equal(saved.forecast.linked, undefined)
})

test('zerar uma conta já paga desmarca e cancela (antes era ignorado e o valor voltava)', () => {
  const before = linkForecast(raw, rows)
  const after = structuredClone(before)
  after.forecast.personalCosts[0].values[0] = 0 // Aluguel dez estava pago
  const ops = expenseOperations(before, after).map((op) => [op.type, op.row?.id])
  assert.deepEqual(ops, [['cancelPaid', 'i1']])
})

test('depois de salvar, aponta o que não ficou gravado no banco', () => {
  const before = linkForecast(raw, rows)
  const edited = structuredClone(before)
  edited.forecast.personalCosts[1].values[0] = 0 // Luz dez zerada
  assert.deepEqual(unsavedCosts(edited, before), ['Luz 12/26'])
  const savedRows = rows.map((row) => (row.id === 'i5' || row.id === 'i6' ? { ...row, status: 'cancelled' } : row))
  assert.deepEqual(unsavedCosts(edited, linkForecast(raw, savedRows)), [])
})

test('entrada aberta leva o id e o valor que falta, para marcar recebido no Raio-X', async () => {
  const { linkRevenue } = await import('../src/lib/xrayExpenseLink.js')
  const linked = linkRevenue(raw, [
    { id: 'r1', status: 'pending', due_date: '2026-12-10', amount: 1500, received_amount: 0, clients: { company_name: 'Wes' } },
    { id: 'r2', status: 'paid', due_date: '2027-01-10', amount: 1500, received_amount: 1500, actual_brl_amount: 1500, clients: { company_name: 'Wes' } },
  ])
  const wes = linked.forecast.revenue.find((line) => line.name === 'Wes')
  assert.deepEqual(wes.receipts, [[{ id: 'r1', amount: 1500 }], []])
  assert.deepEqual(wes.done, [false, true])
})
