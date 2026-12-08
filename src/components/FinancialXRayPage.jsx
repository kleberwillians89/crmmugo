import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, ChevronDown, Upload } from 'lucide-react'
import { PageHeader } from './PageHeader'
import { FeedbackMessage } from './FeedbackMessage'
import { averageOf, categoryAverages, clientSummary, forecastAssumptions, forecastTotals, isAssumption, monthlyTotals, overBudget, parseXRay } from '../lib/financialXRay'
import { getLatestXRay, saveXRay } from '../services/data/financialXRayRepository'
import { FinancialStatementImport } from './FinancialStatementImport'
import './FinancialXRayPage.css'

const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const dateBr = (value) => (value ? new Date(value).toLocaleDateString('pt-BR') : '')
const AVERAGE_MONTHS = ['2026-09', '2026-10', '2026-11']
const TABS = [
  ['summary', 'Resumo'],
  ['forecast', 'Próximos 3 meses'],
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

function ForecastGroup({ title, lines, totals, months, label, open = false }) {
  return (
    <details className="xray-group" open={open}>
      <summary>
        <span className="xray-group-title"><ChevronDown size={16} aria-hidden />{title}</span>
        {totals.map((value, index) => <span key={months[index]} className="num">{money(value)}</span>)}
      </summary>
      {lines.filter((line) => line.values.some(Boolean)).map((line) => (
        <div key={line.name} className="xray-group-row" title={line.assumption || ''}>
          <span>{line.name}{isAssumption(line.assumption) && <em className="xray-tag warn">suposição</em>}</span>
          {line.values.map((value, index) => <span key={months[index]} className="num">{value ? money(value) : '—'}</span>)}
        </div>
      ))}
      <p className="sr-only">{title} por mês: {months.map((month, index) => `${label(month)} ${money(totals[index])}`).join(', ')}</p>
    </details>
  )
}

export function FinancialXRayPage() {
  const [data, setData] = useState(null)
  const [savedAt, setSavedAt] = useState('')
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState('summary')
  const input = useRef(null)

  useEffect(() => {
    let active = true
    getLatestXRay()
      .then((result) => {
        if (!active) return
        if (result?.missing) return setStatus('missing')
        if (result) { setData(result.data); setSavedAt(result.savedAt) }
        setStatus('ready')
      })
      .catch((cause) => { if (active) { setError(cause.message); setStatus('ready') } })
    return () => { active = false }
  }, [])

  const view = useMemo(() => {
    if (!data) return null
    const totals = monthlyTotals(data)
    return {
      totals,
      average: averageOf(totals, AVERAGE_MONTHS),
      forecast: forecastTotals(data.forecast),
      categories: categoryAverages(data, AVERAGE_MONTHS),
      alerts: overBudget(data),
      clients: clientSummary(data),
      assumptions: forecastAssumptions(data.forecast),
    }
  }, [data])

  async function onFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    try {
      const parsed = parseXRay(await file.text())
      const saved = await saveXRay(parsed)
      setData(parsed)
      setSavedAt(saved?.created_at || new Date().toISOString())
    } catch (cause) { setError(cause.message) }
  }

  const label = (month) => data?.monthLabels?.[month] || month
  const fm = data?.forecast.months || []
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
          <nav className="xray-tabs" role="tablist" aria-label="Partes do Raio-X">
            {TABS.map(([id, text]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{text}</button>)}
          </nav>

          {tab === 'summary' && (
            <div className="xray-stack">
              <section className="xray-card xray-hero">
                <p className="xray-muted">Hoje, em um mês normal (média de set a nov)</p>
                <Result value={view.average.balance} big />
                <div className="xray-equation">
                  <div><span>Entra</span><b>{money(view.average.revenue)}</b></div>
                  <i aria-hidden>−</i>
                  <div><span>Mugô</span><b>{money(view.average.mugo)}</b></div>
                  <i aria-hidden>−</i>
                  <div><span>Casa</span><b>{money(view.average.personal)}</b></div>
                  <i aria-hidden>−</i>
                  <div><span>Danilo</span><b>{money(view.average.partners)}</b></div>
                </div>
              </section>

              <section className="xray-card">
                <header className="xray-card-head"><h2>Próximos 3 meses</h2><button className="link-button" onClick={() => setTab('forecast')}>Ver detalhe</button></header>
                <div className="xray-months">
                  {view.forecast.map((row) => (
                    <div key={row.month}><span className="xray-month-name">{label(row.month)}</span><Result value={row.balance} /><small>entra {money(row.revenue)}</small></div>
                  ))}
                </div>
              </section>

              {view.alerts.length > 0 && (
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
              <section className="xray-card">
                <div className="xray-months">
                  {view.forecast.map((row) => (
                    <div key={row.month}><span className="xray-month-name">{label(row.month)}</span><Result value={row.balance} /></div>
                  ))}
                </div>
                <div className="xray-forecast">
                  <div className="xray-forecast-head"><span /> {fm.map((month) => <span key={month} className="num">{label(month)}</span>)}</div>
                  <ForecastGroup title="Entra" lines={data.forecast.revenue} totals={view.forecast.map((row) => row.revenue)} months={fm} label={label} open />
                  <ForecastGroup title="Sai: Mugô" lines={data.forecast.mugoCosts} totals={view.forecast.map((row) => row.mugo)} months={fm} label={label} />
                  <ForecastGroup title="Sai: casa" lines={data.forecast.personalCosts} totals={view.forecast.map((row) => row.personal)} months={fm} label={label} />
                  <div className="xray-forecast-total"><span>Sobra ou falta</span>{view.forecast.map((row) => <span key={row.month} className={`num ${row.balance < 0 ? 'neg' : 'pos'}`}>{money(row.balance)}</span>)}</div>
                </div>
                <p className="xray-muted">Toque em cada grupo para abrir. Passe o mouse numa linha para ver de onde veio o valor.</p>
              </section>
              <section className="xray-card">
                <h2>O que é suposição</h2>
                <ul className="xray-list">
                  {view.assumptions.map((row) => <li key={row.name}><b>{row.name}:</b> {row.text}</li>)}
                  {(data.forecast.notes || []).map((note) => <li key={note}>{note}</li>)}
                </ul>
              </section>
            </div>
          )}

          {tab === 'expenses' && (
            <div className="xray-stack">
              <section className="xray-card">
                <header className="xray-card-head"><h2>Casa</h2><b>{money(view.average.personal)}/mês</b></header>
                <p className="xray-muted">Média por mês, de set a nov.</p>
                <BarList rows={view.categories.filter((row) => row.side === 'house').map((row) => ({ label: row.category, value: row.average }))} />
              </section>
              <section className="xray-card">
                <header className="xray-card-head"><h2>Mugô</h2><b>{money(view.average.mugo)}/mês</b></header>
                <p className="xray-muted">Média por mês, de set a nov. Inclui o pagamento pontual da Marilia em nov.</p>
                <BarList rows={view.categories.filter((row) => row.side === 'mugo').map((row) => ({ label: row.category.charAt(0).toUpperCase() + row.category.slice(1), value: row.average, tone: 'mugo' }))} />
              </section>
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
              </section>
            </div>
          )}

          {tab === 'clients' && (
            <section className="xray-card">
              <header className="xray-card-head"><h2>Quanto cada cliente pagou</h2><span className="xray-muted">mai a nov</span></header>
              <BarList rows={view.clients.map((row) => ({ label: row.client, value: row.total, tag: row.active ? 'segue pagando' : 'parou', tagTone: row.active ? 'ok' : '', hint: `${row.months} ${row.months === 1 ? 'mês' : 'meses'} com pagamento` }))} />
            </section>
          )}

          {tab === 'import' && <FinancialStatementImport data={data} onSaved={(next, message) => { setData(next); setSavedAt(new Date().toISOString()); setNotice(message); setTab('summary') }} />}

          {tab === 'history' && (
            <section className="xray-card">
              <h2>Mês a mês</h2>
              <p className="xray-muted">De mai a ago só existe o extrato da conta PJ, então esses meses mostram menos gasto do que o real.</p>
              <div className="xray-history">
                <div className="xray-history-head"><span>Mês</span><span className="num">Entrou</span><span className="num">Saiu</span><span className="num">Resultado</span></div>
                {view.totals.map((row) => (
                  <div key={row.month} className={row.month < '2026-09' ? 'partial' : ''}>
                    <span className="xray-month-name">{row.label}</span>
                    <span className="num">{money(row.revenue + row.family)}</span>
                    <span className="num">{money(row.mugo + row.partners + row.personal)}</span>
                    <span className={`num ${row.balance < 0 ? 'neg' : 'pos'}`}>{row.balance < 0 ? '−' : '+'}{money(Math.abs(row.balance))}</span>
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
