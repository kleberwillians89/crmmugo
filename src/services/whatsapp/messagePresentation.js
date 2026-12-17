// Como cada tipo de mensagem do WhatsApp aparece no CRM. Nada de "Mensagem unsupported":
// o time sempre vê em português o que chegou e, quando dá, o motivo.

const clean = value => String(value ?? '').trim()

export const MEDIA_TYPES = new Set(['image', 'video', 'audio', 'voice', 'document', 'sticker'])

const TYPE_LABELS = {
  image: '📷 Foto',
  video: '🎬 Vídeo',
  audio: '🎤 Áudio',
  voice: '🎤 Áudio',
  document: '📄 Documento',
  sticker: 'Figurinha',
  reaction: 'Reação',
  location: '📍 Localização',
  contacts: '👤 Contato compartilhado',
  template: 'Modelo',
  interactive: 'Resposta de botão',
  button: 'Resposta de botão',
  system: 'Aviso do WhatsApp',
}

// Códigos que a Meta manda em `errors[]` quando o conteúdo não é repassado.
const UNSUPPORTED_REASONS = {
  131051: 'tipo de mensagem que a API oficial do WhatsApp não repassa',
  131052: 'mídia que não pôde ser baixada',
  131053: 'mídia que não pôde ser enviada',
}

export function unsupportedExplanation(media = {}) {
  const code = Number(clean(media?.error_code))
  const subtype = clean(media?.unsupported_type)
  const reason = UNSUPPORTED_REASONS[code] || clean(media?.error_title)
  const detail = subtype ? ` (${subtype})` : ''
  return `O contato enviou um conteúdo que não abre aqui${detail}: visualização única, enquete, evento ou mensagem editada, por exemplo.${reason ? ` Motivo da Meta: ${reason}.` : ''} Um pedido de reenvio é mandado automaticamente.`
}

export function messageTypeLabel(type) {
  return TYPE_LABELS[clean(type).toLowerCase()] || ''
}

// Texto da bolha quando a mensagem não tem texto (ou complemento quando tem legenda).
export function messageDisplayText(message = {}) {
  const type = clean(message.type || message.message_type).toLowerCase()
  const text = clean(message.text)
  if (type === 'unsupported' || type === 'unknown') return text || 'Conteúdo que não abre no CRM'
  if (type === 'reaction') return text ? `Reagiu com ${text}` : 'Removeu uma reação'
  if (text) return text
  if (MEDIA_TYPES.has(type)) {
    const filename = clean(message.media?.filename)
    return filename ? `${messageTypeLabel(type)} · ${filename}` : messageTypeLabel(type)
  }
  return messageTypeLabel(type) || 'Mensagem sem texto'
}

// Prévia curta na lista de conversas.
export function messagePreview(message = {}) {
  const type = clean(message.message_type || message.type).toLowerCase()
  const text = clean(message.text_content || message.text)
  if (message.template_name && !text) return `Modelo: ${message.template_name}`
  if (type === 'unsupported' || type === 'unknown') return '⚠️ Conteúdo que não abre aqui'
  if (type === 'reaction') return text ? `Reagiu com ${text}` : 'Reação'
  if (MEDIA_TYPES.has(type)) return text ? `${messageTypeLabel(type)} · ${text}` : messageTypeLabel(type)
  return text || messageTypeLabel(type)
}

export const hasDownloadableMedia = (message = {}) =>
  MEDIA_TYPES.has(clean(message.type || message.message_type).toLowerCase()) && /^\d+$/.test(clean(message.media?.id)) && Boolean(clean(message.id)) && !String(message.id).startsWith('template-')

// Conversa em que o cliente falou por último e o bot está desligado: alguém do time precisa responder.
export function needsHumanReply(conversation = {}) {
  const humanMode = Boolean(conversation.automation_paused) || conversation.attendance_mode === 'human'
  if (!humanMode || conversation.status === 'closed') return false
  const inbound = conversation.last_inbound_at ? new Date(conversation.last_inbound_at).getTime() : 0
  const outbound = conversation.last_outbound_at ? new Date(conversation.last_outbound_at).getTime() : 0
  return inbound > 0 && inbound > outbound
}

export function waitingSince(conversation = {}, now = Date.now()) {
  if (!needsHumanReply(conversation)) return ''
  const minutes = Math.max(0, Math.round((now - new Date(conversation.last_inbound_at).getTime()) / 60000))
  if (minutes < 60) return `há ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `há ${hours} h`
  return `há ${Math.round(hours / 24)} dias`
}
