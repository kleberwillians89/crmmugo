import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { defaultReserveGoal, estimatedMonthlyYield, monthlyToReachGoal, monthsCovered, reservesOverview, suggestedReserve, summarizeGoal } from '../src/lib/reserves.js'
import { parseInternalCommand, financialScopeFromText } from '../supabase/functions/_shared/internalCommandCore.js'
import { pickGoal, reserveSuggestion, reservesReply } from '../supabase/functions/_shared/reservesCore.js'
import { ACCOUNTANT_PAGES, visibleGroups } from '../src/config/navigationGroups.js'
import { secretaryActionToCommand } from '../supabase/functions/_shared/internalSecretaryAgent.js'

const now = new Date('2026-12-03T15:00:00-03:00')
const parse = (text) => parseInternalCommand(text, { now })
const brl = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
const goal = (over = {}) => ({ id: 'g1', name: 'Reserva Mugô', scope: 'business', kind: 'emergency', status: 'active', target_amount: 21000, is_default_reserve: true, cdi_percentage: 100, financial_goal_movements: [], ...over })

test('guardar primeiro: 10% em centavos e sem valor negativo', () => {
  assert.equal(suggestedReserve(3200), 320)
  assert.equal(suggestedReserve(1234.56, 10), 123.46)
  assert.equal(suggestedReserve(1000, 0), 0)
  assert.equal(suggestedReserve(-50), 0)
  assert.equal(reserveSuggestion(3200, 10), 320)
  assert.equal(reserveSuggestion(999.99, 15), 150)
})

test('cofrinho: saldo vem só dos movimentos, com rendimento e retirada', () => {
  const summary = summarizeGoal(goal({ financial_goal_movements: [
    { id: 1, amount: 1000, source_type: 'manual', occurred_on: '2026-12-01' },
    { id: 2, amount: 11.2, source_type: 'yield', occurred_on: '2026-12-02' },
    { id: 3, amount: -200, source_type: 'withdrawal', occurred_on: '2026-12-03' },
  ] }))
  assert.equal(summary.balance, 811.2)
  assert.equal(summary.yieldTotal, 11.2)
  assert.equal(summary.missing, 20188.8)
  assert.equal(summary.movements[0].id, 3)
  assert.ok(summary.estimatedMonthlyYield > 8 && summary.estimatedMonthlyYield < 10)
})

test('reserva cobre meses de custo e meta com prazo calcula quanto guardar por mês', () => {
  assert.equal(monthsCovered(10500, 3500), 3)
  assert.equal(monthsCovered(1000, 0), null)
  assert.equal(estimatedMonthlyYield(0, 100), 0)
  const trip = goal({ kind: 'goal', is_default_reserve: false, target_amount: 6000, deadline: '2027-06-30', financial_goal_movements: [{ amount: 600 }] })
  assert.equal(monthlyToReachGoal(trip, new Date('2026-12-03T12:00:00Z')), 900)
  const overview = reservesOverview([goal({ financial_goal_movements: [{ amount: 7000 }] }), trip, goal({ id: 'h', scope: 'household', financial_goal_movements: [{ amount: 50 }] })], { scope: 'business', monthlyCost: 3500 })
  assert.equal(overview.total, 7600)
  assert.equal(overview.emergency, 7000)
  assert.equal(overview.monthsCovered, 2)
  assert.equal(defaultReserveGoal(overview.goals, 'business').id, 'g1')
})

test('WhatsApp: gasto da casa só quando a pessoa marca casa/pessoal', () => {
  const home = parse('gastei 80 no mercado casa')
  assert.equal(home.intent, 'FINANCIAL_EXPENSE_REQUEST')
  assert.equal(home.amount, 80)
  assert.equal(home.category_name, 'mercado')
  assert.equal(home.financial_scope, 'household')
  assert.equal(parse('casa: paguei 120 de luz').financial_scope, 'household')
  assert.equal(parse('paguei 300 do aluguel (casa)').category_name, 'aluguel')
  const business = parse('Gastei 106 reais em tráfego')
  assert.equal(business.financial_scope, 'business')
  assert.equal(business.category_name, 'tráfego')
  // "Casa" no nome do lugar não muda o escopo.
  assert.equal(parse('gastei 80 na Casa do Pão de Queijo').financial_scope, 'business')
  assert.equal(financialScopeFromText('gastei 50 no almoço da Mugô').financial_scope, 'business')
})

