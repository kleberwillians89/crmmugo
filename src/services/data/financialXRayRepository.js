import { db, isSupabaseProvider, unwrap } from './provider'
import { validateXRay } from '../../lib/financialXRay'

const missingTable = (error) => error?.code === '42P01' || error?.code === 'PGRST205' || /schema cache/i.test(error?.message || '')

// Última foto do Raio-X salva no banco. null = nada salvo; { missing: true } = tabela ainda não criada.
export async function getLatestXRay() {
  if (!isSupabaseProvider()) return null
  const response = await db().from('financial_xray_snapshots').select('data,created_at').order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (response.error && missingTable(response.error)) return { missing: true }
  const row = unwrap(response)
  return row ? { data: validateXRay(row.data), savedAt: row.created_at } : null
}

export async function saveXRay(data) {
  validateXRay(data)
  return unwrap(await db().from('financial_xray_snapshots').insert({ data }).select('created_at').single())
}
