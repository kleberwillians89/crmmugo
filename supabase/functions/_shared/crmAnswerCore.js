// Secretária conversacional (mesmo modelo da IA da Ruah): quando a mensagem não é um comando conhecido,
// em vez de "Não entendi", responde em linguagem natural a partir de uma foto dos dados reais do CRM.
// Só lê: nunca registra nada. Ações continuam passando pelos comandos com confirmação.
const clean = (value, max = 4000) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const fold = (value) => clean(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Respostas genéricas dos caminhos antigos: são elas que a conversa substitui.
const GENERIC_CLARIFY = [
  'nao entendi esse comando',
  'voce quer consultar seu dia, sua semana ou as tarefas de alguem da equipe',
  'nao entendi direito esse pedido',
  'nao consegui consultar esse dado agora',
  'ainda nao consigo executar essa acao',
]
export function isGenericClarify(reply) {
  const text = fold(reply)
  return Boolean(text) && GENERIC_CLARIFY.some((item) => text.startsWith(item))
}

export function answerSystem({ memberName = '', todayIso = '' } = {}) {
  const first = clean(memberName).split(' ')[0]
  return `Você é a secretária interna da Agência Mugô no WhatsApp, falando com ${first || 'alguém da equipe'} (equipe interna, não cliente). Hoje é ${todayIso} (fuso de São Paulo).

Jeito de escrever (obrigatório):
- Português do Brasil, tom próximo e direto, de quem conhece a operação da Mugô.
- Frases curtas e uma linha em branco entre blocos. No máximo 6 linhas, ou uma lista curta com "•".
- Valores sempre em reais no formato R$ 1.234,56. Datas como 10/12.
- Nunca use travessão (— ou –). Nada de títulos ou hashtags. Emoji só se ajudar, no máximo 1.

Regras:
- Responda usando só os dados do bloco <dados_do_crm>. Nunca invente valor, cliente, prazo, tarefa ou status.
- Se o dado pedido não está no bloco, diga com clareza que não tem essa informação aqui e diga onde ver no CRM (ex.: Financeiro → Receitas).
- Faça contas simples com os números do bloco quando ajudar (somar, comparar, quanto falta), mostrando o resultado.
- Você não registra nada. Se a pessoa pedir para lançar, criar, guardar, cobrar ou mudar algo, explique em uma frase como mandar o comando, por exemplo: "gastei 80 no mercado casa", "recebi 3200 da Roove", "guardei 500 na reserva", "cliente novo Padaria Lua 2500", "cria tarefa revisar Origami amanhã". Nunca diga que já fez.
- Se a mensagem for conversa solta (oi, obrigado, ideia, desabafo), responda com naturalidade e ofereça ajuda com o que os dados mostram.
- Dados da casa/privados só aparecem no bloco para quem pode ver. Nunca comente dados de clientes com terceiros.`
}

const brl = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0)
const ddmm = (iso) => iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : 'sem data'

