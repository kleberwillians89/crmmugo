// Recebido e pago: check em cada linha da previsão do Raio-X, por mês.
const sum = (values = []) => values.reduce((total, value) => total + (Number(value) || 0), 0)
const round = (value) => Math.round(value * 100) / 100
// Fica em line.done[mês] (true/false), junto da própria linha: renomear ou mudar o valor não perde o check.
const CHECK_GROUPS = [['revenue', 'receive'], ['mugoCosts', 'pay'], ['personalCosts', 'pay']]

export function monthChecklist(forecast, month) {
  const monthIndex = forecast.months.indexOf(month)
  if (monthIndex < 0) return null
  const items = CHECK_GROUPS.flatMap(([key, side]) => (forecast[key] || []).map((line, index) => ({
    key, index, side, group: key === 'mugoCosts' ? 'Mugô' : key === 'personalCosts' ? 'Casa' : '',
    name: line.name, value: round(Number(line.values[monthIndex]) || 0), done: Boolean(line.done?.[monthIndex]),
  }))).filter((item) => item.value > 0)
  const total = (side, onlyDone) => round(sum(items.filter((item) => item.side === side && (!onlyDone || item.done)).map((item) => item.value)))
  const receive = items.filter((item) => item.side === 'receive')
  const pay = items.filter((item) => item.side === 'pay')
  return {
    month, monthIndex, receive, pay,
    toReceive: total('receive'), received: total('receive', true),
    toPay: total('pay'), paid: total('pay', true),
    cash: round(total('receive', true) - total('pay', true)),
  }
}

export function setForecastDone(data, key, index, monthIndex, done) {
  const next = structuredClone(data)
  const line = next.forecast[key][index]
  line.done = next.forecast.months.map((_, i) => (i === monthIndex ? Boolean(done) : Boolean(line.done?.[i])))
  return next
}
