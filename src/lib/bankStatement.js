// Leitura de extrato bancário (formato Nubank, conta PF e PJ) e categorização
// com as mesmas regras do Raio-X: primeiro pelo nome de quem recebeu/pagou
// (regras aprendidas das planilhas, guardadas junto do Raio-X), depois por
// palavras-chave e pelo tipo de lançamento.

const MONTHS = { JAN: '01', FEV: '02', MAR: '03', ABR: '04', MAI: '05', JUN: '06', JUL: '07', AGO: '08', SET: '09', OUT: '10', NOV: '11', DEZ: '12' }
const MONTH_LABELS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const DATE = /^\s*(\d{2}) (JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ) (\d{4})\b(.*)$/
const VALUE = /(?:^|\s)([+-]\s?)?(\d{1,3}(?:\.\d{3})*,\d{2})\s*$/
const TYPE = /^(Transferência[^\d]*?pelo Pix|Transferência Recebida|Transferência enviada|Transferência de saldo[^\d]*?|Compra no débito via NuPay|Estorno - Compra no débito|Compra no débito|Pagamento de fatura|Pagamento de boleto efetuado|Pagamento[^\d]*?|Resgate RDB|Aplicação RDB|Débito em conta|Reembolso recebido pelo Pix|Valor adicionado na conta por cartão de crédito|Ajuste positivo em conta|Pix no crédito)\b/
const INCOMING = /recebid|Recebida|Resgate|Reembolso|Estorno|Ajuste positivo|Valor adicionado|da sua conta/i

export const INTERNAL = ['Interno', 'Transferência entre contas de vocês']
export const UNKNOWN_OUT = ['A identificar', 'PIX/compra a identificar']
const NEUTRAL_INVEST = ['Neutro', 'Investimento / ajustes (RDB)']
const NEUTRAL_REFUND = ['Neutro', 'Reembolsos/estornos']
export const IGNORED_GROUPS = ['Interno', 'Neutro', 'Ignorar']

const money = (text) => Number(text.replace(/\./g, '').replace(',', '.'))

export function normalizeName(name = '') {
  return String(name).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .split(' - ')[0].replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim()
}

// Recebe as linhas de texto do PDF (na ordem da página) e devolve os lançamentos.
export function parseStatementLines(lines) {
  const items = []
  let date = null
  for (const raw of lines) {
    let line = String(raw).replace(/\s+$/, '')
    const dated = line.match(DATE)
    if (dated) { date = `${dated[3]}-${MONTHS[dated[2]]}-${dated[1]}`; line = dated[4] }
    line = line.trim()
    if (!date || !line) continue
    const type = line.match(TYPE)
    const value = line.match(VALUE)
    if (!type || !value) continue
    const name = line.slice(type[0].length, value.index).trim().split(/\s+-\s+|\s{3,}/)[0].trim()
    const amount = money(value[2]) * (INCOMING.test(type[0]) ? 1 : -1)
    if (!amount) continue
    items.push({ date, type: type[0].replace(/\s+/g, ' '), name, amount })
  }
  return items
}

const KEYWORDS = [
  [/IFOOD|RAPPI|RESTAUR|LANCH|PADARIA|PIZZ|BURGER|CAFE|BOTECO|BAR |DOCES|SORVET|OUTBACK|MC ?DONALD/, ['Pessoal', 'Restaurantes, delivery, bares e lanches']],
  [/CARREFOUR|PAO DE ACUCAR|ASSAI|ATACAD|SUPERMERC|MERCADO(?! PAGO| LIVRE)|HORTIFRUT|OXXO|MINUTO|COMPANHIA BRASILEIRA DE DISTRIBUICAO|PETZ|COBASI|PET /, ['Pessoal', 'Mercado / alimentação em casa']],
  [/POSTO|SHELL|IPIRANGA|PETROBRAS|ESTACION|SEM PARAR|CONECTCAR|VELOE|PEDAGIO|AUTO /, ['Pessoal', 'Carro: combustível, pedágio, estacionamento, oficina']],
  [/MOVIDA/, ['Pessoal', 'Carro (Movida)']],
  [/UBER|^99|METRO|CPTM|BILHETE/, ['Pessoal', 'Transporte (Uber, metrô)']],
  [/DROGA|FARMA|RAIA|PANVEL|PAGUE MENOS|ODONTO|CLINICA|MEDIC|LABORAT/, ['Pessoal', 'Saúde / farmácia']],
  [/SPOTIFY|NETFLIX|APPLE|DISNEY|PRIME VIDEO|YOUTUBE|DEEZER|MAX /, ['Pessoal', 'Assinaturas (Apple, Spotify)']],
  [/ENEL/, ['Pessoal', 'Luz (Enel)']],
  [/COMGAS/, ['Pessoal', 'Gás (Comgás)']],
  [/CLARO/, ['Pessoal', 'Internet (Claro)']],
  [/VIVO|TELEFONICA|\bTIM\b/, ['Pessoal', 'Celular (Vivo/TIM)']],
  [/CANVA|OPENAI|CHATGPT|ANTHROPIC|CLAUDE|SUPABASE|GODADDY|REGISTRO|HOSTINGER|VERCEL|EBANX|NOTION|GOOGLE WORKSPACE/, ['Mugo', 'Mugo: ferramentas e domínios']],
  [/FACEBK|FACEBOOK|META ADS|GOOGLE ADS|GOOGLE/, ['Mugo', 'Mugo: anúncios Google / Meta']],
  [/SHOPEE|AMAZON|MERCADO LIVRE|MERCADOLIVRE|MERCADO PAGO|RENNER|RIACHUELO|C A |SHEIN|MAGALU|ALIEXPRESS/, ['Pessoal', 'Compras (online e lojas)']],
  [/HOTEL|POUSADA|AIRBNB|BOOKING|LATAM|GOL |AZUL /, ['Pessoal', 'Viagens e hospedagem']],
]

