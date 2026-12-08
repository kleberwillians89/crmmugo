// Raio-X financeiro: lê o arquivo JSON montado a partir dos extratos reais
// (conta PJ + contas pessoais) e calcula totais e previsão.
// Os dados NÃO ficam no repositório: ficam na tabela financial_xray_snapshots
// do Supabase, que só administradores leem.

const sum = (values = []) => values.reduce((total, value) => total + (Number(value) || 0), 0)
const round = (value) => Math.round(value * 100) / 100

export function validateXRay(data) {
  if (!data || typeof data !== 'object') throw new Error('Arquivo vazio ou inválido.')
  if (data.kind !== 'mugo-raio-x') throw new Error('Este arquivo não é o Raio-X financeiro da Mugô.')
  for (const key of ['months', 'revenueByClient', 'expensesByMonth', 'whereIsEachExpense', 'forecast']) {
    if (!data[key]) throw new Error(`Falta a parte "${key}" no arquivo.`)
  }
  return data
}

export function parseXRay(text) {
  let data
  try { data = JSON.parse(text) } catch { throw new Error('Não consegui ler o arquivo. Use o .json do Raio-X.') }
  return validateXRay(data)
}

// Totais por mês: receita, custos da Mugô, gastos pessoais e o que sobra.
export function monthlyTotals(data) {
  const groupTotal = (group, index) => round(sum(data.expensesByMonth.filter((row) => row.group === group).map((row) => row.values[index])))
  return data.months.map((month, index) => {
    const revenue = round(sum(data.revenueByClient.map((row) => row.values[index])))
    const mugo = groupTotal('Mugo', index)
    const partners = groupTotal('Sócios', index)
    const personal = round(['Pessoal', 'Dívidas', 'Cartão', 'A identificar'].reduce((total, group) => total + groupTotal(group, index), 0))
    const family = round(-groupTotal('Família', index))
    return { month, label: data.monthLabels?.[month] || month, revenue, mugo, partners, personal, family, balance: round(revenue + family - mugo - partners - personal) }
  })
}

// Média de um período (por padrão set a nov, o único com as três contas).
export function averageOf(totals, months) {
  const rows = totals.filter((row) => months.includes(row.month))
  if (!rows.length) return null
  const avg = (key) => round(sum(rows.map((row) => row[key])) / rows.length)
  return { revenue: avg('revenue'), family: avg('family'), mugo: avg('mugo'), partners: avg('partners'), personal: avg('personal'), balance: avg('balance') }
}

export function forecastTotals(forecast) {
  return forecast.months.map((month, index) => {
    const at = (lines) => round(sum(lines.map((line) => line.values[index])))
    const revenue = at(forecast.revenue)
    const mugo = at(forecast.mugoCosts)
    const personal = at(forecast.personalCosts)
    return { month, revenue, mugo, personal, afterMugo: round(revenue - mugo), balance: round(revenue - mugo - personal) }
  })
}

export function expenseGap(row) {
  if (row.planned == null || row.real == null) return null
  return round(row.real - row.planned)
}

const HOUSE_GROUPS = ['Pessoal', 'Dívidas', 'Cartão', 'A identificar']
const indexesOf = (data, months) => data.months.map((month, index) => (months.includes(month) ? index : -1)).filter((index) => index >= 0)

// Média mensal por categoria num período, separada em Mugô, casa e sócios, do maior para o menor.
export function categoryAverages(data, months) {
  const indexes = indexesOf(data, months)
  const rows = data.expensesByMonth.map((row) => ({
    category: row.category.replace(/^(Mugo|Mugô|Dívida|Sócio Danilo): ?/i, ''),
    group: row.group,
    side: row.group === 'Mugo' ? 'mugo' : row.group === 'Sócios' ? 'partners' : HOUSE_GROUPS.includes(row.group) ? 'house' : null,
    average: indexes.length ? round(sum(indexes.map((index) => row.values[index])) / indexes.length) : 0,
  })).filter((row) => row.side && row.average > 0)
  return rows.sort((a, b) => b.average - a.average)
}

// Itens que custam bem mais do que a planilha dizia (diferença >= limite).
export function overBudget(data, limit = 300) {
  return data.whereIsEachExpense
    .map((row) => ({ ...row, gap: expenseGap(row) }))
    .filter((row) => row.gap != null && row.gap >= limit && row.planned > 0)
    .sort((a, b) => b.gap - a.gap)
}

// Clientes: total do período e se continuam na previsão.
export function clientSummary(data, months = data.months) {
  const active = new Set((data.forecast.revenue || []).filter((line) => sum(line.values) > 0).map((line) => line.name))
  const indexes = indexesOf(data, months)
  return data.revenueByClient.map((row) => {
    const values = indexes.map((index) => row.values[index])
    return { client: row.client, total: round(sum(values)), months: values.filter((value) => value > 0).length, active: active.has(row.client) }
  }).sort((a, b) => b.total - a.total)
}

export const isAssumption = (text = '') => /SUPOSIÇÃO/i.test(text)

export function forecastAssumptions(forecast) {
  return ['revenue', 'mugoCosts', 'personalCosts'].flatMap((key) => (forecast[key] || []).filter((line) => isAssumption(line.assumption)).map((line) => ({ name: line.name, text: line.assumption.replace(/^.*?SUPOSIÇÃO:\s*/i, '') })))
}

// ---- Edição (tudo devolve uma cópia nova; o original não muda) ----
export const FORECAST_GROUPS = [
  ['revenue', 'Entra'],
  ['mugoCosts', 'Paga: Mugô'],
  ['personalCosts', 'Paga: casa'],
]