test('WhatsApp: guardar, consultar reservas e cliente novo', () => {
  const saved = parse('guardei 500 na reserva')
  assert.equal(saved.intent, 'GOAL_CONTRIBUTION_REQUEST')
  assert.equal(saved.amount, 500)
  const trip = parse('guardar 300 na viagem casa')
  assert.equal(trip.goal_query, 'viagem')
  assert.equal(trip.financial_scope, 'household')
  assert.equal(parse('guardei 1.000').amount, 1000)
  for (const text of ['quanto temos guardado?', 'reservas', 'cofrinhos', 'como estão as reservas']) assert.equal(parse(text).intent, 'QUERY_RESERVES', text)
  const lead = parse('novo cliente: Studio Fit quer tráfego pago 1.800 por mês')
  assert.equal(lead.intent, 'NEW_LEAD')
  assert.equal(lead.subject_query, 'Studio Fit')
  assert.equal(lead.amount, 1800)
  assert.equal(lead.service_interest, 'tráfego pago')
  const withPhone = parse('cliente novo Clínica Sorriso (11) 98888-7777')
  assert.equal(withPhone.subject_query, 'Clínica Sorriso')
  assert.equal(withPhone.amount, null)
  // Nada do que já existia mudou de intenção.
  assert.equal(parse('recebi 3200 da Roove').intent, 'FINANCIAL_RECEIPT_REQUEST')
  assert.equal(parse('Recebi 800 do freela da Tati').intent, 'FREELANCE_INCOME_REQUEST')
  assert.equal(parse('sim').intent, 'CONFIRM_FINANCIAL')
  assert.equal(parse('cria tarefa revisar Origami amanhã').intent, 'CREATE_TASK')
})

test('WhatsApp: escolhe o cofrinho pelo nome ou o padrão do escopo', () => {
  const goals = [goal(), goal({ id: 'trip', name: 'Viagem', scope: 'household', kind: 'goal', is_default_reserve: false }), goal({ id: 'home', name: 'Reserva da casa', scope: 'household' })]
  assert.equal(pickGoal(goals, { query: 'reserva', scope: 'business' }).goal.id, 'g1')
  assert.equal(pickGoal(goals, { query: 'reserva', scope: 'household', scopeExplicit: true }).goal.id, 'home')
  assert.equal(pickGoal(goals, { query: 'viagem', scope: 'business' }).goal.id, 'trip')
  assert.equal(pickGoal(goals, { query: null, scope: 'private' }).kind, 'none')
  const reply = reservesReply([goal({ financial_goal_movements: [{ amount: 2100 }] })], brl)
  assert.match(reply, /Reserva Mugô: R\$\s2\.100,00 \(10% de R\$\s21\.000,00\)/)
})

test('IA da secretária: area=casa vira despesa da casa', () => {
  assert.equal(secretaryActionToCommand({ tool: 'register_expense', arguments: { amount: 80, description: 'Mercado', area: 'casa' } }).financial_scope, 'household')
  assert.equal(secretaryActionToCommand({ tool: 'register_expense', arguments: { amount: 80, description: 'Uber' } }).financial_scope, 'business')
})

test('contador: menu só com o financeiro da Mugô', () => {
  const groups = visibleGroups({ role: 'accountant', isLegacy: false, loading: false })
  assert.deepEqual(groups.map((group) => group.id), ['finance'])
  const ids = groups[0].links.map((link) => link.id)
  assert.ok(ids.every((id) => ACCOUNTANT_PAGES.includes(id)))
  for (const hidden of ['financial-goals', 'collections']) assert.equal(ids.includes(hidden), false)
  const finance = visibleGroups({ role: 'finance', isLegacy: false, loading: false }).find((group) => group.id === 'finance')
  assert.ok(finance.links.some((link) => link.id === 'financial-goals'))
})

