// Raio-X financeiro: lê o arquivo JSON montado a partir dos extratos reais
// (conta PJ + contas pessoais) e calcula totais e previsão.
// Os dados NÃO ficam no repositório: o arquivo é carregado na tela e guardado
// só no navegador de quem carregou (localStorage).

export const XRAY_STORAGE_KEY = 'mugo:raio-x-financeiro:v1'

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
  return { revenue: avg('revenue'), mugo: avg('mugo'), partners: avg('partners'), personal: avg('personal'), balance: avg('balance') }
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
