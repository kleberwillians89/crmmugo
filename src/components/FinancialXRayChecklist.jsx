import { useState } from 'react'
import { Check } from 'lucide-react'
import { monthChecklist, setForecastDone } from '../lib/financialXRayChecklist'
import './FinancialXRayChecklist.css'

const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const currentMonth = () => new Date().toISOString().slice(0, 7)

function Progress({ title, done, total, verb }) {
  const pct = total > 0 ? Math.min((done / total) * 100, 100) : 0
  return (
    <div className="xray-check-progress">
      <span>{title}</span>
      <b>{money(done)} <small>de {money(total)}</small></b>
      <span className="xray-check-bar" aria-hidden><span style={{ width: `${pct}%` }} /></span>
      <small className="xray-muted">{total - done > 0 ? `Falta ${verb} ${money(total - done)}` : 'Tudo certo'}</small>
    </div>
  )
}

function CheckList({ title, items, doneText, onToggle, busy }) {
  return (
    <section className="xray-card">
      <header className="xray-card-head"><h2>{title}</h2><span className="xray-muted">{items.filter((item) => item.done).length} de {items.length}</span></header>
      <ul className="xray-check-list">
        {items.map((item) => (
          <li key={`${item.key}-${item.index}`} className={item.done ? 'done' : ''}>
            <button type="button" role="checkbox" aria-checked={item.done} disabled={busy} className="xray-check-box"
              aria-label={`${item.name}: ${item.done ? `${doneText}, desmarcar` : `marcar como ${doneText}`}`} onClick={() => onToggle(item)}>
              {item.done && <Check size={16} aria-hidden />}
            </button>
            <span className="xray-check-name">{item.name}{item.group && <em className="xray-tag">{item.group}</em>}</span>
            <span className="xray-check-state">{item.done ? doneText : ''}</span>
            <b className="num">{money(item.value)}</b>
          </li>
        ))}
      </ul>
    </section>
  )
}

// Recebido e pago: o que já entrou e o que já foi pago em cada mês da previsão.
export function FinancialXRayChecklist({ data, label, onSave, onReceive }) {
  const months = data.forecast.months
  const [month, setMonth] = useState(months.includes(currentMonth()) ? currentMonth() : months[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const list = monthChecklist(data.forecast, month)
  if (!list) return null

  async function toggle(item) {
    // Entradas vêm de Receitas: marcar aqui registra o recebimento lá (mesmo dado nas duas telas).
    if (item.side === 'receive' && data.forecast?.revenueLinked) {
      if (item.done) { setError('Para desfazer um recebimento, abra Financeiro › Receitas.'); return }
      const receipts = data.forecast[item.key]?.[item.index]?.receipts?.[list.monthIndex] || []
      if (!receipts.length || !onReceive) { setError('Essa entrada está no Caixa Freela: marque lá.'); return }
      setBusy(true); setError('')
      try { await onReceive(receipts, item.name) } catch (cause) { setError(cause.message || 'Não foi possível registrar o recebimento.') } finally { setBusy(false) }
      return
    }
    setBusy(true); setError('')
    try { await onSave(setForecastDone(data, item.key, item.index, list.monthIndex, !item.done), item.done ? `${item.name}: desmarcado.` : `${item.name}: marcado como ${item.side === 'receive' ? 'recebido' : 'pago'}.`) }
    catch (cause) { setError(cause.message || 'Não foi possível salvar.') }
    finally { setBusy(false) }
  }

  return (
    <div className="xray-stack">
      <section className="xray-card">
        <header className="xray-card-head">
          <h2>Recebido e pago</h2>
          <div className="xray-check-months" role="tablist" aria-label="Mês">
            {months.map((value) => <button key={value} role="tab" aria-selected={value === month} className={value === month ? 'active' : ''} onClick={() => setMonth(value)}>{label(value)}</button>)}
          </div>
        </header>
        <p className="xray-muted">Marque cada entrada quando o dinheiro cair e cada conta quando for paga. Os valores vêm da aba Próximos 3 meses.</p>
        <div className="xray-check-summary">
          <Progress title="Recebido" done={list.received} total={list.toReceive} verb="receber" />
          <Progress title="Pago" done={list.paid} total={list.toPay} verb="pagar" />
          <div className="xray-check-progress">
            <span>Em caixa agora</span>
            <b className={list.cash < 0 ? 'neg' : 'pos'}>{list.cash < 0 ? '−' : ''}{money(Math.abs(list.cash))}</b>
            <small className="xray-muted">recebido menos pago</small>
          </div>
        </div>
        {error && <p className="neg">{error}</p>}
      </section>
      <CheckList title="A receber" items={list.receive} doneText="recebido" onToggle={toggle} busy={busy} />
      <CheckList title="A pagar" items={list.pay} doneText="pago" onToggle={toggle} busy={busy} />
    </div>
  )
}
