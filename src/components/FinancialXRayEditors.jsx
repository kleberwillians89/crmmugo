import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react'
import { FORECAST_GROUPS, addForecastLine, capStatus, explainAverage, forecastTotals, isAssumption, removeForecastLine, setForecastValue, setHistoryValue, setSpendingCap, updateForecastLine } from '../lib/financialXRay'

const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1)
const plain = (value) => (value ? Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '')
const parse = (text) => {
  let raw = String(text || '').replace(/[^\d,.-]/g, '')
  if (raw.includes(',')) raw = raw.replace(/\./g, '').replace(',', '.')
  else if (/\.\d{3}$/.test(raw)) raw = raw.replace(/\./g, '')
  const value = Number(raw)
  return Number.isFinite(value) ? value : 0
}

// Campo de valor em reais: mostra "7.000", aceita "7000", "7.000,50", "R$ 7.000".
export function MoneyCell({ value, onChange, label }) {
  const [text, setText] = useState(plain(value))
  const [shown, setShown] = useState(value)
  if (shown !== value) { setShown(value); setText(plain(value)) }
  return (
    <span className="xray-money">
      <span aria-hidden>R$</span>
      <input inputMode="decimal" value={text} placeholder="0" aria-label={label}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => { const next = parse(text); setText(plain(next)); if (next !== Number(value || 0)) onChange(next) }}
        onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }} />
    </span>
  )
}

// Barra de salvar que aparece quando há alteração.
export function SaveBar({ dirty, saving, onSave, onUndo }) {
  if (!dirty) return null
  return (
    <div className="xray-savebar" role="status">
      <span>Você mudou valores. Eles só ficam guardados quando você salvar.</span>
      <button className="button secondary" onClick={onUndo} disabled={saving}>Desfazer</button>
      <button className="button" onClick={onSave} disabled={saving}>{saving ? 'Salvando…' : 'Salvar'}</button>
    </div>
  )
}

// Rascunho de edição. Enquanto não há edição, mostra sempre o dado mais novo do banco.
// Com edição em andamento, o rascunho não é apagado quando os dados recarregam (voltar à aba, etc.).
// Só depois de salvar com sucesso volta a seguir o banco; se der erro, as edições continuam na tela.
function useDraft(data, onSave) {
  const [edited, setEdited] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const draft = edited ?? data
  const dirty = edited !== null
  async function save() {
    setSaving(true); setError('')
    try { await onSave(draft); setEdited(null) } catch (cause) { setError(cause.message || 'Não foi possível salvar.') } finally { setSaving(false) }
  }
  return { draft, setDraft: setEdited, dirty, saving, error, save, undo: () => { setEdited(null); setError('') } }
}

function Column({ title, sign, total, rows }) {
  return (
    <div className="xray-why-col">
      <header><span>{sign} {title}</span><b>{money(total)}</b></header>
      {rows.length === 0 && <p className="xray-muted">Nada neste período.</p>}
      <ul>{rows.map((row) => <li key={row.label}><span>{row.label}</span><span className="num">{money(row.value)}</span></li>)}</ul>
    </div>
  )
}

// "De onde vem a falta": a conta do mês normal, item por item.
export function WhyBreakdown({ data, months, average, explained = null, note = '' }) {
  const computed = useMemo(() => (explained ? null : explainAverage(data, months)), [data, months, explained])
  const why = explained || computed
  const top = (rows, limit) => {
    const shown = rows.slice(0, limit)
    const rest = rows.slice(limit).reduce((total, row) => total + row.value, 0)
    return rest > 0 ? [...shown, { label: `Outros (${rows.length - limit})`, value: rest }] : shown
  }
  return (
    <div className="xray-why">
      <p className="xray-muted">{note || `${months.length > 1 ? 'Média de cada mês de set a nov, os únicos meses com as três contas.' : 'Total do mês escolhido.'} Cada valor é o que realmente passou pelos extratos.`}</p>
      <div className="xray-why-grid">
        <Column title="Entra" sign="+" total={average.revenue + average.family} rows={[...why.clients, ...(why.family ? [{ label: 'Ajuda da família', value: why.family }] : [])]} />
        <Column title="Paga: Mugô" sign="−" total={average.mugo} rows={why.mugo} />
        <Column title="Paga: casa" sign="−" total={average.personal} rows={top(why.house, 10)} />
        {average.partners > 0 && <Column title="Paga: Danilo" sign="−" total={average.partners} rows={why.partners.map((row) => ({ ...row, label: 'Pagamentos ao Danilo' }))} />}
      </div>
      <p className="xray-why-sum">
        {money(average.revenue + average.family)} − {money(average.mugo)} − {money(average.personal)}{average.partners > 0 ? ` − ${money(average.partners)}` : ''} = <b className={average.balance < 0 ? 'neg' : 'pos'}>{average.balance < 0 ? 'falta' : 'sobra'} {money(Math.abs(average.balance))}</b>
      </p>
    </div>
  )
}

