import { useMemo, useRef, useState } from 'react'
import { FileUp } from 'lucide-react'
import { FeedbackMessage } from './FeedbackMessage'
import { categorize, categoryOptions, markKnown, mergeStatement, parseStatementLines } from '../lib/bankStatement'
import { saveXRay } from '../services/data/financialXRayRepository'

const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 })
const dayBr = (date) => `${date.slice(8, 10)}/${date.slice(5, 7)}`
const GROUP_LABELS = { Receita: 'Entrada de cliente', Mugo: 'Mugô', Pessoal: 'Casa', Dívidas: 'Dívidas', Cartão: 'Cartão', Sócios: 'Sócios', Família: 'Família', Interno: 'Não conta (entre contas de vocês)', Neutro: 'Não conta (investimento, estorno)', 'A identificar': 'A identificar', Ignorar: 'Ignorar' }

export function FinancialStatementImport({ data, onSaved }) {
  const input = useRef(null)
  const [state, setState] = useState({ status: 'idle', items: [], file: '', error: '' })
  const [onlyReview, setOnlyReview] = useState(true)
  const options = useMemo(() => {
    const groups = new Map()
    for (const [group, category] of categoryOptions(data)) {
      if (!groups.has(group)) groups.set(group, [])
      groups.get(group).push(category)
    }
    return [...groups.entries()]
  }, [data])

  async function onFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!data.knownKeys?.length) {
      setState({ status: 'idle', items: [], file: '', error: 'Este Raio-X ainda não tem a lista de lançamentos já somados, então o sistema não teria como evitar duplicar. Rode o SQL novo do Raio-X no Supabase e tente de novo.' })
      return
    }
    setState({ status: 'reading', items: [], file: file.name, error: '' })
    try {
      const { pdfLines } = await import('../lib/pdfText')
      const parsed = parseStatementLines(await pdfLines(file))
      if (!parsed.length) throw new Error('Não achei lançamentos neste PDF. Por enquanto a leitura funciona com extratos do Nubank (conta PF e PJ).')
      const items = markKnown(data, parsed).map((item, id) => ({ ...item, id, ...categorize(item, data.rules) }))
      setOnlyReview(items.some((item) => !item.how && !item.known))
      setState({ status: 'review', items, file: file.name, error: '' })
    } catch (cause) { setState({ status: 'idle', items: [], file: '', error: cause.message }) }
  }

  function choose(id, value) {
    const [group, category] = value.split('||')
    setState((current) => ({ ...current, items: current.items.map((item) => (item.id === id ? { ...item, group, category, how: 'você' } : item)) }))
  }

  async function save() {
    setState((current) => ({ ...current, status: 'saving' }))
    try {
      const result = mergeStatement(data, state.items, { fileName: state.file })
      await saveXRay(result.data)
      setState({ status: 'idle', items: [], file: '', error: '' })
      onSaved(result.data, `${result.added} lançamentos somados ao Raio-X. ${result.skipped ? `${result.skipped} já estavam lá. ` : ''}${result.ignored ? `${result.ignored} não contam (entre contas ou investimento).` : ''}`)
    } catch (cause) { setState((current) => ({ ...current, status: 'review', error: cause.message })) }
  }

  const fresh = state.items.filter((item) => !item.known)
  const toReview = fresh.filter((item) => !item.how)
  const shown = (onlyReview ? toReview : state.items)
  const dates = state.items.map((item) => item.date).sort()

  return (
    <div className="xray-stack">
      <section className="xray-card">
        <h2>Enviar extrato do banco</h2>
        <p className="xray-muted">Envie o PDF do extrato do Nubank (conta PF ou PJ). O sistema lê cada lançamento, sugere a categoria com as mesmas regras do Raio-X e você confere antes de somar. O PDF é lido aqui no navegador e não é guardado.</p>
        <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={onFile} />
        <button className="xray-drop" onClick={() => input.current?.click()} disabled={state.status === 'reading' || state.status === 'saving'}>
          <FileUp size={22} aria-hidden />
          <b>{state.status === 'reading' ? `Lendo ${state.file}…` : 'Escolher PDF do extrato'}</b>
          <span className="xray-muted">Lançamentos que já estão no Raio-X são pulados automaticamente.</span>
        </button>
        {state.error && <FeedbackMessage type="error">{state.error}</FeedbackMessage>}
      </section>

      {(state.status === 'review' || state.status === 'saving') && (
        <section className="xray-card">
          <header className="xray-card-head">
            <h2>{state.file}</h2>
            <span className="xray-muted">{dayBr(dates[0])} a {dayBr(dates.at(-1))}</span>
          </header>
          <div className="xray-months">
            <div><span className="xray-muted">Novos</span><b>{fresh.length}</b></div>
            <div><span className="xray-muted">Reconhecidos</span><b className="pos">{fresh.length - toReview.length}</b></div>
            <div><span className="xray-muted">Para você conferir</span><b className={toReview.length ? 'neg' : ''}>{toReview.length}</b></div>
            <div><span className="xray-muted">Já estavam no Raio-X</span><b>{state.items.length - fresh.length}</b></div>
          </div>
          {!fresh.length && <FeedbackMessage type="success">Este extrato já está todo no Raio-X. Nada novo para somar.</FeedbackMessage>}
          <label className="xray-check"><input type="checkbox" checked={onlyReview} onChange={(event) => setOnlyReview(event.target.checked)} /> Mostrar só os que precisam de conferência</label>
          <div className="xray-review">
            {shown.length === 0 && <p className="xray-muted">Nada para conferir. Pode somar.</p>}
            {shown.map((item) => (
              <div key={item.id} className={`xray-review-row ${item.known ? 'known' : !item.how ? 'pending' : ''}`}>
                <span className="xray-muted">{dayBr(item.date)}</span>
                <span className="xray-review-name"><b>{item.name || item.type}</b><small className="xray-muted">{item.type}{item.known ? ' · já está no Raio-X' : ''}</small></span>
                <span className={`num ${item.amount < 0 ? '' : 'pos'}`}>{item.amount > 0 ? '+' : ''}{money(item.amount)}</span>
                <select value={`${item.group}||${item.category}`} disabled={item.known} onChange={(event) => choose(item.id, event.target.value)} aria-label={`Categoria de ${item.name}`}>
                  {!options.some(([group, list]) => group === item.group && list.includes(item.category)) && <option value={`${item.group}||${item.category}`}>{item.group === 'Receita' ? `Cliente novo: ${item.category}` : item.category}</option>}
                  {options.map(([group, list]) => (
                    <optgroup key={group} label={GROUP_LABELS[group] || group}>
                      {list.map((category) => <option key={category} value={`${group}||${category}`}>{category.replace(/^(Mugo|Dívida|Sócio Danilo): ?/, '')}</option>)}
                    </optgroup>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <footer className="xray-review-actions">
            <button className="button secondary" onClick={() => setState({ status: 'idle', items: [], file: '', error: '' })}>Cancelar</button>
            <button className="button" onClick={save} disabled={state.status === 'saving' || !fresh.length}>{state.status === 'saving' ? 'Salvando…' : `Somar ${fresh.length} lançamentos ao Raio-X`}</button>
          </footer>
        </section>
      )}
    </div>
  )
}
