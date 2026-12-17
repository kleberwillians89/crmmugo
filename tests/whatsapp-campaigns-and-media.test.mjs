import assert from 'node:assert/strict'
import { parseCampaignAudience, personalize } from '../src/services/whatsapp/campaignAudience.js'
import { messageDisplayText, messagePreview, needsHumanReply, hasDownloadableMedia } from '../src/services/whatsapp/messagePresentation.js'
import { webhookMessageContent, messageTextForAi, isMarketingOptOut, unsupportedResendKey } from '../supabase/functions/_shared/whatsappWebhookCore.js'

// Lista colada: nome;telefone, nome,telefone, só telefone, repetido e inválido.
const audience = parseCampaignAudience('nome;telefone\nMaria Silva;11 99999-1234\nJoão, (21) 98888-7777\n11999991234\n+34 612 345 678\n123\n')
assert.deepEqual(audience.valid, [
  { phone: '5511999991234', name: 'Maria Silva' },
  { phone: '5521988887777', name: 'João' },
  { phone: '34612345678', name: '' },
])
assert.deepEqual(audience.invalid, ['123'])
assert.equal(personalize('Oi {{nome}}, tudo bem?', { name: 'Maria Silva' }), 'Oi Maria, tudo bem?')
assert.equal(personalize('Oi {{nome}}, tudo bem?', { name: '' }), 'Oi, tudo bem?')
assert.equal(personalize('Oi {{nome}}!', { name: '' }, 'pessoal'), 'Oi pessoal!')

// "unsupported" guarda o motivo da Meta e nunca vira "Mensagem unsupported" na tela.
const unsupported = webhookMessageContent({ type: 'unsupported', errors: [{ code: 131051, title: 'Message type unknown', error_data: { details: 'Message type is currently not supported.' } }] })
assert.equal(unsupported.type, 'unsupported')
assert.equal(unsupported.media.error_code, '131051')
assert.equal(unsupported.media.error_details, 'Message type is currently not supported.')
assert.equal(messageDisplayText({ type: 'unsupported', text: '' }), 'Conteúdo que não abre no CRM')
assert.equal(messagePreview({ message_type: 'unsupported' }), '⚠️ Conteúdo que não abre aqui')
assert.equal(messagePreview({ message_type: 'image', text_content: '' }), '📷 Foto')
assert.equal(messageDisplayText({ type: 'document', text: '', media: { filename: 'proposta.pdf' } }), '📄 Documento · proposta.pdf')
assert.ok(hasDownloadableMedia({ id: 'a1b2', type: 'audio', media: { id: '123456' } }))
assert.ok(!hasDownloadableMedia({ id: 'a1b2', type: 'text', media: {} }))

// Localização e contato compartilhado viram texto legível.
assert.match(webhookMessageContent({ type: 'location', location: { latitude: -23.5, longitude: -46.6, name: 'Escritório' } }).body, /Escritório.*maps\.google\.com\/\?q=-23\.5,-46\.6/)
assert.match(webhookMessageContent({ type: 'contacts', contacts: [{ name: { formatted_name: 'Ana' }, phones: [{ phone: '+55 11 90000-0000' }] }] }).body, /Ana \+55 11 90000-0000/)

// A IA vê "[o contato enviou uma foto]" em vez de texto vazio.
assert.equal(messageTextForAi({ direction: 'in', message_type: 'image', text_content: '' }), '[o contato enviou uma foto]')
assert.equal(messageTextForAi({ direction: 'in', message_type: 'image', text_content: 'olha isso' }), '[o contato enviou uma foto] olha isso')
assert.equal(messageTextForAi({ direction: 'in', message_type: 'text', text_content: 'oi' }), 'oi')

// Descadastro só com a mensagem inteira.
for (const word of ['SAIR', 'Parar', 'não quero mais receber', 'stop!']) assert.ok(isMarketingOptOut({ type: 'text', body: word }), word)
for (const phrase of ['vou sair mais cedo', 'cancelar', 'quero parar de pagar juros']) assert.ok(!isMarketingOptOut({ type: 'text', body: phrase }), phrase)

// Pedido de reenvio: no máximo um por conversa por dia.
assert.equal(unsupportedResendKey('conv-1', '2026-12-17T10:00:00Z'), unsupportedResendKey('conv-1', '2026-12-17T22:00:00Z'))
assert.notEqual(unsupportedResendKey('conv-1', '2026-12-17T10:00:00Z'), unsupportedResendKey('conv-1', '2026-12-18T10:00:00Z'))

// Precisa responder: bot desligado e o cliente falou por último.
assert.ok(needsHumanReply({ automation_paused: true, last_inbound_at: '2026-12-17T10:00:00Z', last_outbound_at: '2026-12-17T09:00:00Z' }))
assert.ok(!needsHumanReply({ automation_paused: true, last_inbound_at: '2026-12-17T09:00:00Z', last_outbound_at: '2026-12-17T10:00:00Z' }))
assert.ok(!needsHumanReply({ automation_paused: false, attendance_mode: 'bot', last_inbound_at: '2026-12-17T10:00:00Z' }))
console.log('whatsapp campaigns and media: ok')