// Previsão editável: entra, paga e sobra por mês.
export function ForecastEditor({ data, onSave, label }) {
  const { draft, setDraft, dirty, saving, error, save, undo } = useDraft(data, onSave)
  const forecast = draft.forecast
  const totals = forecastTotals(forecast)
  const months = forecast.months
  const cols = { gridTemplateColumns: `minmax(180px, 2fr) repeat(${months.length}, minmax(110px, 1fr)) 36px` }
  return (
    <div className="xray-stack">
      <section className="xray-card">
        <h2>Quanto entra, quanto paga e quanto sobra</h2>
        <div className="xray-months">
          {totals.map((row) => (
            <div key={row.month} className="xray-math">
              <span className="xray-month-name">{label(row.month)}</span>
              <span><small>Entra</small><b>{money(row.revenue)}</b></span>
              <span><small>Paga</small><b>− {money(row.mugo + row.personal)}</b></span>
              <span className="xray-math-result"><small>{row.balance < 0 ? 'Falta' : 'Sobra'}</small><b className={row.balance < 0 ? 'neg' : 'pos'}>{money(Math.abs(row.balance))}</b></span>
            </div>
          ))}
        </div>
      </section>

      <section className="xray-card">
        <header className="xray-card-head"><h2>Editar previsão</h2><span className="xray-muted">Clique num valor para mudar. Enter confirma.</span></header>
        <div className="xray-editor">
          <div className="xray-editor-row head" style={cols}><span />{months.map((month) => <span key={month} className="num">{label(month)}</span>)}<span /></div>
          {FORECAST_GROUPS.map(([key, title], groupIndex) => (
            <div key={key} className="xray-editor-group">
              <div className="xray-editor-row group" style={cols}>
                <b>{title}</b>
                {totals.map((row) => <b key={row.month} className="num">{money(key === 'revenue' ? row.revenue : key === 'mugoCosts' ? row.mugo : row.personal)}</b>)}
                <span />
              </div>
              {forecast[key].map((line, index) => (
                <div key={`${key}-${index}`} className="xray-editor-row" style={cols}>
                  {line.readOnly ? (
                    <>
                      <span className="xray-editor-name"><span title={line.assumption}>{line.name}</span></span>
                      {line.values.map((value, monthIndex) => <span key={months[monthIndex]} className="num">{money(value)}</span>)}
                      <span />
                    </>
                  ) : (<>
                  <span className="xray-editor-name">
                    <input value={line.name} aria-label="Nome da linha" onChange={(event) => setDraft(updateForecastLine(draft, key, index, { name: event.target.value }))} />
                    {isAssumption(line.assumption) && <em className="xray-tag warn" title={line.assumption}>suposição</em>}
                  </span>
                  {line.values.map((value, monthIndex) => (
                    <MoneyCell key={months[monthIndex]} value={value} label={`${line.name} em ${label(months[monthIndex])}`} onChange={(next) => setDraft(setForecastValue(draft, key, index, monthIndex, next))} />
                  ))}
                  <button className="xray-icon" title="Apagar linha" aria-label={`Apagar ${line.name}`} onClick={() => setDraft(removeForecastLine(draft, key, index))}><Trash2 size={15} /></button>
                  </>)}
                </div>
              ))}
              {key === 'revenue' && forecast.revenueLinked ? (
                <p className="xray-muted">Entradas vêm de Financeiro › Receitas. Cliente sem contrato (ex.: Wes): Nova parcela › Avulso. Para marcar recebido, use a aba Recebido e pago.</p>
              ) : <button className="xray-add" onClick={() => setDraft(addForecastLine(draft, key, groupIndex === 0 ? 'Novo cliente' : 'Novo gasto'))}><Plus size={14} /> {groupIndex === 0 ? 'Adicionar entrada' : 'Adicionar gasto'}</button>}
            </div>
          ))}
          <div className="xray-editor-row total" style={cols}>
            <b>Sobra ou falta</b>
            {totals.map((row) => <b key={row.month} className={`num ${row.balance < 0 ? 'neg' : 'pos'}`}>{money(row.balance)}</b>)}
            <span />
          </div>
        </div>
        {error && <p className="neg">{error}</p>}
      </section>
      <SaveBar dirty={dirty} saving={saving} onSave={save} onUndo={undo} />
    </div>
  )
}

