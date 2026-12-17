import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Megaphone, Pause, Play, Plus, RefreshCw, Upload } from 'lucide-react'
import { FeedbackMessage } from './FeedbackMessage'
import { sendTemplateMessage } from '../services/data/whatsappRepository'
import { loadStoredTemplateStatuses } from '../services/whatsapp/templateCatalog'
import { buildTemplateComponents, describeTemplateFields } from '../services/whatsapp/templateParameters'
import { formatPhoneForDisplay } from '../services/whatsapp/phoneNormalization'
import {
  campaignDeliveryStatuses, createCampaign, listCampaignRecipients, listCampaigns, listMarketingOptOuts,
  parseCampaignAudience, personalize, updateCampaign, updateCampaignRecipient,
} from '../services/data/whatsappCampaignsRepository'

// Intervalo entre envios. A Meta limita quantas conversas novas o número abre por dia e derruba a
// qualidade se muita gente bloquear: ir devagar protege o número que também faz o atendimento.
const SEND_INTERVAL_MS = 1500
const STATUS_LABELS = { draft: 'Rascunho', sending: 'Enviando', paused: 'Pausada', done: 'Concluída', cancelled: 'Cancelada' }
const RECIPIENT_LABELS = { pending: 'Na fila', sending: 'Enviando', sent: 'Enviada', failed: 'Falhou', skipped: 'Pulada' }
const DELIVERY_LABELS = { accepted: 'Enviada', sent: 'Enviada', delivered: 'Entregue', read: 'Lida', failed: 'Falhou' }
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const dateTime = value => value ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : '—'

function previewBody(template, fields, values) {
  let body = template?.preview || ''
  for (const field of fields.filter(item => item.component === 'body' && item.variable)) {
    body = body.replace(new RegExp(`\\{\\{\\s*${String(field.variable).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\}\\}`, 'g'), values[field.key] || `{{${field.variable}}}`)
  }
  return body
}
const personalizedValues = (values, recipient, fallbackName) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, personalize(value, recipient, fallbackName)]))

export function WhatsAppCampaignPanel({ canWrite = false }) {
  const [campaigns, setCampaigns] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [feedback, setFeedback] = useState('')
  const [view, setView] = useState('list'), [current, setCurrent] = useState(null)
  // Sem setState síncrono aqui: o efeito só dispara a busca; o "carregando" inicial já vem do useState.
  const load = useCallback(() => listCampaigns()
    .then(rows => { setCampaigns(rows); setError('') })
    .catch(cause => setError(cause.message))
    .finally(() => setLoading(false)), [])
  const refresh = () => { setLoading(true); return load() }
  useEffect(() => { load() }, [load])

  if (view === 'new') return <CampaignForm onCancel={() => setView('list')} onCreated={campaign => { setFeedback('Campanha criada. Confira a lista e inicie o envio.'); setCurrent(campaign); setView('detail'); refresh() }}/>
  if (view === 'detail' && current) return <CampaignDetail campaign={current} canWrite={canWrite} onBack={() => { setView('list'); refresh() }}/>

  return <section className="whatsapp-campaigns">
    <header className="campaigns-header">
      <div><span>WhatsApp oficial</span><h2>Campanhas</h2><p>Envie um modelo aprovado para uma lista de pessoas que aceitaram receber mensagens da Mugô. Quem responder cai na Caixa de entrada; quem mandar SAIR não recebe mais.</p></div>
      <div><button className="button secondary" onClick={refresh} disabled={loading}><RefreshCw size={14}/>Atualizar</button>{canWrite && <button className="button" onClick={() => setView('new')}><Plus size={14}/>Nova campanha</button>}</div>
    </header>
    {error && <FeedbackMessage type="error">{error}</FeedbackMessage>}
    {feedback && <FeedbackMessage type="success">{feedback}</FeedbackMessage>}
    {loading ? <div className="whatsapp-empty">Carregando campanhas…</div> : campaigns.length ? <div className="campaign-list">{campaigns.map(item => <button key={item.id} className="campaign-card" onClick={() => { setCurrent(item); setView('detail') }}>
      <span className={`campaign-status ${item.status}`}>{STATUS_LABELS[item.status] || item.status}</span>
      <strong>{item.name}</strong><small>Modelo {item.template_name} · criada {dateTime(item.created_at)}</small>
      <span className="campaign-progress"><i style={{ width: `${item.counts.total ? Math.round(((item.counts.sent + item.counts.failed + item.counts.skipped) / item.counts.total) * 100) : 0}%` }}/></span>
      <small>{item.counts.sent} enviadas · {item.counts.failed} falharam · {item.counts.skipped} puladas · {item.counts.pending} na fila</small>
    </button>)}</div> : <div className="whatsapp-empty"><Megaphone/><p>Nenhuma campanha ainda.</p></div>}
  </section>
}

