// "Quanto a Mugô tem para receber esse mês?" — resumo das parcelas do mês pelo vencimento (regra pura).
const clean = (value) => String(value ?? '').trim()
const cents = (value) => Math.round((Number(value) || 0) * 100)
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const MONTH_KEYS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

// period: 'YYYY-MM'. Mês citado sem ano vai para o próximo que ainda não passou (dezembro → este ano; janeiro em dezembro → ano que vem).
export function receivablePeriod({ monthName = null, relative = null } = {}, todayIso) {
  const [year, month] = todayIso.slice(0, 7).split('-').map(Number)
  if (relative === 'next') return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`
  const index = MONTH_KEYS.indexOf(clean(monthName))
  if (index < 0) return todayIso.slice(0, 7)
  const targetYear = index + 1 < month ? year + 1 : year
  return `${targetYear}-${String(index + 1).padStart(2, '0')}`
}

const monthOf = (row) => String(row.due_date || row.reference_month || '').slice(0, 7)
const expected = (row) => cents(row.projected_brl_amount ?? row.amount)
const received = (row) => cents(row.actual_brl_amount ?? row.received_amount)
const clientName = (row) => clean(row.clients?.trade_name || row.clients?.company_name) || 'Sem cliente'

export function summarizeReceivables(rows = [], period, todayIso) {
  const live = rows.filter((row) => !['cancelled', 'refunded', 'failed'].includes(row.status))
  const inMonth = live.filter((row) => monthOf(row) === period)
  const open = inMonth.map((row) => ({ row, missing: Math.max(expected(row) - received(row), 0) })).filter((item) => item.missing > 0 && item.row.status !== 'paid')
  const receivedCents = inMonth.reduce((sum, row) => sum + received(row), 0)
  const overdueBefore = period === todayIso.slice(0, 7)
    ? live.filter((row) => monthOf(row) < period && row.status !== 'paid').reduce((sum, row) => sum + Math.max(expected(row) - received(row), 0), 0)
    : 0
  const late = open.filter((item) => item.row.due_date && item.row.due_date < todayIso).reduce((sum, item) => sum + item.missing, 0)
  return {
    period,
    toReceive: open.reduce((sum, item) => sum + item.missing, 0) / 100,
    count: open.length,
    received: receivedCents / 100,
    lateThisMonth: late / 100,
    overdueBefore: overdueBefore / 100,
    items: open.sort((a, b) => String(a.row.due_date).localeCompare(String(b.row.due_date))).map((item) => ({ client: clientName(item.row), amount: item.missing / 100, due_date: item.row.due_date || null })),
  }
}

export function receivablesReply(summary, brl) {
  const [year, month] = summary.period.split('-').map(Number)
  const label = `${MONTHS[month - 1].replace(/^./, (c) => c.toUpperCase())}/${year}`
  const ddmm = (iso) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : 'sem vencimento'
  const lines = [`*${label} — a receber: ${brl(summary.toReceive)}*${summary.count ? ` (${summary.count} parcela${summary.count === 1 ? '' : 's'})` : ''}`]
  if (summary.received > 0) lines.push(`Já recebido no mês: ${brl(summary.received)}`)
  lines.push(`Total previsto no mês: ${brl(summary.toReceive + summary.received)}`)
  if (summary.lateThisMonth > 0) lines.push(`Já vencido neste mês: ${brl(summary.lateThisMonth)}`)
  if (summary.overdueBefore > 0) lines.push(`Atrasado de meses anteriores: ${brl(summary.overdueBefore)}`)
  if (summary.items.length) {
    lines.push('')
    lines.push(...summary.items.slice(0, 8).map((item) => `• ${item.client} — ${brl(item.amount)} (${ddmm(item.due_date)})`))
    if (summary.items.length > 8) lines.push(`… e mais ${summary.items.length - 8}`)
  } else {
    lines.push('Nenhuma parcela em aberto neste mês.')
  }
  return lines.join('\n')
}

// "Quanto temos que pagar de contas?" — despesas do mês pelo vencimento, separadas por escopo (regra pura).
const SCOPE_NAME = { business: 'Mugô', household: 'Casa', private: 'Privado' }
export function summarizePayables(rows = [], period, todayIso, scopes = ['business']) {
  const result = {}
  for (const row of rows) {
    if (row.status === 'cancelled' || row.expenses?.deleted_at) continue
    const scope = row.expenses?.financial_scope || 'business'
    if (!scopes.includes(scope)) continue
    const month = String(row.due_date || row.reference_month || '').slice(0, 7)
    const amount = cents(row.amount), paid = row.status === 'paid' ? amount : Math.min(cents(row.paid_amount), amount), open = Math.max(amount - paid, 0)
    const group = result[scope] ||= { total: 0, paid: 0, open: 0, lateThisMonth: 0, overdueBefore: 0, items: [] }
    if (month === period) {
      group.total += amount; group.paid += paid; group.open += open
      if (open > 0) {
        if (row.due_date && row.due_date < todayIso) group.lateThisMonth += open
        group.items.push({ name: clean(row.expenses?.name) || 'Despesa', amount: open / 100, due_date: row.due_date || null })
      }
    } else if (month < period && open > 0 && period === todayIso.slice(0, 7)) group.overdueBefore += open
  }
  return Object.fromEntries(Object.entries(result).map(([scope, group]) => [scope, {
    total: group.total / 100, paid: group.paid / 100, open: group.open / 100, lateThisMonth: group.lateThisMonth / 100, overdueBefore: group.overdueBefore / 100,
    items: group.items.sort((a, b) => String(a.due_date).localeCompare(String(b.due_date))),
  }]))
}

export function payablesReply(summary, period, brl) {
  const [year, month] = period.split('-').map(Number)
  const label = `${MONTHS[month - 1].replace(/^./, (c) => c.toUpperCase())}/${year}`
  const ddmm = (iso) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : 'sem vencimento'
  const scopes = Object.keys(summary)
  if (!scopes.length) return `Não há contas lançadas para ${label}. Dá para lançar com “gastei 80 no mercado casa” ou em Financeiro → Despesas.`
  const totalOpen = scopes.reduce((sum, scope) => sum + summary[scope].open, 0)
  const lines = [`*${label} — falta pagar: ${brl(totalOpen)}*`]
  for (const scope of scopes) {
    const group = summary[scope]
    lines.push('', `${SCOPE_NAME[scope] || scope}: ${brl(group.total)} no mês · pago ${brl(group.paid)} · falta ${brl(group.open)}`)
    if (group.lateThisMonth > 0) lines.push(`Já vencido neste mês: ${brl(group.lateThisMonth)}`)
    if (group.overdueBefore > 0) lines.push(`Atrasado de meses anteriores: ${brl(group.overdueBefore)}`)
    lines.push(...group.items.slice(0, 6).map((item) => `• ${item.name} — ${brl(item.amount)} (${ddmm(item.due_date)})`))
    if (group.items.length > 6) lines.push(`… e mais ${group.items.length - 6}`)
  }
  return lines.join('\n')
}

// "paguei 2000 aluguel": antes de criar um gasto novo, procura a conta já prevista em Contas a pagar
// (mesmo nome, vencendo neste mês ou atrasada). Devolve a conta quando há uma só candidata clara.
const foldBill = (text = '') => String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
export function matchPlannedBill(rows, description, amount, todayIso) {
  const needle = foldBill(description)
  if (needle.length < 3) return null
  const month = todayIso.slice(0, 7)
  const open = (rows || []).filter((row) => ['pending', 'partial', 'overdue', 'draft'].includes(row.status) && String(row.due_date || '').slice(0, 7) <= month)
  const named = (test) => open.filter((row) => test(foldBill(row.expenses?.name)))
  let found = named((name) => name === needle)
  if (!found.length) found = named((name) => name.length >= 3 && (name.includes(needle) || needle.includes(name)))
  if (found.length > 1) { const thisMonth = found.filter((row) => row.due_date.startsWith(month)); if (thisMonth.length) found = thisMonth }
  if (found.length > 1) { const same = found.filter((row) => Math.abs(Number(row.amount) - Number(amount)) < 0.01); if (same.length) found = same }
  return found.length === 1 ? found[0] : null
}
