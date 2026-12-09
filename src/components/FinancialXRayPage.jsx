import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Pencil, Upload } from 'lucide-react'
import { PageHeader } from './PageHeader'
import { FeedbackMessage } from './FeedbackMessage'
import { averageOf, categoryAverages, clientSummary, forecastAssumptions, forecastMonthView, forecastTotals, monthlyTotals, overBudget, parseXRay } from '../lib/financialXRay'
import { ForecastEditor, HistoryEditor, SpendingCaps, WhyBreakdown } from './FinancialXRayEditors'
import { getLatestXRay, saveXRay } from '../services/data/financialXRayRepository'
import { changeExpenseInstallmentStatus, createExpense, editExpenseInstallment, listExpenseInstallments, markExpensePaid, renameExpense } from '../services/data/expensesRepository'
import { expenseOperations, expenseValues, linkForecast, linkRevenue, snapshotWithoutLinks, unsavedCosts } from '../lib/xrayExpenseLink'
import { listFinancialHubRecords } from '../services/data/financialHubRepository'
import { isoInSaoPaulo } from '../lib/operationalCalendar'
import { confirmInstallmentReceipt, listInstallments } from '../services/data/financeRepository'
import { FinancialStatementImport } from './FinancialStatementImport'
import { FinancialXRayChecklist } from './FinancialXRayChecklist'
import './FinancialXRayPage.css'

const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const dateBr = (value) => (value ? new Date(value).toLocaleDateString('pt-BR') : '')
const AVERAGE_MONTHS = ['2026-09', '2026-10', '2026-11']
const TABS = [
  ['summary', 'Resumo'],
  ['forecast', 'Próximos 3 meses'],
  ['checklist', 'Recebido e pago'],
  ['expenses', 'Para onde vai'],
  ['clients', 'Clientes'],
  ['history', 'Mês a mês'],
  ['import', 'Enviar extrato'],
]

// Sobra ou falta, sempre com sinal em texto (nunca só cor).
function Result({ value, big = false }) {
  const negative = value < 0
  const Icon = negative ? ArrowDownRight : ArrowUpRight
  return <strong className={`xray-result ${negative ? 'neg' : 'pos'} ${big ? 'big' : ''}`}><Icon size={big ? 22 : 16} aria-hidden />{negative ? 'Falta' : 'Sobra'} {money(Math.abs(value))}</strong>
}

// Barras horizontais simples: um valor por linha, rótulo direto, sem legenda.
function BarList({ rows, max }) {
  const top = max || Math.max(...rows.map((row) => row.value), 1)
  return (
    <ul className="xray-bars">
      {rows.map((row) => (
        <li key={row.label} title={`${row.label}: ${money(row.value)}${row.hint ? ` · ${row.hint}` : ''}`}>
          <span className="xray-bars-label">{row.label}{row.tag && <em className={`xray-tag ${row.tagTone || ''}`}>{row.tag}</em>}</span>
          <span className="xray-bars-track"><span className={`xray-bars-fill ${row.tone || ''}`} style={{ width: `${Math.max((row.value / top) * 100, 1.5)}%` }} /></span>
          <span className="xray-bars-value">{money(row.value)}</span>
        </li>
      ))}
    </ul>
  )
}

