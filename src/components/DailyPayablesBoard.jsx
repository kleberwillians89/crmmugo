import { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { addIsoDays } from '../lib/operationalCalendar'
import { listExpenseInstallments } from '../services/data/expensesRepository'
import { FeedbackMessage } from './FeedbackMessage'

const scopes = [['business', 'Mugô'], ['household', 'Casa'], ['private', 'Privado']]
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const date = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' })

export function DailyPayablesBoard({ today, onNavigate }) {
  const { profile, canViewHouseholdFinance, canViewPrivateFinance } = useAuth()
  const [scope, setScope] = useState('business')
  const [result, setResult] = useState(null)
  const profileId = profile?.id

  useEffect(() => {
    let active = true
    listExpenseInstallments().then(
      (rows) => { if (active) setResult({ profileId, rows }) },
      () => { if (active) setResult({ profileId, error: true }) },
    )
    return () => { active = false }
  }, [profileId])

  const allowedScopes = scopes.filter(([id]) =>
    id === 'business' || (id === 'household' ? canViewHouseholdFinance : canViewPrivateFinance),
  )
  const selectedScope = allowedScopes.some(([id]) => id === scope) ? scope : 'business'
  const data = result?.profileId === profileId ? result : null
  const nextWeek = addIsoDays(today, 7)
  const columns = [
    { label: 'Vencidas', rows: [] },
    { label: 'Vencem hoje', rows: [] },
    { label: 'Próximos 7 dias', rows: [] },
    { label: 'Pagas hoje', rows: [] },
  ]

  for (const row of data?.rows ?? []) {
    const expense = row.expenses
    const rowScope = expense?.financial_scope ?? (expense?.scope === 'business' ? 'business' : 'private')
    if (!expense || rowScope !== selectedScope) continue
    if (row.status === 'paid') {
      const paidDate = row.paid_at && new Date(row.paid_at).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
      if (paidDate === today) columns[3].rows.push({ row, value: Number(row.paid_amount) })
      continue
    }
    if (!['pending', 'partial', 'overdue'].includes(row.status) || !row.due_date || row.due_date > nextWeek) continue
    const remaining = Number(row.amount) - Number(row.paid_amount || 0)
    if (remaining > 0) columns[row.due_date < today ? 0 : row.due_date === today ? 1 : 2].rows.push({ row, value: remaining })
  }

  return <section className="dashboard-panel daily-payables" aria-label="Quadro de gastos diários">
    <header className="daily-payables-head">
      <h2>Gastos do dia</h2>
      <button className="button secondary small" onClick={() => onNavigate('accounts-payable')}>Abrir despesas</button>
    </header>
    <nav className="today-filters" aria-label="Escopo dos gastos">
      {allowedScopes.map(([id, label]) => <button key={id} className={id === selectedScope ? 'active' : ''}
        aria-pressed={id === selectedScope} onClick={() => setScope(id)}>{label}</button>)}
    </nav>
    {!data && <p role="status">Carregando gastos…</p>}
    {data?.error && <FeedbackMessage type="error">Não foi possível consultar os vencimentos.</FeedbackMessage>}
    {data?.rows && <div className="commercial-kanban">
      {columns.map(({ label, rows }) => <section className="commercial-column" key={label}>
        <header><strong>{label}</strong><span>{rows.length}</span></header>
        <div>
          <strong>{money.format(rows.reduce((total, item) => total + item.value, 0))}</strong>
          {rows.map(({ row, value }) => <article className="operation-task" key={row.id}>
            <h3>{row.expenses.name}</h3>
            <p>{money.format(value)} · {row.status === 'paid' ? 'Pagamento' : 'Vencimento'} {date.format(new Date(row.status === 'paid' ? `${today}T12:00:00Z` : `${row.due_date}T12:00:00Z`))}</p>
          </article>)}
          {!rows.length && <p>Nenhuma conta</p>}
        </div>
      </section>)}
    </div>}
  </section>
}
