// Raio-X ligado a Despesas (Contas a pagar): nos meses da previsão, os gastos vêm das parcelas de
// Despesas. Editar valor, nome ou o check de pago no Raio-X vira operação em Despesas, e vice-versa,
// porque só existe um lugar com o dado.
const fold = (text = '') => String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const round = (value) => Math.round((Number(value) || 0) * 100) / 100
const KEY_BY_AREA = { business: 'mugoCosts', household: 'personalCosts' }
const isBusiness = (expense) => (expense?.financial_scope || expense?.scope) === 'business'

// installments: parcelas de listExpenseInstallments (com expenses{id,name,financial_scope}).
export function linkForecast(data, installments) {
  if (!data?.forecast?.months?.length || !Array.isArray(installments)) return data
  const months = data.forecast.months
  const groups = new Map()
  for (const row of installments) {
    const monthIndex = months.indexOf(String(row.due_date || '').slice(0, 7))
    if (monthIndex < 0 || row.status === 'cancelled' || !row.expenses) continue
    const key = isBusiness(row.expenses) ? 'mugoCosts' : 'personalCosts'
    const id = `${key}|${fold(row.expenses.name)}`
    if (!groups.has(id)) groups.set(id, { id, key, name: row.expenses.name, rows: months.map(() => []) })
    groups.get(id).rows[monthIndex].push(row)
  }
  const next = structuredClone(data)
  next.forecast.mugoCosts = []
  next.forecast.personalCosts = []
  for (const group of [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))) {
    next.forecast[group.key].push({
      linkId: group.id, name: group.name,
      values: group.rows.map((rows) => round(rows.reduce((total, row) => total + Number(row.amount || 0), 0))),
      done: group.rows.map((rows) => rows.length > 0 && rows.every((row) => row.status === 'paid')),
      kind: 'despesa', assumption: 'Vem de Despesas (Contas a pagar).',
      links: group.rows.map((rows) => rows.map((row) => ({ id: row.id, expenseId: row.expense_id || row.expenses.id, status: row.status, amount: Number(row.amount), paid: Number(row.paid_amount || 0), due_date: row.due_date, confirmed_for_payment_at: row.confirmed_for_payment_at || null }))),
    })
  }
  next.forecast.linked = true
  return next
}

// O que mudou nos gastos entre a versão ligada (antes) e a editada (depois) → operações em Despesas.
export function expenseOperations(before, after) {
  const months = after.forecast.months
  const ops = []
  const newAmount = new Map()
  for (const [key, area] of [['mugoCosts', 'business'], ['personalCosts', 'household']]) {
    const old = before.forecast[key] || []
    const now = after.forecast[key] || []
    const kept = new Set()
    for (const line of now) {
      const original = line.linkId ? old.find((item) => item.linkId === line.linkId) : null
      const links = (original && original.links) || months.map(() => [])
      if (original) kept.add(original)
      const expenseIds = [...new Set(links.flat().map((link) => link.expenseId))]
      if (original && line.name.trim() && line.name.trim() !== original.name) for (const expenseId of expenseIds) ops.push({ type: 'rename', expenseId, name: line.name.trim() })
      months.forEach((month, monthIndex) => {
        const rows = links[monthIndex] || []
        const value = round(line.values[monthIndex])
        const was = round(rows.reduce((total, row) => total + row.amount, 0))
        if (!rows.length && value > 0) ops.push({ type: 'create', name: line.name.trim() || 'Novo gasto', area, month, amount: value, paid: Boolean(line.done?.[monthIndex]) })
        else if (rows.length && value <= 0) rows.filter((row) => row.status !== 'paid' && row.paid === 0).forEach((row) => ops.push({ type: 'cancel', row }))
        else if (rows.length && value !== was) {
          const target = rows.find((row) => row.status !== 'paid') || rows[0]
          const amount = round(target.amount + value - was)
          newAmount.set(target.id, amount)
          ops.push({ type: 'amount', row: target, amount })
        }
        const wasDone = Boolean(original?.done?.[monthIndex])
        const isDone = Boolean(line.done?.[monthIndex])
        if (rows.length && value > 0 && isDone !== wasDone) {
          rows.filter((row) => (isDone ? row.status !== 'paid' : row.status === 'paid' || row.paid > 0)).forEach((row) => ops.push({ type: isDone ? 'pay' : 'unpay', row, amount: newAmount.get(row.id) ?? row.amount }))
        }
      })
    }
    for (const line of old) if (!kept.has(line)) (line.links || []).flat().filter((row) => row.status !== 'paid' && row.paid === 0).forEach((row) => ops.push({ type: 'cancel', row }))
  }
  return ops
}

// Antes de salvar a foto do Raio-X: os gastos ligados não vão para a foto (a foto guarda só o resto).
export function snapshotWithoutLinks(edited, raw) {
  const next = structuredClone(edited)
  next.forecast.mugoCosts = structuredClone(raw.forecast.mugoCosts || [])
  next.forecast.personalCosts = structuredClone(raw.forecast.personalCosts || [])
  delete next.forecast.linked
  return next
}

// Valores para createExpense: conta única no mês, já confirmada, vencendo no dia 10.
export function expenseValues({ name, area, month, amount }) {
  const business = area === 'business'
  return {
    name: name.slice(0, 180), supplier_name: '', total_amount: amount,
    scope: business ? 'business' : 'personal', business_percentage: business ? 100 : 0,
    area, financial_scope: business ? 'business' : 'household',
    recurrence_type: 'once', start_date: `${month}-10`, due_day: 10, installment_count: 1,
    status: 'pending', validated: business, launch_type: 'actual', essential: false, impacts_monthly_cap: true,
    category_id: null, cost_center_id: null, financial_account_id: null, notes: 'Criada pelo Raio-X.',
  }
}

export { KEY_BY_AREA }