test('migration: contador só leitura e cofrinhos com origem do movimento', () => {
  const sql = fs.readFileSync(new URL('../supabase/migrations/202612030002_cofrinhos_contador.sql', import.meta.url), 'utf8')
  assert.match(sql, /role in\('admin','manager','finance','commercial','operations','viewer','accountant'\)/)
  assert.match(sql, /when public\.current_user_role\(\)='accountant' then p_permission in\('finance\.view_business','finance\.export'\)/)
  assert.match(sql, /as restrictive for insert to authenticated with check\(not public\.is_accountant\(\)\)/)
  assert.match(sql, /action_type in\('expense','receipt','freelance_income','goal_contribution'\)/)
  assert.match(sql, /reserve_percentage numeric\(5,2\) not null default 10/)
  // A permissão do contador vem antes das permissões individuais: nada libera Casa/Privado para ele.
  assert.ok(sql.indexOf("current_user_role()='accountant'") < sql.indexOf('from public.financial_permissions p where'))
})

import { receivablePeriod, receivablesReply, summarizeReceivables } from '../supabase/functions/_shared/receivablesCore.js'

test('WhatsApp: quanto a Mugô tem para receber no mês', () => {
  for (const text of ['quanto a mugo tem para receber esse mes', 'Quanto temos pra receber esse mês?', 'o que falta receber em janeiro', 'previsão de recebimento', 'quanto vai entrar mês que vem']) assert.equal(parse(text).intent, 'QUERY_RECEIVABLES_MONTH', text)
  assert.equal(parse('o que falta receber em janeiro').month_name, 'janeiro')
  assert.equal(parse('recebi 3200 da Roove').intent, 'FINANCIAL_RECEIPT_REQUEST')
  assert.equal(parse('quanto entrou esse mes').intent, 'QUERY_RECEIVED_TOTAL')
  assert.equal(receivablePeriod({}, '2026-12-03'), '2026-12')
  assert.equal(receivablePeriod({ monthName: 'janeiro' }, '2026-12-03'), '2027-01')
  assert.equal(receivablePeriod({ relative: 'next' }, '2026-12-03'), '2027-01')
  const rows = [
    { amount: 3200, received_amount: 0, status: 'pending', due_date: '2026-12-10', clients: { company_name: 'Roove' } },
    { amount: 1000, projected_brl_amount: 1000, received_amount: 1000, status: 'paid', due_date: '2026-12-01', clients: { company_name: 'Origami' } },
    { amount: 2000, received_amount: 500, status: 'partial', due_date: '2026-12-02', clients: { company_name: 'Ruah' } },
    { amount: 800, received_amount: 0, status: 'overdue', due_date: '2026-11-20', clients: { company_name: 'Curavino' } },
    { amount: 999, received_amount: 0, status: 'cancelled', due_date: '2026-12-15', clients: { company_name: 'X' } },
  ]
  const summary = summarizeReceivables(rows, '2026-12', '2026-12-03')
  assert.equal(summary.toReceive, 4700)
  assert.equal(summary.count, 2)
  assert.equal(summary.received, 1500)
  assert.equal(summary.lateThisMonth, 1500)
  assert.equal(summary.overdueBefore, 800)
  const reply = receivablesReply(summary, brl)
  assert.match(reply, /Dezembro\/2026 — a receber: R\$\s4\.700,00/)
  assert.match(reply, /• Ruah — R\$\s1\.500,00 \(02\/12\)/)
  assert.match(reply, /Atrasado de meses anteriores: R\$\s800,00/)
})

import { answerWithLlm, isGenericClarify, snapshotText, toTurns, answerSystem, sanitizeAction } from '../supabase/functions/_shared/crmAnswerCore.js'

