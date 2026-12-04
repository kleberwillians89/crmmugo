# Reservas, Contador e lançamentos pelo WhatsApp (dez/2026)

## O que mudou

- **Financeiro → Reservas** (antes "Metas & Reservas", escondida em Mais opções) virou aba principal.
  Cada cofrinho guarda onde está o dinheiro (banco e aplicação), se dá para sacar no mesmo dia,
  quanto rende em % do CDI e o histórico de guardar, retirar e rendimento. O saldo vem só do histórico.
- **Guardar primeiro**: X% de tudo que a Mugô recebe (contratos + freelas) vai para o cofrinho
  padrão. O % fica em `organization_settings.reserve_percentage` (padrão 10%, admin muda na tela).
  Ao registrar um recebimento no CRM aparece quanto separar; pelo WhatsApp a secretária já pergunta.
- **Perfil Contador** (`accountant`): vê só Visão geral, Receitas, Despesas, Calendário, Fechamento e
  Exportar, só da Mugô. Não vê Casa/Privado, Conversas nem Comercial. É só leitura no banco: policies
  `RESTRICTIVE` bloqueiam insert/update/delete dele em todas as tabelas financeiras e comerciais.
- **WhatsApp interno** ganhou gasto da casa, aporte em cofrinho, consulta de reservas e cliente novo.

## Como ativar (passo a passo)

1. **Migration**: aplicar `supabase/migrations/202612030002_cofrinhos_contador.sql` no SQL Editor e
   depois `npx supabase migration repair --status applied 202612030002`.
2. **Edge Function**: publicar de novo o `task-command-worker` (ele importa `_shared/reservesCore.js`).
3. **Front**: o deploy normal da Vercel.
4. **Criar os cofrinhos** em Financeiro → Reservas:
   - "Reserva Mugô" — tipo Reserva de emergência, escopo Mugô, **marcar "Cofrinho padrão"**.
   - "Reserva da casa" — escopo Casa, também como padrão (para "guardei 300 na reserva casa").
   - Metas com prazo (viagem, equipamento) como "Meta com prazo".
5. **Plano do mês** (Visão geral → Detalhes e planejamento → Editar plano): preencher o Teto. É com
   ele que a tela mostra "a reserva cobre X meses".
6. **Contador**: convidar o e-mail dele pelo Supabase Auth e, na tabela `profiles`, usar
   `role = 'accountant'`. Não precisa cadastrar em `team_members` (ele não usa o WhatsApp interno).
7. **Júlia no WhatsApp**: para ela lançar gastos da casa e guardar dinheiro pelo WhatsApp, o número
   dela precisa estar em Equipe (team_members) com o perfil vinculado (`auth_profile_id`) e perfil
   admin ou gestor — Casa e Privado só funcionam para quem já enxerga esses escopos no CRM.

## Comandos no WhatsApp

Tudo que grava dinheiro pede confirmação ("sim" / "não") antes, como já acontecia.

| Mensagem | O que acontece |
| --- | --- |
| `recebi 3200 da Roove` | Confirma o recebimento da parcela. Depois pergunta: "Guardar primeiro: separar R$ 320,00 (10%) para Reserva Mugô?" |
| `recebi 800 do freela da Tati` | Caixa Freela + a mesma pergunta de guardar 10% |
| `gastei 106 em tráfego` | Despesa da Mugô (igual antes) |
| `gastei 80 no mercado casa` · `casa: paguei 120 de luz` · `paguei 300 do aluguel (pessoal)` | Despesa da **Casa** (só quem tem acesso à Casa) |
| `guardei 500 na reserva` · `guardei 300 na reserva casa` · `separei 200 pra viagem` | Aporte no cofrinho (pelo nome ou o padrão) |
| `quanto temos guardado?` · `reservas` | Saldo de cada cofrinho que a pessoa pode ver |
| `cliente novo Padaria Lua 2500` · `novo cliente: Studio Fit quer tráfego pago 1.800 por mês` | Cria o cliente (se não existir) e a negociação em Novo lead no Funil |

"Casa" só conta no começo ("casa: …") ou no fim da frase, para "Casa do Pão de Queijo" continuar
sendo o nome do lugar.

## Onde está o código

- Cálculos: `src/lib/reserves.js` (tela) e `supabase/functions/_shared/reservesCore.js` (WhatsApp).
- Tela: `src/components/ReservesPage.jsx`.
- Parser: `supabase/functions/_shared/internalCommandCore.js` (`GOAL_CONTRIBUTION_REQUEST`,
  `QUERY_RESERVES`, `NEW_LEAD`, `financial_scope` em despesas).
- Worker: `supabase/functions/task-command-worker/index.ts` (`canActorUseScope`,
  `offerReserveAfterIncome`, confirmação `goal_contribution`).
- Testes: `tests/cofrinhos-contador-whatsapp.test.mjs`.

## Secretária que conversa (igual à IA da Ruah)

Quando a mensagem não é um comando conhecido, a secretária não responde mais "não entendi" nem
"você quer consultar seu dia…". Ela lê uma foto dos dados do CRM e responde em linguagem natural:
tarefas de quem pergunta; a receber no mês e no próximo; recebido no mês; despesas do mês (Mugô e, para
quem pode ver, Casa/Privado); reservas; e funil comercial. Financeiro e funil só aparecem para
admin/gestor. Ela só lê: para registrar algo, explica qual comando mandar (que continua pedindo "sim").

- Usa a mesma IA que a secretária já usa no CRM da Mugô (OpenAI: `OPENAI_API_KEY` + `TASK_COMMAND_MODEL`). Não precisa de secret novo.
- No `task_command_events`, essas respostas aparecem com `processing_path = crm_answer`.

### Lançar com frase solta
Quando a frase não segue o modelo ("a internet de casa veio 129,90 ontem", "a Roove pagou a mensalidade, 3200",
"coloquei 300 no cofrinho da viagem"), a IA identifica o lançamento e manda para o mesmo comando, que pergunta
"sim" antes de gravar (`processing_path = crm_answer_action`). Gasto com data ("ontem", "dia 2") entra nessa data.

Recebimento: se o valor não bate com uma parcela, mas o cliente tem só uma parcela em aberto, registra como
parcial (somando ao que já tinha entrado). Com várias parcelas, a secretária lista os valores para escolher.
