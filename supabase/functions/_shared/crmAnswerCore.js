// Secretária conversacional (mesmo jeito da IA da Ruah, com a IA que o CRM da Mugô já usa): quando a mensagem não é um comando conhecido,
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
- Responda usando só os dados do bloco <dados_do_crm>. Leia o bloco inteiro antes de responder: ele traz A RECEBER, CONTAS A PAGAR, RESERVAS, FUNIL e TAREFAS quando a pessoa pode ver. Nunca invente valor, cliente, prazo, tarefa ou status.
- Despesas, contas e gastos estão em CONTAS A PAGAR. Recebimentos e faturamento estão em A RECEBER. Quando perguntarem do total, some os escopos que aparecem e diga de onde vem cada parte.
- Se o dado pedido não está no bloco, diga com clareza que não tem essa informação aqui e diga onde ver no CRM (ex.: Financeiro → Receitas).
- Faça contas simples com os números do bloco quando ajudar (somar, comparar, quanto falta), mostrando o resultado.
- Lançamentos: quando a pessoa contar um gasto, um recebimento de cliente, um freela recebido ou dinheiro guardado, preencha action (o sistema pergunta "sim" antes de gravar). Nesse caso reply fica vazio.
  • expense: gasto/conta paga. description = com o quê (curto, ex.: "Internet", "Mercado"). scope = "casa" se for da casa/pessoal/vida pessoal; senão "mugo".
  • receipt: cliente pagou a Mugô. client = nome do cliente como a pessoa escreveu.
  • freelance: dinheiro de freela/trabalho avulso. client = projeto ou de quem veio.
  • reserve: dinheiro guardado/aplicado. goal = nome do cofrinho se disse (ex.: "viagem"), senão vazio; scope = "casa" ou "mugo".
  • date = AAAA-MM-DD se a pessoa disse quando (ontem, dia 2), senão vazio. amount = valor em reais.
  Se faltar o valor, não preencha action: pergunte o valor em reply. Nunca diga que já registrou.
