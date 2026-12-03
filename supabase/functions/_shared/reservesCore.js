// Regras puras dos cofrinhos usadas pelo WhatsApp interno (Deno) — espelham src/lib/reserves.js.
const clean = (value) => String(value ?? '').trim()
const fold = (value) => clean(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export const DEFAULT_RESERVE_PERCENTAGE = 10
export const SCOPE_LABEL = { business: 'Mugô', household: 'Casa', private: 'Privado' }

export function reserveSuggestion(amount, percentage = DEFAULT_RESERVE_PERCENTAGE) {
  const pct = Number(percentage)
  if (!Number.isFinite(pct) || pct <= 0 || !(Number(amount) > 0)) return 0
  return Math.round(Math.round(Number(amount) * 100) * Math.min(pct, 100) / 100) / 100
}

export const goalBalance = (goal) => Math.round((goal?.financial_goal_movements || []).reduce((sum, row) => sum + Math.round(Number(row.amount || 0) * 100), 0)) / 100

// Escolhe o cofrinho: pelo nome quando a pessoa disse ("na viagem"), senão o padrão do escopo.
// "reserva"/"cofrinho" sem nome específico também vai para o padrão.
export function pickGoal(goals = [], { query = null, scope = 'business', scopeExplicit = false } = {}) {
  const active = goals.filter((goal) => goal.status === 'active')
  const inScope = active.filter((goal) => (goal.scope || 'business') === scope)
  const needle = fold(query).replace(/\b(da|de|do)\s+(casa|mugo)\b/g, '').trim()
  const generic = !needle || /^(reserva|reservas|cofrinho|cofre|reserva de emergencia|emergencia|poupanca)$/.test(needle)
  if (!generic) {
    const pool = scopeExplicit ? inScope : active
    const exact = pool.filter((goal) => fold(goal.name) === needle)
    if (exact.length === 1) return { kind: 'one', goal: exact[0] }
    const partial = pool.filter((goal) => fold(goal.name).includes(needle) || needle.includes(fold(goal.name)))
    if (partial.length === 1) return { kind: 'one', goal: partial[0] }
    if (partial.length > 1) return { kind: 'ambiguous', goals: partial }
  }
  const fallback = inScope.find((goal) => goal.is_default_reserve) || (inScope.filter((goal) => goal.kind === 'emergency').length === 1 ? inScope.find((goal) => goal.kind === 'emergency') : null)
  if (fallback) return { kind: 'one', goal: fallback }
  return { kind: 'none', goals: inScope }
}

export function reservesReply(goals = [], brl) {
  const active = goals.filter((goal) => goal.status === 'active')
  if (!active.length) return 'Ainda não há cofrinhos. Crie em Financeiro → Reservas (marque um como padrão para eu sugerir quanto guardar a cada recebimento).'
  const byScope = {}
  for (const goal of active) (byScope[goal.scope || 'business'] ||= []).push(goal)
  const sections = Object.entries(byScope).map(([scope, items]) => {
    const total = items.reduce((sum, goal) => sum + goalBalance(goal), 0)
    const lines = items.map((goal) => {
      const balance = goalBalance(goal), target = Number(goal.target_amount) || 0
      const pct = target > 0 ? ` (${Math.min(Math.round(balance / target * 100), 100)}% de ${brl(target)})` : ''
      return `• ${goal.name}: ${brl(balance)}${pct}`
    })
    return `*${SCOPE_LABEL[scope] || scope} — ${brl(total)}*\n${lines.join('\n')}`
  })
  return sections.join('\n\n')
}