test('secretária conversa no lugar do "não entendi", com os dados do CRM', async () => {
  assert.ok(isGenericClarify('Você quer consultar seu dia, sua semana ou as tarefas de alguém da equipe?'))
  assert.ok(isGenericClarify('Não entendi esse comando. Pode me dizer de outro jeito o que você precisa?'))
  assert.equal(isGenericClarify('Qual data você quer colocar? Use dia, mês e ano para eu confirmar.'), false)
  assert.equal(isGenericClarify('Registrar R$ 80,00 em mercado (Casa)?'), false)

  const data = snapshotText({
    receivables: { period: '2026-12', toReceive: 4700, count: 2, received: 1500, lateThisMonth: 1500, overdueBefore: 800, items: [{ client: 'Roove', amount: 3200, due_date: '2026-12-10' }] },
    reserves: [{ name: 'Reserva Mugô', scope: 'business', balance: 320, target: 21000 }],
  })
  assert.match(data, /falta R\$\s4\.700,00 em 2 parcela/)
  assert.match(data, /• A receber: Roove, R\$\s3\.200,00, vence 10\/12/)
  assert.match(data, /Reserva Mugô \(Mugô\): R\$\s320,00/)

  const turns = toTurns([{ direction: 'in', text_content: 'quanto a mugo tem para receber esse mes' }, { direction: 'out', text_content: 'Oi!' }], 'quanto a mugo tem para receber esse mes')
  assert.deepEqual(turns.map((turn) => turn.role), ['user', 'assistant', 'user'].slice(-turns.length))
  assert.equal(turns.at(-1).role, 'user')

  let sent
  const reply = (payload) => async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return { ok: true, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(payload) }] }] }) } }
  const noAction = { type: 'none', amount: null, description: null, client: null, goal: null, scope: null, date: null }
  const answer = await answerWithLlm({ openaiKey: 'k', model: 'modelo-da-secretaria', system: answerSystem({ memberName: 'Kleber Willians', todayIso: '2026-12-03' }), data, turns: [{ role: 'user', content: 'quanto falta receber?' }], todayIso: '2026-12-03', fetcher: reply({ reply: 'Falta receber R$ 4.700,00 — sendo R$ 3.200,00 da Roove.', action: noAction }) })
  assert.equal(sent.url, 'https://api.openai.com/v1/responses')
  assert.equal(sent.body.model, 'modelo-da-secretaria')
  assert.equal(sent.body.text.format.type, 'json_schema')
  assert.match(sent.body.input[0].content, /Kleber/)
  assert.match(sent.body.input[0].content, /<dados_do_crm>/)
  assert.deepEqual(answer, { reply: 'Falta receber R$ 4.700,00, sendo R$ 3.200,00 da Roove.', action: null })

  // Frase solta de gasto vira lançamento (que o worker manda para o comando com confirmação).
  const spent = await answerWithLlm({ openaiKey: 'k', model: 'm', system: 's', data, turns: [{ role: 'user', content: 'a internet de casa veio 129,90 ontem' }], todayIso: '2026-12-03', fetcher: reply({ reply: '', action: { type: 'expense', amount: 129.9, description: 'Internet', client: null, goal: null, scope: 'casa', date: '2026-12-02' } }) })
  assert.deepEqual(spent.action, { type: 'expense', amount: 129.9, description: 'Internet', client: null, goal: null, scope: 'casa', date: '2026-12-02' })
  assert.equal(await answerWithLlm({ system: 's', data, turns: [{ role: 'user', content: 'x' }], fetcher: reply({}) }), null)
})

test('ação proposta pela IA só passa com valor e dados mínimos', () => {
  assert.equal(sanitizeAction({ type: 'none', amount: 10 }), null)
  assert.equal(sanitizeAction({ type: 'expense', amount: 0, description: 'X' }), null)
  assert.equal(sanitizeAction({ type: 'expense', amount: 50, description: '' }), null)
  assert.equal(sanitizeAction({ type: 'receipt', amount: 3200, client: '' }), null)
  assert.equal(sanitizeAction({ type: 'receipt', amount: '3200', client: 'Roove' }).amount, 3200)
  assert.equal(sanitizeAction({ type: 'expense', amount: 80, description: 'Mercado', date: '2026-12-09' }, '2026-12-03').date, null)
  assert.equal(sanitizeAction({ type: 'reserve', amount: 500, scope: 'banco' }).scope, null)
})

