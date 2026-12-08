import {useEffect,useState} from 'react'
import {Plus,ShieldCheck} from 'lucide-react'
import {PageHeader} from './PageHeader'
import {FeedbackMessage} from './FeedbackMessage'
import {listInstallments} from '../services/data/financeRepository'
import {listExpenseInstallments,listExpenseLookups} from '../services/data/expensesRepository'
import {closeFinancialMonth,createDebt,createFinancialBudget,createFinancialGoal,createFreelanceMovement,listFinancialHubRecords,listFinancialPipelineProjection,registerDebtPayment,registerGoalMovement,reopenFinancialMonth,saveMonthlyPlan} from '../services/data/financialHubRepository'
import {budgetComparison,buildFinancialOverview,monthlyClosingPreview} from '../lib/financialHub'
import {isoInSaoPaulo} from '../lib/operationalCalendar'
import {useAuth} from '../contexts/AuthContext'
import {FinanceOverviewHero} from './FinanceOverviewHero'
import './FinanceSimple.css'

const money=(value)=>Number(value||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const FIRST_FINANCIAL_PERIOD='2026-10'
function useFinancialHub(){const [data,setData]=useState({receivables:[],payables:[],pipeline:[],debts:[],freelance:[],goals:[],budgets:[],plans:[],closings:[],settings:{financial_start_date:'2026-10-01'},loading:true,error:''});const load=()=>Promise.all([listInstallments(),listExpenseInstallments(),listFinancialPipelineProjection(),listFinancialHubRecords()]).then(([receivables,payables,pipeline,hub])=>setData({...hub,receivables,payables,pipeline,loading:false,error:''})).catch((cause)=>setData((current)=>({...current,loading:false,error:cause.message})));useEffect(()=>{load()},[]);return{...data,reload:load}}
function Metrics({items}){return <section className="v2-metrics">{items.map(([label,value,tone])=><article className={`v2-metric ${tone||''}`} key={label}><span>{label}</span><strong>{typeof value==='string'?value:money(value)}</strong></article>)}</section>}

function MonthlyCashForecast({data, period, contractRevenue, showHousehold}) {
  const plans = data.plans.filter((row) => row.competence?.slice(0, 7) === period)
  const business = plans.find((row) => row.scope === 'business')
  const household = showHousehold && plans.find((row) => row.scope === 'household')
  const freelance = data.freelance
    .filter((row) => row.scope === 'business' && row.type === 'income'
      && ['forecast', 'received', 'pending_confirmation'].includes(row.status)
      && (row.competence || row.movement_date)?.slice(0, 7) === period)
    .reduce((sum, row) => sum + Number(row.amount), 0)
  const income = contractRevenue + freelance
  const reserve = Math.round(income * 10) / 100
  const remaining = business ? income - reserve - Number(business.monthly_cap) : null

  return <section className="dashboard-panel monthly-plan">
    <header><h2>Projeção do mês</h2></header>
    <Metrics items={[
      ['Receita prevista com freelas', income],
      ['Gastos planejados da Mugô', business ? Number(business.monthly_cap) : 'A definir'],
      ['Reserva projetada de 10%', reserve],
      ['Sobra projetada na Mugô', remaining ?? 'A definir'],
      ...(showHousehold ? [
        ['Gastos planejados da Casa', household ? Number(household.monthly_cap) : 'A definir'],
        ['Sobra projetada após Casa', household && remaining !== null ? remaining - Number(household.monthly_cap) : 'A definir'],
      ] : []),
    ]}/>
  </section>
}

export function FinancialOverviewPage({onNavigate}){const {canViewHouseholdFinance,canViewPrivateFinance}=useAuth(),data=useFinancialHub(),[period,setPeriod]=useState(()=>isoInSaoPaulo().slice(0,7)),[scope,setScope]=useState('business'),activeScope=scope==='all'?'business':scope,summary=buildFinancialOverview(data,period,{scope,requireOpeningBalance:true}),budgets=budgetComparison(data.budgets.filter((row)=>row.scope===activeScope),data.payables.filter((row)=>(row.expenses?.financial_scope||'business')===activeScope),period);const unknown='Saldo inicial ainda não informado';return <div className="financial-hub"><PageHeader eyebrow="Financeiro 2026" title="Visão Geral" description="Acompanhe as entradas, os gastos e a sobra do mês." actions={<input aria-label="Competência" type="month" value={period} onChange={(event)=>setPeriod(event.target.value)}/>}/>{period<FIRST_FINANCIAL_PERIOD&&<FeedbackMessage type="info">Histórico financeiro anterior à virada. Estes dados não compõem os indicadores da nova operação.</FeedbackMessage>}{data.error&&<FeedbackMessage type="error">{data.error}</FeedbackMessage>}<nav className="today-filters" aria-label="Escopo financeiro"><button className={scope==='all'?'active':''} onClick={()=>setScope('all')}>Tudo</button><button className={scope==='business'?'active':''} onClick={()=>setScope('business')}>Mugô</button>{canViewHouseholdFinance&&<button className={scope==='household'?'active':''} onClick={()=>setScope('household')}>Casa</button>}{canViewPrivateFinance&&<button className={scope==='private'?'active':''} onClick={()=>setScope('private')}>Privado</button>}</nav>{!data.loading&&!data.error&&<FinanceOverviewHero summary={summary} periodLabel={new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${period}-15T12:00:00Z`))} onNavigate={onNavigate}/>}<details><summary>Detalhes e planejamento</summary>{scope==='business'&&!data.loading&&!data.error&&<MonthlyCashForecast data={data} period={period} contractRevenue={summary.forecastRevenue} showHousehold={canViewHouseholdFinance}/>}<Metrics items={[["Receita de contratos prevista",summary.forecastRevenue],["Receita recebida",summary.receivedRevenue],["Despesa prevista",summary.forecastExpense],["Despesa paga",summary.paidExpense],["Saldo real",summary.realBalance===null?unknown:summary.realBalance],["Saldo projetado",summary.projectedBalance===null?unknown:summary.projectedBalance]]}/><section className="finance-scope-grid">{[["Mugô",summary.businessExpense],["Casa",summary.householdExpense],["Caixa Freela",summary.freelanceBalance],["Dívidas",summary.debtBalance],["Reservas e metas",summary.reserveBalance]].map(([label,value])=><article key={label}><span>{label}</span><strong>{money(value)}</strong></article>)}</section><section className="dashboard-panel monthly-plan"><header><div><h2>Plano do mês</h2><p>Valores derivados da competência selecionada.</p></div></header><dl><div><dt>Saldo inicial</dt><dd>{summary.hasOpeningBalance?money(summary.openingBalance):unknown}</dd></div><div><dt>Teto mensal</dt><dd>{money(summary.monthlyCap)}</dd></div><div><dt>Gasto sujeito ao teto</dt><dd>{money(summary.capSpend)}</dd></div><div><dt>Disponível no teto</dt><dd>{money(summary.capAvailable)}</dd></div><div><dt>Meta de dívida</dt><dd>{money(summary.debtTarget)}</dd></div><div><dt>Pago em dívida</dt><dd>{money(summary.debtPaid)}</dd></div><div><dt>Aporte planejado em reserva</dt><dd>{money(summary.reserveTarget)}</dd></div><div><dt>Outros objetivos</dt><dd>{money(summary.otherGoalsTarget)}</dd></div></dl><MonthlyPlanEditor period={period} current={data.plans.find((row)=>String(row.competence).startsWith(period)&&row.scope===activeScope)} scope={activeScope} onSaved={data.reload}/></section><section className="dashboard-panel"><header><h2>Orçamento por categoria</h2></header>{budgets.map((row)=><div className="budget-row" key={row.id}><strong>{row.expense_categories?.name||'Sem categoria'}</strong><span>Planejado {money(row.planned_amount)}</span><span>Realizado {money(row.actual)}</span><b className={row.balance<0?'negative':''}>Saldo {money(row.balance)}</b></div>)}{!budgets.length&&<p>Nenhum orçamento definido nesta competência.</p>}<BudgetEditor period={period} scope={activeScope} onSaved={data.reload}/></section><section className="dashboard-panel pipeline-projection"><div><h2>Projeções separadas do caixa</h2><p>Pipeline não compõe receita realizada nem saldo.</p></div><dl><div><dt>Pipeline potencial</dt><dd>{money(summary.pipelinePotential)}</dd></div><div><dt>Fechado no comercial</dt><dd>{money(summary.wonPotential)}</dd></div><div><dt>Contratado não recebido</dt><dd>{money(summary.contractedReceivable)}</dd></div></dl><button className="button secondary" onClick={()=>onNavigate('commercial')}>Abrir Comercial</button></section></details></div>}

const DEBT_STATUS={open:'em aberto',negotiating:'negociando',paid:'quitada',late:'atrasada',overdue:'atrasada'}
const FREELA_TYPES={income:'Entrada',reserve:'Reserva',debt:'Dívida',business_reinvestment:'Reinvestimento',extraordinary_withdrawal:'Retirada'}
const FREELA_STATUS={forecast:'previsto',received:'recebido',applied:'aplicado',pending_confirmation:'a confirmar',cancelled:'cancelado'}
const FREELA_DESTINATIONS={undecided:'destino a decidir',debt:'para dívida',safety_reserve:'para reserva',business_reinvestment:'reinvestir',equipment:'equipamento',extraordinary_withdrawal:'retirada',other:'outro'}
const dateBr=(value)=>value?new Date(`${String(value).slice(0,10)}T12:00:00Z`).toLocaleDateString('pt-BR',{timeZone:'UTC'}):'sem data'
const pct=(part,total)=>total>0?Math.min(Math.max(part/total*100,0),100):0

export function FinancialDebtsPage(){
  const {canManageFinance}=useAuth(),data=useFinancialHub(),[period,setPeriod]=useState(()=>isoInSaoPaulo().slice(0,7)),[open,setOpen]=useState(false),[form,setForm]=useState({name:'',creditor:'',owner_scope:'business',initial_amount:'',priority:'medium',status:'open',due_date:'',include_in_plan:true})
  async function submit(event){event.preventDefault();await createDebt({...form,initial_amount:Number(form.initial_amount),due_date:form.due_date||null});setOpen(false);await data.reload()}
  async function pay(row){const amount=window.prompt(`Valor pago para ${row.name}:`);if(!amount)return;await registerDebtPayment(row.id,{amount:Number(amount),paid_on:new Date().toISOString().slice(0,10),notes:'Pagamento confirmado no CRM'});await data.reload()}
  const sumOf=(rows,pick)=>rows.reduce((total,row)=>total+Number(pick(row)||0),0)
  const initial=sumOf(data.debts,(row)=>row.initial_amount),balance=sumOf(data.debts,(row)=>row.current_balance),paidMonth=sumOf(data.debts.flatMap((row)=>row.debt_payments||[]).filter((payment)=>String(payment.competence||payment.paid_on).startsWith(period)),(payment)=>payment.amount)
  return <div className="fs-page"><PageHeader eyebrow="Financeiro" title="Dívidas" description="Quanto ainda deve, para quem e quanto já pagou." actions={<><input aria-label="Competência" type="month" value={period} onChange={(event)=>setPeriod(event.target.value)}/>{canManageFinance&&<button className="button" onClick={()=>setOpen(!open)}><Plus size={15}/> Nova dívida</button>}</>}/>
    {data.error&&<FeedbackMessage type="error">{data.error}</FeedbackMessage>}
    <section className="dashboard-panel fs-summary">
      <div className="wide"><span>Já quitado</span><b>{money(initial-balance)} <small>de {money(initial)}</small></b><span className="fs-bar" aria-hidden="true"><span style={{width:`${pct(initial-balance,initial)}%`}}/></span></div>
      <div className={balance>0?'bad':'good'}><span>Ainda deve</span><b>{money(balance)}</b><small>{data.debts.filter((row)=>row.status!=='paid').length} dívida(s) em aberto</small></div>
      <div><span>Pago no mês</span><b>{money(paidMonth)}</b></div>
    </section>
    {open&&<form className="dashboard-panel finance-compact-form" onSubmit={submit}><label>Nome<input required value={form.name} onChange={(e)=>setForm({...form,name:e.target.value})}/></label><label>Credor<input value={form.creditor} onChange={(e)=>setForm({...form,creditor:e.target.value})}/></label><label>Escopo<select value={form.owner_scope} onChange={(e)=>setForm({...form,owner_scope:e.target.value})}><option value="business">Mugô</option><option value="household">Casa</option><option value="private">Privado</option></select></label><label>Valor inicial<input required type="number" min="0.01" step="0.01" value={form.initial_amount} onChange={(e)=>setForm({...form,initial_amount:e.target.value})}/></label><label>Vencimento<input type="date" value={form.due_date} onChange={(e)=>setForm({...form,due_date:e.target.value})}/></label><button className="button">Salvar</button></form>}
    <section className="dashboard-panel fs-card"><header><h2>Dívidas</h2></header>
      {!data.debts.length&&!data.loading&&<p className="fs-empty">Nenhuma dívida cadastrada.</p>}
      <ul className="fs-list">{data.debts.map((row)=>{const payments=row.debt_payments||[],paidMonthRow=payments.filter((payment)=>String(payment.competence||payment.paid_on).startsWith(period)).reduce((sum,payment)=>sum+Number(payment.amount||0),0),totalPaid=payments.reduce((sum,payment)=>sum+Number(payment.amount||0),0),monthlyTarget=data.plans.find((plan)=>String(plan.competence).startsWith(period)&&plan.scope===(row.owner_scope||'business'))?.debt_target,done=row.status==='paid';return <li key={row.id} className={done?'muted':''}>
        <span className="fs-main"><strong>{row.name}</strong><small><em className={`fs-tag ${done?'good':['late','overdue'].includes(row.status)?'bad':''}`}>{DEBT_STATUS[row.status]||row.status}</em><span>{row.creditor||'credor não informado'} · vence {dateBr(row.due_date)}</span></small></span>
        <span className="fs-value negative">{money(row.current_balance)}<small>de {money(row.initial_amount)}</small></span>
        <span className="fs-bar fs-progress" aria-hidden="true"><span style={{width:`${pct(Number(row.initial_amount)-Number(row.current_balance),Number(row.initial_amount))}%`}}/></span>
        {canManageFinance&&!done&&<span className="fs-actions"><button type="button" className="link-button primary" onClick={()=>pay(row)}>Registrar pagamento</button></span>}
        <details className="fs-details"><summary>Detalhes ({payments.length} pagamento(s))</summary><dl><div><dt>Pago no mês</dt><dd>{money(paidMonthRow)}</dd></div><div><dt>Total pago</dt><dd>{money(totalPaid)}</dd></div><div><dt>Meta mensal</dt><dd>{monthlyTarget===undefined?'não informada':money(monthlyTarget)}</dd></div></dl></details>
      </li>})}</ul>
    </section>
    <p className="fs-note">O saldo vem do histórico de pagamentos, nunca de sobrescrita.</p>
  </div>
}

export function FreelanceCashPage(){
  const {canManageFinance}=useAuth(),data=useFinancialHub(),[form,setForm]=useState({project_source:'',type:'income',status:'forecast',amount:'',movement_date:new Date().toISOString().slice(0,10),planned_destination:'undecided',applied:false,scope:'business',notes:''})
  async function submit(event){event.preventDefault();await createFreelanceMovement({...form,amount:Number(form.amount),applied:form.status==='applied',idempotency_key:crypto.randomUUID()});setForm({...form,project_source:'',amount:''});await data.reload()}
  const received=data.freelance.filter((row)=>row.type==='income'&&row.status==='received').reduce((sum,row)=>sum+Number(row.amount),0),applied=data.freelance.filter((row)=>row.type!=='income'&&row.applied).reduce((sum,row)=>sum+Number(row.amount),0),forecast=data.freelance.filter((row)=>row.type==='income'&&row.status==='forecast').reduce((sum,row)=>sum+Number(row.amount),0)
  return <div className="fs-page"><PageHeader eyebrow="Financeiro" title="Caixa Freela" description="Dinheiro extra fica separado até você decidir para onde vai."/>
    {data.error&&<FeedbackMessage type="error">{data.error}</FeedbackMessage>}
    <section className="dashboard-panel fs-summary">
      <div className="wide"><span>Já com destino</span><b>{money(applied)} <small>de {money(received)} recebido</small></b><span className="fs-bar" aria-hidden="true"><span style={{width:`${pct(applied,received)}%`}}/></span></div>
      <div className={received-applied>0?'bad':''}><span>A decidir</span><b>{money(received-applied)}</b><small>recebido sem destino</small></div>
      <div><span>Previsto</span><b>{money(forecast)}</b><small>ainda não entrou</small></div>
    </section>
    {canManageFinance&&<details className="dashboard-panel fs-more"><summary>+ Registrar movimento</summary><form className="finance-compact-form" onSubmit={submit}><label>Projeto/fonte<input required value={form.project_source} onChange={(e)=>setForm({...form,project_source:e.target.value})}/></label><label>Tipo<select value={form.type} onChange={(e)=>setForm({...form,type:e.target.value})}><option value="income">Entrada</option><option value="reserve">Reserva</option><option value="debt">Dívida</option><option value="business_reinvestment">Reinvestimento</option><option value="extraordinary_withdrawal">Retirada extraordinária</option></select></label><label>Status<select value={form.status} onChange={(e)=>setForm({...form,status:e.target.value})}><option value="forecast">Previsto</option><option value="received">Recebido</option><option value="applied">Aplicado</option></select></label><label>Valor<input required type="number" min="0.01" step="0.01" value={form.amount} onChange={(e)=>setForm({...form,amount:e.target.value})}/></label><label>Data<input type="date" value={form.movement_date} onChange={(e)=>setForm({...form,movement_date:e.target.value})}/></label><label>Destino<select value={form.planned_destination} onChange={(e)=>setForm({...form,planned_destination:e.target.value})}><option value="undecided">A decidir</option><option value="debt">Dívida</option><option value="safety_reserve">Reserva de segurança</option><option value="business_reinvestment">Reinvestimento</option><option value="equipment">Equipamento</option><option value="extraordinary_withdrawal">Retirada</option><option value="other">Outro</option></select></label><button className="button">Registrar</button></form></details>}
    <section className="dashboard-panel fs-card"><header><h2>Movimentos</h2></header>
      {!data.freelance.length&&!data.loading&&<p className="fs-empty">Nenhum movimento de freela.</p>}
      <ul className="fs-list">{data.freelance.map((row)=>{const income=row.type==='income';return <li key={row.id} className={row.status==='cancelled'?'muted':''}>
        <span className="fs-main"><strong>{row.project_source}</strong><small><em className="fs-tag">{FREELA_TYPES[row.type]||row.type}</em><em className={`fs-tag ${row.status==='received'||row.status==='applied'?'good':row.status==='forecast'?'warn':''}`}>{FREELA_STATUS[row.status]||row.status}</em><span>{dateBr(row.movement_date)} · {FREELA_DESTINATIONS[row.planned_destination]||row.planned_destination}</span></small></span>
        <span className={`fs-value ${income?'positive':''}`}>{income?'+':'−'}{money(row.amount)}</span>
      </li>})}</ul>
    </section>
  </div>
}



export function FinancialGoalsPage(){const {canManageFinance}=useAuth(),data=useFinancialHub(),[form,setForm]=useState({name:'',target_amount:'',deadline:'',status:'active',scope:'business',rule:{}});async function submit(event){event.preventDefault();await createFinancialGoal({...form,target_amount:Number(form.target_amount),deadline:form.deadline||null});setForm({...form,name:'',target_amount:''});await data.reload()}async function contribute(row){const amount=window.prompt(`Aporte para ${row.name}:`);if(!amount)return;await registerGoalMovement(row.id,{amount:Number(amount),occurred_on:new Date().toISOString().slice(0,10),notes:'Aporte confirmado no CRM'});await data.reload()}return <div><PageHeader eyebrow="Financeiro" title="Metas & Reservas" description="Progresso calculado a partir de movimentos reais, sem editar o saldo manualmente."/>{canManageFinance&&<form className="dashboard-panel finance-compact-form" onSubmit={submit}><label>Meta<input required value={form.name} onChange={(e)=>setForm({...form,name:e.target.value})}/></label><label>Valor alvo<input required type="number" min="0.01" step="0.01" value={form.target_amount} onChange={(e)=>setForm({...form,target_amount:e.target.value})}/></label><label>Prazo<input type="date" value={form.deadline} onChange={(e)=>setForm({...form,deadline:e.target.value})}/></label><label>Escopo<select value={form.scope} onChange={(e)=>setForm({...form,scope:e.target.value})}><option value="business">Mugô</option><option value="household">Casa</option><option value="private">Privado</option></select></label><button className="button">Criar meta</button></form>}<section className="finance-card-list">{data.goals.map((row)=>{const progress=Math.min(Number(row.current_amount)/Number(row.target_amount)*100,100);return <article key={row.id}><header><div><strong>{row.name}</strong><small>{row.status} · prazo {row.deadline||'não definido'}</small></div><b>{Math.round(progress||0)}%</b></header><progress max="100" value={progress||0}/><footer><span>{money(row.current_amount)} de {money(row.target_amount)}</span>{canManageFinance&&<button onClick={()=>contribute(row)}>Registrar aporte</button>}</footer></article>})}</section></div>}

export function FinancialClosingPage(){
  const {isAdmin,canCloseFinancialMonth}=useAuth(),data=useFinancialHub(),[period,setPeriod]=useState(()=>{const date=new Date(`${isoInSaoPaulo().slice(0,7)}-15T12:00:00Z`);date.setUTCMonth(date.getUTCMonth()-1);const last=date.toISOString().slice(0,7);return last<FIRST_FINANCIAL_PERIOD?FIRST_FINANCIAL_PERIOD:last}),preview=monthlyClosingPreview(data,period),closed=data.closings.find((row)=>String(row.competence).startsWith(period))
  async function close(){const reason=window.prompt('Justificativa do fechamento mensal:');if(reason){await closeFinancialMonth(period,reason);await data.reload()}}
  async function reopen(){const reason=window.prompt('Justificativa administrativa para reabrir:');if(reason){await reopenFinancialMonth(period,reason);await data.reload()}}
  const income=preview.forecastRevenue+preview.freelanceRevenue,result=preview.realBalance+preview.freelanceRevenue
  const checks=[[preview.allFixedPaid,'Clientes fixos pagaram tudo'],[preview.withinCap,'Gastos dentro do teto'],[preview.debtTargetMet,'Meta de dívida cumprida']]
  return <div className="fs-page"><PageHeader eyebrow="Financeiro" title="Fechamento do mês" description="Confira o mês e feche quando estiver tudo certo." actions={<input aria-label="Competência" type="month" value={period} onChange={(e)=>setPeriod(e.target.value)}/>}/>
    {period<FIRST_FINANCIAL_PERIOD&&<FeedbackMessage type="info">Histórico anterior ao primeiro fechamento oficial da nova operação.</FeedbackMessage>}
    {closed&&<FeedbackMessage type={closed.status==='closed'?'success':'info'}>Mês {closed.status==='closed'?'fechado':'reaberto'} em {new Date(closed.closed_at).toLocaleString('pt-BR')}.</FeedbackMessage>}
    <section className="dashboard-panel fs-summary">
      <div className={result<0?'bad':'good'}><span>{result<0?'Faltou no mês':'Sobrou no mês'}</span><b>{money(Math.abs(result))}</b><small>recebido menos pago</small></div>
      <div><span>Entrou (previsto)</span><b>{money(income)}</b><small>contratos, extras e freelas</small></div>
      <div><span>Despesas pagas</span><b>{money(preview.paidExpense)}</b><small>mais {money(preview.debtPaid)} em dívidas</small></div>
      <div className={preview.withinCap?'':'bad'}><span>Teto do mês</span><b>{money(preview.capSpend)} <small>de {money(preview.monthlyCap)}</small></b><span className="fs-bar neutral" aria-hidden="true"><span style={{width:`${pct(preview.capSpend,preview.monthlyCap)}%`}}/></span></div>
    </section>
    <section className="dashboard-panel fs-card"><header><h2>Antes de fechar</h2></header>
      <ul className="fs-checks">{checks.map(([ok,label])=><li key={label} className={ok?'ok':''}><span aria-hidden="true">{ok?'✓':'·'}</span><span>{label}</span><em className={`fs-tag ${ok?'good':'warn'}`}>{ok?'sim':'ainda não'}</em></li>)}</ul>
      <div className="page-actions">{canCloseFinancialMonth&&!closed&&<button className="button" onClick={close}><ShieldCheck size={15}/> Fechar o mês</button>}{isAdmin&&closed?.status==='closed'&&<button className="button secondary" onClick={reopen}>Reabrir com justificativa</button>}</div>
    </section>
    <details className="dashboard-panel fs-more"><summary>Ver detalhes de entradas e saídas</summary><div className="fs-columns">
      <div><h2>Entradas</h2><dl className="fs-rows"><div><dt>Receita fixa</dt><dd>{money(preview.fixedRevenue)}</dd></div><div><dt>Freelas</dt><dd>{money(preview.freelanceRevenue)}</dd></div><div><dt>Extras</dt><dd>{money(preview.extraRevenue)}</dd></div><div className="total"><dt>Total</dt><dd>{money(income)}</dd></div></dl></div>
      <div><h2>Saídas</h2><dl className="fs-rows"><div><dt>Mugô</dt><dd>{money(preview.businessExpense)}</dd></div><div><dt>Casa</dt><dd>{money(preview.householdExpense)}</dd></div><div><dt>Dívidas</dt><dd>{money(preview.debtPaid)}</dd></div><div className="total"><dt>Despesas pagas</dt><dd>{money(preview.paidExpense)}</dd></div></dl></div>
      <div><h2>Plano</h2><dl className="fs-rows"><div><dt>Teto</dt><dd>{money(preview.monthlyCap)}</dd></div><div><dt>Gasto sujeito ao teto</dt><dd>{money(preview.capSpend)}</dd></div><div className="total"><dt>Folga</dt><dd>{money(preview.capAvailable)}</dd></div></dl></div>
    </div></details>
  </div>
}

export function MonthlyPlanEditor({period,current,scope='business',onSaved}){const {canManageFinance}=useAuth(),[editing,setEditing]=useState(false),[form,setForm]=useState({});if(!canManageFinance)return null;if(!editing)return <button className="button secondary small" onClick={()=>{setForm({competence:period,scope,opening_balance:current?.opening_balance??'',monthly_cap:current?.monthly_cap||'',debt_target:current?.debt_target||'',reserve_target:current?.reserve_target||'',other_goals_target:current?.other_goals_target||''});setEditing(true)}}>Editar plano</button>;return <form className="plan-inline-form" onSubmit={async(e)=>{e.preventDefault();await saveMonthlyPlan({...form,opening_balance:form.opening_balance===''?null:Number(form.opening_balance),monthly_cap:Number(form.monthly_cap||0),debt_target:Number(form.debt_target||0),reserve_target:Number(form.reserve_target||0),other_goals_target:Number(form.other_goals_target||0)});setEditing(false);await onSaved()}}>{[['opening_balance','Saldo inicial'],['monthly_cap','Teto'],['debt_target','Meta dívida'],['reserve_target','Reserva'],['other_goals_target','Outras metas']].map(([key,label])=><label key={key}>{label}<input type="number" step="0.01" min={key==='opening_balance'?undefined:'0'} value={form[key]} onChange={(e)=>setForm({...form,[key]:e.target.value})}/></label>)}<button className="button small">Salvar plano</button></form>}
export function BudgetEditor({period,scope='business',onSaved}){const {canManageFinance}=useAuth(),[categories,setCategories]=useState([]),[form,setForm]=useState({category_id:'',planned_amount:''});useEffect(()=>{if(canManageFinance)listExpenseLookups().then((rows)=>setCategories(rows.categories)).catch(()=>{})},[canManageFinance]);if(!canManageFinance)return null;return <form className="plan-inline-form" onSubmit={async(e)=>{e.preventDefault();await createFinancialBudget({competence:period,scope,category_id:form.category_id,planned_amount:Number(form.planned_amount)});setForm({category_id:'',planned_amount:''});await onSaved()}}><label>Categoria<select required value={form.category_id} onChange={(e)=>setForm({...form,category_id:e.target.value})}><option value="">Selecione</option>{categories.map((row)=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label><label>Planejado<input required type="number" min="0" step="0.01" value={form.planned_amount} onChange={(e)=>setForm({...form,planned_amount:e.target.value})}/></label><button className="button small">Salvar orçamento</button></form>}