const titleCase = (text) => text.toLowerCase().replace(/(^|\s)\S/g, (char) => char.toUpperCase())

// Devolve { group, category, how }; how = 'regra' | 'palavra' | 'tipo' | null (não reconhecido).
export function categorize(item, rules = {}) {
  const key = normalizeName(item.name)
  if (key && rules[key]) return { group: rules[key][0], category: rules[key][1], how: 'regra' }
  if (key.length >= 8) {
    const similar = Object.keys(rules).find((name) => name.length >= 8 && (name.startsWith(key) || key.startsWith(name)))
    if (similar) return { group: rules[similar][0], category: rules[similar][1], how: 'regra' }
  }
  if (/RDB/.test(item.type)) return { group: NEUTRAL_INVEST[0], category: NEUTRAL_INVEST[1], how: 'tipo' }
  if (/Reembolso|Estorno/.test(item.type)) return { group: NEUTRAL_REFUND[0], category: NEUTRAL_REFUND[1], how: 'tipo' }
  if (/Transferência de saldo/.test(item.type)) return { group: INTERNAL[0], category: INTERNAL[1], how: 'tipo' }
  if (/Pagamento de fatura/.test(item.type)) return { group: 'Cartão', category: 'Fatura de cartão (detalhe na fatura)', how: 'tipo' }
  if (item.amount < 0) {
    const hit = KEYWORDS.find(([pattern]) => pattern.test(key))
    if (hit) return { group: hit[1][0], category: hit[1][1], how: 'palavra' }
    if (/Débito em conta/.test(item.type)) return { group: 'A identificar', category: 'Débito automático (a identificar)', how: null }
    return { group: UNKNOWN_OUT[0], category: UNKNOWN_OUT[1], how: null }
  }
  return { group: 'Receita', category: titleCase(item.name || 'Cliente novo'), how: null }
}

// Opções do seletor de categoria na revisão.
export function categoryOptions(data) {
  const options = [
    ...data.revenueByClient.map((row) => ['Receita', row.client]),
    ...data.expensesByMonth.map((row) => [row.group, row.category]),
    INTERNAL, NEUTRAL_INVEST, NEUTRAL_REFUND, UNKNOWN_OUT, ['Ignorar', 'Não contar'],
  ]
  const seen = new Set()
  return options.filter(([group, category]) => { const id = `${group}|${category}`; if (seen.has(id)) return false; seen.add(id); return true })
}

const keyOf = (item) => `${item.date}|${Math.round(item.amount * 100)}`

// Soma os lançamentos revisados ao Raio-X. Pula o que já estava lá (mesma data e valor),
// ignora transferências internas e investimentos, aprende as categorias escolhidas.
export function mergeStatement(data, items, { fileName = '' } = {}) {
  const next = structuredClone(data)
  next.rules = { ...(next.rules || {}) }
  next.knownKeys = [...(next.knownKeys || [])]
  next.imports = [...(next.imports || [])]
  const known = new Map()
  for (const key of next.knownKeys) known.set(key, (known.get(key) || 0) + 1)
  const ensureMonth = (month) => {
    if (next.months.includes(month)) return next.months.indexOf(month)
    next.months = [...next.months, month].sort()
    const index = next.months.indexOf(month)
    for (const row of [...next.revenueByClient, ...next.expensesByMonth]) row.values.splice(index, 0, 0)
    next.monthLabels = { ...next.monthLabels, [month]: MONTH_LABELS[Number(month.slice(5, 7)) - 1] }
    return index
  }
  let added = 0, skipped = 0, ignored = 0
  for (const item of items) {
    const key = keyOf(item)
    if (known.get(key)) { known.set(key, known.get(key) - 1); skipped += 1; continue }
    next.knownKeys.push(key)
    const name = normalizeName(item.name)
    if (name && item.group !== 'Ignorar') next.rules[name] = [item.group, item.category]
    if (IGNORED_GROUPS.includes(item.group)) { ignored += 1; continue }
    const index = ensureMonth(item.date.slice(0, 7))
    if (item.group === 'Receita') {
      let row = next.revenueByClient.find((client) => client.client === item.category)
      if (!row) { row = { client: item.category, values: next.months.map(() => 0) }; next.revenueByClient.push(row) }
      row.values[index] = Math.round((row.values[index] + item.amount) * 100) / 100
    } else {
      let row = next.expensesByMonth.find((expense) => expense.group === item.group && expense.category === item.category)
      if (!row) { row = { group: item.group, category: item.category, values: next.months.map(() => 0) }; next.expensesByMonth.push(row) }
      row.values[index] = Math.round((row.values[index] - item.amount) * 100) / 100
    }
    added += 1
  }
  const dates = items.map((item) => item.date).sort()
  next.imports.push({ file: fileName, from: dates[0] || null, to: dates.at(-1) || null, added, skipped, ignored, at: new Date().toISOString() })
  next.updatedAt = new Date().toISOString().slice(0, 10)
  return { data: next, added, skipped, ignored }
}

// Marca os lançamentos que já estão no Raio-X (mesma data e valor), na ordem em que aparecem.
export function markKnown(data, items) {
  const known = new Map()
  for (const key of data.knownKeys || []) known.set(key, (known.get(key) || 0) + 1)
  return items.map((item) => {
    const key = keyOf(item)
    if (!known.get(key)) return { ...item, known: false }
    known.set(key, known.get(key) - 1)
    return { ...item, known: true }
  })
}
