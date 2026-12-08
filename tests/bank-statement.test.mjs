import assert from 'node:assert/strict'
import test from 'node:test'
import { categorize, mergeStatement, normalizeName, parseStatementLines } from '../src/lib/bankStatement.js'

const lines = [
  '01 DE NOVEMBRO DE 2026 a 30 DE NOVEMBRO DE 2026        VALORES EM R$',
  '10 NOV 2026       Total de entradas                                  + 8.400,00',
  '                  Transferência recebida pelo Pix          CLIENTE A LTDA - 12.345.678/0001-90 -      7.000,00',
  '                                                           ITAÚ UNIBANCO S.A. (0341) Agência: 3295 Conta:',
  '                  Transferência Recebida                   Fulano de Tal - •••.788.728-•• - NU         1.400,00',
  '                  Total de saídas                                                   - 1.236,90',
  '                  Compra no débito                         IFOOD *RESTAURANTE                           136,90',
  '                  Transferência enviada pelo Pix           FULANO DE TAL - •••.788.728-•• -           1.100,00',
  '                  Saldo do dia                                                          7.163,10',
  '11 NOV 2026       Total de saídas                                                     - 50,00',
  '                  Aplicação RDB                                                                  50,00',
]

test('lê data, tipo, nome, valor e sinal do extrato', () => {
  const items = parseStatementLines(lines)
  assert.equal(items.length, 5)
  assert.deepEqual(items[0], { date: '2026-11-10', type: 'Transferência recebida pelo Pix', name: 'CLIENTE A LTDA', amount: 7000 })
  assert.equal(items[2].amount, -136.9)
  assert.equal(items[3].name, 'FULANO DE TAL')
  assert.deepEqual([items[4].date, items[4].amount], ['2026-11-11', -50])
})

test('categoriza por regra aprendida, palavra-chave e tipo', () => {
  const rules = { 'FULANO DE TAL': ['Interno', 'Transferência entre contas de vocês'], 'CLIENTE A LTDA': ['Receita', 'Cliente A'] }
  const [receita, interno, ifood, saida, rdb] = parseStatementLines(lines).map((item) => categorize(item, rules))
  assert.deepEqual([receita.group, receita.category, receita.how], ['Receita', 'Cliente A', 'regra'])
  assert.equal(interno.group, 'Interno')
  assert.deepEqual([ifood.category, ifood.how], ['Restaurantes, delivery, bares e lanches', 'palavra'])
  assert.equal(saida.group, 'Interno')
  assert.equal(rdb.group, 'Neutro')
  assert.equal(categorize({ name: 'ALGUEM NOVO', type: 'Transferência enviada pelo Pix', amount: -10 }).how, null)
  assert.equal(normalizeName('José Á. Silva - 123'), 'JOSE A SILVA')
})

test('soma ao Raio-X sem duplicar e cria mês novo', () => {
  const data = { months: ['2026-11'], monthLabels: { '2026-11': 'nov' }, revenueByClient: [{ client: 'Cliente A', values: [100] }],
    expensesByMonth: [{ group: 'Pessoal', category: 'Mercado', values: [50] }], knownKeys: ['2026-11-10|-13690'], rules: {} }
  const items = [
    { date: '2026-11-10', name: 'IFOOD', amount: -136.9, group: 'Pessoal', category: 'Mercado' },
    { date: '2026-12-02', name: 'MERCADINHO', amount: -20, group: 'Pessoal', category: 'Mercado' },
    { date: '2026-12-03', name: 'CLIENTE A LTDA', amount: 700, group: 'Receita', category: 'Cliente A' },
    { date: '2026-12-03', name: 'EU MESMO', amount: -300, group: 'Interno', category: 'Transferência entre contas de vocês' },
    { date: '2026-12-04', name: 'NOVO', amount: -15, group: 'Pessoal', category: 'Padaria' },
  ]
  const result = mergeStatement(data, items, { fileName: 'dez.pdf' })
  assert.deepEqual([result.added, result.skipped, result.ignored], [3, 1, 1])
  assert.deepEqual(result.data.months, ['2026-11', '2026-12'])
  assert.equal(result.data.monthLabels['2026-12'], 'dez')
  assert.deepEqual(result.data.expensesByMonth[0].values, [50, 20])
  assert.deepEqual(result.data.revenueByClient[0].values, [100, 700])
  assert.deepEqual(result.data.expensesByMonth[1], { group: 'Pessoal', category: 'Padaria', values: [0, 15] })
  assert.deepEqual(result.data.rules.MERCADINHO, ['Pessoal', 'Mercado'])
  assert.equal(data.months.length, 1, 'não altera o original')
  assert.equal(mergeStatement(result.data, items).added, 0, 'enviar o mesmo extrato de novo não soma de novo')
})
