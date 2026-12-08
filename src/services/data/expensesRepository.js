import { invalidateCrmData } from '../../lib/dataInvalidation'
import { db, isSupabaseProvider, legacyUnavailable, organizationId, unwrap } from './provider'

const changed=()=>invalidateCrmData({resources:['finance','dashboard']})
export async function listExpenses(){if(!isSupabaseProvider())return[];return unwrap(await db().from('expenses').select('*,expense_categories(name),cost_centers(name),financial_accounts(name),expense_installments(*)').is('deleted_at',null).order('created_at',{ascending:false}))}
export async function listExpenseInstallments() {
  if (!isSupabaseProvider()) return []
  const installments = []
  const pageSize = 500
  for (let offset = 0; ; offset += pageSize) {
    const page = unwrap(await db().from('expense_installments')
      .select('*,expenses!inner(id,name,scope,area,financial_scope,launch_type,essential,impacts_monthly_cap,business_percentage,supplier_name,recurrence_type,validated,deleted_at,category_id,expense_categories(name),cost_centers(name),financial_accounts(name))')
      .is('expenses.deleted_at', null)
      .order('due_date')
      .order('id')
      .range(offset, offset + pageSize - 1))
    installments.push(...page)
    if (page.length < pageSize) return installments
  }
}
export async function listExpenseLookups(){if(!isSupabaseProvider())return{categories:[],costCenters:[],accounts:[]};const [categories,costCenters,accounts]=await Promise.all(['expense_categories','cost_centers','financial_accounts'].map((table)=>db().from(table).select('*').eq('active',true).order('name').then(unwrap)));return{categories,costCenters,accounts}}
export async function createExpense(values){if(!isSupabaseProvider())return legacyUnavailable('Contas a pagar');const oid=await organizationId();const record=unwrap(await db().from('expenses').insert({...values,organization_id:oid}).select().single());await db().rpc('generate_expense_installments',{target_expense_id:record.id}).then(unwrap);changed();return record}
export async function validateExpenseInstallment(id, status) {
  if (!isSupabaseProvider()) return legacyUnavailable('Contas a pagar')
  const result = unwrap(await db().from('expense_installments')
    .update({ confirmed_for_payment_at: new Date().toISOString(), status: status === 'draft' ? 'pending' : status })
    .eq('id', id).is('confirmed_for_payment_at', null).eq('status', status)
    .select().single())
  changed()
  return result
}
async function updateExpenseInstallment(row, patch) {
  if (!isSupabaseProvider()) return legacyUnavailable('Contas a pagar')
  const result = unwrap(await db().from('expense_installments').update(patch)
    .eq('id', row.id).eq('status', row.status).eq('amount', row.amount)
    .eq('due_date', row.due_date).eq('paid_amount', Number(row.paid_amount || 0))
    .select().maybeSingle())
  if (!result) throw new Error('A conta foi alterada. Atualize a página e confira os dados antes de tentar novamente.')
  changed()
  return result
}

export function editExpenseInstallment(row, { amount, dueDate, today }) {
  const paid = Number(row.paid_amount || 0)
  if (!Number.isFinite(amount) || amount < 0 || amount > 999999999999.99) {
    throw new Error('Informe um valor válido.')
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new Error('Informe um vencimento válido.')
  if (row.status !== 'paid' && amount < paid) {
    throw new Error('O valor total não pode ser menor que o valor já pago.')
  }
  const patch = { amount, due_date: dueDate }
  if (row.status === 'paid') patch.paid_amount = amount
  if (['pending', 'overdue'].includes(row.status)) patch.status = dueDate < today ? 'overdue' : 'pending'
  return updateExpenseInstallment(row, patch)
}

export function changeExpenseInstallmentStatus(row, action, today) {
  const paid = Number(row.paid_amount || 0)
  const openStatus = row.due_date < today ? 'overdue' : 'pending'
  if (action === 'undoPayment' && (row.status === 'paid' || paid > 0) && row.status !== 'cancelled') {
    return updateExpenseInstallment(row, { status: openStatus, paid_amount: 0, paid_at: null,
      payment_method: null, confirmed_for_payment_at: row.confirmed_for_payment_at || new Date().toISOString() })
  }
  if (action === 'cancel' && !['paid', 'cancelled'].includes(row.status) && paid === 0) {
    return updateExpenseInstallment(row, { status: 'cancelled' })
  }
  if (action === 'restore' && row.status === 'cancelled') {
    return updateExpenseInstallment(row, { status: paid > 0 ? 'partial' : openStatus })
  }
  throw new Error('Essa ação não está disponível para o status atual da conta.')
}

// Renomear a conta (usado pelo Raio-X ligado a Despesas).
export async function renameExpense(id, name) {
  if (!isSupabaseProvider()) return legacyUnavailable('Contas a pagar')
  const clean = String(name || '').trim().slice(0, 180)
  if (!clean) throw new Error('Informe o nome da conta.')
  const result = unwrap(await db().from('expenses').update({ name: clean }).eq('id', id).is('deleted_at', null).select('id,name').maybeSingle())
  if (!result) throw new Error('Não encontrei essa conta em Despesas. Atualize a página.')
  changed()
  return result
}

export async function markExpensePaid(id, values) {
  if (!isSupabaseProvider()) return legacyUnavailable('Contas a pagar')
  const now = new Date().toISOString()
  let query = db().from('expense_installments').update({
    status: 'paid', paid_amount: values.paid_amount, paid_at: values.paid_at || now,
    payment_method: values.payment_method || null, confirmed_for_payment_at: now,
  }).eq('id', id).in('status', ['draft', 'pending', 'overdue', 'partial'])
  if (values.expected_amount != null) query = query.eq('amount', values.expected_amount)
  const result = unwrap(await query.select().maybeSingle())
  if (!result) throw new Error('A conta foi alterada. Atualize a página e confira o valor antes de registrar o pagamento.')
  changed()
  return result
}
export async function archiveExpense(id){if(!isSupabaseProvider())return legacyUnavailable('Contas a pagar');const result=unwrap(await db().from('expenses').update({deleted_at:new Date().toISOString()}).eq('id',id).select().single());changed();return result}
export async function createFinancialLookup(table,values){if(!['expense_categories','cost_centers','financial_accounts'].includes(table))throw new Error('Cadastro financeiro inválido.');const result=unwrap(await db().from(table).insert({...values,organization_id:await organizationId()}).select().single());changed();return result}
export async function createMissingFinancialLookups(table,names){if(!['expense_categories','cost_centers'].includes(table))throw new Error('Cadastro financeiro inválido.');const oid=await organizationId(),existing=unwrap(await db().from(table).select('id,name').eq('organization_id',oid)),known=new Set(existing.map((item)=>item.name.trim().toLocaleLowerCase('pt-BR'))),missing=[...new Set(names.map((name)=>name.trim()).filter(Boolean))].filter((name)=>!known.has(name.toLocaleLowerCase('pt-BR')));if(!missing.length)return{created:[],existing};const created=unwrap(await db().from(table).insert(missing.map((name)=>({organization_id:oid,name}))).select());changed();return{created,existing}}
export async function findExpenseByImportKey(importKey){if(!isSupabaseProvider())return null;return unwrap(await db().from('expenses').select('id,name,status,scope,validated,deleted_at,import_key').eq('import_key',importKey).maybeSingle())}
