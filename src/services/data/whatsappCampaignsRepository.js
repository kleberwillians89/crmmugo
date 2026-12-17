import { getSupabaseClient } from '../../lib/supabase/client.js'

const clean = value => String(value ?? '').trim()

function db() {
  const client = getSupabaseClient()
  if (!client) throw new Error('Sua sessão expirou. Entre novamente no CRM.')
  return client
}
const check = (result, message) => {
  if (result.error) {
    const missing = ['42P01', 'PGRST205'].includes(result.error.code)
    throw new Error(missing ? 'As tabelas de campanha ainda não existem no banco. Aplique a migração 202612170001_whatsapp_campanhas.sql.' : message)
  }
  return result.data
}

export { parseCampaignAudience, personalize } from '../whatsapp/campaignAudience.js'

export async function listCampaigns() {
  const campaigns = check(await db().from('whatsapp_campaigns').select('*').order('created_at', { ascending: false }).limit(50), 'Não foi possível carregar as campanhas.')
  if (!campaigns?.length) return []
  const recipients = check(await db().from('whatsapp_campaign_recipients').select('campaign_id,status').in('campaign_id', campaigns.map(item => item.id)).limit(20000), 'Não foi possível carregar os contatos das campanhas.')
  return campaigns.map(campaign => {
    const counts = { total: 0, pending: 0, sending: 0, sent: 0, failed: 0, skipped: 0 }
    for (const row of recipients || []) if (row.campaign_id === campaign.id) { counts.total += 1; counts[row.status] = (counts[row.status] || 0) + 1 }
    return { ...campaign, counts }
  })
}

export async function createCampaign({ name, templateName, language, variableValues, fallbackName, recipients }) {
  if (!clean(name)) throw new Error('Dê um nome para a campanha.')
  if (!recipients?.length) throw new Error('Adicione pelo menos um contato válido.')
  const campaign = check(await db().from('whatsapp_campaigns').insert({
    name: clean(name).slice(0, 160), template_name: templateName, template_language: language || 'pt_BR',
    variable_values: { ...variableValues, __fallback_name: clean(fallbackName) }, consent_confirmed: true,
  }).select('*').single(), 'Não foi possível criar a campanha.')
  for (let index = 0; index < recipients.length; index += 500) {
    check(await db().from('whatsapp_campaign_recipients').insert(recipients.slice(index, index + 500).map(item => ({ campaign_id: campaign.id, organization_id: campaign.organization_id, phone: item.phone, name: item.name || null }))), 'A campanha foi criada, mas nem todos os contatos foram salvos.')
  }
  return campaign
}

export async function listCampaignRecipients(campaignId) {
  return check(await db().from('whatsapp_campaign_recipients').select('*').eq('campaign_id', campaignId).order('created_at').limit(20000), 'Não foi possível carregar os contatos da campanha.') || []
}

export async function updateCampaign(id, changes) {
  return check(await db().from('whatsapp_campaigns').update({ ...changes, updated_at: new Date().toISOString() }).eq('id', id).select('*').single(), 'Não foi possível atualizar a campanha.')
}

export async function updateCampaignRecipient(id, changes) {
  check(await db().from('whatsapp_campaign_recipients').update({ ...changes, updated_at: new Date().toISOString() }).eq('id', id), 'Não foi possível registrar o envio.')
}

export async function listMarketingOptOuts() {
  const result = await db().rpc('whatsapp_marketing_opt_outs')
  return new Set(check(result, 'Não foi possível consultar quem pediu para sair.')?.map(row => clean(row.wa_id)) || [])
}

// Entregue/lido vem do histórico canônico (atualizado pelo webhook de status da Meta).
export async function campaignDeliveryStatuses(providerMessageIds) {
  const ids = providerMessageIds.filter(Boolean)
  const statuses = new Map()
  for (let index = 0; index < ids.length; index += 200) {
    const rows = check(await db().from('whatsapp_messages').select('provider_message_id,status').in('provider_message_id', ids.slice(index, index + 200)), 'Não foi possível consultar as entregas.')
    for (const row of rows || []) statuses.set(row.provider_message_id, row.status)
  }
  return statuses
}