// sections: blocos já resumidos pelo worker (cada um opcional, conforme a permissão de quem pergunta).
export function snapshotText(sections = {}) {
  const out = []
  const { tasks, receivables, nextReceivables, receivedMonth, expenses, reserves, pipeline } = sections
  if (tasks) {
    out.push(`Tarefas de quem pergunta: ${tasks.today.length} para hoje, ${tasks.overdue.length} atrasada(s).`)
    for (const item of [...tasks.overdue, ...tasks.today].slice(0, 10)) out.push(`• ${item.label}${item.client_name ? ` (${item.client_name})` : ''}, prazo ${ddmm(item.due_date)}${item.due_time ? ` ${String(item.due_time).slice(0, 5)}` : ''}`)
  }
  if (receivables) {
    out.push(`Receber no mês ${receivables.period}: falta ${brl(receivables.toReceive)} em ${receivables.count} parcela(s); já recebido no mês ${brl(receivables.received)}; total previsto ${brl(receivables.toReceive + receivables.received)}; já vencido neste mês ${brl(receivables.lateThisMonth)}; atrasado de meses anteriores ${brl(receivables.overdueBefore)}.`)
    for (const item of receivables.items.slice(0, 12)) out.push(`• A receber: ${item.client}, ${brl(item.amount)}, vence ${ddmm(item.due_date)}`)
  }
  if (nextReceivables) out.push(`Mês seguinte (${nextReceivables.period}): previsto a receber ${brl(nextReceivables.toReceive)} em ${nextReceivables.count} parcela(s).`)
  if (receivedMonth != null) out.push(`Recebido de fato este mês (parcelas pagas): ${brl(receivedMonth)}.`)
  if (expenses) {
    for (const [scope, data] of Object.entries(expenses)) {
      out.push(`Despesas ${scope === 'household' ? 'da casa' : scope === 'private' ? 'privadas' : 'da Mugô'} no mês: ${brl(data.total)} (pago ${brl(data.paid)}, a pagar ${brl(data.total - data.paid)}).`)
      for (const item of data.items.slice(0, 8)) out.push(`• ${item.name}: ${brl(item.amount)}${item.status === 'paid' ? ' (pago)' : `, vence ${ddmm(item.due_date)}`}`)
    }
  }
  if (reserves) {
    out.push(`Reservas: total ${brl(reserves.reduce((sum, goal) => sum + goal.balance, 0))}.`)
    for (const goal of reserves) out.push(`• ${goal.name} (${goal.scope === 'household' ? 'Casa' : goal.scope === 'private' ? 'Privado' : 'Mugô'}): ${brl(goal.balance)} de ${brl(goal.target)}`)
  }
  if (pipeline) {
    out.push(`Funil comercial aberto: ${pipeline.count} negociação(ões), potencial ${brl(pipeline.value)}. Por etapa: ${Object.entries(pipeline.byStage).map(([stage, n]) => `${stage} ${n}`).join(', ') || 'nenhuma'}.`)
    for (const item of pipeline.recent.slice(0, 6)) out.push(`• ${item.name} (${item.stage})${item.value ? `, ${brl(item.value)}` : ''}`)
  }
  if (!out.length) out.push('Sem dados disponíveis para este perfil.')
  return `<dados_do_crm>\n${out.join('\n')}\n</dados_do_crm>`
}

// Histórico do WhatsApp -> mensagens alternadas, terminando na mensagem atual da pessoa.
export function toTurns(history = [], current = '') {
  const merged = []
  for (const row of [...history].reverse()) {
    const role = row.direction === 'outbound' || row.direction === 'out' ? 'assistant' : 'user'
    const body = clean(row.text_content, 1500)
    if (!body) continue
    const last = merged[merged.length - 1]
    if (last && last.role === role) last.content = `${last.content}\n${body}`
    else merged.push({ role, content: body })
  }
  const now = clean(current, 1500)
  const last = merged[merged.length - 1]
  if (now && !(last?.role === 'user' && last.content.endsWith(now))) {
    if (last?.role === 'user') last.content = `${last.content}\n${now}`
    else merged.push({ role: 'user', content: now })
  }
  while (merged.length && merged[0].role !== 'user') merged.shift()
  return merged.slice(-12)
}

export function humanize(text) {
  return String(text ?? '').replace(/\s+[—–]\s+/g, ', ').replace(/[—–]/g, ', ').replace(/,\s*,/g, ',').replace(/\n{3,}/g, '\n\n').trim().slice(0, 1500)
}

// Claude (como na Ruah) quando houver ANTHROPIC_API_KEY; senão OpenAI, que já é a IA da secretária.
export async function answerWithLlm({ anthropicKey = '', openaiKey = '', model = '', system, data, turns, fetcher = fetch, timeoutMs = 25_000 }) {
  if (!turns?.length) return null
  if (anthropicKey) {
    const response = await fetcher('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': anthropicKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: model || 'claude-opus-5-5', max_tokens: 800, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }, { type: 'text', text: data }], messages: turns }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) return null
    const body = await response.json()
    if (body?.stop_reason === 'refusal') return null
    return humanize((body?.content || []).filter((block) => block.type === 'text').map((block) => block.text).join('')) || null
  }
  if (openaiKey && model) {
    const response = await fetcher('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: [{ role: 'system', content: `${system}\n\n${data}` }, ...turns] }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) return null
    const body = await response.json()
    const text = body?.output_text || (body?.output || []).flatMap((item) => item?.content || []).filter((part) => part?.type === 'output_text').map((part) => part.text).join('')
    return humanize(text) || null
  }
  return null
}
