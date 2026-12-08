import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, PiggyBank, Plus, TrendingUp } from 'lucide-react'
import { PageHeader } from './PageHeader'
import { FeedbackMessage } from './FeedbackMessage'
import { useAuth } from '../contexts/AuthContext'
import { listInstallments } from '../services/data/financeRepository'
import { createReserveGoal, getReservePercentage, listFinancialHubRecords, registerReserveMovement, saveReservePercentage, updateReserveGoal } from '../services/data/financialHubRepository'
import { revenueForPeriod } from '../services/finance/revenueDistribution'
import { isoInSaoPaulo } from '../lib/operationalCalendar'
import { GOAL_KINDS, LIQUIDITY_LABELS, MOVEMENT_LABELS, SCOPE_LABELS, defaultReserveGoal, monthlyToReachGoal, reservesOverview, suggestedReserve } from '../lib/reserves'
import './ReservesPage.css'
import './FinanceSimple.css'

const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dateBr = (value) => value ? new Date(`${String(value).slice(0, 10)}T12:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '—'
const EMPTY_GOAL = { name: '', kind: 'emergency', scope: 'business', target_amount: '', deadline: '', institution: '', product: '', liquidity: 'daily', cdi_percentage: '100', maturity_date: '', is_default_reserve: false, notes: '' }
const MOVEMENT_KINDS = {
  deposit: { title: 'Guardar', source_type: 'manual', sign: 1, help: 'Dinheiro que saiu da conta e foi para este cofrinho.' },
  withdrawal: { title: 'Retirar', source_type: 'withdrawal', sign: -1, help: 'Dinheiro que saiu do cofrinho e voltou para a conta.' },
  yield: { title: 'Lançar rendimento', source_type: 'yield', sign: 1, help: 'Quanto o banco mostrou de rendimento no período.' },
}

function useReservesData() {
  const [state, setState] = useState({ goals: [], plans: [], freelance: [], receivables: [], percentage: 10, loading: true, error: '' })
  const load = useCallback(() => Promise.all([listFinancialHubRecords(), listInstallments(), getReservePercentage()])
    .then(([hub, receivables, percentage]) => setState({ goals: hub.goals, plans: hub.plans, freelance: hub.freelance, receivables, percentage, loading: false, error: '' }))
    .catch((cause) => setState((current) => ({ ...current, loading: false, error: cause.message }))), [])
  useEffect(() => { load() }, [load])
  return { ...state, reload: load }
}

export function ReservesPage() {
  const { canManageFinance, canViewHouseholdFinance, canViewPrivateFinance, isAdmin } = useAuth()
  const data = useReservesData()
  const [scope, setScope] = useState('business')
  const [goalForm, setGoalForm] = useState(null)
  const [movement, setMovement] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [openHistory, setOpenHistory] = useState(null)
  const period = isoInSaoPaulo().slice(0, 7)

  const plan = data.plans.find((row) => String(row.competence).startsWith(period) && (row.scope || 'business') === scope)
  const overview = useMemo(() => reservesOverview(data.goals, { scope, monthlyCost: Number(plan?.monthly_cap) || 0 }), [data.goals, scope, plan])
  const defaultGoal = defaultReserveGoal(overview.goals, scope)

  // "Guardar primeiro": X% de tudo que entrou no mês (contratos + freelas da Mugô) vai para o cofrinho padrão.
  const payFirst = useMemo(() => {
    if (scope !== 'business') return null
    const contracts = revenueForPeriod(data.receivables, period, 'realized')
    const freelas = data.freelance.filter((row) => row.type === 'income' && row.status === 'received' && String(row.competence || row.movement_date).startsWith(period) && (row.scope || 'business') === 'business').reduce((sum, row) => sum + Number(row.amount || 0), 0)
    const received = contracts + freelas
    const target = suggestedReserve(received, data.percentage)
    const saved = (defaultGoal?.movements || []).filter((row) => String(row.competence || row.occurred_on).startsWith(period) && ['manual', 'receipt', 'whatsapp'].includes(row.source_type) && Number(row.amount) > 0).reduce((sum, row) => sum + Number(row.amount), 0)
    return { received, target, saved, missing: Math.max(Math.round((target - saved) * 100) / 100, 0) }
  }, [scope, data.receivables, data.freelance, data.percentage, defaultGoal, period])

  async function run(action, success) {
    setFeedback(null)
    try { await action(); setFeedback({ type: 'success', text: success }); await data.reload() } catch (error) { setFeedback({ type: 'error', text: error.message || 'Não foi possível salvar.' }) }
  }

  async function saveGoal(event) {
    event.preventDefault()
    const values = { ...goalForm, target_amount: Number(goalForm.target_amount), cdi_percentage: goalForm.cdi_percentage === '' ? null : Number(goalForm.cdi_percentage) }
    const { id, ...payload } = values
    await run(() => id ? updateReserveGoal(id, payload) : createReserveGoal({ ...payload, status: 'active' }), id ? 'Cofrinho atualizado.' : 'Cofrinho criado.')
    setGoalForm(null)
  }

  async function saveMovement(event) {
    event.preventDefault()
    const kind = MOVEMENT_KINDS[movement.kind]
    const amount = Math.abs(Number(movement.amount)) * kind.sign
    await run(() => registerReserveMovement(movement.goal.id, { amount, occurred_on: movement.date, notes: movement.notes, source_type: movement.source_type || kind.source_type }), `${kind.title}: ${money(Math.abs(amount))} em ${movement.goal.name}.`)
    setMovement(null)
  }

  async function changePercentage() {
    const value = window.prompt('Quantos % de cada recebimento vão para a reserva?', String(data.percentage))
    if (value === null) return
    await run(() => saveReservePercentage(value.replace(',', '.')), 'Percentual atualizado.')
  }

  const scopes = [['business', true], ['household', canViewHouseholdFinance], ['private', canViewPrivateFinance]].filter(([, allowed]) => allowed)
  const today = isoInSaoPaulo().slice(0, 10)

  return <div className="reserves-page fs-page">
    <PageHeader eyebrow="Financeiro" title="Reservas" description="Cofrinhos da Mugô e da casa: quanto está guardado, onde está e quanto rende."
      actions={canManageFinance && <button className="button" onClick={() => setGoalForm({ ...EMPTY_GOAL, scope, is_default_reserve: !defaultGoal })}><Plus size={15} /> Novo cofrinho</button>} />
    {data.error && <FeedbackMessage type="error">{data.error}</FeedbackMessage>}
    {feedback && <FeedbackMessage type={feedback.type}>{feedback.text}</FeedbackMessage>}

    {scopes.length > 1 && <nav className="today-filters" aria-label="Escopo das reservas">
      {scopes.map(([id]) => <button key={id} className={scope === id ? 'active' : ''} onClick={() => setScope(id)}>{SCOPE_LABELS[id]}</button>)}
    </nav>}

    <section className="dashboard-panel fs-summary">
      <div><span>Guardado</span><b>{money(overview.total)}</b><small>{overview.goals.length} cofrinho(s)</small></div>
      <div><span>Reserva de emergência</span><b>{money(overview.emergency)}</b><small>{overview.monthsCovered === null ? 'Defina o teto do mês para ver quantos meses cobre' : `Cobre ${overview.monthsCovered.toLocaleString('pt-BR')} ${overview.monthsCovered === 1 ? 'mês' : 'meses'} de custo`}</small></div>
      <div><span>Rende por mês</span><b>{money(overview.monthlyYield)}</b><small>estimativa pelo % do CDI</small></div>
      {payFirst && <div className={payFirst.missing > 0 ? 'wide' : 'wide good'}><span>Guardar primeiro ({data.percentage.toLocaleString('pt-BR')}% do que entrou)</span><b>{money(payFirst.saved)} <small>de {money(payFirst.target)}</small></b>
        <span className="fs-bar" aria-hidden="true"><span style={{ width: `${payFirst.target > 0 ? Math.min(payFirst.saved / payFirst.target * 100, 100) : 0}%` }} /></span>
        <small>{payFirst.missing > 0 ? `Falta guardar ${money(payFirst.missing)} · entrou ${money(payFirst.received)} este mês` : `Tudo guardado · entrou ${money(payFirst.received)} este mês`}</small>
        <span className="fs-actions">
          {defaultGoal && canManageFinance && payFirst.missing > 0 && <button type="button" className="link-button primary" onClick={() => setMovement({ goal: defaultGoal, kind: 'deposit', source_type: 'receipt', amount: String(payFirst.missing), date: today, notes: `Guardar primeiro (${data.percentage}%) de ${period}` })}>Guardar {money(payFirst.missing)} agora</button>}
          {isAdmin && <button type="button" className="link-button" onClick={changePercentage}>Mudar %</button>}
          {!defaultGoal && <span>Marque um cofrinho como padrão para ativar.</span>}
        </span>
      </div>}
    </section>

    {!data.loading && !overview.goals.length && <section className="dashboard-panel fs-card">
      <header><div><h2>Comece pela reserva de emergência</h2><p>Um cofrinho com saque no mesmo dia (Tesouro Selic, CDB com liquidez diária ou conta remunerada) e meta de 3 a 6 meses de custo.</p></div>
        {canManageFinance && <button className="button" onClick={() => setGoalForm({ ...EMPTY_GOAL, scope, name: scope === 'business' ? 'Reserva Mugô' : 'Reserva da casa', target_amount: plan?.monthly_cap ? String(Number(plan.monthly_cap) * 6) : '', is_default_reserve: true })}><Plus size={15} /> Criar reserva de emergência</button>}</header>
    </section>}

    {overview.goals.length > 0 && <section className="dashboard-panel fs-card">
      <header><h2><PiggyBank size={16} /> Cofrinhos</h2></header>
      <ul className="fs-list">{overview.goals.map((goal) => {
        const perMonth = monthlyToReachGoal(goal)
        return <li key={goal.id} className={goal.status !== 'active' ? 'muted' : ''}>
          <span className="fs-main"><strong>{goal.name}</strong>
            <small><em className="fs-tag">{GOAL_KINDS[goal.kind] || 'Meta'}</em>{goal.is_default_reserve && <em className="fs-tag good">padrão</em>}{goal.status !== 'active' && <em className="fs-tag warn">{goal.status === 'achieved' ? 'atingida' : 'pausada'}</em>}<span>{Math.round(goal.progress * 100)}% de {money(goal.target)}{goal.missing > 0 ? ` · faltam ${money(goal.missing)}` : ' · meta atingida'}{perMonth ? ` · guardar ${money(perMonth)}/mês` : ''}</span></small></span>
          <span className="fs-value">{money(goal.balance)}<small>{goal.estimatedMonthlyYield ? `~${money(goal.estimatedMonthlyYield)}/mês` : ''}</small></span>
          <span className="fs-bar fs-progress" aria-label={`${Math.round(goal.progress * 100)}% da meta`}><span style={{ width: `${goal.progress * 100}%` }} /></span>
          {canManageFinance && <span className="fs-actions">
            <button type="button" className="link-button primary" onClick={() => setMovement({ goal, kind: 'deposit', amount: '', date: today, notes: '' })}><ArrowDownLeft size={12} /> Guardar</button>
            <button type="button" className="link-button" onClick={() => setMovement({ goal, kind: 'yield', amount: '', date: today, notes: '' })}><TrendingUp size={12} /> Rendimento</button>
            <button type="button" className="link-button" disabled={goal.balance <= 0} onClick={() => setMovement({ goal, kind: 'withdrawal', amount: '', date: today, notes: '' })}><ArrowUpRight size={12} /> Retirar</button>
            <button type="button" className="link-button" onClick={() => setGoalForm({ ...EMPTY_GOAL, ...Object.fromEntries(Object.entries(goal).filter(([key]) => key in EMPTY_GOAL || key === 'id' || key === 'status').map(([key, value]) => [key, value ?? ''])), target_amount: String(goal.target_amount ?? ''), cdi_percentage: goal.cdi_percentage == null ? '' : String(goal.cdi_percentage) })}>Editar</button>
          </span>}
          <details className="fs-details" open={openHistory === goal.id} onToggle={(event) => event.currentTarget.open && setOpenHistory(goal.id)}>
            <summary>Onde está, rendimento e histórico{goal.movements.length ? ` (${goal.movements.length})` : ''}</summary>
            <dl>
              <div><dt>Onde está</dt><dd>{[goal.institution, goal.product].filter(Boolean).join(' · ') || 'Não informado'}</dd></div>
              <div><dt>Saque</dt><dd>{LIQUIDITY_LABELS[goal.liquidity] || '—'}{goal.maturity_date ? ` (${dateBr(goal.maturity_date)})` : ''}</dd></div>
              <div><dt>Rende</dt><dd>{goal.cdi_percentage ? `${Number(goal.cdi_percentage).toLocaleString('pt-BR')}% do CDI` : 'Não informado'}</dd></div>
              <div><dt>Rendimento lançado</dt><dd>{money(goal.yieldTotal)}</dd></div>
              {goal.deadline && <div><dt>Prazo</dt><dd>{dateBr(goal.deadline)}</dd></div>}
            </dl>
            {goal.movements.length > 0 && <ul className="fs-history">{goal.movements.slice(0, 20).map((row) => <li key={row.id}>
              <span>{dateBr(row.occurred_on)}</span><span>{MOVEMENT_LABELS[row.source_type] || 'Movimento'}{row.notes ? ` — ${row.notes}` : ''}</span>
              <b className={Number(row.amount) < 0 ? 'negative' : ''}>{money(row.amount)}</b></li>)}</ul>}
          </details>
        </li>
      })}</ul>
    </section>}

    <p className="fs-note">O saldo de cada cofrinho vem só do histórico (guardar, retirar e rendimento). Confira uma vez por mês com o extrato do banco e lance o rendimento.</p>

    {goalForm && <div className="modal-overlay" onMouseDown={(event) => event.target === event.currentTarget && setGoalForm(null)}>
      <form className="dashboard-panel g-modal reserve-form" onSubmit={saveGoal} role="dialog" aria-modal="true" aria-label={goalForm.id ? 'Editar cofrinho' : 'Novo cofrinho'}>
        <h2>{goalForm.id ? 'Editar cofrinho' : 'Novo cofrinho'}</h2>
        <div className="reserve-form-grid">
          <label className="wide">Nome<input required value={goalForm.name} onChange={(e) => setGoalForm({ ...goalForm, name: e.target.value })} placeholder="Reserva Mugô, Viagem, Notebook novo…" /></label>
          <label>Tipo<select value={goalForm.kind} onChange={(e) => setGoalForm({ ...goalForm, kind: e.target.value })}>{Object.entries(GOAL_KINDS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label>De quem<select value={goalForm.scope} disabled={Boolean(goalForm.id)} onChange={(e) => setGoalForm({ ...goalForm, scope: e.target.value })}>{scopes.map(([id]) => <option key={id} value={id}>{SCOPE_LABELS[id]}</option>)}</select></label>
          <label>Meta (R$)<input required type="number" min="0.01" step="0.01" value={goalForm.target_amount} onChange={(e) => setGoalForm({ ...goalForm, target_amount: e.target.value })} /></label>
          <label>Prazo<input type="date" value={goalForm.deadline || ''} onChange={(e) => setGoalForm({ ...goalForm, deadline: e.target.value })} /></label>
          <label>Banco / corretora<input value={goalForm.institution || ''} onChange={(e) => setGoalForm({ ...goalForm, institution: e.target.value })} placeholder="Ex.: Inter, Nubank, XP" /></label>
          <label>Aplicação<input value={goalForm.product || ''} onChange={(e) => setGoalForm({ ...goalForm, product: e.target.value })} placeholder="Ex.: Tesouro Selic, CDB liquidez diária" /></label>
          <label>Saque<select value={goalForm.liquidity} onChange={(e) => setGoalForm({ ...goalForm, liquidity: e.target.value })}>{Object.entries(LIQUIDITY_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label>% do CDI<input type="number" min="0" max="300" step="0.01" value={goalForm.cdi_percentage} onChange={(e) => setGoalForm({ ...goalForm, cdi_percentage: e.target.value })} /></label>
          {goalForm.liquidity === 'at_maturity' && <label>Vencimento<input type="date" value={goalForm.maturity_date || ''} onChange={(e) => setGoalForm({ ...goalForm, maturity_date: e.target.value })} /></label>}
          {goalForm.id && <label>Situação<select value={goalForm.status} onChange={(e) => setGoalForm({ ...goalForm, status: e.target.value })}><option value="active">Ativo</option><option value="paused">Pausado</option><option value="achieved">Meta atingida</option><option value="cancelled">Encerrado</option></select></label>}
          <label className="wide check"><input type="checkbox" checked={Boolean(goalForm.is_default_reserve)} onChange={(e) => setGoalForm({ ...goalForm, is_default_reserve: e.target.checked })} /> Cofrinho padrão de {SCOPE_LABELS[goalForm.scope]} — recebe a sugestão de “guardar primeiro” no CRM e no WhatsApp</label>
          <label className="wide">Observação<textarea rows={2} value={goalForm.notes || ''} onChange={(e) => setGoalForm({ ...goalForm, notes: e.target.value })} /></label>
        </div>
        <div className="page-actions"><button type="button" className="button secondary" onClick={() => setGoalForm(null)}>Cancelar</button><button className="button">Salvar</button></div>
      </form>
    </div>}

    {movement && <div className="modal-overlay" onMouseDown={(event) => event.target === event.currentTarget && setMovement(null)}>
      <form className="dashboard-panel g-modal reserve-form" onSubmit={saveMovement} role="dialog" aria-modal="true" aria-label={MOVEMENT_KINDS[movement.kind].title}>
        <h2>{MOVEMENT_KINDS[movement.kind].title} · {movement.goal.name}</h2>
        <p className="hint">{MOVEMENT_KINDS[movement.kind].help}{movement.kind === 'withdrawal' ? ` Saldo atual: ${money(movement.goal.balance)}.` : ''}</p>
        <div className="reserve-form-grid">
          <label>Valor (R$)<input required autoFocus type="number" min="0.01" step="0.01" max={movement.kind === 'withdrawal' ? movement.goal.balance : undefined} value={movement.amount} onChange={(e) => setMovement({ ...movement, amount: e.target.value })} /></label>
          <label>Data<input required type="date" value={movement.date} onChange={(e) => setMovement({ ...movement, date: e.target.value })} /></label>
          <label className="wide">Observação<input value={movement.notes} onChange={(e) => setMovement({ ...movement, notes: e.target.value })} /></label>
        </div>
        <div className="page-actions"><button type="button" className="button secondary" onClick={() => setMovement(null)}>Cancelar</button><button className="button">Confirmar</button></div>
      </form>
    </div>}
  </div>
}
