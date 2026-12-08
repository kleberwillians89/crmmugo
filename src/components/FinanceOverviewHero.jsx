import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import './FinanceOverviewHero.css'

const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const value = (amount) => Number(amount || 0)

// Resumo do mês no estilo do Raio-X: quanto entra, quanto sai (Mugô e Casa) e quanto sobra.
export function FinanceOverviewHero({ summary, periodLabel, onNavigate }) {
  const expenses = summary.expenses || []
  const isBusiness = (row) => (row.expenses?.financial_scope || 'business') === 'business'
  const mugo = expenses.filter(isBusiness).reduce((total, row) => total + value(row.amount), 0)
  const house = expenses.filter((row) => !isBusiness(row)).reduce((total, row) => total + value(row.amount), 0)
  const revenue = value(summary.forecastRevenue)
  const balance = revenue - mugo - house
  const negative = balance < 0
  const Icon = negative ? ArrowDownRight : ArrowUpRight
  const byName = new Map()
  for (const row of expenses) {
    const name = row.expenses?.name || 'Sem descrição'
    byName.set(name, (byName.get(name) || 0) + value(row.amount))
  }
  const top = [...byName.entries()].map(([label, amount]) => ({ label, amount })).sort((a, b) => b.amount - a.amount)
  const shown = top.slice(0, 8)
  const rest = top.slice(8).reduce((total, row) => total + row.amount, 0)
  if (rest > 0) shown.push({ label: `Outros (${top.length - 8})`, amount: rest })
  const max = Math.max(...shown.map((row) => row.amount), 1)
  const progress = (done, total) => (total > 0 ? Math.min((done / total) * 100, 100) : 0)

  return (
    <div className="fin-stack">
      <section className="fin-card fin-hero">
        <p className="fin-muted">Previsto para {periodLabel}</p>
        {revenue > 0 || mugo > 0
          ? <strong className={`fin-result ${negative ? 'neg' : 'pos'}`}><Icon size={22} aria-hidden />{negative ? 'Falta' : 'Sobra'} {money(Math.abs(balance))}</strong>
          : <strong className="fin-result">Gastos da casa: {money(house)}</strong>}
        <div className="fin-equation">
          <div><span>Entra</span><b>{money(revenue)}</b></div>
          <i aria-hidden>−</i>
          <div><span>Paga: Mugô</span><b>{money(mugo)}</b></div>
          <i aria-hidden>−</i>
          <div><span>Paga: casa</span><b>{money(house)}</b></div>
        </div>
        <div className="fin-progress-row">
          <div>
            <span>Recebido</span>
            <b>{money(summary.receivedRevenue)} <small>de {money(revenue)}</small></b>
            <span className="fin-bar" aria-hidden><span style={{ width: `${progress(value(summary.receivedRevenue), revenue)}%` }} /></span>
          </div>
          <div>
            <span>Pago</span>
            <b>{money(summary.paidExpense)} <small>de {money(mugo + house)}</small></b>
            <span className="fin-bar" aria-hidden><span style={{ width: `${progress(value(summary.paidExpense), mugo + house)}%` }} /></span>
          </div>
        </div>
        <div className="fin-links">
          <button className="link-button" onClick={() => onNavigate?.('finance')}>Ver receitas</button>
          <button className="link-button" onClick={() => onNavigate?.('accounts-payable')}>Ver despesas</button>
        </div>
      </section>

      {shown.length > 0 && (
        <section className="fin-card">
          <header className="fin-card-head"><h2>Para onde vai o dinheiro</h2><b>{money(mugo + house)}</b></header>
          <ul className="fin-bars">
            {shown.map((row) => (
              <li key={row.label} title={`${row.label}: ${money(row.amount)}`}>
                <span className="fin-bars-label">{row.label}</span>
                <span className="fin-bars-track"><span style={{ width: `${Math.max((row.amount / max) * 100, 1.5)}%` }} /></span>
                <span className="fin-bars-value">{money(row.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
