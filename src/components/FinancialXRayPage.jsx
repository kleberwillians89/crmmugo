import { useEffect, useMemo, useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { PageHeader } from './PageHeader'
import { FeedbackMessage } from './FeedbackMessage'
import { averageOf, expenseGap, forecastTotals, monthlyTotals, parseXRay } from '../lib/financialXRay'
import { getLatestXRay, saveXRay } from '../services/data/financialXRayRepository'
import './FinancialXRayPage.css'

const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const AVERAGE_MONTHS = ['2026-09', '2026-10', '2026-11']

const dateBr = (value) => value ? new Date(value).toLocaleDateString('pt-BR') : ''

const isAssumption = (text = '') => /SUPOSIÇÃO/i.test(text)

function Assumption({ text }) {
  if (!text) return null
  return <small className={isAssumption(text) ? 'xray-note is-assumption' : 'xray-note'}>{text}</small>
}

function ForecastBlock({ title, lines, months, totals, totalLabel }) {
  return (
    <>
      <tr className="xray-group"><th colSpan={months.length + 1}>{title}</th></tr>
      {lines.map((line) => (
        <tr key={line.name}>
          <td><span>{line.name}</span><Assumption text={line.assumption} /></td>
          {line.values.map((value, index) => <td key={months[index]} className="num">{value ? money(value) : '—'}</td>)}
        </tr>
      ))}
      <tr className="xray-subtotal"><td>{totalLabel}</td>{totals.map((value, index) => <td key={months[index]} className="num">{money(value)}</td>)}</tr>
    </>
  )
}

export function FinancialXRayPage() {
  const [data, setData] = useState(null)
  const [savedAt, setSavedAt] = useState('')
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')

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
  const input = useRef(null)

  const totals = useMemo(() => (data ? monthlyTotals(data) : []), [data])
  const average = useMemo(() => averageOf(totals, AVERAGE_MONTHS), [totals])
  const forecast = useMemo(() => (data ? forecastTotals(data.forecast) : []), [data])

  async function onFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    try {
      const text = await file.text()
      const parsed = parseXRay(text)
      const saved = await saveXRay(parsed)
      setData(parsed)
      setSavedAt(saved?.created_at || new Date().toISOString())
    } catch (cause) { setError(cause.message) }
  }

  const label = (month) => data?.monthLabels?.[month] || month
  const actions = (
    <>
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={onFile} />
      {status === 'ready' && <button className="button" onClick={() => input.current?.click()}><Upload size={15} /> {data ? 'Atualizar com novo arquivo' : 'Carregar arquivo'}</button>}
    </>
  )

  return (
    <div className="xray-page">
      <PageHeader eyebrow="Financeiro" title="Raio-X e previsão"
        description="Para onde vai o dinheiro de verdade e quanto deve sobrar nos próximos 3 meses."
        actions={actions} />
      {error && <FeedbackMessage type="error">{error}</FeedbackMessage>}

      {status === 'loading' && <p className="xray-note">Carregando…</p>}
      {status === 'missing' && (
        <section className="xray-card xray-empty">
          <h2>Falta criar a tabela no Supabase</h2>
          <p>Rode o arquivo SQL do Raio-X no SQL Editor do Supabase. Ele cria a tabela (só administradores veem) e já coloca os números.</p>
        </section>
      )}
      {status === 'ready' && !data && (
        <section className="xray-card xray-empty">
          <h2>Nenhum Raio-X salvo ainda</h2>
          <p>Rode o SQL do Raio-X no Supabase ou carregue o arquivo .json. Os números ficam no banco, visíveis só para administradores, e não vão para o GitHub.</p>
        </section>
      )}

      {data && average && (
        <>
          <section className="xray-kpis" aria-label="Média de setembro a novembro">
            <article><span>Entra por mês</span><strong>{money(average.revenue)}</strong><small>receita de clientes, média set–nov</small></article>
            <article><span>Custa a Mugô</span><strong>{money(average.mugo)}</strong><small>equipe, ferramentas e anúncios</small></article>
            <article><span>Custa a casa</span><strong>{money(average.personal)}</strong><small>pessoal, dívidas e cartão</small></article>
            <article className={average.balance < 0 ? 'is-negative' : 'is-positive'}><span>{average.balance < 0 ? 'Falta por mês' : 'Sobra por mês'}</span><strong>{money(Math.abs(average.balance))}</strong><small>já descontado o que foi para o Danilo</small></article>
          </section>

          <section className="xray-card">
            <header><h2>Previsão: {data.forecast.months.map(label).join(', ')}</h2><p>{data.forecast.choice} Linhas marcadas em laranja são suposições.</p></header>
            <div className="xray-forecast-summary">
              {forecast.map((row) => (
                <div key={row.month} className={row.balance < 0 ? 'is-negative' : 'is-positive'}>
                  <b>{label(row.month)}</b>
                  <span>Entra {money(row.revenue)}</span>
                  <span>Sobra na Mugô {money(row.afterMugo)}</span>
                  <strong>{row.balance < 0 ? 'Falta' : 'Sobra'} {money(Math.abs(row.balance))}</strong>
                </div>
              ))}
            </div>
            <div className="xray-table-wrap">
              <table className="xray-table">
                <thead><tr><th>Linha</th>{data.forecast.months.map((month) => <th key={month} className="num">{label(month)}</th>)}</tr></thead>
                <tbody>
                  <ForecastBlock title="Entra (contratos vigentes)" lines={data.forecast.revenue} months={data.forecast.months} totals={forecast.map((row) => row.revenue)} totalLabel="Total que entra" />
                  <ForecastBlock title="Sai: Mugô" lines={data.forecast.mugoCosts} months={data.forecast.months} totals={forecast.map((row) => row.mugo)} totalLabel="Total Mugô" />
                  <ForecastBlock title="Sai: casa" lines={data.forecast.personalCosts} months={data.forecast.months} totals={forecast.map((row) => row.personal)} totalLabel="Total casa" />
                  <tr className="xray-result"><td>Sobra ou falta</td>{forecast.map((row) => <td key={row.month} className={`num ${row.balance < 0 ? 'neg' : 'pos'}`}>{money(row.balance)}</td>)}</tr>
                </tbody>
              </table>
            </div>
            {data.forecast.notes?.length > 0 && <ul className="xray-list">{data.forecast.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
          </section>

          <section className="xray-card">
            <header><h2>Mês a mês</h2><p>{data.source}{savedAt && ` Atualizado em ${dateBr(savedAt)}.`}</p></header>
            <div className="xray-table-wrap">
              <table className="xray-table">
                <thead><tr><th>Mês</th><th className="num">Entrou</th><th className="num">Mugô</th><th className="num">Danilo</th><th className="num">Casa</th><th className="num">Resultado</th></tr></thead>
                <tbody>{totals.map((row) => (
                  <tr key={row.month}><td>{row.label}{row.month < '2026-09' && <small className="xray-note">só conta PJ</small>}</td><td className="num">{money(row.revenue)}</td><td className="num">{money(row.mugo)}</td><td className="num">{money(row.partners)}</td><td className="num">{money(row.personal)}</td><td className={`num ${row.balance < 0 ? 'neg' : 'pos'}`}>{money(row.balance)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>

          <section className="xray-card">
            <header><h2>Onde está cada gasto</h2><p>Quanto vocês achavam que gastavam e quanto foi de verdade (média set–nov).</p></header>
            <div className="xray-table-wrap">
              <table className="xray-table">
                <thead><tr><th>Item</th><th>De quem</th><th className="num">Achava</th><th className="num">Real</th><th className="num">Diferença</th><th>Onde aparece</th></tr></thead>
                <tbody>{data.whereIsEachExpense.map((row) => {
                  const gap = expenseGap(row)
                  return (
                    <tr key={`${row.scope}-${row.item}`}>
                      <td><span>{row.item}</span><Assumption text={row.note} /></td>
                      <td><span className={`xray-tag tag-${String(row.scope).toLowerCase()}`}>{row.scope}</span></td>
                      <td className="num">{row.planned != null ? money(row.planned) : '—'}</td>
                      <td className="num">{row.real ? money(row.real) : '—'}</td>
                      <td className={`num ${gap > 0 ? 'neg' : gap < 0 ? 'pos' : ''}`}>{gap == null ? '—' : `${gap > 0 ? '+' : ''}${money(gap)}`}</td>
                      <td><small>{row.accounts}</small></td>
                    </tr>
                  )
                })}</tbody>
              </table>
            </div>
          </section>

          <section className="xray-card">
            <header><h2>Receita por cliente</h2></header>
            <div className="xray-table-wrap">
              <table className="xray-table">
                <thead><tr><th>Cliente</th>{data.months.map((month) => <th key={month} className="num">{label(month)}</th>)}<th className="num">Total</th></tr></thead>
                <tbody>{data.revenueByClient.map((row) => (
                  <tr key={row.client}><td>{row.client}</td>{row.values.map((value, index) => <td key={data.months[index]} className="num">{value ? money(value) : '—'}</td>)}<td className="num"><b>{money(row.values.reduce((a, b) => a + b, 0))}</b></td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>

          <details className="xray-card">
            <summary>Ver todos os gastos por categoria, mês a mês</summary>
            <div className="xray-table-wrap">
              <table className="xray-table">
                <thead><tr><th>Categoria</th>{data.months.map((month) => <th key={month} className="num">{label(month)}</th>)}</tr></thead>
                <tbody>{data.expensesByMonth.map((row) => (
                  <tr key={`${row.group}-${row.category}`}><td><span>{row.category}</span><small className="xray-note">{row.group}</small></td>{row.values.map((value, index) => <td key={data.months[index]} className="num">{value ? money(value) : '—'}</td>)}</tr>
                ))}</tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </div>
  )
}
