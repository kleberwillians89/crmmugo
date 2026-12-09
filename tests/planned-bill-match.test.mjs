import assert from 'node:assert/strict'
import test from 'node:test'
import { matchPlannedBill } from '../supabase/functions/_shared/receivablesCore.js'

const bill = (id, name, due, amount, status = 'pending') => ({ id, due_date: due, amount, status, expenses: { name } })
const rows = [
  bill('a', 'Aluguel', '2026-12-10', 2000), bill('b', 'Aluguel', '2027-01-10', 1600),
  bill('c', 'Cartão Júlia', '2026-12-10', 600), bill('d', 'Cartão Kleber', '2026-12-10', 250),
  bill('e', 'Luz', '2026-12-15', 250, 'paid'), bill('f', 'Gás', '2026-11-20', 60, 'overdue'),
]

test('paguei 2000 aluguel marca a conta prevista de dezembro', () => {
  assert.equal(matchPlannedBill(rows, 'aluguel', 2000, '2026-12-09').id, 'a')
  assert.equal(matchPlannedBill(rows, 'cartao julia', 600, '2026-12-09').id, 'c')
  assert.equal(matchPlannedBill(rows, 'gas', 60, '2026-12-09').id, 'f') // atrasada também vale
})

test('sem conta clara, segue criando gasto novo', () => {
  assert.equal(matchPlannedBill(rows, 'mercado', 300, '2026-12-09'), null)
  assert.equal(matchPlannedBill(rows, 'cartao', 600, '2026-12-09').id, 'c') // duas contas, o valor desempata
  assert.equal(matchPlannedBill(rows, 'cartao', 999, '2026-12-09'), null)
  assert.equal(matchPlannedBill(rows, 'luz', 250, '2026-12-09'), null) // já paga
})