- Outras ações (criar tarefa, cobrar cliente, mudar algo): você não faz. Explique em uma frase o comando, por exemplo "cria tarefa revisar Origami amanhã" ou "cobra a Roove".
- Se a mensagem for conversa solta (oi, obrigado, ideia, desabafo), responda com naturalidade e ofereça ajuda com o que os dados mostram.
- Dados da casa/privados só aparecem no bloco para quem pode ver. Nunca comente dados de clientes com terceiros.`
}

const brl = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0)
const ddmm = (iso) => iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : 'sem data'

// sections: blocos já resumidos pelo worker (cada um opcional, conforme a permissão de quem pergunta).
export function snapshotText(sections = {}) {
  const out = []
  const { tasks, receivables, nextReceivables, receivedMonth, payables, payablesScopes, reserves, pipeline } = sections
  if (receivables) {
    out.push(`A RECEBER DA MUGÔ no mês ${receivables.period}: falta ${brl(receivables.toReceive)} em ${receivables.count} parcela(s); já recebido no mês ${brl(receivables.received)}; total previsto ${brl(receivables.toReceive + receivables.received)}; já vencido neste mês ${brl(receivables.lateThisMonth)}; atrasado de meses anteriores ${brl(receivables.overdueBefore)}.`)
    for (const item of receivables.items.slice(0, 12)) out.push(`• A receber: ${item.client}, ${brl(item.amount)}, vence ${ddmm(item.due_date)}`)
  }
  if (nextReceivables) out.push(`Mês seguinte (${nextReceivables.period}): previsto a receber ${brl(nextReceivables.toReceive)} em ${nextReceivables.count} parcela(s).`)
  if (receivedMonth != null) out.push(`Recebido de fato este mês (parcelas pagas): ${brl(receivedMonth)}.`)
  if (payables) {
    const label = { business: 'da Mugô', household: 'da casa', private: 'privadas' }
    for (const scope of payablesScopes || Object.keys(payables)) {
      const data = payables[scope]
      if (!data) { out.push(`CONTAS A PAGAR ${label[scope].toUpperCase()} no mês: nenhuma conta lançada.`); continue }
      out.push(`CONTAS A PAGAR ${label[scope].toUpperCase()} no mês: total ${brl(data.total)}, pago ${brl(data.paid)}, falta pagar ${brl(data.open)}, já vencido neste mês ${brl(data.lateThisMonth)}, atrasado de meses anteriores ${brl(data.overdueBefore)}.`)
      for (const item of data.items.slice(0, 10)) out.push(`• A pagar (${label[scope]}): ${item.name}, ${brl(item.amount)}, vence ${ddmm(item.due_date)}`)
    }
  }
  if (reserves) {
    out.push(`RESERVAS: total ${brl(reserves.reduce((sum, goal) => sum + goal.balance, 0))}.`)
    for (const goal of reserves) out.push(`• ${goal.name} (${goal.scope === 'household' ? 'Casa' : goal.scope === 'private' ? 'Privado' : 'Mugô'}): ${brl(goal.balance)} de ${brl(goal.target)}`)
  }
  if (tasks) {
    out.push(`TAREFAS de quem pergunta: ${tasks.today.length} para hoje, ${tasks.overdue.length} atrasada(s).`)
    for (const item of [...tasks.overdue, ...tasks.today].slice(0, 10)) out.push(`• ${item.label}${item.client_name ? ` (${item.client_name})` : ''}, prazo ${ddmm(item.due_date)}${item.due_time ? ` ${String(item.due_time).slice(0, 5)}` : ''}`)
  }
  if (pipeline) {
    out.push(`FUNIL COMERCIAL aberto: ${pipeline.count} negociação(ões), potencial ${brl(pipeline.value)}. Por etapa: ${Object.entries(pipeline.byStage).map(([stage, n]) => `${stage} ${n}`).join(', ') || 'nenhuma'}.`)
    for (const item of pipeline.recent.slice(0, 6)) out.push(`• ${item.name} (${item.stage})${item.value ? `, ${brl(item.value)}` : ''}`)
  }
  if (sections.failed?.length) out.push(`NÃO CONSEGUI LER AGORA: ${sections.failed.join(', ')}. Se perguntarem disso, diga que não conseguiu consultar agora e peça para tentar de novo em instantes.`)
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

const ANSWER_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['reply', 'action'],
  properties: {
    reply: { type: 'string' },
    action: {
      type: 'object', additionalProperties: false, required: ['type', 'amount', 'description', 'client', 'goal', 'scope', 'date'],
      properties: {
        type: { type: 'string', enum: ['none', 'expense', 'receipt', 'freelance', 'reserve'] },
        amount: { type: ['number', 'null'] },
        description: { type: ['string', 'null'] },
        client: { type: ['string', 'null'] },
        goal: { type: ['string', 'null'] },
        scope: { type: ['string', 'null'], enum: ['mugo', 'casa', null] },
        date: { type: ['string', 'null'] },
      },
    },
  },
}

// Normaliza a ação proposta pela IA: só passa lançamento com valor positivo e campos obrigatórios.
export function sanitizeAction(raw, todayIso = '') {
  if (!raw || typeof raw !== 'object' || !['expense', 'receipt', 'freelance', 'reserve'].includes(raw.type)) return null
  const amount = Math.round(Number(raw.amount) * 100) / 100
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) return null
  const text = (value, max) => clean(value, max) || null
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.date || '')) && (!todayIso || raw.date <= todayIso) ? raw.date : null
  const action = { type: raw.type, amount, description: text(raw.description, 120), client: text(raw.client, 120), goal: text(raw.goal, 80), scope: ['mugo', 'casa'].includes(raw.scope) ? raw.scope : null, date }
  if (action.type === 'expense' && !action.description) return null
  if (action.type === 'receipt' && !action.client) return null
  return action
}

// Usa a mesma IA da secretária do CRM da Mugô (OpenAI, OPENAI_API_KEY + TASK_COMMAND_MODEL/OPENAI_MODEL).
// Devolve { reply, action }: action != null quando a pessoa contou um lançamento.
export async function answerWithLlm({ openaiKey = '', model = '', system, data, turns, todayIso = '', fetcher = fetch, timeoutMs = 25_000 }) {
  if (!turns?.length || !openaiKey || !model) return null
  const response = await fetcher('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input: [{ role: 'system', content: `${system}\n\n${data}` }, ...turns], text: { format: { type: 'json_schema', name: 'crm_answer', strict: true, schema: ANSWER_SCHEMA } } }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) return null
  const body = await response.json()
  const text = body?.output_text || (body?.output || []).flatMap((item) => item?.content || []).filter((part) => part?.type === 'output_text').map((part) => part.text).join('')
  let parsed
  try { parsed = JSON.parse(text) } catch { return humanize(text) ? { reply: humanize(text), action: null } : null }
  const action = sanitizeAction(parsed?.action, todayIso)
  const reply = humanize(parsed?.reply)
  if (!action && !reply) return null
  return { reply, action }
}
