import { isValidBrazilianPhone, normalizeBrazilianPhone } from '../../lib/whatsapp.js'

const clean = value => String(value ?? '').trim()

// Lê a lista colada ou o CSV: uma pessoa por linha, "nome;telefone", "nome,telefone" ou só o telefone.
// Repetidos e inválidos são separados para a pessoa ver antes de enviar.
export function parseCampaignAudience(raw) {
  const valid = [], invalid = [], seen = new Set()
  for (const line of clean(raw).split(/\r?\n/)) {
    const row = clean(line)
    if (!row || /^nome[;,\t]/i.test(row) || /^telefone/i.test(row)) continue
    let parts = row.split(/[;\t]/).map(clean).filter(Boolean)
    if (parts.length === 1 && row.includes(',')) { const cut = row.lastIndexOf(','); parts = [row.slice(0, cut), row.slice(cut + 1)].map(clean).filter(Boolean) }
    const phonePart = parts.find(part => /\d{8,}/.test(part.replace(/\D/g, ''))) || ''
    const name = clean(parts.filter(part => part !== phonePart).join(' ')).replace(/^"|"$/g, '')
    const phone = normalizeBrazilianPhone(phonePart)
    if (!phonePart || !isValidBrazilianPhone(phonePart)) { invalid.push(row); continue }
    if (seen.has(phone)) continue
    seen.add(phone)
    valid.push({ phone, name: name.slice(0, 120) })
  }
  return { valid, invalid }
}

// Troca {{nome}} pelo primeiro nome do contato (ou pelo texto alternativo quando não há nome).
export function personalize(value, recipient, fallbackName = '') {
  const firstName = clean(recipient?.name).split(/\s+/)[0] || clean(fallbackName)
  return clean(value).replace(/\{\{\s*nome\s*\}\}/gi, firstName).replace(/\s+([,.!?])/g, '$1').replace(/\s{2,}/g, ' ').trim()
}