import { payablesReply, summarizePayables } from '../supabase/functions/_shared/receivablesCore.js'

test('WhatsApp: contas a pagar do mês e frases do dia a dia', () => {
  for (const text of ['quanto tempos que pagar de contas no total', 'minhas despesas quanto é?', 'quanto falta pagar da casa', 'quanto gastamos esse mes', 'o que tenho pra pagar mês que vem']) assert.equal(parse(text).intent, 'QUERY_PAYABLES_MONTH', text)
  assert.equal(parse('quanto falta pagar da casa').financial_scope, 'household')
  assert.equal(parse('quanto a mugo vai receber esse mes?').intent, 'QUERY_RECEIVABLES_MONTH')
  assert.equal(parse('quais despesas de novembro').intent, 'QUERY_EXPENSES')
  assert.equal(parse('paguei 300 do aluguel casa').intent, 'FINANCIAL_EXPENSE_REQUEST')
  const rows = [
    { amount: 120, paid_amount: 0, status: 'pending', due_date: '2026-12-10', expenses: { name: 'Internet', financial_scope: 'household' } },
    { amount: 40, paid_amount: 0, status: 'paid', due_date: '2026-12-01', expenses: { name: 'Canva', financial_scope: 'business' } },
    { amount: 300, paid_amount: 100, status: 'partial', due_date: '2026-12-02', expenses: { name: 'Contador', financial_scope: 'business' } },
    { amount: 90, paid_amount: 0, status: 'overdue', due_date: '2026-11-25', expenses: { name: 'Luz', financial_scope: 'household' } },
    { amount: 999, paid_amount: 0, status: 'pending', due_date: '2026-12-05', expenses: { name: 'Apagada', financial_scope: 'business', deleted_at: '2026-12-01' } },
    { amount: 50, paid_amount: 0, status: 'pending', due_date: '2026-12-05', expenses: { name: 'Privada', financial_scope: 'private' } },
  ]
  const summary = summarizePayables(rows, '2026-12', '2026-12-03', ['business', 'household'])
  assert.deepEqual(Object.keys(summary).sort(), ['business', 'household'])
  assert.equal(summary.business.total, 340)
  assert.equal(summary.business.paid, 140)
  assert.equal(summary.business.open, 200)
  assert.equal(summary.business.lateThisMonth, 200)
  assert.equal(summary.household.open, 120)
  assert.equal(summary.household.overdueBefore, 90)
  const reply = payablesReply(summary, '2026-12', brl)
  assert.match(reply, /Dezembro\/2026 — falta pagar: R\$\s320,00/)
  assert.match(reply, /• Internet — R\$\s120,00 \(10\/12\)/)
  assert.match(payablesReply({}, '2026-12', brl), /Não há contas lançadas/)
  const data = snapshotText({ payables: summary, payablesScopes: ['business', 'household'], failed: ['a receber'] })
  assert.match(data, /CONTAS A PAGAR DA CASA no mês: total R\$\s120,00/)
  assert.match(data, /NÃO CONSEGUI LER AGORA: a receber/)
})

test('WhatsApp: "hoje gastamos 200 reais em mercado" vira gasto da casa', () => {
  const market = parse('hoje gastamos 200 reais em mercado')
  assert.equal(market.intent, 'FINANCIAL_EXPENSE_REQUEST')
  assert.equal(market.amount, 200)
  assert.equal(market.category_name, 'mercado')
  assert.equal(market.financial_scope, 'household')
  assert.equal(market.scope_inferred, true)
  assert.equal(market.due_date, '2026-12-03')
  const light = parse('ontem paguei 150 de luz')
  assert.equal(light.category_name, 'luz')
  assert.equal(light.financial_scope, 'business')
  assert.equal(light.due_date, '2026-12-02')
  assert.equal(parse('hoje paguei o contador 300').category_name, 'contador')
  assert.equal(parse('gastei 80 no mercado mugo').financial_scope, 'business')
  assert.equal(parse('compramos 59,90 de ração').financial_scope, 'household')
  assert.equal(parse('Gastei 106 reais em tráfego').financial_scope, 'business')
})