export function updateForecastLine(data, key, index, patch) {
  const next = structuredClone(data)
  next.forecast[key][index] = { ...next.forecast[key][index], ...patch }
  return next
}

export function setForecastValue(data, key, index, monthIndex, value) {
  const next = structuredClone(data)
  next.forecast[key][index].values[monthIndex] = round(Number(value) || 0)
  return next
}

export function addForecastLine(data, key, name = 'Nova linha') {
  const next = structuredClone(data)
  next.forecast[key].push({ name, values: next.forecast.months.map(() => 0), kind: 'manual' })
  return next
}

export function removeForecastLine(data, key, index) {
  const next = structuredClone(data)
  next.forecast[key].splice(index, 1)
  return next
}

// kind: 'revenue' (receita por cliente) ou 'expense' (gasto por categoria).
export function setHistoryValue(data, kind, rowIndex, monthIndex, value) {
  const next = structuredClone(data)
  const rows = kind === 'revenue' ? next.revenueByClient : next.expensesByMonth
  rows[rowIndex].values[monthIndex] = round(Number(value) || 0)
  return next
}

// Explica a média: de onde vem o que entra e para onde vai o que sai.
export function explainAverage(data, months) {
  const indexes = indexesOf(data, months)
  const avg = (values) => (indexes.length ? round(sum(indexes.map((index) => values[index])) / indexes.length) : 0)
  const clients = data.revenueByClient.map((row) => ({ label: row.client, value: avg(row.values) })).filter((row) => row.value > 0).sort((a, b) => b.value - a.value)
  const familyValues = data.months.map((_, index) => sum(data.expensesByMonth.filter((row) => row.group === 'Família').map((row) => row.values[index])))
  const family = -avg(familyValues)
  const categories = categoryAverages(data, months)
  const pick = (side) => categories.filter((row) => row.side === side).map((row) => ({ label: row.category.charAt(0).toUpperCase() + row.category.slice(1), value: row.average }))
  return { clients, family: round(family), mugo: pick('mugo'), house: pick('house'), partners: pick('partners') }
}

// Mês que só existe na previsão (ex.: dez, jan, fev): monta a mesma visão do Resumo com os valores previstos.
export function forecastMonthView(forecast, month) {
  const index = forecast.months.indexOf(month)
  if (index < 0) return null
  const lines = (key) => (forecast[key] || []).map((line) => ({ label: line.name, value: round(Number(line.values[index]) || 0) })).filter((row) => row.value > 0).sort((a, b) => b.value - a.value)
  const clients = lines('revenue')
  const mugo = lines('mugoCosts')
  const house = lines('personalCosts')
  const total = (rows) => round(sum(rows.map((row) => row.value)))
  const average = { revenue: total(clients), family: 0, mugo: total(mugo), personal: total(house), partners: 0 }
  average.balance = round(average.revenue - average.mugo - average.personal)
  return {
    average,
    why: { clients, family: 0, mugo, house, partners: [] },
    categories: [...mugo.map((row) => ({ category: row.label, side: 'mugo', average: row.value })), ...house.map((row) => ({ category: row.label, side: 'house', average: row.value }))],
    clients: clients.map((row) => ({ client: row.label, total: row.value, months: 1, active: true })),
  }
}

// ---- Teto de gastos: limite mensal por categoria, com alerta quando passa ----
// Cada teto acha o gasto pelo nome: na categoria do extrato (meses reais) e na linha da previsão (meses futuros).
const normalize = (text = '') => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const matches = (name, keywords) => keywords.some((word) => new RegExp(`\\b${normalize(word)}`).test(normalize(name)))

// Sem valores aqui (o repositório é público): os tetos de verdade ficam no Raio-X salvo no Supabase.
export const DEFAULT_SPENDING_CAPS = [
  { name: 'Mercado', keywords: ['mercado'], limit: 0 },
  { name: 'FM', keywords: ['fm'], limit: 0 },
  { name: 'Delivery e restaurantes', keywords: ['restaurante', 'delivery'], limit: 0 },
]

export const spendingCaps = (data) => data.spendingCaps || DEFAULT_SPENDING_CAPS

// Quanto foi gasto em cada teto no período: real quando há extrato, previsto quando o mês é da previsão.
export function capStatus(data, months) {
  return spendingCaps(data).map((cap) => {
    const perMonth = months.map((month) => {
      const real = data.months.indexOf(month)
      if (real >= 0) return { value: sum(data.expensesByMonth.filter((row) => matches(row.category, cap.keywords)).map((row) => row.values[real])), planned: false }
      const index = data.forecast.months.indexOf(month)
      if (index >= 0) return { value: sum(data.forecast.personalCosts.filter((line) => matches(line.name, cap.keywords)).map((line) => line.values[index])), planned: true }
      return null
    }).filter(Boolean)
    const spent = perMonth.length ? round(sum(perMonth.map((row) => row.value)) / perMonth.length) : 0
    const limit = Number(cap.limit) || 0
    return { ...cap, limit, spent, gap: round(spent - limit), over: limit > 0 && spent > limit, planned: perMonth.length > 0 && perMonth.every((row) => row.planned) }
  })
}

export function setSpendingCap(data, index, patch) {
  const next = structuredClone(data)
  next.spendingCaps = structuredClone(spendingCaps(data))
  next.spendingCaps[index] = { ...next.spendingCaps[index], ...patch }
  return next
}