export function FinancialXRayPage() {
  const [raw, setRaw] = useState(null)
  const [installments, setInstallments] = useState(null)
  // Raio-X ligado a Despesas: nos meses da previsão, os gastos vêm de Contas a pagar.
  const [freelance, setFreelance] = useState([])
  const [receivables, setReceivables] = useState(null)
  // Uma fonte só: gastos = Despesas; entradas = Receitas + Caixa Freela. A foto do Raio-X guarda só histórico e o resto.
  const data = useMemo(() => {
    const withCosts = raw && installments ? linkForecast(raw, installments) : raw
    return withCosts && receivables ? linkRevenue(withCosts, receivables, freelance) : withCosts
  }, [raw, installments, receivables, freelance])
  const [savedAt, setSavedAt] = useState('')
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState('summary')
  const [showWhy, setShowWhy] = useState(false)
  const [chosenPeriod, setPeriod] = useState(() => isoInSaoPaulo().slice(0, 7))
  const [editMonth, setEditMonth] = useState('')
  const input = useRef(null)

  useEffect(() => {
    let active = true
    getLatestXRay()
      .then((result) => {
        if (!active) return
        if (result?.missing) return setStatus('missing')
        if (result) { setRaw(result.data); setSavedAt(result.savedAt) }
        setStatus('ready')
      })
      .catch((cause) => { if (active) { setError(cause.message); setStatus('ready') } })
    listExpenseInstallments().then((rows) => { if (active) setInstallments(rows) }).catch(() => {})
    listInstallments().then((rows) => { if (active) setReceivables(rows) }).catch(() => {})
    listFinancialHubRecords().then((hub) => { if (active) setFreelance(hub.freelance || []) }).catch(() => {})
    // Ao voltar para a aba, busca de novo contas e receitas (podem ter mudado em Despesas, Receitas, outra aba ou SQL).
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      listExpenseInstallments().then((rows) => { if (active) setInstallments(rows) }).catch(() => {})
      listInstallments().then((rows) => { if (active) setReceivables(rows) }).catch(() => {})
      listFinancialHubRecords().then((hub) => { if (active) setFreelance(hub.freelance || []) }).catch(() => {})
    }
    document.addEventListener('visibilitychange', refresh)
    return () => { active = false; document.removeEventListener('visibilitychange', refresh) }
  }, [])

  // Abre no mês atual; se ele não existe na previsão nem nos extratos, cai no histórico.
  const period = data && chosenPeriod !== 'avg' && !data.months.includes(chosenPeriod) && !data.forecast?.months?.includes(chosenPeriod) ? 'avg' : chosenPeriod

  const periodMonths = useMemo(() => (period === 'avg' ? AVERAGE_MONTHS : [period]), [period])
  const view = useMemo(() => {
    if (!data) return null
    const totals = monthlyTotals(data)
    const planned = period !== 'avg' && !data.months.includes(period) ? forecastMonthView(data.forecast, period) : null
    if (planned) {
      return { totals, planned: true, average: planned.average, why: planned.why, forecast: forecastTotals(data.forecast), categories: planned.categories, alerts: [], clients: planned.clients, assumptions: forecastAssumptions(data.forecast) }
    }
    return {
      totals,
      average: averageOf(totals, periodMonths) || averageOf(totals, AVERAGE_MONTHS),
      forecast: forecastTotals(data.forecast),
      categories: categoryAverages(data, periodMonths),
      alerts: overBudget(data),
      clients: clientSummary(data, period === 'avg' ? data.months : periodMonths),
      assumptions: forecastAssumptions(data.forecast),
    }
  }, [data, period, periodMonths])

  async function reloadFromDatabase() {
    const [latest, rows] = await Promise.all([getLatestXRay().catch(() => null), listExpenseInstallments().catch(() => null)])
    if (latest?.data) { setRaw(latest.data); setSavedAt(latest.savedAt) }
    if (rows) setInstallments(rows)
  }

  async function persist(next, message = 'Alterações salvas.') {
    if (!next.forecast?.linked) {
      await saveXRay(next)
      setRaw(next)
      setSavedAt(new Date().toISOString())
      setNotice(message)
      return
    }
    // Gastos: cada mudança vira operação em Despesas. O resto (clientes, histórico) vai para a foto.
    // Se algo falhar (ex.: a conta mudou em outra aba ou por SQL), recarrega tudo do banco:
    // assim a próxima tentativa compara com o que está salvo de verdade e não trava em erro.
    try {
      const today = isoInSaoPaulo()
      const asRow = (link) => ({ id: link.id, status: link.status, amount: link.amount, due_date: link.due_date, paid_amount: link.paid, confirmed_for_payment_at: link.confirmed_for_payment_at })
      for (const op of expenseOperations(data, next)) {
        if (op.type === 'rename') await renameExpense(op.expenseId, op.name)
        else if (op.type === 'create') await createExpense(expenseValues(op))
        else if (op.type === 'cancel') await changeExpenseInstallmentStatus(asRow(op.row), 'cancel', today)
        else if (op.type === 'cancelPaid') {
          const reopened = op.row.status === 'cancelled' ? null : await changeExpenseInstallmentStatus(asRow(op.row), 'undoPayment', today)
          if (reopened) await changeExpenseInstallmentStatus(reopened, 'cancel', today)
        }
        else if (op.type === 'amount') await editExpenseInstallment(asRow(op.row), { amount: op.amount, dueDate: op.row.due_date, today })
        else if (op.type === 'pay') await markExpensePaid(op.row.id, { paid_amount: op.amount, expected_amount: op.amount })
        else if (op.type === 'unpay') await changeExpenseInstallmentStatus(asRow(op.row), 'undoPayment', today)
      }
      const snapshot = snapshotWithoutLinks(next, raw)
      if (JSON.stringify(snapshot) !== JSON.stringify(raw)) { await saveXRay(snapshot); setRaw(snapshot); setSavedAt(new Date().toISOString()) }
      const rows = await listExpenseInstallments()
      setInstallments(rows)
      // Confere no banco o que foi gravado. Se algo não bateu, avisa em vez de fingir que salvou.
      const missing = unsavedCosts(next, linkForecast(snapshot, rows))
      if (missing.length) throw new Error(`Não ficou gravado: ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ` e mais ${missing.length - 6}` : ''}.`)
    } catch (cause) {
      await reloadFromDatabase()
      throw new Error(`${cause.message || 'Não foi possível salvar.'} Recarreguei os dados do banco: confira e salve de novo.`, { cause })
    }
    setNotice(message)
  }

  // Marcar "recebido" no Raio-X registra o recebimento em Receitas (valor que falta, data de hoje).
  async function receive(receipts, name) {
    const today = isoInSaoPaulo()
    for (const receipt of receipts) await confirmInstallmentReceipt(receipt.id, { received_amount: receipt.amount, received_on: today, payment_method: 'other', notes: 'Marcado como recebido no Raio-X.' })
    setReceivables(await listInstallments())
    setNotice(`${name}: recebido. Já aparece em Receitas.`)
  }

  async function onFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    try {
      const parsed = parseXRay(await file.text())
      const saved = await saveXRay(parsed)
      setRaw(parsed)
      setSavedAt(saved?.created_at || new Date().toISOString())
    } catch (cause) { setError(cause.message) }
  }

  const label = (month) => data?.monthLabels?.[month] || month
  const periodName = (month) => `${label(month)}/${month.slice(2, 4)}`
  const isPlanned = Boolean(view?.planned)
  const periodText = period === 'avg' ? 'Média por mês, de set a nov.' : isPlanned ? `Previsto para ${periodName(period)} (aba Próximos 3 meses).` : `Total de ${periodName(period)}.`
  const periodNote = isPlanned ? 'Mês da previsão: os valores vêm da aba Próximos 3 meses, onde dá para editar.' : period < '2026-09' ? 'Neste mês só existe o extrato da conta PJ, então os gastos da casa aparecem menores do que foram.' : period > '2026-11' ? 'Mês ainda em andamento ou com extratos incompletos.' : ''
  const allMonths = data ? [...new Set([...data.months, ...data.forecast.months])].sort().reverse() : []
  const actions = status === 'ready' && (
    <>
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={onFile} />
      <button className="button secondary" onClick={() => input.current?.click()}><Upload size={15} /> {data ? 'Atualizar números' : 'Carregar arquivo'}</button>
    </>
  )

  return (
    <div className="xray-page">
      <PageHeader eyebrow="Financeiro" title="Raio-X e previsão"
        description={data ? `Números reais das contas PJ e pessoais${savedAt ? `, atualizados em ${dateBr(savedAt)}` : ''}.` : 'Para onde vai o dinheiro e quanto deve sobrar nos próximos meses.'}
        actions={actions} />
      {error && <FeedbackMessage type="error">{error}</FeedbackMessage>}
      {notice && <FeedbackMessage type="success">{notice}</FeedbackMessage>}
      {status === 'loading' && <p className="xray-muted">Carregando…</p>}
      {status === 'missing' && <section className="xray-card"><h2>Falta criar a tabela no Supabase</h2><p className="xray-muted">Rode o arquivo SQL do Raio-X no SQL Editor do Supabase.</p></section>}
      {status === 'ready' && !data && <section className="xray-card"><h2>Nenhum Raio-X salvo ainda</h2><p className="xray-muted">Rode o SQL do Raio-X no Supabase ou carregue o arquivo .json.</p></section>}

      {view && (
        <>
          <div className="xray-toolbar">
            <nav className="xray-tabs" role="tablist" aria-label="Partes do Raio-X">
              {TABS.map(([id, text]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{text}</button>)}
            </nav>
            {['summary', 'expenses', 'clients'].includes(tab) && (
              <label className="xray-period">
                <span>Mês</span>
                <select value={period} onChange={(event) => { setPeriod(event.target.value); setShowWhy(false) }}>
                  <option value="avg">Histórico dos extratos (média set–nov)</option>
                  {allMonths.map((month) => <option key={month} value={month}>{periodName(month)}{data.months.includes(month) ? '' : ' (previsão)'}</option>)}
                </select>
              </label>
            )}
          </div>
          {period !== 'avg' && periodNote && ['summary', 'expenses', 'clients'].includes(tab) && <p className="xray-period-note">{periodNote}</p>}

          {tab === 'summary' && (
            <div className="xray-stack">
              <section className="xray-card xray-hero">
                <p className="xray-muted">{period === 'avg' ? 'Histórico dos extratos: média de set a nov' : isPlanned ? `Previsto para ${periodName(period)} · entra = Receitas, sai = Despesas` : `Em ${periodName(period)}`}</p>
                <Result value={view.average.balance} big />
                <div className="xray-equation">
                  <div><span>Entra</span><b>{money(view.average.revenue + view.average.family)}</b></div>
                  <i aria-hidden>−</i>
                  <div><span>Paga: Mugô</span><b>{money(view.average.mugo)}</b></div>
                  <i aria-hidden>−</i>
                  <div><span>Paga: casa</span><b>{money(view.average.personal)}</b></div>
                  {view.average.partners > 0 && <><i aria-hidden>−</i>
                  <div><span>Paga: Danilo</span><b>{money(view.average.partners)}</b></div></>}
                </div>
                <button className="link-button xray-why-toggle" aria-expanded={showWhy} onClick={() => setShowWhy(!showWhy)}>{showWhy ? 'Esconder a conta' : 'De onde vem esse valor? Ver a conta item por item'}</button>
                {showWhy && <WhyBreakdown data={data} months={periodMonths} average={view.average} explained={view.why || null} note={isPlanned ? 'Valores previstos. Para mudar, use a aba Próximos 3 meses.' : ''} />}
              </section>

              <SpendingCaps data={data} months={periodMonths} periodLabel={period === 'avg' ? 'na média de set a nov' : `em ${periodName(period)}`} onSave={(next) => persist(next, 'Tetos salvos.')} />

              <section className="xray-card">
                <header className="xray-card-head"><h2>Próximos 3 meses</h2><button className="link-button" onClick={() => setTab('forecast')}>Ver detalhe</button></header>
                <div className="xray-months">
                  {view.forecast.map((row) => (
                    <div key={row.month}><span className="xray-month-name">{label(row.month)}</span><Result value={row.balance} /><small>entra {money(row.revenue)}</small></div>
                  ))}
                </div>
              </section>

              {period === 'avg' && view.alerts.length > 0 && (
                <section className="xray-card">
                  <header className="xray-card-head"><h2><AlertTriangle size={16} aria-hidden /> Onde cortar primeiro</h2><button className="link-button" onClick={() => setTab('expenses')}>Ver todos os gastos</button></header>
                  <p className="xray-muted">Gastos que custam bem mais do que vocês achavam.</p>
                  <ul className="xray-alerts">
                    {view.alerts.slice(0, 5).map((row) => (
                      <li key={row.item}><span>{row.item.replace(/ \(.*\)$/, '')}</span><span className="xray-muted">achavam {money(row.planned)}, foi {money(row.real)}</span><b>+{money(row.gap)}/mês</b></li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}

          {tab === 'forecast' && (
            <div className="xray-stack">
              <ForecastEditor data={data} label={label} onSave={(next) => persist(next, 'Previsão salva.')} />
              <section className="xray-card">
                <h2>De onde vêm os valores da previsão</h2>
                <ul className="xray-list">
                  {view.assumptions.map((row) => <li key={row.name}><b>{row.name}</b> (suposição): {row.text}</li>)}
                  {data.forecast.linked && <li><b>Gastos ligados a Despesas:</b> os gastos de cada mês vêm de Financeiro &gt; Despesas. Mudar valor, nome ou marcar pago aqui muda lá, e o contrário também.</li>}
                  {(data.forecast.notes || []).map((note) => <li key={note}>{note}</li>)}
                  {!data.forecast.linked && <li>Gastos da casa e da Mugô usam a média real de set a nov, salvo onde a linha diz outra coisa. Passe o mouse na etiqueta "suposição" para ver o motivo.</li>}
                </ul>
              </section>
            </div>
          )}

          {tab === 'checklist' && <FinancialXRayChecklist data={data} label={label} onSave={persist} onReceive={receive} />}

          {tab === 'expenses' && (
            <div className="xray-stack">
              <section className="xray-card">
                <header className="xray-card-head"><h2>Casa</h2><b>{money(view.average.personal)}{period === 'avg' ? '/mês' : ''}</b></header>
                <p className="xray-muted">{periodText}</p>
                <BarList rows={view.categories.filter((row) => row.side === 'house').map((row) => ({ label: row.category, value: row.average }))} />
              </section>
              <section className="xray-card">
                <header className="xray-card-head"><h2>Mugô</h2><b>{money(view.average.mugo)}{period === 'avg' ? '/mês' : ''}</b></header>
                <p className="xray-muted">{periodText}{period === 'avg' ? ' Inclui o pagamento pontual da Marilia em nov.' : ''}</p>
                <BarList rows={view.categories.filter((row) => row.side === 'mugo').map((row) => ({ label: row.category.charAt(0).toUpperCase() + row.category.slice(1), value: row.average, tone: 'mugo' }))} />
              </section>
              {period === 'avg' && (
              <section className="xray-card">
                <h2>O que vocês achavam × o real</h2>
                <p className="xray-muted">Vermelho: gastam mais do que achavam. Verde: gastam menos (ou a conta ainda não apareceu, como aluguel atrasado).</p>
                <ul className="xray-alerts">
                  {data.whereIsEachExpense.filter((row) => row.planned > 0 && row.status !== 'Futuro')
                    .map((row) => ({ ...row, gap: Math.round((row.real || 0) - row.planned) }))
                    .sort((a, b) => b.gap - a.gap)
                    .map((row) => (
                      <li key={row.item}><span>{row.item.replace(/ \(.*\)$/, '')}</span><span className="xray-muted">achavam {money(row.planned)}, foi {money(row.real)}</span>
                        {Math.abs(row.gap) < 30 ? <b className="xray-even">igual</b> : <b className={row.gap > 0 ? 'neg' : 'pos'}>{row.gap > 0 ? '+' : '−'}{money(Math.abs(row.gap))}</b>}</li>
                    ))}
                </ul>
              </section>)}
            </div>
          )}

          {tab === 'clients' && (
            <section className="xray-card">
              <header className="xray-card-head"><h2>Quanto cada cliente pagou</h2><span className="xray-muted">{period === 'avg' ? `${label(data.months[0])} a ${label(data.months.at(-1))}` : periodName(period)}</span></header>
              <BarList rows={view.clients.map((row) => ({ label: row.client, value: row.total, tag: row.active ? 'segue pagando' : 'parou', tagTone: row.active ? 'ok' : '', hint: `${row.months} ${row.months === 1 ? 'mês' : 'meses'} com pagamento` }))} />
            </section>
          )}

          {tab === 'import' && <FinancialStatementImport data={raw} onSaved={(next, message) => { setRaw(next); setSavedAt(new Date().toISOString()); setNotice(message); setTab('summary') }} />}

          {tab === 'history' && editMonth && <HistoryEditor data={data} month={editMonth} label={label} onClose={() => setEditMonth('')} onSave={(next) => persist(next, `${label(editMonth)} corrigido.`)} />}
          {tab === 'history' && (
            <section className="xray-card">
              <h2>Mês a mês</h2>
              <p className="xray-muted">De mai a ago só existe o extrato da conta PJ, então esses meses mostram menos gasto do que o real. Use o lápis para corrigir os valores de um mês. Os meses marcados como previsão vêm da aba Próximos 3 meses.</p>
              <div className="xray-history">
                <div className="xray-history-head"><span>Mês</span><span className="num">Entrou</span><span className="num">Saiu</span><span className="num">Resultado</span><span /></div>
                {view.totals.map((row) => (
                  <div key={row.month} className={row.month < '2026-09' ? 'partial' : ''}>
                    <span className="xray-month-name">{row.label}</span>
                    <span className="num">{money(row.revenue + row.family)}</span>
                    <span className="num">{money(row.mugo + row.partners + row.personal)}</span>
                    <span className={`num ${row.balance < 0 ? 'neg' : 'pos'}`}>{row.balance < 0 ? '−' : '+'}{money(Math.abs(row.balance))}</span>
                    <button className="xray-icon" title={`Corrigir ${row.label}`} aria-label={`Corrigir ${row.label}`} onClick={() => setEditMonth(row.month)}><Pencil size={14} /></button>
                  </div>
                ))}
                {view.forecast.filter((row) => !data.months.includes(row.month)).map((row) => (
                  <div key={row.month} className="planned">
                    <span className="xray-month-name">{label(row.month)} <em className="xray-tag warn">previsão</em></span>
                    <span className="num">{money(row.revenue)}</span>
                    <span className="num">{money(row.mugo + row.personal)}</span>
                    <span className={`num ${row.balance < 0 ? 'neg' : 'pos'}`}>{row.balance < 0 ? '−' : '+'}{money(Math.abs(row.balance))}</span>
                    <button className="xray-icon" title={`Editar previsão de ${label(row.month)}`} aria-label={`Editar previsão de ${label(row.month)}`} onClick={() => setTab('forecast')}><Pencil size={14} /></button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
