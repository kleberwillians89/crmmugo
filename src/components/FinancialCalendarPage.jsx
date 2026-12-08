import {useEffect,useMemo,useState} from 'react'
import {ArrowLeft,ArrowRight,ArrowDownLeft,ArrowUpRight} from 'lucide-react'
import {PageHeader} from './PageHeader'
import {FeedbackMessage} from './FeedbackMessage'
import {listInstallments} from '../services/data/financeRepository'
import {listExpenseInstallments} from '../services/data/expensesRepository'
import {listFinancialHubRecords} from '../services/data/financialHubRepository'
import {buildFinancialCalendar} from '../lib/financialHub'
import {monthBounds,monthGrid,startOfWeek,weekDays} from '../lib/operationalCalendar'
import {useAuth} from '../contexts/AuthContext'
import './FinancialCalendarPage.css'

const money=(value)=>Number(value||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const short=(value)=>Number(value||0).toLocaleString('pt-BR',{maximumFractionDigits:0})
const labels={today:'Hoje',week:'Semana',month:'Mês'}
const FIRST_FINANCIAL_DATE='2026-10-01'
const kindLabels={receivable:'A receber',received:'Recebido',expense_due:'A pagar',expense_paid:'Pago',debt:'Dívida',reserve:'Reserva',freelance:'Freelance'}
const scopeLabels={business:'Mugô',household:'Casa',private:'Privado'}
const INCOMING=['received','receivable'],OUTGOING=['expense_paid','expense_due','debt']
const DONE=['received','expense_paid']
const cap=(text)=>text.charAt(0).toUpperCase()+text.slice(1)
const weekday=(date)=>cap(new Date(`${date}T12:00:00Z`).toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}))
const dayMonth=(date)=>new Date(`${date}T12:00:00Z`).toLocaleDateString('pt-BR',{day:'numeric',month:'short',timeZone:'UTC'})
const monthName=(date)=>cap(new Date(`${date}T12:00:00Z`).toLocaleDateString('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}))
const sum=(rows,kinds)=>rows.filter((item)=>kinds.includes(item.kind)).reduce((total,item)=>total+item.amount,0)
const direction=(kind)=>INCOMING.includes(kind)?'in':OUTGOING.includes(kind)?'out':'other'

function CalendarSummary({rows,today}){
  const received=sum(rows,['received']),expected=sum(rows,['receivable']),paid=sum(rows,['expense_paid']),due=sum(rows,['expense_due','debt'])
  const inTotal=received+expected,outTotal=paid+due,balance=inTotal-outTotal
  const late=rows.filter((item)=>['receivable','expense_due'].includes(item.kind)&&item.date<today)
  const pct=(part,total)=>total>0?Math.min(part/total*100,100):0
  return <section className="dashboard-panel fcal-summary">
    <div><span>Entra</span><b>{money(received)} <small>de {money(inTotal)}</small></b><span className="fcal-bar in" aria-hidden="true"><span style={{width:`${pct(received,inTotal)}%`}}/></span><small>{money(expected)} ainda a receber</small></div>
    <div><span>Sai</span><b>{money(paid)} <small>de {money(outTotal)}</small></b><span className="fcal-bar out" aria-hidden="true"><span style={{width:`${pct(paid,outTotal)}%`}}/></span><small>{money(due)} ainda a pagar</small></div>
    <div className={balance<0?'negative':'positive'}><span>{balance<0?'Falta no período':'Sobra no período'}</span><b>{money(Math.abs(balance))}</b><small>entra menos sai</small></div>
    <div className={late.length?'late':''}><span>Atrasados</span><b>{late.length}</b><small>{late.length?money(late.reduce((total,item)=>total+item.amount,0)):'nada atrasado'}</small></div>
  </section>
}

function MovementList({rows,today}){
  if(!rows.length)return <p className="fcal-empty">Nenhum movimento no período.</p>
  const days=rows.reduce((result,item)=>{(result[item.date]??=[]).push(item);return result},{})
  return <div className="fcal-days">{Object.entries(days).map(([date,items])=><section key={date} className="dashboard-panel fcal-day">
    <header><h2>{weekday(date)}</h2><b className={sum(items,INCOMING)-sum(items,OUTGOING)<0?'negative':''}>{money(sum(items,INCOMING)-sum(items,OUTGOING))}</b></header>
    <ul>{items.map((item)=>{const dir=direction(item.kind),done=DONE.includes(item.kind),late=!done&&['receivable','expense_due'].includes(item.kind)&&item.date<today;return <li key={item.id} className={`${dir}${done?' done':''}`}>
      <span className="fcal-icon" aria-hidden="true">{dir==='in'?<ArrowDownLeft size={14}/>:dir==='out'?<ArrowUpRight size={14}/>:'•'}</span>
      <span className="fcal-main"><strong>{item.label}</strong><small><em className="payables-tag">{kindLabels[item.kind]||item.kind}</em>{scopeLabels[item.scope]&&<em className="payables-tag">{scopeLabels[item.scope]}</em>}{late&&<em className="payables-tag late-tag">atrasado</em>}</small></span>
      <b className="fcal-amount">{dir==='in'?'+':dir==='out'?'−':''}{money(item.amount)}</b>
    </li>})}</ul>
  </section>)}</div>
}

export function FinancialCalendarPage({view='today'}){
  const {canAccessFinance,canViewHouseholdFinance,canViewPrivateFinance}=useAuth(),today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}),[anchor,setAnchor]=useState(today),[income,setIncome]=useState([]),[expenses,setExpenses]=useState([]),[hub,setHub]=useState({debts:[],freelance:[],goals:[]}),[scope,setScope]=useState('all'),[selected,setSelected]=useState(null),[error,setError]=useState('')
  useEffect(()=>{if(!canAccessFinance)return;Promise.all([listInstallments(),listExpenseInstallments(),listFinancialHubRecords()]).then(([receivables,payables,records])=>{setIncome(receivables);setExpenses(payables);setHub(records)}).catch((cause)=>setError(cause.message))},[canAccessFinance])
  const range=useMemo(()=>view==='today'?{start:anchor,end:anchor}:view==='week'?{start:startOfWeek(anchor),end:weekDays(anchor)[6]}:monthBounds(anchor),[view,anchor])
  const period=anchor.slice(0,7),calendar=buildFinancialCalendar({receivables:income,payables:expenses,debts:hub.debts,freelance:hub.freelance,goals:hub.goals},period).filter((item)=>scope==='all'||item.scope===scope),rangeRows=calendar.filter((item)=>item.date>=range.start&&item.date<=range.end),byDay=calendar.reduce((result,item)=>{(result[item.date]??=[]).push(item);return result},{})
  const title=view==='month'?monthName(anchor):view==='week'?`${dayMonth(range.start)} a ${dayMonth(range.end)}`:anchor===today?`Hoje, ${dayMonth(anchor)}`:weekday(anchor)
  function move(amount){const date=new Date(`${anchor}T12:00:00Z`);if(view==='month')date.setUTCMonth(date.getUTCMonth()+amount,1);else date.setUTCDate(date.getUTCDate()+amount*(view==='week'?7:1));setAnchor(date.toISOString().slice(0,10))}
  if(!canAccessFinance)return <FeedbackMessage type="error">Seu perfil não possui acesso aos dados financeiros.</FeedbackMessage>
  return <div className="financial-calendar fcal">
    <PageHeader eyebrow="Financeiro" title={`Calendário · ${labels[view]}`} description="O que entra e o que sai em cada dia."/>
    {period<FIRST_FINANCIAL_DATE.slice(0,7)&&<FeedbackMessage type="info">Histórico financeiro anterior à virada. Estes dados não compõem a nova operação.</FeedbackMessage>}
    {error&&<FeedbackMessage type="error">{error}</FeedbackMessage>}
    <div className="fcal-toolbar">
      <div className="fcal-nav"><button type="button" aria-label="Anterior" onClick={()=>move(-1)}><ArrowLeft size={15}/></button><strong>{title}</strong><button type="button" aria-label="Próximo" onClick={()=>move(1)}><ArrowRight size={15}/></button>{anchor!==today&&<button type="button" className="link-button" onClick={()=>setAnchor(today)}>voltar para hoje</button>}</div>
      <nav className="today-filters" aria-label="Escopo financeiro"><button className={scope==='all'?'active':''} onClick={()=>setScope('all')}>Tudo</button><button className={scope==='business'?'active':''} onClick={()=>setScope('business')}>Mugô</button>{canViewHouseholdFinance&&<button className={scope==='household'?'active':''} onClick={()=>setScope('household')}>Casa</button>}{canViewPrivateFinance&&<button className={scope==='private'?'active':''} onClick={()=>setScope('private')}>Privado</button>}</nav>
    </div>
    <CalendarSummary rows={rangeRows} today={today}/>
    {view==='month'?<section className="dashboard-panel fcal-month">
      <div className="fcal-weekdays" aria-hidden="true">{['seg','ter','qua','qui','sex','sáb','dom'].map((day)=><span key={day}>{day}</span>)}</div>
      <div className="fcal-grid">{monthGrid(anchor).map((day)=>{const rows=byDay[day]||[],incoming=sum(rows,INCOMING),outgoing=sum(rows,OUTGOING);return <button type="button" className={`${day.slice(0,7)!==period?'outside':''}${day===today?' today':''}${selected===day?' selected':''}`} key={day} onClick={()=>setSelected(day)}><strong>{Number(day.slice(-2))}</strong>{incoming>0&&<span className="in">+{short(incoming)}</span>}{outgoing>0&&<span className="out">−{short(outgoing)}</span>}</button>})}</div>
    </section>:<MovementList rows={rangeRows} today={today}/>}
    {selected&&<><button className="drawer-backdrop" aria-label="Fechar" onClick={()=>setSelected(null)}/><aside className="operation-day-drawer fcal-drawer"><header><div><small>Movimentos do dia</small><h2>{weekday(selected)}</h2></div><button onClick={()=>setSelected(null)}>×</button></header><MovementList rows={byDay[selected]||[]} today={today}/></aside></>}
    <p className="fcal-note">Propostas e oportunidades continuam no Comercial e não entram nestes totais.</p>
  </div>
}
