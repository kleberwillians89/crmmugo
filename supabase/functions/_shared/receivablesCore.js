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