function CampaignForm({ onCancel, onCreated }) {
  const [templates, setTemplates] = useState([]), [templateKey, setTemplateKey] = useState(''), [name, setName] = useState('')
  const [values, setValues] = useState({}), [fallbackName, setFallbackName] = useState(''), [audienceText, setAudienceText] = useState('')
  const [consent, setConsent] = useState(false), [saving, setSaving] = useState(false), [error, setError] = useState('')
  useEffect(() => { loadStoredTemplateStatuses().then(result => setTemplates(result.templates.filter(item => item.status === 'APPROVED' && item.is_active !== false))).catch(cause => setError(cause.message)) }, [])
  const template = templates.find(item => `${item.name}:${item.language}` === templateKey)
  const fields = useMemo(() => template ? describeTemplateFields(template) : [], [template])
  const audience = useMemo(() => parseCampaignAudience(audienceText), [audienceText])
  const sample = audience.valid[0] || { name: 'Maria' }
  const notMarketing = template && String(template.category || '').toUpperCase() !== 'MARKETING'

  async function readFile(event) {
    const file = event.target.files?.[0]
    const content = file ? await file.text() : ''
    if (content) setAudienceText(current => `${current ? `${current}\n` : ''}${content}`)
    event.target.value = ''
  }
  async function submit(event) {
    event.preventDefault()
    if (!template) { setError('Escolha um modelo aprovado.'); return }
    const missing = fields.filter(field => field.required && !String(values[field.key] || '').trim())
    if (missing.length) { setError('Preencha todas as variáveis do modelo.'); return }
    if (!consent) { setError('Confirme que essas pessoas aceitaram receber mensagens da Mugô.'); return }
    setSaving(true); setError('')
    try { onCreated(await createCampaign({ name, templateName: template.name, language: template.language, variableValues: values, fallbackName, recipients: audience.valid })) }
    catch (cause) { setError(cause.message) } finally { setSaving(false) }
  }

  return <form className="whatsapp-campaigns campaign-form" onSubmit={submit}>
    <header className="campaigns-header"><div><button type="button" className="campaign-back" onClick={onCancel}><ArrowLeft size={14}/>Campanhas</button><h2>Nova campanha</h2></div></header>
    {error && <FeedbackMessage type="error">{error}</FeedbackMessage>}
    <label>Nome da campanha<input value={name} onChange={event => setName(event.target.value)} placeholder="Ex.: Lançamento dezembro" maxLength={160} required/></label>
    <label>Modelo aprovado na Meta<select value={templateKey} onChange={event => { setTemplateKey(event.target.value); setValues({}) }} required>
      <option value="">Escolha um modelo</option>{templates.map(item => <option key={`${item.name}:${item.language}`} value={`${item.name}:${item.language}`}>{item.display} · {item.category || 'sem categoria'}</option>)}
    </select></label>
    {!templates.length && <FeedbackMessage type="warning">Nenhum modelo aprovado encontrado. Crie um modelo da categoria Marketing no Gerenciador do WhatsApp e sincronize em Templates.</FeedbackMessage>}
    {notMarketing && <FeedbackMessage type="warning">Este modelo é da categoria {template.category || 'desconhecida'}. Para campanha, use um modelo de Marketing — a Meta pode bloquear ou reclassificar modelos usados fora da finalidade.</FeedbackMessage>}
    {fields.length > 0 && <fieldset className="campaign-variables"><legend>Variáveis do modelo</legend><p>Use <code>{'{{nome}}'}</code> para colocar o primeiro nome de cada pessoa.</p>
      {fields.map(field => <label key={field.key}>{field.label || field.snippet || field.key}<input value={values[field.key] || ''} onChange={event => setValues(currentValues => ({ ...currentValues, [field.key]: event.target.value }))} placeholder={field.placeholder || (field.component === 'body' ? '{{nome}}' : '')}/></label>)}
      <label>Se a pessoa não tiver nome, usar<input value={fallbackName} onChange={event => setFallbackName(event.target.value)} placeholder="Ex.: tudo bem (deixe vazio para não usar nada)"/></label>
    </fieldset>}
    <label>Contatos<textarea rows={8} value={audienceText} onChange={event => setAudienceText(event.target.value)} placeholder={'Um por linha: nome;telefone\nMaria Silva;11 99999-1234\n21988887777'}/></label>
    <div className="campaign-audience-tools"><label className="button secondary campaign-upload"><Upload size={14}/>Importar CSV<input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={readFile} hidden/></label><span>{audience.valid.length} contatos válidos{audience.invalid.length ? ` · ${audience.invalid.length} linhas ignoradas` : ''}</span></div>
    {audience.invalid.length > 0 && <small className="campaign-invalid">Ignoradas: {audience.invalid.slice(0, 5).join(' | ')}{audience.invalid.length > 5 ? '…' : ''}</small>}
    {template && <div className="campaign-preview"><span>Prévia para {sample.name || 'contato sem nome'}</span><p>{previewBody(template, fields, personalizedValues(values, sample, fallbackName))}</p></div>}
    <label className="campaign-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)}/>Essas pessoas aceitaram receber mensagens da Mugô pelo WhatsApp. Lista comprada ou sem permissão leva a bloqueios e pode derrubar o número.</label>
    <footer><button type="button" className="button secondary" onClick={onCancel}>Cancelar</button><button className="button" disabled={saving || !audience.valid.length}>{saving ? 'Salvando…' : `Criar campanha com ${audience.valid.length} contatos`}</button></footer>
  </form>
}

