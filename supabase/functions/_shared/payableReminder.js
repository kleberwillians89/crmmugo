import { normalizePhoneForWhatsApp } from './internalCommandCore.js'
import { todayInSaoPaulo } from './teamDailyBriefCore.js'

const templateName = 'mugo_contas_a_pagar_hoje'
const language = 'pt_BR'
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const value = async query => {
  const result = await query
  if (result.error) throw result.error
  return result.data
}

export async function sendPayableReminders({ admin, token, graphVersion, now = new Date() }) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(now))
  if (hour < 8) return 0
  const today = todayInSaoPaulo(now)
  const subscribers = await value(admin.from('payable_reminder_subscriptions').select('*'))
  let sent = 0
  for (const subscriber of subscribers) {
    try {
      const { organization_id: org, team_member_id: memberId, conversation_id: conversationId } = subscriber
      const member = await value(admin.from('team_members').select('auth_profile_id,phone').eq('id', memberId).eq('organization_id', org).eq('active', true).maybeSingle())
      if (!member?.auth_profile_id) continue
      const profile = await value(admin.from('profiles').select('id').eq('id', member.auth_profile_id).eq('organization_id', org).eq('active', true).eq('role', 'admin').maybeSingle())
      if (!profile) continue
      const conversation = await value(admin.from('whatsapp_conversations').select('id,connection_id,wa_id,last_inbound_at').eq('id', conversationId).eq('organization_id', org).maybeSingle())
      if (!conversation || conversation.wa_id !== normalizePhoneForWhatsApp(member.phone)) continue
      const connection = await value(admin.from('whatsapp_connections').select('id,waba_id,phone_number_id').eq('id', conversation.connection_id).eq('organization_id', org).in('status', ['active','degraded']).maybeSingle())
      if (!connection) continue
      const idempotencyKey = `payables-due:${memberId}:${today}`
      const existing = await value(admin.from('whatsapp_messages').select('id').eq('connection_id', connection.id).eq('idempotency_key', idempotencyKey).maybeSingle())
      if (existing) continue
      const windowOpen = conversation.last_inbound_at && now.getTime() - new Date(conversation.last_inbound_at).getTime() < 24 * 60 * 60 * 1000
      if (!windowOpen) {
        const approved = await value(admin.from('whatsapp_message_templates').select('id').eq('organization_id', org).eq('waba_id', connection.waba_id).eq('name', templateName).eq('language', language).eq('status', 'APPROVED').eq('is_active', true).maybeSingle())
        if (!approved) continue
      }
      const installments = await value(admin.from('expense_installments').select('amount,paid_amount,confirmed_for_payment_at,expenses!inner(name,launch_type,financial_scope)').eq('organization_id', org).eq('due_date', today).in('status', ['pending','partial','overdue']).is('expenses.deleted_at', null))
      const rows = installments.filter(row => row.expenses.launch_type !== 'planned' || row.confirmed_for_payment_at)
        .map(row => ({ name: row.expenses.name, balance: Math.max(0, Number(row.amount) - Number(row.paid_amount)) }))
        .filter(row => row.balance > 0)
      if (!rows.length) continue
      const date = today.split('-').reverse().join('/')
      const total = brl.format(rows.reduce((sum, row) => sum + row.balance, 0))
      const summary = `Você tem ${rows.length} conta(s) com vencimento em ${date}. Total em aberto: ${total}.`
      const instruction = 'Responda “O que preciso pagar hoje?” para consultar a lista completa.'
      const lines = rows.map(row => `• ${String(row.name).slice(0, 120)} — ${brl.format(row.balance)}`)
      const text = windowOpen ? `${summary}\n${lines.join('\n').slice(0, 3700)}\n${instruction}` : `${summary}\n${instruction}`
      const components = [{ type:'body', parameters:[date, String(rows.length), total].map(text => ({ type:'text', text })) }]
      const reservation = await admin.from('whatsapp_messages').insert({
        organization_id:org, connection_id:connection.id, conversation_id:conversation.id, team_member_id:memberId,
        idempotency_key:idempotencyKey, direction:'out', status:'queued', text_content:text,
        message_type:windowOpen ? 'text' : 'template',
        ...(windowOpen ? {} : { template_name:templateName, template_language:language, template_components:components }),
      }).select('id').single()
      if (reservation.error?.code === '23505') continue
      if (reservation.error) throw reservation.error
      const message = windowOpen
        ? { type:'text', text:{ body:text } }
        : { type:'template', template:{ name:templateName, language:{ code:language }, components } }
      const response = await fetch(`https://graph.facebook.com/${graphVersion}/${connection.phone_number_id}/messages`, {
        method:'POST', headers:{ Authorization:`Bearer ${token}`, 'Content-Type':'application/json' },
        body:JSON.stringify({ messaging_product:'whatsapp', recipient_type:'individual', to:conversation.wa_id, ...message }),
        signal:AbortSignal.timeout(20_000),
      })
      const body = await response.json().catch(() => ({}))
      const providerId = body.messages?.[0]?.id
      if (!response.ok || !providerId) {
        await value(admin.from('whatsapp_messages').update({ status:'failed', failed_at:now.toISOString(), error_code:String(response.status) }).eq('id', reservation.data.id))
        continue
      }
      await value(admin.from('whatsapp_messages').update({ status:'accepted', sent_at:now.toISOString(), provider_message_id:providerId }).eq('id', reservation.data.id))
      await value(admin.from('whatsapp_conversations').update({ last_outbound_at:now.toISOString(), last_message_at:now.toISOString() }).eq('id', conversation.id))
      sent += 1
    } catch (error) {
      console.error(JSON.stringify({ event:'payable_reminder_failed', team_member_id:subscriber.team_member_id, code:error?.code || 'UNEXPECTED' }))
    }
  }
  return sent
}
