// Cofrinhos: cálculos puros (sem banco) para a tela Reservas e para a sugestão de "guardar primeiro".
// Valores em reais; arredondamento sempre em centavos.

export const DEFAULT_RESERVE_PERCENTAGE = 10
// Referência para a estimativa de rendimento. É só uma estimativa: o rendimento real é lançado
// como movimento "Rendimento" a partir do extrato do banco.
export const DEFAULT_CDI_ANNUAL = 13.65

export const GOAL_KINDS = Object.freeze({
  emergency: 'Reserva de emergência',
  goal: 'Meta com prazo',
  investment: 'Investimento',
})
export const LIQUIDITY_LABELS = Object.freeze({
  daily: 'Saque no mesmo dia',
  at_maturity: 'Só no vencimento',
  other: 'Outra regra',
})
export const SCOPE_LABELS = Object.freeze({ business: 'Mugô', household: 'Casa', private: 'Privado' })
export const MOVEMENT_LABELS = Object.freeze({
  manual: 'Aporte',
  receipt: 'Guardado do recebimento',
  whatsapp: 'Aporte pelo WhatsApp',
  yield: 'Rendimento',
  withdrawal: 'Retirada',
  freelance_cash: 'Do Caixa Freela',
  financial_account: 'Da conta',
})

const cents = (value) => Math.round((Number(value) || 0) * 100)
const reais = (value) => value / 100

export function suggestedReserve(amount, percentage = DEFAULT_RESERVE_PERCENTAGE) {
  const pct = Number(percentage)
  if (!Number.isFinite(pct) || pct <= 0 || !(Number(amount) > 0)) return 0
  return reais(Math.round(cents(amount) * Math.min(pct, 100) / 100))
}

export function goalBalance(goal = {}) {
  return reais((goal.financial_goal_movements || []).reduce((sum, row) => sum + cents(row.amount), 0))
}

// Rendimento mensal estimado: CDI anual composto → taxa mensal, aplicada ao % do CDI do produto.
export function estimatedMonthlyYield(balance, cdiPercentage, cdiAnnual = DEFAULT_CDI_ANNUAL) {
  const pctOfCdi = Number(cdiPercentage)
  if (!(Number(balance) > 0) || !Number.isFinite(pctOfCdi) || pctOfCdi <= 0) return 0
  const monthly = (1 + Number(cdiAnnual) / 100) ** (1 / 12) - 1
  return reais(Math.round(cents(balance) * monthly * pctOfCdi / 100))
}

export function monthsCovered(balance, monthlyCost) {
  const cost = Number(monthlyCost)
  if (!(cost > 0)) return null
  return Math.floor((Number(balance) || 0) / cost * 10) / 10
}

export function summarizeGoal(goal = {}, { cdiAnnual = DEFAULT_CDI_ANNUAL } = {}) {
  const movements = [...(goal.financial_goal_movements || [])].sort((a, b) => String(b.occurred_on).localeCompare(String(a.occurred_on)))
  const balance = goalBalance(goal)
  const target = Number(goal.target_amount) || 0
  const yieldTotal = reais(movements.filter((row) => row.source_type === 'yield').reduce((sum, row) => sum + cents(row.amount), 0))
  return {
    ...goal,
    balance,
    target,
    progress: target > 0 ? Math.min(Math.max(balance / target, 0), 1) : 0,
    missing: Math.max(reais(cents(target) - cents(balance)), 0),
    yieldTotal,
    estimatedMonthlyYield: estimatedMonthlyYield(balance, goal.cdi_percentage, cdiAnnual),
    movements,
  }
}

// Quanto precisa guardar por mês para chegar na meta até o prazo (null sem prazo ou já atingida).
export function monthlyToReachGoal(goal, today = new Date()) {
  const summary = goal.balance === undefined ? summarizeGoal(goal) : goal
  if (!goal.deadline || summary.missing <= 0) return null
  const end = new Date(`${goal.deadline}T12:00:00Z`)
  const months = (end.getUTCFullYear() - today.getUTCFullYear()) * 12 + (end.getUTCMonth() - today.getUTCMonth())
  return months <= 0 ? summary.missing : reais(Math.ceil(cents(summary.missing) / months))
}

export function reservesOverview(goals = [], { monthlyCost = 0, scope = null, cdiAnnual = DEFAULT_CDI_ANNUAL } = {}) {
  const active = goals.filter((goal) => goal.status !== 'cancelled' && (!scope || (goal.scope || 'business') === scope)).map((goal) => summarizeGoal(goal, { cdiAnnual }))
  const total = reais(active.reduce((sum, goal) => sum + cents(goal.balance), 0))
  const emergency = reais(active.filter((goal) => goal.kind === 'emergency').reduce((sum, goal) => sum + cents(goal.balance), 0))
  return {
    goals: active,
    total,
    emergency,
    monthlyYield: reais(active.reduce((sum, goal) => sum + cents(goal.estimatedMonthlyYield), 0)),
    monthsCovered: monthsCovered(emergency, monthlyCost),
  }
}

export function defaultReserveGoal(goals = [], scope = 'business') {
  return goals.find((goal) => goal.is_default_reserve && goal.status === 'active' && (goal.scope || 'business') === scope) || null
}
