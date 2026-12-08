import { CircleDollarSign } from 'lucide-react'
import { normalizeBrazilianPhone } from '../lib/whatsapp'
import { isoInSaoPaulo } from '../lib/operationalCalendar'
import './FinanceSimple.css'

const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dateBr = (value) => value ? new Date(`${String(value).slice(0, 10)}T12:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'sem data'
const samePhone = (a, b) => normalizeBrazilianPhone(a) && normalizeBrazilianPhone(a) === normalizeBrazilianPhone(b)

// Cobranças no layout simples do Financeiro: resumo no topo e lista compacta com ações em link.
export function CollectionsPanel({ collections, clients, conversations, canWrite, onCollect, onBatch }) {
  const today = isoInSaoPaulo().slice(0, 10)
  const isLate = (item) => item.status === 'overdue' || String(item.due_date) < today
  const late = collections.filter(isLate)
  const total = collections.reduce((sum, item) => sum + Number(item.amount || 0), 0)
  const lateTotal = late.reduce((sum, item) => sum + Number(item.amount || 0), 0)
  const next = collections.find((item) => !isLate(item))
  const nextClient = next && (clients.find((row) => row.id === next.client_id)?.company_name || next.clients?.company_name)

  return <div className="fs-page collections-panel">
    <section className="dashboard-panel fs-summary">
      <div><span>A receber</span><b>{money(total)}</b><small>{collections.length} parcela(s) em aberto</small></div>
      <div className={late.length ? 'bad' : 'good'}><span>Em atraso</span><b>{money(lateTotal)}</b><small>{late.length ? `${late.length} parcela(s) para cobrar` : 'nada atrasado'}</small></div>
      <div><span>Próximo vencimento</span><b>{next ? dateBr(next.due_date) : '—'}</b><small>{next ? `${nextClient || 'Cliente'} · ${money(next.amount)}` : 'nada previsto'}</small></div>
    </section>
    <section className="dashboard-panel fs-card">
      <header><div><h2><CircleDollarSign size={16} /> Cobranças</h2><p>Parcelas do CRM. O primeiro contato usa só o modelo aprovado do WhatsApp.</p></div>
        <button type="button" className="button secondary small whatsapp-batch-trigger" onClick={onBatch}>Envio em lote</button></header>
      {!collections.length && <p className="fs-empty">Nenhuma parcela pendente encontrada.</p>}
      <ul className="fs-list">{collections.map((item) => {
        const rowClient = clients.find((row) => row.id === item.client_id)
        const phone = rowClient?.billing_contact_phone || rowClient?.phone
        const known = conversations.some((conversation) => samePhone(conversation.phone, phone))
        const overdue = isLate(item)
        return <li key={item.id}>
          <span className="fs-main"><strong>{rowClient?.company_name || item.clients?.company_name || 'Cliente não informado'}</strong>
            <small><em className={`fs-tag ${overdue ? 'bad' : 'warn'}`}>{overdue ? 'atrasada' : 'a vencer'}</em><span>vence {dateBr(item.due_date)}</span>{!phone && <em className="fs-tag">sem número</em>}</small></span>
          <span className={`fs-value ${overdue ? 'negative' : ''}`}>{money(item.amount)}</span>
          <span className="fs-actions">
            <button type="button" className="link-button primary" onClick={() => onCollect(item)} disabled={!canWrite} title={!canWrite ? 'Seu perfil não pode enviar alertas.' : 'Revisar e enviar o template aprovado'}>Enviar alerta</button>
            <button type="button" className="link-button" onClick={() => onCollect(item)} disabled={!canWrite} title={!canWrite ? 'Seu perfil possui acesso somente para leitura.' : phone ? (known ? 'Abrir a conversa existente' : 'Localizar ou iniciar conversa') : 'Cadastrar número e continuar'}>{phone ? (known ? 'Abrir conversa' : 'Iniciar conversa') : 'Cadastrar número'}</button>
          </span>
        </li>
      })}</ul>
    </section>
  </div>
}