// Histórico editável: escolhe o mês e corrige receita por cliente e gasto por item.
export function HistoryEditor({ data, onSave, label, month, onClose }) {
  const { draft, setDraft, dirty, saving, error, save, undo } = useDraft(data, onSave)
  const monthIndex = draft.months.indexOf(month)
  const sections = [
    ['revenue', 'Entrou (por cliente)', draft.revenueByClient.map((row, index) => ({ index, name: row.client, value: row.values[monthIndex] }))],
    ['expense', 'Mugô', draft.expensesByMonth.map((row, index) => ({ index, name: row.category, group: row.group, value: row.values[monthIndex] })).filter((row) => row.group === 'Mugo')],
    ['expense', 'Casa', draft.expensesByMonth.map((row, index) => ({ index, name: row.category, group: row.group, value: row.values[monthIndex] })).filter((row) => ['Pessoal', 'Dívidas', 'Cartão', 'A identificar'].includes(row.group))],
    ['expense', 'Família e sócios', draft.expensesByMonth.map((row, index) => ({ index, name: row.category, group: row.group, value: row.values[monthIndex] })).filter((row) => ['Sócios', 'Família'].includes(row.group))],
  ]
  return (
    <section className="xray-card">
      <header className="xray-card-head"><h2>Corrigir {label(month)}</h2><button className="link-button" onClick={onClose}>Fechar</button></header>
      <p className="xray-muted">Valores que vieram dos extratos. Mude só se algo estiver errado. Ajuda da família aparece negativa porque é dinheiro que entrou.</p>
      <div className="xray-history-edit">
        {sections.map(([kind, title, rows]) => (
          <div key={title}>
            <h3>{title}</h3>
            {rows.map((row) => (
              <label key={`${kind}-${row.index}`} className="xray-history-line">
                <span className="xray-history-name">{cap(row.name.replace(/^(Mugo|Dívida): ?/, ''))}</span>
                <MoneyCell value={row.value} label={`${row.name} em ${label(month)}`} onChange={(next) => setDraft(setHistoryValue(draft, kind, row.index, monthIndex, next))} />
              </label>
            ))}
          </div>
        ))}
      </div>
      {error && <p className="neg">{error}</p>}
      <SaveBar dirty={dirty} saving={saving} onSave={save} onUndo={undo} />
    </section>
  )
}

// Teto do mês: limite editável para os gastos que mais dá para cortar, com alerta quando passa.
export function SpendingCaps({ data, months, periodLabel, onSave }) {
  const { draft, setDraft, dirty, saving, error, save, undo } = useDraft(data, onSave)
  const rows = capStatus(draft, months)
  const over = rows.filter((row) => row.over)
  const extra = rows.reduce((total, row) => total + Math.max(row.gap, 0), 0)
  const planned = rows.every((row) => row.planned)
  return (
    <section className="xray-card xray-caps">
      <header className="xray-card-head">
        <h2>Teto do mês</h2>
        {rows.every((row) => row.limit <= 0)
          ? <span className="xray-caps-flag">Defina um teto em cada linha</span>
          : over.length > 0
          ? <span className="xray-caps-flag over"><AlertTriangle size={15} aria-hidden /> {over.length} {over.length === 1 ? 'passou' : 'passaram'} do teto</span>
          : <span className="xray-caps-flag ok"><CheckCircle2 size={15} aria-hidden /> Tudo dentro do teto</span>}
      </header>
      <p className="xray-muted">{planned ? `Comparando o teto com o previsto ${periodLabel}.` : `Comparando o teto com o gasto real ${periodLabel}.`} Mude o teto no campo da direita.</p>
      <ul className="xray-caps-list">
        {rows.map((row, index) => {
          const top = Math.max(row.spent, row.limit, 1)
          return (
            <li key={index} className={row.over ? 'over' : ''}>
              <span className="xray-caps-name">{row.name}{/SUPOSIÇÃO/i.test(row.assumption || '') && <em className="xray-tag warn" title={row.assumption}>teto sugerido</em>}</span>
              <span className="xray-caps-track" title={`Gasto ${money(row.spent)} · teto ${money(row.limit)}`}>
                <span className="xray-caps-fill" style={{ width: `${Math.max((row.spent / top) * 100, 1.5)}%` }} />
                {row.limit > 0 && <span className="xray-caps-mark" style={{ left: `${(row.limit / top) * 100}%` }} aria-hidden />}
              </span>
              <span className="xray-caps-status">
                <b>{money(row.spent)}</b>
                {row.limit <= 0 ? <small>sem teto</small> : row.over ? <small className="neg"><AlertTriangle size={12} aria-hidden /> {money(row.gap)} acima</small> : <small className="pos">cabem mais {money(-row.gap)}</small>}
              </span>
              <label className="xray-caps-limit"><span>Teto</span><MoneyCell value={row.limit} label={`Teto de ${row.name}`} onChange={(next) => setDraft(setSpendingCap(draft, index, { limit: next, assumption: '' }))} /></label>
            </li>
          )
        })}
      </ul>
      {extra > 0 && <p className="xray-caps-tip">Se ficarem dentro dos tetos, sobram <b>{money(extra)}</b> a mais por mês.</p>}
      {error && <p className="neg">{error}</p>}
      <SaveBar dirty={dirty} saving={saving} onSave={save} onUndo={undo} />
    </section>
  )
}