function CampaignDetail({ campaign: initial, canWrite, onBack }) {
  const [campaign, setCampaign] = useState(initial), [recipients, setRecipients] = useState([]), [deliveries, setDeliveries] = useState(new Map())
  const [template, setTemplate] = useState(null), [running, setRunning] = useState(false), [error, setError] = useState(''), [loading, setLoading] = useState(true)
  const stopRef = useRef(false)
  const fetchRecipients = useCallback(() => listCampaignRecipients(initial.id)
    .then(async rows => { setRecipients(rows); setDeliveries(await campaignDeliveryStatuses(rows.map(row => row.provider_message_id))); setError('') })
    .catch(cause => setError(cause.message))
    .finally(() => setLoading(false)), [initial.id])
  const reload = () => { setLoading(true); return fetchRecipients() }
  useEffect(() => { fetchRecipients() }, [fetchRecipients])
  useEffect(() => { loadStoredTemplateStatuses().then(result => setTemplate(result.templates.find(item => item.name === initial.template_name && item.language === initial.template_language) || null)).catch(() => null) }, [initial])
  useEffect(() => () => { stopRef.current = true }, [])

  const counts = recipients.reduce((total, row) => ({ ...total, [row.status]: (total[row.status] || 0) + 1 }), {})
  const delivered = recipients.filter(row => ['delivered', 'read'].includes(deliveries.get(row.provider_message_id))).length
  const read = recipients.filter(row => deliveries.get(row.provider_message_id) === 'read').length
  const pending = recipients.filter(row => row.status === 'pending' || row.status === 'sending')

  async function start() {
    if (!template) { setError('O modelo desta campanha não está mais aprovado. Sincronize os Templates.'); return }
    if (!window.confirm(`Enviar o modelo "${campaign.template_name}" para ${pending.length} contatos agora? Mantenha esta tela aberta até terminar.`)) return
    stopRef.current = false; setRunning(true); setError('')
    try {
      setCampaign(await updateCampaign(campaign.id, { status: 'sending', started_at: campaign.started_at || new Date().toISOString() }))
      const optOuts = await listMarketingOptOuts()
      const fields = describeTemplateFields(template)
      const { __fallback_name: fallbackName = '', ...values } = campaign.variable_values || {}
      for (const recipient of pending) {
        if (stopRef.current) break
        const mark = changes => { setRecipients(rows => rows.map(row => row.id === recipient.id ? { ...row, ...changes } : row)); return updateCampaignRecipient(recipient.id, changes) }
        if (optOuts.has(recipient.phone)) { await mark({ status: 'skipped', error_message: 'Pediu para sair das campanhas.' }); continue }
        await mark({ status: 'sending', error_message: null })
        try {
          const result = await sendTemplateMessage({
            recipient: `+${recipient.phone}`, template_name: template.name, language: template.language,
            components: buildTemplateComponents(fields, personalizedValues(values, recipient, fallbackName)),
            idempotency_key: `camp_${campaign.id}_${recipient.phone}`, contract_mode: 'minimal',
          })
          await mark({ status: 'sent', provider_message_id: result?.provider_message_id || result?.message_id || null, sent_at: new Date().toISOString() })
        } catch (cause) {
          await mark({ status: 'failed', error_message: String(cause.message || 'Falha no envio.').slice(0, 500) })
          // Número sem permissão, modelo pausado ou limite diário: parar evita queimar a lista inteira.
          if (['TEMPLATE_NOT_APPROVED', 'META_RATE_LIMIT', 'AUTH_SESSION_MISSING', 'AUTH_BLOCKED', 'FORBIDDEN'].includes(cause.code)) { setError(`${cause.message} — envio pausado.`); stopRef.current = true }
        }
        await wait(SEND_INTERVAL_MS)
      }
      const finished = !stopRef.current
      setCampaign(await updateCampaign(campaign.id, finished ? { status: 'done', finished_at: new Date().toISOString() } : { status: 'paused' }))
    } catch (cause) { setError(cause.message) } finally { setRunning(false); reload() }
  }

  async function retryFailed() {
    try {
      for (const row of recipients.filter(item => item.status === 'failed')) await updateCampaignRecipient(row.id, { status: 'pending', error_message: null })
      await reload()
    } catch (cause) { setError(cause.message) }
  }

  return <section className="whatsapp-campaigns campaign-detail">
    <header className="campaigns-header">
      <div><button type="button" className="campaign-back" onClick={onBack} disabled={running}><ArrowLeft size={14}/>Campanhas</button><h2>{campaign.name}</h2><p>Modelo {campaign.template_name} · {STATUS_LABELS[campaign.status] || campaign.status}</p></div>
      <div>{canWrite && (running
        ? <button className="button secondary" onClick={() => { stopRef.current = true }}><Pause size={14}/>Pausar</button>
        : <>{pending.length > 0 && <button className="button" onClick={start}><Play size={14}/>{campaign.status === 'draft' ? 'Iniciar envio' : 'Continuar envio'}</button>}{(counts.failed || 0) > 0 && <button className="button secondary" onClick={retryFailed}>Tentar falhas de novo</button>}</>)}
        <button className="button secondary" onClick={reload} disabled={loading || running}><RefreshCw size={14}/>Atualizar</button></div>
    </header>
    {error && <FeedbackMessage type="error">{error}</FeedbackMessage>}
    {running && <FeedbackMessage type="warning">Enviando com intervalo de {SEND_INTERVAL_MS / 1000}s entre mensagens. Mantenha esta tela aberta; se fechar, é só voltar e tocar em Continuar — ninguém recebe duas vezes.</FeedbackMessage>}
    <div className="template-metrics campaign-metrics">{[['Contatos', recipients.length], ['Enviadas', counts.sent || 0], ['Entregues', delivered], ['Lidas', read], ['Falharam', counts.failed || 0], ['Puladas', counts.skipped || 0]].map(([label, value]) => <article key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
    {loading && !recipients.length ? <div className="whatsapp-empty">Carregando contatos…</div> : <div className="whatsapp-table campaign-recipients">{recipients.map(row => <article key={row.id}>
      <div><strong>{row.name || 'Sem nome'}</strong><small>{formatPhoneForDisplay(row.phone)}</small></div>
      <span className={`campaign-recipient-status ${row.status}`}>{row.status === 'sent' ? DELIVERY_LABELS[deliveries.get(row.provider_message_id)] || 'Enviada' : RECIPIENT_LABELS[row.status] || row.status}</span>
      {row.error_message && <small className="campaign-recipient-error">{row.error_message}</small>}
    </article>)}</div>}
  </section>
}
