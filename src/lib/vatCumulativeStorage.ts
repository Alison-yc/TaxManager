import { supabase } from './supabase'
import { getCurrentUserId } from './pdfStorage'
import type { VatWorkbookSummary } from './vatCumulativeWorkbook'

const TABLE = 'vat_cumulative_reports'
const BUCKET = 'vat-cumulative-reports'
const PAGE_SIZE = 10
export const VAT_REPORTS_PER_PAGE = PAGE_SIZE

export type VatReport = Omit<VatWorkbookSummary, 'filed_on' | 'correction_type' | 'filing_attribute'> & {
  id: string
  user_id: string
  file_name: string
  filed_on: string | null
  correction_type: string | null
  filing_attribute: string | null
}

function objectPath(report: Pick<VatReport, 'file_name' | 'user_id' | 'id'>) {
  const extension = report.file_name.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'xls'
  return report.user_id + '/' + report.id + '.' + extension
}

export async function saveVatReport(file: File, summary: VatWorkbookSummary, id: string) {
  const report: VatReport = {
    ...summary,
    id,
    user_id: await getCurrentUserId(),
    file_name: file.name,
    filed_on: summary.filed_on || null,
    correction_type: summary.correction_type.trim() || null,
    filing_attribute: summary.filing_attribute.trim() || null,
  }
  const existing = await supabase.from(TABLE).select('id').eq('id', id).maybeSingle()
  if (existing.error) throw new Error('无法连接累计申报表数据表：' + existing.error.message)
  if (existing.data) return

  const bucket = supabase.storage.from(BUCKET)
  const path = objectPath(report)
  const { error: storageError } = await bucket.upload(path, await file.arrayBuffer(), {
    upsert: false,
    contentType: path.endsWith('.xlsx')
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/vnd.ms-excel',
  })
  if (storageError && storageError.statusCode !== '409' && storageError.status !== 409) {
    throw new Error('原表上传失败：' + storageError.message)
  }

  const { error } = await supabase.from(TABLE).insert(report)
  if (!error) return
  const registered = await supabase.from(TABLE).select('id').eq('id', id).maybeSingle()
  if (registered.data) return
  if (!registered.error) await bucket.remove([path])
  throw new Error('登记工作簿失败：' + error.message)
}

export async function queryVatReports(start: string, end: string, page: number) {
  let query = supabase.from(TABLE).select('*', { count: 'exact' })
  if (start) query = query.gte('period_start', start)
  if (end) query = query.lte('period_end', end)
  const { data, error, count } = await query
    .order('period_start', { ascending: false }).order('created_at', { ascending: false })
    .order('id')
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
  if (error) throw new Error(error.message)
  return { rows: data as VatReport[], count: count ?? 0 }
}

export async function getVatReport(id: string) {
  const { data, error } = await supabase.from(TABLE).select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('未找到这份申报表。')
  return data as VatReport
}

export async function getOriginalVatWorkbook(report: VatReport) {
  const { data, error } = await supabase.storage.from(BUCKET).download(objectPath(report))
  if (error) throw new Error(error.message)
  return data
}

/** Delete metadata first: the existing Storage policy only removes unregistered files. */
export async function deleteVatReport(report: VatReport) {
  const userId = await getCurrentUserId()
  if (report.user_id !== userId) throw new Error('只能删除当前用户的累计申报表。')
  const { data, error } = await supabase.from(TABLE).delete()
    .eq('id', report.id).eq('user_id', userId).select('id')
  if (error) throw new Error('删除失败：' + error.message)
  if (!data?.length) throw new Error('未删除任何记录，请刷新列表并确认已执行累计申报表删除权限 SQL。')
  try {
    const { error: cleanupError } = await supabase.storage.from(BUCKET).remove([objectPath(report)])
    return { cleanupError: cleanupError?.message ?? null }
  } catch (cause) {
    // Metadata is already gone; report cleanup separately instead of offering a misleading retry.
    return { cleanupError: cause instanceof Error ? cause.message : '原 Excel 清理失败' }
  }
}
